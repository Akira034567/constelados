import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { grantXp } from "../progression";
import { createDefaultSave } from "../save";
import { classLabel, HEROES, hasClass, type HeroId } from "../../data/heroes";
import { DOWN, LEFT, UP } from "../types";
import { applyCommand, createBattle, moveOptions, skillLogic, skillTargets } from "./battle";
import { addShield, damage, heal, type Ctx } from "./effects";
import { intentDamage } from "./enemyAi";
import { byId, cells } from "./grid";
import { markAimers, moveBonus, startPlayerTurn, takenBonus } from "./passives";
import { canDisplace } from "./status";
import { at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";
import type { BattleState } from "./types";

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const run = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, skill(`h:${id}`, ...picks)).state;
const runUlt = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, ult(`h:${id}`, ...picks)).state;
const CORVO = HEROES.corvo.stats.hp;
const setup = (heroId: HeroId) => {
  const { hp, atk, move } = HEROES[heroId].stats;
  return { heroId, hp, maxHp: hp, atk, move };
};
const battleWith = (...ids: HeroId[]) => createBattle({ heroes: ids.map(setup), encounter: ENCOUNTERS.vanguarda!, seed: "seis" }).state;

/** ★6: kit de cada um e um teste dedicado para cada regra quebrada. */
describe("★6 Nova", () => {
  it("Áries — regra quebrada: o empurrado voa em linha até bater (1 + 1 por casa voada)", () => {
    const f = foe("fragmento", 2, 3, { hp: 20, maxHp: 20 });
    const s = run(board([hero("aries", 2, 4), f]), "aries", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(20 - 3 - 4);
    const a = foe("fragmento", 2, 3, { hp: 20, maxHp: 20 });
    const b = foe("fragmento", 2, 1);
    const t = run(board([hero("aries", 2, 4), a, b]), "aries", { x: 2, y: 3 });
    expect(at(t, a.id)).toEqual({ x: 2, y: 2 });
    expect(hp(t, a.id)).toBe(20 - 3 - 2);
    expect(hp(t, b.id)).toBe(3);
  });

  it("Áries — Velocino: com escudo, colisões não o ferem", () => {
    const s = board([hero("aries", 2, 4, { shield: 2 }), foe("fragmento", 0, 0)]);
    damage(ctxOf(s), byId(s, "h:aries")!, 3, { via: "collision" });
    expect(hp(s, "h:aries")).toBe(HEROES.aries.stats.hp);
    expect(byId(s, "h:aries")!.shield).toBe(2);
  });

  it("Áries — Carga do Carneiro: avança até a borda e arremessa os inimigos para os lados", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const s = runUlt(board([hero("aries", 2, 5, { ult: 4 }), f]), "aries", { x: 2, y: 4 });
    expect(at(s, "h:aries")).toEqual({ x: 2, y: 0 });
    expect(at(s, f.id)).toEqual({ x: 4, y: 3 });
    // Voou 2 casas: o ataque do Áries (3) + 2.
    expect(hp(s, f.id)).toBe(4);
  });

  it("Touro — regra quebrada: a Chifrada empurra até o Eclipse imóvel", () => {
    const boss = foe("eclipse", 2, 2);
    const s0 = board([hero("touro", 2, 4), boss]);
    expect(canDisplace(s0, byId(s0, boss.id)!)).toBe(false);
    const s = run(s0, "touro", { x: 2, y: 3 });
    expect(at(s, boss.id)).toEqual({ x: 2, y: 1 });
    expect(hp(s, boss.id)).toBe(24 - 3);
  });

  it("Touro — se o alvo bater, fica atordoado; Olho de Aldebaran marca quem o mira", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("touro", 2, 1), f]), "touro", { x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(5 - 3 - 1);
    expect(byId(s, f.id)!.stunned).toBeGreaterThan(0);
    const g = foe("fragmento", 2, 3);
    const t = board([hero("touro", 2, 4), g], [{ unitId: g.id, kind: "strike", dir: DOWN }]);
    markAimers(ctxOf(t));
    expect(byId(t, g.id)!.marked).toBeGreaterThan(0);
  });

  it("Touro — Estouro da Manada atravessa inimigos, fere o dobro e joga para os lados", () => {
    const a = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const b = foe("fragmento", 2, 1, { hp: 9, maxHp: 9 });
    const s = runUlt(board([hero("touro", 2, 5, { ult: 4 }), a, b]), "touro", { x: 2, y: 4 });
    expect(at(s, "h:touro")).toEqual({ x: 2, y: 0 });
    expect(at(s, a.id)).toEqual({ x: 3, y: 3 });
    expect(at(s, b.id)).toEqual({ x: 3, y: 1 });
    // O dobro do ataque (3).
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([3, 3]);
    expect(byId(s, a.id)!.stunned ?? 0).toBe(0);
  });

  it("Gêmeos — regra quebrada: duas peças numa vaga, uma barra de HP", () => {
    const s = battleWith("gemeos");
    const castor = byId(s, "h:gemeos")!;
    const polux = byId(s, "h:gemeos:polux")!;
    expect(polux).toBeDefined();
    expect(Math.abs(castor.x - polux.x) + Math.abs(castor.y - polux.y)).toBe(1);
    damage(ctxOf(s), castor, 4, { via: "pure" });
    expect(polux.hp).toBe(castor.hp);
    expect(moveOptions(s, polux.id).size).toBeGreaterThan(1);
    // A ação é uma só: quando um age, o outro também já agiu.
    const pair = board([
      hero("gemeos", 1, 4, { twin: "h:gemeos:polux" }),
      hero("gemeos", 3, 4, { id: "h:gemeos:polux", twin: "h:gemeos" }),
      foe("fragmento", 1, 3),
      foe("fragmento", 3, 3),
    ]);
    const after = run(pair, "gemeos", { x: 1, y: 3 }, { x: 3, y: 3 });
    expect(after.units.filter((u) => u.side === "enemy").map((e) => e.hp)).toEqual([2, 2]);
    expect(byId(after, "h:gemeos:polux")!.acted).toBe(true);
  });

  it("Gêmeos — as duas peças ganham a experiência de um herói só", () => {
    const save = createDefaultSave("gemeos");
    save.roster.gemeos = { ...save.roster.lince! };
    const s = battleWith("gemeos");
    const fighters = s.units.filter((u) => u.side === "hero").map((u) => u.kind as HeroId);
    expect(fighters).toEqual(["gemeos", "gemeos"]);
    expect(grantXp(save, fighters, 10)).toHaveLength(1);
  });

  it("Gêmeos — Laço Fraterno e Imortal Dividido", () => {
    const between = foe("fragmento", 2, 3);
    const s = board([hero("gemeos", 0, 3, { twin: "h:gemeos:polux" }), hero("gemeos", 4, 3, { id: "h:gemeos:polux", twin: "h:gemeos" }), between]);
    expect(takenBonus(s, between, "ranged")).toBe(1);
    const l = foe("fragmento", 0, 4, { hp: 9, maxHp: 9 });
    const r = foe("fragmento", 4, 4, { hp: 9, maxHp: 9 });
    const t = runUlt(
      board([hero("gemeos", 1, 4, { twin: "h:gemeos:polux", ult: 4 }), hero("gemeos", 3, 4, { id: "h:gemeos:polux", twin: "h:gemeos", ult: 4 }), l, r]),
      "gemeos",
      { x: 1, y: 4 },
    );
    expect(at(t, "h:gemeos")).toEqual({ x: 3, y: 4 });
    expect(at(t, "h:gemeos:polux")).toEqual({ x: 1, y: 4 });
    // O dobro do ataque (3) em cada colado.
    expect(hp(t, l.id)).toBe(3);
    expect(hp(t, r.id)).toBe(3);
  });

  it("Câncer — regra quebrada: dano pela frente é zerado", () => {
    const front = foe("fragmento", 2, 3);
    const back = foe("fragmento", 2, 5);
    const s = board([hero("cancer", 2, 4, { facing: UP }), front, back]);
    const cancer = byId(s, "h:cancer")!;
    expect(damage(ctxOf(s), cancer, 5, { source: front })).toBe(0);
    expect(damage(ctxOf(s), cancer, 5, { source: back })).toBe(4);
  });

  it("Câncer — Pinças, Colmeia e Maré Alta", () => {
    const a = foe("fragmento", 1, 4);
    const b = foe("fragmento", 3, 4);
    const s = run(board([hero("cancer", 2, 4), a, b]), "cancer", { x: 1, y: 4 }, { x: 3, y: 4 });
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([2, 2]);
    // Com um só colado, toca-se no próprio Câncer para passar a segunda pinça.
    const solo = foe("fragmento", 2, 3);
    expect(hp(run(board([hero("cancer", 2, 4), solo]), "cancer", { x: 2, y: 3 }, { x: 2, y: 4 }), solo.id)).toBe(2);
    const hive = board([hero("cancer", 2, 3, { facing: UP }), hero("corvo", 2, 4), foe("fragmento", 0, 0)]);
    startPlayerTurn(ctxOf(hive));
    expect(byId(hive, "h:corvo")!.shield).toBe(1);
    const near = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const far = foe("fragmento", 2, 0, { hp: 9, maxHp: 9 });
    const tide = runUlt(board([hero("cancer", 2, 5, { ult: 4 }), near, far]), "cancer", { x: 2, y: 4 });
    expect(at(tide, near.id)).toEqual({ x: 2, y: 4 });
    expect(at(tide, far.id)).toEqual({ x: 2, y: 3 });
    // Os puxados levam o ataque do Câncer (3) + 2.
    expect([hp(tide, near.id), hp(tide, far.id)]).toEqual([4, 4]);
    expect(byId(tide, "h:cancer")!.facing).toBe(UP);
  });

  it("Leão — regra quebrada: tiros, raios, puxões, colisões e veneno não ferem; golpes colados sim", () => {
    const lente = foe("lente", 2, 0);
    const s = board([hero("leao", 2, 4), lente]);
    const leao = byId(s, "h:leao")!;
    for (const via of ["ranged", "beam", "pull", "collision", "poison"] as const) expect(damage(ctxOf(s), leao, 3, { source: lente, via })).toBe(0);
    expect(damage(ctxOf(s), leao, 3, { source: lente, via: "melee" })).toBe(3);
  });

  it("Leão — Garra ruge ao abater; Salto Real golpeia todos os colados", () => {
    const prey = foe("fragmento", 2, 3, { hp: 3 });
    const near = foe("fragmento", 1, 4);
    const s = run(board([hero("leao", 2, 4), prey, near]), "leao", { x: 2, y: 3 });
    expect(hp(s, prey.id)).toBe(0);
    expect(intentDamage(s, byId(s, near.id)!)).toBe(1);
    const a = foe("fragmento", 1, 1, { hp: 9, maxHp: 9 });
    const b = foe("fragmento", 3, 1, { hp: 9, maxHp: 9 });
    const t = runUlt(board([hero("leao", 2, 5, { ult: 4 }), a, b]), "leao", { x: 2, y: 1 });
    expect(at(t, "h:leao")).toEqual({ x: 2, y: 1 });
    // O dobro do ataque (3).
    expect([hp(t, a.id), hp(t, b.id)]).toEqual([3, 3]);
  });

  it("Virgem — Espiga cura 3 e dá escudo; Colheita enche 1 de carga", () => {
    const s = run(board([hero("virgem", 2, 5), hero("orion", 2, 3, { hp: 1 }), foe("fragmento", 0, 0)]), "virgem", { x: 2, y: 3 });
    const orion = byId(s, "h:orion")!;
    expect(orion.hp).toBe(4);
    expect(orion.shield).toBe(1);
    expect(orion.ult).toBe(1);
  });

  it("Virgem — regra quebrada: Primavera traz um aliado caído de volta", () => {
    const s0 = board([hero("virgem", 2, 5, { ult: 5 }), hero("corvo", 0, 0, { hp: 0 }), foe("fragmento", 4, 0)]);
    expect(skillTargets(s0, "h:virgem", "ult")).toEqual([{ x: 0, y: 0 }]);
    const { state: s, events } = applyCommand(s0, ult("h:virgem", { x: 0, y: 0 }, { x: 1, y: 5 }));
    const corvo = byId(s, "h:corvo")!;
    expect(corvo.hp).toBe(Math.ceil(CORVO / 2));
    expect(at(s, "h:corvo")).toEqual({ x: 1, y: 5 });
    expect(corvo.acted).toBe(true);
    expect(events).toContainEqual({ t: "revive", id: "h:corvo", at: { x: 1, y: 5 }, hp: corvo.hp });
  });

  it("Libra — Prato da Balança: escudo igual ao dano da intenção escolhida", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("libra", 2, 5), hero("corvo", 2, 3), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]), "libra", { x: 2, y: 3 }, { x: 2, y: 1 });
    expect(byId(s, "h:corvo")!.shield).toBe(2);
  });

  it("Libra — regra quebrada: Juízo troca a porcentagem de HP de duas unidades", () => {
    const f = foe("fragmento", 2, 1);
    const s = runUlt(board([hero("libra", 2, 5, { ult: 5 }), hero("corvo", 2, 3, { hp: 2 }), f]), "libra", { x: 2, y: 3 }, { x: 2, y: 1 });
    expect(hp(s, "h:corvo")).toBe(CORVO);
    expect(hp(s, f.id)).toBe(Math.round((2 / CORVO) * 5));
  });

  it("Libra — Fiel: conta como Boreal, Austral e Zodíaco", () => {
    // Aurora (2 Boreais): 2 de escudo.
    expect(byId(battleWith("libra", "lince"), "h:lince")!.shield).toBe(2);
    // Cruzeiro (2 Austrais): +1 de ataque.
    expect(byId(battleWith("libra", "corvo"), "h:corvo")!.atk).toBe(HEROES.corvo.stats.atk + 1);
    // Eclíptica (2 Zodiacais): começam com 1 de carga.
    expect(byId(battleWith("libra", "aries"), "h:aries")!.ult).toBe(1);
  });

  it("Eclíptica conta os Zodiacais novos", () => {
    const s = battleWith("touro", "aquario", "lince");
    expect(byId(s, "h:touro")!.ult).toBe(1);
    expect(byId(s, "h:aquario")!.ult).toBe(1);
    expect(byId(s, "h:lince")!.ult).toBe(0);
  });

  it("Sagitário — Seta Curva passa por cima e acerta a 2–4 casas", () => {
    const f = foe("fragmento", 2, 2);
    const s0 = board([hero("sagitario", 2, 5), hero("lince", 2, 4), f, foe("fragmento", 1, 5)]);
    expect(skillTargets(s0, "h:sagitario", "skill")).toEqual([{ x: 2, y: 2 }]);
    expect(hp(run(s0, "sagitario", { x: 2, y: 2 }), f.id)).toBe(2);
  });

  it("Sagitário — regra quebrada: Galope, atirar não encerra o movimento", () => {
    const s = run(board([hero("sagitario", 2, 5), foe("fragmento", 2, 2)]), "sagitario", { x: 2, y: 2 });
    expect(byId(s, "h:sagitario")!.acted).toBe(true);
    expect(byId(s, "h:sagitario")!.mp).toBe(3);
    const moved = applyCommand(s, { type: "move", unitId: "h:sagitario", to: { x: 0, y: 5 } }).state;
    expect(at(moved, "h:sagitario")).toEqual({ x: 0, y: 5 });
    // Os outros param ao agir.
    const other = run(board([hero("flecha", 2, 5), foe("fragmento", 2, 2)]), "flecha", { x: 2, y: 2 });
    expect(moveOptions(other, "h:flecha").size).toBe(0);
  });

  it("Sagitário — Centro da Galáxia: o ataque dele em toda a linha e a coluna escolhidas", () => {
    const units = [foe("fragmento", 2, 2), foe("fragmento", 4, 2), foe("fragmento", 2, 0), foe("fragmento", 0, 0)];
    const s = runUlt(board([hero("sagitario", 0, 5, { ult: 4 }), ...units]), "sagitario", { x: 2, y: 2 });
    expect(units.map((u) => hp(s, u.id))).toEqual([2, 2, 2, 5]);
  });

  it("Capricórnio — regra quebrada: alterna entre Guardião e Místico no meio da luta", () => {
    const def = HEROES.capricornio;
    expect(classLabel(def)).toBe("Guardião / Místico");
    expect(hasClass(def, "mistico")).toBe(true);
    const goat = foe("fragmento", 2, 3);
    const s0 = board([hero("capricornio", 2, 4, { form: "cabra" }), goat]);
    // Cabra: o Coice golpeia com o ataque e empurra 2.
    const kicked = run(s0, "capricornio", { x: 2, y: 3 });
    expect(at(kicked, goat.id)).toEqual({ x: 2, y: 1 });
    expect(hp(kicked, goat.id)).toBe(goat.hp - HEROES.capricornio.stats.atk);
    // Peixe: sem gastar ação, perde a armadura, ganha 2 de movimento e a habilidade vira Redemoinho.
    const fish = applyCommand(s0, { type: "transform", unitId: "h:capricornio" }).state;
    const u = byId(fish, "h:capricornio")!;
    expect([u.form, u.armor, u.move, u.mp, u.acted]).toEqual(["peixe", 0, 5, 5, false]);
    const far = foe("fragmento", 2, 1);
    const pulled = run({ ...fish, units: [byId(fish, "h:capricornio")!, far] }, "capricornio", { x: 2, y: 1 });
    expect(at(pulled, far.id)).toEqual({ x: 2, y: 3 });
    const back = applyCommand(fish, { type: "transform", unitId: "h:capricornio" }).state;
    expect(byId(back, "h:capricornio")!.armor).toBe(1);
    expect(byId(back, "h:capricornio")!.move).toBe(3);
  });

  it("Capricórnio — o Coice que derruba não empurra: quem está atrás não leva colisão", () => {
    const weak = foe("fragmento", 2, 3, { hp: 1 });
    const behind = foe("fragmento", 2, 2);
    const s = run(board([hero("capricornio", 2, 4, { form: "cabra" }), weak, behind]), "capricornio", { x: 2, y: 3 });
    expect(byId(s, weak.id)?.hp ?? 0).toBeLessThanOrEqual(0);
    expect(hp(s, behind.id)).toBe(behind.hp);
    expect(at(s, behind.id)).toEqual({ x: 2, y: 2 });
  });

  it("Capricórnio — Solstício gira 180° todas as intenções e queima quem ia atacar", () => {
    const f = foe("fragmento", 2, 3);
    const s = runUlt(board([hero("capricornio", 2, 4, { form: "cabra", ult: 5 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]), "capricornio", {
      x: 2,
      y: 4,
    });
    expect(s.intents[0]!.dir).toBe(UP);
    // Metade do ataque (3), para cima: 2.
    expect(hp(s, f.id)).toBe(3);
    expect(hp(enemyPhase(s), "h:capricornio")).toBe(HEROES.capricornio.stats.hp);
  });

  it("Aquário — regra quebrada: o empurrado sai por um lado e volta pelo outro", () => {
    const f = foe("fragmento", 4, 3, { hp: 9, maxHp: 9 });
    const s = run(board([hero("aquario", 1, 3), f]), "aquario", { x: 2, y: 3 });
    expect(hp(s, f.id)).toBe(6);
    expect(at(s, f.id)).toEqual({ x: 0, y: 3 });
  });

  it("Aquário — Dilúvio leva o tabuleiro inteiro 1 casa, com volta", () => {
    const f = foe("fragmento", 2, 0);
    const s = runUlt(board([hero("aquario", 2, 5, { ult: 4 }), hero("corvo", 0, 2), f]), "aquario", { x: 2, y: 4 });
    expect(at(s, "h:aquario")).toEqual({ x: 2, y: 4 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 5 });
    expect(at(s, "h:corvo")).toEqual({ x: 0, y: 1 });
  });

  it("Peixe Austral — Fomalhaut: com Aquário, a Bolha atravessa o primeiro alvo", () => {
    const units = () => [foe("fragmento", 2, 3), foe("fragmento", 2, 1)];
    const solo = units();
    const s1 = run(board([hero("peixe_austral", 2, 5), ...solo]), "peixe_austral", { x: 2, y: 3 });
    expect(solo.map((u) => hp(s1, u.id))).toEqual([2, 5]);
    const duo = units();
    const s2 = run(board([hero("peixe_austral", 2, 5), hero("aquario", 0, 5), ...duo]), "peixe_austral", { x: 2, y: 3 });
    expect(duo.map((u) => hp(s2, u.id))).toEqual([2, 2]);
  });

  it("Peixes — regra quebrada: o Cordão divide dano, cura e escudo", () => {
    const s = run(
      board([hero("peixes", 2, 5), hero("corvo", 1, 4, { hp: 1 }), hero("lince", 3, 4, { hp: 1 }), foe("fragmento", 0, 0)]),
      "peixes",
      { x: 1, y: 4 },
      { x: 3, y: 4 },
    );
    const corvo = byId(s, "h:corvo")!;
    const lince = byId(s, "h:lince")!;
    expect([corvo.hp, lince.hp]).toEqual([3, 3]);
    expect(corvo.cord).toBe(lince.id);
    const ctx = ctxOf(s);
    damage(ctx, corvo, 4, { via: "pure" });
    expect([corvo.hp, lince.hp]).toEqual([1, 1]);
    heal(ctx, corvo, 4);
    expect([corvo.hp, lince.hp]).toEqual([3, 3]);
    addShield(ctx, lince, 2);
    expect([corvo.shield, lince.shield]).toEqual([1, 1]);
  });

  it("Peixes — Maré Viva cura 4 todos e refaz o Cordão", () => {
    const s = runUlt(
      board([
        hero("peixes", 2, 5, { ult: 4 }),
        hero("corvo", 0, 0, { hp: 1 }),
        hero("lince", 4, 0, { hp: 1 }),
        hero("lira", 2, 2, { hp: 1, cord: "h:corvo" }),
        foe("fragmento", 4, 3),
      ]),
      "peixes",
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    );
    expect(["h:corvo", "h:lince", "h:lira"].map((id) => hp(s, id))).toEqual([5, 5, 5]);
    expect(byId(s, "h:corvo")!.cord).toBe("h:lince");
    expect(byId(s, "h:lira")!.cord).toBeUndefined();
  });

  it("Cruzeiro do Sul — Cruz de Luz e Rumo Sul", () => {
    const s0 = board([hero("cruzeiro_do_sul", 2, 4), hero("corvo", 2, 3), hero("lince", 0, 0), foe("fragmento", 4, 0)]);
    const s = run(s0, "cruzeiro_do_sul", { x: 2, y: 4 });
    expect(["h:cruzeiro_do_sul", "h:corvo", "h:lince"].map((id) => byId(s, id)!.shield)).toEqual([2, 2, 0]);
    expect(moveBonus(s0, byId(s0, "h:corvo")!)).toBe(1);
    expect(moveBonus(s0, byId(s0, "h:lince")!)).toBe(0);
  });

  it("Cruzeiro do Sul — regra quebrada: a ultimate cancela todas as intenções", () => {
    const a = foe("fragmento", 2, 2);
    const b = foe("lente", 4, 0);
    const s = runUlt(
      board([hero("cruzeiro_do_sul", 0, 5, { ult: 5 }), hero("corvo", 2, 3), a, b], [
        { unitId: a.id, kind: "strike", dir: DOWN },
        { unitId: b.id, kind: "beam", dir: LEFT },
      ]),
      "cruzeiro_do_sul",
      { x: 0, y: 5 },
    );
    expect(s.intents).toHaveLength(0);
    expect(hp(enemyPhase(s), "h:corvo")).toBe(CORVO);
  });

  it("Dragão — regra quebrada: serpente de 3 casas; a cabeça anda e o corpo segue", () => {
    const s = battleWith("dragao");
    const dragon = byId(s, "h:dragao")!;
    expect(cells(dragon)).toEqual([
      { x: 1, y: 3 },
      { x: 1, y: 4 },
      { x: 1, y: 5 },
    ]);
    const moved = applyCommand(s, { type: "move", unitId: dragon.id, to: { x: 0, y: 3 } }).state;
    expect(cells(byId(moved, dragon.id)!)).toEqual([
      { x: 0, y: 3 },
      { x: 1, y: 3 },
      { x: 1, y: 4 },
    ]);
  });

  it("Dragão — anda como qualquer herói: o corpo não atrapalha, e depois vai atrás dele", () => {
    // Cabeça no canto, corpo pela borda e um inimigo do lado: ele passa por cima do próprio corpo.
    const s = board([hero("dragao", 0, 0, { body: [{ x: 0, y: 1 }, { x: 0, y: 2 }] }), foe("fragmento", 1, 0)]);
    const options = moveOptions(s, "h:dragao");
    for (const k of ["0,1", "0,2", "0,3", "1,1", "1,2"]) expect(options.has(k)).toBe(true);
    // Desce pelo corpo: o corpo dobra para trás dele.
    const down = applyCommand(s, { type: "move", unitId: "h:dragao", to: { x: 0, y: 2 } }).state;
    expect(cells(byId(down, "h:dragao")!)).toEqual([
      { x: 0, y: 2 },
      { x: 0, y: 1 },
      { x: 0, y: 0 },
    ]);
    expect(byId(down, "h:dragao")!.facing).toBe(DOWN);
    // Daí, para o lado: o corpo segue o rastro.
    const right = applyCommand(down, { type: "move", unitId: "h:dragao", to: { x: 1, y: 2 } }).state;
    expect(cells(byId(right, "h:dragao")!)).toEqual([
      { x: 1, y: 2 },
      { x: 0, y: 2 },
      { x: 0, y: 1 },
    ]);
    // Onde o rastro não cabe (só 1 casa atrás, no canto), o corpo se ajeita ao lado.
    const neck = applyCommand(s, { type: "move", unitId: "h:dragao", to: { x: 0, y: 1 } }).state;
    expect(cells(byId(neck, "h:dragao")!)).toEqual([
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
    // Preso, não anda.
    const rooted = board([hero("dragao", 0, 0, { body: [{ x: 0, y: 1 }, { x: 0, y: 2 }], rooted: 1 }), foe("fragmento", 1, 0)]);
    expect([...moveOptions(rooted, "h:dragao").keys()]).toEqual(["0,0"]);
  });

  it("Dragão — Escamas: só a cabeça sente o golpe inteiro; o raio para no corpo e fere 1", () => {
    const lente = foe("lente", 4, 3);
    const frag = foe("fragmento", 3, 4);
    const s = enemyPhase(
      board([hero("dragao", 2, 2, { body: [{ x: 2, y: 3 }, { x: 2, y: 4 }] }), hero("corvo", 0, 3), lente, frag], [
        { unitId: lente.id, kind: "beam", dir: LEFT },
        { unitId: frag.id, kind: "strike", dir: LEFT },
      ]),
    );
    expect(hp(s, "h:dragao")).toBe(HEROES.dragao.stats.hp - 2);
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });

  it("Dragão — Enrosco: sacode sem sair do lugar; quem encosta leva o ataque, quem fica na curva leva o dobro e fica preso", () => {
    const e = foe("fragmento", 2, 2);
    const f = foe("fragmento", 4, 3);
    const coiled = board([hero("dragao", 3, 2, { body: [{ x: 3, y: 3 }, { x: 2, y: 3 }] }), e, f]);
    expect(skillTargets(coiled, "h:dragao", "skill")).toEqual([{ x: 3, y: 2 }]);
    const s = run(coiled, "dragao", { x: 3, y: 2 });
    expect(cells(byId(s, "h:dragao")!)).toEqual([
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
    ]);
    expect(hp(s, e.id)).toBe(1);
    expect(byId(s, e.id)!.rooted).toBe(2);
    expect(hp(s, f.id)).toBe(3);
    expect(byId(s, f.id)!.rooted ?? 0).toBe(0);
    // Preso, aperta sem sair do lugar.
    const g = foe("fragmento", 2, 4);
    const stuck = board([hero("dragao", 1, 3, { body: [{ x: 1, y: 4 }, { x: 1, y: 5 }], rooted: 1 }), g]);
    expect(skillTargets(stuck, "h:dragao", "skill")).toEqual([{ x: 1, y: 3 }]);
    expect(hp(run(stuck, "dragao", { x: 1, y: 3 }), g.id)).toBe(3);
  });

  it("Dragão — quanto mais partes coladas, mais dano: 3 partes, o triplo; 4, o quádruplo", () => {
    // Abraçado por cima, pelos lados e por baixo: cabeça (1,2), corpo (1,1) (2,1) (3,1) (3,2) (3,3) (2,3).
    const ring = [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
    ];
    const squeezed = (body: { x: number; y: number }[]) => {
      const e = foe("fragmento", 2, 2, { hp: 20, maxHp: 20 });
      const s = run(board([hero("dragao", 1, 2, { body }), e]), "dragao", { x: 1, y: 2 });
      return { dealt: 20 - hp(s, e.id), rooted: byId(s, e.id)!.rooted ?? 0 };
    };
    const atk = HEROES.dragao.stats.atk;
    // Sem a última parte, (2,3): cabeça, (2,1) e (3,2) colados.
    expect(squeezed(ring.slice(0, 5))).toEqual({ dealt: atk * 3, rooted: 2 });
    expect(squeezed(ring)).toEqual({ dealt: atk * 4, rooted: 2 });
  });

  it("Dragão — Enrosco não anda: quem escolhe onde ele se enrosca é o jogador, ao andar", () => {
    const e = foe("fragmento", 3, 2);
    const s = board([hero("dragao", 1, 3, { body: [{ x: 1, y: 4 }, { x: 1, y: 5 }] }), e]);
    // Ninguém colado: sem Enrosco.
    expect(skillTargets(s, "h:dragao", "skill")).toEqual([]);
    const moved = applyCommand(s, { type: "move", unitId: "h:dragao", to: { x: 2, y: 2 } }).state;
    expect(skillTargets(moved, "h:dragao", "skill")).toEqual([{ x: 2, y: 2 }]);
    const after = run(moved, "dragao", { x: 2, y: 2 });
    expect(cells(byId(after, "h:dragao")!)).toEqual(cells(byId(moved, "h:dragao")!));
    expect(hp(after, e.id)).toBe(3);
  });

  it("Cassiopeia — Reflexo troca o Dragão: o corpo vai do mesmo jeito, ou se ajeita onde der", () => {
    const front = foe("fragmento", 2, 2); // na frente da cabeça: o corpo não pode ir reto
    const s = board([
      hero("cassiopeia", 1, 2),
      hero("dragao", 2, 3, { body: [{ x: 2, y: 4 }, { x: 2, y: 5 }] }),
      hero("corvo", 0, 0),
      foe("fragmento", 1, 0),
      foe("fragmento", 0, 1),
      front,
    ]);
    const partners = skillTargets(s, "h:cassiopeia", "skill", [{ x: 2, y: 3 }]);
    // Cabe do mesmo jeito.
    expect(partners).toContainEqual({ x: 0, y: 1 });
    // No canto fechado, não há lugar para o corpo.
    expect(partners).not.toContainEqual({ x: 0, y: 0 });
    // Na frente: o corpo se ajeita ao lado.
    expect(partners).toContainEqual({ x: 2, y: 2 });
    const after = run(s, "cassiopeia", { x: 2, y: 3 }, { x: 2, y: 2 });
    expect(cells(byId(after, "h:dragao")!)).toEqual([
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ]);
    expect(at(after, front.id)).toEqual({ x: 2, y: 3 });
  });

  it("Dragão — os outros heróis também trocam com ele, e o corpo se ajeita", () => {
    const dragon = () => hero("dragao", 2, 3, { body: [{ x: 2, y: 4 }, { x: 2, y: 5 }] });
    // Resgate do Golfinho: perto da borda de baixo, a cauda vira.
    const g = run(board([hero("golfinho", 4, 4), dragon(), foe("fragmento", 0, 0)]), "golfinho", { x: 2, y: 3 });
    expect(cells(byId(g, "h:dragao")!)).toEqual([
      { x: 4, y: 4 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ]);
    expect(at(g, "h:golfinho")).toEqual({ x: 2, y: 3 });
    // Astúcia da Raposa: encostada no corpo, troca com o Dragão (ela vai para a cabeça).
    const r = run(board([hero("raposa", 3, 4), dragon(), foe("fragmento", 0, 0)]), "raposa", { x: 2, y: 4 });
    expect(at(r, "h:raposa")).toEqual({ x: 2, y: 3 });
    expect(cells(byId(r, "h:dragao")!)).toEqual([
      { x: 3, y: 4 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
    ]);
    // Reencontro das Plêiades: o Dragão ferido vem para o lado dela, com o corpo junto.
    const p = runUlt(board([hero("pleiades", 0, 0, { ult: 4 }), hero("dragao", 2, 3, { body: [{ x: 2, y: 4 }, { x: 2, y: 5 }], hp: 3 }), foe("fragmento", 4, 0)]), "pleiades", { x: 0, y: 0 });
    expect(cells(byId(p, "h:dragao")!)).toEqual([
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ]);
  });

  it("Dragão — Thuban: a cabeça avança 2, a cauda fica, e o Dragão cresce 2 casas e aperta", () => {
    const e = foe("fragmento", 3, 3);
    const s = runUlt(board([hero("dragao", 2, 3, { body: [{ x: 2, y: 4 }, { x: 2, y: 5 }], ult: 4 }), e]), "dragao", { x: 3, y: 2 });
    expect(cells(byId(s, "h:dragao")!)).toEqual([
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 2, y: 4 },
      { x: 2, y: 5 },
    ]);
    expect(hp(s, e.id)).toBe(1);
    expect(byId(s, e.id)!.rooted).toBe(2);
    // Com 7 casas ele não cresce mais: a cabeça anda 2 e o corpo segue.
    const body = [
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 0, y: 3 },
      { x: 0, y: 4 },
      { x: 0, y: 5 },
      { x: 1, y: 5 },
    ];
    const t = runUlt(board([hero("dragao", 0, 0, { body, ult: 4 }), foe("fragmento", 4, 4)]), "dragao", { x: 2, y: 0 });
    expect(cells(byId(t, "h:dragao")!)).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 0, y: 3 },
      { x: 0, y: 4 },
    ]);
  });

  it("toda ★5/★6 tem habilidade e ultimate", () => {
    for (const id of Object.keys(HEROES) as HeroId[]) {
      if (HEROES[id].rarity < 5) continue;
      const u = hero(id, 0, 0);
      expect(skillLogic(u, "skill"), id).toBeDefined();
      expect(skillLogic(u, "ult"), id).toBeDefined();
    }
  });
});
