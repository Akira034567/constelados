import { DEFAULT_RATING, type Rating } from "./glicko2";

/**
 * Ligas e temporadas do ranqueado (ver docs/MULTIJOGADOR.md, "Ranking"). A liga sai só do rating; até
 * `PROVISIONAL_GAMES` partidas ela aparece como provisória.
 */
export type LeagueId = "ana" | "gigante" | "supergigante" | "nova";

export interface LeagueDef {
  id: LeagueId;
  name: string;
  /** Rating mínimo (a Anã não tem). */
  min: number;
}

/** Da mais alta para a mais baixa. */
export const LEAGUES: readonly LeagueDef[] = [
  { id: "nova", name: "Nova", min: 1750 },
  { id: "supergigante", name: "Supergigante", min: 1550 },
  { id: "gigante", name: "Gigante", min: 1350 },
  { id: "ana", name: "Anã", min: -Infinity },
];

export const PROVISIONAL_GAMES = 10;

export interface League {
  id: LeagueId;
  name: string;
  provisional: boolean;
}

export function leagueOf(rating: number, games: number): League {
  const def = LEAGUES.find((l) => rating >= l.min) ?? LEAGUES[LEAGUES.length - 1]!;
  return { id: def.id, name: def.name, provisional: games < PROVISIONAL_GAMES };
}

/** Temporadas de 8 semanas. */
export const SEASON_WEEKS = 8;
/** Desvio mínimo de quem começa uma temporada nova (o sistema volta a duvidar um pouco). */
export const SEASON_MIN_RD = 150;

/** Virada de temporada: o rating anda metade do caminho de volta a 1500, e o desvio sobe a pelo menos 150. */
export function seasonCarry(previous: Rating): Rating {
  return {
    rating: DEFAULT_RATING + (previous.rating - DEFAULT_RATING) / 2,
    rd: Math.max(previous.rd, SEASON_MIN_RD),
    volatility: previous.volatility,
  };
}
