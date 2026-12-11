import { HEROES, HERO_IDS } from "./heroes";

/**
 * Presentes de entrar no jogo: o **Login diário** (Fragmentos todo dia, de 15 a 30 numa semana que
 * se repete) e as **Boas-vindas**, o evento de conta nova: dez presentes grandes, um por dia, e no
 * décimo um ★6 à escolha. O dia vira à 0h de Brasília, a mesma hora da rotação dos banners.
 */

export interface GiftReward {
  fragments?: number;
  elixirs?: number;
  dust?: number;
  astrolabes?: number;
  /** Um ★6 à escolha do jogador. */
  pick6?: boolean;
}

/** Login diário: os Fragmentos de cada dia da semana de presentes (depois do 7º, volta ao 1º). */
export const DAILY_LOGIN: GiftReward[] = [15, 15, 20, 20, 25, 25, 30].map((fragments) => ({ fragments }));

/** Boas-vindas: os dez presentes, na ordem. Um por dia; faltar um dia não perde nada. */
export const WELCOME_GIFTS: GiftReward[] = [
  { fragments: 1000 },
  { elixirs: 50, dust: 40 },
  { fragments: 1000 },
  { astrolabes: 100 },
  { fragments: 1500 },
  { elixirs: 80, dust: 60 },
  { fragments: 1000, astrolabes: 50 },
  { elixirs: 100, dust: 100 },
  { fragments: 2000 },
  { pick6: true },
];

/** Os ★6 que o último presente das Boas-vindas deixa escolher. */
export const PICKABLE_6 = HERO_IDS.filter((id) => HEROES[id].rarity === 6);

/** O dia de Brasília (UTC−3, sem horário de verão) em número corrido: vira à 0h de Brasília. */
const DAY_MS = 86_400_000;
const BRASILIA_OFFSET_MS = 3 * 3_600_000;
export const dayNumber = (now: Date) => Math.floor((now.getTime() - BRASILIA_OFFSET_MS) / DAY_MS);
/** Quando começa o próximo dia de presentes. */
export const nextDayStart = (now: Date) => new Date((dayNumber(now) + 1) * DAY_MS + BRASILIA_OFFSET_MS);
