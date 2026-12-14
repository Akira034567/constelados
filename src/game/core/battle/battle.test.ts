import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { ENEMIES, enemyStats } from "../../data/enemies";
import { HEROES, heroStats, type HeroId } from "../../data/heroes";
import { DOWN, LEFT, RIGHT, UP } from "../types";
import { advanceEnemyPhase, applyCommand, canUse, createBattle, DEPLOY, moveOptions, skillTargets } from "./battle";
import { intentCells } from "./enemyAi";
import { byId, dirTo, enemies, facingOf, heroes, key } from "./grid";
import { approach, at, board, enemyPhase, foe, hero, hp, skill, ult } from "./testkit";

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
    const s = setup(["corvo", "orion", "escorpiao"]);
    expect(byId(s, "h:corvo")!.atk).toBe(HEROES.corvo.stats.atk + 1);
    expect(byId(s, "h:orion")!.atk).toBe(HEROES.orion.stats.atk + 1);
    // O Escorpião agora é do Zodíaco: não entra no Cruzeiro.
    expect(byId(s, "h:escorpiao")!.atk).toBe(HEROES.escorpiao.stats.atk);
  });

  it("Eclíptica: um Zodiacal sozinho não carrega a ultimate", () => {
    expect(HEROES.escorpiao.family).toBe("zodiaco");
    expect(byId(setup(["escorpiao", "corvo"]), "h:escorpiao")!.ult).toBe(0);
  });

  it("Guardião tem armadura", () => {
    expect(byId(setup(["lince"]), "h:lince")!.armor).toBe(1);
  });

  it("a mesma semente posiciona os inimigos igual", () => {
    expect(setup(["lince", "flecha"])).toEqual(setup(["lince", "flecha"]));
  });

  const placed = (slots: (number | undefined)[]) =>
    heroes(
      createBattle({
        heroes: (["lince", "flecha", "corvo"] as HeroId[]).map((heroId, i) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp, slot: slots[i] })),
        encounter: ENCOUNTERS.vanguarda!,
        seed: "vagas",
      }).state,
    ).map((u) => [u.kind, u.x, u.y]);

  it("cada herói entra na casa da sua vaga, e as unidades seguem a ordem das vagas", () => {
    expect(placed([3, 0, 2])).toEqual([
      ["flecha", DEPLOY[0]!.x, DEPLOY[0]!.y],
      ["corvo", DEPLOY[2]!.x, DEPLOY[2]!.y],
      ["lince", DEPLOY[3]!.x, DEPLOY[3]!.y],
    ]);
  });

  it("vaga repetida ou fora da formação cai na primeira livre", () => {
    expect(placed([1, 1, 9]).map(([, x, y]) => ({ x, y }))).toEqual([DEPLOY[1], DEPLOY[0], DEPLOY[2]]);
  });

  it("inimigos no nível da luta; escudo da Ascensão soma com a Aurora", () => {
    const s = createBattle({
      heroes: [
        { heroId: "lince", hp: 20, maxHp: 20, atk: 3, move: 3, level: 20, shield: 1 },
        { heroId: "flecha", hp: 12, maxHp: 12, atk: 4, move: 3, level: 20 },
      ],
      encounter: ENCOUNTERS.vanguarda!,
      seed: "nivel",
      enemyLevel: 20,
    }).state;
    expect(byId(s, "h:lince")).toMatchObject({ level: 20, shield: 3 });
    expect(byId(s, "h:flecha")!.shield).toBe(2);
    for (const e of enemies(s)) expect(e).toMatchObject({ level: 20, maxHp: enemyStats(e.kind as "fragmento", 20).hp, atk: enemyStats(e.kind as "fragmento", 20).atk });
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

  it("cura +1 a cada 10 níveis da Lira", () => {
    const s = applyCommand(board([hero("lira", 0, 5, { level: 25 }), hero("corvo", 2, 4, { hp: 3, maxHp: 30 })]), skill("h:lira", { x: 2, y: 4 })).state;
    expect(hp(s, "h:corvo")).toBe(3 + 6);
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

  it("Peçonha revida fora do turno: quem o golpeia colado sai envenenado", () => {
    const f = foe("fragmento", 2, 3);
    const s = enemyPhase(board([hero("escorpiao", 2, 4), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]));
    expect(hp(s, "h:escorpiao")).toBe(HEROES.escorpiao.stats.hp - ENEMIES.fragmento.atk);
    // Envenenado por 2 rodadas; o fim da fase inimiga já corrói 2 e gasta uma.
    expect(hp(s, f.id)).toBe(ENEMIES.fragmento.hp - 2);
    expect(byId(s, f.id)!.poison).toBe(1);
  });

  it("Peçonha não revida raio de longe nem quando o Escorpião cai", () => {
    const lens = foe("lente", 2, 0);
    const far = enemyPhase(board([hero("escorpiao", 2, 4), lens], [{ unitId: lens.id, kind: "beam", dir: DOWN }]));
    expect(byId(far, lens.id)!.poison).toBe(0);
    const f = foe("fragmento", 2, 3);
    const dead = enemyPhase(board([hero("escorpiao", 2, 4, { hp: 1 }), hero("corvo", 0, 5), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]));
    expect(byId(dead, f.id)!.poison).toBe(0);
  });

  it("Bote Final salta em envenenado distante e executa abaixo de 30%", () => {
    const f = foe("buraco", 4, 0, { poison: 1, hp: 20, maxHp: 20 });
    const s0 = board([hero("escorpiao", 0, 5, { ult: 4 }), f]);
    expect(skillTargets(s0, "h:escorpiao", "ult")).toContainEqual({ x: 4, y: 0 });
    const s = applyCommand(s0, ult("h:escorpiao", { x: 4, y: 0 })).state;
    // O bote fere o dobro do ataque (3): 20 − 6 = 14, acima de 30% de 20 (6): sobrevive.
    expect(hp(s, f.id)).toBe(14);
    const g = foe("buraco", 4, 0, { poison: 1, hp: 12, maxHp: 20 });
    const s2 = applyCommand(board([hero("escorpiao", 0, 5, { ult: 4 }), g]), ult("h:escorpiao", { x: 4, y: 0 })).state;
    expect(hp(s2, g.id)).toBe(0); // 12 − 6 = 6 ≤ 6: executado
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

  it("o laser da Lente atravessa a linha inteira; o aliado dela no caminho não sente (sem fogo amigo)", () => {
    const lens = foe("lente", 0, 3);
    const ally = foe("fragmento", 2, 3);
    let s = board([hero("corvo", 4, 3), lens, ally], [{ unitId: lens.id, kind: "beam", dir: RIGHT }]);
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBeLessThan(HEROES.corvo.stats.hp);
    expect(hp(s, ally.id)).toBe(ENEMIES.fragmento.hp);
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

  it("os Fragmentos invocados vêm no nível do Eclipse", () => {
    const boss = foe("eclipse", 1, 0, { level: 30, hp: 14 });
    const s = applyCommand(board([hero("orion", 1, 5), boss]), skill("h:orion", { x: 1, y: 1 })).state;
    const minions = enemies(s).filter((e) => e.kind === "fragmento");
    expect(minions).toHaveLength(2);
    for (const m of minions) expect(m).toMatchObject({ level: 30, maxHp: enemyStats("fragmento", 30).hp });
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
    const foeHp = (st: typeof s0) => enemies(st).reduce((sum, e) => sum + e.hp, 0);
    /** A primeira mira da habilidade que fere algum inimigo (ou encerra a luta). */
    const strike = (st: typeof s0, id: string) => {
      for (const t of skillTargets(st, id, "skill")) {
        const next = applyCommand(st, skill(id, t)).state;
        if (foeHp(next) < foeHp(st) || next.phase !== "player") return next;
      }
      return null;
    };
    const s0 = createBattle({ heroes: [], encounter: ENCOUNTERS.vanguarda!, seed: "tipo" }).state;
    for (const encounter of Object.values(ENCOUNTERS)) {
      const ids: HeroId[] = ["lince", "flecha", "orion", "cassiopeia"];
      let s = createBattle({
        heroes: ids.map((heroId) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp })),
        encounter,
        seed: encounter.id,
      }).state;
      // 80 rodadas: no 10×10 o bot, que só anda até o mais perto e bate, leva até ~60 para acabar.
      // Sem fogo amigo, os Eclipsados não se derrubam: o bot precisa ir até o último.
      for (let round = 0; round < 80 && s.phase === "player"; round++) {
        for (const h of heroes(s)) {
          if (s.phase !== "player") break;
          if (HEROES[h.kind as HeroId].id === "cassiopeia") {
            s = approach(s, h.id);
            continue;
          }
          const near = strike(s, h.id);
          if (near) s = near;
          else {
            const moved = approach(s, h.id);
            s = strike(moved, h.id) ?? moved;
          }
        }
        if (s.phase === "player") s = enemyPhase(s);
      }
      expect(["won", "lost"]).toContain(s.phase);
    }
    // O bot experimenta cada mira: com a suíte inteira em paralelo, passa dos 5 s de praxe.
  }, 60_000);
});

// ------------------------------------------------------------------ direção

describe("direção (para onde a peça olha)", () => {
  const facing = (s: Parameters<typeof byId>[0], id: string) => facingOf(byId(s, id)!);

  it("o esquadrão entra de frente para a câmera; golpe e laser já olham para onde vão cair", () => {
    const s = createBattle({
      heroes: (["lince", "flecha"] as HeroId[]).map((heroId) => ({ heroId, ...heroStats(heroId, 0), maxHp: heroStats(heroId, 0).hp })),
      encounter: ENCOUNTERS.vanguarda!,
      seed: "frente",
    }).state;
    for (const h of heroes(s)) expect(h.facing).toBe(DOWN);
    for (const intent of s.intents) {
      if (intent.kind === "strike" || intent.kind === "beam") expect(facing(s, intent.unitId)).toBe(intent.dir);
    }
  });

  it("andar vira para a direção do último passo", () => {
    let s = board([hero("corvo", 0, 5), foe("fragmento", 4, 0)]);
    s = applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 0, y: 3 } }).state;
    expect(facing(s, "h:corvo")).toBe(UP);
    s = applyCommand(s, { type: "move", unitId: "h:corvo", to: { x: 2, y: 3 } }).state;
    expect(facing(s, "h:corvo")).toBe(RIGHT);
    const back = applyCommand(board([hero("lince", 2, 1), foe("fragmento", 4, 0)]), { type: "move", unitId: "h:lince", to: { x: 2, y: 3 } });
    expect(facing(back.state, "h:lince")).toBe(DOWN);
  });

  it("mirar vira para o alvo, mesmo sem andar", () => {
    const s = applyCommand(board([hero("flecha", 2, 4), foe("fragmento", 0, 4)]), skill("h:flecha", { x: 0, y: 4 })).state;
    expect(facing(s, "h:flecha")).toBe(LEFT);
  });

  it("o Ferrão passa do alvo e segue olhando para a frente", () => {
    const s = applyCommand(board([hero("escorpiao", 2, 4, { facing: DOWN }), foe("fragmento", 2, 3)]), skill("h:escorpiao", { x: 2, y: 3 })).state;
    expect(at(s, "h:escorpiao")).toEqual({ x: 2, y: 2 });
    expect(facing(s, "h:escorpiao")).toBe(UP);
  });

  it("o Bote Final cai ao lado do alvo e olha para ele", () => {
    const s = applyCommand(board([hero("escorpiao", 0, 5, { ult: 4 }), foe("buraco", 4, 0, { poison: 1 })]), ult("h:escorpiao", { x: 4, y: 0 })).state;
    const towards = dirTo(at(s, "h:escorpiao"), { x: 4, y: 0 });
    expect(towards).not.toBeNull();
    expect(facing(s, "h:escorpiao")).toBe(towards);
  });

  it("mirar a própria casa não vira (Lira curando a si mesma, Asas do Cisne)", () => {
    const lira = applyCommand(board([hero("lira", 2, 4, { facing: LEFT, hp: 3 }), foe("fragmento", 4, 0)]), skill("h:lira", { x: 2, y: 4 })).state;
    expect(facing(lira, "h:lira")).toBe(LEFT);
    const cisne = applyCommand(board([hero("cisne", 2, 4, { facing: RIGHT }), foe("fragmento", 2, 3)]), skill("h:cisne", { x: 2, y: 4 })).state;
    expect(facing(cisne, "h:cisne")).toBe(RIGHT);
  });

  it("a Cassiopeia trocada consigo mesma olha para onde foi", () => {
    const s = applyCommand(board([hero("cassiopeia", 2, 4), hero("lince", 2, 2), foe("fragmento", 4, 0)]), skill("h:cassiopeia", { x: 2, y: 4 }, { x: 2, y: 2 })).state;
    expect(at(s, "h:cassiopeia")).toEqual({ x: 2, y: 2 });
    expect(facing(s, "h:cassiopeia")).toBe(UP);
  });

  it("o Trono gira a frente de quem está na área, junto com a mira", () => {
    const f = foe("fragmento", 2, 1, { facing: DOWN });
    const s = applyCommand(board([hero("cassiopeia", 2, 4, { ult: 4, facing: LEFT }), f], [{ unitId: f.id, kind: "strike", dir: DOWN }]), ult("h:cassiopeia", { x: 2, y: 2 })).state;
    expect(facing(s, f.id)).toBe(LEFT);
    expect(s.intents[0]!.dir).toBe(LEFT);
    expect(facing(s, "h:cassiopeia")).toBe(UP);
  });

  it("a Provocação do Lince vira o inimigo para ele", () => {
    const f = foe("fragmento", 2, 1);
    const other = foe("fragmento", 1, 2, { facing: LEFT });
    const s = applyCommand(board([hero("lince", 2, 4), f, other], [
      { unitId: f.id, kind: "strike", dir: DOWN },
      { unitId: other.id, kind: "strike", dir: LEFT },
    ]), skill("h:lince", { x: 2, y: 1 })).state;
    expect(facing(s, other.id)).toBe(RIGHT);
    expect(facing(s, "h:lince")).toBe(UP);
  });

  it("depois de replanejar, cada inimigo de golpe ou laser olha para a própria mira", () => {
    const shooter = foe("lente", 0, 0);
    const brute = foe("fragmento", 4, 1);
    const s = enemyPhase(board([hero("corvo", 2, 4), hero("flecha", 0, 5), shooter, brute], [
      { unitId: shooter.id, kind: "beam", dir: RIGHT },
      { unitId: brute.id, kind: "strike", dir: LEFT },
    ]));
    for (const intent of s.intents) expect(facing(s, intent.unitId)).toBe(intent.dir);
  });

  it("lutas salvas antes da direção: todos olham para baixo, de frente para a câmera", () => {
    expect(facingOf(hero("corvo", 0, 0))).toBe(DOWN);
    expect(facingOf(foe("fragmento", 0, 0))).toBe(DOWN);
  });
});
