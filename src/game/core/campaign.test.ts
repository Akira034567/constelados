import { describe, expect, it } from "vitest";
import { CHAPTERS, replayReward, starBonus, STAGES, STAGES_PER_CHAPTER } from "../data/campaign";
import { ENCOUNTERS } from "../data/encounters";
import { ENEMIES, enemyStats, type EnemyKind } from "../data/enemies";
import { battleXp } from "../data/progression";
import { deployCells, GRID_H, GRID_W, type BattleState } from "./battle";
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
  it("dez capítulos de dez estágios, o décimo de cada um é o Eclipse", () => {
    expect(CHAPTERS).toHaveLength(10);
    expect(STAGES).toHaveLength(10 * STAGES_PER_CHAPTER);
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
    expect(avgEnemies(8)).toBeGreaterThan(avgEnemies(5));
    expect(avgEnemies(9)).toBeGreaterThan(avgEnemies(8));
    expect(avgEnemies(10)).toBeGreaterThan(avgEnemies(9));
  });

  it("o IX e o X são campos de 10×10 com um exército em cada luta", () => {
    for (const stage of STAGES.filter((s) => s.chapter >= 9)) {
      const encounter = ENCOUNTERS[stage.encounterId]!;
      expect(encounter.size, stage.code).toEqual({ w: 10, h: 10 });
      expect(encounter.enemies.length, stage.code).toBeGreaterThanOrEqual(9);
      expect(stage.turnGoal, stage.code).toBeGreaterThanOrEqual(11);
    }
    // O chefe do X traz três Eclipses.
    const last = STAGES.at(-1)!;
    expect(ENCOUNTERS[last.encounterId]!.enemies.filter((e) => e.kind === "eclipse")).toHaveLength(3);
  });

  it("do capítulo VI em diante o tabuleiro cresce, tem destroços e os inimigos entram com escudo", () => {
    const area = (s: (typeof STAGES)[number]) => {
      const size = ENCOUNTERS[s.encounterId]!.size;
      return (size?.w ?? GRID_W) * (size?.h ?? GRID_H);
    };
    for (const stage of STAGES) {
      const encounter = ENCOUNTERS[stage.encounterId]!;
      if (stage.chapter <= 5) {
        expect(encounter.size).toBeUndefined();
        expect(encounter.walls ?? []).toHaveLength(0);
        continue;
      }
      expect(area(stage)).toBeGreaterThan(GRID_W * GRID_H);
      expect(encounter.walls?.length ?? 0).toBeGreaterThan(0);
      expect(stage.boost.shield ?? 0).toBeGreaterThan(0);
    }
    // Cada capítulo novo tem tabuleiro maior (ou igual) que o anterior.
    for (const c of [6, 7, 8, 9, 10]) {
      const sizes = (n: number) => STAGES.filter((s) => s.chapter === n).map(area);
      expect(Math.min(...sizes(c))).toBeGreaterThanOrEqual(Math.max(...sizes(c - 1)));
    }
  });

  it("os encontros cabem no tabuleiro, na metade de cima, sem peças sobrepostas nem em destroços", () => {
    for (const encounter of Object.values(ENCOUNTERS)) {
      const w = encounter.size?.w ?? GRID_W;
      const h = encounter.size?.h ?? GRID_H;
      const walls = new Set((encounter.walls ?? []).map((p) => `${p.x},${p.y}`));
      for (const p of encounter.walls ?? []) expect(p.x >= 0 && p.x < w && p.y >= 0 && p.y < h, `${encounter.id}: destroço fora`).toBe(true);
      const taken = new Set<string>();
      for (const e of encounter.enemies) {
        const size = ENEMIES[e.kind].size;
        for (let dy = 0; dy < size; dy++)
          for (let dx = 0; dx < size; dx++) {
            const x = e.at.x + dx;
            const y = e.at.y + dy;
            expect(x >= 0 && x < w && y >= 0 && y < h / 2, `${encounter.id}: ${e.kind} em ${x},${y}`).toBe(true);
            expect(taken.has(`${x},${y}`) || walls.has(`${x},${y}`), `${encounter.id}: casa ${x},${y} repetida`).toBe(false);
            taken.add(`${x},${y}`);
          }
      }
      // As vagas do esquadrão ficam livres.
      for (const p of deployCells(w, h)) {
        expect(walls.has(`${p.x},${p.y}`) || taken.has(`${p.x},${p.y}`), `${encounter.id}: vaga ${p.x},${p.y} tomada`).toBe(false);
      }
      // Os destroços não fecham nenhum pedaço do tabuleiro: dá para andar de qualquer casa a qualquer casa.
      const open: string[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!walls.has(`${x},${y}`)) open.push(`${x},${y}`);
      const seen = new Set([open[0]!]);
      const queue = [open[0]!];
      while (queue.length) {
        const [x, y] = queue.shift()!.split(",").map(Number) as [number, number];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const k = `${nx},${ny}`;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || walls.has(k) || seen.has(k)) continue;
          seen.add(k);
          queue.push(k);
        }
      }
      expect(seen.size, `${encounter.id}: destroços isolam casas`).toBe(open.length);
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
