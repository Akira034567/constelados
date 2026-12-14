import { advanceEnemyPhase, applyCommand } from "./battle";
import type { BattleState, Command } from "./types";

/** Teto de passos da fase inimiga entre dois comandos (proteção contra laço; nenhuma luta chega perto). */
const MAX_ENEMY_STEPS = 500;

/**
 * Refaz uma luta a partir do estado inicial e dos comandos do jogador, na ordem em que foram dados:
 * entre um comando e outro, a fase inimiga avança sozinha até a vez voltar ao jogador (é determinística).
 * Comando inválido ou depois do fim lança erro. O servidor usa para pagar só a luta que aconteceu.
 */
export function replayBattle(initial: BattleState, log: readonly Command[]): BattleState {
  let s = structuredClone(initial);
  delete s.log;
  s = runEnemy(s);
  for (const cmd of log) {
    if (s.phase !== "player") throw new Error(`comando depois do fim da luta (${s.phase})`);
    s = runEnemy(applyCommand(s, cmd).state);
  }
  return s;
}

function runEnemy(state: BattleState): BattleState {
  let s = state;
  for (let i = 0; s.phase === "enemy"; i++) {
    if (i >= MAX_ENEMY_STEPS) throw new Error("fase inimiga sem fim");
    s = advanceEnemyPhase(s).state;
  }
  return s;
}
