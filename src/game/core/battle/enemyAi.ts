import { Rng } from "../rng";
import { DIRS, DOWN, type Dir, type Pos } from "../types";
import { addShield, aw, damage, moveAlong, proc, push, scaledDamage, teleport, type Ctx, type Via } from "./effects";
import { add, alive, cells, enemies, heroes, inBounds, isAlly, isFoe, key, line, manhattan, neighbors, opposite, rotateCw, same, unitAt, unitsOn, reachable } from "./grid";
import { markAimers, targetable } from "./passives";
import { fieldAt, fieldsOf, hasFlag, setFlag } from "./status";
import type { BattleState, Intent, IntentKind, Unit } from "./types";

/**
 * Peçonha: quanto o veneno tira do ataque de `u` (Girtab, 3º Despertar do Escorpião: 2). Vale o
 * Escorpião adversário de `u`; caído também conta, como sempre contou.
 */
export function venomWeaken(s: BattleState, u: Unit): number {
  return s.units.some((h) => h.side === "hero" && h.kind === "escorpiao" && aw(h, 3) && isFoe(h, u)) ? 2 : 1;
}

/** Dano que a intenção vai causar agora (o veneno do Escorpião e o Enfraquecido tiram). */
export function intentDamage(s: BattleState, u: Unit): number {
  return Math.max(1, u.atk - (u.poison > 0 ? venomWeaken(s, u) : 0) - ((u.weak ?? 0) > 0 ? 1 : 0));
}

/**
 * Até onde vai um raio inimigo: para no Breu do Saco de Carvão, no bloco do Escultor e no corpo do
 * Dragão (Escamas). Dentro da Névoa das Nuvens de Magalhães, alcança só 2 casas.
 */
export function beamRay(s: BattleState, from: Pos, d: Dir, shooter?: Unit): Pos[] {
  const fogged = shooter && fieldsOf(s, "nevoa").some((f) => f.cells.some((c) => cells(shooter).some((p) => p.x === c.x && p.y === c.y)));
  const out: Pos[] = [];
  for (const p of line(s, from, d, fogged ? 2 : Infinity)) {
    out.push(p);
    if (stopsBeams(s, p)) break;
  }
  return out;
}

/** A casa barra raios e tiros. */
export function stopsBeams(s: BattleState, p: Pos): boolean {
  if (fieldAt(s, p, "breu")) return true;
  const other = unitAt(s, p);
  return !!other && ((other.side === "neutral" && other.kind === "bloco") || (other.side === "hero" && other.kind === "dragao"));
}

/** Intenções que ferem como raio: param no corpo do Dragão e ferem 1 por parte (Escamas). */
export const BEAMED: ReadonlySet<IntentKind> = new Set<IntentKind>(["beam", "twin", "umbra", "wide"]);

/** Intenções que miram uma direção: a Provocação (Lince, Cão Menor...) vira a mira delas. */
export const AIMED: ReadonlySet<IntentKind> = new Set<IntentKind>(["strike", "beam", "charge", "twin", "flare", "bash", "wide"]);

/**
 * Intenções cujas casas não levam dano direto: a atração e a repulsão só ferem por colisão (ou depois
 * de puxar), e o escudo da Anã Branca não fere ninguém. O HUD não soma ameaça nelas.
 */
export const threatens = (kind: IntentKind) => kind !== "pull" && kind !== "repel" && kind !== "shield";

/** Intenções sem direção (a mira não importa). */
const UNDIRECTED: ReadonlySet<IntentKind> = new Set<IntentKind>(["pull", "repel", "shield"]);

/** Escudo da Anã Branca: quanto dá a cada aliado colado e o teto do escudo deles. */
export const DWARF_SHIELD = 2;
export const DWARF_SHIELD_CAP = 4;

/** Distância da queda do Meteoro. */
export const LOB_RANGE = 2;

/**
 * Investida do Cometa: anda em linha até a casa antes da primeira peça (ou até a borda). `cells` são
 * as casas da corrida mais a da peça atingida; `path`, o caminho que ele anda. Preso, não corre: só
 * alcança a casa colada.
 */
export function chargeRun(s: BattleState, u: Unit, dir: Dir): { path: Pos[]; cells: Pos[]; target?: Unit } {
  const path: Pos[] = [{ x: u.x, y: u.y }];
  const out: Pos[] = [];
  let p: Pos = { x: u.x, y: u.y };
  for (;;) {
    const n = add(p, dir);
    if (!inBounds(s, n)) break;
    out.push(n);
    const other = unitAt(s, n);
    if (other && other !== u) return { path, cells: out, target: other };
    if ((u.rooted ?? 0) > 0) break;
    p = n;
    path.push(n);
  }
  return { path, cells: out };
}

/** Raio Largo do Quasar: três faixas lado a lado (a dele e as duas vizinhas), cada uma até a borda. */
export function wideLanes(s: BattleState, u: Unit, dir: Dir): Pos[][] {
  const side = rotateCw(dir);
  const lanes: Pos[][] = [];
  for (const origin of [add(u, opposite(side)), { x: u.x, y: u.y }, add(u, side)]) {
    if (!inBounds(s, origin)) continue;
    const ray = beamRay(s, origin, dir, u);
    if (ray.length) lanes.push(ray);
  }
  return lanes;
}

/** As 8 casas em volta (o Colapso da Gigante Vermelha). */
export function ringAround(s: BattleState, p: Pos): Pos[] {
  const out: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const c = { x: p.x + dx, y: p.y + dy };
      if ((dx || dy) && inBounds(s, c)) out.push(c);
    }
  return out;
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
      return inBounds(s, p) ? [p] : [];
    }
    case "beam":
      return beamRay(s, u, dir, u);
    case "pull":
      return DIRS.flatMap((d) => line(s, u, d, 3));
    case "umbra": {
      // Faixa da largura do chefe até a borda, na direção da mira (para baixo, salvo o Solstício).
      const out: Pos[] = [];
      const own = cells(u);
      const front = own.filter((c) => !own.some((o) => o.x === c.x + DIR_STEP[dir].x && o.y === c.y + DIR_STEP[dir].y));
      for (const c of front) out.push(...beamRay(s, c, dir));
      return out;
    }
    case "corona":
      return neighbors(s, u);
    case "charge":
      return chargeRun(s, u, dir).cells;
    case "lob": {
      const p = add(u, dir, LOB_RANGE);
      return inBounds(s, p) ? [p] : [];
    }
    case "twin":
      return [...beamRay(s, u, dir, u), ...beamRay(s, u, opposite(dir), u)];
    case "shield":
      return neighbors(s, u);
    case "repel":
      return DIRS.flatMap((d) => line(s, u, d, 3));
    case "flare": {
      const front = add(u, dir);
      if (!inBounds(s, front)) return [];
      const side = rotateCw(dir);
      return [front, add(front, side), add(front, opposite(side))].filter((p) => inBounds(s, p));
    }
    case "bash": {
      const p = add(u, dir);
      return inBounds(s, p) ? [p] : [];
    }
    case "wide":
      return wideLanes(s, u, dir).flat();
  }
}

const DIR_STEP: Record<Dir, Pos> = { 0: { x: 0, y: -1 }, 1: { x: 1, y: 0 }, 2: { x: 0, y: 1 }, 3: { x: -1, y: 0 } };

// ------------------------------------------------------------------ execução

/**
 * Golpe de intenção nas casas `area`. Agulha (Bússola) faz o inimigo virado ferir +1 outro inimigo;
 * as Escamas do Dragão reduzem o que pega o corpo.
 */
function hit(ctx: Ctx, u: Unit, target: Unit, dmg: number, via: Via, area: Pos[]): void {
  const needle = isAlly(target, u) && hasFlag(u, "agulha") ? 1 : 0;
  const taken = scaledDamage(target, dmg + needle, area, via === "beam");
  if (taken <= 0 && dmg + needle > 0) {
    // Escamas de Ferro (Edasich, 2º Despertar do Dragão): o golpe pegou só o corpo.
    proc(ctx, target, 2);
    ctx.events.push({ t: "immune", id: target.id, label: "Escamas" });
    return;
  }
  damage(ctx, target, taken, { source: u, via });
}

export function executeIntent(ctx: Ctx, u: Unit, intent: Intent): void {
  const s = ctx.s;
  const dmg = intentDamage(s, u);
  switch (intent.kind) {
    case "strike": {
      const [p] = cellsFor(s, u, "strike", intent.dir);
      if (!p) break;
      ctx.events.push({ t: "attack", id: u.id, to: p, style: "dark" });
      const target = unitAt(s, p);
      if (target) hit(ctx, u, target, dmg, "melee", [p]);
      break;
    }
    case "beam": {
      const ray = cellsFor(s, u, "beam", intent.dir);
      if (ray.length === 0) break;
      ctx.events.push({ t: "attack", id: u.id, to: ray[0]!, style: "dark" });
      ctx.events.push({ t: "beam", from: { x: u.x, y: u.y }, to: ray[ray.length - 1]!, style: "dark" });
      for (const target of unitsOn(s, ray)) hit(ctx, u, target, dmg, "beam", ray);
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
      // Uma vez por peça: o Dragão pode estar colado com duas partes.
      const around = neighbors(s, u);
      for (const target of unitsOn(s, around)) if (target !== u) hit(ctx, u, target, dmg, "pull", around);
      break;
    }
    case "umbra": {
      const area = cellsFor(s, u, "umbra", intent.dir);
      if (area.length === 0) break;
      ctx.events.push({ t: "attack", id: u.id, to: area[0]!, style: "dark" });
      // Um feixe por coluna (ou fileira) da faixa, da primeira à última casa.
      const lanes = new Map<number, Pos[]>();
      for (const p of area) {
        const lane = intent.dir % 2 === 0 ? p.x : p.y;
        lanes.set(lane, [...(lanes.get(lane) ?? []), p]);
      }
      for (const lane of lanes.values()) ctx.events.push({ t: "beam", from: add(lane[0]!, opposite(intent.dir)), to: lane[lane.length - 1]!, style: "dark" });
      for (const target of unitsOn(s, area)) hit(ctx, u, target, dmg, "beam", area);
      break;
    }
    case "corona": {
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y }, style: "dark" });
      const ring = neighbors(s, u);
      for (const target of unitsOn(s, ring)) hit(ctx, u, target, dmg, "melee", ring);
      break;
    }
    case "charge": {
      // Corre até a casa antes da primeira peça; se chegar colado nela (a Tela pode pará-lo antes),
      // fere e empurra na direção da corrida.
      const run = chargeRun(s, u, intent.dir);
      if (run.path.length > 1) moveAlong(ctx, u, run.path);
      const at = run.cells[run.cells.length - 1];
      if (!run.target || !at || !alive(u) || !same(add(u, intent.dir), at)) break;
      ctx.events.push({ t: "attack", id: u.id, to: at, style: "dark" });
      hit(ctx, u, run.target, dmg, "melee", [at]);
      if (alive(run.target)) push(ctx, run.target, intent.dir, { source: u });
      break;
    }
    case "lob": {
      const [p] = cellsFor(s, u, "lob", intent.dir);
      if (!p) break;
      ctx.events.push({ t: "attack", id: u.id, to: p, style: "dark" });
      const target = unitAt(s, p);
      if (target && target !== u) hit(ctx, u, target, dmg, "ranged", [p]);
      // O impacto espalha: quem está colado na casa atingida vai 1 casa para fora.
      for (const d of DIRS) {
        const other = unitAt(s, add(p, d));
        if (other && other !== target) push(ctx, other, d, { source: u });
      }
      break;
    }
    case "twin": {
      for (const d of [intent.dir, opposite(intent.dir)]) {
        const ray = beamRay(s, u, d, u);
        if (ray.length === 0) continue;
        ctx.events.push({ t: "attack", id: u.id, to: ray[0]!, style: "dark" });
        ctx.events.push({ t: "beam", from: { x: u.x, y: u.y }, to: ray[ray.length - 1]!, style: "dark" });
        for (const target of unitsOn(s, ray)) hit(ctx, u, target, dmg, "beam", ray);
      }
      break;
    }
    case "shield": {
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y }, style: "magic" });
      for (const ally of unitsOn(s, neighbors(s, u))) {
        if (ally.side !== "enemy" || ally === u) continue;
        const gain = Math.min(DWARF_SHIELD, DWARF_SHIELD_CAP - ally.shield);
        if (gain > 0) addShield(ctx, ally, gain);
      }
      break;
    }
    case "repel": {
      ctx.events.push({ t: "attack", id: u.id, to: { x: u.x, y: u.y }, style: "dark" });
      for (const d of DIRS) {
        // Do mais longe para o mais perto, para a fila andar junta.
        for (const target of unitsOn(s, line(s, u, d, 3)).reverse()) push(ctx, target, d, { source: u, bonus: dmg });
      }
      break;
    }
    case "flare": {
      const area = cellsFor(s, u, "flare", intent.dir);
      if (area.length === 0) break;
      ctx.events.push({ t: "attack", id: u.id, to: area[0]!, style: "dark" });
      for (const target of unitsOn(s, area)) if (target !== u) hit(ctx, u, target, dmg, "ranged", area);
      break;
    }
    case "bash": {
      const [p] = cellsFor(s, u, "bash", intent.dir);
      if (!p) break;
      ctx.events.push({ t: "attack", id: u.id, to: p, style: "dark" });
      const target = unitAt(s, p);
      if (!target) break;
      hit(ctx, u, target, dmg, "melee", [p]);
      if (alive(target)) push(ctx, target, intent.dir, { source: u });
      break;
    }
    case "wide": {
      const lanes = wideLanes(s, u, intent.dir);
      if (lanes.length === 0) break;
      const area = lanes.flat();
      ctx.events.push({ t: "attack", id: u.id, to: add(u, intent.dir), style: "dark" });
      for (const lane of lanes) ctx.events.push({ t: "beam", from: add(lane[0]!, opposite(intent.dir)), to: lane[lane.length - 1]!, style: "dark" });
      for (const target of unitsOn(s, area)) if (target !== u) hit(ctx, u, target, dmg, "beam", area);
      break;
    }
  }
  u.cycle++;
}

// ------------------------------------------------------------------ planejamento

/** O empurrão de 1 casa nessa direção vai bater (na borda ou em alguém)? */
function wouldBump(s: BattleState, target: Unit, d: Dir): boolean {
  if (target.immovable) return false;
  return cells(target).some((c) => {
    const n = add(c, d);
    if (!inBounds(s, n)) return true;
    const other = unitAt(s, n);
    return !!other && other !== target;
  });
}

/** Nota da Anã Branca: aliados colados sem escudo cheio, e longe dos heróis. */
function dwarfScore(s: BattleState, u: Unit): number {
  let total = 0;
  for (const ally of unitsOn(s, neighbors(s, u))) {
    if (ally.side !== "enemy" || ally === u) continue;
    total += Math.min(DWARF_SHIELD, Math.max(0, DWARF_SHIELD_CAP - ally.shield)) * 3 + 1;
  }
  const prey = heroes(s);
  const nearest = Math.min(...prey.map((h) => manhattan(h, u)), 99);
  return total + Math.min(nearest, 3) * 0.8;
}

/** Nota de uma intenção vista de onde a unidade está agora. */
function score(s: BattleState, u: Unit, kind: IntentKind, dir: Intent["dir"]): number {
  if (kind === "shield") return dwarfScore(s, u);
  const dmg = intentDamage(s, u);
  let total = 0;
  const area = cellsFor(s, u, kind, dir);
  if (kind !== "pull" && kind !== "repel" && kind !== "umbra" && kind !== "corona" && kind !== "strike" && kind !== "beam") {
    total += extraScore(s, u, kind, dir, area, dmg);
  }
  const hitArea = kind === "pull" ? neighbors(s, u) : area;
  const hitList = kind === "repel" ? [] : unitsOn(s, hitArea);
  for (const target of hitList) {
    if (target === u || target.side === "neutral") continue;
    if (target.side === "hero" && !targetable(s, target)) continue;
    if (target.side === "hero") {
      // Escamas: golpe que pega só o corpo do Dragão rende pouco; a cabeça é o alvo.
      const taken = scaledDamage(target, dmg, hitArea, BEAMED.has(kind));
      if (taken <= 0) continue;
      total += (taken < dmg ? 4 : 10) + (taken >= target.hp ? 6 : 0) + (target.maxHp - target.hp) * 0.2;
    } else total -= 6;
  }
  if (kind === "pull") total += unitsOn(s, area).filter((t) => t.side === "hero" && targetable(s, t)).length * 4;
  if (kind === "repel") {
    // Só fere por colisão: vale quem vai bater (e a colisão dele dói mais).
    for (const d of DIRS) {
      for (const t of unitsOn(s, line(s, u, d, 3))) {
        if (t.side === "hero" && targetable(s, t)) total += 3 + (wouldBump(s, t, d) ? 7 : 0);
        else if (t.side === "enemy") total -= wouldBump(s, t, d) ? 4 : 1;
      }
    }
  }
  // Colapso: a Gigante Vermelha evita ficar no meio do bando (quando cair, fere quem estiver em volta).
  if (u.kind === "gigante") total -= unitsOn(s, ringAround(s, u)).filter((o) => o.side === "enemy" && o !== u).length * 1.5;
  // Sem alvo, avança: fica mais perto do herói mais próximo (que ele possa mirar).
  const prey = heroes(s).filter((h) => targetable(s, h));
  const nearest = Math.min(...prey.map((h) => manhattan(h, u)), 99);
  total -= nearest * 0.6;
  // E mira para o lado dele: a ameaça telegrafada fica onde o jogador quer passar. Mirar para
  // fora do tabuleiro é desperdiçar o turno.
  const aimed = area[0];
  if (!UNDIRECTED.has(kind)) total -= aimed ? Math.min(...prey.map((h) => manhattan(h, aimed)), 99) * 0.15 : 5;
  // Quem atira prefere atirar de longe.
  if ((kind === "beam" || kind === "twin" || kind === "wide" || kind === "lob") && nearest <= 1) total -= 2;
  return total;
}

/** O que as intenções novas valem além do dano na área: os empurrões que fazem bater. */
function extraScore(s: BattleState, u: Unit, kind: IntentKind, dir: Dir, area: Pos[], dmg: number): number {
  let total = 0;
  switch (kind) {
    case "charge":
    case "bash": {
      const target = unitsOn(s, area).find((t) => t !== u);
      if (target?.side === "hero" && targetable(s, target) && dmg < target.hp && wouldBump(s, target, dir)) total += 3;
      break;
    }
    case "lob": {
      const p = area[0];
      if (!p) break;
      for (const d of DIRS) {
        const other = unitAt(s, add(p, d));
        if (!other || other === u) continue;
        if (other.side === "hero" && targetable(s, other)) total += 1 + (wouldBump(s, other, d) ? 3 : 0);
        else if (other.side === "enemy") total -= 1;
      }
      break;
    }
  }
  return total;
}

const INTENTS_BY_KIND: Record<string, IntentKind[]> = {
  fragmento: ["strike"],
  lente: ["beam"],
  buraco: ["pull"],
  cometa: ["charge"],
  meteoro: ["lob"],
  pulsar: ["twin"],
  ana_branca: ["shield"],
  magnetar: ["repel"],
  labareda: ["flare"],
  asteroide: ["bash"],
  gigante: ["strike"],
  espectro: ["strike"],
  quasar: ["wide"],
};

/**
 * Salto do Espectro: qualquer casa livre até `range` casas, por cima de tudo. O "caminho" é só a
 * origem e o destino.
 */
function jumps(s: BattleState, u: Unit, range: number): Map<string, Pos[]> {
  const start = { x: u.x, y: u.y };
  const out = new Map<string, Pos[]>([[key(start), [start]]]);
  if ((u.rooted ?? 0) > 0) return out;
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const p = { x, y };
      const d = manhattan(p, start);
      if (d === 0 || d > range || !inBounds(s, p) || unitAt(s, p)) continue;
      out.set(key(p), [start, p]);
    }
  return out;
}

/** Recarga do Quasar: com `cycle` par ele carrega (sem intenção); com ímpar, dispara. */
export const quasarCharging = (u: Unit) => u.kind === "quasar" && hasFlag(u, "recarga");

function planUnit(ctx: Ctx, u: Unit, rng: Rng): Intent | null {
  const s = ctx.s;
  if (u.kind === "eclipse") return planBoss(ctx, u, rng);
  if (u.kind === "quasar") {
    const charging = u.cycle % 2 === 0;
    setFlag(u, "recarga", charging);
    if (charging) {
      u.cycle++;
      return null;
    }
  }

  const kinds = INTENTS_BY_KIND[u.kind] ?? ["strike"];
  const leaps = u.kind === "espectro";
  const start = { x: u.x, y: u.y };
  let best: { path: Pos[]; intent: Intent; value: number } | null = null;
  for (const path of (leaps ? jumps(s, u, u.move) : reachable(s, u, u.move)).values()) {
    const tip = path[path.length - 1]!;
    u.x = tip.x;
    u.y = tip.y;
    const cost = leaps ? manhattan(start, tip) : path.length - 1;
    for (const kind of kinds) {
      for (const dir of UNDIRECTED.has(kind) ? [DOWN] : DIRS) {
        // O desempate aleatório é minúsculo: só decide entre jogadas de mesma nota.
        const value = score(s, u, kind, dir) - cost * 0.05 + rng.next() * 0.01;
        if (!best || value > best.value) best = { path, intent: { unitId: u.id, kind, dir }, value };
      }
    }
  }
  u.x = start.x;
  u.y = start.y;
  if (best && best.path.length > 1) {
    if (leaps) teleport(ctx, u, best.path[best.path.length - 1]!);
    else moveAlong(ctx, u, best.path);
  }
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
  // A Anã Branca planeja por último, quando os aliados já escolheram onde ficar (e protege depois
  // que todos atacam).
  const order = enemies(ctx.s).sort((a, b) => Number(a.kind === "ana_branca") - Number(b.kind === "ana_branca"));
  for (const u of order) {
    // A Agulha da Bússola vale só para o ataque em que o inimigo foi virado.
    if (hasFlag(u, "agulha")) setFlag(u, "agulha", false);
    // Atordoado sem ataque perdido ainda: perde este (e só se mostra até o fim da rodada).
    if (u.stunned === 2) {
      u.stunned = 1;
      continue;
    }
    const intent = planUnit(ctx, u, rng);
    // O Quasar recarregando não telegrafa nada nesta rodada.
    if (!intent) continue;
    // Ataques com mira: o inimigo já fica de frente para onde vai atacar (depois de andar até lá).
    if (!UNDIRECTED.has(intent.kind) && intent.kind !== "umbra" && intent.kind !== "corona") u.facing = intent.dir;
    ctx.s.intents.push(intent);
    ctx.events.push({ t: "intent", id: u.id });
  }
  ctx.s.rng = rng.state;
  markAimers(ctx);
}

/**
 * Sabedoria (Coruja): a intenção que o inimigo telegrafaria se replanejasse agora, do lugar onde
 * está. É uma previsão: o tabuleiro ainda vai mudar até lá.
 */
export function forecastIntent(s: BattleState, unitId: string): Intent | null {
  const copy = structuredClone(s);
  const u = copy.units.find((o) => o.id === unitId);
  if (!u || !alive(u) || u.side !== "enemy") return null;
  const ctx: Ctx = { s: copy, events: [] };
  return planUnit(ctx, u, new Rng(copy.rng));
}
