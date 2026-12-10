import { describe, expect, it } from "vitest";
import { applyCommand, skillTargets } from "./battle";
import { byId } from "./grid";
import { at, board, foe, hero, hp, skill } from "./testkit";

/** ★3: cada habilidade resolve como o ELENCO descreve. */
describe("★3 Estrela Anã", () => {
  it("Escudo — Muralha: ganha 3 de escudo", () => {
    const s = applyCommand(board([hero("escudo", 2, 4), foe("fragmento", 0, 0)]), skill("h:escudo", { x: 2, y: 4 })).state;
    expect(byId(s, "h:escudo")!.shield).toBe(3);
  });

  it("Lebre — Pulo: golpeia o colado e recua 1 casa", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("lebre", 2, 4), f]), skill("h:lebre", { x: 2, y: 3 })).state;
    expect(hp(s, f.id)).toBe(5 - 3);
    expect(at(s, "h:lebre")).toEqual({ x: 2, y: 5 });
  });

  it("Lebre — Pulo: sem casa livre atrás, fica", () => {
    const f = foe("fragmento", 2, 4);
    const s = applyCommand(board([hero("lebre", 2, 5), f]), skill("h:lebre", { x: 2, y: 4 })).state;
    expect(at(s, "h:lebre")).toEqual({ x: 2, y: 5 });
  });

  it("Mosca — Zumbido: golpe que marca", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("mosca", 2, 4), f]), skill("h:mosca", { x: 2, y: 3 })).state;
    expect(hp(s, f.id)).toBe(2);
    expect(byId(s, f.id)!.marked).toBe(2);
  });

  it("Pomba — Ramo: cura 3 um aliado a até 2 casas (não a si mesma)", () => {
    const s0 = board([hero("pomba", 2, 4), hero("corvo", 2, 2, { hp: 3 }), foe("fragmento", 0, 0)]);
    expect(skillTargets(s0, "h:pomba", "skill")).toEqual([{ x: 2, y: 2 }]);
    const s = applyCommand(s0, skill("h:pomba", { x: 2, y: 2 })).state;
    expect(hp(s, "h:corvo")).toBe(6);
  });

  it("Raposa — Astúcia: troca de lugar com uma unidade colada", () => {
    const f = foe("fragmento", 3, 4);
    const s = applyCommand(board([hero("raposa", 2, 4), f]), skill("h:raposa", { x: 3, y: 4 })).state;
    expect(at(s, "h:raposa")).toEqual({ x: 3, y: 4 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
  });

  it("Raposa — Astúcia: não troca com quem está preso", () => {
    const s = board([hero("raposa", 2, 4), foe("fragmento", 3, 4, { rooted: 2 })]);
    expect(skillTargets(s, "h:raposa", "skill")).toEqual([]);
  });

  it("Taça — Gole: cura 2 um aliado colado e 2 nela mesma", () => {
    const s = applyCommand(
      board([hero("taca", 2, 4, { hp: 3 }), hero("corvo", 2, 3, { hp: 3 }), foe("fragmento", 0, 0)]),
      skill("h:taca", { x: 2, y: 3 }),
    ).state;
    expect(hp(s, "h:corvo")).toBe(5);
    expect(hp(s, "h:taca")).toBe(5);
  });

  it("Triângulo — Ângulo: tiro até 3 casas que empurra 1", () => {
    const f = foe("fragmento", 2, 1);
    const s0 = board([hero("triangulo", 2, 4), f, foe("fragmento", 0, 0)]);
    expect(skillTargets(s0, "h:triangulo", "skill")).toContainEqual({ x: 2, y: 1 });
    const s = applyCommand(s0, skill("h:triangulo", { x: 2, y: 1 })).state;
    expect(hp(s, f.id)).toBe(2);
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    // A 4 casas já não alcança.
    expect(skillTargets(board([hero("triangulo", 2, 5), foe("fragmento", 2, 1)]), "h:triangulo", "skill")).toEqual([]);
  });
});
