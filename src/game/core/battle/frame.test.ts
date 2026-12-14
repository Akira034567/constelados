import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import { heroSetup } from "../party";
import { advanceEnemyPhase, applyCommand, createBattle, moveOptions, skillTargets } from "./battle";
import { flipBattle, flipCommand, flipEvents, flipPos } from "./frame";
import { byId, key } from "./grid";
import { foe, hero, skill } from "./testkit";
import type { BattleState, Command } from "./types";

/**
 * O estado girado 180° (a vista do time 1 no duelo): o motor aceita e devolve as casas da vista e
 * resolve por dentro no absoluto. Tudo aqui é PvE, de propósito: o giro não depende do duelo.
 */

const battle = (): BattleState =>
  createBattle({
    heroes: [heroSetup({ heroId: "lince", awakening: 0 }, 0), heroSetup({ heroId: "dragao", awakening: 0 }, 1), heroSetup({ heroId: "corvo", awakening: 0 }, 2)],
    encounter: ENCOUNTERS["eclipse-galactico"]!,
    seed: "giro",
  }).state;

describe("referencial girado", () => {
  it("girar duas vezes devolve o mesmo estado (com chefe 2×2, Dragão, destroços e intenções)", () => {
    const s = battle();
    expect(s.walls?.length).toBeGreaterThan(0);
    const turned = flipBattle(s);
    expect(turned.flipped).toBe(true);
    expect(flipBattle(turned)).toEqual(s);
    // O chefe 2×2 continua cobrindo as mesmas casas, giradas.
    const boss = s.units.find((u) => u.kind === "eclipse")!;
    const seen = byId(turned, boss.id)!;
    expect(seen).toMatchObject({ x: s.w - 2 - boss.x, y: s.h - 2 - boss.y });
  });

  it("mover e mirar na vista é o mesmo que no absoluto, girado", () => {
    const s = battle();
    const view = flipBattle(s);
    const flip = (p: { x: number; y: number }) => flipPos(s, p);
    const absMoves = [...moveOptions(s, "h:corvo").keys()];
    const viewMoves = [...moveOptions(view, "h:corvo").values()].map((path) => key(flip(path[path.length - 1]!)));
    expect(viewMoves).toEqual(absMoves);
    for (const id of ["h:corvo", "h:dragao", "h:lince"]) {
      expect(skillTargets(view, id, "skill").map(flip)).toEqual(skillTargets(s, id, "skill"));
    }
    const to = [...moveOptions(s, "h:corvo").values()][0]!.at(-1)!;
    const cmd: Command = { type: "move", unitId: "h:corvo", to };
    const abs = applyCommand(s, cmd);
    const seen = applyCommand(view, flipCommand(s, cmd));
    expect(seen.state).toEqual(flipBattle(abs.state));
    expect(seen.events).toEqual(flipEvents(abs.state, abs.events));
  });

  it("a fase inimiga também roda num estado girado", () => {
    const s = applyCommand(battle(), { type: "endTurn" }).state;
    const abs = advanceEnemyPhase(s);
    const seen = advanceEnemyPhase(flipBattle(s));
    expect(seen.state).toEqual(flipBattle(abs.state));
    expect(seen.events).toEqual(flipEvents(abs.state, abs.events));
  });

  it("habilidade com empurrão: os eventos de deslocamento e batida giram junto", () => {
    const s: BattleState = {
      w: 5,
      h: 6,
      turn: 1,
      turnGoal: 5,
      phase: "player",
      units: [hero("lince", 2, 5), foe("fragmento", 2, 3)],
      intents: [],
      rng: [1, 2, 3, 4],
      nextId: 10,
      huntUsed: false,
      enemyCursor: 0,
    };
    const abs = applyCommand(s, skill("h:lince", { x: 2, y: 3 }));
    const seen = applyCommand(flipBattle(s), skill("h:lince", flipPos(s, { x: 2, y: 3 })));
    expect(seen.state).toEqual(flipBattle(abs.state));
    expect(seen.events.some((e) => e.t === "push" || e.t === "bump")).toBe(true);
  });
});
