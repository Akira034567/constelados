/** Montagem de tabuleiros para os testes de batalha. */
import { ultCostFor } from "../../data/awakenings";
import { ENEMIES, type EnemyKind } from "../../data/enemies";
import { HEROES, type HeroId } from "../../data/heroes";
import { seedState } from "../rng";
import { DIRS, type Pos } from "../types";
import { advanceEnemyPhase, applyCommand, moveOptions } from "./battle";
import { add, byId, cells, enemies, inBounds, key, same } from "./grid";
import type { BattleState, Command, Intent, Unit } from "./types";

export function hero(kind: HeroId, x: number, y: number, extra: Partial<Unit> = {}): Unit {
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
    ultCost: ultCostFor(kind, extra.awakening ?? 0),
    poison: 0,
    immovable: false,
    phase: 1,
    cycle: 0,
    awakening: 0,
    ...extra,
  };
}

let enemySeq = 0;
export function foe(kind: EnemyKind, x: number, y: number, extra: Partial<Unit> = {}): Unit {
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
    armor: def.armor ?? 0,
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

export function board(units: Unit[], intents: Intent[] = []): BattleState {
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

export const at = (s: BattleState, id: string): Pos => {
  const u = byId(s, id)!;
  return { x: u.x, y: u.y };
};
export const hp = (s: BattleState, id: string) => byId(s, id)!.hp;
export const skill = (unitId: string, ...picks: Pos[]): Command => ({ type: "skill", unitId, slot: "skill", picks });
export const ult = (unitId: string, ...picks: Pos[]): Command => ({ type: "skill", unitId, slot: "ult", picks });

/** Roda a fase inimiga inteira até o próximo turno do jogador (ou o fim da luta). */
export function enemyPhase(s: BattleState): BattleState {
  let current = applyCommand(s, { type: "endTurn" }).state;
  let guard = 0;
  while (current.phase === "enemy") {
    current = advanceEnemyPhase(current).state;
    if (++guard > 50) throw new Error("fase inimiga não termina");
  }
  return current;
}

/**
 * Passos até o inimigo mais próximo, contornando os destroços (e não as peças, que saem do lugar).
 * Em linha reta, o bot parava atrás de um muro sem achar a brecha.
 */
function walkGap(s: BattleState): (p: Pos) => number {
  const dist = new Map<string, number>();
  let frontier = enemies(s).flatMap(cells);
  for (const c of frontier) dist.set(key(c), 0);
  for (let d = 1; frontier.length > 0; d++) {
    const next: Pos[] = [];
    for (const c of frontier)
      for (const dir of DIRS) {
        const n = add(c, dir);
        if (!inBounds(s, n) || dist.has(key(n))) continue;
        dist.set(key(n), d);
        next.push(n);
      }
    frontier = next;
  }
  return (p) => dist.get(key(p)) ?? Infinity;
}

/**
 * Bot: sem alvo para a habilidade, o herói anda até a casa alcançável mais perto do inimigo mais
 * próximo, andando (nos tabuleiros grandes, com destroços, ficar parado empata para sempre).
 */
export function approach(s: BattleState, unitId: string): BattleState {
  const u = byId(s, unitId);
  if (!u || enemies(s).length === 0) return s;
  const gap = walkGap(s);
  let best: Pos = { x: u.x, y: u.y };
  for (const path of moveOptions(s, unitId).values()) {
    const tip = path[path.length - 1]!;
    if (gap(tip) < gap(best)) best = tip;
  }
  return same(best, u) ? s : applyCommand(s, { type: "move", unitId, to: best }).state;
}
