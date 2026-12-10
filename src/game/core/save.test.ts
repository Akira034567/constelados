import { describe, expect, it } from "vitest";
import { CURRENT_BANNER } from "../data/banners";
import { claimSparkHero, grantHero, performPulls, setSquad } from "./collection";
import { SPARK_COST } from "./gacha";
import { startStage } from "./campaign";
import { startNebula } from "./nebula";
import { createDefaultSave, dropUnplayedBattle, exportCode, importCode, loadSave, sanitizeSave, SAVE_KEY, STARTER_FRAGMENTS, writeSave, type SaveStorage } from "./save";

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
      roster: { lince: { awakening: 99, copies: 3 }, quimera: { awakening: 1 } },
      squad: ["quimera", "lince", "lince", "orion"],
    });
    expect(save.fragments).toBe(0);
    expect(Object.keys(save.roster)).toEqual(["lince"]);
    expect(save.roster.lince!.awakening).toBe(6);
    // Cada herói fica na vaga em que estava; o inválido e o repetido viram vaga vazia.
    expect(save.squad).toEqual([null, "lince", null, null]);
  });

  it("save de antes dos níveis: herói no Nv 1 e formação corrida vira vagas", () => {
    const save = sanitizeSave({
      seed: "velho",
      roster: { lince: { awakening: 2, copies: 3 }, flecha: { awakening: 0, copies: 1 } },
      squad: ["flecha", "lince"],
    });
    expect(save.roster.lince).toMatchObject({ awakening: 2, level: 1, xp: 0, ascension: 0 });
    expect(save.squad).toEqual(["flecha", "lince", null, null]);
    expect(save.nebula).toBeNull();
    expect(save.stage).toBeNull();
  });

  it("v1 → v2: cada Céu vencido vale um capítulo, a expedição se perde e chegam os Elixires", () => {
    const storage = memoryStorage({
      [SAVE_KEY]: JSON.stringify({
        saveVersion: 1,
        seed: "v1",
        roster: { lince: { awakening: 0, copies: 1, level: 12, xp: 0, ascension: 1 } },
        squad: ["lince"],
        run: { nodes: [], party: [] },
        runCount: 4,
        progress: { skyCleared: 2, nebulaCleared: 3 },
        stats: { bossCleared: true, runsWon: 2 },
      }),
    });
    const { save } = loadSave(storage);
    expect(save.saveVersion).toBe(2);
    expect(save.campaign.cleared).toBe(20);
    expect(save.campaign.stars).toHaveLength(20);
    expect(save.progress).toEqual({ nebulaCleared: 3 });
    expect(save.elixirs).toBeGreaterThan(0);
    expect(save.tutorial).toEqual({ intro: false, battle: false, level: false });
    expect("run" in save).toBe(false);
  });

  it("v1 que só venceu o Eclipse uma vez (antes dos Céus) ganha o capítulo I", () => {
    const { save } = loadSave(memoryStorage({ [SAVE_KEY]: JSON.stringify({ seed: "v0", roster: { lince: {} }, stats: { bossCleared: true } }) }));
    expect(save.campaign.cleared).toBe(10);
  });

  it("nível acima do teto da Ascensão desce ao teto, e no teto não sobra experiência", () => {
    const save = sanitizeSave({ seed: "s", roster: { lince: { level: 35, xp: 500, ascension: 1 }, corvo: { level: 7, xp: 9999 } } });
    expect(save.roster.lince).toMatchObject({ level: 20, xp: 0, ascension: 1 });
    expect(save.roster.corvo!.xp).toBeLessThan(90);
  });

  it("a luta de estágio em andamento sobrevive ao recarregar; estágio inexistente ou fechado some", () => {
    const save = createDefaultSave("luta");
    startStage(save, 0);
    save.stage!.played = true;
    const back = sanitizeSave(JSON.parse(JSON.stringify(save)));
    expect(back.stage?.stageIndex).toBe(0);
    expect(back.stage?.played).toBe(true);
    expect(sanitizeSave({ ...JSON.parse(JSON.stringify(save)), stage: { stageIndex: 7, battle: save.stage!.battle, played: true } }).stage).toBeNull();
  });

  it("luta em que o jogador não fez nada não fica salva, e entrar de novo dá a mesma luta", () => {
    const save = createDefaultSave("intocada");
    const first = startStage(save, 0);
    expect(save.stage?.played).toBe(false);
    expect(save.stageCount).toBe(1);
    expect(dropUnplayedBattle(save)).toBe(true);
    expect(save.stage).toBeNull();
    expect(save.stageCount).toBe(0);
    expect(startStage(save, 0)).toEqual(first);

    // Fechou o app logo depois de entrar: ao abrir de novo, a luta some.
    const back = sanitizeSave(JSON.parse(JSON.stringify(save)));
    expect(back.stage).toBeNull();
    expect(back.stageCount).toBe(0);

    // Nebulosa, a mesma coisa.
    const neb = createDefaultSave("intocada-neb");
    startNebula(neb, "lagoa");
    expect(dropUnplayedBattle(neb)).toBe(true);
    expect(neb.nebula).toBeNull();
    expect(neb.nebulaCount).toBe(0);

    // Jogada (ou guardada antes desta regra, sem a marca): fica.
    startNebula(neb, "lagoa");
    neb.nebula!.played = true;
    expect(dropUnplayedBattle(neb)).toBe(false);
    const legacy = JSON.parse(JSON.stringify(neb));
    delete legacy.nebula.played;
    expect(sanitizeSave(legacy).nebula?.nebulaId).toBe("lagoa");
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
