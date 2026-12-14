import { recordTally } from "./tally";
import { ultCostFor } from "../../data/awakenings";
import type { EncounterDef } from "../../data/encounters";
import { familiesOf, familyCounts, HEROES, type HeroId } from "../../data/heroes";
import { seedState, type RngState } from "../rng";
import { DOWN, UP, type Dir, type Pos } from "../types";
import { addShield, aw, damage, makeEnemy, moveAlong, proc, type Ctx } from "./effects";
import { executeIntent, planEnemies } from "./enemyAi";
import { add, alive, byId, cells, dirTo, enemies, face, heroes, inBounds, key, manhattan, reachable, same } from "./grid";
import { applySquadBonuses, endPlayerTurn, markAimers, startPlayerTurn } from "./passives";
import { hasFlag, tickRound } from "./status";
import { logicFor, type SkillLogic } from "./skills";
import type { BattleState, Command, EnemyBoost, SkillSlot, StepResult, Unit } from "./types";

/** Tabuleiro padrão (as lutas que não pedem outro tamanho). */
export const GRID_W = 5;
export const GRID_H = 6;

/**
 * Onde o esquadrão entra num tabuleiro `w`×`h`: a vaga N do Esquadrão é a casa N da lista. As vagas 1
 * e 2 ficam na fileira de trás, perto do centro; as 3 e 4, uma fileira à frente, mais abertas. No
 * tabuleiro largo a formação fica no meio, com o mesmo desenho do 5×5. Na largura par não há casa do
 * meio: as vagas ficam espelhadas em volta da divisa (no 6, colunas 1 e 4 atrás, 0 e 5 à frente).
 */
export function deployCells(w: number, h: number): Pos[] {
  const back = h - 1;
  const front = h - 2;
  if (w % 2 === 0 && w >= 6) {
    const mid = w / 2;
    return [
      { x: mid - 2, y: back },
      { x: mid + 1, y: back },
      { x: mid - 3, y: front },
      { x: mid + 2, y: front },
    ];
  }
  const shift = Math.max(0, Math.floor((w - 5) / 2));
  return [
    { x: 1 + shift, y: back },
    { x: 3 + shift, y: back },
    { x: 0 + shift, y: front },
    { x: 4 + shift, y: front },
  ];
}

/** As vagas do tabuleiro padrão. */
export const DEPLOY: Pos[] = deployCells(GRID_W, GRID_H);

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
  /** Vaga da formação (0–3): o herói entra na vaga `slot` (`deployCells`), mesmo que alguém falte. */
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

/** O reforço muda alguma coisa (senão nem entra no estado, como nas lutas sem reforço). */
const boosts = (b: EnemyBoost) => b.hp !== 1 || b.atk !== 0 || !!b.shield || !!b.armor || !!b.move;

export function createBattle(setup: BattleSetup): StepResult {
  const w = setup.encounter.size?.w ?? GRID_W;
  const h = setup.encounter.size?.h ?? GRID_H;
  const deploy = deployCells(w, h);
  const s: BattleState = {
    w,
    h,
    turn: 1,
    turnGoal: setup.encounter.turnGoal,
    phase: "player",
    units: [],
    intents: [],
    rng: typeof setup.seed === "string" ? seedState(setup.seed) : [...setup.seed],
    nextId: 1,
    huntUsed: false,
    enemyCursor: 0,
    ...(setup.enemyBoost && boosts(setup.enemyBoost) ? { enemyBoost: setup.enemyBoost } : {}),
    ...(setup.encounter.walls?.length ? { walls: setup.encounter.walls.map((p) => ({ x: p.x, y: p.y })) } : {}),
  };

  // Bônus de família: Libra (Fiel) conta como Boreal, Austral e Zodíaco.
  const families = familyCounts(setup.heroes.map((h) => h.heroId));
  const inFamily = (id: HeroId, family: string) => familiesOf(id).some((f) => f === family);
  const aurora = (families.get("boreal") ?? 0) >= 2;
  const cruzeiro = (families.get("austral") ?? 0) >= 2;
  const ecliptica = (families.get("zodiaco") ?? 0) >= 2;
  // Casas que os inimigos do encontro vão ocupar: as peças extras (Gêmeos, Dragão) não entram nelas.
  const blocked = new Set(
    setup.encounter.enemies.flatMap((e) => {
      const size = e.kind === "eclipse" ? 2 : 1;
      return cells({ x: e.at.x, y: e.at.y, size }).map(key);
    }),
  );
  for (const p of deploy) blocked.add(key(p));

  // A ordem das unidades segue a das vagas: os cartões do HUD ficam na ordem da formação.
  const placed = setup.heroes.map((h, i) => ({ h, slot: h.slot ?? i })).sort((a, b) => a.slot - b.slot);
  const taken = new Set<number>();
  for (const { h, slot } of placed) {
    const def = HEROES[h.heroId];
    // Vaga repetida ou fora da formação: vai para a primeira livre.
    const free = !taken.has(slot) && deploy[slot] ? slot : deploy.findIndex((_, i) => !taken.has(i));
    taken.add(free);
    const at = deploy[free]!;
    s.units.push({
      id: `h:${h.heroId}`,
      side: "hero",
      kind: h.heroId,
      x: at.x,
      y: at.y,
      size: 1,
      hp: h.hp,
      maxHp: h.maxHp,
      atk: h.atk + (cruzeiro && inFamily(h.heroId, "austral") ? 1 : 0),
      move: h.move,
      armor: def.cls === "guardiao" ? 1 : 0,
      shield: (aurora && inFamily(h.heroId, "boreal") ? 2 : 0) + (h.shield ?? 0),
      mp: h.move,
      acted: false,
      ult: ecliptica && inFamily(h.heroId, "zodiaco") ? Math.min(1, ultCostFor(h.heroId, h.awakening ?? 0)) : 0,
      ultCost: ultCostFor(h.heroId, h.awakening ?? 0),
      poison: 0,
      immovable: false,
      phase: 1,
      cycle: 0,
      awakening: h.awakening ?? 0,
      level: h.level ?? 1,
      // O esquadrão entra de frente para a câmera; vira ao andar ou mirar.
      facing: DOWN,
      ...((h.heroId as string) === "capricornio" ? { form: "cabra" as const } : {}),
    });
  }
  for (const u of [...s.units]) {
    if (u.kind === "gemeos") placeTwin(s, u, blocked);
    if (u.kind === "dragao") placeSerpent(s, u, blocked);
    // Cabra-Peixe (Deneb Algedi, 6º Despertar): a Cabra já começa com o movimento do Peixe.
    if (u.kind === "capricornio" && aw(u, 6)) {
      u.move += 2;
      u.mp += 2;
    }
  }
  applySquadBonuses(s);
  for (const e of setup.encounter.enemies) s.units.push(makeEnemy(s, e.kind, e.at, setup.enemyLevel ?? 1));

  const ctx: Ctx = { s, events: [] };
  planEnemies(ctx);
  startPlayerTurn(ctx);
  return { state: s, events: ctx.events };
}

const free = (s: BattleState, blocked: Set<string>, p: Pos) => inBounds(s, p) && !blocked.has(key(p)) && !s.units.some((u) => cells(u).some((c) => same(c, p)));

/**
 * Gêmeos (a regra quebrada: um herói é uma peça): Pólux entra numa casa livre colada em Castor,
 * com a mesma barra de HP e a mesma ação.
 */
function placeTwin(s: BattleState, castor: Unit, blocked: Set<string>): void {
  const spot = ([3, 1, 0, 2] as Dir[]).map((d) => add(castor, d)).find((p) => free(s, blocked, p));
  if (!spot) return;
  const polux: Unit = { ...structuredClone(castor), id: `${castor.id}:polux`, x: spot.x, y: spot.y, twin: castor.id };
  castor.twin = polux.id;
  s.units.splice(s.units.indexOf(castor) + 1, 0, polux);
}

/**
 * Dragão (a regra quebrada: cada peça ocupa uma casa): a cauda fica na vaga e a cabeça, duas casas à
 * frente, de olho no inimigo. Sem espaço em pé, deita para um dos lados.
 */
function placeSerpent(s: BattleState, dragon: Unit, blocked: Set<string>): void {
  const tail = { x: dragon.x, y: dragon.y };
  const own = new Set([key(tail)]);
  const ok = (p: Pos) => own.has(key(p)) || free(s, blocked, p);
  for (const d of [UP, 1, 3] as Dir[]) {
    const mid = add(tail, d);
    const head = add(mid, d);
    if (!ok(mid) || !ok(head)) continue;
    dragon.x = head.x;
    dragon.y = head.y;
    dragon.body = [mid, tail];
    dragon.facing = d;
    return;
  }
  dragon.body = [];
}

// ------------------------------------------------------------------ consultas para a interface

export function skillLogic(u: Unit, slot: SkillSlot): SkillLogic | undefined {
  return logicFor(u, slot);
}

/**
 * Casas aonde o herói pode andar. Agir zera o movimento (em `applyCommand`); o que ele tiver depois
 * de agir é bônus e pode ser andado: Galope do Sagitário, Coice do Potro, Brincadeira do Golfinho.
 */
export function moveOptions(s: BattleState, unitId: string): Map<string, Pos[]> {
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.mp <= 0) return new Map();
  return reachable(s, u, u.mp);
}

export function skillTargets(s: BattleState, unitId: string, slot: SkillSlot, picks: Pos[] = []): Pos[] {
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.acted) return [];
  if (slot === "ult" && (u.ultCost === 0 || u.ult < u.ultCost)) return [];
  const logic = skillLogic(u, slot);
  if (!logic) return [];
  // Só oferece a escolha que dá para levar até o fim: numa ação de vários passos, um primeiro alvo
  // sem segundo possível (o Cordão com um aliado só) deixaria o jogador preso no meio da mira.
  const completes = (chosen: Pos[]): boolean =>
    chosen.length >= logic.steps || logic.targets(s, u, chosen).some((p) => completes([...chosen, p]));
  const options = logic.targets(s, u, picks);
  return picks.length + 1 >= logic.steps ? options : options.filter((p) => completes([...picks, p]));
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
    // Agir encerra o movimento (salvo o Galope do Sagitário e a Fuga da Ema, 3º Despertar). Marcado
    // ANTES de resolver: a Caçada do Órion pode devolver a ação. Os Gêmeos dividem a ação.
    u.acted = true;
    if (!keepsMove(u)) u.mp = 0;
    const twin = u.twin ? byId(s, u.twin) : undefined;
    if (twin) {
      twin.acted = true;
      twin.mp = 0;
    }
    if (cmd.slot === "ult") {
      u.ult = 0;
      ctx.events.push({ t: "ult", id: u.id });
    }
    const origin = { x: u.x, y: u.y };
    logic.resolve(ctx, u, cmd.picks);
    if (cmd.slot === "skill" && u.ultCost > 0) u.ult = Math.min(u.ultCost, u.ult + 1);
    if (twin) twin.ult = u.ult;
    // Fica de frente para a última mira. Mira por direção: a direção apontada, de onde mirou (o
    // Escorpião passa do alvo e segue olhando para a frente). Mira por casa: de onde terminou (o
    // Salto do Escorpião cai ao lado do alvo e olha para ele); se terminou na própria casa mirada
    // (Cassiopeia trocando a si mesma), vale de onde mirou.
    const last = cmd.picks[cmd.picks.length - 1]!;
    const from = logic.aim === "cell" && !same(u, last) ? { x: u.x, y: u.y } : origin;
    face(u, from, last);
  } else if (cmd.type === "transform") {
    const u = byId(s, cmd.unitId);
    if (!u || !canTransform(s, cmd.unitId)) throw new Error(`troca de forma inválida de ${cmd.unitId}`);
    transform(ctx, u);
  } else {
    endPlayerTurn(ctx);
    s.phase = "enemy";
    s.enemyCursor = 0;
    ctx.events.push({ t: "phase", phase: "enemy", turn: s.turn });
  }
  // Quem passou a mirar o Touro ou o Pavão (Provocação, Rumo...) fica marcado.
  markAimers(ctx);
  settle(ctx);
  recordTally(s, ctx.events, cmd.type === "endTurn" ? null : cmd.unitId);
  return { state: s, events: ctx.events };
}

/** Agir não encerra o movimento: Galope do Sagitário e Fuga da Ema (Sargas, 3º Despertar). */
const keepsMove = (u: Unit) => u.kind === "sagitario" || (u.kind === "ema" && aw(u, 3));

/** Duas Naturezas (Capricórnio): pode trocar de forma no turno do jogador, sem gastar ação. */
export function canTransform(s: BattleState, unitId: string): boolean {
  const u = byId(s, unitId);
  return !!u && s.phase === "player" && u.side === "hero" && u.kind === "capricornio" && alive(u);
}

/**
 * Cabra é Guardião (armadura); Peixe é Místico (+2 de movimento). Ir e voltar não rende movimento: a
 * Cabra devolve os 2 que o Peixe ganhou. Quem já agiu não ganha o movimento.
 */
function transform(ctx: Ctx, u: Unit): void {
  const toFish = (u.form ?? "cabra") === "cabra";
  u.form = toFish ? "peixe" : "cabra";
  // Cabra-Peixe (Deneb Algedi, 6º Despertar): as duas naturezas valem sempre; só a habilidade troca.
  if (!aw(u, 6)) {
    u.armor += toFish ? -1 : 1;
    u.move += toFish ? 2 : -2;
    u.mp = toFish ? (u.acted ? u.mp : u.mp + 2) : Math.max(0, u.mp - 2);
  }
  ctx.events.push({ t: "form", id: u.id, form: u.form });
  // Muda (Nashira, 3º Despertar): 1 de escudo na troca, uma vez por turno.
  const tag = `muda@${ctx.s.turn}`;
  if (!aw(u, 3) || hasFlag(u, tag)) return;
  u.flags = [...(u.flags ?? []).filter((f) => !f.startsWith("muda@")), tag];
  proc(ctx, u, 3);
  addShield(ctx, u, 1);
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
    recordTally(s, ctx.events, u.id);
    return { state: s, events: ctx.events };
  }

  // Peçonha Viva (Yed Posterior, 3º Despertar do Ofiúco): o veneno nos inimigos fere 3.
  const potent = heroes(s).some((h) => h.kind === "ofiuco" && aw(h, 3));
  for (const u of s.units) {
    if (!alive(u) || u.poison <= 0) continue;
    damage(ctx, u, potent && u.side === "enemy" ? 3 : 2, { via: "poison" });
    u.poison--;
  }
  settle(ctx);
  if (s.phase !== "enemy") {
    recordTally(s, ctx.events, null);
    return { state: s, events: ctx.events };
  }

  tickRound(ctx);
  planEnemies(ctx);
  s.turn++;
  s.phase = "player";
  s.huntUsed = false;
  startPlayerTurn(ctx);
  ctx.events.push({ t: "phase", phase: "player", turn: s.turn });
  recordTally(s, ctx.events, null);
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
