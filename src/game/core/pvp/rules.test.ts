import { describe, expect, it } from "vitest";
import { HERO_IDS } from "../../data/heroes";
import type { Pos } from "../types";
import { applyCommand, skillTargets } from "../battle/battle";
import type { Ctx } from "../battle/effects";
import { byId } from "../battle/grid";
import { attackBonus, endPlayerTurn, startPlayerTurn, targetable } from "../battle/passives";
import { hasFlag, LOSE_ACTION_FLAG, stun } from "../battle/status";
import { board, foe, hero, skill, ult } from "../battle/testkit";
import type { BattleEvent, BattleState } from "../battle/types";
import { activatable, createDuel, duelCommand } from "./duel";
import { PVP_RULES, PVP_WITHOUT_EQUIVALENT } from "./rules";
import { ally, duelBoard, rival, setupOf } from "./testkit";
import type { DuelState } from "./types";

/** A tabela de `rules.ts`, herói por herói: o que no PvE fala da intenção, no duelo vale entre heróis. */

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const hp = (s: BattleState, id: string) => byId(s, id)!.hp;
const has = (list: Pos[], p: Pos) => list.some((c) => c.x === p.x && c.y === p.y);
const taunts = (events: BattleEvent[]) => events.flatMap((e) => (e.t === "taunt" ? [`${e.id}<${e.by}`] : []));

describe("a tabela", () => {
  it("só fala de heróis que existem, e os sem equivalente são a Coruja, o Saco de Carvão, a Mesa e o Dragão", () => {
    for (const r of PVP_RULES) expect(HERO_IDS).toContain(r.hero);
    expect([...PVP_WITHOUT_EQUIVALENT].sort()).toEqual(["coruja", "dragao", "mesa", "saco_de_carvao"]);
  });
});

describe("provocado", () => {
  // A Flecha do time 1 tem dois alvos em linha: o Lince (embaixo) e a Lira (à esquerda).
  const lined = (extra: { taunted?: string } = {}) => duelBoard([ally("lince", 2, 5), ally("lira", 0, 3), rival("flecha", 2, 3, extra)]);

  it("se alguma escolha alcança quem provocou, só essas ficam", () => {
    expect(skillTargets(lined(), "t1:flecha", "skill")).toHaveLength(2);
    expect(skillTargets(lined({ taunted: "h:lince" }), "t1:flecha", "skill")).toEqual([{ x: 2, y: 5 }]);
  });

  it("se nenhuma alcança, a habilidade fica livre", () => {
    const s = duelBoard([ally("lince", 5, 7), ally("lira", 0, 3), rival("flecha", 2, 3, { taunted: "h:lince" })]);
    expect(skillTargets(s, "t1:flecha", "skill")).toEqual([{ x: 0, y: 3 }]);
  });

  it("vale para uma ativação: some quando ela acaba", () => {
    let d = createDuel({ teams: [[setupOf("lince")], [setupOf("flecha")]], arena: "campo-aberto", seed: "p", first: 1 }).state;
    d.battle.units.find((u) => u.id === "t1:flecha")!.taunted = "h:lince";
    d = duelCommand(d, 1, { type: "activate", unitId: "t1:flecha" }).state;
    expect(byId(d.battle, "t1:flecha")!.taunted).toBe("h:lince");
    d = duelCommand(d, 1, { type: "finish" }).state;
    expect(byId(d.battle, "t1:flecha")!.taunted).toBeUndefined();
  });

  it("Lince (Provocar): os adversários colados ficam provocados por ele", () => {
    // O Corvo atrás segura a Flecha no lugar: ela continua colada no Lince.
    const s = duelBoard([ally("lince", 2, 6), rival("flecha", 2, 3), rival("corvo", 2, 2)]);
    const r = applyCommand(s, skill("h:lince", { x: 2, y: 3 }));
    expect(byId(r.state, "t1:flecha")!.taunted).toBe("h:lince");
    expect(byId(r.state, "t1:corvo")!.taunted).toBeUndefined();
    expect(taunts(r.events)).toEqual(["t1:flecha<h:lince"]);
  });

  it("Cão Menor (Cão de Guarda): os colados", () => {
    const s = duelBoard([ally("cao_menor", 2, 5), rival("corvo", 2, 4), rival("lebre", 4, 5)]);
    const r = applyCommand(s, skill("h:cao_menor", { x: 2, y: 5 }));
    expect(byId(r.state, "t1:corvo")!.taunted).toBe("h:cao_menor");
    expect(byId(r.state, "t1:lebre")!.taunted).toBeUndefined();
  });

  it("Pavão (Leque): a até 2 casas", () => {
    const s = duelBoard([ally("pavao", 2, 5), rival("corvo", 2, 3), rival("lebre", 5, 5)]);
    const r = applyCommand(s, skill("h:pavao", { x: 2, y: 5 }));
    expect(byId(r.state, "t1:corvo")!.taunted).toBe("h:pavao");
    expect(byId(r.state, "t1:lebre")!.taunted).toBeUndefined();
  });

  it("Boieiro (Cajado): o puxado fica provocado; os Gêmeos, as duas peças", () => {
    const s = duelBoard([ally("boieiro", 2, 6), rival("corvo", 2, 4)]);
    const r = applyCommand(s, skill("h:boieiro", { x: 2, y: 4 }));
    expect(byId(r.state, "t1:corvo")).toMatchObject({ y: 5, taunted: "h:boieiro" });
    const twins = duelBoard([
      ally("boieiro", 2, 6),
      rival("gemeos", 2, 4, { twin: "t1:gemeos:polux" }),
      rival("gemeos", 0, 0, { id: "t1:gemeos:polux", twin: "t1:gemeos" }),
    ]);
    const t = applyCommand(twins, skill("h:boieiro", { x: 2, y: 4 }));
    expect(byId(t.state, "t1:gemeos:polux")!.taunted).toBe("h:boieiro");
  });
});

describe("quem mira", () => {
  it("Pavão (Olhos de Argos): quem o alcança com habilidade fica marcado, e fica anotado como mira", () => {
    const s = duelBoard([ally("pavao", 2, 6), rival("flecha", 2, 3)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 6 }));
    expect(byId(r.state, "t1:flecha")).toMatchObject({ markedBy: "h:pavao" });
    expect(byId(r.state, "h:pavao")!.aimedBy).toEqual(["t1:flecha"]);
  });

  it("Touro (Olho de Aldebaran, Elnath): marcado e enfraquecido", () => {
    const s = duelBoard([ally("touro", 2, 6, { awakening: 2 }), rival("flecha", 2, 3)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 6 }));
    expect(byId(r.state, "t1:flecha")).toMatchObject({ markedBy: "h:touro" });
    expect(byId(r.state, "t1:flecha")!.weak).toBeGreaterThan(0);
  });

  it("Boieiro (Arcturo): no começo da rodada, 1 de escudo por adversário que o alcançou na anterior", () => {
    const s = duelBoard([ally("boieiro", 2, 6, { aimedBy: ["t1:corvo", "t1:lebre"] }), rival("corvo", 0, 0), rival("lebre", 5, 0), rival("flecha", 3, 0)]);
    startPlayerTurn(ctxOf(s), 0);
    expect(byId(s, "h:boieiro")!.shield).toBe(2);
  });
});

describe("camuflado", () => {
  const sniper = (target: Parameters<typeof ally>[0], extra = {}) => duelBoard([ally(target, 2, 6, extra), ally("lira", 5, 7), rival("flecha", 2, 3)]);

  it("Camaleão (Camuflagem): sem agir, não é alvo direto na rodada seguinte", () => {
    const s = sniper("camaleao");
    endPlayerTurn(ctxOf(s), 0);
    expect(byId(s, "h:camaleao")!.hidden).toBe(true);
    expect(skillTargets(s, "t1:flecha", "skill")).toEqual([]);
  });

  it("Oitante (Polo Discreto): só é alvo direto se não houver outro herói do time dele à vista", () => {
    expect(skillTargets(sniper("oitante"), "t1:flecha", "skill")).toEqual([]);
    const alone = duelBoard([ally("oitante", 2, 6), rival("flecha", 2, 3)]);
    expect(skillTargets(alone, "t1:flecha", "skill")).toEqual([{ x: 2, y: 6 }]);
  });

  it("Perseu (Mirfak): se abater, some até o fim da rodada seguinte", () => {
    const s = duelBoard([ally("perseu", 2, 6, { awakening: 6 }), rival("corvo", 2, 5, { hp: 1 }), rival("flecha", 4, 0)]);
    const r = applyCommand(s, skill("h:perseu", { x: 2, y: 5 }));
    expect(byId(r.state, "h:perseu")!.hidden).toBe(true);
    expect(hasFlag(byId(r.state, "h:perseu")!, "hades@1")).toBe(true);
    // O começo da rodada seguinte não o desfaz (no PvE, desfaria).
    startPlayerTurn(ctxOf(r.state), 0);
    expect(targetable(r.state, byId(r.state, "h:perseu")!)).toBe(false);

    let d = createDuel({ teams: [[setupOf("perseu")], [setupOf("corvo")]], arena: "campo-aberto", seed: "p", first: 0 }).state;
    const perseu = d.battle.units.find((u) => u.id === "h:perseu")!;
    perseu.hidden = true;
    perseu.flags = ["hades@1"];
    const passRound = (x: DuelState) => duelCommand(duelCommand(x, 0, { type: "pass" }).state, 1, { type: "pass" }).state;
    d = passRound(d);
    expect(byId(d.battle, "h:perseu")!.hidden).toBe(true);
    d = passRound(d);
    expect(byId(d.battle, "h:perseu")!.hidden).toBe(false);
  });
});

describe("perde o ataque / atordoado", () => {
  it("atordoado antes de ativar perde a ação desta ativação, mas anda", () => {
    let d = createDuel({ teams: [[setupOf("lince")], [setupOf("corvo")]], arena: "campo-aberto", seed: "p", first: 1 }).state;
    stun(ctxOf(d.battle), d.battle.units.find((u) => u.id === "t1:corvo")!);
    d = duelCommand(d, 1, { type: "activate", unitId: "t1:corvo" }).state;
    expect(byId(d.battle, "t1:corvo")).toMatchObject({ acted: true, stunned: 1 });
    expect(byId(d.battle, "t1:corvo")!.mp).toBeGreaterThan(0);
  });

  it("os Gêmeos são um herói só: atordoar uma peça atordoa as duas", () => {
    const s = duelBoard([rival("gemeos", 2, 2, { twin: "t1:gemeos:polux" }), rival("gemeos", 3, 2, { id: "t1:gemeos:polux", twin: "t1:gemeos" })]);
    stun(ctxOf(s), byId(s, "t1:gemeos:polux")!);
    expect(byId(s, "t1:gemeos")!.stunned).toBe(2);
  });

  it("Cruzeiro do Sul (ultimate): os adversários perdem a ação na próxima vez deles; sem intenção, ainda pode usar", () => {
    const s = duelBoard([ally("cruzeiro_do_sul", 2, 6, { ult: 5 }), rival("corvo", 0, 0), rival("lebre", 5, 0, { acted: true })]);
    const r = applyCommand(s, ult("h:cruzeiro_do_sul", { x: 2, y: 6 }));
    // Quem aplica é o começo da vez do time deles (pvp/duel.ts): aqui só fica a marca.
    expect(hasFlag(byId(r.state, "t1:corvo")!, LOSE_ACTION_FLAG)).toBe(true);
    expect(hasFlag(byId(r.state, "t1:lebre")!, LOSE_ACTION_FLAG)).toBe(true);
    expect(r.events.filter((e) => e.t === "stun").map((e) => e.t === "stun" && e.id)).toEqual(["t1:corvo", "t1:lebre"]);
  });

  it("Cassiopeia (Shedar): o adversário girado pelo Trono fica atordoado", () => {
    const s = duelBoard([ally("cassiopeia", 2, 6, { awakening: 5, ult: 4 }), rival("corvo", 2, 3)]);
    const r = applyCommand(s, ult("h:cassiopeia", { x: 2, y: 4 }));
    expect(byId(r.state, "t1:corvo")).toMatchObject({ x: 3, y: 4, stunned: 2 });
  });

  it("Gêmeos (Abraço Imortal): quem fica entre os irmãos no fim da rodada fica atordoado", () => {
    const s = duelBoard([
      ally("gemeos", 1, 4, { awakening: 6, twin: "h:gemeos:polux" }),
      ally("gemeos", 3, 4, { awakening: 6, id: "h:gemeos:polux", twin: "h:gemeos" }),
      rival("corvo", 2, 4),
    ]);
    endPlayerTurn(ctxOf(s), 0);
    expect(byId(s, "t1:corvo")!.stunned).toBe(2);
  });
});

describe("intenções que viram outra coisa", () => {
  it("Capricórnio (Solstício): os adversários dão meia-volta (parcial); Yen dá escudo aos aliados", () => {
    const s = duelBoard([ally("capricornio", 2, 6, { ult: 5, awakening: 5 }), ally("lira", 1, 6), rival("corvo", 2, 0, { facing: 0 })]);
    const r = applyCommand(s, ult("h:capricornio", { x: 2, y: 6 }));
    expect(byId(r.state, "t1:corvo")!.facing).toBe(2);
    expect(byId(r.state, "h:lira")!.shield).toBe(2);
    expect(byId(r.state, "t1:corvo")!.shield).toBe(0);
  });

  it("Libra (Prato da Balança): pesa qualquer herói adversário pelo ataque dele", () => {
    const s = duelBoard([ally("libra", 2, 6), ally("lira", 1, 6), rival("corvo", 2, 0), rival("lebre", 5, 0, { weak: 1 })]);
    expect(skillTargets(s, "h:libra", "skill", [{ x: 1, y: 6 }])).toEqual([
      { x: 2, y: 0 },
      { x: 5, y: 0 },
    ]);
    const r = applyCommand(s, skill("h:libra", { x: 1, y: 6 }, { x: 2, y: 0 }));
    expect(byId(r.state, "h:lira")!.shield).toBe(byId(s, "t1:corvo")!.atk);
    const light = applyCommand(s, skill("h:libra", { x: 1, y: 6 }, { x: 5, y: 0 }));
    expect(byId(light.state, "h:lira")!.shield).toBe(byId(s, "t1:lebre")!.atk - 1);
  });

  it("Relógio (Atraso): o adversário não pode ser a primeira ação da próxima vez do time dele", () => {
    let d = createDuel({ teams: [[setupOf("relogio")], [setupOf("corvo"), setupOf("lebre")]], arena: "campo-aberto", seed: "p", first: 0 }).state;
    // Traz o Corvo para perto do Relógio e atrasa ele.
    Object.assign(d.battle.units.find((u) => u.id === "t1:corvo")!, { x: 1, y: 5 });
    d = duelCommand(d, 0, { type: "activate", unitId: "h:relogio" }).state;
    const corvo = byId(d.battle, "t1:corvo")!;
    d = duelCommand(d, 0, { type: "skill", unitId: "h:relogio", slot: "skill", picks: [{ x: corvo.x, y: corvo.y }] }).state;
    expect(hasFlag(byId(d.battle, "t1:corvo")!, "atraso@1")).toBe(true);
    d = duelCommand(d, 0, { type: "finish" }).state;
    expect(activatable(d, 1)).toEqual(["t1:lebre"]);
    expect(() => duelCommand(d, 1, { type: "activate", unitId: "t1:corvo" })).toThrow();
    d = duelCommand(duelCommand(d, 1, { type: "activate", unitId: "t1:lebre" }).state, 1, { type: "finish" }).state;
    expect(activatable(d, 1)).toEqual(["t1:corvo"]);
  });

  it("Bússola (Rumo): vira o adversário; a Agulha fica de fora (parcial)", () => {
    const s = duelBoard([ally("bussola", 2, 6), rival("corvo", 2, 4, { facing: 0 })]);
    const r = applyCommand(s, skill("h:bussola", { x: 2, y: 4 }, { x: 3, y: 4 }));
    expect(byId(r.state, "t1:corvo")!.facing).toBe(1);
    expect(hasFlag(byId(r.state, "t1:corvo")!, "agulha")).toBe(false);
  });
});

describe("enfraquecido e envenenado", () => {
  const shot = (extra = {}, guards: Parameters<typeof ally>[0][] = []) => {
    const s = duelBoard([ally("lira", 2, 6), ...guards.map((g, i) => ally(g, 5, 7 - i, { awakening: 3 })), rival("flecha", 2, 3, extra)]);
    const r = applyCommand(s, skill("t1:flecha", { x: 2, y: 6 }));
    return hp(s, "h:lira") - hp(r.state, "h:lira");
  };

  it("Escorpião (Peçonha): o adversário envenenado causa −1; com Girtab, −2", () => {
    const clean = shot();
    expect(shot({ poison: 2 })).toBe(clean - 1);
    expect(shot({ poison: 2 }, ["escorpiao"])).toBe(clean - 2);
  });

  it("Leão (Rugido) e o enfraquecido em geral: −1, nunca menos que 1", () => {
    const clean = shot();
    expect(shot({ weak: 1 })).toBe(clean - 1);
    expect(shot({ weak: 1, poison: 2, atk: 1 }, ["escorpiao"])).toBe(1);
    const s = duelBoard([ally("leao", 2, 5), rival("corvo", 2, 4, { hp: 1 }), rival("lebre", 3, 5)]);
    const r = applyCommand(s, skill("h:leao", { x: 2, y: 4 }));
    expect(byId(r.state, "t1:lebre")!.weak).toBeGreaterThan(0);
  });
});

describe("sem equivalente", () => {
  it("Saco de Carvão (Arrependimento): +1 só contra Eclipsados", () => {
    const pve = board([hero("saco_de_carvao", 2, 5), foe("fragmento", 2, 4)]);
    expect(attackBonus(pve, pve.units[0]!, pve.units[1]!)).toBe(1);
    const pvp = duelBoard([ally("saco_de_carvao", 2, 5), rival("corvo", 2, 4)]);
    expect(attackBonus(pvp, pvp.units[0]!, pvp.units[1]!)).toBe(0);
  });

  it("escondido só para o adversário: o próprio time ainda o cura", () => {
    const s = duelBoard([ally("lira", 2, 6), ally("camaleao", 2, 5, { hidden: true })]);
    expect(has(skillTargets(s, "h:lira", "skill"), { x: 2, y: 5 })).toBe(true);
  });
});
