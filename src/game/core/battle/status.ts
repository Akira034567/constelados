import type { Pos } from "../types";
import type { Ctx } from "./effects";
import { alive, byId, cells, isAdjacent, isAlly, isFoe, key, manhattan } from "./grid";
import type { BattleState, Field, FieldKind, Unit } from "./types";

/**
 * Estados (Preso, Marcado, Atordoado, Enfraquecido), quem pode ser deslocado e os efeitos de casa.
 *
 * Contagem: "até o fim da próxima rodada" = 2 rodadas. Os contadores descontam no fim de cada
 * rodada (depois do veneno, antes de os inimigos replanejarem), em `tickRound`.
 */

export const STATUS_TURNS = 2;

export const isRooted = (u: Unit) => (u.rooted ?? 0) > 0;
export const isMarked = (u: Unit) => (u.marked ?? 0) > 0;
export const isStunned = (u: Unit) => (u.stunned ?? 0) > 0;
export const hasFlag = (u: Unit, flag: string) => !!u.flags?.includes(flag);

/** No duelo: o herói perde a ação na próxima vez do time dele (ainda anda). Quem aplica é o duelo. */
export const LOSE_ACTION_FLAG = "sem-acao";
/** No duelo: o herói não pode ser a primeira ação da próxima vez do time dele (Atraso, do Relógio). */
export const isLate = (u: Unit) => !!u.flags?.some((f) => f.startsWith("atraso@"));
export function setFlag(u: Unit, flag: string, on = true): void {
  const rest = (u.flags ?? []).filter((f) => f !== flag);
  u.flags = on ? [...rest, flag] : rest;
}

/** Preso: não anda e não pode ser deslocado até o fim da próxima rodada. */
export function root(ctx: Ctx, u: Unit, turns = STATUS_TURNS): void {
  if (!alive(u)) return;
  u.rooted = Math.max(u.rooted ?? 0, turns);
  ctx.events.push({ t: "status", id: u.id, status: "rooted", turns: u.rooted });
}

/** Marcado: leva +1 de dano de qualquer fonte até o fim da próxima rodada. */
export function mark(ctx: Ctx, u: Unit, by?: Unit, turns = STATUS_TURNS): void {
  if (!alive(u)) return;
  u.marked = Math.max(u.marked ?? 0, turns);
  if (by) u.markedBy = by.id;
  ctx.events.push({ t: "status", id: u.id, status: "marked", turns: u.marked });
}

/** Enfraquecido: causa −1 de dano (por padrão, só nesta rodada). */
export function weaken(ctx: Ctx, u: Unit, turns = 1): void {
  if (!alive(u)) return;
  u.weak = Math.max(u.weak ?? 0, turns);
  ctx.events.push({ t: "status", id: u.id, status: "weak", turns: u.weak });
}

/**
 * Atordoado: perde o próximo ataque. Inimigo com intenção ainda por acontecer perde essa; sem ela
 * (já atacou nesta rodada), perde a da rodada seguinte. Herói atordoado perde a próxima ação.
 */
export function stun(ctx: Ctx, u: Unit): void {
  if (!alive(u)) return;
  const s = ctx.s;
  const index = s.intents.findIndex((i) => i.unitId === u.id);
  const pending = index >= 0 && (s.phase !== "enemy" || index >= s.enemyCursor);
  if (u.side === "enemy" && pending) {
    s.intents.splice(index, 1);
    if (s.phase === "enemy" && index < s.enemyCursor) s.enemyCursor--;
    u.stunned = Math.max(u.stunned ?? 0, 1);
  } else {
    u.stunned = 2;
  }
  // No duelo, os Gêmeos são um herói só: as duas peças perdem a ação juntas.
  const twin = s.pvp && u.twin ? byId(s, u.twin) : undefined;
  if (twin && alive(twin)) twin.stunned = u.stunned;
  ctx.events.push({ t: "stun", id: u.id });
  ctx.events.push({ t: "status", id: u.id, status: "stunned", turns: u.stunned });
}

/** Tira estados negativos (Antídoto do Ofiúco, Muda de Pele da Serpente). */
export function cleanse(ctx: Ctx, u: Unit, what: ("rooted" | "marked" | "stunned" | "poison")[]): boolean {
  let any = false;
  for (const k of what) {
    if ((u[k] ?? 0) > 0) {
      u[k] = 0;
      any = true;
    }
  }
  if (any) ctx.events.push({ t: "status", id: u.id, status: "cleanse", turns: 0 });
  return any;
}

// ------------------------------------------------------------------ efeitos de casa

export const fieldsOf = (s: BattleState, kind?: FieldKind): Field[] => (s.fields ?? []).filter((f) => !kind || f.kind === kind);
export const fieldAt = (s: BattleState, p: Pos, kind: FieldKind): Field | undefined =>
  fieldsOf(s, kind).find((f) => f.cells.some((c) => c.x === p.x && c.y === p.y));

export function addField(ctx: Ctx, field: Field): void {
  const s = ctx.s;
  // Uma casa só tem um efeito de cada tipo: o novo substitui o velho.
  const taken = new Set(field.cells.map(key));
  s.fields = [...fieldsOf(s).filter((f) => f.kind !== field.kind || !f.cells.some((c) => taken.has(key(c)))), field];
  ctx.events.push({ t: "field", kind: field.kind, cells: field.cells });
}

export function removeField(s: BattleState, field: Field): void {
  s.fields = fieldsOf(s).filter((f) => f !== field);
}

/** Eixo do Céu (Ursa Menor): por 1 rodada, ninguém é deslocado. */
export const axisActive = (s: BattleState) => fieldsOf(s, "eixo").length > 0;

// ------------------------------------------------------------------ deslocamento

export interface DisplaceOptions {
  /** Empurra até chefes imóveis (Chifrada do Touro, Segura o Céu do Hércules). */
  force?: boolean;
  /**
   * Troca de lugar ou teleporte (não um empurrão): chefes 2×2 não cabem. O Dragão vai com o corpo
   * ajeitado: quem troca confere se há lugar para ele (`swapPlan`, `laidOut`).
   */
  swap?: boolean;
}

/**
 * Pode ser deslocado (empurrado, puxado, trocado de lugar)? A regra central de todos os "não pode ser
 * deslocado": chefes imóveis, Preso, Norte/Rochedo, Sem Pés, Ponta Seca, Polo Fixo e o Eixo do Céu.
 */
export function canDisplace(s: BattleState, u: Unit, opts: DisplaceOptions = {}): boolean {
  if (!alive(u)) return false;
  if (axisActive(s)) return false;
  if (u.immovable && !opts.force) return false;
  if (isRooted(u) || u.anchored) return false;
  if (opts.swap && u.size > 1) return false;
  if (u.side === "hero") {
    if (u.kind === "ave_do_paraiso") return false;
    if (u.kind === "compasso" && s.units.some((e) => alive(e) && isFoe(e, u) && isAdjacent(e, u))) return false;
    // Polo Fixo: a Ursa Menor e os aliados colados nela.
    const polar = s.units.filter((o) => alive(o) && o.side === "hero" && o.kind === "ursa_menor" && isAlly(o, u));
    if (polar.some((p) => p === u || isAdjacent(p, u))) return false;
  }
  return true;
}

// ------------------------------------------------------------------ fim de rodada

/** Desconta os estados e os efeitos de casa no fim da rodada. */
export function tickRound(ctx: Ctx): void {
  const s = ctx.s;
  for (const u of s.units) {
    if (u.rooted) u.rooted--;
    if (u.marked) u.marked--;
    if (!u.marked) u.markedBy = undefined;
    if (u.weak) u.weak--;
    if (u.stunned === 1) u.stunned = 0;
  }
  s.fields = fieldsOf(s)
    .map((f) => ({ ...f, turns: f.turns - 1 }))
    .filter((f) => f.turns > 0);
}

/** Distância da unidade (todas as casas da pegada) a uma casa. */
export const distanceTo = (u: Unit, p: Pos) => Math.min(...cells(u).map((c) => manhattan(c, p)));
