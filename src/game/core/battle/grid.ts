import { DIR_VEC, DIRS, type Dir, type Pos } from "../types";
import type { BattleState, Unit } from "./types";

export const add = (p: Pos, d: Dir, steps = 1): Pos => ({ x: p.x + DIR_VEC[d].x * steps, y: p.y + DIR_VEC[d].y * steps });
export const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;
export const manhattan = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (s: BattleState, p: Pos) => p.x >= 0 && p.y >= 0 && p.x < s.w && p.y < s.h;
export const key = (p: Pos) => `${p.x},${p.y}`;
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const rotateCw = (d: Dir): Dir => ((d + 1) % 4) as Dir;

export const alive = (u: Unit) => u.hp > 0;
export const living = (s: BattleState) => s.units.filter(alive);
export const heroes = (s: BattleState) => s.units.filter((u) => alive(u) && u.side === "hero");
export const enemies = (s: BattleState) => s.units.filter((u) => alive(u) && u.side === "enemy");
export const byId = (s: BattleState, id: string) => s.units.find((u) => u.id === id);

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

/** Unidade que fecha a passagem de inimigos nas casas coladas nela (Portão do Cérbero). */
const gatekeepers = (s: BattleState) => s.units.filter((o) => alive(o) && o.side === "hero" && o.kind === "cerbero");

/**
 * Casas alcançáveis andando até `range` passos ortogonais. Atravessa aliados, nunca para em casa
 * ocupada, e não atravessa inimigos. Devolve o caminho até cada destino.
 *
 * Exceções de regra: quem está preso não anda; Sandálias Aladas (Perseu) e Asas Abertas (Pégaso, 6º
 * Despertar) passam por cima de qualquer unidade; o Dragão anda como cobra (`serpentPaths`); inimigo
 * que entra numa casa colada no Cérbero para ali (Portão).
 */
export function reachable(s: BattleState, u: Unit, range: number): Map<string, Pos[]> {
  const start = { x: u.x, y: u.y };
  const paths = new Map<string, Pos[]>([[key(start), [start]]]);
  if ((u.rooted ?? 0) > 0) return paths;
  if (u.body?.length) return serpentPaths(s, u, range);
  const frontier: Pos[][] = [[start]];
  const flies = u.side === "hero" && (u.kind === "perseu" || (u.kind === "pegaso" && (u.awakening ?? 0) >= 6));
  const gates = u.side === "enemy" ? gatekeepers(s) : [];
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
      if (other && other !== u && other.side !== u.side && !flies) continue;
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
  }
  return paths;
}

/**
 * Dragão: todos os caminhos da cabeça até `range` passos, com o corpo seguindo o rastro, do mais curto
 * para o mais longo (o primeiro é ficar parado). A cabeça não entra no próprio corpo, mas entra nas
 * casas que ele já deixou: dá a volta e se enrola. Atravessa aliados como todo herói, mas nem a cabeça
 * nem o corpo terminam em cima de outra peça. `parts`: as casas, a ponta que puxa primeiro (de ré, a
 * cauda puxa; ver `serpentBack`).
 */
export function serpentRoutes(s: BattleState, u: Unit, range: number, parts: Pos[] = cells(u)): Pos[][] {
  const size = parts.length - 1;
  const tailFirst = parts.slice(1).reverse();
  const start = parts[0]!;
  const free = (c: Pos) => {
    const other = unitAt(s, c);
    return !other || other === u;
  };
  const out: Pos[][] = [[start]];
  const seen = new Set<string>();
  let frontier: Pos[][] = [[start]];
  for (let step = 0; step < range; step++) {
    const next: Pos[][] = [];
    for (const path of frontier) {
      const trail = [...tailFirst, ...path];
      // Ao andar, a cauda sai da casa dela; a cabeça e o resto do corpo continuam ocupando.
      const staying = size > 0 ? trail.slice(-size) : [];
      const tip = path[path.length - 1]!;
      for (const d of DIRS) {
        const n = add(tip, d);
        if (!inBounds(s, n) || staying.some((c) => c.x === n.x && c.y === n.y)) continue;
        const other = unitAt(s, n);
        if (other && other !== u && other.side !== u.side) continue;
        const moved = [...path, n];
        const now = [...trail, n].slice(-size - 1);
        const state = now.map(key).join("|");
        if (seen.has(state)) continue;
        seen.add(state);
        next.push(moved);
        if (now.every(free)) out.push(moved);
      }
    }
    frontier = next;
  }
  return out;
}

/**
 * As casas da peça (cabeça primeiro) com a cabeça em `to`, numa troca de lugar ou teleporte. O corpo do
 * Dragão vai do mesmo jeito, se couber; senão, ajeita-se nas casas livres, cada parte o mais perto
 * possível de onde iria. `keepOut`: casas que outra peça vai ocupar; `leaving`: peças que saem do lugar
 * (as casas delas contam como livres). Sem lugar para o corpo inteiro: null.
 */
export function laidOut(s: BattleState, u: Unit, to: Pos, keepOut: Pos[] = [], leaving: Unit[] = []): Pos[] | null {
  const body = u.body ?? [];
  if (body.length === 0) return [{ x: to.x, y: to.y }];
  const ideal = body.map((b) => ({ x: b.x + to.x - u.x, y: b.y + to.y - u.y }));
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

/** As casas da serpente (a ponta que puxa primeiro) depois de a ponta andar por `route` (route[0] = parts[0]). */
export function slide(parts: Pos[], route: Pos[]): Pos[] {
  const trail = [...parts.slice(1).reverse(), ...route];
  return [route[route.length - 1]!, ...trail.slice(-parts.length, -1).reverse()];
}

/** Quantas vezes o caminho muda de direção. */
function turns(path: Pos[]): number {
  let out = 0;
  for (let i = 2; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i - 2]!;
    const c = path[i]!;
    if (c.x - a.x !== a.x - b.x || c.y - a.y !== a.y - b.y) out++;
  }
  return out;
}

/**
 * Dragão de ré: a cauda puxa para casas livres e a cabeça recua por cima do próprio corpo (é como ele sai
 * de um canto). Para cada número de passos, um só jeito, o da cauda mais reta: `head` é o caminho da
 * cabeça, casa a casa, e `parts` as casas no fim (cabeça primeiro).
 */
export function serpentBack(s: BattleState, u: Unit, range: number): { head: Pos[]; parts: Pos[] }[] {
  const parts = cells(u);
  if (parts.length < 3 || (u.rooted ?? 0) > 0) return [];
  const back = [...parts].reverse();
  const best = new Map<number, Pos[]>();
  for (const route of serpentRoutes(s, u, range, back)) {
    const k = route.length - 1;
    if (k === 0) continue;
    const old = best.get(k);
    if (!old || turns([back[1]!, ...route]) < turns([back[1]!, ...old])) best.set(k, route);
  }
  return [...best.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, route]) => {
      const head = [parts[0]!];
      for (let i = 1; i < route.length; i++) head.push(slide(back, route.slice(0, i + 1)).at(-1)!);
      return { head, parts: slide(back, route).reverse() };
    });
}

/** O passo é de ré: a cabeça entra primeiro na casa do pescoço. */
export const backingUp = (u: Unit, head: Pos[]) => (u.body?.length ?? 0) >= 2 && head.length > 1 && same(head[1]!, u.body![0]!);

/**
 * Dragão: o caminho mais curto da cabeça até cada casa aonde ele pode ir, andando para a frente (ver
 * `serpentRoutes`) ou de ré (`serpentBack`); no empate, para a frente.
 */
export function serpentPaths(s: BattleState, u: Unit, range: number): Map<string, Pos[]> {
  const paths = new Map<string, Pos[]>();
  for (const route of serpentRoutes(s, u, range)) {
    const k = key(route[route.length - 1]!);
    if (!paths.has(k)) paths.set(k, route);
  }
  for (const { head } of serpentBack(s, u, range)) {
    const k = key(head[head.length - 1]!);
    const old = paths.get(k);
    if (!old || head.length < old.length) paths.set(k, head);
  }
  return paths;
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
