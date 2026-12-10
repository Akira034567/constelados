import { ENCOUNTERS } from "../data/encounters";
import { HEROES, type HeroId } from "../data/heroes";
import { NEBULA_GOAL_BONUS, nebulaById, nebulaIndex, NEBULAE, type NebulaDef } from "../data/nebulae";
import { battleXp } from "../data/progression";
import { createBattle, type BattleState } from "./battle";
import { squadSetup } from "./party";
import { grantXp, type XpGain } from "./progression";
import { Rng, seedState } from "./rng";
import type { SaveData } from "./save";

/** A Nebulosa já está aberta: a primeira sempre; as outras, depois de vencer a anterior. */
export const nebulaUnlocked = (save: SaveData, id: string) => {
  const i = nebulaIndex(id);
  return i >= 0 && i <= save.progress.nebulaCleared;
};

export const nebulaDust = (nebula: NebulaDef, goalMet: boolean) => nebula.dust + (goalMet ? Math.round(nebula.dust * NEBULA_GOAL_BONUS) : 0);
export const nebulaElixirs = (nebula: NebulaDef, goalMet: boolean) => nebula.elixirs + (goalMet ? Math.round(nebula.elixirs * NEBULA_GOAL_BONUS) : 0);

/**
 * Entra numa Nebulosa: a formação inteira, com HP cheio, contra uma das lutas dela no nível dela.
 * Muta o save e devolve a batalha.
 */
export function startNebula(save: SaveData, nebulaId: string): BattleState {
  const nebula = nebulaById(nebulaId);
  if (!nebula || !nebulaUnlocked(save, nebulaId)) throw new Error(`nebulosa ${nebulaId} fechada`);
  if (save.nebula) throw new Error("já há uma luta numa nebulosa");
  if (save.stage || save.challenge) throw new Error("termine a luta em andamento antes");
  const heroes = squadSetup(save);
  if (heroes.length === 0) throw new Error("nebulosa sem esquadrão");

  const seed = `${save.seed}:n${save.nebulaCount}`;
  const encounterId = Rng.fromSeed(`${seed}:luta`).pick(nebula.encounters);
  const { state } = createBattle({
    heroes,
    encounter: ENCOUNTERS[encounterId]!,
    seed: seedState(seed),
    enemyLevel: nebula.level,
  });
  save.nebula = { nebulaId, battle: state, played: false };
  save.nebulaCount++;
  return state;
}

export interface NebulaOutcome {
  won: boolean;
  goalMet: boolean;
  dust: number;
  elixirs: number;
  xp: XpGain[];
  /** A Nebulosa que esta vitória abriu, se abriu alguma. */
  unlocked: NebulaDef | null;
}

/** Fim da luta: Poeira e experiência na vitória, próxima Nebulosa aberta na primeira vez. */
export function finishNebula(save: SaveData, battle: BattleState): NebulaOutcome {
  const current = save.nebula;
  const nebula = current && nebulaById(current.nebulaId);
  if (!nebula) throw new Error("nenhuma luta de nebulosa em andamento");
  const won = battle.phase === "won";
  const goalMet = won && battle.turn <= battle.turnGoal;
  const fighters = battle.units.filter((u) => u.side === "hero" && u.kind in HEROES).map((u) => u.kind as HeroId);
  let dust = 0;
  let elixirs = 0;
  let xp: XpGain[] = [];
  let unlocked: NebulaDef | null = null;
  if (won) {
    dust = nebulaDust(nebula, goalMet);
    elixirs = nebulaElixirs(nebula, goalMet);
    save.dust += dust;
    save.elixirs += elixirs;
    xp = grantXp(save, fighters, battleXp(nebula.level));
    const index = nebulaIndex(nebula.id);
    if (index === save.progress.nebulaCleared) {
      save.progress.nebulaCleared = index + 1;
      unlocked = NEBULAE[index + 1] ?? null;
    }
  }
  save.nebula = null;
  return { won, goalMet, dust, elixirs, xp, unlocked };
}
