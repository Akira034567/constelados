import { describe, expect, it } from "vitest";
import { BANNERS, CURRENT_BANNER, type BannerDef } from "../data/banners";
import { HEROES } from "../data/heroes";
import { chance6, emptyPity, GUARANTEE_5_EVERY, HARD_PITY, pullMany, pullOnce, RATES, rollRarity, type PityState } from "./gacha";
import { Rng } from "./rng";
import type { Rarity } from "./types";

/** Banner de teste com um ★6 fora do destaque, para o 50/50 ter o que perder. */
const twoSixBanner: BannerDef = {
  ...CURRENT_BANNER,
  id: "teste",
  pool: { ...CURRENT_BANNER.pool, 6: ["orion", "cassiopeia"] },
};

describe("taxas base", () => {
  it("sem pity, a distribuição de raridade bate com as taxas anunciadas", () => {
    const rng = Rng.fromSeed("taxas");
    const counts: Record<Rarity, number> = { 3: 0, 4: 0, 5: 0, 6: 0 };
    const n = 400_000;
    // Contadores zerados a cada sorteio: mede só a tabela, sem soft pity nem garantia.
    for (let i = 0; i < n; i++) counts[rollRarity(emptyPity(), rng)]++;
    for (const rarity of [3, 4, 5, 6] as Rarity[]) {
      expect(counts[rarity] / n).toBeCloseTo(RATES[rarity], 2);
    }
  });

  it("soft pity sobe a partir da 50ª e trava em 100% antes da 70ª", () => {
    expect(chance6(1)).toBe(RATES[6]);
    expect(chance6(49)).toBe(RATES[6]);
    expect(chance6(50)).toBeCloseTo(0.07);
    expect(chance6(60)).toBeCloseTo(0.67);
    expect(chance6(HARD_PITY)).toBe(1);
  });
});

describe("1.000.000 de puxadas", () => {
  const rng = Rng.fromSeed("milhao");
  let pity: PityState = emptyPity();
  let gap6 = 0;
  let gap5 = 0;
  let maxGap6 = 0;
  let maxGap5 = 0;
  let sixes = 0;
  let featuredSixes = 0;
  let lostFiftyFifty = 0;
  let guaranteedAfterLoss = true;
  let pendingGuarantee = false;
  const total = 1_000_000;

  for (let i = 0; i < total; i++) {
    const { result, pity: next } = pullOnce(twoSixBanner, pity, rng);
    pity = next;
    gap6++;
    gap5++;
    if (result.rarity === 6) {
      maxGap6 = Math.max(maxGap6, gap6);
      gap6 = 0;
      sixes++;
      if (result.featured) featuredSixes++;
      if (pendingGuarantee && !result.featured) guaranteedAfterLoss = false;
      pendingGuarantee = !result.featured;
      if (!result.featured) lostFiftyFifty++;
    }
    if (result.rarity >= 5) {
      maxGap5 = Math.max(maxGap5, gap5);
      gap5 = 0;
    }
  }

  it("nenhum ★6 passa do hard pity", () => {
    expect(maxGap6).toBeLessThanOrEqual(HARD_PITY);
  });

  it("toda janela de 10 puxadas tem ★5 ou melhor", () => {
    expect(maxGap5).toBeLessThanOrEqual(GUARANTEE_5_EVERY);
  });

  it("taxa consolidada de ★6 fica em ~2,4% (um a cada ~42 puxadas)", () => {
    // Soma de P(N > k): 0,99^k até a 49ª e o soft pity depois dela dá E[N] ≈ 41,7.
    const rate = sixes / total;
    expect(rate).toBeGreaterThan(0.022);
    expect(rate).toBeLessThan(0.026);
  });

  it("50/50: quem perde leva o destaque no ★6 seguinte", () => {
    expect(lostFiftyFifty).toBeGreaterThan(0);
    expect(guaranteedAfterLoss).toBe(true);
    // Ganha metade dos 50/50, e os perdidos viram garantia: ~2/3 dos ★6 são o destaque.
    expect(featuredSixes / sixes).toBeGreaterThan(0.62);
    expect(featuredSixes / sixes).toBeLessThan(0.71);
  });
});

describe("banner real", () => {
  it("só entrega heróis do pool com a raridade certa", () => {
    const { results } = pullMany(BANNERS.cacador!, emptyPity(), Rng.fromSeed("pool"), 5000);
    for (const result of results) {
      expect(HEROES[result.heroId].rarity).toBe(result.rarity);
    }
  });

  it("perder o 50/50 do Órion traz outro ★6, e o ★6 seguinte é o Órion garantido", () => {
    let pity = emptyPity();
    const rng = Rng.fromSeed("orion");
    const seen = new Set<string>();
    let lastSix: string | null = null;
    for (let i = 0; i < 20_000; i++) {
      const { result, pity: next } = pullOnce(CURRENT_BANNER, pity, rng);
      pity = next;
      if (result.rarity !== 6) continue;
      expect(HEROES[result.heroId].rarity).toBe(6);
      if (lastSix !== null && lastSix !== "orion") expect(result.heroId).toBe("orion");
      expect(pity.guaranteed6).toBe(result.heroId !== "orion");
      seen.add(result.heroId);
      lastSix = result.heroId;
    }
    // Todo ★6 fora do destaque pode sair na derrota do 50/50.
    expect(seen.has("orion")).toBe(true);
    expect(seen).toEqual(new Set(CURRENT_BANNER.pool[6]));
  });

  it("sem ★6 fora do destaque, a garantia não fica pendurada", () => {
    const solo = { ...CURRENT_BANNER, pool: { ...CURRENT_BANNER.pool, 6: ["orion" as const] } };
    let pity = emptyPity();
    const rng = Rng.fromSeed("solo");
    for (let i = 0; i < 20_000; i++) {
      const { result, pity: next } = pullOnce(solo, pity, rng);
      pity = next;
      if (result.rarity === 6) expect(result.heroId).toBe("orion");
      expect(pity.guaranteed6).toBe(false);
    }
  });

  it("a mesma semente reproduz exatamente as mesmas puxadas", () => {
    const a = pullMany(CURRENT_BANNER, emptyPity(), Rng.fromSeed("replay"), 30);
    const b = pullMany(CURRENT_BANNER, emptyPity(), Rng.fromSeed("replay"), 30);
    expect(a).toEqual(b);
  });

  it("faísca conta toda puxada", () => {
    const { pity } = pullMany(CURRENT_BANNER, emptyPity(), Rng.fromSeed("spark"), 25);
    expect(pity.spark).toBe(25);
    expect(pity.total).toBe(25);
  });
});
