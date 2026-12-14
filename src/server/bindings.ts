/**
 * Liga a interface de motores (`engines.ts`) aos módulos do motor: o duelo (`core/pvp`), o
 * cooperativo (`core/coop`) e a Arena (`core/pvp/arena`, com a defesa pilotada pela IA de herói de
 * `core/ai`).
 */
import type { HeroSetup } from "../game/core/battle";
import { coopCommand, coopResult, createCoop, createRaid, type CoopCommand, type CoopState } from "../game/core/coop";
import type { FightRef } from "../game/core/account";
import { createDuel, duelCommand, type DuelCommand, type DuelState } from "../game/core/pvp";
import { arenaResult, createArena, replayArena, type ArenaState } from "../game/core/pvp/arena";
import { Rng } from "../game/core/rng";
import { ARENA_IDS } from "../game/data/arenas";
import { STAGES } from "../game/data/campaign";
import { ENCOUNTERS } from "../game/data/encounters";
import { nebulaById } from "../game/data/nebulae";
import { raidOfWeek } from "../game/data/raid";
import { NO_ENGINES, type ArenaEngine, type CoopEngine, type DuelEngine, type Engines } from "./engines";

/** O tabuleiro do duelo sai da semente (as arenas são simétricas: nenhuma favorece um lado). */
export const arenaDoDuelo = (seed: string): string => Rng.fromSeed(`${seed}:arena`).pick(ARENA_IDS);

const duel: DuelEngine = {
  create: ({ seed, teams, first }) => createDuel({ teams, arena: arenaDoDuelo(seed), seed, first }).state,
  command(state, team, cmd) {
    // O estouro de tempo é do servidor (`timeout` abaixo), nunca do jogador.
    if ((cmd as { type?: unknown }).type === "timeout") throw new Error("o tempo é do servidor");
    return duelCommand(state as DuelState, team, cmd as DuelCommand).state;
  },
  turn(state) {
    const d = state as DuelState;
    if (d.winner !== null) return null;
    // Muda a cada ativação concluída ou passada, mesmo quando o time da vez se repete.
    return { team: d.turn, ativacao: `${d.round}:${d.activated.length}:${d.passes[0] + d.passes[1]}` };
  },
  outcome(state) {
    const d = state as DuelState;
    if (d.winner === null) return { over: false };
    return { over: true, winner: d.winner === "draw" ? null : d.winner, reason: d.end ?? "score" };
  },
  timeout: (state, team) => duelCommand(state as DuelState, team, { type: "timeout" }).state,
};

/** O encontro da Expedição a dois: o do estágio, ou uma das lutas da Nebulosa (sorteada pela semente). */
function encontroDaExpedicao(ref: FightRef, seed: string) {
  if (ref.mode === "stage") {
    const stage = STAGES[ref.index];
    const encounter = stage && ENCOUNTERS[stage.encounterId];
    if (!stage || !encounter) throw new Error(`estágio ${ref.index} desconhecido`);
    return { encounter: { ...encounter, turnGoal: stage.turnGoal }, enemyLevel: stage.level, enemyBoost: stage.boost };
  }
  if (ref.mode === "nebula") {
    const nebula = nebulaById(ref.id);
    if (!nebula) throw new Error(`nebulosa ${ref.id} desconhecida`);
    const encounter = ENCOUNTERS[Rng.fromSeed(`${seed}:luta`).pick(nebula.encounters)];
    if (!encounter) throw new Error(`nebulosa ${ref.id} sem encontro`);
    return { encounter, enemyLevel: nebula.level, enemyBoost: undefined };
  }
  throw new Error("a Expedição a dois é num estágio ou numa Nebulosa");
}

const coop: CoopEngine = {
  create({ mode, seed, ref, players }) {
    const [host, guest] = players as [HeroSetup[], HeroSetup[]];
    if (mode === "raide") return createRaid({ host, guest, raid: raidOfWeek((ref as { semana: number }).semana).id, seed }).state;
    return createCoop({ host, guest, seed, ...encontroDaExpedicao(ref as FightRef, seed) }).state;
  },
  command: (state, player, cmd) => coopCommand(state as CoopState, player, cmd as CoopCommand).state,
  outcome(state) {
    const r = coopResult(state as CoopState);
    return r.over ? { over: true, won: r.won } : { over: false };
  },
};

/**
 * Arena: o atacante é o time 0 e abre; a defesa (time 1) é a IA. O tabuleiro sai da semente (a mesma
 * conta de `arenaDoDuelo`). `replay` recebe só os comandos do atacante e lança no primeiro que não
 * vale (a rota responde 400).
 */
const arena: ArenaEngine = {
  create: ({ seed, attack, defense }) => createArena({ seed, attack, defense }).state,
  replay: (initial, log) => replayArena(initial as ArenaState, log),
  result: (final) => arenaResult(final as ArenaState),
};

export function bindEngines(): Engines {
  return { ...NO_ENGINES, duel, coop, arena };
}
