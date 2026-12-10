import { describe, expect, it } from "vitest";
import { DOWN } from "../types";
import { applyCommand, moveOptions } from "./battle";
import { damage, push, type Ctx } from "./effects";
import { intentCells, planEnemies } from "./enemyAi";
import { byId } from "./grid";
import { canDisplace, mark, root, stun } from "./status";
import { at, board, enemyPhase, foe, hero, hp } from "./testkit";

const ctxOf = (s: ReturnType<typeof board>): Ctx => ({ s, events: [] });

describe("Preso", () => {
  it("não anda e não pode ser deslocado até o fim da próxima rodada", () => {
    const f = foe("fragmento", 2, 1);
    const s = board([hero("lince", 2, 5), f]);
    const ctx = ctxOf(s);
    root(ctx, f);
    expect(canDisplace(s, f)).toBe(false);
    push(ctx, f, DOWN);
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    // Fim da rodada atual: ainda preso, não anda no replanejamento.
    const s1 = enemyPhase(s);
    expect(at(s1, f.id)).toEqual({ x: 2, y: 1 });
    expect(byId(s1, f.id)!.rooted).toBe(1);
    // Fim da próxima rodada: solto.
    const s2 = enemyPhase(s1);
    expect(byId(s2, f.id)!.rooted).toBe(0);
  });

  it("herói preso não anda", () => {
    const s = board([hero("corvo", 2, 4, { rooted: 1 }), foe("fragmento", 0, 0)]);
    expect([...moveOptions(s, "h:corvo").keys()]).toEqual(["2,4"]);
  });
});

describe("Marcado", () => {
  it("leva +1 de dano de qualquer fonte até o fim da próxima rodada", () => {
    const f = foe("fragmento", 2, 1);
    const s = board([hero("lince", 2, 5), f]);
    const ctx = ctxOf(s);
    mark(ctx, f);
    damage(ctx, f, 1);
    expect(f.hp).toBe(3);
    const s2 = enemyPhase(enemyPhase(s));
    expect(byId(s2, f.id)!.marked ?? 0).toBe(0);
  });
});

describe("Atordoado", () => {
  it("no turno do jogador, o inimigo perde a intenção telegrafada", () => {
    const f = foe("fragmento", 2, 3);
    const s = board([hero("lince", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    const ctx = ctxOf(s);
    stun(ctx, f);
    expect(s.intents).toHaveLength(0);
    expect(hp(enemyPhase(s), "h:lince")).toBe(14);
  });

  it("sem intenção pendente, perde a próxima", () => {
    const f = foe("fragmento", 2, 3);
    const s = board([hero("lince", 2, 4), f]);
    const ctx = ctxOf(s);
    stun(ctx, f);
    planEnemies(ctx);
    expect(s.intents.find((i) => i.unitId === f.id)).toBeUndefined();
    expect(f.stunned).toBe(1);
  });
});

describe("intenções com efeitos de casa", () => {
  it("o Breu para o laser da Lente", () => {
    const l = foe("lente", 2, 0);
    const s = board([hero("lince", 2, 5), l], [{ unitId: l.id, kind: "beam", dir: DOWN }]);
    s.fields = [{ kind: "breu", cells: [{ x: 2, y: 2 }], owner: "h:x", turns: 1 }];
    expect(intentCells(s, s.intents[0]!)).toEqual([
      { x: 2, y: 1 },
      { x: 2, y: 2 },
    ]);
  });

  it("um comando do jogador que não muda nada não quebra os estados", () => {
    const f = foe("fragmento", 2, 1, { marked: 2, rooted: 2 });
    const s = applyCommand(board([hero("lince", 2, 5), f]), { type: "move", unitId: "h:lince", to: { x: 2, y: 4 } }).state;
    expect(byId(s, f.id)).toMatchObject({ marked: 2, rooted: 2 });
  });
});
