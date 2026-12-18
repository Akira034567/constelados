/**
 * O que o servidor precisa dos motores de duelo, cooperativo e Arena (src/game/core/pvp, coop, ai),
 * numa interface pequena: as rotas não conhecem o formato do estado, só perguntam de quem é a vez e
 * se acabou. `bindings.ts` liga esta interface aos módulos do motor quando eles existem; sem motor,
 * as rotas daquele modo respondem 501.
 */
import type { HeroSetup } from "../game/core/battle";

/** De quem é a vez no duelo. `ativacao` identifica a vez (as 2 ações): muda quando a vez passa. */
export interface DuelTurn {
  team: 0 | 1;
  ativacao: string;
}

export type DuelOutcome = { over: false } | { over: true; winner: 0 | 1 | null; reason: string };

export interface DuelEngine {
  /** Monta o duelo depois da escolha secreta. `first`: o time que começa (sorteio do servidor). */
  create(input: { seed: string; teams: [HeroSetup[], HeroSetup[]]; first: 0 | 1 }): unknown;
  /** Aplica o comando do time (nas coordenadas da vista dele). Lança se não vale. Não muta a entrada. */
  command(state: unknown, team: 0 | 1, cmd: unknown): unknown;
  /** `null`: ninguém tem a vez (acabou). */
  turn(state: unknown): DuelTurn | null;
  outcome(state: unknown): DuelOutcome;
  /** O tempo do time estourou: a ativação dele é passada. */
  timeout(state: unknown, team: 0 | 1): unknown;
}

export type CoopOutcome = { over: false } | { over: true; won: boolean };

export interface CoopEngine {
  /**
   * Expedição (`ref` = o estágio ou a Nebulosa) ou Raide (`ref` = `{ semana }`). `players[i]`: os
   * heróis do jogador i (2 na Expedição, 4 no Raide).
   */
  create(input: { mode: "expedicao" | "raide"; seed: string; ref: unknown; players: [HeroSetup[], HeroSetup[]] }): unknown;
  /** Aplica o comando do jogador (inclusive o "Pronto"). Lança se não vale. Não muta a entrada. */
  command(state: unknown, player: 0 | 1, cmd: unknown): unknown;
  outcome(state: unknown): CoopOutcome;
}

export type ArenaResult = "vitoria" | "derrota" | "empate";

export interface ArenaEngine {
  /** A luta do atacante (time 0, que o jogador comanda) contra a defesa (time 1, pilotada pela IA). */
  create(input: { seed: string; attack: HeroSetup[]; defense: HeroSetup[] }): unknown;
  /** Refaz a luta com os comandos do atacante (a IA joga a defesa entre eles). Lança se não vale. */
  replay(initial: unknown, log: readonly unknown[]): unknown;
  /** `null`: a luta ainda não acabou. */
  result(final: unknown): ArenaResult | null;
}

export interface Engines {
  duel: DuelEngine | null;
  coop: CoopEngine | null;
  arena: ArenaEngine | null;
}

export const NO_ENGINES: Engines = { duel: null, coop: null, arena: null };
