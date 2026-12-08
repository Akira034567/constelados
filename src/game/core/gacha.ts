import type { BannerDef } from "../data/banners";
import type { HeroId } from "../data/heroes";
import type { Rng } from "./rng";
import type { Rarity } from "./types";

/** Taxas base, mostradas ao jogador como estão. */
export const RATES: Record<Rarity, number> = { 6: 0.01, 5: 0.06, 4: 0.23, 3: 0.7 };
export const SOFT_PITY_START = 50;
export const SOFT_PITY_STEP = 0.06;
export const HARD_PITY = 70;
/** Em quaisquer 10 puxadas seguidas sai ao menos um ★5 ou melhor. */
export const GUARANTEE_5_EVERY = 10;
export const SPARK_COST = 150;
export const PULL_COST = 100;

export interface PityState {
  /** Puxadas desde o último ★6. */
  since6: number;
  /** Puxadas desde o último ★5 ou ★6. */
  since5: number;
  /** Perdeu o último 50/50: o próximo ★6 é o destaque. */
  guaranteed6: boolean;
  /** Faísca acumulada no banner. */
  spark: number;
  total: number;
}

export interface PullResult {
  heroId: HeroId;
  rarity: Rarity;
  featured: boolean;
  /** Em que puxada do contador o ★6 saiu (só para ★6). */
  pityAt?: number;
}

export const emptyPity = (): PityState => ({ since6: 0, since5: 0, guaranteed6: false, spark: 0, total: 0 });

/** Chance de ★6 na n-ésima puxada desde o último ★6 (n começa em 1). */
export function chance6(n: number): number {
  if (n >= HARD_PITY) return 1;
  if (n < SOFT_PITY_START) return RATES[6];
  return Math.min(1, RATES[6] + SOFT_PITY_STEP * (n - SOFT_PITY_START + 1));
}

export function rollRarity(pity: PityState, rng: Rng): Rarity {
  const p6 = chance6(pity.since6 + 1);
  const roll = rng.next();
  if (roll < p6) return 6;
  if (pity.since5 + 1 >= GUARANTEE_5_EVERY) return 5;
  if (roll < p6 + RATES[5]) return 5;
  if (roll < p6 + RATES[5] + RATES[4]) return 4;
  return 3;
}

function pickFrom(featured: HeroId[], pool: HeroId[], rng: Rng, featuredChance: number): { heroId: HeroId; featured: boolean } {
  const offBanner = pool.filter((id) => !featured.includes(id));
  if (featured.length > 0 && (offBanner.length === 0 || rng.next() < featuredChance)) {
    return { heroId: rng.pick(featured), featured: true };
  }
  return { heroId: rng.pick(offBanner), featured: false };
}

export function pullOnce(banner: BannerDef, pity: PityState, rng: Rng): { result: PullResult; pity: PityState } {
  const rarity = rollRarity(pity, rng);
  const next: PityState = {
    since6: rarity === 6 ? 0 : pity.since6 + 1,
    since5: rarity >= 5 ? 0 : pity.since5 + 1,
    guaranteed6: pity.guaranteed6,
    spark: pity.spark + 1,
    total: pity.total + 1,
  };

  if (rarity === 6) {
    const offBanner = banner.pool[6].filter((id) => !banner.featured6.includes(id));
    // Sem ★6 fora do destaque, o 50/50 não tem o que perder: sai o destaque e a garantia fica como estava.
    const wins = pity.guaranteed6 || offBanner.length === 0 || rng.next() < 0.5;
    const heroId = wins ? rng.pick(banner.featured6) : rng.pick(offBanner);
    next.guaranteed6 = !wins;
    return { result: { heroId, rarity, featured: wins, pityAt: pity.since6 + 1 }, pity: next };
  }
  if (rarity === 5) {
    const { heroId, featured } = pickFrom(banner.featured5, banner.pool[5], rng, 0.5);
    return { result: { heroId, rarity, featured }, pity: next };
  }
  return { result: { heroId: rng.pick(banner.pool[rarity]), rarity, featured: false }, pity: next };
}

export function pullMany(banner: BannerDef, pity: PityState, rng: Rng, count: number): { results: PullResult[]; pity: PityState } {
  const results: PullResult[] = [];
  let current = pity;
  for (let i = 0; i < count; i++) {
    const { result, pity: next } = pullOnce(banner, current, rng);
    results.push(result);
    current = next;
  }
  return { results, pity: current };
}

export function canClaimSpark(pity: PityState): boolean {
  return pity.spark >= SPARK_COST;
}

export function claimSpark(pity: PityState): PityState {
  if (!canClaimSpark(pity)) throw new Error("faísca insuficiente");
  return { ...pity, spark: pity.spark - SPARK_COST };
}
