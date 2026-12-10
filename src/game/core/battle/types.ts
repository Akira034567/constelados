import type { RngState } from "../rng";
import type { Dir, Pos } from "../types";

export type Side = "hero" | "enemy";

export interface Unit {
  id: string;
  side: Side;
  /** HeroId ou EnemyKind. */
  kind: string;
  x: number;
  y: number;
  size: 1 | 2;
  hp: number;
  maxHp: number;
  atk: number;
  move: number;
  /** Reduz cada dano em N (mínimo 1). */
  armor: number;
  /** Absorve dano antes do HP. */
  shield: number;
  /** Pontos de movimento restantes no turno. */
  mp: number;
  acted: boolean;
  ult: number;
  /** 0 = sem ultimate. */
  ultCost: number;
  /** Rodadas restantes de veneno (2 de dano por rodada). */
  poison: number;
  immovable: boolean;
  /** Fase do chefe e alternância das intenções. */
  phase: number;
  cycle: number;
  /** Despertares do herói (0–6). Ausente em lutas salvas antes dos Despertares especiais: vale 0. */
  awakening?: number;
  /** A Supernova do Órion (6º Despertar) já foi usada nesta luta. */
  novaUsed?: boolean;
  /** Nível (heróis e inimigos). Ausente em lutas salvas antes dos níveis: vale 1. */
  level?: number;
  /**
   * Para onde a peça olha: a última casa para onde andou ou a última mira. Ausente em lutas salvas
   * antes disso: para baixo, de frente para a câmera (ver `facingOf`).
   */
  facing?: Dir;
}

export type IntentKind = "strike" | "beam" | "pull" | "umbra" | "corona";

/**
 * Intenção telegrafada. É relativa à unidade (posição + direção): empurrar, girar ou trocar o
 * inimigo de lugar muda onde o ataque cai.
 */
export interface Intent {
  unitId: string;
  kind: IntentKind;
  dir: Dir;
}

export type BattlePhase = "player" | "enemy" | "won" | "lost";

export interface BattleState {
  w: number;
  h: number;
  turn: number;
  turnGoal: number;
  phase: BattlePhase;
  units: Unit[];
  intents: Intent[];
  rng: RngState;
  nextId: number;
  /** A Caçada do Órion já devolveu a ação neste turno. */
  huntUsed: boolean;
  /** Próxima intenção a resolver na fase inimiga. */
  enemyCursor: number;
  /** Reforço dos inimigos nos capítulos mais altos (multiplica o HP, soma no ataque). Ausente: nenhum. */
  enemyBoost?: EnemyBoost;
}

export interface EnemyBoost {
  hp: number;
  atk: number;
}

export type SkillSlot = "skill" | "ult";

export type Command =
  | { type: "move"; unitId: string; to: Pos }
  | { type: "skill"; unitId: string; slot: SkillSlot; picks: Pos[] }
  | { type: "endTurn" };

export type FxStyle = "melee" | "shot" | "beam" | "magic" | "gold" | "dark";

export type BattleEvent =
  | { t: "move"; id: string; path: Pos[] }
  | { t: "attack"; id: string; to: Pos; style: FxStyle }
  | { t: "beam"; from: Pos; to: Pos; style: FxStyle }
  | { t: "damage"; id: string; amount: number; hp: number; blocked: number }
  | { t: "heal"; id: string; amount: number; hp: number }
  | { t: "push"; id: string; from: Pos; to: Pos }
  | { t: "bump"; id: string; dir: Dir }
  | { t: "teleport"; id: string; from: Pos; to: Pos }
  | { t: "death"; id: string }
  | { t: "poison"; id: string; turns: number }
  | { t: "buff"; id: string; label: string }
  | { t: "ult"; id: string }
  | { t: "refund"; id: string }
  | { t: "taunt"; id: string; by: string }
  | { t: "spawn"; id: string }
  | { t: "bossPhase"; id: string }
  /** `turns`: quartos de volta no sentido horário (3 = anti-horário). */
  | { t: "rotate"; center: Pos; turns: 1 | 2 | 3 }
  /** Um poder de Despertar disparou (o rótulo vem de `awakeningLabel`). */
  | { t: "awaken"; id: string; level: number }
  /** O inimigo perdeu a intenção deste turno. */
  | { t: "stun"; id: string }
  | { t: "supernova"; id: string; hp: number }
  | { t: "intent"; id: string }
  | { t: "phase"; phase: BattlePhase; turn: number };

export interface StepResult {
  state: BattleState;
  events: BattleEvent[];
}
