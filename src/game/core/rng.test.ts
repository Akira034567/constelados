import { describe, expect, it } from "vitest";
import { Rng } from "./rng";

describe("Rng", () => {
  it("a mesma semente gera a mesma sequência", () => {
    const a = Rng.fromSeed("orion");
    const b = Rng.fromSeed("orion");
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it("retoma do estado salvo exatamente de onde parou", () => {
    const rng = Rng.fromSeed(42);
    rng.next();
    rng.next();
    const resumed = new Rng(rng.state);
    expect(resumed.next()).toBe(rng.next());
  });

  it("sementes diferentes divergem", () => {
    expect(Rng.fromSeed("a").next()).not.toBe(Rng.fromSeed("b").next());
  });

  it("int fica dentro do intervalo e cobre todos os valores", () => {
    const rng = Rng.fromSeed("dados");
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const value = rng.int(6);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
      seen.add(value);
    }
    expect(seen.size).toBe(6);
  });
});
