import { describe, expect, it } from "vitest";
import { DOWN, LEFT, RIGHT, UP } from "../types";
import { aimTarget, nearestTarget, skillLogic } from "./battle";
import { byId, snapDir } from "./grid";
import { board, foe, hero } from "./testkit";

describe("snapDir", () => {
  const from = { x: 2, y: 3 };
  it("perto do herói não aponta nada (zona morta)", () => {
    expect(snapDir(from, { x: 2.2, y: 3.1 })).toBeNull();
  });
  it("encaixa no eixo dominante", () => {
    expect(snapDir(from, { x: 2.4, y: 1.2 })).toBe(UP);
    expect(snapDir(from, { x: 4.9, y: 3.8 })).toBe(RIGHT);
    expect(snapDir(from, { x: 1.8, y: 9 })).toBe(DOWN);
    expect(snapDir(from, { x: -3, y: 2 })).toBe(LEFT);
  });
});

describe("aimTarget", () => {
  it("Flecha: o primeiro inimigo da direção; direção sem alvo dá null", () => {
    const s = board([hero("flecha", 0, 5), foe("fragmento", 0, 1), hero("corvo", 2, 5), foe("lente", 4, 5)]);
    expect(aimTarget(s, "h:flecha", "skill", UP)).toEqual({ x: 0, y: 1 });
    // A Lente à direita está atrás do Corvo: bloqueada.
    expect(aimTarget(s, "h:flecha", "skill", RIGHT)).toBeNull();
  });

  it("Lince: aponta para onde a investida termina", () => {
    const s = board([hero("lince", 2, 4), foe("fragmento", 2, 1)]);
    expect(aimTarget(s, "h:lince", "skill", UP)).toEqual({ x: 2, y: 1 });
    expect(aimTarget(s, "h:lince", "skill", LEFT)).toEqual({ x: 0, y: 4 });
  });

  it("Órion: a Lança aponta o primeiro inimigo da linha", () => {
    const s = board([hero("orion", 2, 5), hero("lince", 2, 4), foe("fragmento", 2, 2), foe("lente", 2, 0)]);
    expect(aimTarget(s, "h:orion", "skill", UP)).toEqual({ x: 2, y: 2 });
  });

  it("as habilidades de direção são as de linha; as outras miram por casa", () => {
    const s = board([
      hero("lince", 0, 5),
      hero("flecha", 1, 5),
      hero("corvo", 2, 5),
      hero("lira", 3, 5),
      hero("escorpiao", 4, 5),
      hero("orion", 0, 4),
      hero("cassiopeia", 1, 4),
      hero("cisne", 2, 4),
    ]);
    const aim = (id: string, slot: "skill" | "ult" = "skill") => skillLogic(byId(s, id)!, slot)!.aim;
    for (const id of ["h:lince", "h:flecha", "h:corvo", "h:escorpiao", "h:orion"]) expect(aim(id)).toBe("dir");
    for (const id of ["h:lira", "h:cisne", "h:cassiopeia"]) expect(aim(id)).toBe("cell");
    for (const id of ["h:escorpiao", "h:orion", "h:cassiopeia"]) expect(aim(id, "ult")).toBe("cell");
  });
});

describe("nearestTarget", () => {
  const options = [
    { x: 1, y: 1 },
    { x: 3, y: 2 },
  ];
  it("encaixa no alvo mais perto do dedo", () => {
    expect(nearestTarget(options, { x: 2.8, y: 2.3 })).toEqual({ x: 3, y: 2 });
  });
  it("longe de todos, não encaixa", () => {
    expect(nearestTarget(options, { x: 2, y: 4 })).toBeNull();
  });
});
