import { describe, expect, it } from "vitest";
import { HEROES } from "../../data/heroes";
import { DOWN, LEFT } from "../types";
import { applyCommand, skillTargets } from "./battle";
import { applyPoison, damage, push, type Ctx } from "./effects";
import { byId, isAdjacent, reachable } from "./grid";
import { armorOf, attackBonus, moveBonus, startPlayerTurn } from "./passives";
import { canDisplace, fieldsOf } from "./status";
import { at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";
import type { BattleState } from "./types";

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const run = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, skill(`h:${id}`, ...picks)).state;
const runUlt = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, ult(`h:${id}`, ...picks)).state;
const CORVO = HEROES.corvo.stats.hp;

/** ★5: habilidade, passiva e ultimate de cada um, como o ELENCO descreve. */
describe("★5 Supergigante", () => {
  it("Águia — Olhar de Altair acerta atrás de outras unidades; Altitude na fileira de trás", () => {
    const f = foe("fragmento", 2, 1);
    const s0 = board([hero("aguia", 2, 5), hero("lince", 2, 4), f]);
    expect(skillTargets(s0, "h:aguia", "skill")).toContainEqual({ x: 2, y: 1 });
    // 3 de ataque +1 da Altitude.
    expect(hp(run(s0, "aguia", { x: 2, y: 1 }), f.id)).toBe(1);
  });

  it("Águia — Rapina: larga o inimigo a até 3 casas; a queda fere o dobro do ataque", () => {
    const f = foe("fragmento", 2, 2, { hp: 9, maxHp: 9 });
    const s = runUlt(board([hero("aguia", 0, 5, { ult: 4 }), f]), "aguia", { x: 2, y: 2 }, { x: 4, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 4, y: 3 });
    // 2 × 3 de ataque.
    expect(hp(s, f.id)).toBe(3);
  });

  it("Andrômeda — Corrente puxa qualquer unidade e fere o inimigo com metade do ataque; Elos: ele fica preso", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("andromeda", 2, 5), f]), "andromeda", { x: 2, y: 1 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    expect(byId(s, f.id)!.rooted).toBe(2);
    // Metade do ataque dela (2), para cima.
    expect(hp(s, f.id)).toBe(4);
    const ally = run(board([hero("andromeda", 2, 5), hero("corvo", 0, 5), foe("fragmento", 4, 0)]), "andromeda", { x: 0, y: 5 });
    expect(at(ally, "h:corvo")).toEqual({ x: 1, y: 5 });
    expect(byId(ally, "h:corvo")!.rooted ?? 0).toBe(0);
    expect(hp(ally, "h:corvo")).toBe(CORVO);
  });

  it("Andrômeda — Galáxia Vizinha puxa quem está a 2 casas e fere os inimigos puxados; colisões +1", () => {
    const a = foe("fragmento", 4, 3);
    const b = foe("fragmento", 2, 1, { hp: 9, maxHp: 9 });
    const s = runUlt(board([hero("andromeda", 2, 3, { ult: 4 }), hero("corvo", 2, 2), a, b]), "andromeda", { x: 2, y: 3 });
    // Metade do ataque dela (2) em cada inimigo puxado.
    expect(at(s, a.id)).toEqual({ x: 3, y: 3 });
    expect(hp(s, a.id)).toBe(4);
    // O de cima ainda bate no Corvo: nele a colisão dói o ataque dela + 1; o Corvo não sente (sem fogo amigo).
    expect(at(s, b.id)).toEqual({ x: 2, y: 1 });
    expect(hp(s, b.id)).toBe(9 - 1 - 3);
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });

  it("Argo Navis — Embarque troca e dá 2 de escudo; Tripulação: +1 de armadura por colado", () => {
    const s = run(board([hero("argo_navis", 0, 5), hero("corvo", 3, 4), foe("fragmento", 4, 0)]), "argo_navis", { x: 3, y: 4 });
    expect(at(s, "h:argo_navis")).toEqual({ x: 3, y: 4 });
    expect(at(s, "h:corvo")).toEqual({ x: 0, y: 5 });
    expect(byId(s, "h:corvo")!.shield).toBe(2);
    const crew = board([hero("argo_navis", 2, 4), hero("corvo", 1, 4), hero("lince", 3, 4), hero("lira", 2, 5)]);
    expect(armorOf(crew, byId(crew, "h:argo_navis")!)).toBe(2);
  });

  it("Argo Navis — Rumo ao Velocino: anda com os colados e empurra os inimigos", () => {
    const f = foe("fragmento", 2, 2);
    const s = runUlt(board([hero("argo_navis", 2, 4, { ult: 4 }), hero("lince", 1, 4), f]), "argo_navis", { x: 2, y: 1 });
    expect(at(s, "h:argo_navis")).toEqual({ x: 2, y: 1 });
    expect(at(s, "h:lince")).toEqual({ x: 1, y: 1 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
  });

  it("Baleia — Tragada puxa até 3 e fere com metade do ataque; Mira: armadura 2 nas ímpares, +1 de dano nas pares", () => {
    const f = foe("fragmento", 2, 2);
    const s0 = board([hero("baleia", 2, 5), f]);
    const pulled = run(s0, "baleia", { x: 2, y: 2 });
    expect(at(pulled, f.id)).toEqual({ x: 2, y: 4 });
    expect(hp(pulled, f.id)).toBe(4);
    // A metade arredonda para cima: com 3 de ataque, 2.
    const g = foe("fragmento", 2, 2);
    expect(hp(run(board([hero("baleia", 2, 5, { atk: 3 }), g]), "baleia", { x: 2, y: 2 }), g.id)).toBe(3);
    expect(armorOf(s0, byId(s0, "h:baleia")!)).toBe(2);
    const even = { ...s0, turn: 2 };
    expect(armorOf(even, byId(even, "h:baleia")!)).toBe(1);
    expect(attackBonus(even, byId(even, "h:baleia")!, byId(even, f.id)!)).toBe(1);
  });

  it("Baleia — Rabanada empurra 2 a fileira inteira, aliados inclusive; só o inimigo sente a colisão", () => {
    const f = foe("fragmento", 1, 3);
    const s = runUlt(board([hero("baleia", 2, 3, { ult: 4 }), hero("corvo", 3, 3), f]), "baleia", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 0, y: 3 });
    // No inimigo, a colisão dói o ataque dela (2) + 1; o aliado não sente (sem fogo amigo).
    expect(hp(s, f.id)).toBe(2);
    expect(at(s, "h:corvo")).toEqual({ x: 4, y: 3 });
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });

  it("Boieiro — Cajado puxa, fere com metade do ataque e provoca; Arcturo: escudo por inimigo que o mira", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("boieiro", 2, 5), f], [{ unitId: f.id, kind: "strike", dir: LEFT }]), "boieiro", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 4 });
    expect(hp(s, f.id)).toBe(4);
    expect(s.intents[0]!.dir).toBe(DOWN);
    const ctx = ctxOf(s);
    startPlayerTurn(ctx);
    expect(byId(s, "h:boieiro")!.shield).toBe(1);
  });

  it("Boieiro — Pastoreio empurra todos os inimigos 1 casa na direção escolhida", () => {
    const a = foe("fragmento", 2, 2);
    const b = foe("fragmento", 2, 1);
    const s = runUlt(board([hero("boieiro", 0, 5, { ult: 4 }), a, b]), "boieiro", { x: 0, y: 4 });
    expect(at(s, b.id)).toEqual({ x: 2, y: 0 });
    expect(at(s, a.id)).toEqual({ x: 2, y: 1 });
  });

  it("Cão Maior — Mordida: +2 em quem já levou dano na rodada; Faro: +1 de movimento por ferido", () => {
    const fresh = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    expect(hp(run(board([hero("cao_maior", 2, 4), fresh]), "cao_maior", { x: 2, y: 3 }), fresh.id)).toBe(6);
    const hurt = foe("fragmento", 2, 3, { hp: 9, maxHp: 10, hurtTurn: 1 });
    const s0 = board([hero("cao_maior", 2, 4), hurt]);
    expect(hp(run(s0, "cao_maior", { x: 2, y: 3 }), hurt.id)).toBe(4);
    expect(moveBonus(s0, byId(s0, "h:cao_maior")!)).toBe(1);
  });

  it("Cão Maior — Sirius atordoa e empurra os inimigos a até 2; quem bate leva o ataque dele", () => {
    const a = foe("fragmento", 2, 2);
    const b = foe("fragmento", 4, 3);
    const s = runUlt(board([hero("cao_maior", 2, 3, { ult: 4 }), a, b]), "cao_maior", { x: 2, y: 3 });
    expect(at(s, a.id)).toEqual({ x: 2, y: 1 });
    expect(hp(s, a.id)).toBe(5);
    // Bate na borda: 3 de ataque.
    expect(hp(s, b.id)).toBe(2);
    expect(byId(s, a.id)!.stunned).toBeGreaterThan(0);
    expect(byId(s, b.id)!.stunned).toBeGreaterThan(0);
  });

  it("Cefeu — Cetro: +1 por casa além da primeira; Cefeida alterna Brilho e Sombra", () => {
    const f = foe("fragmento", 2, 1, { hp: 9, maxHp: 9 });
    // 3 + 1 (Brilho, rodada ímpar) + 3 (distância 4).
    expect(hp(run(board([hero("cefeu", 2, 5), f]), "cefeu", { x: 2, y: 1 }), f.id)).toBe(2);
    const far = (turn: number) => ({ ...board([hero("cefeu", 2, 5), foe("fragmento", 2, 0)]), turn });
    expect(skillTargets(far(1), "h:cefeu", "skill")).toHaveLength(0);
    expect(skillTargets(far(2), "h:cefeu", "skill")).toHaveLength(1);
  });

  it("Cefeu — Régua do Universo empurra 2 a linha e a coluna dele", () => {
    const up = foe("fragmento", 2, 1);
    const side = foe("fragmento", 1, 3);
    const off = foe("fragmento", 4, 0);
    const s = runUlt(board([hero("cefeu", 2, 3, { ult: 4 }), up, side, off]), "cefeu", { x: 2, y: 3 });
    expect(at(s, up.id)).toEqual({ x: 2, y: 0 });
    // Bate na borda: a colisão dói o ataque dele (3).
    expect(hp(s, up.id)).toBe(2);
    expect(at(s, side.id)).toEqual({ x: 0, y: 3 });
    expect(at(s, off.id)).toEqual({ x: 4, y: 0 });
  });

  it("Centauro — Lança Dupla acerta duas casas; Ponteiros: aliado alinhado causa +1", () => {
    const a = foe("fragmento", 2, 3);
    const b = foe("fragmento", 2, 2);
    const s0 = board([hero("centauro", 2, 4), hero("corvo", 0, 4), a, b]);
    const s = run(s0, "centauro", { x: 2, y: 3 });
    expect(hp(s, a.id)).toBe(2);
    expect(hp(s, b.id)).toBe(2);
    expect(attackBonus(s0, byId(s0, "h:corvo")!, a)).toBe(1);
  });

  it("Centauro — Patas Dianteiras fere e empurra 2 a frente e as diagonais", () => {
    const units = [foe("fragmento", 2, 3), foe("fragmento", 1, 3), foe("fragmento", 3, 3)];
    const s = runUlt(board([hero("centauro", 2, 4, { ult: 4 }), ...units]), "centauro", { x: 2, y: 3 });
    expect(units.map((u) => at(s, u.id))).toEqual([
      { x: 2, y: 1 },
      { x: 1, y: 1 },
      { x: 3, y: 1 },
    ]);
    expect(units.map((u) => hp(s, u.id))).toEqual([2, 2, 2]);
  });

  it("Ema — Bicada Larga alcança a segunda casa; Pernas Longas: +2 sem inimigo colado", () => {
    const f = foe("fragmento", 2, 2);
    const s0 = board([hero("ema", 2, 4), f]);
    expect(hp(run(s0, "ema", { x: 2, y: 3 }), f.id)).toBe(2);
    expect(moveBonus(s0, byId(s0, "h:ema")!)).toBe(2);
    const close = board([hero("ema", 2, 4), foe("fragmento", 2, 3)]);
    expect(moveBonus(close, byId(close, "h:ema")!)).toBe(0);
  });

  it("Ema — Pisada fere e atordoa os inimigos colados e empurra todos os colados", () => {
    const f = foe("fragmento", 2, 2);
    const s = runUlt(board([hero("ema", 2, 3, { ult: 4 }), hero("corvo", 1, 3), f]), "ema", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(byId(s, f.id)!.stunned).toBeGreaterThan(0);
    expect(hp(s, f.id)).toBe(2);
    expect(at(s, "h:corvo")).toEqual({ x: 0, y: 3 });
    expect(hp(s, "h:corvo")).toBe(CORVO);
    expect(byId(s, "h:corvo")!.stunned ?? 0).toBe(0);
  });

  it("Fênix — Labareda fere os vizinhos do alvo; Cinzas explode ao cair", () => {
    const t = foe("fragmento", 2, 1);
    const l = foe("fragmento", 1, 1);
    const r = foe("fragmento", 3, 1);
    const s = run(board([hero("fenix", 2, 5), t, l, r]), "fenix", { x: 2, y: 1 });
    expect(hp(s, t.id)).toBe(2);
    expect(hp(s, l.id)).toBe(4);
    expect(hp(s, r.id)).toBe(4);
    const f = foe("fragmento", 2, 3);
    const s1 = board([hero("fenix", 2, 4), hero("corvo", 1, 4, { hp: 1 }), f]);
    damage(ctxOf(s1), byId(s1, "h:fenix")!, 99, { via: "pure" });
    expect(hp(s1, f.id)).toBe(2);
    expect(hp(s1, "h:corvo")).toBe(3);
  });

  it("Fênix — Voo de Fogo: o ataque dela em cada inimigo da linha e troca com o último", () => {
    const a = foe("fragmento", 2, 4);
    const b = foe("fragmento", 2, 2);
    const s = runUlt(board([hero("fenix", 2, 5, { ult: 4 }), a, b]), "fenix", { x: 2, y: 2 });
    expect(hp(s, a.id)).toBe(2);
    expect(hp(s, b.id)).toBe(2);
    expect(at(s, "h:fenix")).toEqual({ x: 2, y: 2 });
    expect(at(s, b.id)).toEqual({ x: 2, y: 5 });
  });

  it("Hércules — Clava empurra 2; Trabalhos: +1 de ataque por abate", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const s = run(board([hero("hercules", 2, 4), f]), "hercules", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
    expect(hp(s, f.id)).toBe(6);
    const k = run(board([hero("hercules", 2, 4), foe("fragmento", 2, 3, { hp: 3 }), foe("fragmento", 0, 0)]), "hercules", { x: 2, y: 3 });
    expect(byId(k, "h:hercules")!.atk).toBe(4);
  });

  it("Hércules — Segura o Céu arremessa até o Eclipse, que cai atordoado", () => {
    const f = foe("fragmento", 2, 3);
    const s = runUlt(board([hero("hercules", 2, 4, { ult: 4 }), f]), "hercules", { x: 2, y: 3 }, { x: 2, y: 0 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    expect(byId(s, f.id)!.stunned).toBeGreaterThan(0);
    const boss = foe("eclipse", 2, 2);
    const b0 = board([hero("hercules", 2, 4, { ult: 4 }), boss]);
    expect(skillTargets(b0, "h:hercules", "ult")).toContainEqual({ x: 2, y: 3 });
    const b = runUlt(b0, "hercules", { x: 2, y: 3 }, { x: 1, y: 0 });
    expect(at(b, boss.id)).toEqual({ x: 1, y: 0 });
  });

  it("Hidra — Constrição prende; Cabeças: golpe de 3 ou mais dá +1 de ataque", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("hidra", 2, 4), f]), "hidra", { x: 2, y: 3 });
    expect(byId(s, f.id)!.rooted).toBe(2);
    expect(hp(s, f.id)).toBe(3);
    const s1 = board([hero("hidra", 2, 4), foe("fragmento", 0, 0)]);
    damage(ctxOf(s1), byId(s1, "h:hidra")!, 4, { via: "pure" });
    expect(byId(s1, "h:hidra")!.atk).toBe(3);
  });

  it("Hidra — Pântano de Lerna fere e prende os inimigos no 3×3", () => {
    const a = foe("fragmento", 1, 2);
    const b = foe("fragmento", 3, 4);
    const far = foe("fragmento", 0, 0);
    const s = runUlt(board([hero("hidra", 2, 3, { ult: 4 }), a, b, far]), "hidra", { x: 2, y: 3 });
    expect(byId(s, a.id)!.rooted).toBe(2);
    expect(byId(s, b.id)!.rooted).toBe(2);
    // O ataque dela (2) em quem está no pântano.
    expect([hp(s, a.id), hp(s, b.id), hp(s, far.id)]).toEqual([3, 3, 5]);
    expect(byId(s, far.id)!.rooted ?? 0).toBe(0);
  });

  it("Homem Velho — Bastão empurra para qualquer lado e fere com metade do ataque; Verão: escudo no mais ferido", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("homem_velho", 2, 5), f]), "homem_velho", { x: 2, y: 3 }, { x: 1, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 1, y: 3 });
    expect(hp(s, f.id)).toBe(4);
    const s1 = board([hero("homem_velho", 2, 5), hero("corvo", 0, 5, { hp: 2 }), hero("lince", 4, 5, { hp: 10 }), foe("fragmento", 0, 0)]);
    startPlayerTurn(ctxOf(s1));
    expect(byId(s1, "h:corvo")!.shield).toBe(1);
    expect(byId(s1, "h:lince")!.shield).toBe(0);
  });

  it("Homem Velho — Chegada das Chuvas espelha uma fileira e fere os inimigos que trocam de lado", () => {
    const f = foe("fragmento", 0, 1);
    const s = runUlt(board([hero("homem_velho", 2, 5, { ult: 4 }), hero("corvo", 3, 1), f]), "homem_velho", { x: 2, y: 1 });
    expect(at(s, f.id)).toEqual({ x: 4, y: 1 });
    expect(at(s, "h:corvo")).toEqual({ x: 1, y: 1 });
    expect(hp(s, f.id)).toBe(3);
    expect(hp(s, "h:corvo")).toBe(CORVO);
  });

  it("Ofiúco — Antídoto cura e limpa; Serpentário: veneno de aliado dura +1", () => {
    const s = run(
      board([hero("ofiuco", 2, 5), hero("corvo", 2, 3, { hp: 1, rooted: 2, marked: 2, stunned: 2 }), foe("fragmento", 0, 0)]),
      "ofiuco",
      { x: 2, y: 3 },
    );
    const corvo = byId(s, "h:corvo")!;
    expect(corvo.hp).toBe(4);
    expect([corvo.rooted ?? 0, corvo.marked ?? 0, corvo.stunned ?? 0]).toEqual([0, 0, 0]);
    const f = foe("fragmento", 2, 3);
    const v = run(board([hero("escorpiao", 2, 4), hero("ofiuco", 0, 5), f]), "escorpiao", { x: 2, y: 3 });
    expect(byId(v, f.id)!.poison).toBe(3);
  });

  it("Ofiúco — Bastão de Asclépio cura os aliados e envenena os inimigos da linha", () => {
    const f = foe("fragmento", 2, 1);
    const s = runUlt(board([hero("ofiuco", 2, 5, { ult: 4 }), hero("corvo", 2, 3, { hp: 1 }), f]), "ofiuco", { x: 2, y: 4 });
    expect(hp(s, "h:corvo")).toBe(4);
    expect(byId(s, f.id)!.poison).toBe(3);
  });

  it("Pégaso — Hipocrene: quem termina o turno na fonte cura 3; Galope Alado dobra", () => {
    const s0 = board([hero("pegaso", 2, 5), hero("corvo", 1, 3, { hp: 1 }), foe("fragmento", 4, 0)]);
    const s1 = run(s0, "pegaso", { x: 1, y: 4 });
    expect(fieldsOf(s1, "fonte")).toHaveLength(1);
    const s2 = applyCommand(s1, { type: "move", unitId: "h:corvo", to: { x: 1, y: 4 } }).state;
    const s3 = applyCommand(s2, { type: "endTurn" }).state;
    expect(hp(s3, "h:corvo")).toBe(4);
    const galope = run(board([hero("pegaso", 2, 5, { walked: 3 }), foe("fragmento", 4, 0)]), "pegaso", { x: 1, y: 4 });
    expect(fieldsOf(galope, "fonte")[0]!.power).toBe(6);
  });

  it("Pégaso — Grande Quadrado cura 4 os aliados e empurra os inimigos para fora", () => {
    const f = foe("fragmento", 2, 2);
    const s = runUlt(board([hero("pegaso", 2, 4, { ult: 4 }), hero("corvo", 1, 3, { hp: 1 }), f]), "pegaso", { x: 1, y: 2 });
    expect(hp(s, "h:corvo")).toBe(5);
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
  });

  it("Perseu — Harpe dobra contra preso; Sandálias Aladas passam por cima", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9, rooted: 2 });
    expect(hp(run(board([hero("perseu", 2, 4), f]), "perseu", { x: 2, y: 3 }), f.id)).toBe(3);
    const s = board([hero("perseu", 0, 5), foe("fragmento", 0, 4), hero("lince", 1, 5)]);
    expect(reachable(s, byId(s, "h:perseu")!, 2).has("0,3")).toBe(true);
  });

  it("Perseu — Cabeça da Medusa fere e petrifica a linha até a borda", () => {
    const a = foe("fragmento", 2, 3);
    const b = foe("fragmento", 2, 0);
    const off = foe("fragmento", 1, 1);
    const s = runUlt(board([hero("perseu", 2, 5, { ult: 4 }), a, b, off]), "perseu", { x: 2, y: 4 });
    for (const e of [a, b]) {
      expect(hp(s, e.id)).toBe(2);
      expect(byId(s, e.id)!.stunned).toBeGreaterThan(0);
      expect(byId(s, e.id)!.rooted).toBe(2);
    }
    expect(byId(s, off.id)!.stunned ?? 0).toBe(0);
  });

  it("Plêiades — Aglomerado cura os aliados a até 2; Irmandade dá escudo a quem está inteiro", () => {
    const s = run(
      board([hero("pleiades", 2, 5), hero("corvo", 2, 4, { hp: 1 }), hero("lince", 1, 5), hero("lira", 0, 0, { hp: 1 }), foe("fragmento", 4, 0)]),
      "pleiades",
      { x: 2, y: 5 },
    );
    expect(hp(s, "h:corvo")).toBe(3);
    expect(byId(s, "h:lince")!.shield).toBe(1);
    expect(hp(s, "h:lira")).toBe(1);
  });

  it("Plêiades — Reencontro traz aliados para o lado dela e cura 3", () => {
    const s = runUlt(
      board([hero("pleiades", 2, 5, { ult: 4 }), hero("corvo", 0, 0, { hp: 1 }), hero("lince", 4, 0), foe("fragmento", 4, 3)]),
      "pleiades",
      { x: 2, y: 5 },
    );
    const pleiades = byId(s, "h:pleiades")!;
    expect(isAdjacent(byId(s, "h:corvo")!, pleiades)).toBe(true);
    expect(isAdjacent(byId(s, "h:lince")!, pleiades)).toBe(true);
    expect(hp(s, "h:corvo")).toBe(4);
    expect(byId(s, "h:lince")!.shield).toBe(1);
  });

  it("Ursa Maior — Patada empurra e dá 2 de escudo; Hibernação uma vez com 30%", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("ursa_maior", 2, 4), f]), "ursa_maior", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
    expect(byId(s, "h:ursa_maior")!.shield).toBe(2);
    const s1 = board([hero("ursa_maior", 2, 4), foe("fragmento", 0, 0)]);
    const ursa = byId(s1, "h:ursa_maior")!;
    damage(ctxOf(s1), ursa, 12, { via: "pure" });
    expect(ursa.shield).toBe(3);
    // Uma vez só: outro golpe abaixo de 30% não dá escudo de novo.
    damage(ctxOf(s1), ursa, 1, { via: "pure" });
    expect(ursa.shield).toBe(3);
  });

  it("Ursa Maior — Grande Carro anda empurrando a fila de inimigos e fere cada um uma vez", () => {
    const a = foe("fragmento", 2, 4);
    const b = foe("fragmento", 2, 3);
    const s = runUlt(board([hero("ursa_maior", 2, 5, { ult: 4 }), a, b]), "ursa_maior", { x: 2, y: 2 });
    expect(at(s, "h:ursa_maior")).toEqual({ x: 2, y: 2 });
    expect(at(s, a.id)).toEqual({ x: 2, y: 1 });
    expect(at(s, b.id)).toEqual({ x: 2, y: 0 });
    expect([hp(s, a.id), hp(s, b.id)]).toEqual([3, 3]);
  });

  it("Ursa Menor — Norte cura e ancora; Polo Fixo protege ela e os colados", () => {
    const s = run(board([hero("ursa_menor", 2, 5), hero("corvo", 2, 3, { hp: 1 }), foe("fragmento", 0, 0)]), "ursa_menor", { x: 2, y: 3 });
    expect(hp(s, "h:corvo")).toBe(4);
    expect(canDisplace(s, byId(s, "h:corvo")!)).toBe(false);
    const p = board([hero("ursa_menor", 2, 5), hero("lince", 1, 5), hero("lira", 0, 0), foe("fragmento", 4, 0)]);
    expect(canDisplace(p, byId(p, "h:ursa_menor")!)).toBe(false);
    expect(canDisplace(p, byId(p, "h:lince")!)).toBe(false);
    expect(canDisplace(p, byId(p, "h:lira")!)).toBe(true);
  });

  it("Ursa Menor — Eixo do Céu: por 1 rodada ninguém é deslocado, e os aliados curam 3", () => {
    const f = foe("fragmento", 2, 2);
    const s = runUlt(board([hero("ursa_menor", 2, 5, { ult: 4 }), hero("corvo", 0, 0, { hp: 1 }), f]), "ursa_menor", { x: 2, y: 5 });
    expect(hp(s, "h:corvo")).toBe(4);
    push(ctxOf(s), byId(s, f.id)!, LEFT);
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
    const next = enemyPhase(s);
    expect(fieldsOf(next, "eixo")).toHaveLength(0);
    expect(canDisplace(next, byId(next, f.id)!)).toBe(true);
  });
});

it("Serpentário vale para qualquer veneno aplicado por aliado", () => {
  const f = foe("fragmento", 2, 2);
  const s = board([hero("ofiuco", 0, 5), hero("serpente", 4, 5), f]);
  applyPoison(ctxOf(s), byId(s, f.id)!, 1, byId(s, "h:serpente"));
  expect(byId(s, f.id)!.poison).toBe(2);
});
