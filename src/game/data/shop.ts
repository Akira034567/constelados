import { Rng } from "../core/rng";
import { ROTATION_START } from "./banners";
import { HEROES, HERO_IDS, type HeroId } from "./heroes";

/**
 * Loja de Astrolábios: troca a moeda da Elite e dos Eventos por recursos e heróis. O estoque e os
 * limites viram toda segunda à 0h de Brasília (a mesma hora da rotação dos banners), e duas vagas
 * trazem um ★4 e um ★5 da semana: comprar um é como tirá-lo no Observatório (novo ou Despertar).
 */

export const WEEK_MS = 7 * 86_400_000;

/** Semana da Loja (0 = a primeira semana do primeiro destaque). */
export const shopWeek = (now: Date) => Math.floor((now.getTime() - ROTATION_START) / WEEK_MS);
/** Quando o estoque desta semana vira. */
export const shopWeekEnd = (now: Date) => new Date(ROTATION_START + (shopWeek(now) + 1) * WEEK_MS);

export interface ShopReward {
  elixirs?: number;
  dust?: number;
  fragments?: number;
  /** Faísca no banner em destaque. */
  spark?: number;
  heroId?: HeroId;
}

export interface ShopItem {
  /** Também é a chave do limite semanal. */
  id: string;
  name: string;
  desc: string;
  price: number;
  /** Compras por semana. */
  limit: number;
  reward: ShopReward;
}

const BASIC: ShopItem[] = [
  { id: "elixir", name: "10 Elixires", desc: "Sobem o nível dos heróis.", price: 25, limit: 6, reward: { elixirs: 10 } },
  { id: "poeira", name: "15 de Poeira", desc: "Paga a Ascensão Estelar.", price: 30, limit: 6, reward: { dust: 15 } },
  { id: "fragmentos", name: "100 Fragmentos", desc: "Uma puxada no Observatório.", price: 50, limit: 4, reward: { fragments: 100 } },
  { id: "faisca", name: "10 de Faísca", desc: "No banner em destaque: 150 levam o ★6.", price: 60, limit: 2, reward: { spark: 10 } },
];

/** Os ★4 e ★5 numa ordem embaralhada uma vez: cada semana pega o próximo. */
const WEEKLY4 = Rng.fromSeed("loja:estrela4").shuffle(HERO_IDS.filter((id) => HEROES[id].rarity === 4));
const WEEKLY5 = Rng.fromSeed("loja:estrela5").shuffle(HERO_IDS.filter((id) => HEROES[id].rarity === 5));

const at = <T>(list: T[], week: number) => list[((week % list.length) + list.length) % list.length]!;

/** Os heróis da semana em `now`. */
export const weeklyHeroes = (now: Date) => {
  const week = shopWeek(now);
  return { four: at(WEEKLY4, week), five: at(WEEKLY5, week) };
};

/** O estoque da semana: os recursos de sempre e os dois heróis da vez. */
export function shopStock(now: Date): ShopItem[] {
  const { four, five } = weeklyHeroes(now);
  return [
    { id: "estrela5", name: HEROES[five].name, desc: "★5 da semana: novo ou mais um Despertar.", price: 400, limit: 1, reward: { heroId: five } },
    { id: "estrela4", name: HEROES[four].name, desc: "★4 da semana: novo ou mais um Despertar.", price: 150, limit: 1, reward: { heroId: four } },
    ...BASIC,
  ];
}
