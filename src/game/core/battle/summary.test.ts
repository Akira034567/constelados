import { describe, expect, it } from "vitest";
import { DOWN } from "../types";
import { applyCommand } from "./battle";
import { battleSummary } from "./summary";
import { board, enemyPhase, foe, hero, skill } from "./testkit";

describe("resumo do fim da luta", () => {
  it("sem placar (luta salva antes dele) não há resumo", () => {
    expect(battleSummary(board([hero("lince", 2, 4), foe("fragmento", 2, 3)]))).toBeNull();
  });

  it("dá a linha de cada herói e a coroa a quem mais pesou", () => {
    const f = foe("fragmento", 2, 3);
    const s0 = board([hero("lince", 2, 4), hero("flecha", 0, 5), f]);
    const s1 = applyCommand(s0, skill("h:lince", { x: 2, y: 3 })).state;
    const sum = battleSummary(s1)!;
    expect(sum.heroes.map((h) => h.kind)).toEqual(["lince", "flecha"]);
    expect(sum.heroes[0]!.dealt).toBeGreaterThan(0);
    expect(sum.heroes[1]!.dealt).toBe(0);
    expect(sum.mvp).toBe("h:lince");
  });

  it("anota quem caiu primeiro, em que turno e por quem", () => {
    const f = foe("fragmento", 2, 3, { atk: 99 });
    const s0 = board([hero("lince", 2, 4), hero("flecha", 0, 5), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    const sum = battleSummary(enemyPhase(s0))!;
    expect(sum.fall).toEqual({ kind: "lince", turn: 1, by: "fragmento" });
    expect(sum.heroes.find((h) => h.kind === "lince")?.fell).toBe(true);
  });

  it("o Pólux soma na linha do Castor", () => {
    const castor = { ...hero("gemeos", 1, 4), twin: "h:gemeos:polux" };
    const polux = { ...hero("gemeos", 2, 4), id: "h:gemeos:polux", twin: "h:gemeos" };
    const s = board([castor, polux, foe("fragmento", 2, 1)]);
    s.tally = {
      units: {
        "h:gemeos": { dealt: 5, taken: 2, healed: 0, kills: 0 },
        "h:gemeos:polux": { dealt: 7, taken: 1, healed: 0, kills: 1 },
      },
    };
    const sum = battleSummary(s)!;
    expect(sum.heroes).toHaveLength(1);
    expect(sum.heroes[0]).toMatchObject({ id: "h:gemeos", dealt: 12, taken: 3, kills: 1 });
  });

  it("mede a distância de nível entre inimigos e time", () => {
    const s = board([{ ...hero("lince", 2, 4), level: 10 }, { ...foe("fragmento", 2, 1), level: 16 }]);
    s.tally = { units: {} };
    expect(battleSummary(s)!.levelGap).toBe(6);
  });
});
