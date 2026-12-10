import { describe, expect, it } from "vitest";
import { CHAPTERS, replayReward, starBonus, STAGES, STAGES_PER_CHAPTER } from "../data/campaign";
import { ENCOUNTERS } from "../data/encounters";
import { ENEMIES, enemyStats, type EnemyKind } from "../data/enemies";
import { battleXp } from "../data/progression";
import { GRID_H, GRID_W, type BattleState } from "./battle";
import { chapterStars, currentStage, finishStage, stageUnlocked, starsOf, startStage } from "./campaign";
import { createDefaultSave } from "./save";

/** Encerra a luta do jeito pedido, sem jogar. */
function end(battle: BattleState, opts: { won: boolean; turn?: number; fallen?: boolean }): BattleState {
  const b = structuredClone(battle);
  b.phase = opts.won ? "won" : "lost";
  b.turn = opts.turn ?? 1;
  if (opts.fallen) b.units.find((u) => u.side === "hero")!.hp = 0;
  return b;
}

describe("Carta Celeste: dados", () => {
  it("cinco capítulos de dez estágios, o décimo de cada um é o Eclipse", () => {
    expect(CHAPTERS).toHaveLength(5);
    expect(STAGES).toHaveLength(5 * STAGES_PER_CHAPTER);
    for (const stage of STAGES) {
      expect(stage.boss).toBe(stage.number === STAGES_PER_CHAPTER);
      expect(ENCOUNTERS[stage.encounterId]).toBeDefined();
      expect(ENCOUNTERS[stage.encounterId]!.enemies.some((e) => e.kind === "eclipse")).toBe(stage.boss);
    }
    expect(new Set(STAGES.map((s) => s.name)).size).toBe(STAGES.length);
  });

  it("a dificuldade só sobe: nível, reforço e tamanho das lutas", () => {
    for (let i = 1; i < STAGES.length; i++) {
      const [a, b] = [STAGES[i - 1]!, STAGES[i]!];
      expect(b.level).toBeGreaterThanOrEqual(a.level);
      expect(b.boost.hp).toBeGreaterThanOrEqual(a.boost.hp);
    }
    // O fim da campanha passa do nível máximo dos heróis.
    expect(STAGES.at(-1)!.level).toBeGreaterThan(40);
    const avgEnemies = (c: number) => {
      const list = STAGES.filter((s) => s.chapter === c && !s.boss);
      return list.reduce((n, s) => n + ENCOUNTERS[s.encounterId]!.enemies.length, 0) / list.length;
    };
    expect(avgEnemies(5)).toBeGreaterThan(avgEnemies(1));
  });

  it("os encontros cabem no tabuleiro, na metade de cima, sem peças sobrepostas", () => {
    for (const encounter of Object.values(ENCOUNTERS)) {
      const taken = new Set<string>();
      for (const e of encounter.enemies) {
        const size = ENEMIES[e.kind].size;
        for (let dy = 0; dy < size; dy++)
          for (let dx = 0; dx < size; dx++) {
            const x = e.at.x + dx;
            const y = e.at.y + dy;
            expect(x >= 0 && x < GRID_W && y >= 0 && y < GRID_H / 2).toBe(true);
            expect(taken.has(`${x},${y}`)).toBe(false);
            taken.add(`${x},${y}`);
          }
      }
    }
  });
});

describe("Carta Celeste: jogar", () => {
  it("só o primeiro estágio começa aberto", () => {
    const save = createDefaultSave("abre");
    expect(stageUnlocked(save, 0)).toBe(true);
    expect(stageUnlocked(save, 1)).toBe(false);
    expect(() => startStage(save, 1)).toThrow();
    expect(currentStage(save).index).toBe(0);
  });

  it("entra com HP cheio, inimigos no nível e no reforço do estágio, e uma luta por vez", () => {
    const save = createDefaultSave("entrar");
    save.campaign.cleared = 25;
    const stage = STAGES[25]!;
    const battle = startStage(save, 25);
    expect(save.stage?.stageIndex).toBe(25);
    expect(battle.turnGoal).toBe(stage.turnGoal);
    for (const h of battle.units.filter((u) => u.side === "hero")) expect(h.hp).toBe(h.maxHp);
    for (const e of battle.units.filter((u) => u.side === "enemy")) {
      expect(e.level).toBe(stage.level);
      expect(e.maxHp).toBe(enemyStats(e.kind as EnemyKind, stage.level, stage.boost).hp);
      expect(e.atk).toBe(enemyStats(e.kind as EnemyKind, stage.level, stage.boost).atk);
    }
    expect(() => startStage(save, 0)).toThrow();
  });

  it("as três estrelas: vencer, ninguém cair, dentro da meta", () => {
    const save = createDefaultSave("estrelas");
    const battle = startStage(save, 0);
    expect(starsOf(end(battle, { won: false }))).toBe(0);
    expect(starsOf(end(battle, { won: true, turn: 1 }))).toBe(3);
    expect(starsOf(end(battle, { won: true, turn: 99 }))).toBe(2);
    expect(starsOf(end(battle, { won: true, turn: 99, fallen: true }))).toBe(1);
  });

  it("primeira vitória: prêmio cheio, bônus das estrelas novas, pouca experiência e o próximo aberto", () => {
    const save = createDefaultSave("vencer");
    const stage = STAGES[0]!;
    const fragments = save.fragments;
    const elixirs = save.elixirs;
    const outcome = finishStage(save, end(startStage(save, 0), { won: true, turn: 1 }));
    expect(outcome).toMatchObject({ won: true, stars: 3, newStars: [2, 3], firstClear: true });
    expect(outcome.fragments).toBe(stage.fragments + 2 * starBonus(stage));
    expect(outcome.elixirs).toBe(stage.elixirs);
    expect(save.fragments).toBe(fragments + outcome.fragments);
    expect(save.elixirs).toBe(elixirs + stage.elixirs);
    expect(outcome.xp[0]!.amount).toBe(battleXp(stage.level));
    expect(outcome.unlocked?.index).toBe(1);
    expect(save.campaign).toEqual({ cleared: 1, stars: [3] });
    expect(save.stage).toBeNull();
    expect(chapterStars(save, 1)).toBe(3);
  });

  it("repetir rende o prêmio de repetição, e cada estrela só paga uma vez", () => {
    const save = createDefaultSave("repetir");
    finishStage(save, end(startStage(save, 0), { won: true, turn: 99, fallen: true }));
    expect(save.campaign.stars[0]).toBe(1);
    const again = finishStage(save, end(startStage(save, 0), { won: true, turn: 99 }));
    expect(again).toMatchObject({ firstClear: false, newStars: [2], unlocked: null });
    expect(again.fragments).toBe(replayReward(STAGES[0]!).fragments + starBonus(STAGES[0]!));
    expect(again.elixirs).toBe(replayReward(STAGES[0]!).elixirs);
    const third = finishStage(save, end(startStage(save, 0), { won: true, turn: 99 }));
    expect(third.newStars).toEqual([]);
    expect(save.campaign.cleared).toBe(1);
  });

  it("derrota não rende nada nem fecha nada, mas libera a luta", () => {
    const save = createDefaultSave("perder");
    const outcome = finishStage(save, end(startStage(save, 0), { won: false }));
    expect(outcome).toMatchObject({ won: false, stars: 0, fragments: 0, elixirs: 0, xp: [] });
    expect(save.campaign.cleared).toBe(0);
    expect(save.stage).toBeNull();
  });

  it("vencer o Eclipse fecha o capítulo e abre o seguinte", () => {
    const save = createDefaultSave("chefe");
    save.campaign.cleared = 9;
    const outcome = finishStage(save, end(startStage(save, 9), { won: true, turn: 1 }));
    expect(outcome.chapterCleared?.n).toBe(1);
    expect(outcome.unlocked?.chapter).toBe(2);
    expect(save.stats.bossCleared).toBe(true);
  });

  it("a mesma conta monta a mesma luta", () => {
    expect(startStage(createDefaultSave("igual"), 0)).toEqual(startStage(createDefaultSave("igual"), 0));
  });
});
