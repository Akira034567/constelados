import type { BannerDef } from "../data/banners";
import type { HeroId } from "../data/heroes";
import type { Rng } from "./rng";
import type { Rarity } from "./types";

/** Taxas base, mostradas ao jogador como estão. */
export const RATES: Record<Rarity, number> = { 6: 0.01, 5: 0.06, 4: 0.23, 3: 0.7 };
/** Na Estreia, ★6 e ★5 saem com o dobro da chance. */
export const STARTER_RATES: Record<Rarity, number> = { 6: 0.02, 5: 0.12, 4: 0.23, 3: 0.63 };
export const SOFT_PITY_START = 50;
/** A partir da 50ª puxada sem ★6, a chance sobe 3 pontos por puxada. */
export const SOFT_PITY_STEP = 0.03;
export const HARD_PITY = 70;
/** A Estreia garante o ★6 até a 50ª puxada. */
export const STARTER_HARD_PITY = 50;
/** A Estreia tem 50 puxadas, uma vez só. */
export const STARTER_PULLS = 50;
/** Em quaisquer 10 puxadas seguidas sai ao menos um ★4 ou melhor. */
export const GUARANTEE_4_EVERY = 10;
export const SPARK_COST = 150;
export const PULL_COST = 100;

export interface GachaRules {
  rates: Record<Rarity, number>;
  hardPity: number;
}

export const STANDARD_RULES: GachaRules = { rates: RATES, hardPity: HARD_PITY };
export const STARTER_RULES: GachaRules = { rates: STARTER_RATES, hardPity: STARTER_HARD_PITY };

/** Os contadores valem para todos os banners: o que se puxou num conta no seguinte. */
export interface PityState {
  /** Puxadas desde o último ★6. */
  since6: number;
  /** Puxadas desde o último ★4 ou melhor. */
  since4: number;
}

export interface PullResult {
  heroId: HeroId;
  rarity: Rarity;
}

export const emptyPity = (): PityState => ({ since6: 0, since4: 0 });

/** Chance de ★6 na n-ésima puxada desde o último ★6 (n começa em 1). */
export function chance6(n: number, rules = STANDARD_RULES): number {
  if (n >= rules.hardPity) return 1;
  if (n < SOFT_PITY_START) return rules.rates[6];
  return Math.min(1, rules.rates[6] + SOFT_PITY_STEP * (n - SOFT_PITY_START + 1));
}

/** Quantas puxadas, em média, entre um ★6 e o seguinte. */
export function expectedPullsPer6(rules = STANDARD_RULES): number {
  let expected = 0;
  let none = 1;
  for (let n = 1; n <= rules.hardPity; n++) {
    expected += none;
    none *= 1 - chance6(n, rules);
  }
  return expected;
}

export function rollRarity(pity: PityState, rng: Rng, rules = STANDARD_RULES): Rarity {
  const p6 = chance6(pity.since6 + 1, rules);
  const roll = rng.next();
  if (roll < p6) return 6;
  if (roll < p6 + rules.rates[5]) return 5;
  // A garantia troca a ★3 por ★4: a chance de ★5 e ★6 continua a mesma.
  if (roll < p6 + rules.rates[5] + rules.rates[4] || pity.since4 + 1 >= GUARANTEE_4_EVERY) return 4;
  return 3;
}

export function pullOnce(banner: BannerDef, pity: PityState, rng: Rng, rules = STANDARD_RULES): { result: PullResult; pity: PityState } {
  const rarity = rollRarity(pity, rng, rules);
  const next: PityState = {
    since6: rarity === 6 ? 0 : pity.since6 + 1,
    since4: rarity >= 4 ? 0 : pity.since4 + 1,
  };
  return { result: { heroId: rng.pick(banner.pool[rarity]), rarity }, pity: next };
}

export function pullMany(banner: BannerDef, pity: PityState, rng: Rng, count: number, rules = STANDARD_RULES): { results: PullResult[]; pity: PityState } {
  const results: PullResult[] = [];
  let current = pity;
  for (let i = 0; i < count; i++) {
    const { result, pity: next } = pullOnce(banner, current, rng, rules);
    results.push(result);
    current = next;
  }
  return { results, pity: current };
}

/** Quantas puxadas faltam para o ★6 garantido. */
export const pullsToHardPity = (pity: PityState, rules = STANDARD_RULES) => Math.max(1, rules.hardPity - pity.since6);
