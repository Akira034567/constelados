import { DIRS, type Dir, type Pos } from "../types";
import { addShield, damage, heal, type Ctx, type Via } from "./effects";
import { add, alive, alliesOf, byId, cells, dirTo, dirToward, foesOf, inBounds, isAlly, isFoe, line, manhattan, neighbors, teamOf, unitAt } from "./grid";
import { AIMED } from "./enemyAi";
import { hasFlag } from "./status";
import { fieldAt } from "./status";
import type { BattleState, FxStyle, Unit } from "./types";

/**
 * Peças comuns das habilidades: a interface `SkillLogic`, consultas de alvo e construtores para os
 * moldes que se repetem no elenco (golpe colado, tiro em linha, cura num aliado, habilidade em si).
 */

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

export interface Kit {
  skill: SkillLogic;
  ult?: SkillLogic;
}

export const here = (u: Unit): Pos => ({ x: u.x, y: u.y });
/** O inimigo de `of` (quem age) na casa. */
export const enemyAt = (s: BattleState, p: Pos, of: Unit) => {
  const other = unitAt(s, p);
  return other && isFoe(other, of) ? other : undefined;
};
/** O aliado de `of` (quem age) na casa; pode ser ele mesmo. */
export const allyAt = (s: BattleState, p: Pos, of: Unit) => {
  const other = unitAt(s, p);
  return other && isAlly(other, of) ? other : undefined;
};
export const adjacentEnemyCells = (s: BattleState, u: Unit) => neighbors(s, u).filter((p) => enemyAt(s, p, u));
/** Direção da escolha a partir do herói. A escolha sempre vem de `targets`, então está alinhada. */
export const pickDir = (u: Unit, pick: Pos): Dir => dirTo(here(u), pick) ?? dirToward(here(u), pick);
/** Direção de uma casa para outra (alinhadas ou não). */
export const dirOf = (from: Pos, to: Pos): Dir => dirTo(from, to) ?? dirToward(from, to);
export const distance = (a: Unit, p: Pos) => Math.min(...cells(a).map((c) => manhattan(c, p)));
export const perpendicular = (d: Dir): [Dir, Dir] => [((d + 1) % 4) as Dir, ((d + 3) % 4) as Dir];

/** Casas a até `range` (Manhattan) da unidade, dentro do tabuleiro. */
export function cellsWithin(s: BattleState, u: Unit, range: number): Pos[] {
  const out: Pos[] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (manhattan({ x, y }, here(u)) <= range && inBounds(s, { x, y })) out.push({ x, y });
  return out;
}

/** Aliados vivos a até `range` casas; `self` inclui o próprio herói. */
export const alliesWithin = (s: BattleState, u: Unit, range: number, self = false) =>
  alliesOf(s, u).filter((h) => (self || h !== u) && manhattan(here(h), here(u)) <= range);

/** Inimigos a até `range` casas (qualquer casa da pegada conta). */
export const enemiesWithin = (s: BattleState, u: Unit, range: number) => foesOf(s, u).filter((e) => distance(e, here(u)) <= range);

/** Breu do Saco de Carvão e bloco do Escultor param tiros e raios de qualquer lado. */
export function stopsShots(s: BattleState, p: Pos): boolean {
  if (fieldAt(s, p, "breu")) return true;
  const other = unitAt(s, p);
  return !!other && other.side === "neutral" && other.kind === "bloco";
}

/** Casas que um tiro percorre: até a borda, `max` casas ou a primeira casa que para tiros. */
export function shotLine(s: BattleState, from: Pos, d: Dir, max = Infinity): Pos[] {
  const out: Pos[] = [];
  for (const p of line(s, from, d, max)) {
    out.push(p);
    if (stopsShots(s, p)) break;
  }
  return out;
}

/** O primeiro alvo de um tiro em linha (qualquer unidade para o tiro). */
export function firstInLine(s: BattleState, u: Unit, d: Dir, range: number, from = 1) {
  const ray = shotLine(s, here(u), d, range);
  for (let i = 0; i < ray.length; i++) {
    const p = ray[i]!;
    const other = unitAt(s, p);
    if (!other) continue;
    if (i + 1 < from) continue;
    return { unit: other, at: p };
  }
  return null;
}

/** Casas com inimigo atingíveis por um tiro no primeiro alvo em linha (aliado na frente bloqueia). */
export function shotTargets(s: BattleState, u: Unit, range: number, from = 1): Pos[] {
  return DIRS.map((d) => firstInLine(s, u, d, range, from))
    .filter((hit) => hit && isFoe(hit.unit, u))
    .map((hit) => hit!.at);
}

/** Uma casa colada livre (dentro do tabuleiro). */
export const freeCell = (s: BattleState, p: Pos) => inBounds(s, p) && !unitAt(s, p);

/**
 * Área 2×2 escolhida por uma casa (Névoa, Rajada Alada). No time de baixo (0) a casa é o canto
 * superior esquerdo; no time de cima (1) é o canto inferior direito — a mesma área que o jogador
 * dele vê na tela girada 180°.
 */
export const squareFrom = (u: Unit, p: Pos): Pos[] => {
  const o = teamOf(u) === 1 ? { x: p.x - 1, y: p.y - 1 } : p;
  return [o, { x: o.x + 1, y: o.y }, { x: o.x, y: o.y + 1 }, { x: o.x + 1, y: o.y + 1 }];
};
export const squareFits = (s: BattleState, u: Unit, p: Pos) => (teamOf(u) === 1 ? p.x - 1 >= 0 && p.y - 1 >= 0 : p.x + 1 < s.w && p.y + 1 < s.h);

/** Herói não pode andar por conta própria (Preso). */
export const stuck = (u: Unit) => (u.rooted ?? 0) > 0;

export function attackFx(ctx: Ctx, u: Unit, to: Pos, style: FxStyle, beam = false): void {
  ctx.events.push({ t: "attack", id: u.id, to, style });
  if (beam) ctx.events.push({ t: "beam", from: here(u), to, style });
}

// ------------------------------------------------------------------ moldes

interface MeleeOptions {
  style?: FxStyle;
  /** Dano extra contra este alvo. */
  bonus?: (s: BattleState, u: Unit, target: Unit) => number;
  /** Antes do golpe, com o alvo ainda intacto (para acender o Despertar que muda o dano). */
  before?: (ctx: Ctx, u: Unit, target: Unit) => void;
  /** O que acontece depois do golpe (empurrão, marca, veneno...). */
  after?: (ctx: Ctx, u: Unit, target: Unit, d: Dir) => void;
}

/** Golpe numa casa colada (mira por direção). */
export function melee(opts: MeleeOptions = {}): SkillLogic {
  const style = opts.style ?? "melee";
  return {
    steps: 1,
    aim: "dir",
    style,
    targets: (s, u) => adjacentEnemyCells(s, u),
    resolve(ctx, u, [pick]) {
      const target = enemyAt(ctx.s, pick!, u);
      if (!target) return;
      const d = pickDir(u, pick!);
      attackFx(ctx, u, pick!, style);
      opts.before?.(ctx, u, target);
      damage(ctx, target, u.atk + (opts.bonus?.(ctx.s, u, target) ?? 0), { source: u });
      opts.after?.(ctx, u, target, d);
    },
  };
}

interface ShotOptions {
  range: number | ((s: BattleState, u: Unit) => number);
  /** Distância mínima do alvo (o Telescópio não acerta de perto). */
  from?: number;
  style?: FxStyle;
  bonus?: (s: BattleState, u: Unit, target: Unit, at: Pos) => number;
  after?: (ctx: Ctx, u: Unit, target: Unit, d: Dir, at: Pos) => void;
}

/** Tiro no primeiro inimigo em linha (mira por direção). */
export function shot(opts: ShotOptions): SkillLogic {
  const style = opts.style ?? "shot";
  const range = (s: BattleState, u: Unit) => (typeof opts.range === "number" ? opts.range : opts.range(s, u));
  return {
    steps: 1,
    aim: "dir",
    style,
    targets: (s, u) => shotTargets(s, u, range(s, u), opts.from),
    resolve(ctx, u, [pick]) {
      const target = enemyAt(ctx.s, pick!, u);
      if (!target) return;
      const d = pickDir(u, pick!);
      attackFx(ctx, u, pick!, style, true);
      damage(ctx, target, u.atk + (opts.bonus?.(ctx.s, u, target, pick!) ?? 0), { source: u, via: "ranged" });
      opts.after?.(ctx, u, target, d, pick!);
    },
  };
}

interface HealOptions {
  /** Alcance; pode depender do herói (Despertares). */
  range: number | ((u: Unit) => number);
  amount: number | ((s: BattleState, u: Unit, ally: Unit) => number);
  /** Pode curar a si mesmo. */
  self?: boolean;
  after?: (ctx: Ctx, u: Unit, ally: Unit) => void;
}

/** Cura num aliado a até `range` casas (mira por casa). */
export function healOne(opts: HealOptions): SkillLogic {
  return {
    steps: 1,
    aim: "cell",
    style: "magic",
    targets: (s, u) => alliesWithin(s, u, typeof opts.range === "number" ? opts.range : opts.range(u), opts.self).map(here),
    resolve(ctx, u, [pick]) {
      const ally = allyAt(ctx.s, pick!, u);
      if (!ally) return;
      attackFx(ctx, u, pick!, "magic");
      const amount = typeof opts.amount === "number" ? opts.amount : opts.amount(ctx.s, u, ally);
      heal(ctx, ally, amount + healBonus(u), { source: u });
      opts.after?.(ctx, u, ally);
    },
  };
}

/** Promessa (Cabeleira de Berenice): depois que um aliado cai, as curas dela ganham +2. */
export const healBonus = (u: Unit) => (u.kind === "cabeleira_de_berenice" && hasFlag(u, "promessa") ? 2 : 0);

/** +1 a cada 10 níveis: o quanto as curas fixas das ults crescem com o nível (como o Acorde da Lira). */
export const levelBonus = (u: Unit) => Math.floor((u.level ?? 1) / 10);

/** Habilidade em si mesmo (mira na própria casa). */
export function selfCast(style: FxStyle, resolve: (ctx: Ctx, u: Unit) => void, usable?: (s: BattleState, u: Unit) => boolean): SkillLogic {
  return {
    steps: 1,
    aim: "cell",
    style,
    targets: (s, u) => (usable && !usable(s, u) ? [] : [here(u)]),
    resolve(ctx, u) {
      ctx.events.push({ t: "attack", id: u.id, to: here(u), style });
      resolve(ctx, u);
    },
  };
}

/** Escudo num aliado (ou em si). */
export const shieldUp = (ctx: Ctx, u: Unit, amount: number) => addShield(ctx, u, amount);

/** Fere todos os inimigos colados numa unidade. */
export function hitAdjacent(ctx: Ctx, u: Unit, amount: number, via: Via = "melee"): void {
  for (const e of foesOf(ctx.s, u)) if (alive(e) && cells(e).some((c) => cells(u).some((p) => manhattan(c, p) === 1))) damage(ctx, e, amount, { source: u, via });
}

/**
 * Provocação: estes inimigos viram a mira (todo ataque com direção, menos a Queda do Meteoro) para a unidade. Quem não está colado
 * golpeia a casa entre os dois. No duelo, o herói adversário fica provocado (`Unit.taunted`; os Gêmeos, os dois).
 */
export function taunt(ctx: Ctx, u: Unit, who: Unit[]): void {
  for (const e of who) {
    if (ctx.s.pvp && e.side === "hero") {
      for (const piece of [e, e.twin ? byId(ctx.s, e.twin) : undefined]) if (piece) piece.taunted = u.id;
      ctx.events.push({ t: "taunt", id: e.id, by: u.id });
      continue;
    }
    const intent = ctx.s.intents.find((i) => i.unitId === e.id);
    if (!intent || !AIMED.has(intent.kind)) continue;
    intent.dir = dirTo(here(e), here(u)) ?? dirToward(here(e), here(u));
    e.facing = intent.dir;
    ctx.events.push({ t: "taunt", id: e.id, by: u.id });
  }
}

/** As 4 casas coladas (dentro do tabuleiro), com a direção. */
export const around = (s: BattleState, p: Pos) =>
  DIRS.map((d) => ({ d, p: add(p, d) })).filter((e) => inBounds(s, e.p));
