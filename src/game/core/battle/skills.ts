import type { HeroId } from "../../data/heroes";
import { DIRS, type Dir, type Pos } from "../types";
import { applyPoison, damage, heal, moveAlong, push, teleport, type Ctx } from "./effects";
import {
  add,
  alive,
  cells,
  dirTo,
  dirToward,
  enemies,
  heroes,
  inBounds,
  isAdjacent,
  line,
  living,
  manhattan,
  neighbors,
  occupies,
  rotateCw,
  same,
  unitAt,
  unitsOn,
} from "./grid";
import type { BattleState, FxStyle, Unit } from "./types";

export interface SkillLogic {
  /** Quantos alvos o jogador escolhe. */
  steps: number;
  style: FxStyle;
  /** Alvos válidos para a próxima escolha, dadas as anteriores. */
  targets(s: BattleState, u: Unit, picks: Pos[]): Pos[];
  resolve(ctx: Ctx, u: Unit, picks: Pos[]): void;
}

const here = (u: Unit): Pos => ({ x: u.x, y: u.y });
const enemyAt = (s: BattleState, p: Pos) => {
  const other = unitAt(s, p);
  return other && other.side === "enemy" ? other : undefined;
};
const adjacentEnemyCells = (s: BattleState, u: Unit) => neighbors(s, u).filter((p) => enemyAt(s, p));
/** Direção da escolha a partir do herói. A escolha sempre vem de `targets`, então está alinhada. */
const pickDir = (u: Unit, pick: Pos): Dir => dirTo(here(u), pick) ?? dirToward(here(u), pick);

// ------------------------------------------------------------------ Lince

function dashPlan(s: BattleState, u: Unit, d: Dir) {
  const path: Pos[] = [here(u)];
  let p = here(u);
  for (let i = 0; i < 2; i++) {
    const n = add(p, d);
    if (!inBounds(s, n) || unitAt(s, n)) break;
    p = n;
    path.push(n);
  }
  const ahead = add(p, d);
  const hit = inBounds(s, ahead) ? enemyAt(s, ahead) : undefined;
  if (path.length === 1 && !hit) return null;
  return { path, hit, target: hit ? ahead : p };
}

/** Provocar: inimigos colados no Lince viram a mira para ele. */
function taunt(ctx: Ctx, u: Unit) {
  for (const e of enemies(ctx.s)) {
    if (!isAdjacent(e, u)) continue;
    const intent = ctx.s.intents.find((i) => i.unitId === e.id);
    if (!intent || (intent.kind !== "strike" && intent.kind !== "beam")) continue;
    intent.dir = dirTo(here(e), here(u)) ?? dirToward(here(e), here(u));
    ctx.events.push({ t: "taunt", id: e.id, by: u.id });
  }
}

const lince: SkillLogic = {
  steps: 1,
  style: "melee",
  targets: (s, u) => DIRS.map((d) => dashPlan(s, u, d)?.target).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const plan = dashPlan(ctx.s, u, pickDir(u, pick!));
    if (!plan) return;
    const d = pickDir(u, pick!);
    moveAlong(ctx, u, plan.path);
    if (plan.hit) {
      ctx.events.push({ t: "attack", id: u.id, to: plan.target, style: "melee" });
      damage(ctx, plan.hit, u.atk, { source: u });
      push(ctx, plan.hit, d, { source: u });
    }
    taunt(ctx, u);
  },
};

// ------------------------------------------------------------------ Flecha

function firstInLine(s: BattleState, u: Unit, d: Dir, range: number) {
  for (const p of line(s, here(u), d, range)) {
    const other = unitAt(s, p);
    if (other) return { unit: other, at: p };
  }
  return null;
}

const flecha: SkillLogic = {
  steps: 1,
  style: "shot",
  targets: (s, u) =>
    DIRS.map((d) => firstInLine(s, u, d, 4))
      .filter((hit) => hit && hit.unit.side === "enemy")
      .map((hit) => hit!.at),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "shot" });
    ctx.events.push({ t: "beam", from: here(u), to: pick!, style: "shot" });
    damage(ctx, target, u.atk, { source: u });
  },
};

// ------------------------------------------------------------------ Corvo

const corvo: SkillLogic = {
  steps: 1,
  style: "melee",
  targets: (s, u) => adjacentEnemyCells(s, u),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    const isolated = living(ctx.s).every((o) => o === target || o === u || !isAdjacent(o, target));
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "melee" });
    damage(ctx, target, u.atk + (isolated ? 2 : 0), { source: u });
  },
};

// ------------------------------------------------------------------ Lira

const lira: SkillLogic = {
  steps: 1,
  style: "magic",
  targets: (s, u) => heroes(s).filter((h) => manhattan(here(h), here(u)) <= 3).map(here),
  resolve(ctx, u, [pick]) {
    const ally = unitAt(ctx.s, pick!);
    if (!ally || ally.side !== "hero") return;
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "magic" });
    heal(ctx, ally, 4);
    // Ressonância: quem ainda não agiu ganha uma casa a mais neste turno.
    if (!ally.acted) {
      ally.mp += 1;
      ctx.events.push({ t: "buff", id: ally.id, label: "+1 mov" });
    }
  },
};

// ------------------------------------------------------------------ Cisne

const cisne: SkillLogic = {
  steps: 1,
  style: "magic",
  targets: (s, u) => (DIRS.some((d) => inBounds(s, add(u, d)) && unitAt(s, add(u, d))) ? [here(u)] : []),
  resolve(ctx, u) {
    ctx.events.push({ t: "attack", id: u.id, to: here(u), style: "magic" });
    // Junta antes de empurrar: um empurrão não pode fazer a mesma unidade ser processada duas vezes.
    const around = DIRS.map((d) => ({ d, unit: inBounds(ctx.s, add(u, d)) ? unitAt(ctx.s, add(u, d)) : undefined })).filter(
      (entry): entry is { d: Dir; unit: Unit } => !!entry.unit,
    );
    for (const { d, unit } of around) {
      if (unit.side === "enemy") damage(ctx, unit, u.atk, { source: u });
      if (alive(unit)) push(ctx, unit, d, { bonus: 1, source: u });
    }
  },
};

// ------------------------------------------------------------------ Escorpião

const escorpiao: SkillLogic = {
  steps: 1,
  style: "melee",
  targets: (s, u) => adjacentEnemyCells(s, u),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "melee" });
    damage(ctx, target, u.atk, { source: u });
    applyPoison(ctx, target, 2);
    // Atravessa: cai na primeira casa depois da pegada do alvo, se estiver livre.
    let behind = pick!;
    while (occupies(target, behind)) behind = add(behind, d);
    if (inBounds(ctx.s, behind) && !unitAt(ctx.s, behind)) moveAlong(ctx, u, [here(u), pick!, behind]);
  },
};

const escorpiaoUlt: SkillLogic = {
  steps: 1,
  style: "dark",
  targets: (s, u) =>
    enemies(s)
      .filter((e) => e.poison > 0 && (isAdjacent(e, u) || neighbors(s, e).some((p) => !unitAt(s, p))))
      .flatMap(cells),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    if (!isAdjacent(target, u)) {
      const landing = neighbors(ctx.s, target)
        .filter((p) => !unitAt(ctx.s, p))
        .sort((a, b) => manhattan(a, here(u)) - manhattan(b, here(u)))[0];
      if (landing) teleport(ctx, u, landing);
    }
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "dark" });
    damage(ctx, target, 4, { source: u });
    if (alive(target) && target.hp <= Math.floor(target.maxHp * 0.3)) {
      damage(ctx, target, target.hp, { source: u, pierce: true });
    }
  },
};

// ------------------------------------------------------------------ Cassiopeia

const swappable = (s: BattleState, u: Unit) => living(s).filter((o) => !o.immovable && manhattan(here(o), here(u)) <= 3);

/** Espelho: inimigo que ela tira do lugar leva 1 de dano. */
function mirror(ctx: Ctx, u: Unit, moved: Unit[]) {
  for (const unit of moved) if (unit.side === "enemy") damage(ctx, unit, 1, { source: u });
}

const cassiopeia: SkillLogic = {
  steps: 2,
  style: "magic",
  targets: (s, u, picks) => {
    const options = swappable(s, u).map(here);
    if (picks.length === 0) return options.length >= 2 ? options : [];
    return options.filter((p) => !same(p, picks[0]!));
  },
  resolve(ctx, u, [first, second]) {
    const a = unitAt(ctx.s, first!);
    const b = unitAt(ctx.s, second!);
    if (!a || !b || a === b) return;
    ctx.events.push({ t: "attack", id: u.id, to: first!, style: "magic" });
    teleport(ctx, a, second!);
    teleport(ctx, b, first!);
    mirror(ctx, u, [a, b]);
  },
};

function areaAround(c: Pos): Pos[] {
  const out: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push({ x: c.x + dx, y: c.y + dy });
  return out;
}

const cassiopeiaUlt: SkillLogic = {
  steps: 1,
  style: "gold",
  targets(s, u) {
    const out: Pos[] = [];
    for (let y = 1; y < s.h - 1; y++) {
      for (let x = 1; x < s.w - 1; x++) {
        const c = { x, y };
        if (manhattan(c, here(u)) > 3) continue;
        const inside = unitsOn(s, areaAround(c));
        if (inside.length === 0 || inside.some((o) => o.immovable)) continue;
        out.push(c);
      }
    }
    return out;
  },
  resolve(ctx, u, [c]) {
    const center = c!;
    ctx.events.push({ t: "rotate", center });
    const inside = unitsOn(ctx.s, areaAround(center));
    // Horário na tela (y para baixo): (dx, dy) → (−dy, dx). É uma permutação da área: não há conflito.
    const moves = inside.map((unit) => {
      const dx = unit.x - center.x;
      const dy = unit.y - center.y;
      return { unit, to: { x: center.x - dy, y: center.y + dx } };
    });
    const moved: Unit[] = [];
    for (const { unit, to } of moves) {
      if (same(to, here(unit))) continue;
      teleport(ctx, unit, to);
      moved.push(unit);
      const intent = ctx.s.intents.find((i) => i.unitId === unit.id);
      if (intent) intent.dir = rotateCw(intent.dir);
    }
    mirror(ctx, u, moved);
  },
};

// ------------------------------------------------------------------ Órion

const orion: SkillLogic = {
  steps: 1,
  style: "gold",
  targets: (s, u) =>
    DIRS.map((d) => line(s, here(u), d, 5).find((p) => enemyAt(s, p))).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const ray = line(ctx.s, here(u), d, 5);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    // Perfurante e seletivo: atravessa aliados sem feri-los.
    for (const target of unitsOn(ctx.s, ray)) if (target.side === "enemy") damage(ctx, target, u.atk, { source: u });
  },
};

const orionUlt: SkillLogic = {
  steps: 3,
  style: "gold",
  targets: (s) => enemies(s).flatMap(cells),
  resolve(ctx, u, picks) {
    for (const pick of picks) {
      const target = enemyAt(ctx.s, pick);
      // Um alvo que já caiu nos tiros anteriores desperdiça o tiro (a prévia mostra isso).
      if (!target) continue;
      ctx.events.push({ t: "beam", from: here(u), to: pick, style: "gold" });
      damage(ctx, target, u.atk, { source: u });
    }
  },
};

export const SKILLS: Record<HeroId, { skill: SkillLogic; ult?: SkillLogic }> = {
  lince: { skill: lince },
  flecha: { skill: flecha },
  corvo: { skill: corvo },
  lira: { skill: lira },
  cisne: { skill: cisne },
  escorpiao: { skill: escorpiao, ult: escorpiaoUlt },
  cassiopeia: { skill: cassiopeia, ult: cassiopeiaUlt },
  orion: { skill: orion, ult: orionUlt },
};
