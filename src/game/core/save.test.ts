import { describe, expect, it } from "vitest";
import { featuredAt, ROTATION, ROTATION_DAYS, ROTATION_START } from "../data/banners";
import { chooseStarter, claimSparkHero, grantHero, performPulls, resolveBanner, setSquad, starterLeft } from "./collection";
import { PULL_COST, SPARK_COST, STARTER_PULLS } from "./gacha";
import { startStage } from "./campaign";
import { startNebula } from "./nebula";
import { createDefaultSave, dropUnplayedBattle, exportCode, importCode, loadSave, sanitizeSave, SAVE_KEY, SAVE_VERSION, STARTER_FRAGMENTS, writeSave, type SaveStorage } from "./save";

/** Um instante dentro da n-ésima janela da rotação. */
const during = (turn: number) => new Date(ROTATION_START + (turn * ROTATION_DAYS + 3) * 86_400_000);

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
    expect(save.saveVersion).toBe(SAVE_VERSION);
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

  it("puxar cobra, avança o pity, guarda o RNG e entrega os heróis do banner em destaque", () => {
    const save = createDefaultSave("puxar");
    const now = during(2);
    const { banner, results } = performPulls(save, "featured", 10, now);
    expect(banner.id).toBe(ROTATION[2]);
    expect(results).toHaveLength(10);
    expect(save.fragments).toBe(STARTER_FRAGMENTS - 1000);
    expect(save.gacha.spark[banner.id]).toBe(10);
    expect(results.some((r) => r.rarity >= 4)).toBe(true);
    for (const r of results) {
      expect(save.roster[r.heroId]).toBeDefined();
      expect(banner.pool[r.rarity]).toContain(r.heroId);
    }
  });

  it("a mesma conta puxa a mesma coisa (semente no save)", () => {
    const now = during(0);
    const a = performPulls(createDefaultSave("replay"), "featured", 10, now);
    const b = performPulls(createDefaultSave("replay"), "featured", 10, now);
    expect(a).toEqual(b);
  });

  it("sem Fragmentos suficientes não puxa nem altera nada", () => {
    const save = createDefaultSave("pobre");
    save.fragments = 50;
    const before = structuredClone(save);
    expect(() => performPulls(save, "featured", 1)).toThrow();
    expect(save).toEqual(before);
  });

  it("o pity passa de um destaque para o seguinte", () => {
    const save = createDefaultSave("virada");
    save.fragments = 1e6;
    save.gacha.pity.since6 = 40;
    const a = performPulls(save, "featured", 1, during(0)).results[0]!;
    const b = performPulls(save, "featured", 1, during(1)).results[0]!;
    // O contador segue de um banner para o outro; só um ★6 zera.
    expect(save.gacha.pity.since6).toBe(b.rarity === 6 ? 0 : a.rarity === 6 ? 1 : 42);
  });

  it("faísca troca 150 puxadas no banner em destaque pelo ★6 dele", () => {
    const save = createDefaultSave("faisca");
    const now = during(0);
    const { banner } = featuredAt(now);
    save.gacha.spark[banner.id] = SPARK_COST + 3;
    expect(claimSparkHero(save, now).kind).toBe("new");
    expect(save.roster[banner.hero6]).toBeDefined();
    expect(save.gacha.spark[banner.id]).toBe(3);
    // A Faísca de um banner não vale no seguinte.
    expect(() => claimSparkHero(save, during(1))).toThrow();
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

describe("Estreia", () => {
  it("conta nova escolhe qualquer banner e pode trocar até a primeira puxada", () => {
    const save = createDefaultSave("estreia");
    expect(save.gacha.starter).toEqual({ bannerId: null, pulls: 0 });
    expect(resolveBanner(save, "starter")).toBeNull();
    expect(() => performPulls(save, "starter", 1)).toThrow();
    chooseStarter(save, "leao");
    chooseStarter(save, "dragao");
    expect(resolveBanner(save, "starter")!.banner.id).toBe("dragao");
    performPulls(save, "starter", 1);
    expect(() => chooseStarter(save, "leao")).toThrow();
    expect(() => chooseStarter(createDefaultSave("x"), "quimera")).toThrow();
  });

  it("o ★6 escolhido vem até a 50ª puxada, e a Estreia fecha nas 50", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const save = createDefaultSave(`estreia-${seed}`);
      save.fragments = STARTER_PULLS * PULL_COST;
      chooseStarter(save, "virgem");
      const got: string[] = [];
      for (let i = 0; i < STARTER_PULLS / 10; i++) got.push(...performPulls(save, "starter", 10).results.map((r) => r.heroId));
      expect(got).toContain("virgem");
      expect(starterLeft(save)).toBe(0);
      expect(resolveBanner(save, "starter")).toBeNull();
      expect(save.fragments).toBe(0);
      // A Estreia não acumula Faísca.
      expect(save.gacha.spark).toEqual({});
    }
  });

  it("não deixa passar das 50 nem numa 10×", () => {
    const save = createDefaultSave("teto");
    save.fragments = 1e6;
    chooseStarter(save, "aries");
    save.gacha.starter.pulls = STARTER_PULLS - 3;
    const before = structuredClone(save);
    expect(() => performPulls(save, "starter", 10)).toThrow();
    expect(save).toEqual(before);
    performPulls(save, "starter", 3);
    expect(starterLeft(save)).toBe(0);
  });

  it("as puxadas da Estreia contam no pity da rotação", () => {
    const save = createDefaultSave("ponte");
    save.fragments = 1e6;
    chooseStarter(save, "touro");
    save.gacha.pity.since6 = 0;
    const { results } = performPulls(save, "starter", 5);
    const last6 = results.map((r) => r.rarity).lastIndexOf(6);
    expect(save.gacha.pity.since6).toBe(last6 === -1 ? 5 : 4 - last6);
  });
});

describe("save v2 → v3", () => {
  it("o pity de cada banner vira um só, a Faísca do Órion muda de id e a Estreia fica livre", () => {
    const storage = memoryStorage({
      [SAVE_KEY]: JSON.stringify({
        saveVersion: 2,
        seed: "v2",
        roster: { lince: {} },
        gacha: {
          rng: [1, 2, 3, 4],
          pity: {
            cacador: { since6: 33, since5: 4, guaranteed6: true, spark: 120, total: 300 },
            sumido: { since6: 61, since5: 0, guaranteed6: false, spark: 5, total: 70 },
          },
        },
      }),
    });
    const { save } = loadSave(storage);
    expect(save.saveVersion).toBe(SAVE_VERSION);
    expect(save.gacha.rng).toEqual([1, 2, 3, 4]);
    expect(save.gacha.pity).toEqual({ since6: 61, since4: 0 });
    // Banner que não existe mais perde a Faísca; o do Órion leva a dele.
    expect(save.gacha.spark).toEqual({ orion: 120 });
    expect(save.gacha.starter).toEqual({ bannerId: null, pulls: 0 });
  });

  it("saneia contadores fora do lugar e Estreia inválida", () => {
    const save = sanitizeSave({
      seed: "s",
      roster: { lince: {} },
      gacha: { pity: { since6: 500, since4: -3 }, spark: { orion: 9, quimera: 4 }, starter: { bannerId: "quimera", pulls: 99 } },
    });
    expect(save.gacha.pity).toEqual({ since6: 69, since4: 0 });
    expect(save.gacha.spark).toEqual({ orion: 9 });
    expect(save.gacha.starter).toEqual({ bannerId: null, pulls: STARTER_PULLS });
  });
});
