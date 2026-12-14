import { describe, expect, it } from "vitest";
import { DOWN, UP } from "../types";
import { applyCommand, canUse, skillTargets } from "./battle";
import { HEROES } from "../../data/heroes";
import { AMPARO_CAP, damage, push, type Ctx } from "./effects";
import { byId } from "./grid";
import { at, board, foe, hero, hp, ult } from "./testkit";
import type { BattleState, Unit } from "./types";

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const runUlt = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, ult(`h:${id}`, ...picks)).state;
const tank = (x: number, y: number, extra: Partial<Unit> = {}) => foe("fragmento", x, y, { hp: 20, maxHp: 20, ...extra });
const CORVO = HEROES.corvo.stats.hp;

/** O rework das ults: o dano escala com o ataque, a colisão das ults pesa só no inimigo, curas crescem com o nível. */
describe("ults", () => {
  it("o impacto da ult dói o valor dado no inimigo; o aliado que entra na colisão não sente", () => {
    const f = tank(2, 2);
    const s = board([hero("boieiro", 0, 5), hero("corvo", 2, 1), f]);
    push(ctxOf(s), byId(s, f.id)!, UP, { impact: 7, source: byId(s, "h:boieiro")! });
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
    expect(hp(s, f.id)).toBe(13);
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });

  it("sem impacto, a colisão continua 1 no inimigo", () => {
    const f = tank(2, 2);
    const s = board([hero("boieiro", 0, 5), hero("corvo", 2, 1), f]);
    push(ctxOf(s), byId(s, f.id)!, UP, { source: byId(s, "h:boieiro")! });
    expect([hp(s, f.id), hp(s, "h:corvo")]).toEqual([19, CORVO]);
  });

  it("Pastoreio: quem bate leva o ataque do Boieiro", () => {
    const a = tank(2, 1);
    const b = tank(2, 0);
    const s = runUlt(board([hero("boieiro", 0, 5, { ult: 4 }), a, b]), "boieiro", { x: 0, y: 4 });
    // O de cima bate na borda (2); o de baixo bate nele, e os dois levam o ataque do Boieiro (2).
    expect(at(s, a.id)).toEqual({ x: 2, y: 1 });
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([18, 16]);
  });

  it("ação de dois passos só acende se der para completar: a Maré Viva precisa de dois aliados", () => {
    const one = board([hero("peixes", 2, 5, { ult: 4 }), hero("corvo", 2, 3), foe("fragmento", 0, 0)]);
    expect(skillTargets(one, "h:peixes", "ult")).toEqual([]);
    expect(canUse(one, "h:peixes", "ult")).toBe(false);
    // O Cordão também: com um aliado só por perto, não há o que ligar.
    expect(canUse(one, "h:peixes", "skill")).toBe(false);
    const two = board([hero("peixes", 2, 5, { ult: 4 }), hero("corvo", 2, 3), hero("lince", 1, 4), foe("fragmento", 0, 0)]);
    expect(canUse(two, "h:peixes", "ult")).toBe(true);
    expect(canUse(two, "h:peixes", "skill")).toBe(true);
  });

  it("os Gêmeos contam como um aliado para o Cordão", () => {
    const s = board([
      hero("peixes", 2, 5),
      hero("gemeos", 1, 4, { twin: "h:gemeos:polux" }),
      hero("gemeos", 3, 4, { id: "h:gemeos:polux", twin: "h:gemeos" }),
      foe("fragmento", 0, 0),
    ]);
    expect(canUse(s, "h:peixes", "skill")).toBe(false);
  });

  it("Maré Viva cura 4 +1 a cada 10 níveis", () => {
    const s0 = board([hero("peixes", 2, 5, { ult: 4, level: 40 }), hero("corvo", 2, 3, { hp: 1 }), hero("lince", 1, 4, { hp: 1 }), foe("fragmento", 0, 0)]);
    const s = runUlt(s0, "peixes", { x: 2, y: 3 }, { x: 1, y: 4 });
    expect([hp(s, "h:corvo"), hp(s, "h:lince")]).toEqual([9, 9]);
  });

  it("Tarf: os puxados pela Maré Alta ficam presos", () => {
    const far = tank(2, 0);
    const s = runUlt(board([hero("cancer", 2, 5, { ult: 3, awakening: 5 }), far]), "cancer", { x: 2, y: 4 });
    expect(at(s, far.id)).toEqual({ x: 2, y: 4 });
    expect(hp(s, far.id)).toBe(17);
    expect(byId(s, far.id)!.rooted).toBe(2);
  });

  it("o Trono fere com o ataque da Cassiopeia quem ele tira do lugar (além do Espelho)", () => {
    const f = tank(2, 1);
    const s0 = board([hero("cassiopeia", 2, 4, { ult: 4 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    const s = runUlt(s0, "cassiopeia", { x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 3, y: 2 });
    // 2 de ataque + 1 do Espelho.
    expect(hp(s, f.id)).toBe(17);
  });

  it("o Bote Final fere o dobro do ataque", () => {
    const f = tank(4, 0, { poison: 1 });
    const s = runUlt(board([hero("escorpiao", 0, 5, { ult: 4 }), f]), "escorpiao", { x: 4, y: 0 });
    expect(hp(s, f.id)).toBe(14);
  });
});

/** Sem fogo amigo: ninguém fere o próprio time. O herói ★6 que acertaria um aliado lhe dá escudo. */
describe("sem fogo amigo", () => {
  it("herói empurrado contra herói: ninguém se fere; vindo de um ★6, os dois ganham 1 de escudo", () => {
    const s = board([hero("aquario", 0, 5), hero("corvo", 2, 1), hero("lince", 2, 0), foe("fragmento", 4, 4)]);
    const ctx = ctxOf(s);
    push(ctx, byId(s, "h:corvo")!, UP, { source: byId(s, "h:aquario")! });
    expect([hp(s, "h:corvo"), hp(s, "h:lince")]).toEqual([CORVO, HEROES.lince.stats.hp]);
    expect([byId(s, "h:corvo")!.shield, byId(s, "h:lince")!.shield]).toEqual([1, 1]);
  });

  it("o Amparo não passa de 2 de escudo, e só vale para quem é ★6", () => {
    const s = board([hero("aquario", 0, 5), hero("boieiro", 4, 5), hero("corvo", 2, 1, { shield: AMPARO_CAP }), hero("lince", 2, 0), foe("fragmento", 4, 4)]);
    push(ctxOf(s), byId(s, "h:corvo")!, UP, { source: byId(s, "h:aquario")! });
    expect(byId(s, "h:corvo")!.shield).toBe(AMPARO_CAP);
    const t = board([hero("boieiro", 0, 5), hero("corvo", 2, 1), hero("lince", 2, 0), foe("fragmento", 4, 4)]);
    push(ctxOf(t), byId(t, "h:corvo")!, UP, { source: byId(t, "h:boieiro")! });
    expect([byId(t, "h:corvo")!.shield, hp(t, "h:corvo")]).toEqual([0, CORVO]);
  });

  it("Eclipsado empurrado contra Eclipsado por outro Eclipsado: ninguém se fere", () => {
    const a = tank(2, 1);
    const b = tank(2, 0);
    const pusher = foe("magnetar", 2, 3);
    const s = board([hero("corvo", 0, 5), a, b, pusher]);
    push(ctxOf(s), byId(s, a.id)!, UP, { source: byId(s, pusher.id)! });
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([20, 20]);
  });

  it("ferir a si mesmo continua (Oferenda), e no duelo vale o time de cada um", () => {
    const s = board([hero("altar", 2, 4), hero("corvo", 2, 2), foe("fragmento", 0, 0)]);
    const altar = byId(s, "h:altar")!;
    damage(ctxOf(s), altar, 2, { source: altar, via: "pure" });
    expect(hp(s, "h:altar")).toBe(HEROES.altar.stats.hp - 2);
    // Duelo: os dois lados são heróis, e o time decide quem é aliado.
    const duel = board([hero("lince", 2, 4, { team: 0 }), hero("corvo", 2, 2, { team: 1 }), hero("flecha", 3, 2, { team: 1 })]);
    damage(ctxOf(duel), byId(duel, "h:corvo")!, 3, { source: byId(duel, "h:lince")!, via: "pure" });
    damage(ctxOf(duel), byId(duel, "h:flecha")!, 3, { source: byId(duel, "h:corvo")!, via: "pure" });
    expect(hp(duel, "h:corvo")).toBe(CORVO - 3);
    expect(hp(duel, "h:flecha")).toBe(HEROES.flecha.stats.hp);
  });
});
