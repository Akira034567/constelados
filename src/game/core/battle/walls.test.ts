import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { heroStats, type HeroId } from "../../data/heroes";
import { DOWN } from "../types";
import { createBattle, deployCells, DEPLOY, moveOptions } from "./battle";
import { freeSpawnCells } from "./effects";
import { intentCells } from "./enemyAi";
import { byId, heroes, inBounds, isWall, key } from "./grid";
import { board, enemyPhase, foe, hero, hp } from "./testkit";
import type { BattleState } from "./types";

const walled = (s: BattleState, ...walls: { x: number; y: number }[]): BattleState => ({ ...s, walls });

describe("destroços", () => {
  it("são borda para as regras: ninguém entra e o caminho dá a volta", () => {
    const s = walled(board([hero("flecha", 2, 5)]), { x: 2, y: 4 });
    expect(isWall(s, { x: 2, y: 4 })).toBe(true);
    expect(inBounds(s, { x: 2, y: 4 })).toBe(false);
    const options = moveOptions(s, "h:flecha");
    expect(options.has(key({ x: 2, y: 4 }))).toBe(false);
    // Em linha reta seriam 2 passos; contornando a pedra, 4 (a Flecha anda 3).
    expect(options.has(key({ x: 2, y: 3 }))).toBe(false);
    expect(options.has(key({ x: 1, y: 3 }))).toBe(true);
  });

  it("param o raio da Lente: quem está atrás da pedra fica a salvo", () => {
    const lente = foe("lente", 2, 0);
    const s = walled(board([lente, hero("flecha", 2, 4)], [{ unitId: lente.id, kind: "beam", dir: DOWN }]), { x: 2, y: 2 });
    expect(intentCells(s, s.intents[0]!)).toEqual([{ x: 2, y: 1 }]);
    const after = enemyPhase(s);
    expect(hp(after, "h:flecha")).toBe(byId(s, "h:flecha")!.hp);
  });

  it("empurrar contra um destroço bate como na borda: 1 de dano e não sai do lugar", () => {
    const run = (withWall: boolean) => {
      const rock = foe("asteroide", 2, 2);
      const base = board([rock, hero("flecha", 2, 3)], [{ unitId: rock.id, kind: "bash", dir: DOWN }]);
      return enemyPhase(withWall ? walled(base, { x: 2, y: 4 }) : base);
    };
    const open = run(false);
    const blocked = run(true);
    expect(byId(open, "h:flecha")).toMatchObject({ x: 2, y: 4 });
    expect(byId(blocked, "h:flecha")).toMatchObject({ x: 2, y: 3 });
    expect(hp(blocked, "h:flecha")).toBe(hp(open, "h:flecha") - 1);
  });

  it("reforço do Eclipse não nasce em cima de pedra", () => {
    const s = walled(board([]), { x: 2, y: 0 }, { x: 1, y: 1 });
    const spots = freeSpawnCells(s);
    expect(spots.some((p) => isWall(s, p))).toBe(false);
    expect(spots).toHaveLength(5 * 3 - 2);
  });
});

describe("tabuleiros maiores", () => {
  const squad: HeroId[] = ["lince", "flecha", "corvo", "orion"];
  const start = (encounterId: string) =>
    createBattle({
      heroes: squad.map((heroId) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp })),
      encounter: ENCOUNTERS[encounterId]!,
      seed: encounterId,
    }).state;

  it("a luta herda o tamanho e os destroços do encontro; o padrão segue 5×6 sem pedra", () => {
    const small = start("vanguarda");
    expect([small.w, small.h]).toEqual([5, 6]);
    expect(small.walls).toBeUndefined();
    const big = start("eclipse-duplo");
    expect([big.w, big.h]).toEqual([7, 8]);
    expect(big.walls).toEqual(ENCOUNTERS["eclipse-duplo"]!.walls);
    expect(big.units.filter((u) => u.kind === "eclipse")).toHaveLength(2);
  });

  it("o esquadrão entra nas vagas do tabuleiro, na mesma ordem da formação", () => {
    expect(deployCells(5, 6)).toEqual(DEPLOY);
    for (const [encounterId, w, h] of [
      ["destrocos", 6, 7],
      ["arquipelago", 6, 8],
      ["labirinto", 7, 8],
      ["braco-espiral", 10, 10],
      ["eclipse-atrator", 10, 10],
    ] as const) {
      const s = start(encounterId);
      expect(heroes(s).map((u) => ({ x: u.x, y: u.y }))).toEqual(deployCells(w, h));
    }
  });

  it("as vagas ficam nas duas fileiras de baixo e o desenho é simétrico", () => {
    for (const [w, h] of [
      [5, 6],
      [6, 7],
      [6, 8],
      [7, 8],
      [10, 10],
    ] as const) {
      const cells = deployCells(w, h);
      expect(cells.map((p) => p.y)).toEqual([h - 1, h - 1, h - 2, h - 2]);
      expect(cells[0]!.x + cells[1]!.x).toBe(w - 1);
      expect(cells[2]!.x + cells[3]!.x).toBe(w - 1);
    }
    // O 6 de largura continua com as vagas de antes.
    expect(deployCells(6, 7)).toEqual([
      { x: 1, y: 6 },
      { x: 4, y: 6 },
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    expect(deployCells(10, 10)).toEqual([
      { x: 3, y: 9 },
      { x: 6, y: 9 },
      { x: 2, y: 8 },
      { x: 7, y: 8 },
    ]);
  });
});
