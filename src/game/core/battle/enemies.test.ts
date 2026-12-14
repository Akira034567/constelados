import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { ENEMIES, ENEMY_ORDER } from "../../data/enemies";
import { HEROES, heroStats, type HeroId } from "../../data/heroes";
import { DOWN, RIGHT, UP } from "../types";
import { advanceEnemyPhase, applyCommand, createBattle } from "./battle";
import { intentCells, quasarCharging, threatens } from "./enemyAi";
import { byId, enemies, isAdjacent, manhattan } from "./grid";
import { at, board, enemyPhase, foe, hero, hp, skill } from "./testkit";
import type { BattleState, Intent } from "./types";

/** Encerra o turno e resolve só a primeira intenção da fila. */
const firstAttack = (s: BattleState) => advanceEnemyPhase(applyCommand(s, { type: "endTurn" }).state);
const intentOf = (s: BattleState, id: string) => s.intents.find((i) => i.unitId === id);
const full = (id: HeroId) => HEROES[id].stats.hp;

describe("Eclipsados: dados", () => {
  it("são 14 inimigos, 10 deles novos, todos com nome e descrição", () => {
    expect(ENEMY_ORDER).toHaveLength(14);
    expect(new Set(ENEMY_ORDER).size).toBe(14);
    for (const kind of ENEMY_ORDER) {
      expect(ENEMIES[kind].kind).toBe(kind);
      expect(ENEMIES[kind].name.length).toBeGreaterThan(0);
      expect(ENEMIES[kind].desc.length).toBeGreaterThan(20);
    }
  });

  it("todo inimigo aparece em algum encontro", () => {
    const used = new Set(Object.values(ENCOUNTERS).flatMap((e) => e.enemies.map((f) => f.kind)));
    for (const kind of ENEMY_ORDER) expect(used.has(kind)).toBe(true);
  });

  it("o Asteroide entra com armadura 1", () => {
    const s = createBattle({
      heroes: [{ heroId: "corvo", ...heroStats("corvo", 0), maxHp: heroStats("corvo", 0).hp }],
      encounter: ENCOUNTERS.cinturao!,
      seed: "rocha",
    }).state;
    const rocks = enemies(s).filter((e) => e.kind === "asteroide");
    expect(rocks).toHaveLength(2);
    for (const r of rocks) expect(r.armor).toBe(1);
  });
});

describe("Cometa — Investida", () => {
  it("corre até a primeira peça da linha, fere e empurra", () => {
    const comet = foe("cometa", 2, 0);
    const s = firstAttack(board([hero("corvo", 2, 4), comet], [{ unitId: comet.id, kind: "charge", dir: DOWN }])).state;
    expect(at(s, comet.id)).toEqual({ x: 2, y: 3 });
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 5 });
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.cometa.atk);
  });

  it("contra a borda, o empurrão vira colisão", () => {
    const comet = foe("cometa", 2, 0);
    const s = firstAttack(board([hero("corvo", 2, 5), comet], [{ unitId: comet.id, kind: "charge", dir: DOWN }])).state;
    expect(at(s, comet.id)).toEqual({ x: 2, y: 4 });
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.cometa.atk - 1);
  });

  it("a área vai até a primeira peça: quem entra na frente vira o alvo", () => {
    const comet = foe("cometa", 2, 0);
    let s = board([hero("corvo", 2, 5), hero("flecha", 0, 3), comet], [{ unitId: comet.id, kind: "charge", dir: DOWN }]);
    expect(intentCells(s, s.intents[0]!)).toHaveLength(5);
    s = applyCommand(s, { type: "move", unitId: "h:flecha", to: { x: 2, y: 3 } }).state;
    expect(intentCells(s, s.intents[0]!)).toEqual([
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
    ]);
  });

  it("sem ninguém na linha, só anda até a borda", () => {
    const comet = foe("cometa", 0, 0);
    const s = firstAttack(board([hero("corvo", 4, 5), comet], [{ unitId: comet.id, kind: "charge", dir: DOWN }])).state;
    expect(at(s, comet.id)).toEqual({ x: 0, y: 5 });
    expect(hp(s, "h:corvo")).toBe(full("corvo"));
  });

  it("a Provocação do Lince vira a investida para ele", () => {
    const comet = foe("cometa", 0, 3);
    const target = foe("fragmento", 1, 2);
    const s = applyCommand(
      board([hero("lince", 1, 5), comet, target], [{ unitId: comet.id, kind: "charge", dir: DOWN }]),
      skill("h:lince", { x: 1, y: 2 }),
    ).state;
    expect(intentOf(s, comet.id)!.dir).toBe(RIGHT);
  });
});

describe("Meteoro — Queda", () => {
  it("cai a 2 casas, por cima, e espalha quem está colado no impacto", () => {
    const rock = foe("meteoro", 2, 1);
    const s = firstAttack(
      board([hero("corvo", 2, 3), hero("lira", 1, 3), hero("flecha", 2, 2), rock], [{ unitId: rock.id, kind: "lob", dir: DOWN }]),
    ).state;
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.meteoro.atk);
    // A Lira vai 1 casa para fora; a Flecha, no meio, é jogada contra o próprio Meteoro.
    expect(at(s, "h:lira")).toEqual({ x: 0, y: 3 });
    expect(hp(s, "h:lira")).toBe(full("lira"));
    expect(at(s, "h:flecha")).toEqual({ x: 2, y: 2 });
    expect(hp(s, "h:flecha")).toBe(full("flecha") - 1);
    expect(hp(s, rock.id)).toBe(ENEMIES.meteoro.hp - 1);
  });

  it("fora do tabuleiro não cai", () => {
    const rock = foe("meteoro", 2, 1);
    expect(intentCells(board([rock]), { unitId: rock.id, kind: "lob", dir: UP })).toEqual([]);
  });
});

describe("Pulsar — Feixe duplo", () => {
  it("dispara para os dois lados do eixo", () => {
    const star = foe("pulsar", 2, 2);
    const s = firstAttack(
      board([hero("corvo", 0, 2), hero("flecha", 4, 2), hero("lira", 2, 4), star], [{ unitId: star.id, kind: "twin", dir: RIGHT }]),
    ).state;
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.pulsar.atk);
    expect(hp(s, "h:flecha")).toBe(full("flecha") - ENEMIES.pulsar.atk);
    expect(hp(s, "h:lira")).toBe(full("lira"));
  });

  it("girar a mira troca o eixo", () => {
    const star = foe("pulsar", 2, 2);
    const s = board([star]);
    expect(intentCells(s, { unitId: star.id, kind: "twin", dir: UP })).toHaveLength(5);
    expect(intentCells(s, { unitId: star.id, kind: "twin", dir: RIGHT })).toHaveLength(4);
  });
});

describe("Anã Branca — Escudo", () => {
  it("dá 2 de escudo aos aliados colados, até 4, e nada aos heróis nem a si", () => {
    const dwarf = foe("ana_branca", 2, 1);
    const a = foe("fragmento", 1, 1);
    const b = foe("fragmento", 3, 1, { shield: 3 });
    const s = firstAttack(board([hero("corvo", 2, 2), dwarf, a, b], [{ unitId: dwarf.id, kind: "shield", dir: DOWN }])).state;
    expect(byId(s, a.id)!.shield).toBe(2);
    expect(byId(s, b.id)!.shield).toBe(4);
    expect(byId(s, "h:corvo")!.shield).toBe(0);
    expect(byId(s, dwarf.id)!.shield).toBe(0);
  });

  it("procura um aliado para proteger, e o escudo não conta como ameaça", () => {
    const dwarf = foe("ana_branca", 0, 0);
    const turret = foe("quasar", 3, 0);
    const s = enemyPhase(board([hero("corvo", 2, 5, { acted: true, mp: 0 }), dwarf, turret]));
    expect(isAdjacent(byId(s, dwarf.id)!, byId(s, turret.id)!)).toBe(true);
    expect(intentOf(s, dwarf.id)!.kind).toBe("shield");
    expect(threatens("shield")).toBe(false);
  });
});

describe("Magnetar — Repulsão", () => {
  it("empurra em cruz para longe; a colisão dói 1 + o ataque dele", () => {
    const mag = foe("magnetar", 2, 2);
    const s = firstAttack(board([hero("corvo", 2, 3), hero("flecha", 2, 5), mag], [{ unitId: mag.id, kind: "repel", dir: DOWN }])).state;
    // A Flecha, na borda, bate; o Corvo anda 1 e não bate (a fila anda junta, da ponta para dentro).
    expect(at(s, "h:flecha")).toEqual({ x: 2, y: 5 });
    expect(hp(s, "h:flecha")).toBe(full("flecha") - 1 - ENEMIES.magnetar.atk);
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 4 });
    expect(hp(s, "h:corvo")).toBe(full("corvo"));
  });
});

describe("Labareda — Leque", () => {
  it("queima a casa da frente e as duas ao lado dela", () => {
    const flame = foe("labareda", 2, 2);
    const s = firstAttack(
      board([hero("corvo", 1, 3), hero("flecha", 3, 3), hero("lira", 2, 4), flame], [{ unitId: flame.id, kind: "flare", dir: DOWN }]),
    ).state;
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.labareda.atk);
    expect(hp(s, "h:flecha")).toBe(full("flecha") - ENEMIES.labareda.atk);
    expect(hp(s, "h:lira")).toBe(full("lira"));
  });
});

describe("Asteroide — Encontrão", () => {
  it("golpeia e empurra 1 casa", () => {
    const rock = foe("asteroide", 2, 2);
    const s = firstAttack(board([hero("corvo", 2, 3), rock], [{ unitId: rock.id, kind: "bash", dir: DOWN }])).state;
    expect(at(s, "h:corvo")).toEqual({ x: 2, y: 4 });
    expect(hp(s, "h:corvo")).toBe(full("corvo") - ENEMIES.asteroide.atk);
  });

  it("a armadura tira 1 de cada dano", () => {
    const rock = foe("asteroide", 2, 1);
    const s = applyCommand(board([hero("flecha", 2, 5), rock]), skill("h:flecha", { x: 2, y: 1 })).state;
    expect(hp(s, rock.id)).toBe(ENEMIES.asteroide.hp - (HEROES.flecha.stats.atk - 1));
  });
});

describe("Gigante Vermelha — Colapso", () => {
  it("ao cair, fere os heróis das 8 casas em volta; os aliados dela não sentem", () => {
    const giant = foe("gigante", 2, 2, { hp: 1 });
    const minion = foe("fragmento", 1, 1);
    const r = applyCommand(board([hero("corvo", 2, 3), hero("flecha", 3, 3), giant, minion]), skill("h:corvo", { x: 2, y: 2 }));
    const blast = ENEMIES.gigante.atk + 1;
    expect(r.events.some((e) => e.t === "collapse")).toBe(true);
    expect(hp(r.state, "h:corvo")).toBe(full("corvo") - blast);
    expect(hp(r.state, "h:flecha")).toBe(full("flecha") - blast);
    expect(hp(r.state, minion.id)).toBe(ENEMIES.fragmento.hp);
  });

  it("sem fogo amigo, o colapso não derruba outra Gigante (não há cadeia)", () => {
    const a = foe("gigante", 2, 2, { hp: 1 });
    const b = foe("gigante", 1, 1, { hp: 3 });
    const far = foe("fragmento", 0, 0);
    const r = applyCommand(board([hero("corvo", 2, 3), a, b, far]), skill("h:corvo", { x: 2, y: 2 }));
    expect(r.events.filter((e) => e.t === "collapse")).toHaveLength(1);
    expect(hp(r.state, b.id)).toBe(3);
    expect(hp(r.state, far.id)).toBe(ENEMIES.fragmento.hp);
  });
});

describe("Espectro — Salto", () => {
  it("salta por cima de uma parede para golpear", () => {
    const ghost = foe("espectro", 2, 0);
    const walls = [foe("quasar", 1, 1), foe("quasar", 2, 1), foe("quasar", 3, 1)];
    const r = applyCommand(board([hero("corvo", 2, 4, { acted: true, mp: 0 }), ghost, ...walls]), { type: "endTurn" });
    let s = r.state;
    const events = [];
    while (s.phase === "enemy") {
      const step = advanceEnemyPhase(s);
      events.push(...step.events);
      s = step.state;
    }
    expect(manhattan(byId(s, ghost.id)!, byId(s, "h:corvo")!)).toBe(1);
    expect(events.some((e) => e.t === "teleport" && e.id === ghost.id)).toBe(true);
    expect(intentCells(s, intentOf(s, ghost.id)!)).toContainEqual({ x: 2, y: 4 });
  });
});

describe("Quasar — Raio largo", () => {
  it("carrega numa rodada e dispara na outra, em 3 faixas", () => {
    const q = foe("quasar", 2, 0);
    let s = enemyPhase(board([hero("corvo", 1, 4, { acted: true, mp: 0 }), hero("lira", 4, 5), q]));
    // Primeira rodada: carregando, sem intenção.
    expect(intentOf(s, q.id)).toBeUndefined();
    expect(quasarCharging(byId(s, q.id)!)).toBe(true);
    s = enemyPhase(s);
    const intent = intentOf(s, q.id) as Intent;
    expect(intent.kind).toBe("wide");
    expect(intentCells(s, intent)).toHaveLength(15);
    // Não anda nunca.
    expect(at(s, q.id)).toEqual({ x: 2, y: 0 });
    const before = hp(s, "h:corvo");
    s = enemyPhase(s);
    expect(hp(s, "h:corvo")).toBe(before - ENEMIES.quasar.atk);
    expect(hp(s, "h:lira")).toBe(full("lira"));
    expect(intentOf(s, q.id)).toBeUndefined();
  });
});
