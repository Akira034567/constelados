import { describe, expect, it } from "vitest";
import { createDuel } from "../pvp/duel";
import { ally, duelBoard, rival, setupOf } from "../pvp/testkit";
import { applyCommand } from "./battle";
import { alliesOf, byId, foesOf, isAlly, isFoe, teamOf } from "./grid";
import { armorOf } from "./passives";
import { foe, hero, skill, ult } from "./testkit";
import type { BattleEvent } from "./types";

/**
 * Aliança relacional: no duelo os dois lados são heróis, então "aliado" e "inimigo" são relativos a
 * quem age (`isAlly`, `isFoe`). As defesas do time 0 funcionam quando quem ataca é o time 1, e os
 * efeitos "em todos os aliados / inimigos" ficam no lado certo.
 */

const hp = (s: Parameters<typeof byId>[0], id: string) => byId(s, id)!.hp;
const immune = (events: BattleEvent[], label: string) => events.some((e) => e.t === "immune" && e.label === label);

describe("times", () => {
  it("herói é o time 0, inimigo o 1 e o bloco do Escultor não é de ninguém; no duelo vale `team`", () => {
    const h = hero("lince", 0, 0);
    const e = foe("fragmento", 1, 0);
    const block = { ...foe("fragmento", 2, 0), side: "neutral" as const, kind: "bloco" };
    const r = rival("lince", 3, 0);
    expect([teamOf(h), teamOf(e), teamOf(block), teamOf(r)]).toEqual([0, 1, -1, 1]);
    expect(isFoe(h, e) && isFoe(h, r) && isAlly(r, e)).toBe(true);
    expect(isAlly(block, block) || isFoe(block, h) || isFoe(h, block)).toBe(false);
    const s = duelBoard([h, r, block]);
    expect(alliesOf(s, h).map((u) => u.id)).toEqual(["h:lince"]);
    expect(foesOf(s, h).map((u) => u.id)).toEqual(["t1:lince"]);
  });
});

describe("defesas do time 0 contra o time 1", () => {
  it("Sete Vidas: o Gato fica com 1 de HP no golpe que o derrubaria", () => {
    const s = duelBoard([ally("gato", 2, 6, { hp: 2 }), rival("flecha", 2, 2)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 6 }));
    expect(hp(r.state, "h:gato")).toBe(1);
    expect(immune(r.events, "Sete Vidas")).toBe(true);
  });

  it("Estrela Polar: a Ursa Menor (Polaris) impede o adversário de deslocar os aliados dela, e só os dela", () => {
    const guarded = duelBoard([ally("lira", 2, 4), ally("ursa_menor", 5, 7, { awakening: 6 }), rival("cisne", 2, 3)]);
    const r = applyCommand(guarded, skill("t1:cisne", { x: 2, y: 3 }));
    expect(byId(r.state, "h:lira")).toMatchObject({ x: 2, y: 4 });
    // A Ursa Menor do outro lado não protege o time 0.
    const exposed = duelBoard([ally("lira", 2, 4), rival("ursa_menor", 5, 0, { awakening: 6 }), rival("cisne", 2, 3)]);
    const pushed = applyCommand(exposed, skill("t1:cisne", { x: 2, y: 3 }));
    expect(byId(pushed.state, "h:lira")).toMatchObject({ x: 2, y: 5 });
  });

  it("Carapaça e Casco de Espinhos: o tiro pela frente é zerado e volta para quem atirou", () => {
    const s = duelBoard([ally("cancer", 2, 6, { awakening: 6, facing: 0 }), rival("flecha", 2, 2)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 6 }));
    expect(immune(r.events, "Carapaça")).toBe(true);
    expect(hp(r.state, "h:cancer")).toBe(hp(s, "h:cancer"));
    expect(hp(r.state, "t1:flecha")).toBeLessThan(hp(s, "t1:flecha"));
  });

  it("armadura de Guardião por vizinhos: o Couro Grosso conta adversários colados; o Tripé, aliados", () => {
    const anta = (near: "ally" | "rival") => {
      const make = near === "ally" ? ally : rival;
      const s = duelBoard([ally("anta_do_norte", 2, 4), make("corvo", 1, 4), make("lebre", 3, 4)]);
      return armorOf(s, byId(s, "h:anta_do_norte")!);
    };
    expect(anta("rival")).toBe(2);
    expect(anta("ally")).toBeLessThan(2);
    const tripod = (near: "ally" | "rival") => {
      const make = near === "ally" ? ally : rival;
      const s = duelBoard([ally("triangulo_austral", 2, 4), make("corvo", 1, 4), make("lebre", 3, 4)]);
      return armorOf(s, byId(s, "h:triangulo_austral")!);
    };
    expect(tripod("ally")).toBe(2);
    expect(tripod("rival")).toBeLessThan(2);
  });

  it("Abraço da Ursa (Dubhe): o escudo da Ursa Maior protege primeiro o aliado colado, não o adversário", () => {
    const s = duelBoard([ally("lira", 2, 4), ally("ursa_maior", 2, 5, { awakening: 6, shield: 3 }), rival("flecha", 2, 1)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 4 }));
    expect(hp(r.state, "h:lira")).toBe(hp(s, "h:lira"));
    expect(byId(r.state, "h:ursa_maior")!.shield).toBeLessThan(3);
    // A Ursa Maior do time 1 colada na Lira não a protege.
    const other = duelBoard([ally("lira", 2, 4), rival("ursa_maior", 3, 4, { awakening: 6, shield: 3 }), rival("flecha", 2, 1)]);
    const hit = applyCommand(other, skill("t1:flecha", { x: 2, y: 4 }));
    expect(hp(hit.state, "h:lira")).toBeLessThan(hp(other, "h:lira"));
    expect(byId(hit.state, "t1:ursa_maior")!.shield).toBe(3);
  });
});

describe("bônus e efeitos de time", () => {
  it("bônus de família valem só para o time dono", () => {
    const d = createDuel({
      teams: [
        [setupOf("lince"), setupOf("flecha"), setupOf("corvo")],
        [setupOf("lince"), setupOf("corvo"), setupOf("escudo")],
      ],
      arena: "campo-aberto",
      seed: "familia",
      first: 0,
    }).state.battle;
    const base = (id: Parameters<typeof setupOf>[0]) => setupOf(id);
    // Aurora (2 Boreais): +2 de escudo nos Boreais do time 0; o Lince do time 1 está sozinho.
    expect(byId(d, "h:lince")!.shield).toBe(base("lince").shield! + 2);
    expect(byId(d, "t1:lince")!.shield).toBe(base("lince").shield!);
    // Cruzeiro (2 Austrais): +1 de ataque nos Austrais do time 1; o Corvo do time 0 está sozinho.
    expect(byId(d, "t1:corvo")!.atk).toBe(base("corvo").atk + 1);
    expect(byId(d, "t1:escudo")!.atk).toBe(base("escudo").atk + 1);
    expect(byId(d, "h:corvo")!.atk).toBe(base("corvo").atk);
  });

  it("cura em todos os aliados (Maré Viva) fica no próprio time", () => {
    const s = duelBoard([
      ally("peixes", 2, 6, { ult: 4 }),
      ally("lira", 1, 6, { hp: 5 }),
      ally("flecha", 3, 6, { hp: 5 }),
      rival("corvo", 2, 0, { hp: 5 }),
    ]);
    const r = applyCommand(s, ult("h:peixes", { x: 1, y: 6 }, { x: 3, y: 6 }));
    expect(hp(r.state, "h:lira")).toBeGreaterThan(5);
    expect(hp(r.state, "h:flecha")).toBeGreaterThan(5);
    expect(hp(r.state, "t1:corvo")).toBe(5);
  });

  it("escudo em todos os aliados (Acrux) fica no próprio time", () => {
    const s = duelBoard([ally("cruzeiro_do_sul", 2, 6, { ult: 5, awakening: 5 }), ally("lira", 1, 6), rival("corvo", 2, 0)]);
    const r = applyCommand(s, ult("h:cruzeiro_do_sul", { x: 2, y: 6 }));
    expect(byId(r.state, "h:lira")!.shield).toBe(2);
    expect(byId(r.state, "t1:corvo")!.shield).toBe(0);
  });

  it("dano em todos os inimigos (Centro da Galáxia) fica no outro time", () => {
    const s = duelBoard([ally("sagitario", 0, 7, { ult: 4 }), ally("lira", 1, 3), rival("corvo", 4, 3), rival("flecha", 2, 0)]);
    const r = applyCommand(s, ult("h:sagitario", { x: 2, y: 3 }));
    expect(hp(r.state, "t1:corvo")).toBeLessThan(hp(s, "t1:corvo"));
    expect(hp(r.state, "t1:flecha")).toBeLessThan(hp(s, "t1:flecha"));
    expect(hp(r.state, "h:lira")).toBe(hp(s, "h:lira"));
  });

  it("o time 1 também tem os seus: a Maré Viva do time 1 cura o time 1", () => {
    const s = duelBoard([
      rival("peixes", 2, 1, { ult: 4 }),
      rival("lira", 1, 1, { hp: 5 }),
      rival("flecha", 3, 1, { hp: 5 }),
      ally("corvo", 2, 7, { hp: 5 }),
    ]);
    const r = applyCommand(s, ult("t1:peixes", { x: 1, y: 1 }, { x: 3, y: 1 }));
    expect(hp(r.state, "t1:lira")).toBeGreaterThan(5);
    expect(hp(r.state, "h:corvo")).toBe(5);
  });
});
