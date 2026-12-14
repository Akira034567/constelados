import { ARENAS } from "../../data/arenas";
import { DUEL_ROUNDS, DUEL_TIMEOUTS, ECLIPSE_START, PVP_HP_MULTIPLIER, pvpTuning } from "../../data/pvp";
import { seedState } from "../rng";
import type { Pos } from "../types";
import { applyCommand, deployCells, finishSquads, placeSquad, tickPoison, type HeroSetup } from "../battle/battle";
import { damage, type Ctx } from "../battle/effects";
import { flipBattle, flipCommand, flipEvents, flipPos } from "../battle/frame";
import { alive, byId, cells, inBounds, key, squadOf, teamOf } from "../battle/grid";
import { endPlayerTurn, startPlayerTurn } from "../battle/passives";
import { hasFlag, tickRound } from "../battle/status";
import type { BattleEvent, BattleState, Unit } from "../battle/types";
import type { DuelCommand, DuelEvent, DuelSetup, DuelState, DuelStep, DuelTeam, EngineCommand } from "./types";

/*
 * Duelo (PvP): dois esquadrões, ativações alternadas. Na vez dele, o time ativa um herói, que anda e
 * age como no PvE, e encerra; a vez passa ao outro. Quem abre a rodada é sempre `first`. A rodada
 * acaba quando os dois times ativaram (ou abriram mão de) todos os heróis de pé: os efeitos de fim de
 * turno dos dois times, o veneno, o Eclipse e o desconto dos estados. Vence quem eliminar o outro;
 * na rodada 12 sem eliminação, quem tiver mais HP (em %, na média dos heróis). Empate existe.
 *
 * Tudo puro: cada função devolve um estado novo, e o mesmo setup com os mesmos comandos dá o mesmo
 * duelo (`replayDuel`).
 */

const other = (t: DuelTeam): DuelTeam => (t === 0 ? 1 : 0);

/** A peça principal de um herói: o Castor, para o Pólux; ela mesma, para os outros. */
const leadOf = (s: BattleState, u: Unit): Unit => (u.twin && u.id.endsWith(":polux") ? (byId(s, u.twin) ?? u) : u);

/** As peças de um herói (os Gêmeos são duas). */
const piecesOf = (s: BattleState, lead: Unit): Unit[] => {
  const twin = lead.twin ? byId(s, lead.twin) : undefined;
  return twin ? [lead, twin] : [lead];
};

/** Heróis de pé de um time (uma entrada por herói). */
const leadsOf = (s: BattleState, team: DuelTeam): Unit[] => squadOf(s, team).filter((u) => leadOf(s, u) === u);

/** Ativações que o time ainda tem nesta rodada. */
export function remainingActivations(d: DuelState, team: DuelTeam): number {
  const open = leadsOf(d.battle, team).filter((u) => !d.activated.includes(u.id)).length;
  return Math.max(0, open - d.passes[team]);
}

/** Heróis que o time pode ativar agora (na vez dele, sem ninguém ativo). */
export function activatable(d: DuelState, team: DuelTeam): string[] {
  if (d.winner !== null || d.turn !== team || d.active || remainingActivations(d, team) === 0) return [];
  const open = leadsOf(d.battle, team).filter((u) => !d.activated.includes(u.id));
  // Atraso (Relógio): o herói atrasado só ativa quando não sobra outro do time por ativar.
  const late = (u: Unit) => hasFlag(u, `atraso@${d.round}`);
  const punctual = open.filter((u) => !late(u));
  return (punctual.length > 0 ? punctual : open).map((u) => u.id);
}

// ------------------------------------------------------------------ montagem

/** O herói com o ajuste do duelo (`data/pvp.ts`): HP e ataque. O custo do ultimate vem depois. */
function tuned(h: HeroSetup): HeroSetup {
  const t = pvpTuning(h.heroId);
  const scale = (n: number) => Math.max(1, Math.round(n * PVP_HP_MULTIPLIER * t.hp));
  const maxHp = scale(h.maxHp);
  return { ...h, maxHp, hp: maxHp, atk: Math.max(0, h.atk + t.atk) };
}

export function createDuel(setup: DuelSetup): DuelStep {
  const arena = ARENAS[setup.arena];
  if (!arena) throw new Error(`arena desconhecida: ${setup.arena}`);
  for (const team of setup.teams) {
    if (team.length < 1 || team.length > 4) throw new Error("cada time leva de 1 a 4 heróis");
    if (new Set(team.map((h) => h.heroId)).size !== team.length) throw new Error("herói repetido no mesmo time");
  }
  const s: BattleState = {
    w: arena.w,
    h: arena.h,
    turn: 1,
    turnGoal: DUEL_ROUNDS,
    phase: "player",
    units: [],
    intents: [],
    rng: typeof setup.seed === "string" ? seedState(setup.seed) : [...setup.seed],
    nextId: 1,
    huntUsed: false,
    enemyCursor: 0,
    pvp: { active: null },
    ...(arena.walls.length ? { walls: arena.walls.map((p) => ({ x: p.x, y: p.y })) } : {}),
  };
  // O time 1 entra nas vagas do time 0 giradas 180°: a mesma formação, vista do outro lado.
  const deploy0 = deployCells(arena.w, arena.h);
  const deploy1 = deploy0.map((p) => flipPos(s, p));
  placeSquad(s, setup.teams[0].map(tuned), deploy0, 0);
  placeSquad(s, setup.teams[1].map(tuned), deploy1, 1);
  for (const u of s.units) {
    const delta = pvpTuning(u.kind as HeroSetup["heroId"]).ultCost;
    if (u.ultCost > 0 && delta !== 0) u.ultCost = Math.max(1, u.ultCost + delta);
  }
  finishSquads(s, new Set([...deploy0, ...deploy1].map(key)));
  // Quem joga em segundo começa com 1 de carga a mais.
  for (const u of squadOf(s, other(setup.first))) if (u.ultCost > 0) u.ult = Math.min(u.ultCost, u.ult + 1);

  const d: DuelState = {
    battle: s,
    arena: arena.id,
    round: 1,
    first: setup.first,
    turn: setup.first,
    active: null,
    activated: [],
    passes: [0, 0],
    timeouts: [0, 0],
    undo: null,
    winner: null,
    end: null,
    log: [],
  };
  const events: DuelEvent[] = [];
  startRound(d, events);
  return { state: d, events };
}

/** Refaz um duelo a partir do setup e dos comandos aceitos (o servidor confere assim). */
export function replayDuel(setup: DuelSetup, log: DuelState["log"]): DuelState {
  let d = createDuel(setup).state;
  for (const { team, cmd } of log) d = duelCommand(d, team, cmd).state;
  return d;
}

// ------------------------------------------------------------------ vista

/**
 * A luta como o time a vê: para o time 0, como está; para o time 1, girada 180° (o time dele embaixo).
 * Na vista, `applyCommand`, `moveOptions`, `skillTargets`, `canUse` e `aimTarget` do motor funcionam
 * direto, nas casas da vista: a prévia é exata (é o mesmo cálculo do servidor, girado).
 */
export function duelView(d: DuelState, team: DuelTeam): BattleState {
  return team === 1 ? flipBattle(d.battle) : structuredClone(d.battle);
}

/** Uma casa da vista do time para o referencial absoluto (e vice-versa: o giro é a própria inversa). */
export function fromView(d: DuelState, team: DuelTeam, p: Pos): Pos {
  return team === 1 ? flipPos(d.battle, p) : { x: p.x, y: p.y };
}
export const toView = fromView;

/** Eventos do duelo (absolutos) nas casas da vista do time. */
export function viewEvents(d: DuelState, team: DuelTeam, events: DuelEvent[]): DuelEvent[] {
  if (team === 0) return events.map((e) => ({ ...e }));
  const isBattle = (e: DuelEvent): e is BattleEvent => !DUEL_ONLY.has(e.t);
  return events.map((e) => (isBattle(e) ? flipEvents(d.battle, [e])[0]! : { ...e }));
}
const DUEL_ONLY = new Set<DuelEvent["t"]>(["activate", "finish", "pass", "timeout", "undo", "turn", "round", "end"]);

// ------------------------------------------------------------------ comandos

/**
 * Aplica um comando do time `team`. Recusa (lança erro) o que vier fora da vez, sem herói ativo, de
 * peça que não é a ativa ou inválido para o motor. Devolve o estado novo e os eventos (absolutos).
 */
export function duelCommand(state: DuelState, team: DuelTeam, cmd: DuelCommand): DuelStep {
  if (state.winner !== null) throw new Error("o duelo já acabou");
  const d = structuredClone(state);
  const events: DuelEvent[] = [];

  if (cmd.type === "resign") {
    finishDuel(d, other(team), "resign", events);
  } else {
    if (d.turn !== team) throw new Error(`não é a vez do time ${team}`);
    switch (cmd.type) {
      case "activate":
        activate(d, team, cmd.unitId, events);
        break;
      case "undo": {
        if (!d.active || !d.undo) throw new Error("nada a desfazer (o herói já agiu, ou não há herói ativo)");
        d.battle = structuredClone(d.undo);
        events.push({ t: "undo", team, id: d.active });
        break;
      }
      case "finish":
        if (!d.active) throw new Error("nenhum herói ativo para encerrar");
        d.timeouts[team] = 0;
        finishActivation(d, team, events);
        break;
      case "pass":
        d.timeouts[team] = 0;
        if (d.active) finishActivation(d, team, events);
        else pass(d, team, events);
        break;
      case "timeout": {
        const streak = d.timeouts[team] + 1;
        if (d.active) finishActivation(d, team, events);
        else pass(d, team, events);
        d.timeouts[team] = streak;
        events.push({ t: "timeout", team, streak });
        if (streak >= DUEL_TIMEOUTS && d.winner === null) finishDuel(d, other(team), "timeout", events);
        break;
      }
      default:
        engine(d, team, cmd, events);
    }
  }
  d.log.push({ team, cmd: structuredClone(cmd) });
  return { state: d, events };
}

function activate(d: DuelState, team: DuelTeam, unitId: string, events: DuelEvent[]): void {
  if (d.active) throw new Error(`já há um herói ativo (${d.active})`);
  const s = d.battle;
  const piece = byId(s, unitId);
  if (!piece || piece.side !== "hero" || teamOf(piece) !== team || !alive(piece)) throw new Error(`peça inválida para ativar: ${unitId}`);
  const lead = leadOf(s, piece);
  if (!activatable(d, team).includes(lead.id)) throw new Error(`${lead.id} não pode ser ativado agora`);
  d.active = lead.id;
  s.pvp = { active: lead.id };
  events.push({ t: "activate", team, id: lead.id });
  // Atordoado ainda por perder a ação (2): perde a desta ativação (pode andar).
  if (lead.stunned === 2) {
    for (const p of piecesOf(s, lead)) {
      p.acted = true;
      p.stunned = 1;
      events.push({ t: "status", id: p.id, status: "stunned", turns: 1 });
    }
  }
  d.undo = structuredClone(s);
}

function engine(d: DuelState, team: DuelTeam, cmd: EngineCommand, events: DuelEvent[]): void {
  const s = d.battle;
  if (!d.active) throw new Error("ative um herói antes de mandar comandos");
  const lead = byId(s, d.active)!;
  if (!piecesOf(s, lead).some((p) => p.id === cmd.unitId)) throw new Error(`${cmd.unitId} não é o herói ativo`);
  const abs = team === 1 ? (flipCommand(s, cmd) as EngineCommand) : cmd;
  const r = applyCommand(s, abs);
  d.battle = r.state;
  events.push(...r.events);
  // Agiu: não há mais o que desfazer (a habilidade mexeu no tabuleiro dos dois).
  if (cmd.type === "skill") d.undo = null;
  if (checkElimination(d, events)) return;
  // O herói ativo caiu na própria ativação (Casco de Espinhos, Peçonha...): a ativação acaba.
  const now = byId(d.battle, d.active!)!;
  if (!piecesOf(d.battle, now).some(alive)) finishActivation(d, team, events);
}

function pass(d: DuelState, team: DuelTeam, events: DuelEvent[]): void {
  if (remainingActivations(d, team) === 0) throw new Error("não há ativação para passar");
  d.passes[team]++;
  events.push({ t: "pass", team });
  nextTurn(d, team, events);
}

function finishActivation(d: DuelState, team: DuelTeam, events: DuelEvent[]): void {
  const s = d.battle;
  const lead = byId(s, d.active!)!;
  // A Provocação vale para uma ativação: a que acabou de acontecer.
  for (const p of piecesOf(s, lead)) delete p.taunted;
  d.activated.push(lead.id);
  d.active = null;
  d.undo = null;
  s.pvp = { active: null };
  events.push({ t: "finish", team, id: lead.id });
  nextTurn(d, team, events);
}

/** A vez passa ao outro time, se ele ainda tem ativação; senão segue com este; senão a rodada acaba. */
function nextTurn(d: DuelState, team: DuelTeam, events: DuelEvent[]): void {
  if (d.winner !== null) return;
  if (remainingActivations(d, other(team)) > 0) d.turn = other(team);
  else if (remainingActivations(d, team) > 0) d.turn = team;
  else {
    endRound(d, events);
    return;
  }
  events.push({ t: "turn", team: d.turn });
}

// ------------------------------------------------------------------ rodadas

/**
 * Casas tomadas pelo Eclipse na rodada e o dano no fim dela. Da rodada 6 em diante, a borda; a cada
 * 2 rodadas, mais uma volta para dentro e +1 de dano.
 */
export function eclipseAt(s: Pick<BattleState, "w" | "h" | "walls">, round: number): { cells: Pos[]; power: number } {
  if (round < ECLIPSE_START) return { cells: [], power: 0 };
  const step = Math.floor((round - ECLIPSE_START) / 2);
  const depth = 1 + step;
  const out: Pos[] = [];
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const ring = Math.min(x, s.w - 1 - x, y, s.h - 1 - y);
      if (ring < depth && inBounds(s as BattleState, { x, y })) out.push({ x, y });
    }
  return { cells: out, power: 2 + step };
}

function startRound(d: DuelState, events: DuelEvent[]): void {
  const s = d.battle;
  const ctx: Ctx = { s, events: [] };
  // O Eclipse avança: as casas tomadas aparecem no começo da rodada em que ferem.
  const eclipse = eclipseAt(s, d.round);
  if (eclipse.cells.length > 0) {
    s.fields = [...(s.fields ?? []).filter((f) => f.kind !== "eclipse"), { kind: "eclipse", cells: eclipse.cells, owner: "eclipse", turns: 99, power: eclipse.power }];
    ctx.events.push({ t: "field", kind: "eclipse", cells: eclipse.cells });
  }
  startPlayerTurn(ctx, d.first);
  startPlayerTurn(ctx, other(d.first));
  // Quem mirou quem vale por uma rodada (o Arcturo, acima, já leu a anterior).
  for (const u of s.units) delete u.aimedBy;
  events.push({ t: "round", round: d.round, eclipse: eclipse.power }, ...ctx.events);
  d.turn = remainingActivations(d, d.first) > 0 ? d.first : other(d.first);
  events.push({ t: "turn", team: d.turn });
}

function endRound(d: DuelState, events: DuelEvent[]): void {
  const s = d.battle;
  const ctx: Ctx = { s, events: [] };
  endPlayerTurn(ctx, d.first);
  endPlayerTurn(ctx, other(d.first));
  tickPoison(ctx);
  // Morte súbita: quem termina a rodada numa casa tomada pelo Eclipse.
  for (const f of (s.fields ?? []).filter((x) => x.kind === "eclipse")) {
    const taken = new Set(f.cells.map(key));
    for (const u of s.units) if (alive(u) && cells(u).some((c) => taken.has(key(c)))) damage(ctx, u, f.power ?? 1, { via: "pure" });
  }
  tickRound(ctx);
  for (const u of s.units) {
    if (!u.flags) continue;
    const at = (f: string, tag: string) => (f.startsWith(`${tag}@`) ? Number(f.slice(tag.length + 1)) : NaN);
    // Capacete de Hades (Perseu) no duelo: some até o fim da rodada seguinte à do abate.
    if (u.flags.some((f) => at(f, "hades") < d.round)) u.hidden = false;
    u.flags = u.flags.filter((f) => !(at(f, "hades") < d.round) && !(at(f, "atraso") <= d.round));
  }
  events.push(...ctx.events);
  if (checkElimination(d, events)) return;
  if (d.round >= DUEL_ROUNDS) {
    const [a, b] = [score(s, 0), score(s, 1)];
    // Média do HP em %: a·nB contra b·nA (sem dividir).
    const left = a.sum * b.count;
    const right = b.sum * a.count;
    finishDuel(d, left > right ? 0 : right > left ? 1 : "draw", "score", events);
    return;
  }
  d.round++;
  s.turn = d.round;
  d.activated = [];
  d.passes = [0, 0];
  startRound(d, events);
}

/** Pontos da rodada final: o HP de cada herói em décimos de milésimo do máximo (os Gêmeos, uma vez). */
export function score(s: BattleState, team: DuelTeam): { sum: number; count: number } {
  const heroes = s.units.filter((u) => u.side === "hero" && teamOf(u) === team && leadOf(s, u) === u);
  return {
    sum: heroes.reduce((n, u) => n + Math.floor((Math.max(0, u.hp) * 10000) / u.maxHp), 0),
    count: heroes.length,
  };
}

/** Eliminação: sem heróis de pé, perde; os dois ao mesmo tempo, empate. */
function checkElimination(d: DuelState, events: DuelEvent[]): boolean {
  const left = [leadsOf(d.battle, 0).length, leadsOf(d.battle, 1).length];
  if (left[0]! > 0 && left[1]! > 0) return false;
  finishDuel(d, left[0] === 0 && left[1] === 0 ? "draw" : left[0] === 0 ? 1 : 0, "elimination", events);
  return true;
}

function finishDuel(d: DuelState, winner: DuelTeam | "draw", reason: NonNullable<DuelState["end"]>, events: DuelEvent[]): void {
  d.winner = winner;
  d.end = reason;
  d.active = null;
  d.undo = null;
  d.battle.pvp = { active: null };
  events.push({ t: "end", winner, reason });
}
