import { describe, expect, it } from "vitest";
import { DOWN } from "../types";
import { applyCommand } from "./battle";
import { byId } from "./grid";
import { board, enemyPhase, foe, hero, hp, skill } from "./testkit";

describe("registro da luta (resumo do fim)", () => {
  it("o golpe do herói conta como dano causado por ele e levado pelo inimigo", () => {
    const f = foe("fragmento", 2, 3);
    const s0 = board([hero("lince", 2, 4), f]);
    const before = hp(s0, f.id);
    const s1 = applyCommand(s0, skill("h:lince", { x: 2, y: 3 })).state;
    const dealt = before - (byId(s1, f.id)?.hp ?? 0);
    expect(dealt).toBeGreaterThan(0);
    expect(s1.tally?.units["h:lince"]?.dealt).toBe(dealt);
    expect(s1.tally?.units[f.id]?.taken).toBe(dealt);
  });

  it("o ataque do inimigo conta para ele, e o primeiro herói a cair fica anotado com o turno e o algoz", () => {
    const f = foe("fragmento", 2, 3, { atk: 99 });
    const s0 = board([hero("lince", 2, 4), hero("flecha", 0, 5), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    const s1 = enemyPhase(s0);
    expect(s1.tally?.units[f.id]?.dealt).toBeGreaterThan(0);
    expect(s1.tally?.units[f.id]?.kills).toBe(1);
    expect(s1.tally?.firstFall).toEqual({ id: "h:lince", kind: "lince", turn: 1, by: "fragmento" });
  });

  it("vai junto com o estado da luta (sobrevive a salvar e carregar)", () => {
    const f = foe("fragmento", 2, 3);
    const s1 = applyCommand(board([hero("lince", 2, 4), f]), skill("h:lince", { x: 2, y: 3 })).state;
    const again = JSON.parse(JSON.stringify(s1));
    expect(again.tally).toEqual(s1.tally);
  });
});
