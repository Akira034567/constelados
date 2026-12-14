import { recordTally } from "./tally";
import { ultCostFor } from "../../data/awakenings";
import type { EncounterDef } from "../../data/encounters";
import { familiesOf, familyCounts, HEROES, type HeroId } from "../../data/heroes";
import { seedState, type RngState } from "../rng";
import { DOWN, UP, type Dir, type Pos } from "../types";
import { addShield, aw, damage, makeEnemy, moveAlong, proc, type Ctx } from "./effects";
import { executeIntent, planEnemies } from "./enemyAi";
import { flipBattle, flipCommand, flipEvents, flipPos } from "./frame";
import { add, alive, byId, cells, dirTo, enemies, face, heroes, inBounds, isFoe, key, manhattan, reachable, same, unitAt } from "./grid";
import { applySquadBonuses, endPlayerTurn, markAimer, markAimers, startPlayerTurn, targetable } from "./passives";
import { hasFlag, tickRound } from "./status";
import { logicFor, type SkillLogic } from "./skills";
import type { BattleEvent, BattleState, Command, EnemyBoost, SkillSlot, StepResult, Unit } from "./types";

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
  /** Cooperativo: quem comanda o herói (0 = anfitrião, 1 = convidado). Ausente: um jogador só. */
  player?: 0 | 1;
}

export interface BattleSetup {
  heroes: HeroSetup[];
  encounter: EncounterDef;
  seed: RngState | string;
  /** Nível dos inimigos (1 se ausente). */
  enemyLevel?: number;
  /** Reforço dos inimigos (capítulos altos da Carta Celeste). */
  enemyBoost?: EnemyBoost;
  /** Vagas da formação no lugar de `deployCells` (o raide tem 8: um bloco de 4 de cada lado). */
  deploy?: Pos[];
  /** Raide: os dois primeiros Eclipses do encontro são os Eclipses Gêmeos (só caem juntos). */
  twinEclipses?: boolean;
}

/** O reforço muda alguma coisa (senão nem entra no estado, como nas lutas sem reforço). */
const boosts = (b: EnemyBoost) => b.hp !== 1 || b.atk !== 0 || !!b.shield || !!b.armor || !!b.move;

export function createBattle(setup: BattleSetup): StepResult {
  const w = setup.encounter.size?.w ?? GRID_W;
  const h = setup.encounter.size?.h ?? GRID_H;
  const deploy = setup.deploy ?? deployCells(w, h);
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

  // Casas que os inimigos do encontro vão ocupar: as peças extras (Gêmeos, Dragão) não entram nelas.
  const blocked = new Set(
    setup.encounter.enemies.flatMap((e) => {
      const size = e.kind === "eclipse" ? 2 : 1;
      return cells({ x: e.at.x, y: e.at.y, size }).map(key);
    }),
  );
  for (const p of deploy) blocked.add(key(p));

  placeSquad(s, setup.heroes, deploy);
  finishSquads(s, blocked);
  for (const e of setup.encounter.enemies) s.units.push(makeEnemy(s, e.kind, e.at, setup.enemyLevel ?? 1));
  if (setup.twinEclipses) {
    const pair = s.units.filter((u) => u.kind === "eclipse").slice(0, 2);
    if (pair.length === 2) s.twinEclipses = [pair[0]!.id, pair[1]!.id];
  }

  const ctx: Ctx = { s, events: [] };
  planEnemies(ctx);
  startPlayerTurn(ctx);
  return { state: s, events: ctx.events };
}

/** Prefixo do id das peças de um lado: `h:` (o time de baixo / o anfitrião), `t1:` no duelo, `p1:` no cooperativo. */
const idPrefix = (team: 0 | 1 | undefined, player: 0 | 1 | undefined) => (team === 1 ? "t1:" : player === 1 ? "p1:" : "h:");

/**
 * Põe um esquadrão nas vagas `deploy` (a vaga N do Esquadrão é a casa N). Os bônus de família contam
 * só os heróis desta lista: no duelo, cada time chama uma vez com os seus. `team`: o time no duelo
 * (ausente no PvE e no cooperativo). Libra (Fiel) conta como Boreal, Austral e Zodíaco.
 */
export function placeSquad(s: BattleState, squad: HeroSetup[], deploy: Pos[], team?: 0 | 1): void {
  const families = familyCounts(squad.map((h) => h.heroId));
  const inFamily = (id: HeroId, family: string) => familiesOf(id).some((f) => f === family);
  const aurora = (families.get("boreal") ?? 0) >= 2;
  const cruzeiro = (families.get("austral") ?? 0) >= 2;
  const ecliptica = (families.get("zodiaco") ?? 0) >= 2;

  // A ordem das unidades segue a das vagas: os cartões do HUD ficam na ordem da formação.
  const placed = squad.map((h, i) => ({ h, slot: h.slot ?? i })).sort((a, b) => a.slot - b.slot);
  const taken = new Set<number>();
  for (const { h, slot } of placed) {
    const def = HEROES[h.heroId];
    // Vaga repetida ou fora da formação: vai para a primeira livre.
    const free = !taken.has(slot) && deploy[slot] ? slot : deploy.findIndex((_, i) => !taken.has(i));
    taken.add(free);
    const at = deploy[free]!;
    s.units.push({
      id: `${idPrefix(team, h.player)}${h.heroId}`,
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
      // O esquadrão entra de frente para a câmera (a dele: o time de cima olha para cima); vira ao
      // andar ou mirar.
      facing: team === 1 ? UP : DOWN,
      ...(team !== undefined ? { team } : {}),
      ...(h.player !== undefined ? { player: h.player } : {}),
      ...((h.heroId as string) === "capricornio" ? { form: "cabra" as const } : {}),
    });
  }
}

/**
 * Depois de pôr os esquadrões: as peças extras (Pólux, o corpo do Dragão) e os bônus de esquadrão.
 * `blocked`: casas reservadas (inimigos que ainda vão entrar, vagas da formação).
 */
export function finishSquads(s: BattleState, blocked: Set<string>): void {
  for (const u of [...s.units]) {
    if (u.side !== "hero") continue;
    if (u.kind === "gemeos") placeTwin(s, u, blocked);
    if (u.kind === "dragao") placeSerpent(s, u, blocked);
    // Cabra-Peixe (Deneb Algedi, 6º Despertar): a Cabra já começa com o movimento do Peixe.
    if (u.kind === "capricornio" && aw(u, 6)) {
      u.move += 2;
      u.mp += 2;
    }
  }
  applySquadBonuses(s);
}

const free = (s: BattleState, blocked: Set<string>, p: Pos) => inBounds(s, p) && !blocked.has(key(p)) && !s.units.some((u) => cells(u).some((c) => same(c, p)));

/** Uma direção vista pelo time da peça: no time de cima do duelo, girada 180°. */
const teamDir = (u: Unit, d: Dir): Dir => (u.team === 1 ? (((d + 2) % 4) as Dir) : d);

/**
 * Gêmeos (a regra quebrada: um herói é uma peça): Pólux entra numa casa livre colada em Castor,
 * com a mesma barra de HP e a mesma ação.
 */
function placeTwin(s: BattleState, castor: Unit, blocked: Set<string>): void {
  const spot = ([3, 1, 0, 2] as Dir[]).map((d) => add(castor, teamDir(castor, d))).find((p) => free(s, blocked, p));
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
  for (const raw of [UP, 1, 3] as Dir[]) {
    const d = teamDir(dragon, raw);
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

/*
 * Estado girado (`flipped`, a vista do time 1 no duelo): as consultas e os comandos aceitam e devolvem
 * casas da vista, e por dentro resolvem no referencial absoluto. A prévia na vista é exata por
 * construção: é o mesmo cálculo do servidor, girado.
 */

/**
 * Casas aonde o herói pode andar. Agir zera o movimento (em `applyCommand`); o que ele tiver depois
 * de agir é bônus e pode ser andado: Galope do Sagitário, Coice do Potro, Brincadeira do Golfinho.
 */
export function moveOptions(s: BattleState, unitId: string): Map<string, Pos[]> {
  if (s.flipped) {
    const out = new Map<string, Pos[]>();
    for (const path of moveOptions(flipBattle(s), unitId).values()) {
      const turned = path.map((p) => flipPos(s, p));
      out.set(key(turned[turned.length - 1]!), turned);
    }
    return out;
  }
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.mp <= 0) return new Map();
  return reachable(s, u, u.mp);
}

export function skillTargets(s: BattleState, unitId: string, slot: SkillSlot, picks: Pos[] = []): Pos[] {
  if (s.flipped) {
    const turn = (p: Pos) => flipPos(s, p);
    return skillTargets(flipBattle(s), unitId, slot, picks.map(turn)).map(turn);
  }
  const u = byId(s, unitId);
  if (!u || s.phase !== "player" || u.side !== "hero" || !alive(u) || u.acted) return [];
  if (slot === "ult" && (u.ultCost === 0 || u.ult < u.ultCost)) return [];
  const logic = skillLogic(u, slot);
  if (!logic) return [];
  // Só oferece a escolha que dá para levar até o fim: numa ação de vários passos, um primeiro alvo
  // sem segundo possível (o Cordão com um aliado só) deixaria o jogador preso no meio da mira. No
  // duelo, os passos seguintes contam só alvos que podem ser mirados (`openTargets`).
  const next = (chosen: Pos[]): Pos[] => (s.pvp ? openTargets(s, u, logic, chosen) : logic.targets(s, u, chosen));
  const completes = (chosen: Pos[]): boolean => chosen.length >= logic.steps || next(chosen).some((p) => completes([...chosen, p]));
  const options = s.pvp ? duelTargets(s, u, slot, logic, picks) : logic.targets(s, u, picks);
  return picks.length + 1 >= logic.steps ? options : options.filter((p) => completes([...picks, p]));
}

// ------------------------------------------------------------------ duelo: miras entre heróis

/** Camuflagem e Polo Discreto no duelo: o herói adversário que não pode ser mirado não é alvo direto. */
function openTargets(s: BattleState, u: Unit, logic: SkillLogic, picks: Pos[]): Pos[] {
  return logic.targets(s, u, picks).filter((p) => {
    const o = unitAt(s, p);
    return !o || !isFoe(o, u) || targetable(s, o);
  });
}

/**
 * Alvos no duelo. Provocado (`Unit.taunted`): se alguma sequência de escolhas alcança quem provocou,
 * só as que alcançam ficam (simuladas uma a uma); se nenhuma alcança, a habilidade fica livre.
 */
function duelTargets(s: BattleState, u: Unit, slot: SkillSlot, logic: SkillLogic, picks: Pos[]): Pos[] {
  const options = openTargets(s, u, logic, picks);
  const provoker = u.taunted ? byId(s, u.taunted) : undefined;
  if (!provoker || !alive(provoker) || !isFoe(provoker, u) || picks.length >= logic.steps) return options;
  const reaching = options.filter((p) => reaches(s, u, slot, logic, [...picks, p], provoker.id));
  return reaching.length > 0 ? reaching : options;
}

/** Alguma forma de terminar estas escolhas alcança a peça `targetId`? */
function reaches(s: BattleState, u: Unit, slot: SkillSlot, logic: SkillLogic, picks: Pos[], targetId: string): boolean {
  if (picks.length < logic.steps) return openTargets(s, u, logic, picks).some((p) => reaches(s, u, slot, logic, [...picks, p], targetId));
  const ctx: Ctx = { s: structuredClone(s), events: [] };
  useSkill(ctx, byId(ctx.s, u.id)!, slot, logic, picks);
  return reachedIds(ctx.events).has(targetId);
}

/** Peças que uma habilidade alcançou: feriu (mesmo zerado), deslocou, envenenou, atordoou, provocou... */
export function reachedIds(events: BattleEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    switch (e.t) {
      case "damage":
      case "immune":
      case "push":
      case "bump":
      case "teleport":
      case "status":
      case "stun":
      case "poison":
      case "death":
      case "taunt":
        out.add(e.id);
    }
  }
  return out;
}

/** No duelo, quem usou habilidade fica anotado em cada adversário que ela alcançou (`Unit.aimedBy`). */
function noteAims(ctx: Ctx, u: Unit): void {
  for (const id of reachedIds(ctx.events)) {
    const o = byId(ctx.s, id);
    if (!o || !isFoe(o, u) || o.aimedBy?.includes(u.id)) continue;
    o.aimedBy = [...(o.aimedBy ?? []), u.id];
  }
  markAimer(ctx, u);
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

/**
 * Aplica um comando do jogador sobre uma cópia do estado. Também serve de prévia exata. Num estado
 * girado (`flipped`), o comando e os eventos estão nas casas da vista.
 */
export function applyCommand(state: BattleState, cmd: Command): StepResult {
  if (state.flipped) {
    const r = applyCommand(flipBattle(state), flipCommand(state, cmd));
    return { state: flipBattle(r.state), events: flipEvents(r.state, r.events) };
  }
  const s = structuredClone(state);
  const ctx: Ctx = { s, events: [] };
  if (s.phase !== "player") throw new Error(`comando fora do turno do jogador (${s.phase})`);
  if (s.pvp && cmd.type === "endTurn") throw new Error("no duelo, a rodada termina pelo duelo (duelCommand)");

  if (cmd.type === "move") {
    const u = byId(s, cmd.unitId);
    const path = moveOptions(s, cmd.unitId).get(key(cmd.to));
    if (!u || !path) throw new Error(`movimento inválido de ${cmd.unitId}`);
    u.mp -= path.length - 1;
    moveAlong(ctx, u, path);
  } else if (cmd.type === "skill") {
    // O comando pode vir de fora (o duelo e o cooperativo recebem do aparelho): um `slot` estranho
    // cairia na lógica da ultimate sem a conferência da carga.
    if (cmd.slot !== "skill" && cmd.slot !== "ult") throw new Error(`habilidade inválida: ${String(cmd.slot)}`);
    const u = byId(s, cmd.unitId);
    const logic = u && skillLogic(u, cmd.slot);
    if (!u || !logic || cmd.picks.length !== logic.steps) throw new Error(`habilidade inválida de ${cmd.unitId}`);
    cmd.picks.forEach((pick, i) => {
      const options = skillTargets(s, u.id, cmd.slot, cmd.picks.slice(0, i));
      if (!options.some((p) => same(p, pick))) throw new Error(`alvo inválido para ${u.id}`);
    });
    useSkill(ctx, u, cmd.slot, logic, cmd.picks);
    if (s.pvp) noteAims(ctx, u);
  } else if (cmd.type === "transform") {
    const u = byId(s, cmd.unitId);
    if (!u || !canTransform(s, cmd.unitId)) throw new Error(`troca de forma inválida de ${cmd.unitId}`);
    transform(ctx, u);
  } else if (cmd.type === "endTurn") {
    endPlayerTurn(ctx);
    s.phase = "enemy";
    s.enemyCursor = 0;
    ctx.events.push({ t: "phase", phase: "enemy", turn: s.turn });
  } else throw new Error(`comando desconhecido: ${String((cmd as { type?: unknown }).type)}`);
  // Quem passou a mirar o Touro ou o Pavão (Provocação, Rumo...) fica marcado. No duelo, quem os
  // alcançou com uma habilidade (`noteAims`).
  if (!s.pvp) markAimers(ctx);
  settle(ctx);
  recordTally(s, ctx.events, cmd.type === "endTurn" ? null : cmd.unitId);
  s.log = [...(state.log ?? []), structuredClone(cmd)];
  return { state: s, events: ctx.events };
}

/** Usa uma habilidade já conferida (as escolhas são válidas). */
function useSkill(ctx: Ctx, u: Unit, slot: SkillSlot, logic: SkillLogic, picks: Pos[]): void {
  const s = ctx.s;
  // Agir encerra o movimento (salvo o Galope do Sagitário e a Fuga da Ema, 3º Despertar). Marcado
  // ANTES de resolver: a Caçada do Órion pode devolver a ação. Os Gêmeos dividem a ação.
  u.acted = true;
  if (!keepsMove(u)) u.mp = 0;
  const twin = u.twin ? byId(s, u.twin) : undefined;
  if (twin) {
    twin.acted = true;
    twin.mp = 0;
  }
  if (slot === "ult") {
    u.ult = 0;
    ctx.events.push({ t: "ult", id: u.id });
  }
  const origin = { x: u.x, y: u.y };
  logic.resolve(ctx, u, picks);
  if (slot === "skill" && u.ultCost > 0) u.ult = Math.min(u.ultCost, u.ult + 1);
  if (twin) twin.ult = u.ult;
  // Fica de frente para a última mira. Mira por direção: a direção apontada, de onde mirou (o
  // Escorpião passa do alvo e segue olhando para a frente). Mira por casa: de onde terminou (o
  // Salto do Escorpião cai ao lado do alvo e olha para ele); se terminou na própria casa mirada
  // (Cassiopeia trocando a si mesma), vale de onde mirou.
  const last = picks[picks.length - 1]!;
  const from = logic.aim === "cell" && !same(u, last) ? { x: u.x, y: u.y } : origin;
  face(u, from, last);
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
  if (state.flipped) {
    const r = advanceEnemyPhase(flipBattle(state));
    return { state: flipBattle(r.state), events: flipEvents(r.state, r.events) };
  }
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

  tickPoison(ctx);
  settle(ctx);
  if (s.phase !== "enemy") {
    recordTally(s, ctx.events, null);
    return { state: s, events: ctx.events };
  }

  reviveTwinEclipse(ctx);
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

/**
 * O veneno do fim da rodada: 2 em cada envenenado. Peçonha Viva (Yed Posterior, 3º Despertar do
 * Ofiúco): 3 em quem é adversário de um Ofiúco com ela (contado antes: quem cai no meio ainda vale).
 */
export function tickPoison(ctx: Ctx): void {
  const s = ctx.s;
  const potent = heroes(s).filter((h) => h.kind === "ofiuco" && aw(h, 3));
  for (const u of s.units) {
    if (!alive(u) || u.poison <= 0) continue;
    damage(ctx, u, potent.some((o) => isFoe(o, u)) ? 3 : 2, { via: "poison" });
    u.poison--;
  }
}

/**
 * Raide: os Eclipses Gêmeos só caem juntos. O que caiu sozinho volta no fim da rodada com metade do
 * HP, limpo, na casa livre mais perto de onde caiu.
 */
function reviveTwinEclipse(ctx: Ctx): void {
  const s = ctx.s;
  const pair = (s.twinEclipses ?? []).map((id) => byId(s, id));
  if (pair.length !== 2 || pair.some((e) => !e)) return;
  const fallen = (pair as Unit[]).filter((e) => !alive(e));
  if (fallen.length !== 1) return;
  const e = fallen[0]!;
  const spots: Pos[] = [];
  for (let y = 0; y + e.size <= s.h; y++)
    for (let x = 0; x + e.size <= s.w; x++) {
      const anchor = { x, y };
      if (cells({ ...anchor, size: e.size }).every((c) => inBounds(s, c) && !unitAt(s, c))) spots.push(anchor);
    }
  const at = spots.sort((a, b) => manhattan(a, e) - manhattan(b, e) || a.y - b.y || a.x - b.x)[0];
  if (!at) return;
  Object.assign(e, { x: at.x, y: at.y, hp: Math.ceil(e.maxHp / 2), shield: 0, poison: 0, rooted: 0, marked: 0, stunned: 0, weak: 0 });
  delete e.markedBy;
  ctx.events.push({ t: "revive", id: e.id, at, hp: e.hp });
}

/** Fim de luta: sem inimigos é vitória (mesmo que caia junto o último herói); sem heróis, derrota. */
function settle(ctx: Ctx): void {
  const s = ctx.s;
  // No duelo, quem decide o fim é o duelo (eliminação, morte súbita, pontos na rodada 12).
  if (s.pvp) return;
  if (s.phase === "won" || s.phase === "lost") return;
  if (enemies(s).length === 0) {
    s.phase = "won";
    ctx.events.push({ t: "phase", phase: "won", turn: s.turn });
  } else if (heroes(s).length === 0) {
    s.phase = "lost";
    ctx.events.push({ t: "phase", phase: "lost", turn: s.turn });
  }
}
