import type { HeroId } from "../../data/heroes";
import { DIRS, DOWN, LEFT, RIGHT, UP, type Dir, type Pos } from "../types";
import { addShield, applyPoison, aw, damage, heal, moveAlong, proc, push, swap, teleport, venomTurns, type Ctx } from "./effects";
import {
  add,
  alive,
  cells,
  alliesOf,
  facingOf,
  foesOf,
  forwardOf,
  inBounds,
  isAdjacent,
  isAlly,
  isFoe,
  line,
  living,
  manhattan,
  neighbors,
  occupies,
  same,
  swapPlan,
  unitAt,
  unitsOn,
} from "./grid";
import { KITS3 } from "./kits3";
import { KITS4 } from "./kits4";
import { KITS5 } from "./kits5";
import { KITS6 } from "./kits6";
import { canDisplace, stun } from "./status";
import { adjacentEnemyCells, enemyAt, here, pickDir, shotTargets, taunt as provoke, type Kit, type SkillLogic } from "./skillkit";
import type { BattleState, Unit } from "./types";

export type { Kit, SkillLogic } from "./skillkit";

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
  const hit = inBounds(s, ahead) ? enemyAt(s, ahead, u) : undefined;
  if (path.length === 1 && !hit) return null;
  return { path, hit, target: hit ? ahead : p };
}

/** Provocar: inimigos colados no Lince viram a mira para ele. */
function taunt(ctx: Ctx, u: Unit) {
  provoke(
    ctx,
    u,
    foesOf(ctx.s, u).filter((e) => isAdjacent(e, u)),
  );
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

const flecha: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "shot",
  targets: (s, u) => shotTargets(s, u, 4),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "shot" });
    ctx.events.push({ t: "beam", from: here(u), to: pick!, style: "shot" });
    damage(ctx, target, u.atk, { source: u, via: "ranged" });
  },
};

// ------------------------------------------------------------------ Corvo

const corvo: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u) => adjacentEnemyCells(s, u),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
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
  targets: (s, u) => alliesOf(s, u).filter((h) => manhattan(here(h), here(u)) <= 3).map(here),
  resolve(ctx, u, [pick]) {
    const ally = unitAt(ctx.s, pick!);
    if (!ally || !isAlly(ally, u)) return;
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
      if (isFoe(unit, u)) damage(ctx, unit, u.atk, { source: u });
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
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "melee" });
    damage(ctx, target, u.atk, { source: u });
    applyPoison(ctx, target, venomTurns(u), u);
    // Atravessa: cai na primeira casa depois da pegada do alvo, se estiver livre.
    let behind = pick!;
    while (occupies(target, behind)) behind = add(behind, d);
    if (inBounds(ctx.s, behind) && !unitAt(ctx.s, behind)) moveAlong(ctx, u, [here(u), pick!, behind]);
    // Dschubba (2º Despertar): de onde pousou, pica mais um. Prefere quem ainda não está envenenado.
    if (aw(u, 2)) {
      const extra = foesOf(ctx.s, u)
        .filter((e) => e !== target && isAdjacent(e, u))
        .sort((a, b) => Number(a.poison > 0) - Number(b.poison > 0) || a.hp - b.hp)[0];
      if (extra) {
        proc(ctx, u, 2);
        applyPoison(ctx, extra, venomTurns(u), u);
      }
    }
  },
};

const escorpiaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "dark",
  targets: (s, u) =>
    foesOf(s, u)
      .filter((e) => e.poison > 0 && (isAdjacent(e, u) || neighbors(s, e).some((p) => !unitAt(s, p))))
      .flatMap(cells),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    if (!isAdjacent(target, u)) {
      const landing = neighbors(ctx.s, target)
        .filter((p) => !unitAt(ctx.s, p))
        .sort((a, b) => manhattan(a, here(u)) - manhattan(b, here(u)))[0];
      if (landing) teleport(ctx, u, landing);
    }
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "dark" });
    // O bote fere o dobro do ataque.
    damage(ctx, target, 2 * u.atk, { source: u });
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
const swappable = (s: BattleState, u: Unit) => living(s).filter((o) => canDisplace(s, o, { swap: true }) && manhattan(here(o), here(u)) <= reach(u));

/** Espelho: inimigo que ela tira do lugar leva 1 de dano (Ruchbah, 3º Despertar: 2). */
function mirror(ctx: Ctx, u: Unit, moved: Unit[]) {
  const amount = aw(u, 3) ? 2 : 1;
  for (const unit of moved) if (isFoe(unit, u)) damage(ctx, unit, amount, { source: u });
}

const cassiopeia: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  // O Dragão ajeita o corpo: só com quem deixa lugar para ele (`swapPlan`).
  targets: (s, u, picks) => {
    const units = swappable(s, u);
    const partners = (a: Unit) => units.filter((b) => b !== a && !!swapPlan(s, a, b));
    if (picks.length === 0) return units.filter((a) => partners(a).length > 0).map(here);
    const first = unitAt(s, picks[0]!);
    return first ? partners(first).map(here) : [];
  },
  resolve(ctx, u, [first, second]) {
    const a = unitAt(ctx.s, first!);
    const b = unitAt(ctx.s, second!);
    if (!a || !b || a === b) return;
    ctx.events.push({ t: "attack", id: u.id, to: first!, style: "magic" });
    if (aw(u, 1) && [first!, second!].some((p) => manhattan(p, here(u)) > 3)) proc(ctx, u, 1);
    swap(ctx, a, b);
    // Segin (2º Despertar): aliados trocados ganham escudo.
    const allies = [a, b].filter((unit) => isAlly(unit, u));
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
      // Destroço na área: girar poria alguém dentro da pedra.
      if (manhattan(c, here(u)) > 3 || areaAround(c).some((p) => !inBounds(s, p))) continue;
      const inside = unitsOn(s, areaAround(c));
      // O Trono gira a área como um bloco: o corpo do Dragão não gira junto.
      if (inside.length === 0 || inside.some((o) => !canDisplace(s, o, { swap: true }) || o.body?.length)) continue;
      out.push(c);
    }
  }
  return out;
}

/** Espelha uma casa em volta do centro (a vista do time de cima, girada 180°). */
const across = (center: Pos, p: Pos): Pos => ({ x: 2 * center.x - p.x, y: 2 * center.y - p.y });

/**
 * Coroa Completa: o sentido é escolhido apontando para onde vai a casa de CIMA do centro. Direita é
 * horário, esquerda é anti-horário, baixo é meia-volta. "Cima" é a frente do time (`forwardOf`): para
 * o time de cima do duelo, a tela dele está girada 180°, e as casas giram junto.
 */
export function throneSenses(center: Pos, forward: Dir = UP): Pos[] {
  const senses = [add(center, RIGHT), add(center, LEFT), add(center, DOWN)];
  return forward === UP ? senses : senses.map((p) => across(center, p));
}

export function throneTurns(center: Pos, sense: Pos, forward: Dir = UP): 1 | 2 | 3 {
  const seen = forward === UP ? sense : across(center, sense);
  if (seen.x > center.x) return 1;
  if (seen.x < center.x) return 3;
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
  // Shedar (5º Despertar): quem gira fica tonto e perde o ataque deste turno. No duelo, os heróis
  // adversários girados ficam atordoados.
  if (aw(u, 5)) {
    const pvp = !!ctx.s.pvp;
    const dazed = moved.filter((m) => isFoe(m, u) && (pvp ? m.side === "hero" : ctx.s.intents.some((i) => i.unitId === m.id)));
    if (dazed.length > 0) {
      proc(ctx, u, 5);
      if (pvp) for (const m of dazed) stun(ctx, m);
      else {
        ctx.s.intents = ctx.s.intents.filter((i) => !dazed.some((m) => m.id === i.unitId));
        for (const m of dazed) ctx.events.push({ t: "stun", id: m.id });
      }
    }
  }
  mirror(ctx, u, moved);
  // O giro do Trono fere com o ataque da Cassiopeia cada inimigo que tirou do lugar.
  for (const m of moved) if (isFoe(m, u)) damage(ctx, m, u.atk, { source: u });
}

/** Trono; com a Coroa Completa (6º Despertar) ganha um segundo passo: o sentido. */
function throne(full: boolean): SkillLogic {
  return {
    steps: full ? 2 : 1,
    aim: "cell",
    style: "gold",
    targets: (s, u, picks) => (picks.length === 0 ? throneCenters(s, u) : throneSenses(picks[0]!, forwardOf(u))),
    resolve(ctx, u, [center, sense]) {
      const turns = sense ? throneTurns(center!, sense, forwardOf(u)) : 1;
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
  const next = foesOf(ctx.s, u).sort((a, b) => distance(a) - distance(b) || a.hp - b.hp)[0];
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
    DIRS.map((d) => line(s, here(u), d, 5).find((p) => enemyAt(s, p, u))).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const ray = line(ctx.s, here(u), d, 5);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    // Perfurante e seletivo: atravessa aliados sem feri-los.
    const crossed = unitsOn(ctx.s, ray);
    for (const target of crossed) if (isFoe(target, u)) orionShot(ctx, u, target, u.atk);
    // Bellatrix (1º Despertar): a luz protege os aliados que atravessa.
    const allies = crossed.filter((t) => isAlly(t, u) && alive(t));
    if (aw(u, 1) && allies.length > 0) {
      proc(ctx, u, 1);
      for (const ally of allies) addShield(ctx, ally, 1);
    }
    // Mintaka (3º Despertar): o último inimigo atravessado é empurrado.
    const last = crossed.filter((t) => isFoe(t, u) && alive(t)).at(-1);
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
  targets: (s, u) => foesOf(s, u).flatMap(cells),
  resolve(ctx, u, picks) {
    for (const pick of picks) {
      const target = enemyAt(ctx.s, pick, u);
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
  const kit = SKILLS[u.kind as HeroId] as Kit | undefined;
  return slot === "skill" ? kit?.skill : kit?.ult;
}

export const SKILLS: Record<HeroId, Kit> = {
  lince: { skill: lince },
  flecha: { skill: flecha },
  corvo: { skill: corvo },
  lira: { skill: lira },
  cisne: { skill: cisne },
  escorpiao: { skill: escorpiao, ult: escorpiaoUlt },
  cassiopeia: { skill: cassiopeia, ult: cassiopeiaUlt },
  orion: { skill: orion, ult: orionUlt },
  ...KITS3,
  ...KITS4,
  ...KITS5,
  ...KITS6,
};
