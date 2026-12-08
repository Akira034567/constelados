import { ENEMIES, type EnemyKind } from "../../data/enemies";
import type { Dir, Pos } from "../types";
import { add, alive, cells, inBounds, unitAt } from "./grid";
import type { BattleEvent, BattleState, Unit } from "./types";

/** Rascunho mutável de uma resolução: o estado (já clonado) e os eventos para a animação. */
export interface Ctx {
  s: BattleState;
  events: BattleEvent[];
}

export interface DamageOptions {
  source?: Unit;
  /** Ignora armadura e escudo (veneno, execução). */
  pierce?: boolean;
}

export function damage(ctx: Ctx, target: Unit, amount: number, opts: DamageOptions = {}): number {
  if (!alive(target) || amount <= 0) return 0;
  let dealt = opts.pierce ? amount : Math.max(1, amount - target.armor);
  let blocked = 0;
  if (!opts.pierce && target.shield > 0) {
    blocked = Math.min(target.shield, dealt);
    target.shield -= blocked;
    dealt -= blocked;
  }
  target.hp = Math.max(0, target.hp - dealt);
  ctx.events.push({ t: "damage", id: target.id, amount: dealt, hp: target.hp, blocked });
  if (dealt > 0 && target.ultCost > 0) target.ult = Math.min(target.ultCost, target.ult + 1);

  if (target.hp === 0) {
    ctx.events.push({ t: "death", id: target.id });
    const source = opts.source;
    // Caçada: o primeiro abate do Órion no turno devolve a ação dele.
    if (source && source.kind === "orion" && target.side === "enemy" && !ctx.s.huntUsed && alive(source)) {
      ctx.s.huntUsed = true;
      source.acted = false;
      ctx.events.push({ t: "refund", id: source.id });
    }
  } else if (target.kind === "eclipse" && target.phase === 1 && target.hp <= target.maxHp / 2) {
    enterBossPhase2(ctx, target);
  }
  return dealt;
}

export function heal(ctx: Ctx, target: Unit, amount: number): number {
  if (!alive(target)) return 0;
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  ctx.events.push({ t: "heal", id: target.id, amount: healed, hp: target.hp });
  return healed;
}

/**
 * Empurra 1 casa. Contra a borda ou contra outra unidade, ninguém se move e há colisão: 1 de dano
 * (+`bonus`) para o empurrado e para quem estava no caminho. Unidades imóveis ignoram o empurrão.
 */
export function push(ctx: Ctx, unit: Unit, dir: Dir, opts: { bonus?: number; source?: Unit } = {}): boolean {
  if (!alive(unit)) return false;
  if (unit.immovable) {
    ctx.events.push({ t: "bump", id: unit.id, dir });
    return false;
  }
  const collision = 1 + (opts.bonus ?? 0);
  const to = add(unit, dir);
  if (!inBounds(ctx.s, to)) {
    ctx.events.push({ t: "bump", id: unit.id, dir });
    damage(ctx, unit, collision, { source: opts.source });
    return false;
  }
  const blocker = unitAt(ctx.s, to);
  if (blocker && blocker !== unit) {
    ctx.events.push({ t: "bump", id: unit.id, dir });
    damage(ctx, unit, collision, { source: opts.source });
    damage(ctx, blocker, collision, { source: opts.source });
    return false;
  }
  const from = { x: unit.x, y: unit.y };
  unit.x = to.x;
  unit.y = to.y;
  ctx.events.push({ t: "push", id: unit.id, from, to });
  return true;
}

export function teleport(ctx: Ctx, unit: Unit, to: Pos): void {
  const from = { x: unit.x, y: unit.y };
  unit.x = to.x;
  unit.y = to.y;
  ctx.events.push({ t: "teleport", id: unit.id, from, to });
}

export function moveAlong(ctx: Ctx, unit: Unit, path: Pos[]): void {
  const tip = path[path.length - 1];
  if (!tip || path.length < 2) return;
  unit.x = tip.x;
  unit.y = tip.y;
  ctx.events.push({ t: "move", id: unit.id, path });
}

export function applyPoison(ctx: Ctx, unit: Unit, turns: number): void {
  if (!alive(unit)) return;
  unit.poison = Math.max(unit.poison, turns);
  ctx.events.push({ t: "poison", id: unit.id, turns: unit.poison });
}

export function makeEnemy(s: BattleState, kind: EnemyKind, at: Pos): Unit {
  const def = ENEMIES[kind];
  return {
    id: `e${s.nextId++}`,
    side: "enemy",
    kind,
    x: at.x,
    y: at.y,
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
  };
}

/** Casas livres da metade de cima, mais perto do centro primeiro. */
export function freeSpawnCells(s: BattleState): Pos[] {
  const out: Pos[] = [];
  for (let y = 0; y < Math.ceil(s.h / 2); y++) for (let x = 0; x < s.w; x++) if (!unitAt(s, { x, y })) out.push({ x, y });
  const center = (s.w - 1) / 2;
  return out.sort((a, b) => a.y - b.y || Math.abs(a.x - center) - Math.abs(b.x - center));
}

function enterBossPhase2(ctx: Ctx, boss: Unit): void {
  boss.phase = 2;
  boss.atk += 1;
  ctx.events.push({ t: "bossPhase", id: boss.id });
  for (const at of freeSpawnCells(ctx.s).slice(0, 2)) {
    const minion = makeEnemy(ctx.s, "fragmento", at);
    ctx.s.units.push(minion);
    ctx.events.push({ t: "spawn", id: minion.id });
  }
}

/** Todas as casas ocupadas por unidades vivas, para checagens rápidas. */
export function occupiedCells(s: BattleState): Pos[] {
  return s.units.filter(alive).flatMap(cells);
}
