import { describe, expect, it } from "vitest";
import { HEROES } from "../../data/heroes";
import { DOWN, LEFT, UP, type Pos } from "../types";
import { applyCommand, skillTargets } from "./battle";
import { damage, push, type Ctx } from "./effects";
import { byId, reachable } from "./grid";
import { afterDamage, armorOf, attackBonus, endPlayerTurn, moveBonus, onKill, startPlayerTurn, targetable } from "./passives";
import { fieldsOf } from "./status";
import { at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";
import type { BattleEvent, BattleState, Unit } from "./types";

/** Poderes de Despertar das ★5 (o 4º, que barateia a ultimate, fica em awakenings.test.ts). */

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const procs = (events: BattleEvent[]) => events.flatMap((e) => (e.t === "awaken" ? [e.level] : []));
const play = (s: BattleState, id: string, ...picks: Pos[]) => applyCommand(s, skill(`h:${id}`, ...picks));
const playUlt = (s: BattleState, id: string, ...picks: Pos[]) => applyCommand(s, ult(`h:${id}`, ...picks));
/** Inimigo de 20 de HP, para contar o dano sem que ele caia. */
const tank = (x: number, y: number, extra: Partial<Unit> = {}) => foe("fragmento", x, y, { hp: 20, maxHp: 20, ...extra });

describe("Águia", () => {
  it("Okab, Almizan e Altair: o Olhar fere a linha inteira, +1 de longe, e marca", () => {
    const near = tank(2, 3);
    const far = tank(2, 1);
    const { state: s, events } = play(board([hero("aguia", 2, 5, { awakening: 6 }), near, far]), "aguia", { x: 2, y: 1 });
    // 3 de ataque +1 da Altitude; o de longe (4 casas) leva +1 do Okab.
    expect(hp(s, near.id)).toBe(16);
    expect(hp(s, far.id)).toBe(15);
    expect(byId(s, near.id)!.marked).toBe(2);
    expect(procs(events)).toEqual(expect.arrayContaining([1, 3, 6]));
  });

  it("Tarazed: a Rapina larga a até 4 casas e a queda fere +2", () => {
    const f = tank(0, 0);
    const s0 = board([hero("aguia", 4, 5, { ult: 3, awakening: 5 }), f]);
    expect(skillTargets(s0, "h:aguia", "ult", [{ x: 0, y: 0 }])).toContainEqual({ x: 0, y: 4 });
    const s = playUlt(s0, "aguia", { x: 0, y: 0 }, { x: 0, y: 4 }).state;
    // 2 × 3 de ataque + 2.
    expect(hp(s, f.id)).toBe(12);
  });

  it("Alshain: na fileira de trás, começa o turno com 1 de escudo", () => {
    const s = board([hero("aguia", 2, 5, { awakening: 2 }), tank(0, 0)]);
    startPlayerTurn(ctxOf(s));
    expect(byId(s, "h:aguia")!.shield).toBe(1);
  });
});

describe("Andrômeda", () => {
  it("Almach e Correntes do Mar: o puxado leva +1 por casa e, preso, +1 de tudo", () => {
    const f = tank(2, 1);
    const s = play(board([hero("andromeda", 2, 5, { awakening: 6 }), f]), "andromeda", { x: 2, y: 1 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    // Metade do ataque (1) e 3 casas arrastadas, cada golpe +1 por estar preso.
    expect(hp(s, f.id)).toBe(20 - (1 + 1) - (3 + 1));
  });

  it("Mirach: aliado puxado pela Corrente ganha 2 de escudo", () => {
    const s = play(board([hero("andromeda", 2, 5, { awakening: 3 }), hero("corvo", 0, 5), tank(4, 0)]), "andromeda", { x: 0, y: 5 }).state;
    expect(byId(s, "h:corvo")!.shield).toBe(2);
  });

  it("Alpheratz: a Galáxia puxa quem está a 3 casas e prende os inimigos", () => {
    const f = tank(2, 0);
    const s = playUlt(board([hero("andromeda", 2, 3, { ult: 3, awakening: 5 }), f]), "andromeda", { x: 2, y: 3 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(byId(s, f.id)!.rooted).toBe(2);
  });
});

describe("Argo Navis", () => {
  it("Regor e Naos: o Rumo anda 4, a proa fere 2 e a tripulação ganha escudo", () => {
    const f = tank(2, 3);
    const s0 = board([hero("argo_navis", 2, 5, { ult: 3, awakening: 5 }), hero("corvo", 1, 5), f]);
    expect(skillTargets(s0, "h:argo_navis", "ult")).toContainEqual({ x: 2, y: 1 });
    const s = playUlt(s0, "argo_navis", { x: 2, y: 2 }).state;
    expect(at(s, "h:argo_navis")).toEqual({ x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(hp(s, f.id)).toBe(18);
    expect(byId(s, "h:argo_navis")!.shield).toBe(1);
    expect(byId(s, "h:corvo")!.shield).toBe(1);
  });

  it("Canopus: aliados colados na Argo ganham +1 de armadura", () => {
    const units = (awakening: number) => [hero("argo_navis", 2, 4, { awakening }), hero("corvo", 1, 4)];
    expect(armorOf(board(units(5)), byId(board(units(5)), "h:corvo")!)).toBe(0);
    const s = board(units(6));
    expect(armorOf(s, byId(s, "h:corvo")!)).toBe(1);
  });
});

describe("Baleia", () => {
  it("Diphda e Dheneb: a Tragada morde e dá 2 de escudo", () => {
    const f = tank(2, 2);
    const s = play(board([hero("baleia", 2, 5, { awakening: 3 }), f]), "baleia", { x: 2, y: 2 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    expect(hp(s, f.id)).toBe(18);
    expect(byId(s, "h:baleia")!.shield).toBe(2);
  });

  it("Kaffaljidhma: a Rabanada empurra também a coluna", () => {
    const f = tank(2, 2);
    const s = playUlt(board([hero("baleia", 2, 4, { ult: 3, awakening: 5 }), f]), "baleia", { x: 2, y: 4 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
  });

  it("Mira: armadura 2 e +1 de dano em toda rodada", () => {
    const f = tank(0, 0);
    const odd = board([hero("baleia", 2, 4, { awakening: 6 }), f]);
    const even = { ...board([hero("baleia", 2, 4, { awakening: 6 }), f]), turn: 2 };
    expect(attackBonus(odd, byId(odd, "h:baleia")!, f)).toBe(1);
    expect(armorOf(even, byId(even, "h:baleia")!)).toBe(2);
  });
});

describe("Boieiro", () => {
  it("Muphrid e Seginus: o Cajado bate e vira o rebanho todo para ele", () => {
    const f = tank(2, 2);
    const g = tank(3, 4);
    const s0 = board([hero("boieiro", 2, 5, { awakening: 3 }), f, g], [
      { unitId: f.id, kind: "strike", dir: UP },
      { unitId: g.id, kind: "strike", dir: UP },
    ]);
    const { state: s, events } = play(s0, "boieiro", { x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    expect(hp(s, f.id)).toBe(18);
    const taunted = events.flatMap((e) => (e.t === "taunt" ? [e.id] : []));
    expect(taunted).toEqual(expect.arrayContaining([f.id, g.id]));
  });

  it("Arcturus: aliado colado ganha 1 de escudo por inimigo que o mira", () => {
    const f = tank(1, 3);
    const s = board([hero("boieiro", 2, 4, { awakening: 6 }), hero("corvo", 1, 4), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    startPlayerTurn(ctxOf(s));
    expect(byId(s, "h:corvo")!.shield).toBe(1);
    expect(byId(s, "h:boieiro")!.shield).toBe(0);
  });
});

describe("Cão Maior", () => {
  it("Wezen e Adhara: Mordida +3 contra envenenado", () => {
    const f = tank(2, 3, { poison: 2 });
    const s = play(board([hero("cao_maior", 2, 4, { awakening: 3 }), f]), "cao_maior", { x: 2, y: 3 }).state;
    expect(hp(s, f.id)).toBe(14);
  });

  it("Sirius: abate com a Mordida devolve a ação e 2 de movimento, uma vez por turno", () => {
    const a = foe("fragmento", 2, 3, { hp: 1 });
    const b = foe("fragmento", 1, 4, { hp: 1 });
    const c = tank(3, 4);
    const first = play(board([hero("cao_maior", 2, 4, { awakening: 6 }), a, b, c]), "cao_maior", { x: 2, y: 3 });
    expect(byId(first.state, "h:cao_maior")!.acted).toBe(false);
    expect(byId(first.state, "h:cao_maior")!.mp).toBe(2);
    expect(procs(first.events)).toContain(6);
    const second = play(first.state, "cao_maior", { x: 1, y: 4 }).state;
    expect(byId(second, "h:cao_maior")!.acted).toBe(true);
  });
});

describe("Cefeu", () => {
  it("Kabalfird e Alfirk: o Cetro passa por cima do aliado e empurra de longe", () => {
    const f = tank(2, 2);
    const s0 = board([hero("cefeu", 2, 5, { awakening: 3 }), hero("corvo", 2, 4), f]);
    expect(skillTargets(s0, "h:cefeu", "skill")).toContainEqual({ x: 2, y: 2 });
    const s = play(s0, "cefeu", { x: 2, y: 2 }).state;
    // 3 de ataque, +2 pela distância, +1 do Brilho (rodada ímpar).
    expect(hp(s, f.id)).toBe(14);
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
  });

  it("Alderamin: o Cetro alcança até a borda", () => {
    const wide = (awakening: number) => ({ ...board([hero("cefeu", 0, 0, { awakening }), tank(7, 0)]), w: 8 });
    expect(skillTargets(wide(5), "h:cefeu", "skill")).toEqual([]);
    expect(skillTargets(wide(6), "h:cefeu", "skill")).toContainEqual({ x: 7, y: 0 });
  });

  it("The Garnet Star: a Régua fere 2 quem empurra", () => {
    const f = tank(2, 2);
    const s = playUlt(board([hero("cefeu", 2, 4, { ult: 3, awakening: 5 }), f]), "cefeu", { x: 2, y: 4 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    // 2 da Estrela Granada + 1 do Brilho (rodada ímpar).
    expect(hp(s, f.id)).toBe(17);
  });
});

describe("Centauro", () => {
  it("Menkent e Muhlifain: a Lança alcança 3 casas e empurra o mais distante", () => {
    const a = tank(2, 4);
    const b = tank(2, 2);
    const s = play(board([hero("centauro", 2, 5, { awakening: 2 }), a, b]), "centauro", { x: 2, y: 4 }).state;
    expect(hp(s, a.id)).toBe(17);
    expect(hp(s, b.id)).toBe(17);
    expect(at(s, b.id)).toEqual({ x: 2, y: 1 });
  });

  it("Alnair e Rigil Kentaurus: Ponteiros +2, também para ele mesmo", () => {
    const f = tank(0, 0);
    const s = board([hero("centauro", 2, 4, { awakening: 6 }), hero("corvo", 2, 1), f]);
    expect(attackBonus(s, byId(s, "h:corvo")!, f)).toBe(2);
    expect(attackBonus(s, byId(s, "h:centauro")!, f)).toBe(2);
    const plain = board([hero("centauro", 2, 4), hero("corvo", 2, 1), f]);
    expect(attackBonus(plain, byId(plain, "h:centauro")!, f)).toBe(0);
  });
});

describe("Ema", () => {
  it("Sargas: atacar não encerra o movimento", () => {
    const f = tank(2, 2);
    let s = board([hero("ema", 2, 5, { awakening: 3 }), f]);
    s = applyCommand(s, { type: "move", unitId: "h:ema", to: { x: 2, y: 3 } }).state;
    s = play(s, "ema", { x: 2, y: 2 }).state;
    expect(byId(s, "h:ema")!.mp).toBe(2);
  });

  it("Hadar e Atria: depois de 3 casas a Bicada fere o dobro e empurra", () => {
    const f = tank(3, 2);
    let s = board([hero("ema", 0, 4, { awakening: 6 }), f]);
    s = applyCommand(s, { type: "move", unitId: "h:ema", to: { x: 3, y: 4 } }).state;
    const { state, events } = play(s, "ema", { x: 3, y: 3 });
    expect(hp(state, f.id)).toBe(14);
    expect(at(state, f.id)).toEqual({ x: 3, y: 1 });
    expect(procs(events)).toEqual(expect.arrayContaining([2, 6]));
  });

  it("Choo: Pernas Longas dão +3", () => {
    const s = board([hero("ema", 2, 5, { awakening: 1 }), tank(0, 0)]);
    expect(moveBonus(s, byId(s, "h:ema")!)).toBe(3);
  });
});

describe("Fênix", () => {
  it("Wurren e β Phe: brasas de 2 nos vizinhos e o alvo queima", () => {
    const f = tank(2, 1);
    const g = tank(3, 1);
    const s = play(board([hero("fenix", 2, 5, { awakening: 3 }), f, g]), "fenix", { x: 2, y: 1 }).state;
    expect(hp(s, g.id)).toBe(18);
    expect(byId(s, f.id)!.poison).toBe(2);
  });

  it("Ankaa: renasce uma vez com metade do HP e solta as Cinzas (γ Phe: 4)", () => {
    const f = tank(2, 3);
    const s = board([hero("fenix", 2, 4, { awakening: 6, hp: 2 }), f]);
    const fenix = byId(s, "h:fenix")!;
    damage(ctxOf(s), fenix, 5, { source: f });
    expect(fenix.hp).toBe(Math.ceil(HEROES.fenix.stats.hp / 2));
    expect(hp(s, f.id)).toBe(16);
    damage(ctxOf(s), fenix, 20, { source: f, via: "pure" });
    expect(fenix.hp).toBe(0);
  });
});

describe("Hércules", () => {
  it("Semideus e Sarin: a Clava pega todos os colados e cada um voa 2 para longe", () => {
    const up = tank(2, 2);
    const left = tank(1, 3);
    const right = tank(3, 3);
    const s = play(board([hero("hercules", 2, 3, { awakening: 6 }), up, left, right]), "hercules", { x: 2, y: 2 }).state;
    expect(at(s, up.id)).toEqual({ x: 2, y: 0 });
    expect(hp(s, up.id)).toBe(17);
    // Os dos lados batem na borda depois de 1 casa: colisão 1 + 1 do Sarin.
    expect(at(s, left.id)).toEqual({ x: 0, y: 3 });
    expect(hp(s, left.id)).toBe(15);
    expect(hp(s, right.id)).toBe(15);
  });

  it("Rutilicus e Rasalgethi: escudo a cada abate e Trabalhos até +5", () => {
    const s = board([hero("hercules", 2, 3, { awakening: 3, stacks: 3, atk: 6 }), tank(0, 0)]);
    const herc = byId(s, "h:hercules")!;
    onKill(ctxOf(s), herc, foe("fragmento", 4, 4));
    expect(herc.shield).toBe(2);
    expect(herc.atk).toBe(7);
    expect(herc.stacks).toBe(4);
  });

  it("Kornephoros: os inimigos colados onde o arremessado cai levam o ataque do Hércules", () => {
    const f = tank(2, 2);
    const near = tank(0, 1);
    const s = playUlt(board([hero("hercules", 2, 3, { ult: 3, awakening: 5 }), f, near]), "hercules", { x: 2, y: 2 }, { x: 0, y: 2 }).state;
    // O arremessado leva o dobro do ataque (3); o vizinho de onde ele cai, o ataque.
    expect(hp(s, f.id)).toBe(14);
    expect(hp(s, near.id)).toBe(17);
  });
});

describe("Hidra", () => {
  it("Alphard e Ukdah: com 2 Cabeças, a Constrição pega mais dois e envenena", () => {
    const a = tank(2, 2);
    const b = tank(1, 3);
    const c = tank(3, 3);
    const s = play(board([hero("hidra", 2, 3, { awakening: 6, stacks: 2 }), a, b, c]), "hidra", { x: 2, y: 2 }).state;
    for (const e of [a, b, c]) {
      expect(hp(s, e.id)).toBe(18);
      expect(byId(s, e.id)!.rooted).toBe(2);
      expect(byId(s, e.id)!.poison).toBe(2);
    }
  });

  it("Minchir: as Cabeças contam golpes de 2", () => {
    const s = board([hero("hidra", 2, 3, { awakening: 3 }), tank(0, 0)]);
    const hidra = byId(s, "h:hidra")!;
    afterDamage(ctxOf(s), hidra, undefined, 2, "melee");
    expect(hidra.atk).toBe(HEROES.hidra.stats.atk + 1);
  });

  it("Zhang: cura 2 no início do turno", () => {
    const s = board([hero("hidra", 2, 3, { awakening: 2, hp: 10 }), tank(0, 0)]);
    startPlayerTurn(ctxOf(s));
    expect(hp(s, "h:hidra")).toBe(12);
  });
});

describe("Homem Velho", () => {
  it("Rigel e Alcyone: o Verão dá 2 de escudo a todos os feridos", () => {
    const s = board([hero("homem_velho", 2, 5, { awakening: 6 }), hero("corvo", 0, 5, { hp: 3 }), hero("lince", 4, 5, { hp: 2 }), tank(0, 0)]);
    startPlayerTurn(ctxOf(s));
    expect(byId(s, "h:corvo")!.shield).toBe(2);
    expect(byId(s, "h:lince")!.shield).toBe(2);
    expect(byId(s, "h:homem_velho")!.shield).toBe(0);
  });

  it("Aldebaran: o Bastão fere +2", () => {
    const f = tank(2, 2);
    const s = play(board([hero("homem_velho", 2, 4, { awakening: 3 }), f]), "homem_velho", { x: 2, y: 2 }, { x: 1, y: 2 }).state;
    expect(at(s, f.id)).toEqual({ x: 1, y: 2 });
    // Metade do ataque (1) + 2, num golpe só.
    expect(hp(s, f.id)).toBe(17);
  });
});

describe("Ofiúco", () => {
  it("Rasalhague: a cura envenena os inimigos colados no curado", () => {
    const f = tank(1, 2);
    const s = play(board([hero("ofiuco", 2, 5, { awakening: 6 }), hero("corvo", 1, 3, { hp: 2 }), f]), "ofiuco", { x: 1, y: 3 }).state;
    // Cebalrai: cura 4; Sabik: 1 de escudo.
    expect(hp(s, "h:corvo")).toBe(6);
    expect(byId(s, "h:corvo")!.shield).toBe(1);
    expect(byId(s, f.id)!.poison).toBeGreaterThan(0);
  });

  it("Yed Posterior: o veneno nos inimigos fere 3", () => {
    const f = tank(0, 0, { poison: 1 });
    const s = enemyPhase(board([hero("ofiuco", 4, 5, { awakening: 3 }), f]));
    expect(hp(s, f.id)).toBe(17);
  });
});

describe("Pégaso", () => {
  it("Enif: voa por cima dos inimigos", () => {
    const s = board([hero("pegaso", 2, 5, { awakening: 6 }), tank(2, 4), tank(1, 4), tank(3, 4)]);
    const pegaso = byId(s, "h:pegaso")!;
    expect(reachable(s, pegaso, 3).has("2,3")).toBe(true);
    const plain = board([hero("pegaso", 2, 5), tank(2, 4), tank(1, 4), tank(3, 4)]);
    expect(reachable(plain, byId(plain, "h:pegaso")!, 3).has("2,3")).toBe(false);
  });

  it("Homam e Matar: a fonte dura 3 rodadas e dá escudo", () => {
    const s = play(board([hero("pegaso", 2, 5, { awakening: 2 }), hero("corvo", 0, 5, { hp: 3 }), tank(4, 0)]), "pegaso", { x: 1, y: 5 }).state;
    expect(fieldsOf(s, "fonte")[0]!.turns).toBe(3);
    const corvo = byId(s, "h:corvo")!;
    corvo.x = 1;
    endPlayerTurn(ctxOf(s));
    expect(corvo.shield).toBe(1);
  });
});

describe("Perseu", () => {
  it("Mirfak: se abater com a Harpe, some até a próxima rodada", () => {
    const f = foe("fragmento", 2, 3, { hp: 1 });
    const s0 = board([hero("perseu", 2, 4, { awakening: 6 }), f, tank(0, 0)]);
    const s = play(s0, "perseu", { x: 2, y: 3 }).state;
    expect(targetable(s, byId(s, "h:perseu")!)).toBe(false);
    const next = enemyPhase(s);
    expect(targetable(next, byId(next, "h:perseu")!)).toBe(true);
  });

  it("Miram e Gorgonea Secunda: dobra contra marcado e prende", () => {
    const f = tank(2, 3, { marked: 2 });
    const s = play(board([hero("perseu", 2, 4, { awakening: 3 }), f]), "perseu", { x: 2, y: 3 }).state;
    // 3 dobrado +1 do Marcado.
    expect(hp(s, f.id)).toBe(13);
    expect(byId(s, f.id)!.rooted).toBe(2);
  });

  it("Algol: a Medusa petrifica também para trás", () => {
    const front = tank(2, 1);
    const back = tank(2, 5);
    const s = playUlt(board([hero("perseu", 2, 3, { ult: 3, awakening: 5 }), front, back]), "perseu", { x: 2, y: 2 }).state;
    expect(byId(s, back.id)!.rooted).toBe(2);
    expect(byId(s, front.id)!.rooted).toBe(2);
  });
});

describe("Plêiades", () => {
  it("Alcyone e Electra: toda cura dá 2 de escudo", () => {
    const s = play(board([hero("pleiades", 2, 5, { awakening: 6 }), hero("corvo", 0, 5, { hp: 3 }), tank(4, 0)]), "pleiades", { x: 2, y: 5 }).state;
    // Taygeta: alcança 3 casas (o Corvo está a 2). Maia: cura 3.
    expect(hp(s, "h:corvo")).toBe(6);
    expect(byId(s, "h:corvo")!.shield).toBe(2);
  });
});

describe("Ursa Maior", () => {
  it("Dubhe: o escudo dela protege primeiro os aliados colados", () => {
    const f = tank(0, 0);
    const s = board([hero("ursa_maior", 2, 4, { awakening: 6, shield: 3 }), hero("corvo", 1, 4), f]);
    damage(ctxOf(s), byId(s, "h:corvo")!, 2, { source: f });
    expect(byId(s, "h:ursa_maior")!.shield).toBe(1);
    expect(hp(s, "h:corvo")).toBe(HEROES.corvo.stats.hp);
  });

  it("Megrez e Phecda: Patada empurra 2 e dá 3 de escudo", () => {
    const f = tank(2, 3);
    const s = play(board([hero("ursa_maior", 2, 4, { awakening: 2 }), f]), "ursa_maior", { x: 2, y: 3 }).state;
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(byId(s, "h:ursa_maior")!.shield).toBe(3);
  });
});

describe("Ursa Menor", () => {
  it("Polaris: inimigos não deslocam nenhum aliado; heróis ainda deslocam", () => {
    const f = tank(4, 4);
    const s = board([hero("ursa_menor", 0, 0, { awakening: 6 }), hero("corvo", 3, 4), f]);
    const corvo = byId(s, "h:corvo")!;
    expect(push(ctxOf(s), corvo, LEFT, { source: f }).moved).toBe(0);
    expect(push(ctxOf(s), corvo, LEFT, { source: byId(s, "h:ursa_menor")! }).moved).toBe(1);
  });

  it("Circitores: o Eixo do Céu enfraquece os inimigos", () => {
    const f = tank(0, 0);
    const s = playUlt(board([hero("ursa_menor", 2, 4, { ult: 3, awakening: 5 }), f]), "ursa_menor", { x: 2, y: 4 }).state;
    expect(byId(s, f.id)!.weak).toBe(1);
  });
});
