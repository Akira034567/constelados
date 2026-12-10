import { describe, expect, it } from "vitest";
import { BANNERS, bannerOf, COMMON_HEROES, featuredAt, nextWindowOf, ROTATION, ROTATION_DAYS, ROTATION_START, upcoming } from "./banners";
import { HEROES, HERO_IDS } from "./heroes";

const banners = Object.values(BANNERS).map((b) => b!);
const DAY = 86_400_000;

describe("os 15 banners", () => {
  it("um banner por ★6", () => {
    const sixes = HERO_IDS.filter((id) => HEROES[id].rarity === 6);
    expect(banners).toHaveLength(15);
    expect(banners.map((b) => b.hero6).sort()).toEqual([...sixes].sort());
  });

  it("todo ★5 e ★4 mora em exatamente um banner", () => {
    const placed = banners.flatMap((b) => b.heroes);
    const others = HERO_IDS.filter((id) => HEROES[id].rarity === 4 || HEROES[id].rarity === 5);
    expect([...placed].sort()).toEqual([...others].sort());
    expect(new Set(placed).size).toBe(placed.length);
    for (const id of others) expect(bannerOf(id)!.heroes).toContain(id);
  });

  it("todo banner tem 1 ★6, ao menos um ★5 e ★4, e as Estrelas Anãs", () => {
    for (const b of banners) {
      expect(b.pool[6]).toEqual([b.hero6]);
      expect(b.pool[5].length).toBeGreaterThanOrEqual(1);
      expect(b.pool[4].length).toBeGreaterThanOrEqual(3);
      expect(b.pool[5].length + b.pool[4].length).toBe(5);
      expect(b.pool[3]).toEqual(COMMON_HEROES);
    }
    expect(COMMON_HEROES).toHaveLength(10);
    expect(bannerOf("lince")).toBeNull();
  });
});

describe("rotação", () => {
  const start = new Date(ROTATION_START);

  it("o destaque troca a cada 14 dias, na ordem, e o ciclo recomeça", () => {
    expect(featuredAt(start).banner.id).toBe("orion");
    expect(featuredAt(new Date(ROTATION_START + ROTATION_DAYS * DAY - 1)).banner.id).toBe("orion");
    expect(featuredAt(new Date(ROTATION_START + ROTATION_DAYS * DAY)).banner.id).toBe(ROTATION[1]);
    expect(featuredAt(new Date(ROTATION_START + 15 * ROTATION_DAYS * DAY)).banner.id).toBe("orion");
    // Antes do começo a fila anda para trás, sem buraco.
    expect(featuredAt(new Date(ROTATION_START - 1)).banner.id).toBe(ROTATION[14]);
  });

  it("cada janela começa onde a anterior termina", () => {
    const now = new Date(ROTATION_START + 20 * DAY);
    const list = upcoming(now);
    expect(list).toHaveLength(15);
    expect(list[0]!.start.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(list[0]!.end.getTime()).toBeGreaterThan(now.getTime());
    for (let i = 1; i < list.length; i++) expect(list[i]!.start).toEqual(list[i - 1]!.end);
    expect(new Set(list.map((w) => w.banner.id)).size).toBe(15);
  });

  it("Órion e Escorpião ficam em lados opostos da fila", () => {
    const gap = Math.abs(ROTATION.indexOf("orion") - ROTATION.indexOf("escorpiao"));
    expect(Math.min(gap, 15 - gap)).toBe(7);
  });

  it("sabe quando cada banner volta", () => {
    expect(nextWindowOf("orion", start).start).toEqual(start);
    expect(nextWindowOf(ROTATION[3]!, start).start).toEqual(new Date(ROTATION_START + 3 * ROTATION_DAYS * DAY));
  });
});
