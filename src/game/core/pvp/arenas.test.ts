import { describe, expect, it } from "vitest";
import { ARENA_H, ARENA_IDS, ARENA_W, ARENAS, DEFAULT_ARENA } from "../../data/arenas";
import type { Pos } from "../types";
import { deployCells } from "../battle/battle";
import { flipPos } from "../battle/frame";
import { inBounds, key } from "../battle/grid";
import type { BattleState } from "../battle/types";

const boardOf = (id: string) => {
  const a = ARENAS[id]!;
  return { w: a.w, h: a.h, walls: a.walls } as BattleState;
};

describe("arenas do duelo", () => {
  it("de 2 a 4 arenas 6×8, com e sem destroços, e a padrão existe", () => {
    expect(ARENA_IDS.length).toBeGreaterThanOrEqual(2);
    expect(ARENA_IDS.length).toBeLessThanOrEqual(4);
    expect(ARENAS[DEFAULT_ARENA]).toBeDefined();
    for (const id of ARENA_IDS) expect(ARENAS[id]).toMatchObject({ id, w: ARENA_W, h: ARENA_H });
    expect(ARENA_IDS.some((id) => ARENAS[id]!.walls.length === 0)).toBe(true);
    expect(ARENA_IDS.some((id) => ARENAS[id]!.walls.length > 0)).toBe(true);
  });

  it.each(ARENA_IDS)("%s: simétrica pelo giro de 180°, vagas livres e tabuleiro conexo", (id) => {
    const s = boardOf(id);
    const walls = new Set(s.walls!.map(key));
    // Simetria: o giro leva os destroços neles mesmos.
    expect(new Set(s.walls!.map((p) => key(flipPos(s, p))))).toEqual(walls);
    // Longe das duas fileiras de cada lado.
    for (const p of s.walls!) expect(p.y >= 2 && p.y <= s.h - 3).toBe(true);
    // As vagas dos dois times ficam livres.
    const deploy = deployCells(s.w, s.h);
    for (const p of [...deploy, ...deploy.map((c) => flipPos(s, c))]) expect(inBounds(s, p)).toBe(true);
    // Conexo: de uma casa livre se chega a todas.
    const open: Pos[] = [];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (inBounds(s, { x, y })) open.push({ x, y });
    const seen = new Set([key(open[0]!)]);
    const queue = [open[0]!];
    while (queue.length > 0) {
      const p = queue.shift()!;
      for (const d of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ]) {
        const n = { x: p.x + d.x, y: p.y + d.y };
        if (inBounds(s, n) && !seen.has(key(n))) {
          seen.add(key(n));
          queue.push(n);
        }
      }
    }
    expect(seen.size).toBe(open.length);
  });
});
