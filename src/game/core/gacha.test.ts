import { describe, expect, it } from "vitest";
import { BANNERS, COMMON_HEROES } from "../data/banners";
import { HEROES } from "../data/heroes";
import {
  chance6,
  emptyPity,
  expectedPullsPer6,
  GUARANTEE_4_EVERY,
  HARD_PITY,
  pullMany,
  pullOnce,
  RATES,
  rollRarity,
  STARTER_HARD_PITY,
  STARTER_RATES,
  STARTER_RULES,
  type GachaRules,
  type PityState,
} from "./gacha";
import { Rng } from "./rng";
import type { Rarity } from "./types";

const orion = BANNERS.orion!;

describe("taxas base", () => {
  it("sem pity, a distribuição de raridade bate com as taxas anunciadas", () => {
    for (const [rates, rules] of [
      [RATES, undefined],
      [STARTER_RATES, STARTER_RULES],
    ] as [Record<Rarity, number>, GachaRules | undefined][]) {
      const rng = Rng.fromSeed("taxas");
      const counts: Record<Rarity, number> = { 3: 0, 4: 0, 5: 0, 6: 0 };
      const n = 400_000;
      // Contadores zerados a cada sorteio: mede só a tabela, sem soft pity nem garantia.
      for (let i = 0; i < n; i++) counts[rollRarity(emptyPity(), rng, rules)]++;
      for (const rarity of [3, 4, 5, 6] as Rarity[]) expect(counts[rarity] / n).toBeCloseTo(rates[rarity], 2);
    }
  });

  it("a Estreia dobra só ★6 e ★5", () => {
    expect(STARTER_RATES[6]).toBe(RATES[6] * 2);
    expect(STARTER_RATES[5]).toBe(RATES[5] * 2);
    expect(STARTER_RATES[4]).toBe(RATES[4]);
    expect(Object.values(STARTER_RATES).reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it("soft pity sobe 3 pontos por puxada a partir da 50ª e trava em 100% na 70ª", () => {
    expect(chance6(1)).toBe(RATES[6]);
    expect(chance6(49)).toBe(RATES[6]);
    expect(chance6(50)).toBeCloseTo(0.04);
    expect(chance6(60)).toBeCloseTo(0.34);
    expect(chance6(69)).toBeCloseTo(0.61);
    expect(chance6(HARD_PITY)).toBe(1);
  });

  it("na Estreia, o ★6 é certo na 50ª", () => {
    expect(chance6(1, STARTER_RULES)).toBe(STARTER_RATES[6]);
    expect(chance6(49, STARTER_RULES)).toBe(STARTER_RATES[6]);
    expect(chance6(STARTER_HARD_PITY, STARTER_RULES)).toBe(1);
  });
});

/** Puxa `total` vezes e mede os intervalos entre ★6 e entre ★4+. */
function simulate(seed: string, total: number, rules?: GachaRules) {
  const rng = Rng.fromSeed(seed);
  let pity: PityState = emptyPity();
  let gap6 = 0;
  let gap4 = 0;
  let maxGap6 = 0;
  let maxGap4 = 0;
  let sixes = 0;
  for (let i = 0; i < total; i++) {
    const { result, pity: next } = pullOnce(orion, pity, rng, rules);
    pity = next;
    gap6++;
    gap4++;
    if (result.rarity === 6) {
      maxGap6 = Math.max(maxGap6, gap6);
      gap6 = 0;
      sixes++;
    }
    if (result.rarity >= 4) {
      maxGap4 = Math.max(maxGap4, gap4);
      gap4 = 0;
    }
  }
  return { maxGap6, maxGap4, rate6: sixes / total };
}

describe("1.000.000 de puxadas", () => {
  const run = simulate("milhao", 1_000_000);

  it("nenhum ★6 passa do hard pity", () => {
    expect(run.maxGap6).toBeLessThanOrEqual(HARD_PITY);
  });

  it("toda janela de 10 puxadas tem ★4 ou melhor", () => {
    expect(run.maxGap4).toBeLessThanOrEqual(GUARANTEE_4_EVERY);
  });

  it("taxa consolidada de ★6 fica em ~2,3% (um a cada ~43 puxadas)", () => {
    // Soma de P(N > k): 0,99^k até a 49ª e o soft pity de 3 pontos depois dela dá E[N] ≈ 42,9.
    expect(expectedPullsPer6()).toBeCloseTo(42.9, 0);
    expect(run.rate6).toBeCloseTo(1 / expectedPullsPer6(), 3);
  });

  it("na Estreia, o ★6 nunca passa da 50ª e vem a cada ~32 puxadas", () => {
    const starter = simulate("estreia", 300_000, STARTER_RULES);
    expect(starter.maxGap6).toBeLessThanOrEqual(STARTER_HARD_PITY);
    expect(starter.maxGap4).toBeLessThanOrEqual(GUARANTEE_4_EVERY);
    expect(expectedPullsPer6(STARTER_RULES)).toBeCloseTo(31.8, 0);
  });
});

describe("banner", () => {
  it("só entrega heróis do próprio banner, e todo ★6 é o dele", () => {
    for (const banner of Object.values(BANNERS)) {
      const { results } = pullMany(banner!, emptyPity(), Rng.fromSeed(`pool-${banner!.id}`), 3000);
      for (const result of results) {
        expect(HEROES[result.heroId].rarity).toBe(result.rarity);
        if (result.rarity === 3) expect(COMMON_HEROES).toContain(result.heroId);
        else if (result.rarity === 6) expect(result.heroId).toBe(banner!.hero6);
        else expect(banner!.heroes).toContain(result.heroId);
      }
    }
  });

  it("o pity atravessa banners: 40 puxadas num, o ★6 sai no outro até a 30ª", () => {
    // Procura uma semente sem ★6 nas 40 primeiras, como um jogador azarado.
    let seed = 0;
    let first: ReturnType<typeof pullMany>;
    do first = pullMany(orion, emptyPity(), Rng.fromSeed(`azar-${++seed}`), 40);
    while (first.results.some((r) => r.rarity === 6));
    expect(first.pity.since6).toBe(40);
    const next = pullMany(BANNERS.escorpiao!, first.pity, Rng.fromSeed("depois"), 30);
    expect(next.results.some((r) => r.heroId === "escorpiao")).toBe(true);
  });

  it("a mesma semente reproduz exatamente as mesmas puxadas", () => {
    const a = pullMany(orion, emptyPity(), Rng.fromSeed("replay"), 30);
    const b = pullMany(orion, emptyPity(), Rng.fromSeed("replay"), 30);
    expect(a).toEqual(b);
  });
});
