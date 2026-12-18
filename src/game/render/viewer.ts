import type { Unit } from "../core/battle";

/**
 * De quem são os olhos que olham o tabuleiro. No PvE é sempre "o jogador" e nada muda; no Duelo,
 * `team` é o time de quem joga neste aparelho; no cooperativo, `player` é qual dos dois ele é. A
 * interface usa isto para saber o que o jogador comanda e o que é do adversário (os dois times do
 * Duelo são heróis: `side` diz só que peça é). Ver docs/MULTIJOGADOR.md, "Lado e time".
 */
export interface Viewer {
  team?: 0 | 1;
  player?: 0 | 1;
  /** Quem o jogador pode comandar agora (o Duelo restringe ao herói em ativação). */
  canCommand?(u: Unit): boolean;
  /** É a vez de quem joga neste aparelho (no Duelo; sem isto, vale a fase da luta). */
  myTurn?(): boolean;
  /** No Duelo: o herói já não ativa mais nesta vez (já ativou, ou acabaram as ações). */
  spent?(u: Unit): boolean;
}

let viewer: Viewer = {};

export function setViewer(next: Viewer): void {
  viewer = next;
}

export function resetViewer(): void {
  viewer = {};
}

export const currentViewer = (): Viewer => viewer;

/** Peça do time de quem joga neste aparelho (no PvE, todo herói). */
export function isMine(u: Unit | undefined | null): boolean {
  if (!u || u.side !== "hero") return false;
  if (viewer.team !== undefined && (u.team ?? 0) !== viewer.team) return false;
  return true;
}

/** No Duelo, o herói já não ativa mais nesta vez de quem joga aqui. */
export const spentThisTurn = (u: Unit): boolean => !!viewer.spent?.(u);

/** É a vez de quem joga aqui (no Duelo, pelo duelo; fora dele, `fallback`: a fase da luta). */
export const myTurnNow = (fallback: boolean): boolean => (viewer.myTurn ? viewer.myTurn() : fallback);

/** Herói do adversário no Duelo. */
export const isRival = (u: Unit | undefined | null): boolean =>
  !!u && u.side === "hero" && viewer.team !== undefined && (u.team ?? 0) !== viewer.team;

/** Contra quem se luta: inimigo do Eclipse ou herói do outro time. */
export const isHostile = (u: Unit | undefined | null): boolean => !!u && (u.side === "enemy" || isRival(u));

/**
 * O jogador comanda esta peça agora: é dele e (no cooperativo) é do jogador deste aparelho, e o modo
 * deixa (no Duelo, só o herói em ativação ou um ainda não ativado).
 */
export function controls(u: Unit | undefined | null): boolean {
  if (!u || !isMine(u)) return false;
  if (viewer.player !== undefined && u.player !== undefined && u.player !== viewer.player) return false;
  return viewer.canCommand ? viewer.canCommand(u) : true;
}
