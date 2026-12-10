import { ultCostFor } from "../../data/awakenings";
import type { EncounterDef } from "../../data/encounters";
import { HEROES, type HeroId } from "../../data/heroes";
import { seedState, type RngState } from "../rng";
import { DOWN, type Dir, type Pos } from "../types";
import { damage, makeEnemy, moveAlong, type Ctx } from "./effects";
import { executeIntent, planEnemies } from "./enemyAi";
import { alive, byId, dirTo, enemies, face, heroes, key, manhattan, reachable, same } from "./grid";
import { logicFor, type SkillLogic } from "./skills";
import type { BattleState, Command, EnemyBoost, SkillSlot, StepResult, Unit } from "./types";

export const GRID_W = 5;
export const GRID_H = 6;
/**
 * Onde o esquadrão entra: a vaga N do Esquadrão é a casa DEPLOY[N]. As vagas 1 e 2 ficam na fileira
 * de trás, no centro; as 3 e 4, uma fileira à frente, nas pontas.
 */
export const DEPLOY: Pos[] = [
  { x: 1, y: 5 },
  { x: 3, y: 5 },
  { x: 0, y: 4 },
  { x: 4, y: 4 },
];

export interface HeroSetup {
  heroId: HeroId;
  hp: number;
  maxHp: number;
  atk: number;
  move: number;
  /** Despertares (0–6): ligam os poderes especiais das ★5/★6. */
  awakening?: number;
  /** Nível do herói (1–40). */
  level?: number;
  /** Escudo inicial da Ascensão, somado ao da Aurora. */
  shield?: number;
  /** Vaga da formação (0–3): o herói entra na casa DEPLOY[slot], mesmo que alguém falte. */
  slot?: number;
}

export interface BattleSetup {
  heroes: HeroSetup[];
  encounter: EncounterDef;
  seed: RngState | string;
  /** Nível dos inimigos (1 se ausente). */
  enemyLevel?: number;
  /** Reforço dos inimigos (capítulos altos da Carta Celeste). */
  enemyBoost?: EnemyBoost;
}

export function createBattle(setup: BattleSetup): StepResult {
  const s: BattleState = {
    w: GRID_W,
    h: GRID_H,
    turn: 1,
    turnGoal: setup.encounter.turnGoal,
    phase: "player",
    units: [],
    intents: [],
    rng: typeof setup.seed === "string" ? seedState(setup.seed) : [...setup.seed],
    nextId: 1,
    huntUsed: false,
    enemyCursor: 0,
    ...(setup.enemyBoost && (setup.enemyBoost.hp !== 1 || setup.enemyBoost.atk !== 0) ? { enemyBoost: setup.enemyBoost } : {}),
  };

  const families = new Map<string, number>();
  for (const h of setup.heroes) families.set(HEROES[h.heroId].family, (families.get(HEROES[h.heroId].family) ?? 0) + 1);
  const aurora = (families.get("boreal") ?? 0) >= 2;
  const cruzeiro = (families.get("austral") ?? 0) >= 2;
  const ecliptica = (families.get("zodiaco") ?? 0) >= 2;

  // A ordem das unidades segue a das vagas: os cartões do HUD ficam na ordem da formação.
  const placed = setup.heroes.map((h, i) => ({ h, slot: h.slot ?? i })).sort((a, b) => a.slot - b.slot);
  const taken = new Set<number>();
  for (const { h, slot } of placed) {
    const def = HEROES[h.heroId];
    // Vaga repetida ou fora da formação: vai para a primeira livre.
    const free = !taken.has(slot) && DEPLOY[slot] ? slot : DEPLOY.findIndex((_, i) => !taken.has(i));
    taken.add(free);
    const at = DEPLOY[free]!;
    s.units.push({
      id: `h:${h.heroId}`,
      side: "hero",
      kind: h.heroId,
      x: at.x,
      y: at.y,
      size: 1,
      hp: h.hp,
      maxHp: h.maxHp,
      atk: h.atk + (cruzeiro && def.family === "austral" ? 1 : 0),
      move: h.move,
      armor: def.cls === "guardiao" ? 1 : 0,
      shield: (aurora && def.family === "boreal" ? 2 : 0) + (h.shield ?? 0),
      mp: h.move,
      acted: false,
      ult: ecliptica && def.family === "zodiaco" ? Math.min(1, ultCostFor(h.heroId, h.awakening ?? 0)) : 0,
      ultCost: ultCostFor(h.heroId, h.awakening ?? 0),
      poison: 0,
      immovable: false,
      phase: 1,
      cycle: 0,
      awakening: h.awakening ?? 0,
      level: h.level ?? 1,
      // O esquadrão entra de frente para a câmera; vira ao andar ou mirar.
      facing: DOWN,
    });
  }
  for (const e of setup.encounter.enemies) s.units.push(makeEnemy(s, e.kind, e.at, setup.enemyLevel ?? 1));

  const ctx: Ctx = { s, events: [] };
  planEnemies(ctx);
  return { state: s, events: ctx.events };
}

// ------------------------------------------------------------------ consultas para a interface

export function skillLogic(u: Unit, slot: SkillSlot): SkillLogic | undefined {
  return logicFor(u, slot);
}

export function moveOptions(s: BattleState, unitId: string): Map<string, Pos[]> {
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.acted || u.mp <= 0) return new Map();
  return reachable(s, u, u.mp);
}

export function skillTargets(s: BattleState, unitId: string, slot: SkillSlot, picks: Pos[] = []): Pos[] {
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.acted) return [];
  if (slot === "ult" && (u.ultCost === 0 || u.ult < u.ultCost)) return [];
  return skillLogic(u, slot)?.targets(s, u, picks) ?? [];
}

/**
 * Mira por direção: o alvo válido na direção `dir` a partir do herói (o mais perto, se houver mais
 * de um), ou `null` se aquela direção não tem alvo.
 */
export function aimTarget(s: BattleState, unitId: string, slot: SkillSlot, dir: Dir, picks: Pos[] = []): Pos | null {
  const u = byId(s, unitId);
  if (!u) return null;
  const options = skillTargets(s, unitId, slot, picks).filter((p) => dirTo(u, p) === dir);
  return options.sort((a, b) => manhattan(a, u) - manhattan(b, u))[0] ?? null;
}

/** Mira por casa: o alvo válido mais perto de um ponto contínuo do tabuleiro (em casas), até `reach`. */
export function nearestTarget(options: Pos[], point: { x: number; y: number }, reach = 0.75): Pos | null {
  let best: Pos | null = null;
  let bestDistance = reach;
  for (const p of options) {
    const distance = Math.hypot(p.x - point.x, p.y - point.y);
    if (distance <= bestDistance) {
      best = p;
      bestDistance = distance;
    }
  }
  return best;
}

export function canUse(s: BattleState, unitId: string, slot: SkillSlot): boolean {
  return skillTargets(s, unitId, slot).length > 0;
}

// ------------------------------------------------------------------ comandos

/** Aplica um comando do jogador sobre uma cópia do estado. Também serve de prévia exata. */
export function applyCommand(state: BattleState, cmd: Command): StepResult {
  const s = structuredClone(state);
  const ctx: Ctx = { s, events: [] };
  if (s.phase !== "player") throw new Error(`comando fora do turno do jogador (${s.phase})`);

  if (cmd.type === "move") {
    const u = byId(s, cmd.unitId);
    const path = moveOptions(s, cmd.unitId).get(key(cmd.to));
    if (!u || !path) throw new Error(`movimento inválido de ${cmd.unitId}`);
    u.mp -= path.length - 1;
    moveAlong(ctx, u, path);
  } else if (cmd.type === "skill") {
    const u = byId(s, cmd.unitId);
    const logic = u && skillLogic(u, cmd.slot);
    if (!u || !logic || cmd.picks.length !== logic.steps) throw new Error(`habilidade inválida de ${cmd.unitId}`);
    cmd.picks.forEach((pick, i) => {
      const options = skillTargets(s, u.id, cmd.slot, cmd.picks.slice(0, i));
      if (!options.some((p) => same(p, pick))) throw new Error(`alvo inválido para ${u.id}`);
    });
    // Agir encerra o movimento. Marcado ANTES de resolver: a Caçada do Órion pode devolver a ação.
    u.acted = true;
    u.mp = 0;
    if (cmd.slot === "ult") {
      u.ult = 0;
      ctx.events.push({ t: "ult", id: u.id });
    }
    const origin = { x: u.x, y: u.y };
    logic.resolve(ctx, u, cmd.picks);
    if (cmd.slot === "skill" && u.ultCost > 0) u.ult = Math.min(u.ultCost, u.ult + 1);
    // Fica de frente para a última mira. Mira por direção: a direção apontada, de onde mirou (o
    // Escorpião passa do alvo e segue olhando para a frente). Mira por casa: de onde terminou (o
    // Salto do Escorpião cai ao lado do alvo e olha para ele); se terminou na própria casa mirada
    // (Cassiopeia trocando a si mesma), vale de onde mirou.
    const last = cmd.picks[cmd.picks.length - 1]!;
    const from = logic.aim === "cell" && !same(u, last) ? { x: u.x, y: u.y } : origin;
    face(u, from, last);
  } else {
    s.phase = "enemy";
    s.enemyCursor = 0;
    ctx.events.push({ t: "phase", phase: "enemy", turn: s.turn });
  }
  settle(ctx);
  return { state: s, events: ctx.events };
}

/**
 * Avança a fase inimiga em um passo: resolve a próxima intenção viva ou, quando acabam, aplica o
 * veneno, reposiciona os inimigos e devolve o turno ao jogador. A interface chama em sequência,
 * com pausas, para cada ataque ser lido.
 */
export function advanceEnemyPhase(state: BattleState): StepResult {
  const s = structuredClone(state);
  const ctx: Ctx = { s, events: [] };
  if (s.phase !== "enemy") throw new Error(`fase inimiga fora de hora (${s.phase})`);

  while (s.enemyCursor < s.intents.length) {
    const intent = s.intents[s.enemyCursor++]!;
    const u = byId(s, intent.unitId);
    if (!u || !alive(u)) continue;
    executeIntent(ctx, u, intent);
    settle(ctx);
    return { state: s, events: ctx.events };
  }

  for (const u of s.units) {
    if (!alive(u) || u.poison <= 0) continue;
    damage(ctx, u, 2, { pierce: true });
    u.poison--;
  }
  settle(ctx);
  if (s.phase !== "enemy") return { state: s, events: ctx.events };

  planEnemies(ctx);
  s.turn++;
  s.phase = "player";
  s.huntUsed = false;
  for (const u of heroes(s)) {
    u.mp = u.move;
    u.acted = false;
  }
  ctx.events.push({ t: "phase", phase: "player", turn: s.turn });
  return { state: s, events: ctx.events };
}

/** Fim de luta: sem inimigos é vitória (mesmo que caia junto o último herói); sem heróis, derrota. */
function settle(ctx: Ctx): void {
  const s = ctx.s;
  if (s.phase === "won" || s.phase === "lost") return;
  if (enemies(s).length === 0) {
    s.phase = "won";
    ctx.events.push({ t: "phase", phase: "won", turn: s.turn });
  } else if (heroes(s).length === 0) {
    s.phase = "lost";
    ctx.events.push({ t: "phase", phase: "lost", turn: s.turn });
  }
}
