import { describe, expect, it } from "vitest";
import { applyAction } from "./account";
import { setSquad, setTeam } from "./collection";
import { createDefaultSave, loadSave, padSquad, sanitizeSave, SAVE_KEY, TEAM_COUNT, type SaveStorage } from "./save";

const memory = (doc: unknown): SaveStorage => {
  const data = new Map([[SAVE_KEY, JSON.stringify(doc)]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

/** Os times montados: até cinco, um deles é o da vez (a formação da próxima luta). */
describe("times", () => {
  it("conta nova: o Time 1 é o esquadrão inicial e os outros estão vazios", () => {
    const save = createDefaultSave("times");
    expect(save.teams).toHaveLength(TEAM_COUNT);
    expect(save.team).toBe(0);
    expect(save.teams[0]).toEqual(save.squad);
    expect(save.teams.slice(1).every((t) => t.every((id) => id === null))).toBe(true);
  });

  it("save da v5: a formação de antes vira o Time 1, e ele é o da vez", () => {
    const { save } = loadSave(memory({ saveVersion: 5, seed: "v5", roster: { lince: {}, corvo: {} }, squad: [null, "corvo", "lince", null] }));
    expect(save.squad).toEqual([null, "corvo", "lince", null]);
    expect(save.teams[0]).toEqual([null, "corvo", "lince", null]);
    expect(save.team).toBe(0);
    expect(save.teams).toHaveLength(TEAM_COUNT);
  });

  it("montar outro time o escolhe; escolher um time já montado o traz de volta", () => {
    const save = createDefaultSave("times");
    const first = [...save.squad];
    setTeam(save, 2, padSquad(["corvo"]));
    expect(save.team).toBe(2);
    expect(save.squad).toEqual(padSquad(["corvo"]));
    expect(save.teams[0]).toEqual(first);
    setTeam(save, 0, save.teams[0]!);
    expect(save.team).toBe(0);
    expect(save.squad).toEqual(first);
  });

  it("time vazio não vira o da vez, e o da vez nunca fica vazio", () => {
    const save = createDefaultSave("times");
    setTeam(save, 3, padSquad([]));
    expect(save.team).toBe(0);
    expect(() => setTeam(save, 0, padSquad([]))).toThrow();
    expect(() => setTeam(save, TEAM_COUNT, padSquad(["corvo"]))).toThrow();
  });

  it("trocar a formação mexe só no time da vez", () => {
    const save = createDefaultSave("times");
    setTeam(save, 1, padSquad(["lince"]));
    setSquad(save, padSquad(["flecha", "lince"]));
    expect(save.teams[1]).toEqual(padSquad(["flecha", "lince"]));
    expect(save.teams[0]).toEqual(padSquad(["lince", "flecha", "corvo"]));
  });

  it("o saneamento limpa os times (herói que não tem some) e mantém o da vez igual à formação", () => {
    const save = sanitizeSave({
      seed: "s",
      roster: { lince: {}, corvo: {} },
      squad: ["corvo", null, null, null],
      teams: [["lince"], ["orion", "corvo"], "lixo"],
      team: 9,
    });
    expect(save.team).toBe(TEAM_COUNT - 1);
    expect(save.teams[TEAM_COUNT - 1]).toEqual(padSquad(["corvo"]));
    expect(save.teams[1]).toEqual(padSquad([null, "corvo"]));
    expect(save.teams[2]).toEqual(padSquad([]));
  });

  it("é uma ação de conta (o servidor aplica igual)", () => {
    const save = createDefaultSave("times");
    applyAction(save, { t: "setTeam", team: 4, squad: padSquad(["flecha"]) }, { now: new Date(), authority: true });
    expect(save.team).toBe(4);
    expect(save.squad).toEqual(padSquad(["flecha"]));
  });
});
