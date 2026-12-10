import { DIRS, type Dir, type Pos } from "../types";
import { addShield, applyPoison, damage, heal, moveAlong, pullTo, push, swap, teleport, type Ctx } from "./effects";
import { add, alive, cells, dirToward, enemies, heroes, inBounds, isAdjacent, line, manhattan, opposite, same, unitAt, unitsOn } from "./grid";
import {
  adjacentEnemyCells,
  allyAt,
  alliesWithin,
  attackFx,
  cellsWithin,
  dirOf,
  enemyAt,
  enemiesWithin,
  firstInLine,
  freeCell,
  healBonus,
  healOne,
  here,
  melee,
  perpendicular,
  pickDir,
  selfCast,
  shot,
  shotLine,
  stuck,
  taunt,
  type Kit,
  type SkillLogic,
} from "./skillkit";
import { addField, canDisplace, cleanse, isRooted, isStunned, root, stun } from "./status";
import type { BattleState, Unit } from "./types";

/** ★5 Supergigante: habilidade + passiva + ultimate que mexe na grade. */

/** Galope Alado (Pégaso): andou 3 casas ou mais antes de agir, a cura dobra. */
const gallop = (u: Unit) => (u.kind === "pegaso" && (u.walked ?? 0) >= 3 ? 2 : 1);

/** As 4 casas coladas como escolha de direção (mira por direção). */
const dirCells = (s: BattleState, u: Unit) => DIRS.map((d) => add(u, d)).filter((p) => inBounds(s, p));

/** Casas 1–3 em linha (escolha de direção e distância). */
const lineCells = (s: BattleState, u: Unit, max: number) => DIRS.flatMap((d) => line(s, here(u), d, max));

/** Quão à frente a unidade está na direção `d` (quem vai na frente se move primeiro). */
const frontness = (u: Pos, d: Dir) => (d === 0 ? -u.y : d === 1 ? u.x : d === 2 ? u.y : -u.x);

/** A casa da unidade (que pode ter 2×2) mais perto de um ponto. */
const nearest = (u: Unit, p: Pos) => cells(u).sort((a, b) => manhattan(a, p) - manhattan(b, p))[0]!;

/** Direção "para longe" de `from`, medida pela casa da unidade mais perto. */
const awayFrom = (from: Pos, u: Unit): Dir => dirToward(from, nearest(u, from));

/** Empurra, do mais longe para o mais perto, cada unidade para longe de `from`. */
function pushAway(ctx: Ctx, from: Pos, units: Unit[], opts: { steps?: number; bonus?: number; source?: Unit } = {}): void {
  const sorted = [...units].sort((a, b) => manhattan(nearest(b, from), from) - manhattan(nearest(a, from), from));
  for (const t of sorted) if (alive(t)) push(ctx, t, awayFrom(from, t), opts);
}

/** Puxa para colado o primeiro alvo em linha a até `range` (Corrente, Tragada, Cajado). */
export function lasso(range: number, opts: { anyone?: boolean; after?: (ctx: Ctx, u: Unit, target: Unit) => void } = {}): SkillLogic {
  return {
    steps: 1,
    aim: "dir",
    style: "magic",
    targets: (s, u) =>
      DIRS.map((d) => firstInLine(s, u, d, range))
        .filter((hit) => hit && (opts.anyone || hit.unit.side === "enemy") && !isAdjacent(hit.unit, u) && canDisplace(s, hit.unit))
        .map((hit) => hit!.at),
    resolve(ctx, u, [pick]) {
      const target = unitAt(ctx.s, pick!);
      if (!target) return;
      attackFx(ctx, u, pick!, "magic", true);
      pullTo(ctx, target, u, opposite(pickDir(u, pick!)), { source: u });
      opts.after?.(ctx, u, target);
    },
  };
}

/** Golpeia a casa colada e a seguinte, em linha (Lança Dupla, Bicada Larga). */
const twoAhead: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u) =>
    DIRS.filter((d) => [add(u, d), add(u, d, 2)].some((p) => inBounds(s, p) && enemyAt(s, p)))
      .map((d) => add(u, d))
      .filter((p) => inBounds(s, p)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    attackFx(ctx, u, pick!, "melee");
    const hit = unitsOn(ctx.s, [add(u, d), add(u, d, 2)].filter((p) => inBounds(ctx.s, p))).filter((e) => e.side === "enemy");
    for (const e of hit) damage(ctx, e, u.atk, { source: u });
  },
};

// ------------------------------------------------------------------ Águia

/** Olhar de Altair: qualquer inimigo em linha até a borda, mesmo atrás de outras unidades. */
const aguia: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => DIRS.flatMap((d) => shotLine(s, here(u), d).filter((p) => enemyAt(s, p))),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot", true);
    damage(ctx, target, u.atk, { source: u, via: "ranged" });
  },
};

/** Rapina: agarra um inimigo e o larga numa casa livre a até 3 casas de onde estava; 2 de queda. */
const aguiaUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, _u, picks) {
    if (picks.length === 0) return enemies(s).filter((e) => canDisplace(s, e, { swap: true })).map(here);
    const target = enemyAt(s, picks[0]!);
    return target ? cellsWithin(s, target, 3).filter((p) => !unitAt(s, p)) : [];
  },
  resolve(ctx, u, [first, drop]) {
    const target = enemyAt(ctx.s, first!);
    if (!target) return;
    attackFx(ctx, u, first!, "gold");
    teleport(ctx, target, drop!);
    damage(ctx, target, 2, { source: u, via: "pure" });
  },
};

// ------------------------------------------------------------------ Andrômeda

/**
 * Galáxia Vizinha: as unidades a 2 casas são puxadas 1 casa na direção dela; colisões doem +1.
 * (As que já estão coladas não têm para onde ir.)
 */
const andromedaUlt = selfCast("gold", (ctx, u) => {
  const near = ctx.s.units.filter((o) => alive(o) && o !== u && manhattan(nearest(o, here(u)), here(u)) === 2);
  for (const o of near) if (alive(o)) push(ctx, o, dirToward(nearest(o, here(u)), here(u)), { source: u, bonus: 1 });
});

// ------------------------------------------------------------------ Argo Navis

/** Embarque: troca de lugar com um aliado a até 4 e dá 2 de escudo a ele. */
const argo: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => (stuck(u) ? [] : alliesWithin(s, u, 4).filter((a) => canDisplace(s, a, { swap: true })).map(here)),
  resolve(ctx, u, [pick]) {
    const ally = allyAt(ctx.s, pick!);
    if (!ally) return;
    attackFx(ctx, u, pick!, "magic");
    swap(ctx, u, ally);
    addShield(ctx, ally, 2);
  },
};

/** Rumo ao Velocino: a Argo e os aliados colados andam juntos até 3 casas, empurrando inimigos. */
const argoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : lineCells(s, u, 3)),
  resolve(ctx, u, [pick]) {
    const s = ctx.s;
    const d = pickDir(u, pick!);
    const crew = [u, ...heroes(s).filter((h) => h !== u && isAdjacent(h, u) && canDisplace(s, h) && !h.body?.length)];
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    // Quem vai na frente abre caminho e anda primeiro.
    const order = [...crew].sort((a, b) => frontness(b, d) - frontness(a, d));
    for (let i = manhattan(pick!, here(u)); i > 0; i--) {
      let blocked = false;
      for (const m of order) {
        const ahead = add(m, d);
        if (!inBounds(s, ahead)) {
          blocked = true;
          continue;
        }
        const other = unitAt(s, ahead);
        if (!other || crew.includes(other)) continue;
        if (other.side === "enemy") push(ctx, other, d, { source: u });
        if (unitAt(s, ahead)) blocked = true;
      }
      if (blocked) break;
      for (const m of order) moveAlong(ctx, m, [here(m), add(m, d)], { carried: m !== u });
    }
  },
};

// ------------------------------------------------------------------ Baleia

/** Rabanada: empurra 2 casas todas as unidades da fileira dela, para longe; colisões +1. */
const baleiaUlt = selfCast("gold", (ctx, u) => {
  const row = ctx.s.units.filter((o) => alive(o) && o !== u && cells(o).some((c) => c.y === u.y));
  pushAway(ctx, here(u), row, { steps: 2, bonus: 1, source: u });
});

// ------------------------------------------------------------------ Boieiro

/** Pastoreio: empurra 1 casa, na direção escolhida, todos os inimigos do tabuleiro. */
const boieiroUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const herd = enemies(ctx.s).sort((a, b) => frontness(b, d) - frontness(a, d));
    for (const e of herd) push(ctx, e, d, { source: u });
  },
};

// ------------------------------------------------------------------ Cão Maior

/** Sirius: inimigos a até 2 casas ficam atordoados e são empurrados 1 casa para longe. */
const caoMaiorUlt = selfCast(
  "gold",
  (ctx, u) => {
    const near = enemiesWithin(ctx.s, u, 2);
    for (const e of near) stun(ctx, e);
    pushAway(ctx, here(u), near, { source: u });
  },
  (s, u) => enemiesWithin(s, u, 2).length > 0,
);

// ------------------------------------------------------------------ Cefeu

/** Cefeida: Sombra (+1 de alcance) nas rodadas pares; o Brilho fica nas passivas. */
const cefeuRange = (s: BattleState) => (s.turn % 2 === 0 ? 5 : 4);

/** Régua do Universo: empurra 2 casas para longe todos os inimigos na mesma linha e coluna. */
const inCross = (s: BattleState, u: Unit) => enemies(s).filter((e) => cells(e).some((c) => c.x === u.x || c.y === u.y));
const cefeuUlt = selfCast("gold", (ctx, u) => pushAway(ctx, here(u), inCross(ctx.s, u), { steps: 2, source: u }), (s, u) => inCross(s, u).length > 0);

// ------------------------------------------------------------------ Centauro

/** Patas Dianteiras: empurra 2 casas para trás a casa da frente e as duas diagonais da frente. */
const centauroUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const front = add(u, d);
    const area = [front, ...perpendicular(d).map((k) => add(front, k))].filter((p) => inBounds(ctx.s, p));
    const hit = unitsOn(ctx.s, area).filter((e) => e.side === "enemy");
    for (const e of hit.sort((a, b) => frontness(b, d) - frontness(a, d))) push(ctx, e, d, { steps: 2, source: u });
  },
};

// ------------------------------------------------------------------ Ema

/** Pisada: as unidades coladas são empurradas 1 casa; os inimigos ficam atordoados. */
const touching = (s: BattleState, u: Unit) => s.units.filter((o) => alive(o) && o !== u && isAdjacent(o, u));
const emaUlt = selfCast(
  "gold",
  (ctx, u) => {
    const around = touching(ctx.s, u);
    for (const e of around) if (e.side === "enemy") stun(ctx, e);
    pushAway(ctx, here(u), around, { source: u });
  },
  (s, u) => touching(s, u).length > 0,
);

// ------------------------------------------------------------------ Fênix

/** Labareda: tiro no primeiro inimigo em linha; os inimigos vizinhos dele levam 1. */
const fenix = shot({
  range: Infinity,
  after(ctx, u, target) {
    const around = enemies(ctx.s).filter((e) => e !== target && cells(e).some((c) => cells(target).some((t) => manhattan(c, t) === 1)));
    for (const e of around) damage(ctx, e, 1, { source: u, via: "ranged" });
  },
});

/** Voo de Fogo: atravessa até 4 casas, 2 em cada inimigo, e troca de lugar com o último. */
const flightCells = (s: BattleState, u: Unit, d: Dir) => line(s, here(u), d, 4).filter((p) => enemyAt(s, p));
const fenixUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) => DIRS.map((d) => flightCells(s, u, d).at(-1)).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const hit = unitsOn(ctx.s, line(ctx.s, here(u), d, 4)).filter((o) => o.side === "enemy");
    const last = hit.at(-1);
    ctx.events.push({ t: "beam", from: here(u), to: pick!, style: "gold" });
    for (const e of hit) damage(ctx, e, 2, { source: u, via: "melee" });
    if (!last) return;
    if (alive(last) && canDisplace(ctx.s, last, { swap: true })) swap(ctx, u, last);
    else if (!alive(last) && !unitAt(ctx.s, pick!)) teleport(ctx, u, pick!);
  },
};

// ------------------------------------------------------------------ Hércules

/** Casas onde a pegada inteira do alvo cabe, a até 3 de onde ele está. */
function landingSpots(s: BattleState, target: Unit): Pos[] {
  const out: Pos[] = [];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if ((x === target.x && y === target.y) || manhattan({ x, y }, here(target)) > 3) continue;
      const moved = cells({ ...target, x, y, body: undefined });
      if (moved.every((c) => inBounds(s, c) && (!unitAt(s, c) || unitAt(s, c) === target))) out.push({ x, y });
    }
  }
  return out;
}

/** Segura o Céu: ergue um inimigo colado (até o Eclipse) e o arremessa a até 3; cai atordoado. */
const herculesUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    if (picks.length === 0) return adjacentEnemyCells(s, u).filter((p) => canDisplace(s, enemyAt(s, p)!, { force: true }));
    const target = enemyAt(s, picks[0]!);
    return target ? landingSpots(s, target) : [];
  },
  resolve(ctx, u, [first, drop]) {
    const target = enemyAt(ctx.s, first!);
    if (!target) return;
    attackFx(ctx, u, first!, "gold");
    teleport(ctx, target, drop!);
    stun(ctx, target);
  },
};

// ------------------------------------------------------------------ Hidra

/** Pântano de Lerna: os inimigos na área 3×3 em volta dela ficam presos. */
const inSwamp = (s: BattleState, u: Unit) => enemies(s).filter((e) => cells(e).some((c) => Math.abs(c.x - u.x) <= 1 && Math.abs(c.y - u.y) <= 1));
const hidraUlt = selfCast(
  "gold",
  (ctx, u) => {
    for (const e of inSwamp(ctx.s, u)) root(ctx, e);
  },
  (s, u) => inSwamp(s, u).length > 0,
);

// ------------------------------------------------------------------ Homem Velho

/** Bastão: empurra 1 casa, para o lado que quiser, um inimigo a até 2 casas. */
const homemVelho: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets(s, u, picks) {
    if (picks.length === 0) return enemiesWithin(s, u, 2).filter((e) => e.size === 1 && canDisplace(s, e)).map(here);
    return DIRS.map((d) => add(picks[0]!, d)).filter((p) => inBounds(s, p));
  },
  resolve(ctx, u, [first, second]) {
    const target = enemyAt(ctx.s, first!);
    if (!target) return;
    attackFx(ctx, u, first!, "magic");
    push(ctx, target, dirOf(first!, second!), { source: u });
  },
};

/**
 * Chegada das Chuvas: espelha uma fileira (quem está numa ponta vai para a outra). Quem não pode
 * ser deslocado segura a casa, e quem iria para ela fica onde está.
 */
function mirrorPlan(s: BattleState, y: number): Unit[] {
  const mirrorX = (u: Unit) => s.w - 1 - u.x;
  let moving = s.units.filter((o) => alive(o) && o.y === y && cells(o).length === 1 && o.x !== mirrorX(o) && canDisplace(s, o, { swap: true }));
  for (let changed = true; changed; ) {
    changed = false;
    for (const m of moving) {
      const occupant = unitAt(s, { x: mirrorX(m), y });
      if (occupant && !moving.includes(occupant)) {
        moving = moving.filter((o) => o !== m);
        changed = true;
      }
    }
  }
  return moving;
}
const homemVelhoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets(s) {
    const out: Pos[] = [];
    for (let y = 0; y < s.h; y++) if (mirrorPlan(s, y).length > 0) for (let x = 0; x < s.w; x++) out.push({ x, y });
    return out;
  },
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const plan = mirrorPlan(ctx.s, pick!.y).map((o) => ({ o, to: { x: ctx.s.w - 1 - o.x, y: o.y } }));
    for (const { o, to } of plan) teleport(ctx, o, to);
  },
};

// ------------------------------------------------------------------ Ofiúco

/** Bastão de Asclépio: a serpente percorre uma linha; cura 3 os aliados e envenena os inimigos. */
const ofiucoUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const ray = line(ctx.s, here(u), pickDir(u, pick!));
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    for (const o of unitsOn(ctx.s, ray)) {
      if (o.side === "hero") heal(ctx, o, 3 + healBonus(u), { source: u });
      else if (o.side === "enemy") applyPoison(ctx, o, 2, u);
    }
  },
};

// ------------------------------------------------------------------ Pégaso

/** Hipocrene: cria uma fonte numa casa livre a até 2; aliado que terminar o turno nela cura 3. */
const pegaso: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => cellsWithin(s, u, 2).filter((p) => !unitAt(s, p)),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "magic");
    addField(ctx, { kind: "fonte", cells: [pick!], owner: u.id, turns: 2, power: 3 * gallop(u) });
  },
};

/** Grande Quadrado: num quadrado 2×2 a até 3 casas, os aliados curam 4 e os inimigos saem empurrados. */
const square = (p: Pos): Pos[] => [p, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x + 1, y: p.y + 1 }];
const pegasoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => cellsWithin(s, u, 3).filter((p) => p.x + 1 < s.w && p.y + 1 < s.h),
  resolve(ctx, u, [pick]) {
    const area = square(pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    for (const o of unitsOn(ctx.s, area)) if (o.side === "hero") heal(ctx, o, 4 * gallop(u), { source: u });
    for (const e of unitsOn(ctx.s, area).filter((o) => o.side === "enemy")) {
      const inside = cells(e).find((c) => area.some((a) => same(a, c)))!;
      // Sai pelo lado do quadrado em que está; se um lado está fechado, tenta o outro.
      const outward: Dir[] = [inside.y === pick!.y ? 0 : 2, inside.x === pick!.x ? 3 : 1];
      const d = outward.find((k) => freeCell(ctx.s, add(inside, k))) ?? outward[0]!;
      push(ctx, e, d, { source: u });
    }
  },
};

// ------------------------------------------------------------------ Perseu

/** Cabeça da Medusa: petrifica os inimigos em linha até a borda (não andam nem atacam). */
const perseuUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const ray = line(ctx.s, here(u), pickDir(u, pick!));
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    for (const e of unitsOn(ctx.s, ray).filter((o) => o.side === "enemy")) {
      stun(ctx, e);
      root(ctx, e);
    }
  },
};

// ------------------------------------------------------------------ Plêiades

/** Cura das Plêiades com a Irmandade: quem já estava com HP cheio ganha 1 de escudo. */
function sisterHeal(ctx: Ctx, u: Unit, ally: Unit, amount: number): void {
  const full = ally.hp >= ally.maxHp;
  heal(ctx, ally, amount + healBonus(u), { source: u });
  if (full) addShield(ctx, ally, 1);
}

/** Aglomerado: cura 2 todos os aliados a até 2 casas. */
const pleiades = selfCast(
  "magic",
  (ctx, u) => {
    for (const ally of alliesWithin(ctx.s, u, 2)) sisterHeal(ctx, u, ally, 2);
  },
  (s, u) => alliesWithin(s, u, 2).length > 0,
);

/** Reencontro: os 3 aliados mais feridos vão para casas livres ao lado dela e curam 3. */
const pleiadesUlt = selfCast(
  "gold",
  (ctx, u) => {
    const s = ctx.s;
    const sisters = heroes(s)
      .filter((h) => h !== u)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
      .slice(0, 3);
    for (const ally of sisters) {
      if (!isAdjacent(ally, u) && canDisplace(s, ally, { swap: true })) {
        const spot = DIRS.map((d) => add(u, d)).find((p) => freeCell(s, p));
        if (spot) teleport(ctx, ally, spot);
      }
      sisterHeal(ctx, u, ally, 3);
    }
  },
  (s, u) => heroes(s).some((h) => h !== u),
);

// ------------------------------------------------------------------ Ursa Maior

/** Grande Carro: anda até 3 casas em linha empurrando à frente a fila de inimigos colados. */
const ursaMaiorUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : lineCells(s, u, 3)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    for (let i = manhattan(pick!, here(u)); i > 0; i--) {
      const ahead = add(u, d);
      if (!inBounds(ctx.s, ahead)) break;
      // A fila contígua de unidades à frente: só inimigos são empurrados.
      const train: Unit[] = [];
      for (const p of line(ctx.s, here(u), d)) {
        const o = unitAt(ctx.s, p);
        if (!o) break;
        if (!train.includes(o)) train.push(o);
      }
      if (train.some((o) => o.side !== "enemy")) break;
      for (const o of [...train].reverse()) push(ctx, o, d, { source: u });
      if (unitAt(ctx.s, ahead)) break;
      moveAlong(ctx, u, [here(u), ahead]);
    }
  },
};

// ------------------------------------------------------------------ Ursa Menor

/** Norte: cura 3 um aliado a até 3; ele não pode ser deslocado até o próximo turno. */
const ursaMenor = healOne({
  range: 3,
  amount: 3,
  after(_ctx, _u, ally) {
    ally.anchored = true;
  },
});

/** Eixo do Céu: por 1 rodada, ninguém no tabuleiro pode ser deslocado. */
const ursaMenorUlt = selfCast("gold", (ctx, u) => addField(ctx, { kind: "eixo", cells: [], owner: u.id, turns: 1 }));

export const KITS5 = {
  aguia: { skill: aguia, ult: aguiaUlt },
  // Corrente: puxa uma unidade a até 4 em linha. Elos: inimigo puxado por ela fica preso.
  andromeda: {
    skill: lasso(4, {
      anyone: true,
      after(ctx, _u, target) {
        if (target.side === "enemy") root(ctx, target);
      },
    }),
    ult: andromedaUlt,
  },
  argo_navis: { skill: argo, ult: argoUlt },
  // Tragada: puxa para colado um inimigo a até 3 em linha.
  baleia: { skill: lasso(3), ult: baleiaUlt },
  // Cajado: puxa um inimigo a até 2 em linha; ele passa a mirar o Boieiro.
  boieiro: { skill: lasso(2, { after: (ctx, u, target) => taunt(ctx, u, [target]) }), ult: boieiroUlt },
  // Mordida: +2 se o alvo já levou dano nesta rodada.
  cao_maior: { skill: melee({ bonus: (s, _u, t) => (t.hurtTurn === s.turn ? 2 : 0) }), ult: caoMaiorUlt },
  // Cetro: primeiro inimigo em linha, até 4 (5 em Sombra); +1 por casa além da primeira.
  cefeu: { skill: shot({ range: cefeuRange, bonus: (_s, u, _t, at) => manhattan(at, here(u)) - 1 }), ult: cefeuUlt },
  centauro: { skill: twoAhead, ult: centauroUlt },
  ema: { skill: twoAhead, ult: emaUlt },
  fenix: { skill: fenix, ult: fenixUlt },
  // Clava: empurra 2 casas.
  hercules: { skill: melee({ after: (ctx, u, target, d) => void push(ctx, target, d, { steps: 2, source: u }) }), ult: herculesUlt },
  // Constrição: deixa o alvo preso.
  hidra: { skill: melee({ after: (ctx, _u, target) => root(ctx, target) }), ult: hidraUlt },
  homem_velho: { skill: homemVelho, ult: homemVelhoUlt },
  // Antídoto: cura 3 e tira atordoado, preso e marcado.
  ofiuco: {
    skill: healOne({ range: 3, amount: 3, after: (ctx, _u, ally) => void cleanse(ctx, ally, ["stunned", "rooted", "marked"]) }),
    ult: ofiucoUlt,
  },
  pegaso: { skill: pegaso, ult: pegasoUlt },
  // Harpe: contra atordoado ou preso, o dano dobra.
  perseu: { skill: melee({ bonus: (_s, u, t) => (isStunned(t) || isRooted(t) ? u.atk : 0) }), ult: perseuUlt },
  pleiades: { skill: pleiades, ult: pleiadesUlt },
  // Patada: empurra 1 e dá 2 de escudo à Ursa.
  ursa_maior: {
    skill: melee({
      after(ctx, u, target, d) {
        push(ctx, target, d, { source: u });
        addShield(ctx, u, 2);
      },
    }),
    ult: ursaMaiorUlt,
  },
  ursa_menor: { skill: ursaMenor, ult: ursaMenorUlt },
} satisfies Record<string, Kit>;
