import { describe, expect, it } from "vitest";
import { enemyStats, ENEMIES } from "../data/enemies";
import { heroStats, HEROES } from "../data/heroes";
import { ASCENSIONS, battleXp, ELIXIR_XP, levelCap, MAX_LEVEL, xpToNext } from "../data/progression";
import { addXp, ascend, ascendBlock, elixirsFor, feedElixirs, grantXp, levelWithElixirs, xpToReach } from "./progression";
import { createDefaultSave, newHero } from "./save";

describe("nível", () => {
  it("experiência sobe vários níveis de uma vez e guarda a sobra", () => {
    const hero = newHero(new Date());
    // Nv 1→2 pede 30, Nv 2→3 pede 40: 75 leva ao Nv 3 com 5 de sobra.
    expect(addXp(hero, 75)).toEqual({ from: 1, to: 3, capped: false });
    expect(hero).toMatchObject({ level: 3, xp: 5 });
  });

  it("para no teto da Ascensão e descarta o excedente", () => {
    const hero = newHero(new Date());
    expect(addXp(hero, 100_000)).toEqual({ from: 1, to: 10, capped: true });
    expect(hero.xp).toBe(0);
    // No teto, ganhar mais não muda nada.
    expect(addXp(hero, 500)).toEqual({ from: 10, to: 10, capped: true });
  });

  it("os tetos são 10, 20, 30 e 40", () => {
    expect([0, 1, 2, 3].map(levelCap)).toEqual([10, 20, 30, 40]);
    expect(levelCap(3)).toBe(MAX_LEVEL);
    expect(ASCENSIONS.map((a) => a.cap)).toEqual([20, 30, 40]);
  });

  it("a curva e a experiência por luta", () => {
    expect(xpToNext(1)).toBe(30);
    expect(xpToNext(9)).toBe(110);
    // Lutas dão pouca experiência: o nível vem dos Elixires.
    expect(battleXp(1)).toBe(5);
    expect(battleXp(10, true)).toBe(42);
  });

  it("vitória dá experiência só a quem lutou e só a heróis possuídos", () => {
    const save = createDefaultSave("xp");
    const gains = grantXp(save, ["lince", "orion"], 35);
    expect(gains).toEqual([{ heroId: "lince", amount: 35, from: 1, to: 2, capped: false }]);
    expect(save.roster.lince).toMatchObject({ level: 2, xp: 5 });
    expect(save.roster.flecha).toMatchObject({ level: 1, xp: 0 });
  });
});

describe("Elixires", () => {
  it("contam a experiência que falta, já descontando a guardada", () => {
    const hero = newHero(new Date());
    expect(xpToReach(hero, 3)).toBe(30 + 40);
    hero.xp = 25;
    expect(xpToReach(hero, 2)).toBe(5);
    expect(elixirsFor(hero, 2)).toBe(1);
    expect(elixirsFor(hero, 1)).toBe(0);
    // Nunca além do teto da Ascensão.
    expect(elixirsFor(hero, 40)).toBe(elixirsFor(hero, 10));
  });

  it("o nível que os Elixires alcançam", () => {
    const hero = newHero(new Date());
    expect(levelWithElixirs(hero, 0)).toBe(1);
    expect(levelWithElixirs(hero, 1)).toBe(2);
    expect(levelWithElixirs(hero, 10_000)).toBe(10);
  });

  it("gastar sobe o nível, desconta os Elixires e guarda a sobra", () => {
    const save = createDefaultSave("elixir");
    save.elixirs = 5;
    const use = feedElixirs(save, "lince", 3);
    expect(use).toMatchObject({ spent: 2, amount: 2 * ELIXIR_XP, from: 1, to: 3 });
    expect(save.elixirs).toBe(3);
    expect(save.roster.lince).toMatchObject({ level: 3, xp: 2 * ELIXIR_XP - 70 });
    expect(() => feedElixirs(save, "lince", 3)).toThrow();
    expect(() => feedElixirs(save, "lince", 10)).toThrow();
    expect(() => feedElixirs(save, "orion", 2)).toThrow();
  });
});

describe("status por nível", () => {
  it("Nv 1 sem Ascensão é o status base de sempre", () => {
    expect(heroStats("lince", 0)).toEqual({ ...HEROES.lince.stats, shield: 0 });
    expect(heroStats("lince", 3, 1, 0).atk).toBe(HEROES.lince.stats.atk + 1);
  });

  it("o nível escala o HP base e dá +1 de ataque a cada 10", () => {
    const base = HEROES.corvo.stats;
    expect(heroStats("corvo", 0, 10)).toMatchObject({ hp: Math.round(base.hp * 1.36), atk: base.atk + 1, move: base.move });
    expect(heroStats("corvo", 0, 40)).toMatchObject({ hp: Math.round(base.hp * 2.56), atk: base.atk + 4 });
    // Despertares somam por cima do HP escalado.
    expect(heroStats("corvo", 2, 40).hp).toBe(heroStats("corvo", 0, 40).hp + 2);
  });

  it("as Ascensões dão escudo, ataque e movimento", () => {
    const base = heroStats("flecha", 0, 20, 0);
    expect(heroStats("flecha", 0, 20, 1)).toEqual({ ...base, shield: 1 });
    expect(heroStats("flecha", 0, 20, 2)).toEqual({ ...base, shield: 1, atk: base.atk + 1 });
    expect(heroStats("flecha", 0, 20, 3)).toEqual({ ...base, shield: 1, atk: base.atk + 1, move: base.move + 1 });
  });

  it("inimigos crescem pela mesma regra", () => {
    expect(enemyStats("fragmento", 1)).toEqual({ hp: ENEMIES.fragmento.hp, atk: ENEMIES.fragmento.atk });
    expect(enemyStats("fragmento", 40)).toEqual({ hp: Math.round(5 * 2.56), atk: 2 + 4 });
    expect(enemyStats("eclipse", 20).hp).toBe(Math.round(24 * 1.76));
  });
});

describe("Ascensão Estelar", () => {
  it("só no teto de nível e com Poeira; cobra e abre o próximo teto", () => {
    const save = createDefaultSave("ascender");
    const lince = save.roster.lince!;
    expect(ascendBlock(save, "lince")).toBe("level");
    lince.level = 10;
    expect(ascendBlock(save, "lince")).toBe("dust");
    expect(() => ascend(save, "lince")).toThrow();
    save.dust = 45;
    expect(ascendBlock(save, "lince")).toBeNull();
    expect(ascend(save, "lince")).toBe(1);
    expect(save.dust).toBe(5);
    expect(levelCap(lince.ascension)).toBe(20);
    // Agora a experiência volta a contar.
    expect(addXp(lince, xpToNext(10))).toMatchObject({ from: 10, to: 11 });
  });

  it("para na terceira e não serve para herói que o jogador não tem", () => {
    const save = createDefaultSave("max");
    save.roster.lince!.ascension = 3;
    save.roster.lince!.level = 40;
    save.dust = 9999;
    expect(ascendBlock(save, "lince")).toBe("max");
    expect(ascendBlock(save, "orion")).toBe("max");
  });
});
