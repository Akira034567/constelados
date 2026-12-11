import { describe, expect, it } from "vitest";
import { featuredAt } from "../data/banners";
import { STAGES } from "../data/campaign";
import { DISTORTIONS, ELITE_STAGES, ELITE_STAR_ASTROLABES, eliteReplay } from "../data/elite";
import { ENCOUNTERS } from "../data/encounters";
import { ENEMIES, type EnemyKind } from "../data/enemies";
import { BLESSING, EVENT_MILESTONES, eventAt, eventByKey, PROVA_COUNT, PROVA_STAR_ASTROLABES } from "../data/events";
import { HEROES, heroStats, type HeroId } from "../data/heroes";
import { shopStock, shopWeek, WEEK_MS } from "../data/shop";
import type { BattleState } from "./battle";
import { startStage } from "./campaign";
import { eliteChapterOpen, eliteUnlocked, finishElite, startElite } from "./elite";
import { eventProgress, eventStars, finishProva, provaUnlocked, squadMagnitude, startProva } from "./event";
import { startNebula } from "./nebula";
import { createDefaultSave, dropUnplayedBattle, loadSave, padSquad, sanitizeSave, SAVE_KEY, SAVE_VERSION, type SaveData, type SaveStorage } from "./save";
import { buyItem, shopBought, shopLeft } from "./shop";

function end(battle: BattleState, opts: { won: boolean; turn?: number }): BattleState {
  const b = structuredClone(battle);
  b.phase = opts.won ? "won" : "lost";
  b.turn = opts.turn ?? 1;
  return b;
}

/** Uma data no meio do primeiro destaque (Órion). */
const NOW = new Date(Date.UTC(2026, 11, 10, 15));

describe("Elite", () => {
  it("cinco estágios por capítulo, o último é o chefe, acima do Eclipse da campanha", () => {
    expect(ELITE_STAGES).toHaveLength(10 * 5);
    const bosses = STAGES.filter((s) => s.boss);
    for (const stage of ELITE_STAGES) {
      expect(ENCOUNTERS[stage.encounterId]).toBeDefined();
      expect(ENCOUNTERS[stage.encounterId]!.enemies.some((e) => e.kind === "eclipse")).toBe(stage.boss);
      expect(stage.level).toBeGreaterThan(bosses[stage.chapter - 1]!.level);
      expect(stage.boost).toMatchObject(DISTORTIONS[stage.chapter - 1]!.boost);
    }
    expect(new Set(ELITE_STAGES.map((s) => s.name)).size).toBe(ELITE_STAGES.length);
    expect(new Set([...ELITE_STAGES.map((s) => s.name), ...STAGES.map((s) => s.name)]).size).toBe(ELITE_STAGES.length + STAGES.length);
  });

  it("o capítulo Elite abre com o Eclipse da campanha, e os estágios vão em ordem", () => {
    const save = createDefaultSave("elite-abre");
    expect(eliteChapterOpen(save, 1)).toBe(false);
    expect(() => startElite(save, 0)).toThrow();
    save.campaign.cleared = 10;
    expect(eliteUnlocked(save, 0)).toBe(true);
    expect(eliteUnlocked(save, 1)).toBe(false);
    expect(eliteUnlocked(save, 5)).toBe(false);
  });

  it("a Distorção entra nos inimigos: escudo, armadura e passo a mais", () => {
    const save = createDefaultSave("elite-distorcao");
    save.campaign.cleared = 50;
    save.elite.cleared = [5, 5, 5, 5, 0];
    const battle = startElite(save, 20);
    for (const e of battle.units.filter((u) => u.side === "enemy")) {
      const def = ENEMIES[e.kind as EnemyKind];
      expect(e.shield).toBe(3);
      expect(e.armor).toBe((def.armor ?? 0) + 1);
      expect(e.level).toBe(ELITE_STAGES[20]!.level);
    }
    save.challenge = null;
    const second = startElite(save, 5);
    for (const e of second.units.filter((u) => u.side === "enemy")) {
      const def = ENEMIES[e.kind as EnemyKind];
      expect(e.move).toBe(def.move > 0 ? def.move + 1 : 0);
    }
  });

  it("primeira vitória paga Astrolábios e Poeira, estrelas novas pagam mais, e repetir paga pouco", () => {
    const save = createDefaultSave("elite-vence");
    save.campaign.cleared = 10;
    const stage = ELITE_STAGES[0]!;
    const first = finishElite(save, end(startElite(save, 0), { won: true, turn: 1 }));
    expect(first).toMatchObject({ won: true, stars: 3, newStars: [2, 3], firstClear: true });
    expect(first.astrolabes).toBe(stage.astrolabes + 2 * ELITE_STAR_ASTROLABES);
    expect(first.dust).toBe(stage.dust);
    expect(first.unlocked?.index).toBe(1);
    expect(save.astrolabes).toBe(first.astrolabes);
    expect(save.elite.cleared[0]).toBe(1);
    expect(save.elite.stars[0]).toBe(3);
    expect(save.challenge).toBeNull();
    const again = finishElite(save, end(startElite(save, 0), { won: true, turn: 1 }));
    expect(again).toMatchObject({ firstClear: false, newStars: [], unlocked: null });
    expect(again.astrolabes).toBe(eliteReplay(stage).astrolabes);
    expect(save.elite.cleared[0]).toBe(1);
  });

  it("derrota não rende nada", () => {
    const save = createDefaultSave("elite-perde");
    save.campaign.cleared = 10;
    const outcome = finishElite(save, end(startElite(save, 0), { won: false }));
    expect(outcome).toMatchObject({ won: false, astrolabes: 0, dust: 0, xp: [] });
    expect(save.elite.cleared[0]).toBe(0);
  });
});

describe("Eventos", () => {
  it("um Evento por destaque, com as estrelas da constelação do ★6 e a chave da janela", () => {
    const event = eventAt(NOW);
    const window = featuredAt(NOW);
    expect(event.banner.id).toBe(window.banner.id);
    expect(event.start).toEqual(window.start);
    expect(event.provas).toHaveLength(PROVA_COUNT);
    expect(event.provas[0]!.name).toBe("Rigel");
    for (const p of event.provas) expect(ENCOUNTERS[p.encounterId]).toBeDefined();
    expect(event.provas.at(-1)!.level).toBeGreaterThan(event.provas[0]!.level);
    expect(eventByKey(event.key)?.key).toBe(event.key);
    expect(eventByKey("orion@lixo")).toBeNull();
    // O destaque seguinte traz outro Evento.
    const next = eventAt(new Date(window.end.getTime() + 1000));
    expect(next.key).not.toBe(event.key);
    expect(next.banner.id).not.toBe(event.banner.id);
  });

  it("todos os 15 Eventos têm cinco Provas com nome", () => {
    for (let i = 0; i < 15; i++) {
      const event = eventAt(new Date(featuredAt(NOW, i).start.getTime() + 3600_000));
      expect(new Set(event.provas.map((p) => p.name)).size).toBe(PROVA_COUNT);
    }
  });

  it("os heróis do banner em destaque entram abençoados", () => {
    const save = createDefaultSave("evento-bencao");
    save.roster.orion = { awakening: 0, copies: 1, obtainedAt: "", level: 1, xp: 0, ascension: 0 };
    save.squad = padSquad(["orion", "lince"]);
    const battle = startProva(save, 0, NOW);
    const orion = battle.units.find((u) => u.kind === "orion")!;
    const lince = battle.units.find((u) => u.kind === "lince")!;
    expect(orion.atk).toBe(heroStats("orion", 0, 1, 0).atk + BLESSING.atk);
    expect(orion.shield).toBeGreaterThanOrEqual(BLESSING.shield);
    expect(lince.atk).toBe(heroStats("lince", 0, 1, 0).atk);
    expect(save.challenge).toMatchObject({ kind: "event", prova: 0, magnitude: squadMagnitude(save) });
  });

  it("estrelas: vencer, meta de turnos e Magnitude; as Provas abrem em ordem e os marcos pagam uma vez", () => {
    const save = createDefaultSave("evento-joga");
    const event = eventAt(NOW);
    expect(provaUnlocked(eventProgress(save, event), 1)).toBe(false);
    expect(() => startProva(save, 1, NOW)).toThrow();
    const sparkBefore = save.gacha.spark[event.banner.id] ?? 0;
    // Três iniciais = Magnitude 3: a 3ª estrela vem junto.
    for (let i = 0; i < PROVA_COUNT; i++) {
      const outcome = finishProva(save, end(startProva(save, i, NOW), { won: true, turn: 1 }));
      expect(outcome).toMatchObject({ won: true, stars: 3, firstClear: true, magnitudeMet: true });
      expect(outcome.astrolabes).toBeGreaterThanOrEqual(event.provas[i]!.astrolabes + 2 * PROVA_STAR_ASTROLABES);
    }
    const progress = eventProgress(save, event);
    expect(eventStars(progress)).toBe(15);
    expect(progress.claimed).toEqual(EVENT_MILESTONES.map((_, i) => i));
    expect(save.gacha.spark[event.banner.id]).toBe(sparkBefore + 15);
    // Repetir rende só Elixires e não paga marco de novo.
    const elixirs = save.elixirs;
    const again = finishProva(save, end(startProva(save, 0, NOW), { won: true, turn: 1 }));
    expect(again).toMatchObject({ firstClear: false, fragments: 0, astrolabes: 0, milestones: [] });
    expect(save.elixirs).toBe(elixirs + event.provas[0]!.replayElixirs);
  });

  it("esquadrão pesado perde a 3ª estrela", () => {
    const save = createDefaultSave("evento-pesado");
    const heavy: HeroId[] = ["orion", "escorpiao", "leao"];
    for (const id of heavy) save.roster[id] = { awakening: 0, copies: 1, obtainedAt: "", level: 1, xp: 0, ascension: 0 };
    save.squad = padSquad(heavy);
    const outcome = finishProva(save, end(startProva(save, 0, NOW), { won: true, turn: 1 }));
    expect(outcome).toMatchObject({ stars: 2, magnitudeMet: false });
  });

  it("o progresso de outro destaque não vale no Evento de agora", () => {
    const save = createDefaultSave("evento-troca");
    finishProva(save, end(startProva(save, 0, NOW), { won: true }));
    const later = new Date(featuredAt(NOW).end.getTime() + 3600_000);
    const progress = eventProgress(save, eventAt(later));
    expect(progress.stars).toEqual([]);
    expect(provaUnlocked(progress, 1)).toBe(false);
  });

  it("Prova que começou antes da troca vale para o Evento em que começou", () => {
    const save = createDefaultSave("evento-vira");
    const event = eventAt(NOW);
    const battle = startProva(save, 0, NOW);
    const outcome = finishProva(save, end(battle, { won: true }));
    expect(outcome.event.key).toBe(event.key);
    expect(save.event.key).toBe(event.key);
  });
});

describe("uma luta por vez, entre todos os modos", () => {
  it("Elite, Prova, estágio e Nebulosa não se misturam", () => {
    const save = createDefaultSave("uma-luta");
    save.campaign.cleared = 10;
    startElite(save, 0);
    expect(() => startStage(save, 0)).toThrow();
    expect(() => startNebula(save, "lagoa")).toThrow();
    expect(() => startProva(save, 0, NOW)).toThrow();
    // Saiu sem jogar: a luta some e o contador volta.
    expect(dropUnplayedBattle(save)).toBe(true);
    expect(save.challenge).toBeNull();
    expect(save.challengeCount).toBe(0);
    startProva(save, 0, NOW);
    expect(() => startElite(save, 0)).toThrow();
  });
});

describe("Loja de Astrolábios", () => {
  const rich = (): SaveData => {
    const save = createDefaultSave("loja");
    save.astrolabes = 5000;
    return save;
  };

  it("o estoque traz um ★4 e um ★5 da semana, que trocam na semana seguinte", () => {
    const stock = shopStock(NOW);
    const four = stock.find((i) => i.id === "estrela4")!.reward.heroId!;
    const five = stock.find((i) => i.id === "estrela5")!.reward.heroId!;
    expect(HEROES[four].rarity).toBe(4);
    expect(HEROES[five].rarity).toBe(5);
    const next = shopStock(new Date(NOW.getTime() + WEEK_MS));
    expect(next.find((i) => i.id === "estrela4")!.reward.heroId).not.toBe(four);
  });

  it("comprar cobra, entrega e conta no limite da semana", () => {
    const save = rich();
    const elixirs = save.elixirs;
    buyItem(save, "elixir", NOW);
    expect(save.elixirs).toBe(elixirs + 10);
    expect(save.astrolabes).toBe(5000 - 25);
    expect(shopBought(save, NOW)).toEqual({ elixir: 1 });
    const item = shopStock(NOW).find((i) => i.id === "elixir")!;
    for (let i = 1; i < item.limit; i++) buyItem(save, "elixir", NOW);
    expect(shopLeft(save, item, NOW)).toBe(0);
    expect(() => buyItem(save, "elixir", NOW)).toThrow();
    // Na semana seguinte o limite volta.
    const later = new Date(NOW.getTime() + WEEK_MS);
    expect(shopLeft(save, item, later)).toBe(item.limit);
    buyItem(save, "elixir", later);
    expect(save.shop.week).toBe(shopWeek(later));
  });

  it("o herói da semana chega como numa puxada; a Faísca vai para o destaque", () => {
    const save = rich();
    const five = shopStock(NOW).find((i) => i.id === "estrela5")!.reward.heroId!;
    const { grant } = buyItem(save, "estrela5", NOW);
    expect(grant?.kind).toBe("new");
    expect(save.roster[five]).toBeDefined();
    buyItem(save, "faisca", NOW);
    expect(save.gacha.spark[featuredAt(NOW).banner.id]).toBe(10);
  });

  it("sem Astrolábios não compra", () => {
    const save = createDefaultSave("pobre");
    expect(() => buyItem(save, "elixir", NOW)).toThrow();
    expect(save.shop.bought).toEqual({});
  });
});

describe("save v3 → v4", () => {
  it("contas antigas ganham Elite, Evento e Loja vazios", () => {
    const store: Record<string, string> = {
      [SAVE_KEY]: JSON.stringify({ saveVersion: 3, seed: "v3", roster: { lince: {} }, campaign: { cleared: 12, stars: [] } }),
    };
    const storage: SaveStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => void (store[k] = v), removeItem: (k) => void delete store[k] };
    const { save } = loadSave(storage);
    expect(save.saveVersion).toBe(SAVE_VERSION);
    expect(save.astrolabes).toBe(0);
    expect(save.elite).toEqual({ cleared: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], stars: [] });
    expect(save.event).toEqual({ key: "", stars: [], claimed: [] });
    expect(save.challenge).toBeNull();
    expect(save.campaign.cleared).toBe(12);
  });

  it("saneia progresso fora do lugar e luta inválida", () => {
    const save = sanitizeSave({
      seed: "s",
      roster: { lince: {} },
      astrolabes: -5,
      elite: { cleared: [9, -1, "x"], stars: [7, 2] },
      event: { key: "orion@2026-12-07", stars: [5, 1], claimed: [0, 0, 9] },
      shop: { week: 3, bought: { elixir: 2, poeira: -1 } },
      challenge: { kind: "elite", index: 99, battle: { units: [] }, played: true },
    });
    expect(save.astrolabes).toBe(0);
    expect(save.elite.cleared).toEqual([5, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(save.elite.stars).toEqual([3, 2]);
    expect(save.event).toEqual({ key: "orion@2026-12-07", stars: [3, 1], claimed: [0] });
    expect(save.shop).toEqual({ week: 3, bought: { elixir: 2, poeira: 0 } });
    expect(save.challenge).toBeNull();
  });
});
