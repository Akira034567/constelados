import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { HEROES } from "../../data/heroes";
import { DOWN, LEFT, type Pos } from "../types";
import { applyCommand, createBattle, skillTargets } from "./battle";
import { damage, type Ctx } from "./effects";
import { byId, cells } from "./grid";
import { attackBonus, endPlayerTurn, markAimers, moveBonus, startPlayerTurn, takenBonus } from "./passives";
import { isStunned } from "./status";
import { at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";
import type { BattleEvent, BattleState, Unit } from "./types";

/** Poderes de Despertar das ★6 (o 4º, que barateia a ultimate, fica em awakenings.test.ts). */

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const procs = (events: BattleEvent[]) => events.flatMap((e) => (e.t === "awaken" ? [e.level] : []));
const play = (s: BattleState, id: string, ...picks: Pos[]) => applyCommand(s, skill(`h:${id}`, ...picks));
const playUlt = (s: BattleState, id: string, ...picks: Pos[]) => applyCommand(s, ult(`h:${id}`, ...picks));
/** Inimigo de 20 de HP, para contar o dano sem que ele caia. */
const tank = (x: number, y: number, extra: Partial<Unit> = {}) => foe("fragmento", x, y, { hp: 20, maxHp: 20, ...extra });
const CORVO = HEROES.corvo.stats.hp;
/** Castor e Pólux, com o mesmo Despertar. */
const twins = (a: Pos, b: Pos, extra: Partial<Unit> = {}) => [
  hero("gemeos", a.x, a.y, { twin: "h:gemeos:polux", ...extra }),
  hero("gemeos", b.x, b.y, { id: "h:gemeos:polux", twin: "h:gemeos", ...extra }),
];

describe("Áries", () => {
  it("Efeito Dominó, Botein, Mesarthim e Bharani: quem é atingido voa também, e quem voa 2 fica tonto", () => {
    const first = tank(2, 4);
    const second = tank(2, 2);
    const { state: s, events } = play(board([hero("aries", 2, 5, { awakening: 6 }), first, second]), "aries", { x: 2, y: 4 });
    // O primeiro voa 1 casa e bate: 3 da Marrada + (1 + 1 casa + 1 do Botein).
    expect(at(s, first.id)).toEqual({ x: 2, y: 3 });
    expect(hp(s, first.id)).toBe(20 - 3 - 3);
    expect(isStunned(byId(s, first.id)!)).toBe(false);
    // O segundo leva a batida, voa 2 casas até a borda (1 + 2 + 1) e fica atordoado.
    expect(at(s, second.id)).toEqual({ x: 2, y: 0 });
    expect(hp(s, second.id)).toBe(20 - 3 - 4);
    expect(isStunned(byId(s, second.id)!)).toBe(true);
    expect(byId(s, "h:aries")!.shield).toBe(1);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 2, 3, 6]));
  });

  it("Hamal: a Carga dá 1 de escudo por inimigo arremessado", () => {
    const s = playUlt(board([hero("aries", 2, 5, { ult: 3, awakening: 5 }), tank(2, 3), tank(2, 1)]), "aries", { x: 2, y: 4 }).state;
    expect(at(s, "h:aries")).toEqual({ x: 2, y: 0 });
    expect(byId(s, "h:aries")!.shield).toBe(2);
  });
});

describe("Touro", () => {
  it("Aldebaran: cada golpe levado soma +1 à próxima Chifrada, que zera a conta", () => {
    const f = tank(2, 3);
    const s0 = board([hero("touro", 2, 4, { awakening: 6 }), f]);
    const touro = byId(s0, "h:touro")!;
    damage(ctxOf(s0), touro, 2, { source: f });
    damage(ctxOf(s0), touro, 2, { source: f });
    expect(touro.stacks).toBe(2);
    const { state: s, events } = play(s0, "touro", { x: 2, y: 3 });
    expect(hp(s, f.id)).toBe(20 - 3 - 2);
    // Secunda Hyadum: empurra 2.
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(byId(s, "h:touro")!.stacks).toBe(0);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 6]));
  });

  it("Tianguan: o marcado fica atordoado mesmo sem bater", () => {
    const f = tank(2, 3, { marked: 2 });
    const s = play(board([hero("touro", 2, 4, { awakening: 3 }), f]), "touro", { x: 2, y: 3 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(isStunned(byId(s, f.id)!)).toBe(true);
    const plain = tank(2, 3, { marked: 2 });
    const t = play(board([hero("touro", 2, 4, { awakening: 2 }), plain]), "touro", { x: 2, y: 3 }).state;
    expect(isStunned(byId(t, plain.id)!)).toBe(false);
  });

  it("Elnath: quem mira o Touro fica enfraquecido", () => {
    const g = tank(2, 3);
    const s = board([hero("touro", 2, 4, { awakening: 2 }), g], [{ unitId: g.id, kind: "strike", dir: DOWN }]);
    markAimers(ctxOf(s));
    expect(byId(s, g.id)!.weak).toBeGreaterThan(0);
  });
});

describe("Gêmeos", () => {
  it("Pollux: no fim do turno, quem está entre os irmãos fica atordoado", () => {
    const between = tank(2, 3);
    const outside = tank(2, 0);
    const s = board([...twins({ x: 0, y: 3 }, { x: 4, y: 3 }, { awakening: 6 }), between, outside]);
    endPlayerTurn(ctxOf(s));
    expect(isStunned(byId(s, between.id)!)).toBe(true);
    expect(isStunned(byId(s, outside.id)!)).toBe(false);
  });

  it("Mebsuta: o Laço Fraterno vale +2", () => {
    const between = tank(2, 3);
    const s = board([...twins({ x: 0, y: 3 }, { x: 4, y: 3 }, { awakening: 3 }), between]);
    expect(takenBonus(s, between, "ranged")).toBe(2);
  });

  it("Wasat: os dois golpeiam o mesmo inimigo e ele fica atordoado", () => {
    const f = tank(2, 4);
    const s = play(board([...twins({ x: 1, y: 4 }, { x: 3, y: 4 }, { awakening: 2 }), f]), "gemeos", { x: 2, y: 4 }, { x: 2, y: 4 }).state;
    expect(isStunned(byId(s, f.id)!)).toBe(true);
  });

  it("Alhena: o Imortal Dividido fere +1 e marca", () => {
    const l = tank(0, 4);
    const r = tank(4, 4);
    const s = playUlt(board([...twins({ x: 1, y: 4 }, { x: 3, y: 4 }, { ult: 3, awakening: 5 }), l, r]), "gemeos", { x: 1, y: 4 }).state;
    expect([hp(s, l.id), hp(s, r.id)]).toEqual([16, 16]);
    expect(byId(s, l.id)!.marked).toBeGreaterThan(0);
    expect(byId(s, r.id)!.marked).toBeGreaterThan(0);
  });
});

describe("Câncer", () => {
  it("Casco de Espinhos: o golpe que a Carapaça zera volta para quem atacou", () => {
    const front = tank(2, 5);
    const s = board([hero("cancer", 2, 4, { awakening: 6 }), front]);
    const ctx = ctxOf(s);
    expect(damage(ctx, byId(s, "h:cancer")!, 3, { source: front })).toBe(0);
    expect(hp(s, front.id)).toBe(17);
    expect(procs(ctx.events)).toContain(6);
  });

  it("Acubens e Zubanah: com um só colado, as duas pinças pegam ele, e ele fica preso", () => {
    const solo = tank(2, 3);
    const s = play(board([hero("cancer", 2, 4, { awakening: 3 }), solo]), "cancer", { x: 2, y: 3 }, { x: 2, y: 4 }).state;
    expect(hp(s, solo.id)).toBe(14);
    expect(byId(s, solo.id)!.rooted).toBeGreaterThan(0);
  });

  it("Tarf: a Maré Alta fere quem ela puxa", () => {
    const near = tank(2, 3);
    const far = tank(2, 0);
    const s = playUlt(board([hero("cancer", 2, 5, { ult: 3, awakening: 5 }), near, far]), "cancer", { x: 2, y: 4 }).state;
    expect(at(s, near.id)).toEqual({ x: 2, y: 4 });
    expect(at(s, far.id)).toEqual({ x: 2, y: 3 });
    expect([hp(s, near.id), hp(s, far.id)]).toEqual([17, 17]);
  });

  it("Asellus Borealis: a Colmeia dá 2", () => {
    const hive = board([hero("cancer", 2, 3, { facing: 0, awakening: 1 }), hero("corvo", 2, 4), tank(0, 0)]);
    startPlayerTurn(ctxOf(hive));
    expect(byId(hive, "h:corvo")!.shield).toBe(2);
  });
});

describe("Leão", () => {
  it("Regulus, Adhafera e Algieba: o Rugido atordoa até 2 casas e dá 2 de escudo", () => {
    const prey = foe("fragmento", 2, 3, { hp: 3 });
    const near = tank(1, 4);
    const far = tank(0, 4);
    const out = tank(4, 0);
    const { state: s, events } = play(board([hero("leao", 2, 4, { awakening: 6 }), prey, near, far, out]), "leao", { x: 2, y: 3 });
    expect(hp(s, prey.id)).toBe(0);
    expect(isStunned(byId(s, near.id)!)).toBe(true);
    expect(isStunned(byId(s, far.id)!)).toBe(true);
    expect(isStunned(byId(s, out.id)!)).toBe(false);
    expect(byId(s, "h:leao")!.shield).toBe(2);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 3, 6]));
  });

  it("Chertan: a Garra fere +1 quem está enfraquecido", () => {
    const f = tank(2, 3, { weak: 2 });
    const s = play(board([hero("leao", 2, 4, { awakening: 2 }), f]), "leao", { x: 2, y: 3 }).state;
    expect(hp(s, f.id)).toBe(16);
  });

  it("Rasalas: o Salto Real fere +1 e, se abater, ruge", () => {
    const prey = foe("fragmento", 1, 1, { hp: 4 });
    const b = tank(3, 1);
    const c = tank(2, 3);
    const s = playUlt(board([hero("leao", 2, 5, { ult: 3, awakening: 5 }), prey, b, c]), "leao", { x: 2, y: 1 }).state;
    expect(hp(s, prey.id)).toBe(0);
    expect(hp(s, b.id)).toBe(16);
    // O Rugido (Adhafera: até 2 casas) enfraquece; o escudo vem do Algieba.
    expect(byId(s, b.id)!.weak).toBeGreaterThan(0);
    expect(byId(s, c.id)!.weak).toBeGreaterThan(0);
    expect(byId(s, "h:leao")!.shield).toBe(2);
  });
});

describe("Virgem", () => {
  it("Spica: a Espiga ergue um caído a até 3 casas, na cova, com 3 de HP", () => {
    const s0 = board([hero("virgem", 2, 5, { awakening: 6 }), hero("corvo", 2, 3, { hp: 0 }), tank(4, 0)]);
    expect(skillTargets(s0, "h:virgem", "skill")).toContainEqual({ x: 2, y: 3 });
    const { state: s, events } = play(s0, "virgem", { x: 2, y: 3 });
    const corvo = byId(s, "h:corvo")!;
    expect(corvo.hp).toBe(3);
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 3 });
    expect(corvo.acted).toBe(true);
    expect(events).toContainEqual({ t: "revive", id: "h:corvo", at: { x: 2, y: 3 }, hp: 3 });
    // Longe demais (a 4 casas), não.
    const far = board([hero("virgem", 2, 5, { awakening: 6 }), hero("corvo", 2, 1, { hp: 0 }), tank(4, 0)]);
    expect(skillTargets(far, "h:virgem", "skill")).not.toContainEqual({ x: 2, y: 1 });
  });

  it("Zavijava, Heze e Vindemiatrix: cura a 4 casas, 2 de escudo, e a Virgem ganha carga", () => {
    const { state: s, events } = play(board([hero("virgem", 2, 5, { awakening: 3 }), hero("orion", 2, 1, { hp: 1 }), tank(4, 0)]), "virgem", { x: 2, y: 1 });
    const orion = byId(s, "h:orion")!;
    expect(orion.hp).toBe(4);
    expect(orion.shield).toBe(2);
    // 1 da habilidade + 1 da Vindima.
    expect(byId(s, "h:virgem")!.ult).toBe(2);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 2, 3]));
  });

  it("Minelauva: a Primavera traz de volta com o HP inteiro", () => {
    const s = playUlt(board([hero("virgem", 2, 5, { ult: 4, awakening: 5 }), hero("corvo", 0, 0, { hp: 0 }), tank(4, 0)]), "virgem", { x: 0, y: 0 }, { x: 1, y: 5 }).state;
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });
});

describe("Libra", () => {
  it("Equilíbrio, Zubenelhakrabi e Zubenelgenubi: o pesado leva o mesmo que o escudo e fica fraco", () => {
    const f = tank(2, 1);
    const { state: s, events } = play(
      board([hero("libra", 2, 5, { awakening: 6 }), hero("corvo", 2, 3), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]),
      "libra",
      { x: 2, y: 3 },
      { x: 2, y: 1 },
    );
    expect(byId(s, "h:corvo")!.shield).toBe(3);
    expect(hp(s, f.id)).toBe(17);
    expect(byId(s, f.id)!.weak).toBeGreaterThan(0);
    expect(procs(events)).toEqual(expect.arrayContaining([2, 3, 6]));
  });

  it("Zubeneschamali: inimigo que fica com 25% ou menos cai", () => {
    const f = tank(2, 1);
    const s = playUlt(board([hero("libra", 2, 5, { ult: 4, awakening: 5 }), hero("corvo", 2, 3, { hp: 2 }), f]), "libra", { x: 2, y: 3 }, { x: 2, y: 1 }).state;
    expect(hp(s, "h:corvo")).toBe(CORVO);
    expect(hp(s, f.id)).toBe(0);
    // Com 30%, sobra.
    const g = tank(2, 1);
    const t = playUlt(board([hero("libra", 2, 5, { ult: 4, awakening: 5 }), hero("corvo", 2, 3, { hp: 3 }), g]), "libra", { x: 2, y: 3 }, { x: 2, y: 1 }).state;
    expect(hp(t, g.id)).toBe(6);
  });
});

describe("Sagitário", () => {
  it("Kaus Australis: a seta num marcado não gasta a ação, uma vez por turno", () => {
    const f = tank(2, 2, { marked: 2 });
    const { state: s, events } = play(board([hero("sagitario", 2, 5, { awakening: 6 }), f]), "sagitario", { x: 2, y: 2 });
    // 3 + 1 da Ascella + 1 por estar marcado.
    expect(hp(s, f.id)).toBe(15);
    expect(byId(s, "h:sagitario")!.acted).toBe(false);
    expect(procs(events)).toContain(6);
    const again = play(s, "sagitario", { x: 2, y: 2 }).state;
    expect(byId(again, "h:sagitario")!.acted).toBe(true);
  });

  it("Alnasl e Albaldah: alcança 5 casas e marca", () => {
    const f = tank(2, 0);
    const s0 = board([hero("sagitario", 2, 5, { awakening: 2 }), f]);
    expect(skillTargets(s0, "h:sagitario", "skill")).toContainEqual({ x: 2, y: 0 });
    expect(byId(play(s0, "sagitario", { x: 2, y: 0 }).state, f.id)!.marked).toBeGreaterThan(0);
  });

  it("Nunki: o Centro da Galáxia fere 3", () => {
    const f = tank(2, 2);
    const s = playUlt(board([hero("sagitario", 0, 5, { ult: 3, awakening: 5 }), f]), "sagitario", { x: 2, y: 2 }).state;
    expect(hp(s, f.id)).toBe(17);
  });
});

describe("Capricórnio", () => {
  it("Deneb Algedi: a Cabra já tem o movimento do Peixe e a troca não mexe em armadura nem movimento", () => {
    const { hp: life, atk, move } = HEROES.capricornio.stats;
    const s0 = createBattle({
      heroes: [{ heroId: "capricornio", hp: life, maxHp: life, atk, move, awakening: 6 }],
      encounter: ENCOUNTERS.vanguarda!,
      seed: "cabra",
    }).state;
    const goat = byId(s0, "h:capricornio")!;
    expect([goat.armor, goat.move]).toEqual([1, move + 2]);
    const { state: s, events } = applyCommand(s0, { type: "transform", unitId: "h:capricornio" });
    const fish = byId(s, "h:capricornio")!;
    expect([fish.form, fish.armor, fish.move]).toEqual(["peixe", 1, move + 2]);
    // Nashira: 1 de escudo na troca, só uma vez por turno.
    expect(fish.shield).toBe(1);
    expect(procs(events)).toContain(3);
    const back = byId(applyCommand(s, { type: "transform", unitId: "h:capricornio" }).state, "h:capricornio")!;
    expect([back.form, back.shield]).toEqual(["cabra", 1]);
  });

  it("Prima Giedi: a colisão do Coice dói +1", () => {
    const kick = (awakening: number) => {
      const f = tank(2, 3);
      const s = play(board([hero("capricornio", 2, 4, { form: "cabra", awakening }), f, tank(2, 2)]), "capricornio", { x: 2, y: 3 }).state;
      return hp(s, f.id);
    };
    expect(kick(0) - kick(1)).toBe(1);
  });

  it("Wei: o Redemoinho alcança 4 e marca", () => {
    const f = tank(2, 1);
    const s = play(board([hero("capricornio", 2, 5, { form: "peixe", armor: 0, awakening: 2 }), f]), "capricornio", { x: 2, y: 1 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    expect(byId(s, f.id)!.marked).toBeGreaterThan(0);
  });

  it("Yen: o Solstício dá 2 de escudo aos aliados", () => {
    const f = tank(2, 3);
    const s = playUlt(
      board([hero("capricornio", 2, 4, { form: "cabra", ult: 4, awakening: 5 }), hero("corvo", 0, 5), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]),
      "capricornio",
      { x: 2, y: 4 },
    ).state;
    expect(byId(s, "h:corvo")!.shield).toBe(2);
    expect(byId(s, "h:capricornio")!.shield).toBe(2);
  });
});

describe("Aquário", () => {
  it("Sadalsuud, Albali e Sadaltager: quem dá a volta leva 3, e o Jorro fere +1 e enfraquece", () => {
    const f = tank(2, 0);
    const { state: s, events } = play(board([hero("aquario", 2, 3, { awakening: 6 }), f]), "aquario", { x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 5 });
    expect(hp(s, f.id)).toBe(20 - 4 - 3);
    expect(byId(s, f.id)!.weak).toBeGreaterThan(0);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 3, 6]));
  });

  it("Ancha: o Jorro cura 2 os aliados que atinge", () => {
    const s = play(board([hero("aquario", 2, 5, { awakening: 2 }), hero("corvo", 2, 3, { hp: 5 }), tank(2, 1)]), "aquario", { x: 2, y: 4 }).state;
    expect(hp(s, "h:corvo")).toBe(7);
  });

  it("Sadalmelik: o Dilúvio fere 2 todos os inimigos", () => {
    const a = tank(0, 0);
    const b = tank(4, 2);
    const s = playUlt(board([hero("aquario", 2, 5, { ult: 3, awakening: 5 }), a, b]), "aquario", { x: 2, y: 4 }).state;
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([18, 18]);
  });
});

describe("Peixes", () => {
  it("Alrescha: ficam dois Cordões; o novo desfaz só o mais antigo", () => {
    const s0 = board([
      hero("peixes", 2, 5, { awakening: 6 }),
      hero("corvo", 0, 4, { cord: "h:lince", flags: ["nó@1"] }),
      hero("lince", 1, 4, { cord: "h:corvo", flags: ["nó@1"] }),
      hero("lira", 3, 4, { cord: "h:orion", flags: ["nó@2"] }),
      hero("orion", 4, 4, { cord: "h:lira", flags: ["nó@2"] }),
      hero("cisne", 1, 5),
      hero("flecha", 3, 5),
      tank(2, 0),
    ]);
    s0.turn = 3;
    const { state: s, events } = play(s0, "peixes", { x: 1, y: 5 }, { x: 3, y: 5 });
    expect(byId(s, "h:cisne")!.cord).toBe("h:flecha");
    expect(byId(s, "h:lira")!.cord).toBe("h:orion");
    expect(byId(s, "h:corvo")!.cord).toBeUndefined();
    expect(byId(s, "h:lince")!.cord).toBeUndefined();
    expect(procs(events)).toContain(6);
  });

  it("sem o Alrescha, o Cordão novo desfaz o outro", () => {
    const s = play(
      board([
        hero("peixes", 2, 5, { awakening: 5 }),
        hero("lira", 3, 4, { cord: "h:orion" }),
        hero("orion", 4, 4, { cord: "h:lira" }),
        hero("cisne", 1, 5),
        hero("flecha", 3, 5),
        tank(2, 0),
      ]),
      "peixes",
      { x: 1, y: 5 },
      { x: 3, y: 5 },
    ).state;
    expect(byId(s, "h:lira")!.cord).toBeUndefined();
    expect(byId(s, "h:cisne")!.cord).toBe("h:flecha");
  });

  it("Fumalsamakah: a parte que passa pelo Cordão perde 1", () => {
    const s = board([
      hero("peixes", 2, 5, { awakening: 3 }),
      hero("corvo", 1, 4, { hp: 8, cord: "h:lince" }),
      hero("lince", 3, 4, { hp: 8, cord: "h:corvo" }),
      tank(0, 0),
    ]);
    damage(ctxOf(s), byId(s, "h:corvo")!, 4, { via: "pure" });
    expect([hp(s, "h:corvo"), hp(s, "h:lince")]).toEqual([6, 7]);
  });

  it("Alpherg: a Maré Viva cura 5 e dá 1 de escudo", () => {
    const s = playUlt(
      board([
        hero("peixes", 2, 5, { ult: 3, awakening: 5 }),
        hero("corvo", 0, 0, { hp: 1 }),
        hero("lince", 4, 0, { hp: 1 }),
        hero("lira", 2, 2, { hp: 1 }),
        tank(4, 3),
      ]),
      "peixes",
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ).state;
    expect(hp(s, "h:lira")).toBe(6);
    expect(byId(s, "h:lira")!.shield).toBe(1);
  });
});

describe("Cruzeiro do Sul", () => {
  it("Luz do Sul, Ginan e Imai: a Cruz vai a 2 casas, dá 3 e, enquanto durar, +1 de dano", () => {
    const f = tank(0, 0);
    const { state: s, events } = play(
      board([hero("cruzeiro_do_sul", 2, 4, { awakening: 6 }), hero("corvo", 2, 2), hero("lince", 4, 4), f]),
      "cruzeiro_do_sul",
      { x: 2, y: 4 },
    );
    const corvo = byId(s, "h:corvo")!;
    expect(corvo.shield).toBe(3);
    expect(byId(s, "h:lince")!.shield).toBe(3);
    expect(attackBonus(s, corvo, byId(s, f.id)!)).toBe(1);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 2, 6]));
    // Quebrado o escudo, acaba o bônus.
    damage(ctxOf(s), corvo, 3, { source: byId(s, f.id)! });
    expect(corvo.shield).toBe(0);
    expect(attackBonus(s, corvo, byId(s, f.id)!)).toBe(0);
  });

  it("Gacrux: o Rumo Sul dá +2", () => {
    const s = board([hero("cruzeiro_do_sul", 2, 4, { awakening: 3 }), hero("corvo", 2, 1), tank(0, 0)]);
    expect(moveBonus(s, byId(s, "h:corvo")!)).toBe(2);
  });

  it("Acrux: o Cruzeiro dá 2 de escudo aos aliados", () => {
    const a = tank(2, 2);
    const s = playUlt(
      board([hero("cruzeiro_do_sul", 0, 5, { ult: 4, awakening: 5 }), hero("corvo", 2, 3), a], [{ unitId: a.id, kind: "strike", dir: DOWN }]),
      "cruzeiro_do_sul",
      { x: 0, y: 5 },
    ).state;
    expect(s.intents).toHaveLength(0);
    expect(byId(s, "h:corvo")!.shield).toBe(2);
  });
});

describe("Dragão", () => {
  it("Grumium: no Enrosco, a cabeça avança até 4 casas", () => {
    const units = (awakening: number) => [hero("dragao", 0, 3, { body: [{ x: 0, y: 4 }, { x: 0, y: 5 }], awakening }), tank(4, 2)];
    expect(skillTargets(board(units(0)), "h:dragao", "skill")).not.toContainEqual({ x: 4, y: 3 });
    const s0 = board(units(1));
    expect(skillTargets(s0, "h:dragao", "skill")).toContainEqual({ x: 4, y: 3 });
    const { state: s, events } = play(s0, "dragao", { x: 4, y: 3 });
    expect(at(s, "h:dragao")).toEqual({ x: 4, y: 3 });
    expect(procs(events)).toContain(1);
  });

  it("Edasich: o golpe que pega só o corpo não fere, e o raio fere 1", () => {
    const fight = (awakening: number) => {
      const lente = foe("lente", 4, 3);
      const frag = foe("fragmento", 3, 4);
      const s = enemyPhase(
        board([hero("dragao", 2, 2, { body: [{ x: 2, y: 3 }, { x: 2, y: 4 }], awakening }), hero("corvo", 0, 3), lente, frag], [
          { unitId: lente.id, kind: "beam", dir: LEFT },
          { unitId: frag.id, kind: "strike", dir: LEFT },
        ]),
      );
      return HEROES.dragao.stats.hp - hp(s, "h:dragao");
    };
    expect(fight(0)).toBe(2);
    expect(fight(2)).toBe(1);
  });

  it("Rastaban: quem fica na curva também fica atordoado", () => {
    const e = tank(2, 2);
    const f = tank(4, 3);
    const s = play(board([hero("dragao", 1, 3, { body: [{ x: 1, y: 4 }, { x: 1, y: 5 }], awakening: 3 }), e, f]), "dragao", { x: 3, y: 2 }).state;
    expect(isStunned(byId(s, e.id)!)).toBe(true);
    expect(isStunned(byId(s, f.id)!)).toBe(false);
  });

  it("Aldhibah: cresce até 9 casas e o aperto do Thuban fere +1", () => {
    const body = [
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 0, y: 3 },
      { x: 0, y: 4 },
      { x: 0, y: 5 },
      { x: 1, y: 5 },
    ];
    const f = tank(2, 1);
    const s = playUlt(board([hero("dragao", 0, 0, { body, ult: 3, awakening: 5 }), f]), "dragao", { x: 2, y: 0 }).state;
    expect(cells(byId(s, "h:dragao")!)).toHaveLength(9);
    expect(hp(s, f.id)).toBe(20 - 2 - 1);
  });

  it("Eltanin: o aperto fere o ataque vezes as partes coladas", () => {
    // O inimigo em (1,2) fica colado na cabeça e em duas partes do corpo: 3 partes.
    const coil = (awakening: number) => {
      const f = tank(1, 2);
      const body = [
        { x: 2, y: 1 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 0, y: 2 },
      ];
      const { state, events } = play(board([hero("dragao", 2, 2, { body, awakening }), f]), "dragao", { x: 2, y: 2 });
      return { dealt: 20 - hp(state, f.id), events };
    };
    expect(coil(5).dealt).toBe(4);
    const full = coil(6);
    expect(full.dealt).toBe(6);
    expect(procs(full.events)).toContain(6);
  });
});
