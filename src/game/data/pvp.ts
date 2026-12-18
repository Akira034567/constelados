import type { HeroId } from "./heroes";

/**
 * Ajuste fino do duelo (PvP). Por ora tudo neutro: os números entram quando o duelo for jogado e
 * medido. Aplicado uma vez, ao montar o duelo (`createDuel`); o PvE não lê nada daqui.
 */

/** Multiplicador geral do HP no duelo (lutas mais longas ou mais curtas). */
export const PVP_HP_MULTIPLIER = 1;

/** Ajuste de um herói no duelo. */
export interface PvpTuning {
  /** Multiplica o HP (depois do geral). */
  hp: number;
  /** Soma no ataque. */
  atk: number;
  /** Soma no custo do ultimate (que nunca fica abaixo de 1, nem aparece em quem não tem). */
  ultCost: number;
}

export const PVP_NEUTRAL: PvpTuning = { hp: 1, atk: 0, ultCost: 0 };

/** Ajustes por herói. Quem não está aqui joga com o `PVP_NEUTRAL`. */
export const PVP_TUNING: Partial<Record<HeroId, PvpTuning>> = {};

export const pvpTuning = (id: HeroId): PvpTuning => PVP_TUNING[id] ?? PVP_NEUTRAL;

/**
 * Ações por vez: quem abre o duelo joga 1 na primeira vez dele; depois, todo mundo joga 2. Numa vez,
 * cada herói ativa no máximo uma vez; na vez seguinte, de novo.
 */
export const DUEL_FIRST_ACTIONS = 1;
export const DUEL_ACTIONS = 2;
/**
 * Carga de ultimate a mais, no começo, para todos os heróis de quem abre (até o custo): compensa a
 * primeira vez de 1 ação só. Sem ela, quem joga em segundo vencia ~8 pontos a mais na simulação.
 */
export const DUEL_OPENER_CHARGE = 1;

/** Rodada (uma vez de cada time) em que o Eclipse começa a avançar sobre o tabuleiro (morte súbita). */
export const ECLIPSE_START = 7;
/** Rodada final: sem eliminação, vence quem tiver mais HP (em %). */
export const DUEL_ROUNDS = 14;
/** Tempos esgotados seguidos que dão a derrota. */
export const DUEL_TIMEOUTS = 3;

/** Relógio do duelo: cada vez (as 2 ações) tem 40 s; o que passa disso sai da reserva do time (90 s). */
export const DUEL_TURN_MS = 40_000;
export const DUEL_RESERVE_MS = 90_000;
