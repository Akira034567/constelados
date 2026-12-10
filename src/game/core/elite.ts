import { CHAPTERS } from "../data/campaign";
import { ELITE_PER_CHAPTER, ELITE_STAGES, ELITE_STAR_ASTROLABES, eliteReplay, eliteOf, type EliteStageDef } from "../data/elite";
import { ENCOUNTERS } from "../data/encounters";
import { HEROES, type HeroId } from "../data/heroes";
import { battleXp } from "../data/progression";
import { createBattle, type BattleState } from "./battle";
import { starsOf } from "./campaign";
import { squadSetup } from "./party";
import { grantXp, type XpGain } from "./progression";
import { seedState } from "./rng";
import { battleInProgress, type SaveData } from "./save";

/** O capítulo Elite abre quando o Eclipse do capítulo cai na campanha normal. */
export const eliteChapterOpen = (save: SaveData, chapter: number) => save.campaign.cleared >= chapter * 10;

/** O estágio Elite já pode ser jogado: o capítulo aberto e os estágios anteriores dele vencidos. */
export function eliteUnlocked(save: SaveData, index: number): boolean {
  const stage = ELITE_STAGES[index];
  if (!stage || !eliteChapterOpen(save, stage.chapter)) return false;
  return stage.number - 1 <= (save.elite.cleared[stage.chapter - 1] ?? 0);
}

/** Já venceu este estágio Elite alguma vez. */
export const eliteWon = (save: SaveData, stage: EliteStageDef) => stage.number <= (save.elite.cleared[stage.chapter - 1] ?? 0);

/** Total de estrelas Elite de um capítulo (máximo 15). */
export const eliteChapterStars = (save: SaveData, chapter: number) => eliteOf(chapter).reduce((sum, s) => sum + (save.elite.stars[s.index] ?? 0), 0);

/** Algum capítulo Elite aberto (a aba só aparece depois do primeiro Eclipse). */
export const eliteAny = (save: SaveData) => CHAPTERS.some((c) => eliteChapterOpen(save, c.n));

/** O próximo estágio Elite a vencer no capítulo, ou `null` se o capítulo Elite já está todo vencido. */
export function nextElite(save: SaveData, chapter: number): EliteStageDef | null {
  const done = save.elite.cleared[chapter - 1] ?? 0;
  return done >= ELITE_PER_CHAPTER ? null : (eliteOf(chapter)[done] ?? null);
}

/** Entra num estágio Elite: a formação de HP cheio contra a luta dele, com a Distorção do capítulo. */
export function startElite(save: SaveData, index: number): BattleState {
  const stage = ELITE_STAGES[index];
  if (!stage || !eliteUnlocked(save, index)) throw new Error(`estágio Elite ${index} fechado`);
  if (battleInProgress(save)) throw new Error("já há uma luta em andamento");
  const heroes = squadSetup(save);
  if (heroes.length === 0) throw new Error("Elite sem esquadrão");
  const { state } = createBattle({
    heroes,
    encounter: { ...ENCOUNTERS[stage.encounterId]!, turnGoal: stage.turnGoal },
    seed: seedState(`${save.seed}:e${save.challengeCount}:${stage.code}`),
    enemyLevel: stage.level,
    enemyBoost: stage.boost,
  });
  save.challenge = { kind: "elite", index, battle: state, played: false };
  save.challengeCount++;
  return state;
}

export interface EliteOutcome {
  stage: EliteStageDef;
  won: boolean;
  stars: number;
  newStars: number[];
  firstClear: boolean;
  astrolabes: number;
  dust: number;
  xp: XpGain[];
  /** O estágio Elite que esta vitória abriu. */
  unlocked: EliteStageDef | null;
}

/** Fim da luta Elite: Astrolábios, Poeira, estrelas e o próximo estágio do capítulo. Muta o save. */
export function finishElite(save: SaveData, battle: BattleState): EliteOutcome {
  const current = save.challenge;
  const stage = current?.kind === "elite" ? ELITE_STAGES[current.index] : undefined;
  if (!stage) throw new Error("nenhuma luta Elite em andamento");
  const won = battle.phase === "won";
  const stars = starsOf(battle);
  const before = save.elite.stars[stage.index] ?? 0;
  const firstClear = won && !eliteWon(save, stage);
  const newStars: number[] = [];
  let astrolabes = 0;
  let dust = 0;
  let xp: XpGain[] = [];
  let unlocked: EliteStageDef | null = null;
  if (won) {
    if (firstClear) {
      astrolabes += stage.astrolabes;
      dust += stage.dust;
      save.elite.cleared[stage.chapter - 1] = stage.number;
      unlocked = stage.boss ? null : (ELITE_STAGES[stage.index + 1] ?? null);
    } else {
      const replay = eliteReplay(stage);
      astrolabes += replay.astrolabes;
      dust += replay.dust;
    }
    for (let star = Math.max(2, before + 1); star <= stars; star++) {
      newStars.push(star);
      astrolabes += ELITE_STAR_ASTROLABES;
    }
    const stored = [...save.elite.stars];
    while (stored.length <= stage.index) stored.push(0);
    stored[stage.index] = Math.max(before, stars);
    save.elite.stars = stored;
    save.astrolabes += astrolabes;
    save.dust += dust;
    save.stats.battlesWon++;
    const fighters = battle.units.filter((u) => u.side === "hero" && u.kind in HEROES).map((u) => u.kind as HeroId);
    xp = grantXp(save, fighters, battleXp(stage.level, stage.boss));
  }
  save.challenge = null;
  return { stage, won, stars, newStars, firstClear, astrolabes, dust, xp, unlocked };
}
