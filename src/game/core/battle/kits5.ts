import { DIRS, type Dir, type Pos } from "../types";
import { addShield, applyPoison, aw, damage, heal, moveAlong, placeAt, proc, pullTo, push, swap, teleport, type Ctx } from "./effects";
import { add, alive, alliesOf, cells, dirToward, foesOf, inBounds, isAdjacent, isAlly, isFoe, laidOut, line, manhattan, opposite, same, swapPlan, unitAt, unitsOn } from "./grid";
import {
  adjacentEnemyCells,
  allyAt,
  alliesWithin,
  attackFx,
  cellsWithin,
  dirOf,
  distance,
  enemyAt,
  enemiesWithin,
  firstInLine,
  freeCell,
  healBonus,
  healOne,
  here,
  levelBonus,
  melee,
  perpendicular,
  pickDir,
  selfCast,
  shot,
  shotLine,
  squareFits,
  squareFrom,
  stuck,
  taunt,
  type Kit,
  type SkillLogic,
} from "./skillkit";
import { addField, canDisplace, cleanse, hasFlag, isMarked, isRooted, isStunned, mark, root, setFlag, stun, weaken } from "./status";
import type { BattleState, Unit } from "./types";

/** ★5 Supergigante: habilidade + passiva + ultimate que mexe na grade. */

/** Galope Alado (Pégaso): andou 3 casas ou mais antes de agir (Enif, 6º Despertar: 2), a cura dobra. */
const gallop = (u: Unit) => (u.kind === "pegaso" && (u.walked ?? 0) >= (aw(u, 6) ? 2 : 3) ? 2 : 1);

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
function pushAway(ctx: Ctx, from: Pos, units: Unit[], opts: { steps?: number; bonus?: number; impact?: number; source?: Unit } = {}): void {
  const sorted = [...units].sort((a, b) => manhattan(nearest(b, from), from) - manhattan(nearest(a, from), from));
  for (const t of sorted) if (alive(t)) push(ctx, t, awayFrom(from, t), opts);
}

/**
 * Metade do ataque, para cima: o que as habilidades de puxar e empurrar (Corrente, Tragada, Cajado,
 * Bastão) causam no inimigo deslocado. Sem fogo amigo, deslocar um inimigo para a frente de outro
 * deixou de feri-lo; este golpe é o que repõe esse valor.
 */
export const meioAtaque = (u: Unit) => Math.ceil(u.atk / 2);

/**
 * Puxa para colado o primeiro alvo em linha a até `range` (Corrente, Tragada, Cajado). O alcance pode
 * depender do herói (Despertares); `after` recebe quantas casas o alvo foi arrastado.
 */
export function lasso(
  range: number | ((u: Unit) => number),
  opts: {
    anyone?: boolean;
    /** Alcance sem o Despertar: puxar de mais longe acende o 1º. */
    base?: number;
    after?: (ctx: Ctx, u: Unit, target: Unit, moved: number) => void;
  } = {},
): SkillLogic {
  const reach = (u: Unit) => (typeof range === "number" ? range : range(u));
  return {
    steps: 1,
    aim: "dir",
    style: "magic",
    targets: (s, u) =>
      DIRS.map((d) => firstInLine(s, u, d, reach(u)))
        .filter((hit) => hit && (opts.anyone || isFoe(hit.unit, u)) && !isAdjacent(hit.unit, u) && canDisplace(s, hit.unit))
        .map((hit) => hit!.at),
    resolve(ctx, u, [pick]) {
      const target = unitAt(ctx.s, pick!);
      if (!target) return;
      attackFx(ctx, u, pick!, "magic", true);
      if (opts.base !== undefined && manhattan(pick!, here(u)) > opts.base) proc(ctx, u, 1);
      const { moved } = pullTo(ctx, target, u, opposite(pickDir(u, pick!)), { source: u });
      opts.after?.(ctx, u, target, moved);
    },
  };
}

/** As `n` casas à frente da unidade, em linha, dentro do tabuleiro. */
const ahead = (s: BattleState, u: Unit, d: Dir, n: number) => Array.from({ length: n }, (_, i) => add(u, d, i + 1)).filter((p) => inBounds(s, p));

interface AheadOptions {
  bonus?: (u: Unit) => number;
  /** Depois dos golpes, com os inimigos atingidos. */
  after?: (ctx: Ctx, u: Unit, hit: Unit[], d: Dir) => void;
}

/** Golpeia em linha as casas à frente: a colada e a seguinte, ou mais (Lança Dupla, Bicada Larga). */
function strikeAhead(reach: (u: Unit) => number, opts: AheadOptions = {}): SkillLogic {
  return {
    steps: 1,
    aim: "dir",
    style: "melee",
    targets: (s, u) =>
      DIRS.filter((d) => ahead(s, u, d, reach(u)).some((p) => enemyAt(s, p, u)))
        .map((d) => add(u, d))
        .filter((p) => inBounds(s, p)),
    resolve(ctx, u, [pick]) {
      const d = pickDir(u, pick!);
      attackFx(ctx, u, pick!, "melee");
      const hit = unitsOn(ctx.s, ahead(ctx.s, u, d, reach(u))).filter((e) => isFoe(e, u));
      for (const e of hit) damage(ctx, e, u.atk + (opts.bonus?.(u) ?? 0), { source: u });
      opts.after?.(ctx, u, hit, d);
    },
  };
}

// ------------------------------------------------------------------ Águia

/**
 * Olhar de Altair: qualquer inimigo em linha até a borda, mesmo atrás de outras unidades. Okab (1º
 * Despertar): +1 a 4 casas ou mais. Almizan (3º): marca. Altair (6º): fere todos os inimigos da linha.
 */
const aguia: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => DIRS.flatMap((d) => shotLine(s, here(u), d).filter((p) => enemyAt(s, p, u))),
  resolve(ctx, u, [pick]) {
    const first = enemyAt(ctx.s, pick!, u);
    if (!first) return;
    const ray = shotLine(ctx.s, here(u), pickDir(u, pick!));
    const hit = aw(u, 6) ? unitsOn(ctx.s, ray).filter((o) => isFoe(o, u)) : [first];
    attackFx(ctx, u, hit.length > 1 ? ray[ray.length - 1]! : pick!, "shot", true);
    if (hit.length > 1) proc(ctx, u, 6);
    for (const target of hit) {
      const far = aw(u, 1) && distance(target, here(u)) >= 4;
      if (far) proc(ctx, u, 1);
      damage(ctx, target, u.atk + (far ? 1 : 0), { source: u, via: "ranged" });
      if (aw(u, 3) && alive(target)) {
        proc(ctx, u, 3);
        mark(ctx, target, u);
      }
    }
  },
};

/**
 * Rapina: agarra um inimigo e o larga numa casa livre a até 3 casas de onde estava; a queda fere o
 * dobro do ataque da Águia. Tarazed (5º Despertar): a até 4, e a queda fere +2.
 */
const aguiaUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    if (picks.length === 0) return foesOf(s, u).filter((e) => canDisplace(s, e, { swap: true })).map(here);
    const target = enemyAt(s, picks[0]!, u);
    return target ? cellsWithin(s, target, aw(u, 5) ? 4 : 3).filter((p) => !unitAt(s, p)) : [];
  },
  resolve(ctx, u, [first, drop]) {
    const target = enemyAt(ctx.s, first!, u);
    if (!target) return;
    attackFx(ctx, u, first!, "gold");
    teleport(ctx, target, drop!);
    if (aw(u, 5)) proc(ctx, u, 5);
    damage(ctx, target, 2 * u.atk + (aw(u, 5) ? 2 : 0), { source: u, via: "pure" });
  },
};

// ------------------------------------------------------------------ Andrômeda

/**
 * Galáxia Vizinha: as unidades a 2 casas são puxadas 1 casa na direção dela, e os inimigos puxados
 * levam metade do ataque dela (para cima); colisões doem +1 (nos inimigos, o ataque dela +1). (As que
 * já estão coladas não têm para onde ir.)
 */
export const galaxyPull = (u: Unit) => Math.ceil(u.atk / 2);
const andromedaUlt = selfCast("gold", (ctx, u) => {
  // Alpheratz (5º Despertar): também quem está a 3, e os inimigos puxados ficam presos.
  const reach = aw(u, 5) ? 3 : 2;
  const gap = new Map(ctx.s.units.map((o) => [o, manhattan(nearest(o, here(u)), here(u))]));
  const near = ctx.s.units.filter((o) => alive(o) && o !== u && gap.get(o)! >= 2 && gap.get(o)! <= reach).sort((a, b) => gap.get(a)! - gap.get(b)!);
  if (near.some((o) => gap.get(o) === 3)) proc(ctx, u, 5);
  for (const e of near.filter((o) => isFoe(o, u))) damage(ctx, e, galaxyPull(u), { source: u, via: "pull" });
  for (const o of near) {
    if (!alive(o)) continue;
    const { moved } = push(ctx, o, dirToward(nearest(o, here(u)), here(u)), { source: u, bonus: 1, impact: u.atk });
    if (aw(u, 5) && isFoe(o, u) && moved > 0) root(ctx, o);
  }
});

// ------------------------------------------------------------------ Argo Navis

/** Embarque: troca de lugar com um aliado a até 4 (Avior, 1º Despertar: 5) e dá 2 de escudo (Miaplacidus, 2º: 3). */
const argo: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => (stuck(u) ? [] : alliesWithin(s, u, aw(u, 1) ? 5 : 4).filter((a) => canDisplace(s, a, { swap: true }) && !!swapPlan(s, u, a)).map(here)),
  resolve(ctx, u, [pick]) {
    const ally = allyAt(ctx.s, pick!, u);
    if (!ally) return;
    attackFx(ctx, u, pick!, "magic");
    if (aw(u, 1) && manhattan(pick!, here(u)) > 4) proc(ctx, u, 1);
    swap(ctx, u, ally);
    if (aw(u, 2)) proc(ctx, u, 2);
    addShield(ctx, ally, aw(u, 2) ? 3 : 2);
  },
};

/**
 * Rumo ao Velocino: a Argo e os aliados colados andam juntos até 3 casas, empurrando inimigos (a
 * colisão deles dói o ataque da Argo). Regor
 * (3º Despertar): quem a proa empurra leva 2. Naos (5º): até 4 casas, e a tripulação ganha 1 de escudo.
 */
const argoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : lineCells(s, u, aw(u, 5) ? 4 : 3)),
  resolve(ctx, u, [pick]) {
    const s = ctx.s;
    const d = pickDir(u, pick!);
    const crew = [u, ...alliesOf(s, u).filter((h) => h !== u && isAdjacent(h, u) && canDisplace(s, h) && !h.body?.length)];
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    // Quem vai na frente abre caminho e anda primeiro.
    const order = [...crew].sort((a, b) => frontness(b, d) - frontness(a, d));
    const rammed = new Set<Unit>();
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
        if (isFoe(other, u)) {
          push(ctx, other, d, { source: u, impact: u.atk });
          rammed.add(other);
        }
        if (unitAt(s, ahead)) blocked = true;
      }
      if (blocked) break;
      for (const m of order) moveAlong(ctx, m, [here(m), add(m, d)], { carried: m !== u });
    }
    if (aw(u, 3) && rammed.size > 0) {
      proc(ctx, u, 3);
      for (const e of rammed) damage(ctx, e, 2, { source: u });
    }
    if (aw(u, 5)) {
      proc(ctx, u, 5);
      for (const m of crew) addShield(ctx, m, 1);
    }
  },
};

// ------------------------------------------------------------------ Baleia

/** Rabanada: empurra 2 casas todas as unidades da fileira dela (Kaffaljidhma, 5º Despertar: e da coluna), para longe; inimigo que bate leva o ataque dela +1 (aliados não se ferem). */
const baleiaUlt = selfCast("gold", (ctx, u) => {
  const inRow = (o: Unit) => cells(o).some((c) => c.y === u.y);
  const inColumn = (o: Unit) => aw(u, 5) && cells(o).some((c) => c.x === u.x);
  const hit = ctx.s.units.filter((o) => alive(o) && o !== u && (inRow(o) || inColumn(o)));
  if (hit.some((o) => !inRow(o))) proc(ctx, u, 5);
  pushAway(ctx, here(u), hit, { steps: 2, bonus: 1, impact: u.atk, source: u });
});

// ------------------------------------------------------------------ Boieiro

/** Pastoreio: empurra 1 casa (Thiba, 5º Despertar: 2), na direção escolhida, todos os inimigos do tabuleiro; quem bate leva o ataque dele. */
const boieiroUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const herd = foesOf(ctx.s, u).sort((a, b) => frontness(b, d) - frontness(a, d));
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of herd) push(ctx, e, d, { steps: aw(u, 5) ? 2 : 1, impact: u.atk, source: u });
  },
};

// ------------------------------------------------------------------ Cão Maior

/**
 * Mordida: +2 se o alvo já levou dano nesta rodada. Wezen (2º Despertar): envenenado ou marcado também
 * conta. Adhara (3º): +3. Sirius (6º): abate devolve a ação e 2 de movimento, uma vez por turno.
 */
const bitten = (s: BattleState, u: Unit, t: Unit) => t.hurtTurn === s.turn || (aw(u, 2) && (t.poison > 0 || isMarked(t)));
const mordida = melee({
  bonus: (s, u, t) => (bitten(s, u, t) ? (aw(u, 3) ? 3 : 2) : 0),
  before(ctx, u, t) {
    if (!bitten(ctx.s, u, t)) return;
    if (t.hurtTurn !== ctx.s.turn) proc(ctx, u, 2);
    if (aw(u, 3)) proc(ctx, u, 3);
  },
  after(ctx, u, target) {
    const tag = `canicula@${ctx.s.turn}`;
    if (alive(target) || !aw(u, 6) || !alive(u) || hasFlag(u, tag)) return;
    u.flags = [...(u.flags ?? []).filter((f) => !f.startsWith("canicula@")), tag];
    proc(ctx, u, 6);
    u.acted = false;
    u.mp = Math.max(u.mp, 2);
    ctx.events.push({ t: "refund", id: u.id });
    ctx.events.push({ t: "buff", id: u.id, label: "+2 mov" });
  },
});

/** Sirius: inimigos a até 2 casas (Furud, 5º Despertar: 3, e ficam marcados) ficam atordoados e são empurrados 1 casa para longe; quem bate leva o ataque dele. */
const siriusReach = (u: Unit) => (aw(u, 5) ? 3 : 2);
const caoMaiorUlt = selfCast(
  "gold",
  (ctx, u) => {
    const near = enemiesWithin(ctx.s, u, siriusReach(u));
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of near) {
      stun(ctx, e);
      if (aw(u, 5)) mark(ctx, e, u);
    }
    pushAway(ctx, here(u), near, { impact: u.atk, source: u });
  },
  (s, u) => enemiesWithin(s, u, siriusReach(u)).length > 0,
);

// ------------------------------------------------------------------ Cefeu

/**
 * Alcance do Cetro: 4, e Sombra (+1) nas rodadas pares (o Brilho fica nas passivas). Errai (1º
 * Despertar): +1. Alderamin (6º): até a borda.
 */
const cefeuRange = (s: BattleState, u: Unit) => (aw(u, 6) ? Infinity : (s.turn % 2 === 0 ? 5 : 4) + (aw(u, 1) ? 1 : 0));

/** O alvo do Cetro numa direção: o primeiro inimigo em linha (Kabalfird, 3º Despertar: por cima de aliados). */
function scepterHit(s: BattleState, u: Unit, d: Dir): Pos | null {
  for (const p of shotLine(s, here(u), d, cefeuRange(s, u))) {
    const other = unitAt(s, p);
    if (!other) continue;
    if (isFoe(other, u)) return p;
    if (!isAlly(other, u) || !aw(u, 3)) return null;
  }
  return null;
}

/** Cetro: tiro no primeiro inimigo em linha; +1 por casa além da primeira. Alfirk (2º): de 3 casas ou mais, empurra 1. */
const cefeu: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "shot",
  targets: (s, u) => DIRS.map((d) => scepterHit(s, u, d)).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const d = pickDir(u, pick!);
    const far = manhattan(pick!, here(u));
    attackFx(ctx, u, pick!, "shot", true);
    if (line(ctx.s, here(u), d, far - 1).some((p) => allyAt(ctx.s, p, u))) proc(ctx, u, 3);
    const base = ctx.s.turn % 2 === 0 ? 5 : 4;
    if (aw(u, 1) && far > base && far <= base + 1) proc(ctx, u, 1);
    if (aw(u, 6) && far > base + 1) proc(ctx, u, 6);
    damage(ctx, target, u.atk + far - 1, { source: u, via: "ranged" });
    if (aw(u, 2) && far >= 3 && alive(target)) {
      proc(ctx, u, 2);
      push(ctx, target, d, { source: u });
    }
  },
};

/** Régua do Universo: empurra 2 casas para longe todos os inimigos na mesma linha e coluna; quem bate leva o ataque dele (The Garnet Star, 5º: e fere 2). */
const inCross = (s: BattleState, u: Unit) => foesOf(s, u).filter((e) => cells(e).some((c) => c.x === u.x || c.y === u.y));
const cefeuUlt = selfCast(
  "gold",
  (ctx, u) => {
    const hit = inCross(ctx.s, u);
    pushAway(ctx, here(u), hit, { steps: 2, impact: u.atk, source: u });
    if (!aw(u, 5)) return;
    proc(ctx, u, 5);
    for (const e of hit) damage(ctx, e, 2, { source: u, via: "ranged" });
  },
  (s, u) => inCross(s, u).length > 0,
);

// ------------------------------------------------------------------ Centauro

/** Patas Dianteiras: coice na casa da frente e nas duas diagonais da frente: os inimigos levam o ataque dele e são empurrados 2 casas; quem bate leva o ataque de novo (Hadar, 5º Despertar: fere 2 e atordoa). */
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
    const hit = unitsOn(ctx.s, area).filter((e) => isFoe(e, u));
    for (const e of hit) damage(ctx, e, u.atk, { source: u });
    for (const e of hit.sort((a, b) => frontness(b, d) - frontness(a, d))) if (alive(e)) push(ctx, e, d, { steps: 2, impact: u.atk, source: u });
    if (!aw(u, 5) || hit.length === 0) return;
    proc(ctx, u, 5);
    for (const e of hit) {
      damage(ctx, e, 2, { source: u });
      stun(ctx, e);
    }
  },
};

// ------------------------------------------------------------------ Ema

/** Pisada: os inimigos colados levam o ataque dela e ficam atordoados; as unidades coladas são empurradas 1 casa (Acrux, 5º Despertar: 2), e inimigo que bate leva o ataque de novo. */
const touching = (s: BattleState, u: Unit) => s.units.filter((o) => alive(o) && o !== u && isAdjacent(o, u));
const emaUlt = selfCast(
  "gold",
  (ctx, u) => {
    const around = touching(ctx.s, u);
    for (const e of around) if (isFoe(e, u)) damage(ctx, e, u.atk, { source: u });
    for (const e of around) if (isFoe(e, u) && alive(e)) stun(ctx, e);
    if (aw(u, 5)) proc(ctx, u, 5);
    pushAway(ctx, here(u), around, { steps: aw(u, 5) ? 2 : 1, impact: u.atk, source: u });
  },
  (s, u) => touching(s, u).length > 0,
);

// ------------------------------------------------------------------ Fênix

/** Labareda: tiro no primeiro inimigo em linha; os vizinhos dele levam 1 (Wurren, 1º Despertar: 2). β Phe (3º): o alvo queima. */
const fenix = shot({
  range: Infinity,
  after(ctx, u, target) {
    const around = foesOf(ctx.s, u).filter((e) => e !== target && cells(e).some((c) => cells(target).some((t) => manhattan(c, t) === 1)));
    if (aw(u, 1) && around.length > 0) proc(ctx, u, 1);
    for (const e of around) damage(ctx, e, aw(u, 1) ? 2 : 1, { source: u, via: "ranged" });
    if (aw(u, 3) && alive(target)) {
      proc(ctx, u, 3);
      applyPoison(ctx, target, 2, u);
    }
  },
});

/** Voo de Fogo: atravessa até 4 casas, o ataque dela em cada inimigo (δ Phe, 5º Despertar: 5 casas e +1), e troca de lugar com o último. */
const flightReach = (u: Unit) => (aw(u, 5) ? 5 : 4);
const flightCells = (s: BattleState, u: Unit, d: Dir) => line(s, here(u), d, flightReach(u)).filter((p) => enemyAt(s, p, u));
const fenixUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) => DIRS.map((d) => flightCells(s, u, d).at(-1)).filter((p): p is Pos => !!p),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const hit = unitsOn(ctx.s, line(ctx.s, here(u), d, flightReach(u))).filter((o) => isFoe(o, u));
    const last = hit.at(-1);
    ctx.events.push({ t: "beam", from: here(u), to: pick!, style: "gold" });
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of hit) damage(ctx, e, u.atk + (aw(u, 5) ? 1 : 0), { source: u, via: "melee" });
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

/**
 * Clava: golpe colado que empurra 2 casas. Sarin (1º Despertar): a colisão dói +1. Semideus (6º):
 * golpeia todos os inimigos colados, e cada um voa 2 casas para longe.
 */
const clava: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u) => adjacentEnemyCells(s, u),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const d = pickDir(u, pick!);
    attackFx(ctx, u, pick!, "melee");
    const hit = aw(u, 6) ? [target, ...foesOf(ctx.s, u).filter((e) => e !== target && isAdjacent(e, u))] : [target];
    if (hit.length > 1) proc(ctx, u, 6);
    for (const e of hit) damage(ctx, e, u.atk, { source: u });
    for (const e of hit) {
      if (!alive(e)) continue;
      const r = push(ctx, e, e === target ? d : awayFrom(here(u), e), { steps: 2, bonus: aw(u, 1) ? 1 : 0, source: u });
      if (aw(u, 1) && r.hit) proc(ctx, u, 1);
    }
  },
};

/** Segura o Céu: ergue um inimigo colado (até o Eclipse) e o arremessa a até 3; cai atordoado e leva o dobro do ataque dele (Kornephoros, 5º: os inimigos colados onde ele cai levam o ataque). */
const herculesUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    if (picks.length === 0) return adjacentEnemyCells(s, u).filter((p) => canDisplace(s, enemyAt(s, p, u)!, { force: true }));
    const target = enemyAt(s, picks[0]!, u);
    return target ? landingSpots(s, target) : [];
  },
  resolve(ctx, u, [first, drop]) {
    const target = enemyAt(ctx.s, first!, u);
    if (!target) return;
    attackFx(ctx, u, first!, "gold");
    teleport(ctx, target, drop!);
    stun(ctx, target);
    damage(ctx, target, 2 * u.atk, { source: u, via: "pure" });
    if (!aw(u, 5)) return;
    const splashed = foesOf(ctx.s, u).filter((e) => e !== target && cells(e).some((c) => manhattan(c, drop!) === 1));
    if (splashed.length > 0) proc(ctx, u, 5);
    for (const e of splashed) damage(ctx, e, u.atk, { source: u });
  },
};

// ------------------------------------------------------------------ Hidra

/** Constrição: o alvo fica preso (Ukdah, 1º Despertar: e envenenado). */
function squeeze(ctx: Ctx, u: Unit, e: Unit): void {
  if (!alive(e)) return;
  root(ctx, e);
  if (!aw(u, 1)) return;
  proc(ctx, u, 1);
  applyPoison(ctx, e, 2, u);
}

/** Constrição. Alphard (6º Despertar): golpeia mais um inimigo colado por Cabeça ganha na luta. */
const constriction = melee({
  after(ctx, u, target) {
    squeeze(ctx, u, target);
    if (!aw(u, 6) || !u.stacks) return;
    const extra = foesOf(ctx.s, u)
      .filter((e) => e !== target && isAdjacent(e, u))
      .sort((a, b) => a.hp - b.hp)
      .slice(0, u.stacks);
    if (extra.length > 0) proc(ctx, u, 6);
    for (const e of extra) {
      attackFx(ctx, u, nearest(e, here(u)), "melee");
      damage(ctx, e, u.atk, { source: u });
      squeeze(ctx, u, e);
    }
  },
});

/** Pântano de Lerna: os inimigos na área 3×3 em volta dela levam o ataque dela e ficam presos (Minazal, 5º Despertar: e envenenados). */
const inSwamp = (s: BattleState, u: Unit) => foesOf(s, u).filter((e) => cells(e).some((c) => Math.abs(c.x - u.x) <= 1 && Math.abs(c.y - u.y) <= 1));
const hidraUlt = selfCast(
  "gold",
  (ctx, u) => {
    const caught = inSwamp(ctx.s, u);
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of caught) {
      damage(ctx, e, u.atk, { source: u });
      if (!alive(e)) continue;
      root(ctx, e);
      if (aw(u, 5)) applyPoison(ctx, e, 2, u);
    }
  },
  (s, u) => inSwamp(s, u).length > 0,
);

// ------------------------------------------------------------------ Homem Velho

/** Bastão: empurra 1 casa, para o lado que quiser, um inimigo a até 2 casas, e o fere com metade do ataque (Hatysa, 1º Despertar: 3 casas; Aldebaran, 3º: +2 de dano). */
const homemVelho: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets(s, u, picks) {
    if (picks.length === 0) return enemiesWithin(s, u, aw(u, 1) ? 3 : 2).filter((e) => e.size === 1 && canDisplace(s, e)).map(here);
    return DIRS.map((d) => add(picks[0]!, d)).filter((p) => inBounds(s, p));
  },
  resolve(ctx, u, [first, second]) {
    const target = enemyAt(ctx.s, first!, u);
    if (!target) return;
    attackFx(ctx, u, first!, "magic");
    if (aw(u, 1) && manhattan(first!, here(u)) > 2) proc(ctx, u, 1);
    push(ctx, target, dirOf(first!, second!), { source: u });
    if (!alive(target)) return;
    if (aw(u, 3)) proc(ctx, u, 3);
    damage(ctx, target, meioAtaque(u) + (aw(u, 3) ? 2 : 0), { source: u, via: "ranged" });
  },
};

/**
 * Chegada das Chuvas: espelha uma fileira (quem está numa ponta vai para a outra). Quem não pode
 * ser deslocado segura a casa, e quem iria para ela fica onde está.
 */
function mirrorPlan(s: BattleState, y: number): Unit[] {
  const mirrorX = (u: Unit) => s.w - 1 - u.x;
  // Quem cairia num destroço do outro lado fica onde está.
  let moving = s.units.filter((o) => alive(o) && o.y === y && cells(o).length === 1 && o.x !== mirrorX(o) && inBounds(s, { x: mirrorX(o), y }) && canDisplace(s, o, { swap: true }));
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
    for (let y = 0; y < s.h; y++) if (mirrorPlan(s, y).length > 0) for (let x = 0; x < s.w; x++) if (inBounds(s, { x, y })) out.push({ x, y });
    return out;
  },
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const plan = mirrorPlan(ctx.s, pick!.y).map((o) => ({ o, to: { x: ctx.s.w - 1 - o.x, y: o.y } }));
    for (const { o, to } of plan) teleport(ctx, o, to);
    // Betelgeuse (5º Despertar): a tempestade fere os inimigos que trocam de lado.
    // A chuva fere com o ataque dele os inimigos que mudaram de ponta.
    const soaked = plan.map(({ o }) => o).filter((o) => isFoe(o, u));
    if (aw(u, 5) && soaked.length > 0) proc(ctx, u, 5);
    for (const e of soaked) damage(ctx, e, u.atk + (aw(u, 5) ? 2 : 0), { source: u, via: "ranged" });
  },
};

// ------------------------------------------------------------------ Ofiúco

/** Bastão de Asclépio: a serpente percorre uma linha; cura 3 (+1 a cada 10 níveis) os aliados e envenena os inimigos (Sinistra, 5º: cura +1, veneno de 3 rodadas). */
const ofiucoUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const ray = line(ctx.s, here(u), pickDir(u, pick!));
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const o of unitsOn(ctx.s, ray)) {
      if (isAlly(o, u)) heal(ctx, o, (aw(u, 5) ? 4 : 3) + levelBonus(u) + healBonus(u), { source: u });
      else if (isFoe(o, u)) applyPoison(ctx, o, aw(u, 5) ? 3 : 2, u);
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
    // Homam (1º Despertar): a fonte dura 3 rodadas.
    if (aw(u, 1)) proc(ctx, u, 1);
    addField(ctx, { kind: "fonte", cells: [pick!], owner: u.id, turns: aw(u, 1) ? 3 : 2, power: 3 * gallop(u) });
  },
};

/** Grande Quadrado: num quadrado 2×2 a até 3 casas, os aliados curam 4 (+1 a cada 10 níveis) e os inimigos saem empurrados; quem bate leva o ataque dele. */
const pegasoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => cellsWithin(s, u, 3).filter((p) => squareFits(s, u, p)),
  resolve(ctx, u, [pick]) {
    const area = squareFrom(u, pick!);
    const top = Math.min(...area.map((a) => a.y));
    const left = Math.min(...area.map((a) => a.x));
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    for (const o of unitsOn(ctx.s, area)) if (isAlly(o, u)) heal(ctx, o, (4 + levelBonus(u)) * gallop(u), { source: u });
    for (const e of unitsOn(ctx.s, area).filter((o) => isFoe(o, u))) {
      const inside = cells(e).find((c) => area.some((a) => same(a, c)))!;
      // Sai pelo lado do quadrado em que está; se um lado está fechado, tenta o outro.
      const outward: Dir[] = [inside.y === top ? 0 : 2, inside.x === left ? 3 : 1];
      const d = outward.find((k) => freeCell(ctx.s, add(inside, k))) ?? outward[0]!;
      push(ctx, e, d, { impact: u.atk, source: u });
      // Scheat (5º Despertar): sai com um coice.
      if (aw(u, 5) && alive(e)) {
        proc(ctx, u, 5);
        damage(ctx, e, 2, { source: u });
      }
    }
  },
};

// ------------------------------------------------------------------ Perseu

/**
 * Harpe: contra atordoado ou preso (Miram, 1º Despertar: ou marcado), o dano dobra. Gorgonea Secunda
 * (3º): o alvo fica preso. Mirfak (6º): se abater, o Perseu some (nenhum inimigo o mira na próxima rodada).
 */
const harpe = melee({
  bonus: (_s, u, t) => (isStunned(t) || isRooted(t) || (aw(u, 1) && isMarked(t)) ? u.atk : 0),
  before(ctx, u, t) {
    if (aw(u, 1) && isMarked(t) && !isStunned(t) && !isRooted(t)) proc(ctx, u, 1);
  },
  after(ctx, u, target) {
    if (alive(target)) {
      if (!aw(u, 3)) return;
      proc(ctx, u, 3);
      root(ctx, target);
      return;
    }
    if (!aw(u, 6) || !alive(u)) return;
    proc(ctx, u, 6);
    u.hidden = true;
    // No duelo, "na próxima rodada" é a rodada seguinte inteira: o status vale até o fim dela.
    if (ctx.s.pvp) setFlag(u, `hades@${ctx.s.turn}`);
    ctx.events.push({ t: "buff", id: u.id, label: "Capacete de Hades" });
  },
});

/** Cabeça da Medusa: petrifica os inimigos em linha até a borda (não andam nem atacam) e os fere com o ataque dele. Algol (5º): para trás também. */
const perseuUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const front = line(ctx.s, here(u), d);
    const back = aw(u, 5) ? line(ctx.s, here(u), opposite(d)) : [];
    for (const ray of [front, back]) if (ray.length > 0) ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    if (unitsOn(ctx.s, back).some((o) => isFoe(o, u))) proc(ctx, u, 5);
    for (const e of unitsOn(ctx.s, [...front, ...back]).filter((o) => isFoe(o, u))) {
      damage(ctx, e, u.atk, { source: u, via: "ranged" });
      if (!alive(e)) continue;
      stun(ctx, e);
      root(ctx, e);
    }
  },
};

// ------------------------------------------------------------------ Plêiades

/**
 * Cura das Plêiades com a Irmandade: quem já estava com HP cheio ganha 1 de escudo (Electra, 2º
 * Despertar: 2). Alcyone (6º): o escudo vem sempre, com HP cheio ou não.
 */
function sisterHeal(ctx: Ctx, u: Unit, ally: Unit, amount: number): void {
  const full = ally.hp >= ally.maxHp;
  heal(ctx, ally, amount + healBonus(u), { source: u });
  if (!full && !aw(u, 6)) return;
  if (!full) proc(ctx, u, 6);
  if (aw(u, 2)) proc(ctx, u, 2);
  addShield(ctx, ally, aw(u, 2) ? 2 : 1);
}

/** Aglomerado: cura 2 (Maia, 3º Despertar: 3) todos os aliados a até 2 casas (Taygeta, 1º: 3). */
const clusterReach = (u: Unit) => (aw(u, 1) ? 3 : 2);
const pleiades = selfCast(
  "magic",
  (ctx, u) => {
    const allies = alliesWithin(ctx.s, u, clusterReach(u));
    if (aw(u, 1) && allies.some((a) => manhattan(here(a), here(u)) > 2)) proc(ctx, u, 1);
    if (aw(u, 3)) proc(ctx, u, 3);
    for (const ally of allies) sisterHeal(ctx, u, ally, aw(u, 3) ? 3 : 2);
  },
  (s, u) => alliesWithin(s, u, clusterReach(u)).length > 0,
);

/** Reencontro: os 3 aliados mais feridos (Atlas, 5º Despertar: 4, e curam +1) vão para casas livres ao lado dela e curam 3 (+1 a cada 10 níveis). */
const pleiadesUlt = selfCast(
  "gold",
  (ctx, u) => {
    const s = ctx.s;
    const sisters = alliesOf(s, u)
      .filter((h) => h !== u)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
      .slice(0, aw(u, 5) ? 4 : 3);
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const ally of sisters) {
      if (!isAdjacent(ally, u) && canDisplace(s, ally, { swap: true })) {
        // O Dragão chega com o corpo ajeitado nas casas livres (`laidOut`).
        const parts = DIRS.map((d) => add(u, d))
          .filter((p) => freeCell(s, p))
          .map((p) => laidOut(s, ally, p))
          .find((p) => p);
        if (parts) placeAt(ctx, ally, parts);
      }
      sisterHeal(ctx, u, ally, (aw(u, 5) ? 4 : 3) + levelBonus(u));
    }
  },
  (s, u) => alliesOf(s, u).some((h) => h !== u),
);

// ------------------------------------------------------------------ Ursa Maior

/** Grande Carro: anda até 3 casas em linha empurrando à frente a fila de inimigos colados; cada um leva o ataque dela uma vez, e quem bate leva o ataque de novo (Alkaid, 5º: +2). */
const ursaMaiorUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : lineCells(s, u, 3)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const run = new Set<Unit>();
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
      if (train.some((o) => !isFoe(o, u))) break;
      for (const o of [...train].reverse()) {
        if (!run.has(o)) damage(ctx, o, u.atk, { source: u });
        run.add(o);
        if (alive(o)) push(ctx, o, d, { impact: u.atk, source: u });
      }
      if (unitAt(ctx.s, ahead)) break;
      moveAlong(ctx, u, [here(u), ahead]);
    }
    if (!aw(u, 5) || run.size === 0) return;
    proc(ctx, u, 5);
    for (const o of run) damage(ctx, o, 2, { source: u });
  },
};

// ------------------------------------------------------------------ Ursa Menor

/**
 * Norte: cura 3 um aliado a até 3; ele não pode ser deslocado até o próximo turno. Yildun (1º
 * Despertar): a até 4. Pherkad (2º): +1 de escudo. Kochab (3º): cura 4.
 */
const ursaMenor = healOne({
  range: (u) => (aw(u, 1) ? 4 : 3),
  amount: (_s, u) => (aw(u, 3) ? 4 : 3),
  after(ctx, u, ally) {
    ally.anchored = true;
    if (aw(u, 1) && manhattan(here(ally), here(u)) > 3) proc(ctx, u, 1);
    if (aw(u, 3)) proc(ctx, u, 3);
    if (!aw(u, 2)) return;
    proc(ctx, u, 2);
    addShield(ctx, ally, 1);
  },
});

/**
 * Eixo do Céu: por 1 rodada, ninguém no tabuleiro pode ser deslocado, e todos os aliados curam 3 (+1
 * a cada 10 níveis) (Circitores, 5º: e os inimigos ficam enfraquecidos).
 */
const ursaMenorUlt = selfCast("gold", (ctx, u) => {
  addField(ctx, { kind: "eixo", cells: [], owner: u.id, turns: 1 });
  for (const h of alliesOf(ctx.s, u)) heal(ctx, h, 3 + levelBonus(u) + healBonus(u), { source: u });
  if (!aw(u, 5)) return;
  proc(ctx, u, 5);
  for (const e of foesOf(ctx.s, u)) weaken(ctx, e);
});

export const KITS5 = {
  aguia: { skill: aguia, ult: aguiaUlt },
  // Corrente: puxa uma unidade a até 4 em linha (Nembus, 1º: 5); o inimigo puxado leva metade do
  // ataque dela. Elos: inimigo puxado por ela fica preso (Almach, 2º: e leva +1 por casa arrastada).
  // Mirach (3º): aliado puxado ganha 2 de escudo.
  andromeda: {
    skill: lasso((u) => (aw(u, 1) ? 5 : 4), {
      anyone: true,
      base: 4,
      after(ctx, u, target, moved) {
        if (isAlly(target, u)) {
          if (!aw(u, 3)) return;
          proc(ctx, u, 3);
          addShield(ctx, target, 2);
          return;
        }
        if (!isFoe(target, u)) return;
        root(ctx, target);
        if (alive(target)) damage(ctx, target, meioAtaque(u), { source: u, via: "pull" });
        if (aw(u, 2) && moved > 0 && alive(target)) {
          proc(ctx, u, 2);
          damage(ctx, target, moved, { source: u, via: "pull" });
        }
      },
    }),
    ult: andromedaUlt,
  },
  argo_navis: { skill: argo, ult: argoUlt },
  // Tragada: puxa para colado um inimigo a até 3 em linha (Menkar, 1º: 4), que leva metade do ataque
  // dela. Diphda (2º): o ataque inteiro. Dheneb (3º): ela ganha 2 de escudo.
  baleia: {
    skill: lasso((u) => (aw(u, 1) ? 4 : 3), {
      base: 3,
      after(ctx, u, target) {
        if (alive(target)) {
          if (aw(u, 2)) proc(ctx, u, 2);
          damage(ctx, target, aw(u, 2) ? u.atk : meioAtaque(u), { source: u });
        }
        if (!aw(u, 3)) return;
        proc(ctx, u, 3);
        addShield(ctx, u, 2);
      },
    }),
    ult: baleiaUlt,
  },
  // Cajado: puxa um inimigo a até 2 em linha (Izar, 1º: 3), que leva metade do ataque dele e passa
  // a mirar o Boieiro. Muphrid (2º): o ataque inteiro. Seginus (3º): os inimigos colados nele também
  // viram para o Boieiro.
  boieiro: {
    skill: lasso((u) => (aw(u, 1) ? 3 : 2), {
      base: 2,
      after(ctx, u, target) {
        if (alive(target)) {
          if (aw(u, 2)) proc(ctx, u, 2);
          damage(ctx, target, aw(u, 2) ? u.atk : meioAtaque(u), { source: u });
        }
        const herd = aw(u, 3) ? foesOf(ctx.s, u).filter((e) => e !== target && isAdjacent(e, target)) : [];
        if (herd.length > 0) proc(ctx, u, 3);
        taunt(ctx, u, [target, ...herd].filter(alive));
      },
    }),
    ult: boieiroUlt,
  },
  cao_maior: { skill: mordida, ult: caoMaiorUlt },
  cefeu: { skill: cefeu, ult: cefeuUlt },
  // Lança Dupla: a casa colada e a seguinte (Menkent, 1º: 3 casas). Muhlifain (2º): o inimigo mais
  // distante atingido é empurrado 1 casa.
  centauro: {
    skill: strikeAhead((u) => (aw(u, 1) ? 3 : 2), {
      after(ctx, u, hit, d) {
        if (aw(u, 1) && hit.some((e) => distance(e, here(u)) >= 3)) proc(ctx, u, 1);
        const far = hit.filter(alive).sort((a, b) => frontness(b, d) - frontness(a, d))[0];
        if (!aw(u, 2) || !far) return;
        proc(ctx, u, 2);
        push(ctx, far, d, { source: u });
      },
    }),
    ult: centauroUlt,
  },
  // Bicada Larga: as duas casas à frente. Atria (2º): empurra os atingidos. Hadar (6º): depois de
  // andar 3 casas ou mais, fere o dobro.
  ema: {
    skill: strikeAhead(() => 2, {
      bonus: (u) => (aw(u, 6) && (u.walked ?? 0) >= 3 ? u.atk : 0),
      after(ctx, u, hit, d) {
        if (aw(u, 6) && (u.walked ?? 0) >= 3 && hit.length > 0) proc(ctx, u, 6);
        if (!aw(u, 2)) return;
        const pushed = hit.filter(alive).sort((a, b) => frontness(b, d) - frontness(a, d));
        if (pushed.length > 0) proc(ctx, u, 2);
        for (const e of pushed) push(ctx, e, d, { source: u });
      },
    }),
    ult: emaUlt,
  },
  fenix: { skill: fenix, ult: fenixUlt },
  hercules: { skill: clava, ult: herculesUlt },
  hidra: { skill: constriction, ult: hidraUlt },
  homem_velho: { skill: homemVelho, ult: homemVelhoUlt },
  // Antídoto: cura 3 e tira atordoado, preso e marcado. Cebalrai (1º): cura 4. Sabik (2º): +1 de escudo.
  ofiuco: {
    skill: healOne({
      range: 3,
      amount: (_s, u) => (aw(u, 1) ? 4 : 3),
      after(ctx, u, ally) {
        cleanse(ctx, ally, ["stunned", "rooted", "marked"]);
        if (aw(u, 1)) proc(ctx, u, 1);
        if (!aw(u, 2)) return;
        proc(ctx, u, 2);
        addShield(ctx, ally, 1);
      },
    }),
    ult: ofiucoUlt,
  },
  pegaso: { skill: pegaso, ult: pegasoUlt },
  perseu: { skill: harpe, ult: perseuUlt },
  pleiades: { skill: pleiades, ult: pleiadesUlt },
  // Patada: empurra 1 (Phecda, 2º: 2) e dá 2 de escudo à Ursa (Megrez, 1º: 3).
  ursa_maior: {
    skill: melee({
      after(ctx, u, target, d) {
        const { moved } = push(ctx, target, d, { steps: aw(u, 2) ? 2 : 1, source: u });
        if (aw(u, 2) && moved >= 2) proc(ctx, u, 2);
        if (aw(u, 1)) proc(ctx, u, 1);
        addShield(ctx, u, aw(u, 1) ? 3 : 2);
      },
    }),
    ult: ursaMaiorUlt,
  },
  ursa_menor: { skill: ursaMenor, ult: ursaMenorUlt },
} satisfies Record<string, Kit>;
