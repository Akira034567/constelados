import { ENEMIES, enemyStats, type EnemyKind } from "../../data/enemies";
import { DOWN, type Dir, type Pos } from "../types";
import { add, alive, cells, enemies, face, inBounds, isAdjacent, unitAt } from "./grid";
import type { BattleEvent, BattleState, Unit } from "./types";

/** Rascunho mutável de uma resolução: o estado (já clonado) e os eventos para a animação. */
export interface Ctx {
  s: BattleState;
  events: BattleEvent[];
}

/** O herói tem pelo menos `level` Despertares. */
export const aw = (u: Unit, level: number) => (u.awakening ?? 0) >= level;

/** Avisa a interface que um poder de Despertar disparou. */
export function proc(ctx: Ctx, u: Unit, level: number): void {
  ctx.events.push({ t: "awaken", id: u.id, level });
}

/** Rodadas do veneno do Escorpião (Acrab, 1º Despertar: +1). */
export const venomTurns = (u: Unit) => (aw(u, 1) ? 3 : 2);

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
  stingBack(ctx, target, opts.source);

  if (target.hp === 0) {
    if (supernova(ctx, target)) return dealt;
    ctx.events.push({ t: "death", id: target.id });
    const source = opts.source;
    if (source && source.side === "hero" && target.side === "enemy") onKill(ctx, source, target);
  } else if (target.kind === "eclipse" && target.phase === 1 && target.hp <= target.maxHp / 2) {
    enterBossPhase2(ctx, target);
  }
  return dealt;
}

/**
 * Peçonha (a regra que o Escorpião ★6 quebra: só se age no próprio turno). Inimigo colado que o
 * atinge é envenenado na hora, se o Escorpião continuar de pé. Raios de longe não contam.
 */
function stingBack(ctx: Ctx, target: Unit, source: Unit | undefined): void {
  if (target.side !== "hero" || target.kind !== "escorpiao" || !alive(target)) return;
  if (!source || source.side !== "enemy" || !alive(source) || !isAdjacent(source, target)) return;
  const to = nearestCell(source, target);
  face(target, target, to);
  ctx.events.push({ t: "attack", id: target.id, to, style: "melee" });
  applyPoison(ctx, source, venomTurns(target));
}

/** A casa do inimigo (que pode ter 2×2) mais perto de quem o ataca. */
function nearestCell(of: Unit, from: Pos): Pos {
  return cells(of).sort((a, b) => Math.abs(a.x - from.x) + Math.abs(a.y - from.y) - (Math.abs(b.x - from.x) + Math.abs(b.y - from.y)))[0]!;
}

/** Abate feito por um herói: Caçada do Órion e Coração Rubro do Escorpião. */
function onKill(ctx: Ctx, source: Unit, victim: Unit): void {
  // Caçada: o primeiro abate do Órion no turno devolve a ação dele.
  if (source.kind === "orion" && ctx.s.phase === "player" && !ctx.s.huntUsed && alive(source)) {
    ctx.s.huntUsed = true;
    source.acted = false;
    ctx.events.push({ t: "refund", id: source.id });
    // Rigel (2º Despertar): volta também a andar.
    if (aw(source, 2)) {
      source.mp = Math.max(source.mp, 2);
      proc(ctx, source, 2);
      ctx.events.push({ t: "buff", id: source.id, label: "+2 mov" });
    }
  }
  // Antares (6º Despertar): o veneno salta para os vizinhos da vítima e a carga volta.
  if (source.kind === "escorpiao" && aw(source, 6)) {
    proc(ctx, source, 6);
    for (const e of enemies(ctx.s)) if (isAdjacent(e, victim)) applyPoison(ctx, e, venomTurns(source));
    if (source.ultCost > 0 && alive(source)) {
      source.ult = Math.min(source.ultCost, source.ult + 2);
      ctx.events.push({ t: "buff", id: source.id, label: "+2 carga" });
    }
  }
}

/**
 * Betelgeuse (6º Despertar do Órion): uma vez por luta, em vez de cair, explode e volta com metade
 * do HP, ferindo os inimigos colados.
 */
function supernova(ctx: Ctx, u: Unit): boolean {
  if (u.side !== "hero" || u.kind !== "orion" || !aw(u, 6) || u.novaUsed) return false;
  u.novaUsed = true;
  u.hp = Math.ceil(u.maxHp / 2);
  ctx.events.push({ t: "supernova", id: u.id, hp: u.hp });
  proc(ctx, u, 6);
  for (const e of enemies(ctx.s)) if (isAdjacent(e, u)) damage(ctx, e, 3, { source: u });
  return true;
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
  // Quem anda fica de frente para onde deu o último passo.
  face(unit, path[path.length - 2]!, tip);
  unit.x = tip.x;
  unit.y = tip.y;
  ctx.events.push({ t: "move", id: unit.id, path });
}

export function applyPoison(ctx: Ctx, unit: Unit, turns: number): void {
  if (!alive(unit)) return;
  unit.poison = Math.max(unit.poison, turns);
  ctx.events.push({ t: "poison", id: unit.id, turns: unit.poison });
}

export function makeEnemy(s: BattleState, kind: EnemyKind, at: Pos, level = 1): Unit {
  const def = ENEMIES[kind];
  const stats = enemyStats(kind, level, s.enemyBoost);
  return {
    id: `e${s.nextId++}`,
    side: "enemy",
    kind,
    x: at.x,
    y: at.y,
    size: def.size,
    hp: stats.hp,
    maxHp: stats.hp,
    atk: stats.atk,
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
    level,
    facing: DOWN,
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
    const minion = makeEnemy(ctx.s, "fragmento", at, boss.level ?? 1);
    ctx.s.units.push(minion);
    ctx.events.push({ t: "spawn", id: minion.id });
  }
}

/** Todas as casas ocupadas por unidades vivas, para checagens rápidas. */
export function occupiedCells(s: BattleState): Pos[] {
  return s.units.filter(alive).flatMap(cells);
}
