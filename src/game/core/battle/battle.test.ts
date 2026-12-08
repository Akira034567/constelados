import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { ENEMIES, type EnemyKind } from "../../data/enemies";
import { HEROES, heroStats, type HeroId } from "../../data/heroes";
import { seedState } from "../rng";
import { DOWN, LEFT, RIGHT, UP, type Pos } from "../types";
import { advanceEnemyPhase, applyCommand, canUse, createBattle, moveOptions, skillTargets } from "./battle";
import { intentCells } from "./enemyAi";
import { byId, enemies, heroes, key } from "./grid";
import type { BattleState, Command, Intent, Unit } from "./types";

// ------------------------------------------------------------------ montagem

function hero(kind: HeroId, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  const def = HEROES[kind];
  return {
    id: `h:${kind}`,
    side: "hero",
    kind,
    x,
    y,
    size: 1,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    atk: def.stats.atk,
    move: def.stats.move,
    armor: def.cls === "guardiao" ? 1 : 0,
    shield: 0,
    mp: def.stats.move,
    acted: false,
    ult: 0,
    ultCost: def.ultCost,
    poison: 0,
    immovable: false,
    phase: 1,
    cycle: 0,
    ...extra,
  };
}

let enemySeq = 0;
function foe(kind: EnemyKind, x: number, y: number, extra: Partial<Unit> = {}): Unit {
  const def = ENEMIES[kind];
  return {
    id: `e${++enemySeq}`,
    side: "enemy",
    kind,
    x,
    y,
    size: def.size,
    hp: def.hp,
    maxHp: def.hp,
    atk: def.atk,
    move: def.move,
    armor: 0,
    shield: 0,
    mp: 0,
    acted: false,
    ult: 0,
    ultCost: 0,
    poison: 0,
    immovable: def.immovable,
    phase: 1,
    cycle: 0,
    ...extra,
  };
}

function board(units: Unit[], intents: Intent[] = []): BattleState {
  return {
    w: 5,
    h: 6,
    turn: 1,
    turnGoal: 5,
    phase: "player",
    units,
    intents,
    rng: seedState("teste"),
    nextId: 100,
    huntUsed: false,
    enemyCursor: 0,
  };
}

const at = (s: BattleState, id: string): Pos => {
  const u = byId(s, id)!;
  return { x: u.x, y: u.y };
};
const hp = (s: BattleState, id: string) => byId(s, id)!.hp;
const skill = (unitId: string, ...picks: Pos[]): Command => ({ type: "skill", unitId, slot: "skill", picks });
const ult = (unitId: string, ...picks: Pos[]): Command => ({ type: "skill", unitId, slot: "ult", picks });

/** Roda a fase inimiga inteira até o próximo turno do jogador (ou o fim da luta). */
function enemyPhase(s: BattleState): BattleState {
  let current = applyCommand(s, { type: "endTurn" }).state;
  let guard = 0;
  while (current.phase === "enemy") {
    current = advanceEnemyPhase(current).state;
    if (++guard > 50) throw new Error("fase inimiga não termina");
  }
  return current;
}

// ------------------------------------------------------------------ início

describe("createBattle", () => {
  const setup = (ids: HeroId[]) =>
    createBattle({
      heroes: ids.map((heroId) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp })),
      encounter: ENCOUNTERS.vanguarda!,
      seed: "inicio",
    }).state;

  it("posiciona o esquadrão, cria os inimigos e já telegrafa as intenções", () => {
    const s = setup(["lince", "flecha", "corvo"]);
    expect(heroes(s)).toHaveLength(3);
    expect(enemies(s)).toHaveLength(3);
    expect(s.intents).toHaveLength(3);
    expect(s.phase).toBe("player");
  });

  it("Aurora: dois Boreais dão 2 de escudo aos Boreais", () => {
    const s = setup(["lince", "flecha", "corvo"]);
    expect(byId(s, "h:lince")!.shield).toBe(2);
    expect(byId(s, "h:flecha")!.shield).toBe(2);
    expect(byId(s, "h:corvo")!.shield).toBe(0);
  });

  it("Cruzeiro: dois Austrais ganham +1 de ataque", () => {
    const s = setup(["corvo", "escorpiao"]);
    expect(byId(s, "h:corvo")!.atk).toBe(HEROES.corvo.stats.atk + 1);
    expect(byId(s, "h:escorpiao")!.atk).toBe(HEROES.escorpiao.stats.atk + 1);
  });

  it("Guardião tem armadura", () => {
    expect(byId(setup(["lince"]), "h:lince")!.armor).toBe(1);
  });

  it("a mesma semente posiciona os inimigos igual", () => {
    expect(setup(["lince", "flecha"])).toEqual(setup(["lince", "flecha"]));
  });
});

// ------------------------------------------------------------------ movimento e regras gerais

describe("movimento", () => {
  it("anda até os pontos de movimento, atravessa aliado e não atravessa inimigo", () => {
    const s = board([hero("corvo", 0, 5, { mp: 2 }), hero("flecha", 1, 5), foe("fragmento", 0, 4)]);
    const options = moveOptions(s, "h:corvo");
    expect(options.has(key({ x: 2, y: 5 }))).toBe(true); // atravessou a Flecha
    expect(options.has(key({ x: 1, y: 5 }))).toBe(false); // não para em cima dela
    expect(options.has(key({ x: 0, y: 3 }))).toBe(false); // não atravessa o Fragmento
    expect(options.has(key({ x: 3, y: 5 }))).toBe(false); // além dos 2 pontos
  });

  it("move em partes e gasta os pontos", () => {
    let s = board([hero("corvo", 0, 5), foe("fragmento", 4, 0)]);
    s = applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 0, y: 3 } }).state;
    expect(byId(s, "h:corvo")!.mp).toBe(2);
    s = applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 2, y: 3 } }).state;
    expect(byId(s, "h:corvo")!.mp).toBe(0);
    expect(() => applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 3, y: 3 } })).toThrow();
  });

  it("agir encerra o movimento", () => {
    let s = board([hero("corvo", 2, 4), foe("fragmento", 2, 3)]);
    s = applyCommand(s, skill("h:corvo", { x: 2, y: 3 })).state;
    expect(moveOptions(s, "h:corvo").size).toBe(0);
    expect(canUse(s, "h:corvo", "skill")).toBe(false);
  });

  it("a prévia não altera o estado original", () => {
    const s = board([hero("corvo", 2, 4), foe("fragmento", 2, 3)]);
    const before = structuredClone(s);
    applyCommand(s, skill("h:corvo", { x: 2, y: 3 }));
    expect(s).toEqual(before);
  });
});

describe("dano, armadura e colisão", () => {
  it("armadura reduz, mas todo golpe causa ao menos 1", () => {
    const lince = hero("lince", 2, 4);
    const f = foe("fragmento", 2, 3);
    let s = board([lince, f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    s = enemyPhase(s);
    expect(hp(s, "h:lince")).toBe(HEROES.lince.stats.hp - 1); // 2 de ataque − 1 de armadura
  });

  it("escudo absorve antes do HP", () => {
    const f = foe("fragmento", 2, 3);
    let s = board([hero("corvo", 2, 4, { shield: 1 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBe(HEROES.corvo.stats.hp - 1);
    expect(byId(s, "h:corvo")!.shield).toBe(0);
  });
});

// ------------------------------------------------------------------ heróis

describe("Lince — Investida", () => {
  it("avança, golpeia, empurra e provoca", () => {
    const f = foe("fragmento", 2, 1);
    const other = foe("fragmento", 1, 2);
    const s0 = board([hero("lince", 2, 4), f, other], [
      { unitId: f.id, kind: "strike", dir: DOWN },
      { unitId: other.id, kind: "strike", dir: LEFT },
    ]);
    const targets = skillTargets(s0, "h:lince", "skill");
    expect(targets).toContainEqual({ x: 2, y: 1 });
    const { state: s } = applyCommand(s0, skill("h:lince", { x: 2, y: 1 }));
    expect(at(s, "h:lince")).toEqual({ x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 2, y: 0 });
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - HEROES.lince.stats.atk);
    // O Fragmento ao lado agora mira o Lince.
    expect(s.intents.find((i) => i.unitId === other.id)!.dir).toBe(RIGHT);
  });
});

describe("Flecha — Disparo", () => {
  it("acerta o primeiro inimigo em linha; aliado na frente bloqueia", () => {
    const f = foe("fragmento", 0, 1);
    const s = board([hero("flecha", 0, 5), f, hero("corvo", 2, 5), foe("lente", 4, 5)]);
    expect(skillTargets(s, "h:flecha", "skill")).toEqual([{ x: 0, y: 1 }]);
    const after = applyCommand(s, skill("h:flecha", { x: 0, y: 1 })).state;
    expect(hp(after, f.id)).toBe(ENEMIES.fragmento.hp - 3);
  });
});

describe("Corvo — Bicada", () => {
  it("+2 contra alvo isolado", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("corvo", 2, 4), f]), skill("h:corvo", { x: 2, y: 3 })).state;
    expect(byId(s, f.id)!.hp).toBe(0);
  });

  it("dano normal se o alvo tiver companhia", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("corvo", 2, 4), f, foe("fragmento", 2, 2)]), skill("h:corvo", { x: 2, y: 3 })).state;
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 3);
  });
});

describe("Lira — Acorde", () => {
  it("cura e dá +1 de movimento a quem ainda não agiu", () => {
    const s = applyCommand(board([hero("lira", 0, 5), hero("corvo", 2, 4, { hp: 3, mp: 0 })]), skill("h:lira", { x: 2, y: 4 })).state;
    expect(hp(s, "h:corvo")).toBe(7);
    expect(byId(s, "h:corvo")!.mp).toBe(1);
  });

  it("não cura além do máximo", () => {
    const s = applyCommand(board([hero("lira", 0, 5), hero("corvo", 1, 5, { hp: 9 })]), skill("h:lira", { x: 1, y: 5 })).state;
    expect(hp(s, "h:corvo")).toBe(10);
  });
});

describe("Cisne — Asas", () => {
  it("empurra todos os vizinhos e a colisão dói +1", () => {
    const up = foe("fragmento", 2, 2);
    const left = foe("fragmento", 1, 3);
    const wall = foe("fragmento", 0, 3);
    const s = applyCommand(board([hero("cisne", 2, 3), up, left, wall]), skill("h:cisne", { x: 2, y: 3 })).state;
    expect(at(s, up.id)).toEqual({ x: 2, y: 1 });
    // O da esquerda bate no outro: 1 das Asas + 2 da colisão; quem estava no caminho leva 2.
    expect(at(s, left.id)).toEqual({ x: 1, y: 3 });
    expect(hp(s, left.id)).toBe(ENEMIES.fragmento.hp - 3);
    expect(hp(s, wall.id)).toBe(ENEMIES.fragmento.hp - 2);
  });
});

describe("Escorpião", () => {
  it("Ferrão envenena e atravessa", () => {
    const f = foe("fragmento", 2, 3);
    const s = applyCommand(board([hero("escorpiao", 2, 4), f]), skill("h:escorpiao", { x: 2, y: 3 })).state;
    expect(byId(s, f.id)!.poison).toBe(2);
    expect(at(s, "h:escorpiao")).toEqual({ x: 2, y: 2 });
    expect(byId(s, "h:escorpiao")!.ult).toBe(1);
  });

  it("veneno corrói 2 por rodada e enfraquece o ataque (Peçonha)", () => {
    const f = foe("fragmento", 2, 3, { poison: 2 });
    let s = board([hero("corvo", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBe(HEROES.corvo.stats.hp - 1);
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 2);
    expect(byId(s, f.id)!.poison).toBe(1);
  });

  it("Bote Final salta em envenenado distante e executa abaixo de 30%", () => {
    const f = foe("buraco", 4, 0, { poison: 1, hp: 6 });
    const s0 = board([hero("escorpiao", 0, 5, { ult: 4 }), f]);
    expect(skillTargets(s0, "h:escorpiao", "ult")).toContainEqual({ x: 4, y: 0 });
    const s = applyCommand(s0, ult("h:escorpiao", { x: 4, y: 0 })).state;
    // 6 − 4 = 2 de HP, abaixo de 30% de 6 (1,8 → 1)? Não: 2 > 1, então sobrevive.
    expect(hp(s, f.id)).toBe(2);
    const g = foe("buraco", 4, 0, { poison: 1, hp: 5 });
    const s2 = applyCommand(board([hero("escorpiao", 0, 5, { ult: 4 }), g]), ult("h:escorpiao", { x: 4, y: 0 })).state;
    expect(hp(s2, g.id)).toBe(0); // 5 − 4 = 1 ≤ 1: executado
    expect(byId(s2, "h:escorpiao")!.ult).toBe(0);
  });

  it("sem carga não há ultimate", () => {
    expect(canUse(board([hero("escorpiao", 0, 5), foe("buraco", 4, 0, { poison: 1 })]), "h:escorpiao", "ult")).toBe(false);
  });
});

describe("Cassiopeia", () => {
  it("Reflexo troca duas unidades e o Espelho fere o inimigo deslocado", () => {
    const f = foe("fragmento", 2, 2);
    const s = applyCommand(board([hero("cassiopeia", 2, 4), hero("lince", 1, 4), f]), skill("h:cassiopeia", { x: 1, y: 4 }, { x: 2, y: 2 })).state;
    expect(at(s, "h:lince")).toEqual({ x: 2, y: 2 });
    expect(at(s, f.id)).toEqual({ x: 1, y: 4 });
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 1);
  });

  it("Trono gira a área 3×3 no sentido horário, levando a mira junto", () => {
    const f = foe("fragmento", 2, 1);
    const s0 = board([hero("cassiopeia", 2, 4, { ult: 4 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    // Centro (2,2): o Fragmento em cima (dx 0, dy −1) vai para a direita (dx 1, dy 0).
    const s = applyCommand(s0, ult("h:cassiopeia", { x: 2, y: 2 })).state;
    expect(at(s, f.id)).toEqual({ x: 3, y: 2 });
    expect(s.intents[0]!.dir).toBe(LEFT);
  });

  it("o chefe imóvel impede o Trono na área dele", () => {
    const boss = foe("eclipse", 1, 0);
    const s = board([hero("cassiopeia", 2, 3, { ult: 4 }), boss]);
    expect(skillTargets(s, "h:cassiopeia", "ult")).not.toContainEqual({ x: 2, y: 1 });
  });
});

describe("Órion", () => {
  it("Lança de Luz perfura inimigos e atravessa aliados sem feri-los", () => {
    const a = foe("fragmento", 2, 2);
    const b = foe("lente", 2, 0);
    const s = applyCommand(board([hero("orion", 2, 5), hero("lince", 2, 4), a, b]), skill("h:orion", { x: 2, y: 2 })).state;
    expect(hp(s, "h:lince")).toBe(HEROES.lince.stats.hp);
    expect(hp(s, a.id)).toBe(ENEMIES.fragmento.hp - 3);
    expect(hp(s, b.id)).toBe(ENEMIES.lente.hp - 3);
  });

  it("Caçada: o primeiro abate do turno devolve a ação, só uma vez", () => {
    const a = foe("fragmento", 2, 2, { hp: 3 });
    const b = foe("fragmento", 0, 5, { hp: 3 });
    const c = foe("fragmento", 4, 5, { hp: 3 });
    let s = board([hero("orion", 2, 5), a, b, c]);
    s = applyCommand(s, skill("h:orion", { x: 2, y: 2 })).state;
    expect(byId(s, "h:orion")!.acted).toBe(false);
    s = applyCommand(s, skill("h:orion", { x: 0, y: 5 })).state;
    expect(hp(s, b.id)).toBe(0);
    expect(byId(s, "h:orion")!.acted).toBe(true);
  });

  it("Três Marias: três tiros, podendo repetir o alvo", () => {
    const a = foe("buraco", 0, 0);
    const b = foe("fragmento", 4, 0);
    const s = applyCommand(board([hero("orion", 2, 5, { ult: 5 }), a, b]), ult("h:orion", { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 })).state;
    expect(hp(s, a.id)).toBe(0);
    expect(hp(s, b.id)).toBe(ENEMIES.fragmento.hp - 3);
  });
});

// ------------------------------------------------------------------ inimigos

describe("intenções inimigas", () => {
  it("sair da casa marcada esquiva", () => {
    const f = foe("fragmento", 2, 3);
    let s = board([hero("corvo", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]);
    s = applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 4, y: 5 } }).state;
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBe(HEROES.corvo.stats.hp);
  });

  it("a intenção é relativa: empurrar o inimigo muda onde o golpe cai (fogo amigo)", () => {
    const shooter = foe("fragmento", 2, 3);
    const victim = foe("lente", 2, 1);
    let s = board([hero("lince", 2, 5), shooter, victim], [
      { unitId: shooter.id, kind: "strike", dir: UP },
      { unitId: victim.id, kind: "beam", dir: LEFT },
    ]);
    // O Lince empurra o Fragmento para (2,2): o golpe "para cima" agora cai na Lente.
    s = applyCommand(s, skill("h:lince", { x: 2, y: 3 })).state;
    expect(at(s, shooter.id)).toEqual({ x: 2, y: 2 });
    expect(intentCells(s, s.intents.find((i) => i.unitId === shooter.id)!)).toEqual([{ x: 2, y: 1 }]);
  });

  it("o laser da Lente atravessa a linha inteira e acerta todos", () => {
    const lens = foe("lente", 0, 3);
    const ally = foe("fragmento", 2, 3);
    let s = board([hero("corvo", 4, 3), lens, ally], [{ unitId: lens.id, kind: "beam", dir: RIGHT }]);
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBeLessThan(HEROES.corvo.stats.hp);
    expect(hp(s, ally.id)).toBeLessThan(ENEMIES.fragmento.hp);
  });

  it("o Buraco Negro puxa em cruz e fere quem fica colado", () => {
    const hole = foe("buraco", 2, 1);
    let s = board([hero("corvo", 2, 3), hole], [{ unitId: hole.id, kind: "pull", dir: DOWN }]);
    const before = applyCommand(s, { type: "endTurn" }).state;
    s = advanceEnemyPhase(before).state;
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 2 });
    expect(hp(s, "h:corvo")).toBe(HEROES.corvo.stats.hp - 1);
  });

  it("depois da fase inimiga, todos replanejam e o turno volta ao jogador", () => {
    const f = foe("fragmento", 2, 1);
    let s = board([hero("corvo", 2, 5, { acted: true, mp: 0 }), f], [{ unitId: f.id, kind: "strike", dir: UP }]);
    s = enemyPhase(s);
    expect(s.phase).toBe("player");
    expect(s.turn).toBe(2);
    expect(byId(s, "h:corvo")!.acted).toBe(false);
    expect(byId(s, "h:corvo")!.mp).toBe(HEROES.corvo.stats.move);
    // O Fragmento avançou 3 casas e já mira o Corvo.
    const intent = s.intents.find((i) => i.unitId === f.id)!;
    expect(intentCells(s, intent)).toEqual([{ x: 2, y: 5 }]);
  });
});

describe("Eclipse (chefe)", () => {
  it("é imóvel", () => {
    const boss = foe("eclipse", 1, 0);
    const s = applyCommand(board([hero("cisne", 3, 1), boss]), skill("h:cisne", { x: 3, y: 1 })).state;
    expect(at(s, boss.id)).toEqual({ x: 1, y: 0 });
  });

  it("com metade do HP entra na fase 2, invoca 2 Fragmentos e ganha ataque", () => {
    const boss = foe("eclipse", 1, 0, { hp: 14 });
    const s = applyCommand(board([hero("orion", 1, 5), boss]), skill("h:orion", { x: 1, y: 1 })).state;
    const b = byId(s, boss.id)!;
    expect(b.phase).toBe(2);
    expect(b.atk).toBe(ENEMIES.eclipse.atk + 1);
    expect(enemies(s).filter((e) => e.kind === "fragmento")).toHaveLength(2);
  });

  it("Umbra cobre as duas colunas abaixo dele", () => {
    const boss = foe("eclipse", 1, 0);
    const s = board([boss], [{ unitId: boss.id, kind: "umbra", dir: DOWN }]);
    const area = intentCells(s, s.intents[0]!);
    expect(area).toHaveLength(8);
    expect(area).toContainEqual({ x: 2, y: 5 });
  });
});

describe("fim de luta", () => {
  it("sem inimigos é vitória", () => {
    const s = applyCommand(board([hero("corvo", 2, 4), foe("fragmento", 2, 3, { hp: 1 })]), skill("h:corvo", { x: 2, y: 3 })).state;
    expect(s.phase).toBe("won");
  });

  it("sem heróis é derrota", () => {
    const f = foe("fragmento", 2, 3);
    const s = enemyPhase(board([hero("corvo", 2, 4, { hp: 1 }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]));
    expect(s.phase).toBe("lost");
  });

  it("um bot guloso termina qualquer encontro sem travar", () => {
    for (const encounter of Object.values(ENCOUNTERS)) {
      const ids: HeroId[] = ["lince", "flecha", "orion", "cassiopeia"];
      let s = createBattle({
        heroes: ids.map((heroId) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp })),
        encounter,
        seed: encounter.id,
      }).state;
      for (let round = 0; round < 40 && s.phase === "player"; round++) {
        for (const h of heroes(s)) {
          if (s.phase !== "player") break;
          const targets = skillTargets(s, h.id, "skill");
          if (targets.length > 0 && HEROES[h.kind as HeroId].id !== "cassiopeia") {
            s = applyCommand(s, skill(h.id, targets[0]!)).state;
          }
        }
        if (s.phase === "player") s = enemyPhase(s);
      }
      expect(["won", "lost"]).toContain(s.phase);
    }
  });
});
