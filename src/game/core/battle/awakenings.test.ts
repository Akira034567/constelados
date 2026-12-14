import { describe, expect, it } from "vitest";
import { AWAKENINGS, ultCostFor } from "../../data/awakenings";
import { CONSTELLATIONS, findStar } from "../../data/constellations";
import { ENCOUNTERS } from "../../data/encounters";
import { ENEMIES } from "../../data/enemies";
import { HEROES, HERO_IDS, heroStats, type HeroId } from "../../data/heroes";
import { DOWN, LEFT, type Pos } from "../types";
import { applyCommand, createBattle, moveOptions, skillLogic, skillTargets } from "./battle";
import { intentDamage } from "./enemyAi";
import { byId, heroes } from "./grid";
import { approach, at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";
import type { BattleEvent } from "./types";

/** Níveis de Despertar que dispararam nesta resolução. */
const procs = (events: BattleEvent[]) => events.flatMap((e) => (e.t === "awaken" ? [e.level] : []));

describe("dados dos Despertares", () => {
  it("todo herói tem 6 nós; só as ★5/★6 têm poderes", () => {
    for (const id of HERO_IDS) {
      expect(AWAKENINGS[id]).toHaveLength(6);
      const special = AWAKENINGS[id][0]!.special;
      expect(AWAKENINGS[id].every((n) => n.special === special)).toBe(true);
      if (special) expect(HEROES[id].rarity).toBeGreaterThanOrEqual(5);
    }
    for (const id of ["escorpiao", "cassiopeia", "orion"] as HeroId[]) expect(AWAKENINGS[id].every((n) => n.special)).toBe(true);
  });

  it("toda ★5/★6 tem poderes", () => {
    const missing = HERO_IDS.filter((id) => HEROES[id].rarity >= 5 && !AWAKENINGS[id][0]!.special);
    expect(missing).toEqual([]);
  });

  it("cada poder leva o nome de uma estrela real da constelação do herói (ou a designação de Bayer dela)", () => {
    for (const id of HERO_IDS.filter((h) => AWAKENINGS[h][0]!.special)) {
      const c = CONSTELLATIONS[id]!;
      for (const node of AWAKENINGS[id]) {
        if (!node.star) continue;
        const bayer = c.stars.some((s) => s.desig && `${s.desig} ${c.code}` === node.star);
        expect(findStar(c, node.star) ?? (bayer || undefined), `${id}: ${node.star}`).toBeDefined();
      }
      // Nomes repetidos confundem a ficha: cada nó, uma estrela.
      const stars = AWAKENINGS[id].flatMap((n) => (n.star ? [n.star] : []));
      expect(new Set(stars).size, id).toBe(stars.length);
    }
  });

  it("o 4º Despertar barateia a ultimate das ★5/★6", () => {
    expect(ultCostFor("escorpiao", 3)).toBe(4);
    expect(ultCostFor("escorpiao", 4)).toBe(3);
    expect(ultCostFor("cassiopeia", 4)).toBe(3);
    expect(ultCostFor("orion", 4)).toBe(3);
    expect(ultCostFor("lince", 6)).toBe(0);
    for (const id of HERO_IDS.filter((h) => AWAKENINGS[h][0]!.special && HEROES[h].ultCost > 0)) {
      expect(ultCostFor(id, 4), id).toBe(HEROES[id].ultCost - 1);
      expect(ultCostFor(id, 3), id).toBe(HEROES[id].ultCost);
    }
  });

  it("createBattle leva o nível e o custo para a unidade", () => {
    const s = createBattle({
      heroes: [{ heroId: "orion", ...heroStats("orion", 4), maxHp: heroStats("orion", 4).hp, awakening: 4 }],
      encounter: ENCOUNTERS.vanguarda!,
      seed: "despertar",
    }).state;
    expect(byId(s, "h:orion")!.awakening).toBe(4);
    expect(byId(s, "h:orion")!.ultCost).toBe(3);
  });
});

describe("Escorpião", () => {
  it("Acrab: o veneno dura 3 rodadas", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("escorpiao", 2, 4, { awakening: 1 }), f]), skill("h:escorpiao", { x: 2, y: 3 })).state;
    expect(byId(s, f.id)!.poison).toBe(3);
  });

  it("Dschubba: pica mais um inimigo vizinho de onde pousa", () => {
    const f = foe("fragmento", 2, 3);
    const g = foe("fragmento", 3, 2);
    const { state: s, events } = applyCommand(board([hero("escorpiao", 2, 4, { awakening: 2 }), f, g]), skill("h:escorpiao", { x: 2, y: 3 }));
    expect(at(s, "h:escorpiao")).toEqual({ x: 2, y: 2 });
    expect(byId(s, g.id)!.poison).toBe(3);
    expect(procs(events)).toContain(2);
  });

  it("Girtab: envenenados causam −2 em vez de −1", () => {
    const f = foe("fragmento", 2, 3, { poison: 2, atk: 4 });
    expect(intentDamage(board([hero("escorpiao", 0, 5, { awakening: 2 }), f]), f)).toBe(3);
    expect(intentDamage(board([hero("escorpiao", 0, 5, { awakening: 3 }), f]), f)).toBe(2);
  });

  it("Shaula: o Bote Final executa com 40%", () => {
    const f = foe("buraco", 4, 0, { poison: 1, hp: 14, maxHp: 20 });
    const { state: s, events } = applyCommand(
      board([hero("escorpiao", 0, 5, { ult: 3, awakening: 5 }), f]),
      ult("h:escorpiao", { x: 4, y: 0 }),
    );
    // 14 − 6 (o dobro do ataque) = 8 ≤ 40% de 20 (8): executado. Com 30% (6) ele sobreviveria.
    expect(hp(s, f.id)).toBe(0);
    expect(procs(events)).toContain(5);
  });

  it("Antares: o abate espalha veneno nos vizinhos da vítima e devolve 2 cargas", () => {
    const victim = foe("fragmento", 2, 3, { hp: 1 });
    const left = foe("fragmento", 1, 3);
    const right = foe("fragmento", 3, 3);
    const { state: s, events } = applyCommand(
      board([hero("escorpiao", 2, 4, { awakening: 6 }), victim, left, right]),
      skill("h:escorpiao", { x: 2, y: 3 }),
    );
    expect(hp(s, victim.id)).toBe(0);
    expect(byId(s, left.id)!.poison).toBe(3);
    expect(byId(s, right.id)!.poison).toBe(3);
    // 2 do abate + 1 do Ferrão, no teto de 3 (Sargas).
    expect(byId(s, "h:escorpiao")!.ult).toBe(3);
    expect(procs(events)).toContain(6);
  });
});

describe("Cassiopeia", () => {
  it("Caph: o Reflexo alcança 4 casas", () => {
    const units = (awakening: number) => [hero("cassiopeia", 0, 5, { awakening }), hero("lince", 1, 5), foe("fragmento", 0, 1)];
    expect(skillTargets(board(units(0)), "h:cassiopeia", "skill")).not.toContainEqual({ x: 0, y: 1 });
    expect(skillTargets(board(units(1)), "h:cassiopeia", "skill")).toContainEqual({ x: 0, y: 1 });
  });

  it("Segin: aliado trocado ganha escudo", () => {
    const f = foe("fragmento", 2, 2);
    const s = applyCommand(
      board([hero("cassiopeia", 2, 4, { awakening: 2 }), hero("lince", 1, 4), f]),
      skill("h:cassiopeia", { x: 1, y: 4 }, { x: 2, y: 2 }),
    ).state;
    expect(byId(s, "h:lince")!.shield).toBe(1);
  });

  it("Ruchbah: o Espelho causa 2", () => {
    const f = foe("fragmento", 2, 2);
    const s = applyCommand(
      board([hero("cassiopeia", 2, 4, { awakening: 3 }), hero("lince", 1, 4), f]),
      skill("h:cassiopeia", { x: 1, y: 4 }, { x: 2, y: 2 }),
    ).state;
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 2);
  });

  it("Shedar: inimigo girado perde o ataque", () => {
    const run = (awakening: number) => {
      const f = foe("fragmento", 2, 1);
      const s0 = board([hero("cassiopeia", 2, 4, { ult: 4, awakening }), hero("lince", 2, 2), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
      // Centro (2,2): o Fragmento vai para (3,2) e passa a mirar o Lince, no centro.
      const { state, events } = applyCommand(s0, ult("h:cassiopeia", { x: 2, y: 2 }));
      return { state, events, after: enemyPhase(state) };
    };
    const plain = run(0);
    expect(hp(plain.after, "h:lince")).toBe(HEROES.lince.stats.hp - 1);
    const dazed = run(5);
    expect(dazed.state.intents).toHaveLength(0);
    expect(dazed.events.some((e) => e.t === "stun")).toBe(true);
    expect(hp(dazed.after, "h:lince")).toBe(HEROES.lince.stats.hp);
  });

  it("Coroa Completa: o Trono ganha o passo do sentido (anti-horário e meia-volta)", () => {
    const setup = () => {
      const f = foe("fragmento", 2, 1);
      return { f, s: board([hero("cassiopeia", 2, 4, { ult: 3, awakening: 6 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]) };
    };
    const { f, s } = setup();
    expect(skillLogic(byId(s, "h:cassiopeia")!, "ult")!.steps).toBe(2);
    expect(skillTargets(s, "h:cassiopeia", "ult", [{ x: 2, y: 2 }])).toEqual([
      { x: 3, y: 2 },
      { x: 1, y: 2 },
      { x: 2, y: 3 },
    ]);
    // A casa de cima vai para a esquerda: anti-horário. Com Shedar (5º), o girado ainda perde o ataque.
    const ccw = applyCommand(s, ult("h:cassiopeia", { x: 2, y: 2 }, { x: 1, y: 2 }));
    expect(at(ccw.state, f.id)).toEqual({ x: 1, y: 2 });
    expect(ccw.events).toContainEqual({ t: "rotate", center: { x: 2, y: 2 }, turns: 3 });
    expect(ccw.state.intents).toHaveLength(0);
    expect(procs(ccw.events)).toContain(6);
    // Meia-volta.
    const half = setup();
    const after = applyCommand(half.s, ult("h:cassiopeia", { x: 2, y: 2 }, { x: 2, y: 3 })).state;
    expect(at(after, half.f.id)).toEqual({ x: 2, y: 3 });
  });

  it("o Trono gira a mira junto em qualquer sentido (sem Shedar, ninguém fica tonto)", () => {
    const f = foe("fragmento", 2, 1);
    const s0 = board([hero("cassiopeia", 2, 4, { ult: 4 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    const s = applyCommand(s0, ult("h:cassiopeia", { x: 2, y: 2 })).state;
    expect(s.intents[0]!.dir).toBe(LEFT);
  });
});

describe("Órion", () => {
  it("Bellatrix: aliados atravessados ganham escudo", () => {
    const s = applyCommand(
      board([hero("orion", 2, 5, { awakening: 1 }), hero("lince", 2, 4), foe("fragmento", 2, 2)]),
      skill("h:orion", { x: 2, y: 2 }),
    ).state;
    expect(byId(s, "h:lince")!.shield).toBe(1);
    expect(hp(s, "h:lince")).toBe(HEROES.lince.stats.hp);
  });

  it("Rigel: a Caçada devolve também 2 de movimento", () => {
    const s = applyCommand(board([hero("orion", 2, 5, { awakening: 2 }), foe("fragmento", 2, 2, { hp: 3 }), foe("lente", 4, 0)]), skill("h:orion", { x: 2, y: 2 })).state;
    const orion = byId(s, "h:orion")!;
    expect(orion.acted).toBe(false);
    expect(orion.mp).toBe(2);
    expect(moveOptions(s, "h:orion").size).toBeGreaterThan(1);
  });

  it("Mintaka: empurra o último inimigo atravessado", () => {
    const a = foe("fragmento", 2, 3);
    const b = foe("fragmento", 2, 1);
    const s = applyCommand(board([hero("orion", 2, 5, { awakening: 3 }), a, b]), skill("h:orion", { x: 2, y: 3 })).state;
    expect(at(s, a.id)).toEqual({ x: 2, y: 3 });
    expect(at(s, b.id)).toEqual({ x: 2, y: 0 });
  });

  it("Alnitak: tiro que abate ricocheteia no mais próximo, sem encadear", () => {
    const f = foe("fragmento", 2, 2, { hp: 3 });
    const near = foe("fragmento", 4, 2, { hp: 2 });
    const far = foe("fragmento", 0, 0);
    const { state: s, events } = applyCommand(board([hero("orion", 2, 5, { awakening: 5 }), f, near, far]), skill("h:orion", { x: 2, y: 2 }));
    expect(hp(s, f.id)).toBe(0);
    expect(hp(s, near.id)).toBe(0);
    expect(hp(s, far.id)).toBe(ENEMIES.fragmento.hp);
    // Um ricochete só (o 2 é a Caçada do Rigel).
    expect(procs(events).filter((level) => level === 5)).toHaveLength(1);
  });

  it("Betelgeuse: a Supernova salva uma vez por luta e fere os vizinhos", () => {
    const f = foe("fragmento", 2, 3);
    const s = enemyPhase(board([hero("orion", 2, 4, { awakening: 6, hp: 1 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]));
    const orion = byId(s, "h:orion")!;
    expect(orion.hp).toBe(Math.ceil(HEROES.orion.stats.hp / 2));
    expect(orion.novaUsed).toBe(true);
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 3);
    // Já usada: agora cai de vez.
    const g = foe("fragmento", 2, 3);
    const again = enemyPhase(board([hero("orion", 2, 4, { awakening: 6, hp: 1, novaUsed: true }), g], [{ unitId: g.id, kind: "strike", dir: DOWN }]));
    expect(again.phase).toBe("lost");
  });
});

describe("equilíbrio", () => {
  it("o bot guloso termina todo encontro com o esquadrão inteiro desperto", () => {
    for (const encounter of Object.values(ENCOUNTERS)) {
      const ids: HeroId[] = ["escorpiao", "orion", "cassiopeia", "lince"];
      let s = createBattle({
        heroes: ids.map((heroId) => ({ heroId, ...heroStats(heroId, 6), maxHp: heroStats(heroId, 6).hp, awakening: 6 })),
        encounter,
        seed: encounter.id,
      }).state;
      for (let round = 0; round < 40 && s.phase === "player"; round++) {
        for (const h of heroes(s)) {
          if (s.phase === "player" && skillTargets(s, h.id, "ult").length === 0 && skillTargets(s, h.id, "skill").length === 0) s = approach(s, h.id);
          for (let guard = 0; guard < 4 && s.phase === "player"; guard++) {
            const slot = skillTargets(s, h.id, "ult").length > 0 ? "ult" : "skill";
            const logic = skillLogic(byId(s, h.id)!, slot)!;
            const picks: Pos[] = [];
            for (let i = 0; i < logic.steps; i++) {
              const options = skillTargets(s, h.id, slot, picks);
              if (options.length === 0) break;
              picks.push(options[0]!);
            }
            if (picks.length !== logic.steps) break;
            s = applyCommand(s, { type: "skill", unitId: h.id, slot, picks }).state;
            // A Caçada pode devolver a ação: tenta de novo.
            if (byId(s, h.id)!.acted) break;
          }
        }
        if (s.phase === "player") s = enemyPhase(s);
      }
      expect(["won", "lost"]).toContain(s.phase);
    }
  });
});
