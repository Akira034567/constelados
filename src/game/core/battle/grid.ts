import { DIR_VEC, DIRS, type Dir, type Pos } from "../types";
import type { BattleState, Unit } from "./types";

export const add = (p: Pos, d: Dir, steps = 1): Pos => ({ x: p.x + DIR_VEC[d].x * steps, y: p.y + DIR_VEC[d].y * steps });
export const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;
export const manhattan = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/** A casa é um destroço (pedra no tabuleiro). */
export const isWall = (s: Pick<BattleState, "walls">, p: Pos) => !!s.walls?.some((w) => w.x === p.x && w.y === p.y);
/** Casa jogável: dentro da borda e fora dos destroços (para as regras, um destroço é borda). */
export const inBounds = (s: BattleState, p: Pos) => p.x >= 0 && p.y >= 0 && p.x < s.w && p.y < s.h && !isWall(s, p);
export const key = (p: Pos) => `${p.x},${p.y}`;
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const rotateCw = (d: Dir): Dir => ((d + 1) % 4) as Dir;

export const alive = (u: Unit) => u.hp > 0;
export const living = (s: BattleState) => s.units.filter(alive);
/** Peças de herói vivas (as que têm kit), de qualquer time. Para "aliado de quem age", `alliesOf`. */
export const heroes = (s: BattleState) => s.units.filter((u) => alive(u) && u.side === "hero");
/** Eclipsados vivos (as peças com IA de inimigo). Para "inimigo de quem age", `foesOf`. */
export const enemies = (s: BattleState) => s.units.filter((u) => alive(u) && u.side === "enemy");
export const byId = (s: BattleState, id: string) => s.units.find((u) => u.id === id);

// ------------------------------------------------------------------ aliança

/** Time de uma peça: −1 para quem não luta por ninguém (o bloco do Escultor). */
export type Team = -1 | 0 | 1;

/** O time da peça: no duelo, `team`; no PvE, herói é o 0 e inimigo o 1; o neutro é de ninguém. */
export const teamOf = (u: Unit): Team => u.team ?? (u.side === "hero" ? 0 : u.side === "enemy" ? 1 : -1);

/** Do mesmo time (uma peça é aliada de si mesma). O neutro não é aliado de ninguém. */
export function isAlly(a: Unit, b: Unit): boolean {
  const t = teamOf(a);
  return t !== -1 && t === teamOf(b);
}

/** De times opostos. O neutro não é inimigo de ninguém. */
export function isFoe(a: Unit, b: Unit): boolean {
  const ta = teamOf(a);
  const tb = teamOf(b);
  return ta !== -1 && tb !== -1 && ta !== tb;
}

/** Aliados vivos de `u`, ele incluído (no PvE, para um herói, é `heroes`). */
export const alliesOf = (s: BattleState, u: Unit) => s.units.filter((o) => alive(o) && isAlly(o, u));

/** Inimigos vivos de `u` (no PvE, para um herói, é `enemies`). */
export const foesOf = (s: BattleState, u: Unit) => s.units.filter((o) => alive(o) && isFoe(o, u));

/** Peças de herói vivas de um time (o esquadrão daquele lado). */
export const squadOf = (s: BattleState, team: 0 | 1) => s.units.filter((u) => alive(u) && u.side === "hero" && teamOf(u) === team);

/**
 * A frente do time da peça, no referencial absoluto: o time 0 (embaixo) joga para cima; o time 1
 * (em cima, no duelo), para baixo. É o "para cima" das passivas (Rastro da Popa, a casa de cima do
 * Trono...).
 */
export const forwardOf = (u: Unit): Dir => (teamOf(u) === 1 ? 2 : 0);

/** A fileira de trás do lado da peça (Altitude e Ninho Alto da Águia). */
export const backRowOf = (s: BattleState, u: Unit) => (teamOf(u) === 1 ? 0 : s.h - 1);

/** Casas ocupadas pela unidade (o chefe 2×2 ocupa quatro; o Dragão, a cabeça e o corpo). */
export function cells(u: Pos & { size: number; body?: Pos[] }): Pos[] {
  if (u.body?.length) return [{ x: u.x, y: u.y }, ...u.body.map((p) => ({ x: p.x, y: p.y }))];
  if (u.size === 1) return [{ x: u.x, y: u.y }];
  const out: Pos[] = [];
  for (let dy = 0; dy < u.size; dy++) for (let dx = 0; dx < u.size; dx++) out.push({ x: u.x + dx, y: u.y + dy });
  return out;
}

export function occupies(u: Unit, p: Pos): boolean {
  if (u.body?.length) return (u.x === p.x && u.y === p.y) || u.body.some((b) => b.x === p.x && b.y === p.y);
  return p.x >= u.x && p.y >= u.y && p.x < u.x + u.size && p.y < u.y + u.size;
}

export function unitAt(s: BattleState, p: Pos): Unit | undefined {
  return s.units.find((u) => alive(u) && occupies(u, p));
}

/** Casas vizinhas (4 direções) da pegada inteira, sem repetir e sem as da própria unidade. */
export function neighbors(s: BattleState, u: Unit): Pos[] {
  const own = cells(u);
  const seen = new Set(own.map(key));
  const out: Pos[] = [];
  for (const c of own) {
    for (const d of DIRS) {
      const n = add(c, d);
      if (!inBounds(s, n) || seen.has(key(n))) continue;
      seen.add(key(n));
      out.push(n);
    }
  }
  return out;
}

export function isAdjacent(a: Unit, b: Unit): boolean {
  return cells(a).some((ca) => cells(b).some((cb) => manhattan(ca, cb) === 1));
}

/** Direção ortogonal de `from` para `to`, se estiverem na mesma linha ou coluna. */
export function dirTo(from: Pos, to: Pos): Dir | null {
  if (from.x === to.x && to.y < from.y) return 0;
  if (from.y === to.y && to.x > from.x) return 1;
  if (from.x === to.x && to.y > from.y) return 2;
  if (from.y === to.y && to.x < from.x) return 3;
  return null;
}

/** Para onde a unidade olha (lutas salvas antes da direção: para baixo, de frente para a câmera). */
export const facingOf = (u: Unit): Dir => u.facing ?? 2;

/** Vira a unidade de `from` para `to` (a direção dominante, se não estiverem alinhados). Mesma casa: não vira. */
export function face(u: Unit, from: Pos, to: Pos): void {
  if (from.x === to.x && from.y === to.y) return;
  u.facing = dirTo(from, to) ?? dirToward(from, to);
}

/** Direção dominante de `from` para `to` (para quem não está alinhado). */
export function dirToward(from: Pos, to: Pos): Dir {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/**
 * Direção apontada por um arrasto que sai de `from` até um ponto contínuo (em casas). Dentro da zona
 * morta (perto demais do herói) não aponta nada: é assim que se desiste de um tiro.
 */
export function snapDir(from: Pos, point: { x: number; y: number }, deadZone = 0.35): Dir | null {
  const dx = point.x - from.x;
  const dy = point.y - from.y;
  if (Math.hypot(dx, dy) < deadZone) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/** Quem fecha a passagem de `u` nas casas coladas nele: o Cérbero inimigo (Portão). */
const gatekeepers = (s: BattleState, u: Unit) => s.units.filter((o) => alive(o) && o.side === "hero" && o.kind === "cerbero" && isFoe(o, u));

/**
 * Casas alcançáveis andando até `range` passos ortogonais. Atravessa aliados, nunca para em casa
 * ocupada, e não atravessa inimigos. Devolve o caminho até cada destino.
 *
 * Exceções de regra: quem está preso não anda; Sandálias Aladas (Perseu) e Asas Abertas (Pégaso, 6º
 * Despertar) passam por cima de qualquer unidade; o Dragão anda como qualquer herói, sem que o próprio
 * corpo o atrapalhe, e só vai aonde o corpo cabe atrás dele (`followBody`); inimigo que entra numa casa
 * colada no Cérbero para ali (Portão).
 */
export function reachable(s: BattleState, u: Unit, range: number): Map<string, Pos[]> {
  const start = { x: u.x, y: u.y };
  const paths = new Map<string, Pos[]>([[key(start), [start]]]);
  if ((u.rooted ?? 0) > 0) return paths;
  const frontier: Pos[][] = [[start]];
  const flies = u.side === "hero" && (u.kind === "perseu" || (u.kind === "pegaso" && (u.awakening ?? 0) >= 6));
  const gates = gatekeepers(s, u);
  const gated = (p: Pos) => gates.some((g) => cells(g).some((c) => manhattan(c, p) === 1));
  while (frontier.length) {
    const path = frontier.shift()!;
    if (path.length - 1 >= range) continue;
    const tip = path[path.length - 1]!;
    if (path.length > 1 && gated(tip)) continue;
    for (const d of DIRS) {
      const n = add(tip, d);
      if (!inBounds(s, n) || paths.has(key(n))) continue;
      const other = unitAt(s, n);
      if (other && other !== u && !isAlly(other, u) && !flies) continue;
      const next = [...path, n];
      paths.set(key(n), next);
      frontier.push(next);
    }
  }
  // Atravessar aliado vale; terminar em cima dele, não.
  for (const [k, path] of paths) {
    const tip = path[path.length - 1]!;
    const other = unitAt(s, tip);
    if (other && other !== u) paths.delete(k);
    else if (u.body?.length && path.length > 1 && !followBody(s, u, path)) paths.delete(k);
  }
  return paths;
}

/**
 * As casas do Dragão (cabeça primeiro) com a cabeça em `to` e o corpo o mais perto possível de `ideal`
 * (uma casa por parte): igual, se couber; senão, ajeitado nas casas livres, cada parte o mais perto
 * possível de onde iria. `keepOut`: casas que outra peça vai ocupar; `leaving`: peças que saem do lugar
 * (as casas delas contam como livres). Sem lugar para o corpo inteiro: null.
 */
function layBody(s: BattleState, u: Unit, to: Pos, ideal: Pos[], keepOut: Pos[] = [], leaving: Unit[] = []): Pos[] | null {
  const body = ideal;
  const blocked = new Set([...keepOut, to].map(key));
  const free = (c: Pos) => {
    if (!inBounds(s, c) || blocked.has(key(c))) return false;
    const other = unitAt(s, c);
    return !other || other === u || leaving.includes(other);
  };
  let best: Pos[] | null = null;
  let bestCost = Infinity;
  const path: Pos[] = [];
  // Busca em profundidade, a casa mais perto do desenho primeiro: o mesmo jeito sai logo de cara.
  const walk = (from: Pos, cost: number) => {
    if (cost >= bestCost) return;
    const i = path.length;
    if (i === body.length) {
      best = [...path];
      bestCost = cost;
      return;
    }
    const goal = ideal[i]!;
    const options = DIRS.map((d) => add(from, d))
      .filter((c) => free(c) && !path.some((p) => same(p, c)))
      .sort((a, b) => manhattan(a, goal) - manhattan(b, goal));
    for (const c of options) {
      path.push(c);
      walk(c, cost + manhattan(c, goal));
      path.pop();
    }
  };
  walk(to, 0);
  return best ? [{ x: to.x, y: to.y }, ...(best as Pos[])] : null;
}

/** Numa troca de lugar ou teleporte: a cabeça em `to` e o corpo do mesmo jeito, ou ajeitado (`layBody`). */
export function laidOut(s: BattleState, u: Unit, to: Pos, keepOut: Pos[] = [], leaving: Unit[] = []): Pos[] | null {
  if (!u.body?.length) return [{ x: to.x, y: to.y }];
  return layBody(s, u, to, u.body.map((b) => ({ x: b.x + to.x - u.x, y: b.y + to.y - u.y })), keepOut, leaving);
}

/**
 * Dragão: as casas (cabeça primeiro) depois de a cabeça andar por `path` como qualquer herói. O corpo vai
 * atrás dela, pelo rastro; onde o rastro não serve (passou por cima do próprio corpo), ajeita-se nas casas
 * livres mais perto dele (`layBody`). Sem lugar para o corpo: null.
 */
export function followBody(s: BattleState, u: Unit, path: Pos[]): Pos[] | null {
  const trail = slide(cells(u), path);
  return layBody(s, u, trail[0]!, trail.slice(1));
}

/** Para onde vai cada um (cabeça primeiro) ao trocar `a` e `b` de lugar; o Dragão ajeita o corpo (`laidOut`). Sem jeito: null. */
export function swapPlan(s: BattleState, a: Unit, b: Unit): { a: Pos[]; b: Pos[] } | null {
  if (a.body?.length && b.body?.length) return null;
  if (b.body?.length) {
    const flipped = swapPlan(s, b, a);
    return flipped && { a: flipped.b, b: flipped.a };
  }
  const bCells = [{ x: a.x, y: a.y }];
  const aCells = laidOut(s, a, b, bCells, [b]);
  return aCells && { a: aCells, b: bCells };
}

/** As casas da serpente (cabeça primeiro) se o corpo seguir o rastro da cabeça por `route` (route[0] = parts[0]); pode cair em cima dele mesmo. */
export function slide(parts: Pos[], route: Pos[]): Pos[] {
  const trail = [...parts.slice(1).reverse(), ...route];
  return [route[route.length - 1]!, ...trail.slice(-parts.length, -1).reverse()];
}

/** Casas em linha reta a partir de `from` (exclusive), até a borda ou `max` casas. */
export function line(s: BattleState, from: Pos, d: Dir, max = Infinity): Pos[] {
  const out: Pos[] = [];
  let p = add(from, d);
  while (inBounds(s, p) && out.length < max) {
    out.push(p);
    p = add(p, d);
  }
  return out;
}

/** Unidades distintas nas casas dadas, na ordem em que aparecem. */
export function unitsOn(s: BattleState, ps: Pos[]): Unit[] {
  const out: Unit[] = [];
  for (const p of ps) {
    const u = unitAt(s, p);
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}
