import { ENEMIES, enemyStats, type EnemyKind } from "../../data/enemies";
import { HEROES, type HeroId } from "../../data/heroes";
import { DOWN, type Dir, type Pos } from "../types";
import { add, alive, alliesOf, byId, cells, face, foesOf, followBody, inBounds, isAdjacent, isAlly, isFoe, key, same, slide, swapPlan, unitAt } from "./grid";
import { afterDamage, armorOf, ashes, attackBonus, ignoresShield, immunity, onDeath, onKill, pvpPenalty, takenBonus } from "./passives";
import { canDisplace, fieldsOf, removeField, root, type DisplaceOptions } from "./status";
import type { BattleEvent, BattleState, Unit } from "./types";

/** Rascunho mutável de uma resolução: o estado (já clonado) e os eventos para a animação. */
export interface Ctx {
  s: BattleState;
  events: BattleEvent[];
}

/** O herói tem pelo menos `level` Despertares. */
export const aw = (u: Unit, level: number) => (u.awakening ?? 0) >= level;

/** Avisa a interface que um poder de Despertar disparou. */
export function proc(ctx: Ctx, u: Unit, level: number): void {
  ctx.events.push({ t: "awaken", id: u.id, level });
}

/** Rodadas do veneno do Escorpião (Acrab, 1º Despertar: +1). */
export const venomTurns = (u: Unit) => (aw(u, 1) ? 3 : 2);

/**
 * De onde vem o dano. Importa para as passivas: a Pele de Nemeia do Leão só deixa passar `melee` e
 * `collision`; a Toalha de Nuvens da Mesa para `beam`; veneno e `pure` ignoram armadura e escudo.
 */
export type Via = "melee" | "ranged" | "beam" | "pull" | "collision" | "poison" | "pure";

export interface DamageOptions {
  source?: Unit;
  /** Ignora armadura e escudo (veneno, execução). */
  pierce?: boolean;
  via?: Via;
  /** Parte já dividida pelo Cordão das Peixes: não divide de novo nem passa pela armadura. */
  shared?: boolean;
}

/** As duas peças dos Gêmeos dividem a barra de HP e a carga: o que muda numa muda na outra. */
export function syncTwin(s: BattleState, u: Unit): Unit | undefined {
  const twin = u.twin ? byId(s, u.twin) : undefined;
  if (twin) {
    twin.hp = u.hp;
    twin.ult = u.ult;
  }
  return twin;
}

/** O parceiro de Cordão (Peixes), se os dois estiverem de pé. */
function cordPartner(s: BattleState, u: Unit): Unit | undefined {
  const partner = u.cord ? byId(s, u.cord) : undefined;
  return partner && alive(partner) && partner.cord === u.id ? partner : undefined;
}

export function damage(ctx: Ctx, target: Unit, amount: number, opts: DamageOptions = {}): number {
  if (!alive(target) || amount <= 0) return 0;
  const s = ctx.s;
  const via: Via = opts.via ?? (opts.pierce ? "pure" : "melee");
  const source = opts.source;
  if (friendlyFire(source, target)) {
    if (!opts.shared) amparo(ctx, source!, target);
    return 0;
  }
  const pierce = opts.pierce || via === "poison" || via === "pure";

  if (!opts.shared) {
    const immune = immunity(ctx, target, source, via);
    if (immune) {
      ctx.events.push({ t: "immune", id: target.id, label: immune });
      // Casco de Espinhos (6º Despertar do Câncer): o golpe zerado pela Carapaça volta para quem atacou.
      if (immune === "Carapaça" && aw(target, 6) && source && isFoe(source, target) && alive(source)) {
        proc(ctx, target, 6);
        damage(ctx, source, amount, { source: target, via: "pure" });
      }
      return 0;
    }
  }
  let total = amount;
  if (!opts.shared && via !== "pure") total += takenBonus(s, target, via);
  if (!opts.shared && source && (via === "melee" || via === "ranged" || via === "beam")) {
    total += attackBonus(s, source, target);
    // No duelo, herói enfraquecido ou envenenado causa menos (nunca menos que 1).
    const penalty = s.pvp && source.side === "hero" ? pvpPenalty(s, source) : 0;
    if (penalty > 0 && total > 0) total = Math.max(1, total - penalty);
  }
  if (total <= 0) return 0;

  let dealt = pierce || opts.shared ? total : Math.max(1, total - armorOf(s, target));
  // Cordão: metade (para baixo) vai para o parceiro.
  const partner = opts.shared ? undefined : cordPartner(s, target);
  const share = partner ? Math.floor(dealt / 2) : 0;
  dealt -= share;

  let blocked = 0;
  if (!pierce && !ignoresShield(s, target, source)) {
    // Abraço da Ursa (Dubhe, 6º Despertar da Ursa Maior): o escudo dela protege primeiro os aliados colados.
    const bear =
      target.side === "hero" && target.kind !== "ursa_maior"
        ? alliesOf(s, target).find((h) => h.side === "hero" && h.kind === "ursa_maior" && aw(h, 6) && h.shield > 0 && isAdjacent(h, target))
        : undefined;
    if (bear && dealt > 0) {
      const hug = Math.min(bear.shield, dealt);
      bear.shield -= hug;
      dealt -= hug;
      blocked += hug;
      proc(ctx, bear, 6);
    }
    const own = Math.min(target.shield, dealt);
    target.shield -= own;
    dealt -= own;
    blocked += own;
  }
  // Sete Vidas (Gato): a primeira queda da luta para em 1 de HP.
  if (dealt >= target.hp && target.side === "hero" && target.kind === "gato" && !target.flags?.includes("seteVidas")) {
    target.flags = [...(target.flags ?? []), "seteVidas"];
    dealt = target.hp - 1;
    ctx.events.push({ t: "immune", id: target.id, label: "Sete Vidas" });
  }
  target.hp = Math.max(0, target.hp - dealt);
  if (dealt > 0 && target.ultCost > 0) target.ult = Math.min(target.ultCost, target.ult + 1);
  const twin = syncTwin(s, target);
  ctx.events.push({ t: "damage", id: target.id, amount: dealt, hp: target.hp, blocked });
  if (dealt + blocked > 0) target.hurtTurn = s.turn;
  if (partner && share > 0) {
    // Nó Firme (Fumalsamakah, 3º Despertar da Peixes): a parte que passa pelo Cordão perde 1.
    const knot = alliesOf(s, target).find((h) => h.side === "hero" && h.kind === "peixes" && aw(h, 3));
    if (knot) proc(ctx, knot, 3);
    damage(ctx, partner, share - (knot ? 1 : 0), { source, via, shared: true });
  }
  afterDamage(ctx, target, source, dealt, via);

  if (target.hp === 0) {
    if (supernova(ctx, target)) {
      syncTwin(s, target);
      return dealt;
    }
    ctx.events.push({ t: "death", id: target.id });
    if (twin && twin.hp === 0) ctx.events.push({ t: "death", id: twin.id });
    onDeath(ctx, target, source);
    if (source && source.side === "hero" && isFoe(source, target)) onKill(ctx, source, target);
    if (target.side === "enemy" && target.kind === "gigante") collapse(ctx, target);
  } else if (target.kind === "eclipse" && target.phase === 1 && target.hp <= target.maxHp / 2) {
    enterBossPhase2(ctx, target);
  }
  return dealt;
}

/**
 * Sem fogo amigo: ninguém fere o próprio time, nem herói a herói, nem Eclipsado a Eclipsado (no duelo,
 * o time é o `team`). Empurrar, puxar e trocar continuam valendo; só o dano some. Ferir a si mesmo (a
 * Oferenda do Altar) continua.
 */
export function friendlyFire(source: Unit | undefined, target: Unit): boolean {
  return !!source && source !== target && isAlly(source, target);
}

/** Teto do escudo que o Amparo dá. */
export const AMPARO_CAP = 2;

/**
 * Amparo: o golpe de um herói ★6 que pegaria um aliado (o Jorro e o Dilúvio do Aquário, um inimigo
 * arremessado pelo Áries ou pelo Touro contra um aliado) vira 1 de escudo nele, até 2.
 */
function amparo(ctx: Ctx, source: Unit, target: Unit): void {
  if (source.side !== "hero" || HEROES[source.kind as HeroId]?.rarity !== 6) return;
  if (target.shield >= AMPARO_CAP) return;
  addShield(ctx, target, 1);
}

/**
 * Colapso (Gigante Vermelha): ao cair, fere as 8 casas em volta com o ataque dela + 1. Sem fogo amigo,
 * só os heróis em volta sentem.
 */
function collapse(ctx: Ctx, star: Unit): void {
  const s = ctx.s;
  ctx.events.push({ t: "collapse", id: star.id });
  const ring: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const c = { x: star.x + dx, y: star.y + dy };
      if ((dx || dy) && inBounds(s, c)) ring.push(c);
    }
  const hit: Unit[] = [];
  for (const c of ring) {
    const other = unitAt(s, c);
    if (other && other !== star && !hit.includes(other)) hit.push(other);
  }
  for (const other of hit) damage(ctx, other, scaledDamage(other, star.atk + 1, ring, false), { source: star, via: "ranged" });
}

/**
 * Betelgeuse (6º Despertar do Órion) e Renascer (Ankaa, 6º da Fênix): uma vez por luta, em vez de
 * cair, volta com metade do HP. O Órion explode ferindo os inimigos colados; a Fênix solta as Cinzas.
 */
function supernova(ctx: Ctx, u: Unit): boolean {
  if (u.side !== "hero" || (u.kind !== "orion" && u.kind !== "fenix") || !aw(u, 6) || u.novaUsed) return false;
  u.novaUsed = true;
  u.hp = Math.ceil(u.maxHp / 2);
  ctx.events.push({ t: "supernova", id: u.id, hp: u.hp });
  proc(ctx, u, 6);
  if (u.kind === "fenix") ashes(ctx, u);
  else for (const e of foesOf(ctx.s, u)) if (isAdjacent(e, u)) damage(ctx, e, 3, { source: u });
  return true;
}

export interface HealOptions {
  source?: Unit;
  shared?: boolean;
}

export function heal(ctx: Ctx, target: Unit, amount: number, opts: HealOptions = {}): number {
  if (!alive(target)) return 0;
  const partner = opts.shared ? undefined : cordPartner(ctx.s, target);
  const share = partner ? Math.floor(amount / 2) : 0;
  const healed = Math.min(amount - share, target.maxHp - target.hp);
  target.hp += healed;
  syncTwin(ctx.s, target);
  ctx.events.push({ t: "heal", id: target.id, amount: healed, hp: target.hp });
  // Colheita (Virgem): cada cura dela também dá 1 de carga ao curado.
  if (opts.source?.kind === "virgem" && opts.source.side === "hero" && !opts.shared && target.ultCost > 0 && target.ult < target.ultCost) {
    target.ult += 1;
    syncTwin(ctx.s, target);
    ctx.events.push({ t: "buff", id: target.id, label: "+1 carga" });
  }
  const healer = opts.source;
  if (healer?.side === "hero" && !opts.shared) {
    // Vindima (Vindemiatrix, 3º Despertar da Virgem): cada cura dela também dá 1 de carga a ela.
    if (healer.kind === "virgem" && aw(healer, 3) && healer !== target && alive(healer) && healer.ultCost > 0 && healer.ult < healer.ultCost) {
      healer.ult += 1;
      proc(ctx, healer, 3);
    }
    // Serpentário Pleno (Rasalhague, 6º Despertar do Ofiúco): a cura envenena os inimigos colados no curado.
    if (healer.kind === "ofiuco" && aw(healer, 6)) {
      const near = foesOf(ctx.s, healer).filter((e) => isAdjacent(e, target));
      if (near.length > 0) proc(ctx, healer, 6);
      for (const e of near) applyPoison(ctx, e, 2, healer);
    }
  }
  if (partner && share > 0) heal(ctx, partner, share, { ...opts, shared: true });
  return healed;
}

/** Escudo. Com Cordão, metade (para baixo) vai para o parceiro. */
export function addShield(ctx: Ctx, unit: Unit, amount: number, opts: { shared?: boolean } = {}): void {
  if (!alive(unit) || amount <= 0) return;
  const partner = opts.shared ? undefined : cordPartner(ctx.s, unit);
  const share = partner ? Math.floor(amount / 2) : 0;
  unit.shield += amount - share;
  ctx.events.push({ t: "buff", id: unit.id, label: `+${amount - share} escudo` });
  if (partner && share > 0) addShield(ctx, partner, share, { shared: true });
}

/**
 * Põe o HP num valor exato, sem ser dano nem cura (Juízo da Libra): não divide pelo Cordão, não
 * passa por armadura nem escudo e não enche carga. Os Gêmeos acompanham; o Eclipse entra na fase 2.
 */
export function setHp(ctx: Ctx, u: Unit, hp: number): void {
  if (!alive(u)) return;
  const before = u.hp;
  u.hp = Math.max(1, Math.min(u.maxHp, hp));
  syncTwin(ctx.s, u);
  if (u.hp < before) ctx.events.push({ t: "damage", id: u.id, amount: before - u.hp, hp: u.hp, blocked: 0 });
  else if (u.hp > before) ctx.events.push({ t: "heal", id: u.id, amount: u.hp - before, hp: u.hp });
  if (u.kind === "eclipse" && u.phase === 1 && u.hp <= u.maxHp / 2) enterBossPhase2(ctx, u);
}

// ------------------------------------------------------------------ deslocamento

/** Move a pegada inteira (o corpo do Dragão vai junto) por um deslocamento. */
function translate(unit: Unit, dx: number, dy: number): void {
  unit.x += dx;
  unit.y += dy;
  if (unit.body) unit.body = unit.body.map((b) => ({ x: b.x + dx, y: b.y + dy }));
}

export interface PushOptions extends DisplaceOptions {
  /** Dano extra da colisão (Corrente de Ar do Cisne, Rabanada da Baleia...). */
  bonus?: number;
  /** Dano extra só contra a borda (Achernar do Erídano). */
  edgeBonus?: number;
  /**
   * Força do impacto das ults: a colisão dói este tanto (no lugar do 1 de base) nos inimigos de
   * `source`. Os aliados dele que entram na colisão não se ferem (sem fogo amigo).
   */
  impact?: number;
  source?: Unit;
  /** Voa em linha até bater; a colisão dói +1 por casa voada (Áries). */
  fly?: boolean;
  /** Quem sai por um lado volta pelo oposto (Correnteza do Aquário). */
  wrap?: boolean;
  /** Casas a andar (empurrões de 2 casas). Padrão 1. */
  steps?: number;
}

export interface PushResult {
  moved: number;
  /** Bateu (na borda ou em alguém). */
  hit: boolean;
  blocker?: Unit;
}

/** Casa de destino de um passo; com `wrap`, quem sai do tabuleiro entra pelo lado oposto. */
function stepCells(s: BattleState, unit: Unit, dir: Dir, wrap: boolean): Pos[] | null {
  const moved = cells(unit).map((c) => add(c, dir));
  if (moved.every((c) => inBounds(s, c))) return moved;
  if (!wrap || cells(unit).length > 1) return null;
  const c = moved[0]!;
  // Dá a volta só pela borda: contra um destroço, bate como em qualquer parede.
  const out = { x: (c.x + s.w) % s.w, y: (c.y + s.h) % s.h };
  return out.x === c.x && out.y === c.y ? null : inBounds(s, out) ? [out] : null;
}

/**
 * Empurra. Contra a borda ou contra outra unidade, para e há colisão: 1 de dano (+`bonus`) para o
 * empurrado e para quem estava no caminho. Quem não pode ser deslocado ignora o empurrão.
 */
export function push(ctx: Ctx, unit: Unit, dir: Dir, opts: PushOptions = {}): PushResult {
  const s = ctx.s;
  if (!alive(unit)) return { moved: 0, hit: false };
  // Estrela Polar (Polaris, 6º Despertar da Ursa Menor): inimigos não deslocam heróis.
  const polar =
    unit.side === "hero" && opts.source && isFoe(unit, opts.source)
      ? alliesOf(s, unit).find((h) => h.side === "hero" && h.kind === "ursa_menor" && aw(h, 6))
      : undefined;
  if (polar) proc(ctx, polar, 6);
  if (polar || !canDisplace(s, unit, opts)) {
    ctx.events.push({ t: "bump", id: unit.id, dir });
    return { moved: 0, hit: false };
  }
  const from = { x: unit.x, y: unit.y };
  const steps = opts.fly ? Infinity : (opts.steps ?? 1);
  let moved = 0;
  let blocker: Unit | undefined;
  let edge = false;
  while (moved < steps) {
    const next = stepCells(s, unit, dir, !!opts.wrap);
    if (!next) {
      edge = true;
      break;
    }
    blocker = next.map((c) => unitAt(s, c)).find((o) => o && o !== unit);
    if (blocker) break;
    const anchor = next[0]!;
    translate(unit, anchor.x - unit.x, anchor.y - unit.y);
    moved++;
    // Tela do Pintor: quem entra fica preso e para ali.
    if (trap(ctx, unit)) break;
  }
  if (moved > 0) ctx.events.push({ t: "push", id: unit.id, from, to: { x: unit.x, y: unit.y } });
  const hit = edge || !!blocker;
  if (hit && (moved < steps || opts.fly)) {
    ctx.events.push({ t: "bump", id: unit.id, dir });
    const extra = (opts.bonus ?? 0) + (opts.fly ? moved : 0);
    // O impacto da ult só pesa em quem é inimigo de quem empurra.
    const hostile = (o: Unit) => !!opts.source && isFoe(o, opts.source);
    const collision = (o: Unit) => (opts.impact !== undefined && hostile(o) ? opts.impact : 1) + extra;
    damage(ctx, unit, collision(unit) + (edge ? (opts.edgeBonus ?? 0) : 0), { source: opts.source, via: "collision" });
    if (blocker) damage(ctx, blocker, collision(blocker), { source: opts.source, via: "collision" });
  }
  return { moved, hit: hit && (moved < steps || !!opts.fly), blocker };
}

/** Puxa `unit` em direção a `toward` até ficar colado (ou bater). Devolve quantas casas andou. */
export function pullTo(ctx: Ctx, unit: Unit, toward: Unit, dir: Dir, opts: PushOptions = {}): PushResult {
  let total: PushResult = { moved: 0, hit: false };
  while (alive(unit) && !isAdjacent(unit, toward)) {
    const r = push(ctx, unit, dir, { ...opts, steps: 1 });
    total = { moved: total.moved + r.moved, hit: r.hit, blocker: r.blocker };
    if (r.moved === 0) break;
  }
  return total;
}

/**
 * Desloca várias unidades 1 casa ao mesmo tempo (Jorro e Dilúvio do Aquário). Com `wrap`, quem sai
 * por um lado entra pelo oposto, e uma fila cheia gira como esteira. Quem não pode sair do lugar
 * fica; quem dá de cara com quem ficou (ou com a borda) bate: 1 de dano nos dois.
 */
export function shiftAll(ctx: Ctx, units: Unit[], dir: Dir, opts: { wrap?: boolean; source?: Unit } = {}): void {
  const s = ctx.s;
  const plan = new Map<Unit, Pos[]>();
  const bumps = new Map<Unit, Unit | undefined>();
  for (const u of units) {
    if (!alive(u)) continue;
    if (!canDisplace(s, u)) {
      ctx.events.push({ t: "bump", id: u.id, dir });
      continue;
    }
    const next = stepCells(s, u, dir, !!opts.wrap);
    if (next) plan.set(u, next);
    else bumps.set(u, undefined);
  }
  // Quem vai para a casa de quem fica também fica (e bate nele), até ninguém mais mudar.
  for (let changed = true; changed; ) {
    changed = false;
    for (const [u, next] of plan) {
      const other = next.map((c) => unitAt(s, c)).find((o) => o && o !== u && !plan.has(o));
      if (!other) continue;
      plan.delete(u);
      bumps.set(u, other);
      changed = true;
    }
  }
  const moves = [...plan].map(([u, next]) => ({ u, from: { x: u.x, y: u.y }, to: next[0]! }));
  for (const m of moves) translate(m.u, m.to.x - m.u.x, m.to.y - m.u.y);
  for (const m of moves) ctx.events.push({ t: "push", id: m.u.id, from: m.from, to: { x: m.u.x, y: m.u.y } });
  for (const m of moves) trap(ctx, m.u);
  for (const [u, blocker] of bumps) {
    ctx.events.push({ t: "bump", id: u.id, dir });
    damage(ctx, u, 1, { source: opts.source, via: "collision" });
    if (blocker) damage(ctx, blocker, 1, { source: opts.source, via: "collision" });
  }
}

export function teleport(ctx: Ctx, unit: Unit, to: Pos): void {
  const from = { x: unit.x, y: unit.y };
  translate(unit, to.x - unit.x, to.y - unit.y);
  ctx.events.push({ t: "teleport", id: unit.id, from, to });
  trap(ctx, unit);
}

/** Põe a peça nas casas `parts` (cabeça primeiro; ver `laidOut`), como num teleporte. */
export function placeAt(ctx: Ctx, unit: Unit, parts: Pos[]): void {
  const from = { x: unit.x, y: unit.y };
  const to = parts[0]!;
  unit.x = to.x;
  unit.y = to.y;
  if (unit.body?.length) unit.body = parts.slice(1);
  ctx.events.push({ t: "teleport", id: unit.id, from, to });
  trap(ctx, unit);
}

/** Troca duas unidades de lugar; o Dragão leva o corpo ajeitado (`swapPlan`). */
export function swap(ctx: Ctx, a: Unit, b: Unit): void {
  const plan = swapPlan(ctx.s, a, b);
  if (!plan) return;
  placeAt(ctx, a, plan.a);
  placeAt(ctx, b, plan.b);
}

/**
 * Escamas (Dragão): o raio inimigo fere 1 por parte atingida; o golpe inimigo que pega só o corpo,
 * sem a cabeça, fere 1. Edasich (2º Despertar): o raio fere 1 no total e o golpe só no corpo não fere.
 * `area`: as casas que o ataque atinge. Nunca fere mais que `dmg`.
 */
export function scaledDamage(target: Unit, dmg: number, area: Pos[], beam: boolean): number {
  if (target.side !== "hero" || target.kind !== "dragao") return dmg;
  const iron = aw(target, 2);
  const inArea = (c: Pos) => area.some((p) => p.x === c.x && p.y === c.y);
  if (beam) return Math.min(dmg, iron ? 1 : Math.max(1, cells(target).filter(inArea).length));
  return inArea(target) ? dmg : iron ? 0 : Math.min(dmg, 1);
}

/**
 * Anda por um caminho. `carried`: levado por outro (Navegação do Oitante), não conta como ter andado.
 * `grow`: o Dragão cresce em vez de arrastar o corpo (Thuban): a cauda fica e cada passo vira corpo.
 */
export function moveAlong(ctx: Ctx, unit: Unit, path: Pos[], opts: { carried?: boolean; grow?: boolean } = {}): void {
  let route = path;
  // Tela do Pintor: o inimigo que entra numa tela para nela.
  const cut = route.findIndex((p, i) => i > 0 && telaAgainst(ctx.s, unit, p));
  if (cut > 0) route = route.slice(0, cut + 1);
  const tip = route[route.length - 1];
  if (!tip || route.length < 2) return;
  // Quem anda fica de frente para onde deu o último passo.
  face(unit, route[route.length - 2]!, tip);
  if (opts.grow) unit.body = [...route.slice(0, -1).reverse(), ...(unit.body ?? [])];
  else if (unit.body?.length) {
    // O corpo do Dragão vai atrás da cabeça, pelo rastro, ajeitado onde o rastro não serve.
    unit.body = (followBody(ctx.s, unit, route) ?? slide(cells(unit), route)).slice(1);
  }
  unit.x = tip.x;
  unit.y = tip.y;
  if (!opts.carried) {
    unit.walked = (unit.walked ?? 0) + route.length - 1;
    // Quem anda no replanejamento (fim da fase inimiga) andou para a rodada seguinte.
    unit.movedTurn = ctx.s.turn + (ctx.s.phase === "enemy" ? 1 : 0);
  }
  ctx.events.push({ t: "move", id: unit.id, path: route });
  trap(ctx, unit);
}

/** A Tela do Pintor numa casa, se armada contra a unidade (quem a pintou é adversário dela). */
function telaAgainst(s: BattleState, unit: Unit, p: Pos) {
  return fieldsOf(s, "tela").find((f) => {
    if (!f.cells.some((c) => same(c, p))) return false;
    const owner = byId(s, f.owner);
    return owner ? isFoe(owner, unit) : unit.side === "enemy";
  });
}

/** Tela do Pintor: o primeiro inimigo a entrar fica preso (e leva 2 com a Paleta). */
function trap(ctx: Ctx, unit: Unit): boolean {
  if (!alive(unit)) return false;
  const field = cells(unit)
    .map((c) => telaAgainst(ctx.s, unit, c))
    .find((f) => f);
  if (!field) return false;
  removeField(ctx.s, field);
  ctx.events.push({ t: "field", kind: "tela", cells: field.cells });
  root(ctx, unit);
  const owner = byId(ctx.s, field.owner);
  if (field.power) damage(ctx, unit, field.power, { source: owner && alive(owner) ? owner : undefined, via: "pure" });
  return true;
}

/**
 * Veneno. Serpentário (Ofiúco): veneno aplicado por qualquer aliado dura +1 rodada.
 */
export function applyPoison(ctx: Ctx, unit: Unit, turns: number, source?: Unit): void {
  if (!alive(unit)) return;
  const serpentario = !!source && source.side === "hero" && alliesOf(ctx.s, source).some((h) => h.side === "hero" && h.kind === "ofiuco");
  unit.poison = Math.max(unit.poison, turns + (serpentario ? 1 : 0));
  ctx.events.push({ t: "poison", id: unit.id, turns: unit.poison });
}

export function makeEnemy(s: BattleState, kind: EnemyKind, at: Pos, level = 1): Unit {
  const def = ENEMIES[kind];
  const boost = s.enemyBoost;
  const stats = enemyStats(kind, level, boost);
  return {
    id: `e${s.nextId++}`,
    side: "enemy",
    kind,
    x: at.x,
    y: at.y,
    size: def.size,
    hp: stats.hp,
    maxHp: stats.hp,
    atk: stats.atk,
    // Distorções da Elite: quem não anda (Quasar) continua parado.
    move: def.move > 0 ? def.move + (boost?.move ?? 0) : 0,
    armor: (def.armor ?? 0) + (boost?.armor ?? 0),
    shield: boost?.shield ?? 0,
    mp: 0,
    acted: false,
    ult: 0,
    ultCost: 0,
    poison: 0,
    immovable: def.immovable,
    phase: 1,
    cycle: 0,
    level,
    facing: DOWN,
  };
}

/** Bloco de pedra do Escultor: barra passagem e raios, tem 3 de HP e não luta por ninguém. */
export function makeBlock(s: BattleState, at: Pos, owner: Unit): Unit {
  return {
    id: `b${s.nextId++}`,
    side: "neutral",
    kind: "bloco",
    x: at.x,
    y: at.y,
    size: 1,
    hp: 3,
    maxHp: 3,
    atk: 0,
    move: 0,
    armor: 0,
    shield: 0,
    mp: 0,
    acted: true,
    ult: 0,
    ultCost: 0,
    poison: 0,
    immovable: false,
    phase: 1,
    cycle: 0,
    owner: owner.id,
  };
}

/** Casas livres da metade de cima, mais perto do centro primeiro. */
export function freeSpawnCells(s: BattleState): Pos[] {
  const out: Pos[] = [];
  for (let y = 0; y < Math.ceil(s.h / 2); y++) for (let x = 0; x < s.w; x++) if (inBounds(s, { x, y }) && !unitAt(s, { x, y })) out.push({ x, y });
  const center = (s.w - 1) / 2;
  return out.sort((a, b) => a.y - b.y || Math.abs(a.x - center) - Math.abs(b.x - center));
}

function enterBossPhase2(ctx: Ctx, boss: Unit): void {
  boss.phase = 2;
  boss.atk += 1;
  ctx.events.push({ t: "bossPhase", id: boss.id });
  for (const at of freeSpawnCells(ctx.s).slice(0, 2)) {
    const minion = makeEnemy(ctx.s, ENEMIES[boss.kind as EnemyKind].summons ?? "fragmento", at, boss.level ?? 1);
    ctx.s.units.push(minion);
    ctx.events.push({ t: "spawn", id: minion.id });
  }
}

/** Todas as casas ocupadas por unidades vivas, para checagens rápidas. */
export function occupiedCells(s: BattleState): Pos[] {
  return s.units.filter(alive).flatMap(cells);
}

/** Casas livres coladas numa unidade (para pousos e revividas), mais perto de `near` primeiro. */
export function freeAround(s: BattleState, u: Unit, near?: Pos): Pos[] {
  const seen = new Set(cells(u).map(key));
  const out: Pos[] = [];
  for (const c of cells(u)) {
    for (const d of [0, 1, 2, 3] as Dir[]) {
      const n = add(c, d);
      if (!inBounds(s, n) || seen.has(key(n)) || unitAt(s, n)) continue;
      seen.add(key(n));
      out.push(n);
    }
  }
  return near ? out.sort((a, b) => Math.abs(a.x - near.x) + Math.abs(a.y - near.y) - (Math.abs(b.x - near.x) + Math.abs(b.y - near.y))) : out;
}
