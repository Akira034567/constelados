import { describe, expect, it } from "vitest";
import { STAGES, SWEEPS_PER_DAY, sweepReward } from "../data/campaign";
import { battleXp } from "../data/progression";
import { sweepable, sweepsLeft, sweepStage } from "./campaign";
import { createDefaultSave, loadSave, type SaveData } from "./save";

const NOON = new Date("2026-12-14T15:00:00Z");
const NEXT_DAY = new Date("2026-12-15T15:00:00Z");

/** Uma conta que já venceu os três primeiros estágios: o 1º com 3 estrelas, o 2º com 2. */
function veteran(): SaveData {
  const save = createDefaultSave("varre", NOON);
  save.campaign.cleared = 3;
  save.campaign.stars = [3, 2, 3];
  return save;
}

describe("varredura da Carta Celeste", () => {
  it("só nos estágios vencidos com as 3 estrelas", () => {
    const save = veteran();
    expect(sweepable(save, 0)).toBe(true);
    expect(sweepable(save, 1)).toBe(false);
    expect(sweepable(save, 3)).toBe(false);
    expect(() => sweepStage(save, 1, 1, NOON)).toThrow();
  });

  it("rende Elixires e experiência, nunca Fragmentos", () => {
    const save = veteran();
    const fragments = save.fragments;
    const elixirs = save.elixirs;
    const out = sweepStage(save, 0, 3, NOON);
    expect(out.times).toBe(3);
    expect(save.fragments).toBe(fragments);
    expect(out.elixirs).toBe(sweepReward(STAGES[0]!).elixirs * 3);
    expect(save.elixirs).toBe(elixirs + out.elixirs);
    expect(out.xp.length).toBeGreaterThan(0);
    expect(out.xp[0]!.amount).toBe(battleXp(STAGES[0]!.level, STAGES[0]!.boss) * 3);
  });

  it("tem limite por dia, somando todos os estágios, e o limite volta no dia seguinte", () => {
    const save = veteran();
    expect(sweepsLeft(save, NOON)).toBe(SWEEPS_PER_DAY);
    sweepStage(save, 0, SWEEPS_PER_DAY - 2, NOON);
    // Pede 5, mas só sobram 2 hoje.
    expect(sweepStage(save, 2, 5, NOON).times).toBe(2);
    expect(sweepsLeft(save, NOON)).toBe(0);
    expect(() => sweepStage(save, 0, 1, NOON)).toThrow();
    expect(sweepsLeft(save, NEXT_DAY)).toBe(SWEEPS_PER_DAY);
    expect(sweepStage(save, 0, 1, NEXT_DAY).times).toBe(1);
    expect(sweepsLeft(save, NEXT_DAY)).toBe(SWEEPS_PER_DAY - 1);
  });

  it("o contador do dia vai no save (fechar o app não zera o limite)", () => {
    const save = veteran();
    sweepStage(save, 0, 4, NOON);
    const stored = JSON.stringify(save);
    const { save: again } = loadSave({ getItem: () => stored, setItem: () => {}, removeItem: () => {} } as never, { now: NOON });
    expect(sweepsLeft(again, NOON)).toBe(SWEEPS_PER_DAY - 4);
  });
});
