import type { EncounterDef } from "../../data/encounters";
import { RAID_DEPLOY, RAIDS } from "../../data/raid";
import type { RngState } from "../rng";
import { advanceEnemyPhase, applyCommand, createBattle, type HeroSetup } from "../battle/battle";
import { byId } from "../battle/grid";
import type { BattleEvent, BattleState, Command, EnemyBoost } from "../battle/types";

/*
 * Cooperativo: dois jogadores no mesmo lado contra os Eclipsados. Cada um comanda só as próprias
 * peças (`Unit.player`); quando os dois dizem "pronto", a fase inimiga roda. Tudo puro e
 * determinístico: os dois aparelhos aplicam os mesmos comandos e chegam ao mesmo estado.
 */

export type CoopPlayer = 0 | 1;

export interface CoopSetup {
  /** Heróis do anfitrião (até 2 na expedição, até 4 no raide). */
  host: HeroSetup[];
  /** Heróis do convidado (idem). */
  guest: HeroSetup[];
  encounter: EncounterDef;
  seed: RngState | string;
  enemyLevel?: number;
  enemyBoost?: EnemyBoost;
}

export interface RaidSetup {
  host: HeroSetup[];
  guest: HeroSetup[];
  /** Id de um raide de `data/raid.ts`. */
  raid: string;
  seed: RngState | string;
}

/** Comandos de um jogador: os do motor nas próprias peças, e pronto / não pronto para a fase inimiga. */
export type CoopCommand = Exclude<Command, { type: "endTurn" }> | { type: "ready" } | { type: "unready" };

export interface CoopState {
  battle: BattleState;
  mode: "expedition" | "raid";
  /** Quem já disse "pronto" neste turno. */
  ready: [boolean, boolean];
  /** Os comandos aceitos, na ordem (refazem a luta com `replayCoop`). */
  log: { player: CoopPlayer; cmd: CoopCommand }[];
}

export interface CoopStep {
  state: CoopState;
  events: BattleEvent[];
}

export interface CoopOptions {
  /**
   * Para na fase inimiga em vez de rodá-la inteira: cada aparelho a avança passo a passo com
   * `coopAdvance` (para animar cada ataque). Sem isto, a fase inimiga roda até o fim.
   */
  step?: boolean;
}

const withPlayer = (list: HeroSetup[], player: CoopPlayer, firstSlot: number): HeroSetup[] =>
  list.map((h, i) => ({ ...h, player, slot: firstSlot + i }));

/** Expedição a dois: um encontro do PvE; o anfitrião nas vagas 0–1, o convidado nas 2–3. */
export function createCoop(setup: CoopSetup): CoopStep {
  if (setup.host.length < 1 || setup.host.length > 2 || setup.guest.length < 1 || setup.guest.length > 2)
    throw new Error("na expedição a dois, cada jogador leva 1 ou 2 heróis");
  const r = createBattle({
    heroes: [...withPlayer(setup.host, 0, 0), ...withPlayer(setup.guest, 1, 2)],
    encounter: setup.encounter,
    seed: setup.seed,
    enemyLevel: setup.enemyLevel,
    enemyBoost: setup.enemyBoost,
  });
  return { state: { battle: r.state, mode: "expedition", ready: [false, false], log: [] }, events: r.events };
}

/** Raide: 8 vagas no 10×10 (um bloco de 4 de cada lado), contra os Eclipses Gêmeos. */
export function createRaid(setup: RaidSetup): CoopStep {
  const raid = RAIDS[setup.raid];
  if (!raid) throw new Error(`raide desconhecido: ${setup.raid}`);
  if (setup.host.length < 1 || setup.host.length > 4 || setup.guest.length < 1 || setup.guest.length > 4)
    throw new Error("no raide, cada jogador leva de 1 a 4 heróis");
  const r = createBattle({
    heroes: [...withPlayer(setup.host, 0, 0), ...withPlayer(setup.guest, 1, 4)],
    encounter: raid.encounter,
    seed: setup.seed,
    enemyLevel: raid.level,
    enemyBoost: raid.boost,
    deploy: RAID_DEPLOY,
    twinEclipses: true,
  });
  return { state: { battle: r.state, mode: "raid", ready: [false, false], log: [] }, events: r.events };
}

/** Dono de uma peça no cooperativo (peça sem dono: do anfitrião). */
const ownerOf = (s: BattleState, unitId: string): CoopPlayer | undefined => {
  const u = byId(s, unitId);
  return u && u.side === "hero" ? (u.player ?? 0) : undefined;
};

/**
 * Aplica o comando do jogador. Recusa (lança erro) peça de outro dono, comando fora do turno dos
 * heróis e o que o motor recusar. Comando do motor desfaz o "pronto" de quem mandou. Com os dois
 * prontos, a fase inimiga roda (inteira, ou só começa com `step`).
 */
export function coopCommand(state: CoopState, player: CoopPlayer, cmd: CoopCommand, opts: CoopOptions = {}): CoopStep {
  const s = state.battle;
  if (s.phase !== "player") throw new Error(`comando fora do turno dos heróis (${s.phase})`);
  const next: CoopState = { ...state, ready: [...state.ready], log: [...state.log, { player, cmd: structuredClone(cmd) }] };
  const events: BattleEvent[] = [];
  if (cmd.type === "ready") next.ready[player] = true;
  else if (cmd.type === "unready") next.ready[player] = false;
  else {
    if (ownerOf(s, cmd.unitId) !== player) throw new Error(`${cmd.unitId} não é peça do jogador ${player}`);
    const r = applyCommand(s, cmd);
    next.battle = r.state;
    events.push(...r.events);
    next.ready[player] = false;
  }
  if (next.battle.phase === "player" && next.ready[0] && next.ready[1]) {
    const r = applyCommand(next.battle, { type: "endTurn" });
    next.battle = r.state;
    events.push(...r.events);
    next.ready = [false, false];
    if (!opts.step) {
      const rest = runEnemyPhase(next);
      next.battle = rest.state.battle;
      events.push(...rest.events);
    }
  }
  return { state: next, events };
}

/** Avança a fase inimiga em um passo (um ataque, ou o fim dela). Igual nos dois aparelhos. */
export function coopAdvance(state: CoopState): CoopStep {
  const r = advanceEnemyPhase(state.battle);
  return { state: { ...state, battle: r.state }, events: r.events };
}

function runEnemyPhase(state: CoopState): CoopStep {
  let current = state;
  const events: BattleEvent[] = [];
  for (let guard = 0; current.battle.phase === "enemy"; guard++) {
    if (guard > 200) throw new Error("a fase inimiga não termina");
    const r = coopAdvance(current);
    current = r.state;
    events.push(...r.events);
  }
  return { state: current, events };
}

/** Refaz uma luta cooperativa a partir do estado inicial e dos comandos aceitos. */
export function replayCoop(initial: CoopState, log: CoopState["log"]): CoopState {
  let s = initial;
  for (const { player, cmd } of log) s = coopCommand(s, player, cmd).state;
  return s;
}

/** Para o servidor pagar: a luta acabou? Venceram? Em quantos turnos? */
export function coopResult(state: CoopState): { over: boolean; won: boolean; turns: number } {
  const phase = state.battle.phase;
  return { over: phase === "won" || phase === "lost", won: phase === "won", turns: state.battle.turn };
}
