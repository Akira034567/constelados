import { Rng } from "../rng";
import { DIRS, DOWN, type Pos } from "../types";
import { aw, damage, moveAlong, push, teleport, type Ctx } from "./effects";
import { add, alive, cells, enemies, heroes, line, manhattan, neighbors, opposite, unitAt, unitsOn, reachable } from "./grid";
import type { BattleState, Intent, IntentKind, Unit } from "./types";

/** Peçonha: quanto o veneno tira do ataque inimigo (Girtab, 3º Despertar do Escorpião: 2). */
export function venomWeaken(s: BattleState): number {
  return s.units.some((h) => h.side === "hero" && h.kind === "escorpiao" && aw(h, 3)) ? 2 : 1;
}

/** Dano que a intenção vai causar agora (o veneno do Escorpião enfraquece). */
export function intentDamage(s: BattleState, u: Unit): number {
  return Math.max(1, u.atk - (u.poison > 0 ? venomWeaken(s) : 0));
}

/** Casas que a intenção atinge a partir da posição ATUAL da unidade. */
export function intentCells(s: BattleState, intent: Intent): Pos[] {
  const u = s.units.find((unit) => unit.id === intent.unitId);
  if (!u || !alive(u)) return [];
  return cellsFor(s, u, intent.kind, intent.dir);
}

function cellsFor(s: BattleState, u: Unit, kind: IntentKind, dir: Intent["dir"]): Pos[] {
  switch (kind) {
    case "strike": {
      const p = add(u, dir);
      return p.x >= 0 && p.y >= 0 && p.x < s.w && p.y < s.h ? [p] : [];
    }
    case "beam":
      return line(s, u, dir);
    case "pull":
      return DIRS.flatMap((d) => line(s, u, d, 3));
    case "umbra": {
      const out: Pos[] = [];
      for (let x = u.x; x < u.x + u.size; x++) for (let y = u.y + u.size; y < s.h; y++) out.push({ x, y });
      return out;
    }
    case "corona":
      return neighbors(s, u);
  }
}

// ------------------------------------------------------------------ execução

export function executeIntent(ctx: Ctx, u: Unit, intent: Intent): void {
  const s = ctx.s;
  const dmg = intentDamage(s, u);
  switch (intent.kind) {
    case "strike": {
      const [p] = cellsFor(s, u, "strike", intent.dir);
      if (!p) break;
      ctx.events.push({ t: "attack", id: u.id, to: p, style: "dark" });
      const target = unitAt(s, p);
      if (target) damage(ctx, target, dmg, { source: u });
      break;
    }
    case "beam": {
      const ray = cellsFor(s, u, "beam", intent.dir);
      if (ray.length === 0) break;
      ctx.events.push({ t: "attack", id: u.id, to: ray[0]!, style: "dark" });
      ctx.events.push({ t: "beam", from: { x: u.x, y: u.y }, to: ray[ray.length - 1]!, style: "dark" });
      for (const target of unitsOn(s, ray)) damage(ctx, target, dmg, { source: u });
      break;
    }
    case "pull": {
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y }, style: "dark" });
      for (const d of DIRS) {
        // Do mais perto para o mais longe, para a fila andar junta; quem já está colado fica.
        for (const target of unitsOn(s, line(s, u, d, 3))) {
          if (manhattan(target, u) >= 2) push(ctx, target, opposite(d), { source: u });
        }
      }
      for (const p of neighbors(s, u)) {
        const target = unitAt(s, p);
        if (target && target !== u) damage(ctx, target, dmg, { source: u });
      }
      break;
    }
    case "umbra": {
      const area = cellsFor(s, u, "umbra", DOWN);
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y + u.size }, style: "dark" });
      for (let x = u.x; x < u.x + u.size; x++) ctx.events.push({ t: "beam", from: { x, y: u.y + 1 }, to: { x, y: s.h - 1 }, style: "dark" });
      for (const target of unitsOn(s, area)) damage(ctx, target, dmg, { source: u });
      break;
    }
    case "corona": {
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y }, style: "dark" });
      for (const target of unitsOn(s, neighbors(s, u))) damage(ctx, target, dmg, { source: u });
      break;
    }
  }
  u.cycle++;
}

// ------------------------------------------------------------------ planejamento

/** Nota de uma intenção vista de onde a unidade está agora. */
function score(s: BattleState, u: Unit, kind: IntentKind, dir: Intent["dir"]): number {
  const dmg = intentDamage(s, u);
  let total = 0;
  const area = cellsFor(s, u, kind, dir);
  const hit = kind === "pull" ? unitsOn(s, neighbors(s, u)) : unitsOn(s, area);
  for (const target of hit) {
    if (target === u) continue;
    if (target.side === "hero") total += 10 + (dmg >= target.hp ? 6 : 0) + (target.maxHp - target.hp) * 0.2;
    else total -= 6;
  }
  if (kind === "pull") total += unitsOn(s, area).filter((t) => t.side === "hero").length * 4;
  // Sem alvo, avança: fica mais perto do herói mais próximo.
  const nearest = Math.min(...heroes(s).map((h) => manhattan(h, u)), 99);
  total -= nearest * 0.6;
  // E mira para o lado dele: a ameaça telegrafada fica onde o jogador quer passar. Mirar para
  // fora do tabuleiro é desperdiçar o turno.
  const aimed = area[0];
  if (kind !== "pull") total -= aimed ? Math.min(...heroes(s).map((h) => manhattan(h, aimed)), 99) * 0.15 : 5;
  // A Lente prefere atirar de longe.
  if (kind === "beam" && nearest <= 1) total -= 2;
  return total;
}

const INTENTS_BY_KIND: Record<string, IntentKind[]> = {
  fragmento: ["strike"],
  lente: ["beam"],
  buraco: ["pull"],
};

function planUnit(ctx: Ctx, u: Unit, rng: Rng): Intent {
  const s = ctx.s;
  if (u.kind === "eclipse") return planBoss(ctx, u, rng);

  const kinds = INTENTS_BY_KIND[u.kind] ?? ["strike"];
  const start = { x: u.x, y: u.y };
  let best: { path: Pos[]; intent: Intent; value: number } | null = null;
  for (const path of reachable(s, u, u.move).values()) {
    const tip = path[path.length - 1]!;
    u.x = tip.x;
    u.y = tip.y;
    for (const kind of kinds) {
      for (const dir of kind === "pull" ? [DOWN] : DIRS) {
        // O desempate aleatório é minúsculo: só decide entre jogadas de mesma nota.
        const value = score(s, u, kind, dir) - (path.length - 1) * 0.05 + rng.next() * 0.01;
        if (!best || value > best.value) best = { path, intent: { unitId: u.id, kind, dir }, value };
      }
    }
  }
  u.x = start.x;
  u.y = start.y;
  if (best) moveAlong(ctx, u, best.path);
  return best?.intent ?? { unitId: u.id, kind: kinds[0]!, dir: DOWN };
}

/** O Eclipse só desliza na horizontal e alterna Umbra e Corona. */
function planBoss(ctx: Ctx, u: Unit, rng: Rng): Intent {
  const s = ctx.s;
  const kind: IntentKind = u.cycle % 2 === 0 ? "umbra" : "corona";
  const start = { x: u.x, y: u.y };
  let bestX = u.x;
  let bestValue = -Infinity;
  for (const x of [u.x, u.x - 1, u.x + 1]) {
    if (x < 0 || x + u.size > s.w) continue;
    u.x = x;
    const blocked = cells(u).some((p) => {
      const other = unitAt(s, p);
      return other && other !== u;
    });
    if (blocked) continue;
    const value = score(s, u, kind, DOWN) + rng.next() * 0.01;
    if (value > bestValue) {
      bestValue = value;
      bestX = x;
    }
  }
  u.x = start.x;
  if (bestX !== start.x) teleport(ctx, u, { x: bestX, y: u.y });
  return { unitId: u.id, kind, dir: DOWN };
}

/** Todos os inimigos se posicionam e telegrafam, um de cada vez (quem vem antes ocupa a casa). */
export function planEnemies(ctx: Ctx): void {
  const rng = new Rng(ctx.s.rng);
  ctx.s.intents = [];
  for (const u of enemies(ctx.s)) {
    const intent = planUnit(ctx, u, rng);
    // Golpe e laser: o inimigo já fica de frente para onde vai atacar (depois de andar até lá).
    if (intent.kind === "strike" || intent.kind === "beam") u.facing = intent.dir;
    ctx.s.intents.push(intent);
    ctx.events.push({ t: "intent", id: u.id });
  }
  ctx.s.rng = rng.state;
}
