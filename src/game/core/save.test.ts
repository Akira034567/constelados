import { describe, expect, it } from "vitest";
import { CURRENT_BANNER } from "../data/banners";
import { claimSparkHero, grantHero, performPulls, setSquad } from "./collection";
import { SPARK_COST } from "./gacha";
import { createRun } from "./run";
import { createDefaultSave, exportCode, importCode, loadSave, sanitizeSave, SAVE_KEY, STARTER_FRAGMENTS, writeSave, type SaveStorage } from "./save";

function memoryStorage(initial: Record<string, string> = {}): SaveStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe("save", () => {
  it("conta nova: três heróis iniciais e Fragmentos para 20 puxadas", () => {
    const save = createDefaultSave("novo");
    expect(Object.keys(save.roster)).toEqual(["lince", "flecha", "corvo"]);
    expect(save.fragments).toBe(STARTER_FRAGMENTS);
    // Formação de 4 vagas: os três iniciais nas vagas 1–3, a 4 vazia.
    expect(save.squad).toEqual(["lince", "flecha", "corvo", null]);
    expect(save.roster.lince).toMatchObject({ level: 1, xp: 0, ascension: 0 });
  });

  it("grava e carrega o mesmo documento", () => {
    const storage = memoryStorage();
    const save = createDefaultSave("ida-e-volta");
    save.fragments = 123;
    writeSave(storage, save);
    expect(loadSave(storage).save).toEqual(save);
  });

  it("JSON quebrado vira conta nova sinalizada, sem lançar", () => {
    const { save, corrupted } = loadSave(memoryStorage({ [SAVE_KEY]: "{nada" }));
    expect(corrupted).toBe(true);
    expect(save.fragments).toBe(STARTER_FRAGMENTS);
  });

  it("saneia herói desconhecido, número negativo e esquadrão inválido", () => {
    const save = sanitizeSave({
      seed: "s",
      fragments: -50,
      roster: { lince: { awakening: 99, copies: 3 }, dragao: { awakening: 1 } },
      squad: ["dragao", "lince", "lince", "orion"],
    });
    expect(save.fragments).toBe(0);
    expect(Object.keys(save.roster)).toEqual(["lince"]);
    expect(save.roster.lince!.awakening).toBe(6);
    // Cada herói fica na vaga em que estava; o inválido e o repetido viram vaga vazia.
    expect(save.squad).toEqual([null, "lince", null, null]);
  });

  it("save de antes dos níveis: herói no Nv 1, formação corrida vira vagas e o Eclipse vencido vale o Céu I", () => {
    const save = sanitizeSave({
      seed: "velho",
      roster: { lince: { awakening: 2, copies: 3 }, flecha: { awakening: 0, copies: 1 } },
      squad: ["flecha", "lince"],
      stats: { bossCleared: true },
    });
    expect(save.roster.lince).toMatchObject({ awakening: 2, level: 1, xp: 0, ascension: 0 });
    expect(save.squad).toEqual(["flecha", "lince", null, null]);
    expect(save.progress).toEqual({ skyCleared: 1, nebulaCleared: 0 });
    expect(save.nebula).toBeNull();
  });

  it("nível acima do teto da Ascensão desce ao teto, e no teto não sobra experiência", () => {
    const save = sanitizeSave({ seed: "s", roster: { lince: { level: 35, xp: 500, ascension: 1 }, corvo: { level: 7, xp: 9999 } } });
    expect(save.roster.lince).toMatchObject({ level: 20, xp: 0, ascension: 1 });
    expect(save.roster.corvo!.xp).toBeLessThan(90);
  });

  it("expedição antiga sem o nível de Despertar herda o da coleção", () => {
    const save = createDefaultSave("antiga");
    save.roster.lince!.awakening = 4;
    save.run = createRun([{ heroId: "lince", awakening: 4 }, { heroId: "flecha", awakening: 0 }], "antiga:r0");
    const doc = JSON.parse(JSON.stringify(save)) as { run: { party: Record<string, unknown>[] } };
    for (const member of doc.run.party) delete member.awakening;
    const clean = sanitizeSave(doc);
    expect(clean.run!.party.map((m) => m.awakening)).toEqual([4, 0]);
  });

  it("o código de exportação devolve a mesma conta (com acentos)", () => {
    const save = createDefaultSave("exportação-çã");
    save.dust = 77;
    const back = importCode(exportCode(save));
    expect(back.dust).toBe(77);
    expect(back.seed).toBe("exportação-çã");
    expect(() => importCode("não é base64!")).toThrow();
  });
});

describe("coleção", () => {
  it("herói repetido desperta até 6 e depois vira Poeira", () => {
    const save = createDefaultSave("dup");
    for (let i = 1; i <= 6; i++) expect(grantHero(save, "lince")).toMatchObject({ kind: "awaken", awakening: i });
    expect(grantHero(save, "lince")).toEqual({ kind: "dust", awakening: 6, dust: 5 });
    expect(save.dust).toBe(5);
  });

  it("puxar cobra, avança o pity, guarda o RNG e entrega os heróis", () => {
    const save = createDefaultSave("puxar");
    const results = performPulls(save, CURRENT_BANNER, 10);
    expect(results).toHaveLength(10);
    expect(save.fragments).toBe(STARTER_FRAGMENTS - 1000);
    expect(save.gacha.pity[CURRENT_BANNER.id]!.total).toBe(10);
    expect(results.some((r) => r.rarity >= 5)).toBe(true);
    for (const r of results) expect(save.roster[r.heroId]).toBeDefined();
  });

  it("a mesma conta puxa a mesma coisa (semente no save)", () => {
    const a = performPulls(createDefaultSave("replay"), CURRENT_BANNER, 10);
    const b = performPulls(createDefaultSave("replay"), CURRENT_BANNER, 10);
    expect(a).toEqual(b);
  });

  it("sem Fragmentos suficientes não puxa nem altera nada", () => {
    const save = createDefaultSave("pobre");
    save.fragments = 50;
    const before = structuredClone(save);
    expect(() => performPulls(save, CURRENT_BANNER, 1)).toThrow();
    expect(save).toEqual(before);
  });

  it("faísca troca 150 puxadas pelo destaque", () => {
    const save = createDefaultSave("faisca");
    save.gacha.pity[CURRENT_BANNER.id]!.spark = SPARK_COST + 3;
    expect(claimSparkHero(save, CURRENT_BANNER, "orion").kind).toBe("new");
    expect(save.gacha.pity[CURRENT_BANNER.id]!.spark).toBe(3);
    expect(() => claimSparkHero(save, CURRENT_BANNER, "lince")).toThrow();
  });

  it("formação: 4 vagas, só heróis possuídos, sem repetir; vaga inválida fica vazia", () => {
    const save = createDefaultSave("esquadrao");
    setSquad(save, ["corvo", "orion", "corvo", "lince", "flecha"]);
    expect(save.squad).toEqual(["corvo", null, null, "lince"]);
    expect(() => setSquad(save, ["orion"])).toThrow();
    expect(() => setSquad(save, [null, null, null, null])).toThrow();
  });

  it("formação guarda a vaga escolhida, com buracos", () => {
    const save = createDefaultSave("vagas");
    setSquad(save, [null, null, "lince", "flecha"]);
    expect(save.squad).toEqual([null, null, "lince", "flecha"]);
  });
});
