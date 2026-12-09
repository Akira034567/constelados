import type { HeroId } from "../../data/heroes";
import { DIRS, DOWN, LEFT, RIGHT, type Dir, type Pos } from "../types";
import { applyPoison, aw, damage, heal, moveAlong, proc, push, teleport, venomTurns, type Ctx } from "./effects";
import {
  add,
  alive,
  cells,
  dirTo,
  dirToward,
  enemies,
  facingOf,
  heroes,
  inBounds,
  isAdjacent,
  line,
  living,
  manhattan,
  neighbors,
  occupies,
  same,
  unitAt,
  unitsOn,
} from "./grid";
import type { BattleState, FxStyle, Unit } from "./types";

export interface SkillLogic {
  /** Quantos alvos o jogador escolhe. */
  steps: number;
  /**
   * Como a mira por arrasto encaixa: `dir` aponta uma das 4 direções a partir do herói (cada direção
   * tem no máximo um alvo); `cell` encaixa no alvo válido mais perto do dedo.
   */
  aim: "dir" | "cell";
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
    e.facing = intent.dir;
    ctx.events.push({ t: "taunt", id: e.id, by: u.id });
  }
}

const lince: SkillLogic = {
  steps: 1,
  aim: "dir",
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
  aim: "dir",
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
  aim: "dir",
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

/** O Acorde cura 4, +1 a cada 10 níveis da Lira (as curas acompanham o HP que cresce). */
export const liraHeal = (u: Unit) => 4 + Math.floor((u.level ?? 1) / 10);

const lira: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => heroes(s).filter((h) => manhattan(here(h), here(u)) <= 3).map(here),
  resolve(ctx, u, [pick]) {
    const ally = unitAt(ctx.s, pick!);
    if (!ally || ally.side !== "hero") return;
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "magic" });
    heal(ctx, ally, liraHeal(u));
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
  aim: "cell",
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
  aim: "dir",
  style: "melee",
  targets: (s, u) => adjacentEnemyCells(s, u),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "melee" });
    damage(ctx, target, u.atk, { source: u });
    applyPoison(ctx, target, venomTurns(u));
    // Atravessa: cai na primeira casa depois da pegada do alvo, se estiver livre.
    let behind = pick!;
    while (occupies(target, behind)) behind = add(behind, d);
    if (inBounds(ctx.s, behind) && !unitAt(ctx.s, behind)) moveAlong(ctx, u, [here(u), pick!, behind]);
    // Dschubba (2º Despertar): de onde pousou, pica mais um. Prefere quem ainda não está envenenado.
    if (aw(u, 2)) {
      const extra = enemies(ctx.s)
        .filter((e) => e !== target && isAdjacent(e, u))
        .sort((a, b) => Number(a.poison > 0) - Number(b.poison > 0) || a.hp - b.hp)[0];
      if (extra) {
        proc(ctx, u, 2);
        applyPoison(ctx, extra, venomTurns(u));
      }
    }
  },
};

const escorpiaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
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
    // Execução: 30% do HP, ou 40% com Shaula (5º Despertar).
    const limit = (ratio: number) => Math.floor(target.maxHp * ratio);
    if (alive(target) && target.hp <= limit(aw(u, 5) ? 0.4 : 0.3)) {
      if (target.hp > limit(0.3)) proc(ctx, u, 5);
      damage(ctx, target, target.hp, { source: u, pierce: true });
    }
  },
};

// ------------------------------------------------------------------ Cassiopeia

/** Alcance do Reflexo (Caph, 1º Despertar: 4). */
const reach = (u: Unit) => (aw(u, 1) ? 4 : 3);
const swappable = (s: BattleState, u: Unit) => living(s).filter((o) => !o.immovable && manhattan(here(o), here(u)) <= reach(u));

/** Espelho: inimigo que ela tira do lugar leva 1 de dano (Ruchbah, 3º Despertar: 2). */
function mirror(ctx: Ctx, u: Unit, moved: Unit[]) {
  const amount = aw(u, 3) ? 2 : 1;
  for (const unit of moved) if (unit.side === "enemy") damage(ctx, unit, amount, { source: u });
}

function addShield(ctx: Ctx, unit: Unit, amount: number) {
  unit.shield += amount;
  ctx.events.push({ t: "buff", id: unit.id, label: `+${amount} escudo` });
}

const cassiopeia: SkillLogic = {
  steps: 2,
  aim: "cell",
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
    if (aw(u, 1) && [first!, second!].some((p) => manhattan(p, here(u)) > 3)) proc(ctx, u, 1);
    teleport(ctx, a, second!);
    teleport(ctx, b, first!);
    // Segin (2º Despertar): aliados trocados ganham escudo.
    const allies = [a, b].filter((unit) => unit.side === "hero");
    if (aw(u, 2) && allies.length > 0) {
      proc(ctx, u, 2);
      for (const ally of allies) addShield(ctx, ally, 1);
    }
    mirror(ctx, u, [a, b]);
  },
};

function areaAround(c: Pos): Pos[] {
  const out: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push({ x: c.x + dx, y: c.y + dy });
  return out;
}

function throneCenters(s: BattleState, u: Unit): Pos[] {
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
}

/**
 * Coroa Completa: o sentido é escolhido apontando para onde vai a casa de CIMA do centro. Direita é
 * horário, esquerda é anti-horário, baixo é meia-volta.
 */
export function throneSenses(center: Pos): Pos[] {
  return [add(center, RIGHT), add(center, LEFT), add(center, DOWN)];
}

export function throneTurns(center: Pos, sense: Pos): 1 | 2 | 3 {
  if (sense.x > center.x) return 1;
  if (sense.x < center.x) return 3;
  return 2;
}

function rotateArea(ctx: Ctx, u: Unit, center: Pos, turns: 1 | 2 | 3) {
  ctx.events.push({ t: "rotate", center, turns });
  const inside = unitsOn(ctx.s, areaAround(center));
  // Um quarto de volta horário na tela (y para baixo): (dx, dy) → (−dy, dx). É uma permutação da
  // área: não há conflito.
  const moves = inside.map((unit) => {
    let dx = unit.x - center.x;
    let dy = unit.y - center.y;
    for (let k = 0; k < turns; k++) [dx, dy] = [-dy, dx];
    return { unit, to: { x: center.x + dx, y: center.y + dy } };
  });
  const moved: Unit[] = [];
  for (const { unit, to } of moves) {
    if (same(to, here(unit))) continue;
    teleport(ctx, unit, to);
    moved.push(unit);
    // Gira junto com a área: a frente e a mira acompanham o giro.
    unit.facing = ((facingOf(unit) + turns) % 4) as Dir;
    const intent = ctx.s.intents.find((i) => i.unitId === unit.id);
    if (intent) intent.dir = ((intent.dir + turns) % 4) as Dir;
  }
  // Shedar (5º Despertar): quem gira fica tonto e perde o ataque deste turno.
  if (aw(u, 5)) {
    const dazed = moved.filter((m) => m.side === "enemy" && ctx.s.intents.some((i) => i.unitId === m.id));
    if (dazed.length > 0) {
      proc(ctx, u, 5);
      ctx.s.intents = ctx.s.intents.filter((i) => !dazed.some((m) => m.id === i.unitId));
      for (const m of dazed) ctx.events.push({ t: "stun", id: m.id });
    }
  }
  mirror(ctx, u, moved);
}

/** Trono; com a Coroa Completa (6º Despertar) ganha um segundo passo: o sentido. */
function throne(full: boolean): SkillLogic {
  return {
    steps: full ? 2 : 1,
    aim: "cell",
    style: "gold",
    targets: (s, u, picks) => (picks.length === 0 ? throneCenters(s, u) : throneSenses(picks[0]!)),
    resolve(ctx, u, [center, sense]) {
      const turns = sense ? throneTurns(center!, sense) : 1;
      if (full && turns !== 1) proc(ctx, u, 6);
      rotateArea(ctx, u, center!, turns);
    },
  };
}

const cassiopeiaUlt = throne(false);
const cassiopeiaUltFull = throne(true);

// ------------------------------------------------------------------ Órion

/** Tiro do Órion. Alnitak (5º Despertar): se abate, ricocheteia no inimigo mais próximo (sem encadear). */
function orionShot(ctx: Ctx, u: Unit, target: Unit, amount: number) {
  if (!alive(target)) return;
  damage(ctx, target, amount, { source: u });
  if (alive(target) || !aw(u, 5)) return;
  const from = here(target);
  const distance = (e: Unit) => Math.min(...cells(e).map((c) => manhattan(c, from)));
  const next = enemies(ctx.s).sort((a, b) => distance(a) - distance(b) || a.hp - b.hp)[0];
  if (!next) return;
  proc(ctx, u, 5);
  ctx.events.push({ t: "beam", from, to: here(next), style: "gold" });
  damage(ctx, next, 2, { source: u });
}

const orion: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) =>
    DIRS.map((d) => line(s, here(u), d, 5).find((p) => enemyAt(s, p))).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const ray = line(ctx.s, here(u), d, 5);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    // Perfurante e seletivo: atravessa aliados sem feri-los.
    const crossed = unitsOn(ctx.s, ray);
    for (const target of crossed) if (target.side === "enemy") orionShot(ctx, u, target, u.atk);
    // Bellatrix (1º Despertar): a luz protege os aliados que atravessa.
    const allies = crossed.filter((t) => t.side === "hero" && alive(t));
    if (aw(u, 1) && allies.length > 0) {
      proc(ctx, u, 1);
      for (const ally of allies) addShield(ctx, ally, 1);
    }
    // Mintaka (3º Despertar): o último inimigo atravessado é empurrado.
    const last = crossed.filter((t) => t.side === "enemy" && alive(t)).at(-1);
    if (aw(u, 3) && last) {
      proc(ctx, u, 3);
      push(ctx, last, d, { source: u });
    }
  },
};

const orionUlt: SkillLogic = {
  steps: 3,
  aim: "cell",
  style: "gold",
  targets: (s) => enemies(s).flatMap(cells),
  resolve(ctx, u, picks) {
    for (const pick of picks) {
      const target = enemyAt(ctx.s, pick);
      // Um alvo que já caiu nos tiros anteriores desperdiça o tiro (a prévia mostra isso).
      if (!target) continue;
      ctx.events.push({ t: "beam", from: here(u), to: pick, style: "gold" });
      orionShot(ctx, u, target, u.atk);
    }
  },
};

/** A lógica certa para a unidade: a Coroa Completa troca o Trono por um de dois passos. */
export function logicFor(u: Unit, slot: "skill" | "ult"): SkillLogic | undefined {
  if (slot === "ult" && u.kind === "cassiopeia" && aw(u, 6)) return cassiopeiaUltFull;
  const kit = SKILLS[u.kind as HeroId] as { skill: SkillLogic; ult?: SkillLogic } | undefined;
  return slot === "skill" ? kit?.skill : kit?.ult;
}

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
