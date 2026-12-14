/** Montagem de tabuleiros de duelo para os testes. */
import { heroStats, type HeroId } from "../../data/heroes";
import type { HeroSetup } from "../battle/battle";
import { board, hero } from "../battle/testkit";
import type { BattleState, Unit } from "../battle/types";
import { UP } from "../types";

/** Herói do time 0 (embaixo). */
export const ally = (kind: HeroId, x: number, y: number, extra: Partial<Unit> = {}): Unit => hero(kind, x, y, { team: 0, ...extra });

/** Herói do time 1 (em cima): id `t1:<herói>`, de frente para a câmera dele. */
export const rival = (kind: HeroId, x: number, y: number, extra: Partial<Unit> = {}): Unit =>
  hero(kind, x, y, { id: `t1:${kind}`, team: 1, facing: UP, ...extra });

/** Tabuleiro de duelo 6×8, sem duelo em volta (para testar as regras do motor). */
export function duelBoard(units: Unit[], extra: Partial<BattleState> = {}): BattleState {
  return { ...board(units), w: 6, h: 8, turnGoal: 12, pvp: { active: null }, ...extra };
}

/** Herói pronto para o duelo, como `heroSetup` (vida cheia). */
export function setupOf(heroId: HeroId, awakening = 0, slot?: number): HeroSetup {
  const stats = heroStats(heroId, awakening, 1, 0);
  return { heroId, hp: stats.hp, maxHp: stats.hp, atk: stats.atk, move: stats.move, awakening, level: 1, shield: stats.shield, ...(slot !== undefined ? { slot } : {}) };
}
