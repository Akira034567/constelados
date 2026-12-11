import { describe, expect, it } from "vitest";
import { DAILY_LOGIN, dayNumber, nextDayStart, PICKABLE_6, WELCOME_GIFTS } from "../data/gifts";
import { HEROES, MAX_AWAKENING } from "../data/heroes";
import { claimDaily, claimWelcome, dailyReady, dailyStep, welcomeOpen, welcomeReady } from "./gifts";
import { createDefaultSave, migrate, sanitizeSave, SAVE_VERSION } from "./save";

/** Meio-dia em Brasília do dia `d` de dezembro de 2026. */
const day = (d: number, hourBrasilia = 12) => new Date(Date.UTC(2026, 11, d, hourBrasilia + 3));

describe("dia dos presentes", () => {
  it("vira à 0h de Brasília, não à 0h UTC", () => {
    expect(dayNumber(day(11, 23))).toBe(dayNumber(day(11, 0)));
    expect(dayNumber(day(12, 0))).toBe(dayNumber(day(11, 0)) + 1);
    // 22h em Brasília já é dia seguinte em UTC, mas ainda é o mesmo dia de presente.
    expect(dayNumber(new Date(Date.UTC(2026, 11, 12, 1)))).toBe(dayNumber(day(11)));
    expect(nextDayStart(day(11)).toISOString()).toBe("2026-12-12T03:00:00.000Z");
  });
});

describe("Login diário", () => {
  it("dá de 15 a 30 Fragmentos por dia, numa semana que se repete", () => {
    const amounts = DAILY_LOGIN.map((r) => r.fragments ?? 0);
    expect(amounts).toHaveLength(7);
    expect(Math.min(...amounts)).toBe(15);
    expect(Math.max(...amounts)).toBe(30);
    for (let i = 1; i < amounts.length; i++) expect(amounts[i]).toBeGreaterThanOrEqual(amounts[i - 1]!);
  });

  it("um por dia: receber de novo no mesmo dia não vale; no outro dia vem o seguinte", () => {
    const save = createDefaultSave("diario", day(10));
    const before = save.fragments;
    expect(dailyReady(save, day(10))).toBe(true);
    expect(claimDaily(save, day(10)).fragments).toBe(15);
    expect(save.fragments).toBe(before + 15);
    expect(dailyReady(save, day(10, 23))).toBe(false);
    expect(() => claimDaily(save, day(10, 23))).toThrow();
    expect(dailyReady(save, day(11, 0))).toBe(true);
    claimDaily(save, day(11));
    expect(save.fragments).toBe(before + 30);
    expect(dailyStep(save)).toBe(2);
  });

  it("faltar um dia não zera a semana, e depois do 7º volta ao 1º", () => {
    const save = createDefaultSave("diario-semana", day(1));
    const got: number[] = [];
    // Dias pulados no meio: a semana segue de onde parou.
    for (const d of [1, 2, 5, 6, 9, 10, 20, 21]) got.push(claimDaily(save, day(d)).fragments ?? 0);
    expect(got).toEqual([15, 15, 20, 20, 25, 25, 30, 15]);
  });
});

describe("Boas-vindas", () => {
  it("dez presentes, o último um ★6 à escolha, e todos os ★6 entram na escolha", () => {
    expect(WELCOME_GIFTS).toHaveLength(10);
    expect(WELCOME_GIFTS.at(-1)).toEqual({ pick6: true });
    expect(WELCOME_GIFTS.slice(0, -1).every((r) => !r.pick6)).toBe(true);
    expect(PICKABLE_6.length).toBeGreaterThan(0);
    expect(PICKABLE_6.every((id) => HEROES[id].rarity === 6)).toBe(true);
    expect(PICKABLE_6).toHaveLength(Object.values(HEROES).filter((h) => h.rarity === 6).length);
  });

  it("um presente por dia, mesmo voltando dias depois, e no 10º dia o ★6 escolhido", () => {
    const save = createDefaultSave("boas-vindas", day(1));
    const totals = { fragments: save.fragments, elixirs: save.elixirs, dust: save.dust, astrolabes: save.astrolabes };
    let d = 1;
    for (let i = 0; i < 9; i++) {
      expect(welcomeReady(save, day(d))).toBe(true);
      const { reward, day: n } = claimWelcome(save, day(d));
      expect(n).toBe(i + 1);
      totals.fragments += reward.fragments ?? 0;
      totals.elixirs += reward.elixirs ?? 0;
      totals.dust += reward.dust ?? 0;
      totals.astrolabes += reward.astrolabes ?? 0;
      expect(welcomeReady(save, day(d, 22))).toBe(false);
      expect(() => claimWelcome(save, day(d, 22))).toThrow();
      d += i % 3 === 0 ? 3 : 1; // às vezes o jogador some uns dias
    }
    expect(save).toMatchObject(totals);
    // O 10º pede a escolha, e só aceita um ★6.
    expect(() => claimWelcome(save, day(d))).toThrow();
    expect(() => claimWelcome(save, day(d), "lince")).toThrow();
    const six = PICKABLE_6[0]!;
    expect(save.roster[six]).toBeUndefined();
    const { grant, day: last } = claimWelcome(save, day(d), six);
    expect(last).toBe(10);
    expect(grant?.kind).toBe("new");
    expect(save.roster[six]).toBeDefined();
    expect(welcomeOpen(save)).toBe(false);
    expect(welcomeReady(save, day(d + 1))).toBe(false);
    expect(() => claimWelcome(save, day(d + 1), six)).toThrow();
  });

  it("o ★6 que o jogador já tem ganha um Despertar (ou Poeira, no máximo)", () => {
    const save = createDefaultSave("boas-vindas-dup", day(1));
    const six = PICKABLE_6[1]!;
    save.roster[six] = { awakening: 2, copies: 3, obtainedAt: day(1).toISOString(), level: 1, xp: 0, ascension: 0 };
    save.welcome = { claimed: 9, lastDay: dayNumber(day(1)) };
    const { grant } = claimWelcome(save, day(2), six);
    expect(grant).toMatchObject({ kind: "awaken", awakening: 3 });

    const maxed = createDefaultSave("boas-vindas-max", day(1));
    maxed.roster[six] = { awakening: MAX_AWAKENING, copies: 7, obtainedAt: day(1).toISOString(), level: 1, xp: 0, ascension: 0 };
    maxed.welcome = { claimed: 9, lastDay: -1 };
    const dust = maxed.dust;
    expect(claimWelcome(maxed, day(2), six).grant?.kind).toBe("dust");
    expect(maxed.dust).toBeGreaterThan(dust);
  });
});

describe("save v4 → v5", () => {
  it("contas antigas ganham o Login diário e as Boas-vindas do zero", () => {
    const doc = migrate({ saveVersion: 4, seed: "v4", roster: { lince: {} } }, 4);
    expect(doc.saveVersion).toBe(SAVE_VERSION);
    const save = sanitizeSave(doc, day(11));
    expect(save.daily).toEqual({ lastDay: -1, count: 0 });
    expect(save.welcome).toEqual({ claimed: 0, lastDay: -1 });
    expect(dailyReady(save, day(11))).toBe(true);
    expect(welcomeReady(save, day(11))).toBe(true);
  });

  it("saneia progresso fora do lugar", () => {
    const save = sanitizeSave({ saveVersion: 5, roster: { lince: {} }, daily: { lastDay: "x", count: -3 }, welcome: { claimed: 99, lastDay: 20500 } }, day(11));
    expect(save.daily).toEqual({ lastDay: -1, count: 0 });
    expect(save.welcome).toEqual({ claimed: 10, lastDay: 20500 });
    expect(welcomeOpen(save)).toBe(false);
  });
});
