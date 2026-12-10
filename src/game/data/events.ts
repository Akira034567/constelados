import { Rng } from "../core/rng";
import { featuredAt, type BannerDef } from "./banners";
import { CONSTELLATIONS } from "./constellations";
import { ENCOUNTERS } from "./encounters";
import { HEROES, type HeroId } from "./heroes";

/**
 * Eventos: cada destaque do Observatório (14 dias) traz as **Provas** do ★6 dele. São cinco lutas
 * com o nome das estrelas mais brilhantes da constelação, do nível 5 ao 36. Os heróis do banner em
 * destaque entram abençoados, e a 3ª estrela pede um esquadrão leve (teto de Magnitude): os ★3 e ★4
 * têm vez. As estrelas somadas abrem marcos, e o último dá Faísca no banner. Quando o destaque
 * troca, o Evento recomeça com o ★6 seguinte.
 */

export interface ProvaDef {
  /** 0 a 4. */
  index: number;
  /** Uma estrela da constelação do ★6. */
  name: string;
  encounterId: string;
  level: number;
  turnGoal: number;
  /** 3ª estrela: vencer com o esquadrão somando no máximo esta Magnitude. */
  magnitudeCap: number;
  /** Prêmio da primeira vitória. */
  fragments: number;
  astrolabes: number;
  /** Repetir uma Prova vencida rende só Elixires. */
  replayElixirs: number;
}

export interface EventDef {
  /** Identifica a janela: o progresso de outra janela não vale nesta. */
  key: string;
  banner: BannerDef;
  start: Date;
  end: Date;
  provas: ProvaDef[];
}

export interface Milestone {
  stars: number;
  fragments?: number;
  astrolabes?: number;
  /** Faísca no banner em destaque. */
  spark?: number;
}

/** Marcos pela soma de estrelas das cinco Provas (até 15). */
export const EVENT_MILESTONES: Milestone[] = [
  { stars: 5, fragments: 200 },
  { stars: 10, astrolabes: 30 },
  { stars: 15, spark: 15 },
];

/** Os heróis do banner em destaque entram com isto a mais. */
export const BLESSING = { atk: 1, shield: 2 };

/** Astrolábios de cada estrela nova numa Prova (a 2ª e a 3ª). */
export const PROVA_STAR_ASTROLABES = 5;

export const PROVA_COUNT = 5;
/** "Prova IV": as Provas vão em algarismos romanos. */
export const PROVA_NUMERALS = ["I", "II", "III", "IV", "V"];
const LEVELS = [5, 12, 20, 28, 36];
const CAPS = [10, 10, 9, 9, 8];
const FRAGMENTS = [100, 150, 200, 250, 400];
const ASTROLABES = [10, 15, 20, 25, 40];
/** As lutas possíveis de cada Prova; o Evento sorteia uma por Prova, igual para todo mundo. */
const POOLS: string[][] = [
  ["vanguarda", "emboscada", "sentinelas", "cauda", "chuva", "brasa"],
  ["lentes-gemeas", "horizonte", "pinca", "farol", "cinturao"],
  ["gravidade", "escolta", "campo", "sombras", "farol"],
  ["cerco", "vortice", "abismo", "berco", "tempestade", "bombardeio"],
  ["eclipse-coroa", "eclipse-penumbra", "eclipse-total"],
];

/** As cinco estrelas mais brilhantes da constelação (sem nome próprio: "β de Áries"). */
function starNames(heroId: HeroId): string[] {
  const c = CONSTELLATIONS[heroId];
  const hero = HEROES[heroId].name;
  const names = (c?.stars ?? []).map((s) => s.name ?? (s.desig ? `${s.desig} de ${hero}` : null)).filter((n): n is string => !!n);
  return Array.from({ length: PROVA_COUNT }, (_, i) => names[i] ?? `${hero} ${i + 1}`);
}

/** O Evento no ar em `now` (sempre há um: o do destaque de agora). */
export function eventAt(now: Date): EventDef {
  const { banner, start, end } = featuredAt(now);
  const key = `${banner.id}@${start.toISOString().slice(0, 10)}`;
  const names = starNames(banner.hero6);
  const provas = POOLS.map((pool, i): ProvaDef => {
    const encounterId = Rng.fromSeed(`evento:${key}:${i}`).pick(pool);
    return {
      index: i,
      name: names[i]!,
      encounterId,
      level: LEVELS[i]!,
      turnGoal: ENCOUNTERS[encounterId]!.turnGoal,
      magnitudeCap: CAPS[i]!,
      fragments: FRAGMENTS[i]!,
      astrolabes: ASTROLABES[i]!,
      replayElixirs: 1 + i,
    };
  });
  return { key, banner, start, end, provas };
}

/**
 * O Evento de uma chave já vista (para fechar uma Prova que começou antes de o destaque trocar), ou
 * `null` se a chave não bate com nenhuma janela.
 */
export function eventByKey(key: string): EventDef | null {
  const date = key.split("@")[1];
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // A janela começa às 3h UTC (0h em Brasília): o meio-dia do mesmo dia cai dentro dela.
  const event = eventAt(new Date(`${date}T12:00:00Z`));
  return event.key === key ? event : null;
}

/** O herói é do banner em destaque (o ★6 e os ★5/★4 dele) e entra abençoado. */
export const blessedIn = (event: EventDef, heroId: HeroId) => event.banner.hero6 === heroId || event.banner.heroes.includes(heroId);

/** Estrelas de uma Prova: vencer; dentro da meta de turnos; Magnitude até o teto. */
export const PROVA_RULES = (prova: ProvaDef) => ["Vencer a luta", `Vencer em até ${prova.turnGoal} turnos`, `Esquadrão com Magnitude até ${prova.magnitudeCap}`];
