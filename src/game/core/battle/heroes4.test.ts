import { describe, expect, it } from "vitest";
import { DOWN, LEFT, RIGHT, UP } from "../types";
import { applyCommand, moveOptions, skillTargets } from "./battle";
import { damage, type Ctx } from "./effects";
import { intentCells } from "./enemyAi";
import { byId, reachable } from "./grid";
import { armorOf, moveBonus } from "./passives";
import { canDisplace } from "./status";
import { at, board, enemyPhase, foe, hero, hp, skill } from "./testkit";
import type { BattleState } from "./types";

const ctxOf = (s: BattleState): Ctx => ({ s, events: [] });
const run = (s: BattleState, id: string, ...picks: { x: number; y: number }[]) => applyCommand(s, skill(`h:${id}`, ...picks)).state;

/** ★4: cada habilidade resolve como o ELENCO descreve; passivas condicionais testadas onde dá. */
describe("★4 Gigante", () => {
  it("Altar — Oferenda: perde 2 de HP e cura 4 um aliado a até 3", () => {
    const s = run(board([hero("altar", 2, 4), hero("corvo", 2, 2, { hp: 2 }), foe("fragmento", 0, 0)]), "altar", { x: 2, y: 2 });
    expect(hp(s, "h:altar")).toBe(7);
    expect(hp(s, "h:corvo")).toBe(6);
  });

  it("Altar — Fumaça Sagrada: sem andar, os colados começam o turno com 1 de escudo", () => {
    const s = enemyPhase(board([hero("altar", 0, 5), hero("corvo", 1, 5), foe("fragmento", 4, 0)]));
    expect(byId(s, "h:corvo")!.shield).toBe(1);
  });

  it("Anta do Norte — Pisada Firme empurra os colados; Couro Grosso dá armadura 2", () => {
    const a = foe("fragmento", 2, 3);
    const b = foe("fragmento", 1, 4);
    const s0 = board([hero("anta_do_norte", 2, 4), a, b]);
    expect(armorOf(s0, byId(s0, "h:anta_do_norte")!)).toBe(2);
    const s = run(s0, "anta_do_norte", { x: 2, y: 4 });
    expect(at(s, a.id)).toEqual({ x: 2, y: 2 });
    expect(at(s, b.id)).toEqual({ x: 0, y: 4 });
  });

  it("Ave-do-Paraíso — Canto cura os colados; Sem Pés: nunca é deslocada", () => {
    const s0 = board([hero("ave_do_paraiso", 2, 4), hero("corvo", 2, 3, { hp: 1 }), hero("lince", 1, 4, { hp: 1 }), foe("fragmento", 0, 0)]);
    const s = run(s0, "ave_do_paraiso", { x: 2, y: 4 });
    expect(hp(s, "h:corvo")).toBe(3);
    expect(hp(s, "h:lince")).toBe(3);
    expect(canDisplace(s, byId(s, "h:ave_do_paraiso")!)).toBe(false);
  });

  it("Buril — Entalhe marca; Precisão: contra marcado, ignora escudo", () => {
    const f = foe("fragmento", 2, 3, { shield: 5 });
    const s1 = run(board([hero("buril", 2, 4), f]), "buril", { x: 2, y: 3 });
    expect(byId(s1, f.id)!.shield).toBe(2);
    expect(byId(s1, f.id)!.marked).toBe(2);
    const s2 = run({ ...s1, units: s1.units.map((u) => (u.id === "h:buril" ? { ...u, acted: false } : u)) }, "buril", { x: 2, y: 3 });
    expect(byId(s2, f.id)!.shield).toBe(2);
    expect(hp(s2, f.id)).toBe(5 - 4);
  });

  it("Bússola — Rumo vira o inimigo e a mira; Agulha: ele fica marcado", () => {
    const a = foe("fragmento", 2, 1);
    const b = foe("fragmento", 3, 1);
    const s0 = board([hero("bussola", 2, 3), a, b], [{ unitId: a.id, kind: "strike", dir: DOWN }]);
    const s = run(s0, "bussola", { x: 2, y: 1 }, { x: 3, y: 1 });
    expect(s.intents[0]!.dir).toBe(RIGHT);
    expect(byId(s, a.id)!.marked).toBeGreaterThan(0);
    // O golpe virado cai no aliado dele, que não sente (sem fogo amigo).
    const after = enemyPhase(s);
    expect(hp(after, b.id)).toBe(5);
  });

  it("Cabeleira de Berenice — Mecha cura 3; Promessa: depois de uma queda, +2", () => {
    const s0 = board([hero("cabeleira_de_berenice", 2, 4), hero("corvo", 2, 2, { hp: 1 }), hero("lince", 0, 5, { hp: 1 }), foe("fragmento", 4, 0)]);
    expect(hp(run(s0, "cabeleira_de_berenice", { x: 2, y: 2 }), "h:corvo")).toBe(4);
    const ctx = ctxOf(s0);
    damage(ctx, byId(s0, "h:lince")!, 10, { via: "pure" });
    expect(hp(run(s0, "cabeleira_de_berenice", { x: 2, y: 2 }), "h:corvo")).toBe(6);
  });

  it("Cães de Caça — Matilha: +1 com outro aliado colado no alvo; Coleira com o Boieiro", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    expect(hp(run(board([hero("caes_de_caca", 2, 4), f]), "caes_de_caca", { x: 2, y: 3 }), f.id)).toBe(6);
    expect(hp(run(board([hero("caes_de_caca", 2, 4), hero("lince", 1, 3), f]), "caes_de_caca", { x: 2, y: 3 }), f.id)).toBe(5);
  });

  it("Camaleão — Língua puxa 2 casas; Camuflagem: sem agir, some da mira", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("camaleao", 2, 3), f]), "camaleao", { x: 2, y: 0 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
    const idle = applyCommand(board([hero("camaleao", 2, 3), foe("fragmento", 2, 0)]), { type: "endTurn" }).state;
    expect(byId(idle, "h:camaleao")!.hidden).toBe(true);
  });

  it("Cão Menor — Cão de Guarda: escudo e provoca; Procyon: +2 de movimento no 1º turno", () => {
    const f = foe("fragmento", 1, 4);
    const s = run(board([hero("cao_menor", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: UP }]), "cao_menor", { x: 2, y: 4 });
    expect(byId(s, "h:cao_menor")!.shield).toBe(2);
    expect(s.intents[0]!.dir).toBe(RIGHT);
    expect(moveBonus(s, byId(s, "h:cao_menor")!)).toBe(2);
  });

  it("Cavalo Menor — Coice: se o alvo bater, +1 de movimento", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("cavalo_menor", 2, 2), f]), "cavalo_menor", { x: 2, y: 1 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    const t = run(board([hero("cavalo_menor", 2, 1), foe("fragmento", 2, 0)]), "cavalo_menor", { x: 2, y: 0 });
    expect(byId(t, "h:cavalo_menor")!.mp).toBe(1);
  });

  it("Cérbero — Três Cabeças golpeia frente e lados; Portão: inimigo para ao chegar colado", () => {
    const a = foe("fragmento", 2, 3);
    const b = foe("fragmento", 1, 4);
    const c = foe("fragmento", 3, 4);
    const s = run(board([hero("cerbero", 2, 4), a, b, c]), "cerbero", { x: 2, y: 3 });
    for (const e of [a, b, c]) expect(hp(s, e.id)).toBe(3);
    const walker = foe("fragmento", 0, 0);
    const g = board([hero("cerbero", 1, 1), walker]);
    const paths = reachable(g, byId(g, walker.id)!, 3);
    expect(paths.has("0,1")).toBe(true);
    expect(paths.has("0,3")).toBe(false);
  });

  it("Cocheiro — Biga: anda até 3 em linha e golpeia ao lado de onde para", () => {
    const f = foe("fragmento", 3, 1);
    const s0 = board([hero("cocheiro", 2, 4), f]);
    const s = run(s0, "cocheiro", { x: 2, y: 1 }, { x: 3, y: 1 });
    expect(at(s, "h:cocheiro")).toEqual({ x: 2, y: 1 });
    expect(hp(s, f.id)).toBe(2);
  });

  it("Compasso — Volta: gira o colado para a próxima casa no sentido horário", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("compasso", 2, 4), f]), "compasso", { x: 2, y: 3 });
    expect(at(s, f.id)).toEqual({ x: 3, y: 3 });
  });

  it("Coroa Austral — Grinalda: 1 de escudo nela e nos colados", () => {
    const s = run(board([hero("coroa_austral", 2, 4), hero("corvo", 2, 3), foe("fragmento", 0, 0)]), "coroa_austral", { x: 2, y: 4 });
    expect(byId(s, "h:coroa_austral")!.shield).toBe(1);
    expect(byId(s, "h:corvo")!.shield).toBe(1);
  });

  it("Coroa Boreal — Coroação: 3 de escudo; Gemma: +1 de dano enquanto durar", () => {
    const f = foe("fragmento", 2, 1, { hp: 9, maxHp: 9 });
    const s1 = run(board([hero("coroa_boreal", 2, 4), hero("corvo", 2, 2), f]), "coroa_boreal", { x: 2, y: 2 });
    expect(byId(s1, "h:corvo")!.shield).toBe(3);
    expect(hp(run(s1, "corvo", { x: 2, y: 1 }), f.id)).toBe(9 - 3 - 1 - 2);
  });

  it("Coruja — Olhos na Noite: tiro até 4 que marca", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("coruja", 2, 4), f]), "coruja", { x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(2);
    expect(byId(s, f.id)!.markedBy).toBe("h:coruja");
  });

  it("Dourado — Escama Reluzente: ricocheteia na borda uma vez", () => {
    const f = foe("fragmento", 0, 0);
    const s0 = board([hero("dourado", 2, 5), f]);
    // Para cima até a borda (2,0), vira para a esquerda e acerta (0,0).
    expect(skillTargets(s0, "h:dourado", "skill")).toContainEqual({ x: 0, y: 0 });
    expect(hp(run(s0, "dourado", { x: 0, y: 0 }), f.id)).toBe(2);
  });

  it("Erídano — Correnteza leva 2 casas; Achernar: contra a borda, +1", () => {
    const f = foe("fragmento", 1, 2);
    const s = run(board([hero("eridano", 2, 4), f]), "eridano", { x: 1, y: 2 }, { x: 0, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 0, y: 2 });
    expect(hp(s, f.id)).toBe(5 - 2);
  });

  it("Escultor — Molde ergue um bloco que barra o laser; Lapidar fere ao quebrar", () => {
    const l = foe("lente", 2, 0);
    const s = run(board([hero("escultor", 2, 4), l], [{ unitId: l.id, kind: "beam", dir: DOWN }]), "escultor", { x: 2, y: 3 });
    const block = s.units.find((u) => u.kind === "bloco")!;
    expect(block).toMatchObject({ side: "neutral", hp: 3, x: 2, y: 3 });
    expect(intentCells(s, s.intents[0]!).at(-1)).toEqual({ x: 2, y: 3 });
    const f = foe("fragmento", 1, 3);
    const t = board([...s.units, f]);
    damage(ctxOf(t), byId(t, block.id)!, 5);
    expect(hp(t, f.id)).toBe(4);
  });

  it("Esquadro — Ângulo Reto: empurra de lado; batendo, atordoa", () => {
    const f = foe("fragmento", 2, 3);
    const s0 = board([hero("esquadro", 2, 4), f, foe("fragmento", 3, 3)], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    expect(skillTargets(s0, "h:esquadro", "skill", [{ x: 2, y: 3 }])).toEqual(expect.arrayContaining([{ x: 3, y: 3 }, { x: 1, y: 3 }]));
    const s = run(s0, "esquadro", { x: 2, y: 3 }, { x: 3, y: 3 });
    expect(byId(s, f.id)!.stunned).toBe(1);
    expect(s.intents.some((i) => i.unitId === f.id)).toBe(false);
  });

  it("Fornalha — Brasa: 2 no alvo (+1 sem andar) e 1 nos vizinhos", () => {
    const a = foe("fragmento", 2, 1);
    const b = foe("fragmento", 3, 1);
    const s = run(board([hero("fornalha", 2, 4), a, b]), "fornalha", { x: 2, y: 1 });
    expect(hp(s, a.id)).toBe(2);
    expect(hp(s, b.id)).toBe(4);
  });

  it("Gato — Arranhão +2 depois de andar 3; Sete Vidas segura em 1", () => {
    const f = foe("fragmento", 2, 0, { hp: 9, maxHp: 9 });
    let s = applyCommand(board([hero("gato", 2, 4), f]), { type: "move", unitId: "h:gato", to: { x: 2, y: 1 } }).state;
    s = run(s, "gato", { x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(4);
    const t = board([hero("gato", 2, 4), foe("fragmento", 0, 0)]);
    damage(ctxOf(t), byId(t, "h:gato")!, 99);
    expect(hp(t, "h:gato")).toBe(1);
  });

  it("Girafa — Vista do Alto: acerta atrás de outras unidades", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("girafa", 2, 4), hero("lince", 2, 3), f]), "girafa", { x: 2, y: 1 });
    expect(hp(s, f.id)).toBe(5 - 4);
  });

  it("Golfinho — Resgate troca, cura 2 e dá +1 de movimento", () => {
    const s = run(board([hero("golfinho", 2, 4), hero("corvo", 2, 1, { hp: 1 }), foe("fragmento", 0, 0)]), "golfinho", { x: 2, y: 1 });
    expect(at(s, "h:golfinho")).toEqual({ x: 2, y: 1 });
    expect(hp(s, "h:corvo")).toBe(3);
    expect(byId(s, "h:golfinho")!.mp).toBe(1);
  });

  it("Grou — Dança: troca com o colado e os dois curam 2", () => {
    const s = run(board([hero("grou", 2, 4, { hp: 1 }), hero("corvo", 2, 3, { hp: 1 }), foe("fragmento", 0, 0)]), "grou", { x: 2, y: 3 });
    expect(at(s, "h:grou")).toEqual({ x: 2, y: 3 });
    expect([hp(s, "h:grou"), hp(s, "h:corvo")]).toEqual([3, 3]);
  });

  it("Hidra Macho — Picada marca; Frio do Sul: +1 contra marcado", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9, marked: 1 });
    const s = run(board([hero("hidra_macho", 2, 4), f]), "hidra_macho", { x: 2, y: 3 });
    expect(hp(s, f.id)).toBe(9 - 3 - 1 - 1);
    expect(byId(s, f.id)!.marked).toBe(2);
  });

  it("Índio — Rastreio: +2 se o alvo andou nesta rodada", () => {
    const f = foe("fragmento", 2, 0, { hp: 9, maxHp: 9, movedTurn: 1 });
    expect(hp(run(board([hero("indio", 2, 5), f]), "indio", { x: 2, y: 0 }), f.id)).toBe(4);
  });

  it("Lagarto — Rabo de Pedra; Cauda Solta ignora o primeiro golpe colado", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("lagarto", 2, 4), f]), "lagarto", { x: 2, y: 3 });
    expect(byId(s, "h:lagarto")!.shield).toBe(2);
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
    const t = board([hero("lagarto", 2, 4), foe("fragmento", 2, 3)], []);
    const ctx = ctxOf(t);
    const enemy = t.units[1]!;
    damage(ctx, byId(t, "h:lagarto")!, 3, { source: enemy });
    expect(hp(t, "h:lagarto")).toBe(15);
    damage(ctx, byId(t, "h:lagarto")!, 3, { source: enemy });
    expect(hp(t, "h:lagarto")).toBe(13);
  });

  it("Leão Menor — Patinha: +1 contra marcado", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9, marked: 2 });
    expect(hp(run(board([hero("leao_menor", 2, 4), f]), "leao_menor", { x: 2, y: 3 }), f.id)).toBe(9 - 5);
  });

  it("Lobo — Caça em Bando: +1 por outro aliado colado no alvo", () => {
    const f = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const s = run(board([hero("lobo", 2, 4), hero("lince", 1, 3), hero("corvo", 3, 3), f]), "lobo", { x: 2, y: 3 });
    expect(hp(s, f.id)).toBe(9 - 5);
  });

  it("Máquina Pneumática — Vácuo puxa os vizinhos da casa; Pressão: +1 em quem bate", () => {
    const a = foe("fragmento", 2, 1);
    const b = foe("fragmento", 2, 3);
    const s = run(board([hero("maquina_pneumatica", 2, 5), a, b]), "maquina_pneumatica", { x: 2, y: 2 });
    expect(at(s, a.id)).toEqual({ x: 2, y: 2 });
    expect(at(s, b.id)).toEqual({ x: 2, y: 3 });
    expect(hp(s, b.id)).toBe(5 - 2);
  });

  it("Mesa — Rochedo: escudo e fixa; Toalha de Nuvens protege quem está atrás do raio", () => {
    const l = foe("lente", 2, 0);
    const s = run(board([hero("mesa", 2, 3), hero("corvo", 2, 4), l], [{ unitId: l.id, kind: "beam", dir: DOWN }]), "mesa", { x: 2, y: 3 });
    expect(byId(s, "h:mesa")).toMatchObject({ shield: 3, anchored: true });
    expect(canDisplace(s, byId(s, "h:mesa")!)).toBe(false);
    expect(hp(enemyPhase(s), "h:corvo")).toBe(10);
  });

  it("Microscópio — Ampliar marca; Lâmina de Vidro: aliados ignoram o escudo do marcado", () => {
    const f = foe("fragmento", 2, 0, { shield: 4 });
    const s1 = run(board([hero("microscopio", 2, 4), hero("corvo", 2, 1), f, foe("fragmento", 3, 0)]), "microscopio", { x: 2, y: 0 });
    const s2 = run(s1, "corvo", { x: 2, y: 0 });
    expect(byId(s2, f.id)!.shield).toBe(4);
    expect(hp(s2, f.id)).toBe(5 - 4);
  });

  it("Nuvens de Magalhães — Névoa: raio inimigo de dentro da área só alcança 2", () => {
    const l = foe("lente", 2, 0);
    const s = run(board([hero("nuvens_de_magalhaes", 2, 3), l], [{ unitId: l.id, kind: "beam", dir: DOWN }]), "nuvens_de_magalhaes", { x: 2, y: 0 });
    expect(intentCells(s, s.intents[0]!)).toHaveLength(2);
  });

  it("Oitante — Navegação: um aliado anda 2 de graça", () => {
    const s = run(board([hero("oitante", 2, 4), hero("corvo", 0, 4), foe("fragmento", 4, 0)]), "oitante", { x: 0, y: 4 }, { x: 0, y: 3 });
    expect(at(s, "h:corvo")).toEqual({ x: 0, y: 2 });
    expect(byId(s, "h:corvo")!.mp).toBe(4);
  });

  it("Pavão — Leque provoca até 2 casas; Olhos de Argos marca quem o mira", () => {
    const f = foe("fragmento", 2, 2);
    const s = run(board([hero("pavao", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: LEFT }]), "pavao", { x: 2, y: 4 });
    expect(s.intents[0]!.dir).toBe(DOWN);
    expect(byId(s, "h:pavao")!.shield).toBe(2);
    // Golpe a 2 casas cai na do meio; mirar o Pavão exige estar colado ou no laser.
    const l = foe("lente", 2, 0);
    const t = applyCommand(board([hero("pavao", 2, 4), l], [{ unitId: l.id, kind: "beam", dir: DOWN }]), { type: "move", unitId: "h:pavao", to: { x: 2, y: 5 } }).state;
    expect(byId(t, l.id)!.marked).toBe(2);
  });

  it("Peixe Austral — Bolha: tiro em linha que empurra", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("peixe_austral", 2, 5), f]), "peixe_austral", { x: 2, y: 1 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(2);
  });

  it("Peixe Voador — Voo Raso salta e golpeia o seguinte; Escape foge 1 casa", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("peixe_voador", 2, 4), hero("lince", 2, 3), f]), "peixe_voador", { x: 2, y: 2 });
    expect(at(s, "h:peixe_voador")).toEqual({ x: 2, y: 2 });
    expect(hp(s, f.id)).toBe(2);
    const g = foe("fragmento", 2, 3);
    const t = board([hero("peixe_voador", 2, 4), g]);
    damage(ctxOf(t), byId(t, "h:peixe_voador")!, 1, { source: byId(t, g.id) });
    expect(at(t, "h:peixe_voador")).toEqual({ x: 2, y: 5 });
  });

  it("Pintor — Tela: o próximo inimigo que entra fica preso e leva 2", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("pintor", 2, 3), f]), "pintor", { x: 2, y: 1 });
    expect(s.fields?.[0]?.kind).toBe("tela");
    const after = enemyPhase(s);
    const trapped = byId(after, f.id)!;
    expect(trapped.rooted ?? 0).toBeGreaterThan(0);
    expect(trapped.hp).toBe(3);
  });

  it("Popa — Arpão: acerta até 4 e puxa 1", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("popa", 2, 4), f]), "popa", { x: 2, y: 0 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 1 });
  });

  it("Quadrante Mural — Quadrântidas: 1 em até 3 casas; Parede: na borda, +1", () => {
    const [a, b, c] = [foe("fragmento", 0, 3), foe("fragmento", 2, 3), foe("fragmento", 4, 3)];
    const s = run(board([hero("quadrante_mural", 2, 5), a, b, c]), "quadrante_mural", { x: 0, y: 3 }, { x: 2, y: 3 }, { x: 4, y: 3 });
    for (const e of [a, b, c]) expect(hp(s, e.id)).toBe(3);
  });

  it("Quilha — Casco: 2 de escudo e empurra 1", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("quilha", 2, 4), f]), "quilha", { x: 2, y: 3 });
    expect(byId(s, "h:quilha")!.shield).toBe(2);
    expect(at(s, f.id)).toEqual({ x: 2, y: 2 });
  });

  it("Relógio — Atraso: o inimigo ataca por último e causa −1", () => {
    const a = foe("fragmento", 2, 1);
    const b = foe("fragmento", 0, 0);
    const s = run(
      board([hero("relogio", 2, 3), a, b], [
        { unitId: a.id, kind: "strike", dir: DOWN },
        { unitId: b.id, kind: "strike", dir: DOWN },
      ]),
      "relogio",
      { x: 2, y: 1 },
    );
    expect(s.intents.map((i) => i.unitId)).toEqual([b.id, a.id]);
    expect(byId(s, a.id)!.weak).toBe(1);
  });

  it("Retículo — Mira Fina: fora de linha, +1 em marcado", () => {
    const f = foe("fragmento", 3, 2, { marked: 2, hp: 9, maxHp: 9 });
    const s = run(board([hero("reticulo", 2, 4), f]), "reticulo", { x: 3, y: 2 });
    expect(hp(s, f.id)).toBe(9 - 5);
  });

  it("Saco de Carvão — Breu para tiros; Arrependimento: +1 contra Eclipsados", () => {
    const f = foe("fragmento", 2, 0);
    const s = run(board([hero("saco_de_carvao", 1, 4), hero("flecha", 2, 4), f]), "saco_de_carvao", { x: 2, y: 2 });
    expect(skillTargets(s, "h:flecha", "skill")).toEqual([]);
    const g = foe("fragmento", 2, 3, { hp: 9, maxHp: 9 });
    const t = board([hero("saco_de_carvao", 2, 4), g]);
    damage(ctxOf(t), byId(t, g.id)!, 1, { source: byId(t, "h:saco_de_carvao") });
    expect(hp(t, g.id)).toBe(7);
  });

  it("Serpente — Bote envenena por 1 rodada; Muda de Pele se livra no início do turno", () => {
    const f = foe("fragmento", 2, 3);
    const s = run(board([hero("serpente", 2, 4), f]), "serpente", { x: 2, y: 3 });
    expect(byId(s, f.id)!.poison).toBe(1);
    const t = enemyPhase(board([hero("serpente", 0, 5, { rooted: 3 }), foe("fragmento", 4, 0)]));
    expect(byId(t, "h:serpente")).toMatchObject({ rooted: 0, shield: 1 });
  });

  it("Sextante — Triangulação: inimigo alinhado a um aliado; Olho Nu: +1", () => {
    const f = foe("fragmento", 4, 1);
    const s0 = board([hero("sextante", 0, 5), hero("lince", 4, 4), f]);
    expect(skillTargets(s0, "h:sextante", "skill")).toEqual([{ x: 4, y: 1 }]);
    expect(hp(run(s0, "sextante", { x: 4, y: 1 }), f.id)).toBe(1);
  });

  it("Telescópio — Longo Alcance: não acerta de perto; Foco soma sem andar", () => {
    const s0 = board([hero("telescopio", 2, 4), foe("fragmento", 2, 3), foe("fragmento", 2, 1, { hp: 9, maxHp: 9 })]);
    const targets = skillTargets(s0, "h:telescopio", "skill");
    expect(targets).toEqual([{ x: 2, y: 1 }]);
    const s = run({ ...s0, units: s0.units.map((u) => (u.id === "h:telescopio" ? { ...u, stacks: 1 } : u)) }, "telescopio", { x: 2, y: 1 });
    expect(hp(s, s0.units[2]!.id)).toBe(9 - 5);
  });

  it("Triângulo Austral — Vértice: 1 de escudo nele e em dois aliados; Tripé: armadura 2", () => {
    const s0 = board([hero("triangulo_austral", 2, 4), hero("lince", 1, 4), hero("corvo", 3, 4), foe("fragmento", 0, 0)]);
    expect(armorOf(s0, byId(s0, "h:triangulo_austral")!)).toBe(2);
    const s = run(s0, "triangulo_austral", { x: 1, y: 4 }, { x: 3, y: 4 });
    expect(["h:triangulo_austral", "h:lince", "h:corvo"].map((id) => byId(s, id)!.shield)).toEqual([1, 1, 1]);
  });

  it("Tucano — Bico Grande alcança 2 em linha; Colorido marca os colados no início do turno", () => {
    const f = foe("fragmento", 2, 2);
    expect(hp(run(board([hero("tucano", 2, 4), f]), "tucano", { x: 2, y: 2 }), f.id)).toBe(2);
    const g = foe("fragmento", 0, 4, { move: 0 });
    const t = enemyPhase(board([hero("tucano", 0, 5), g]));
    expect(byId(t, g.id)!.marked ?? 0).toBeGreaterThan(0);
  });

  it("Unicórnio — Chifre Puro: cura 3, tira veneno, fere 1 os colados; Pureza: +1 escudo", () => {
    const f = foe("fragmento", 1, 4);
    const s = run(board([hero("unicornio", 2, 4), hero("corvo", 2, 3, { hp: 1, poison: 2 }), f]), "unicornio", { x: 2, y: 3 });
    expect(byId(s, "h:corvo")).toMatchObject({ hp: 4, poison: 0 });
    expect(hp(s, f.id)).toBe(4);
    expect(byId(s, "h:unicornio")!.shield).toBe(1);
  });

  it("Veado — Salto: pula por cima e golpeia um colado onde cai", () => {
    const f = foe("fragmento", 2, 1);
    const s = run(board([hero("veado", 2, 4), hero("lince", 2, 3), f]), "veado", { x: 2, y: 2 }, { x: 2, y: 1 });
    expect(at(s, "h:veado")).toEqual({ x: 2, y: 2 });
    expect(hp(s, f.id)).toBe(2);
  });

  it("Vela — Vento em Popa empurra um aliado 2 casas", () => {
    const s = run(board([hero("vela", 2, 5), hero("corvo", 2, 4), foe("fragmento", 0, 0)]), "vela", { x: 2, y: 4 });
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 2 });
    expect(moveOptions(s, "h:corvo").size).toBeGreaterThan(0);
  });
});
