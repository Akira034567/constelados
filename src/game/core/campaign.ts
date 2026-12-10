import { chapterOf, CHAPTERS, replayReward, starBonus, STAGES, type ChapterDef, type StageDef } from "../data/campaign";
import { ENCOUNTERS } from "../data/encounters";
import { HEROES, type HeroId } from "../data/heroes";
import { battleXp } from "../data/progression";
import { createBattle, type BattleState } from "./battle";
import { squadSetup } from "./party";
import { grantXp, type XpGain } from "./progression";
import { seedState } from "./rng";
import { battleInProgress, type SaveData } from "./save";

/** Luta de um estágio da Carta Celeste, guardada para sobreviver ao fechar o app. */
export interface StageBattle {
  stageIndex: number;
  battle: BattleState;
  /** O jogador já fez alguma coisa nesta luta (ver `dropUnplayedBattle`). */
  played: boolean;
}

/** O estágio já pode ser jogado: os vencidos (para repetir) e o próximo. */
export const stageUnlocked = (save: SaveData, index: number) => index >= 0 && index < STAGES.length && index <= save.campaign.cleared;

/** O próximo estágio a vencer (ou o último, com a campanha inteira vencida). */
export const currentStage = (save: SaveData): StageDef => STAGES[Math.min(save.campaign.cleared, STAGES.length - 1)]!;

/** Estrelas que uma luta encerrada vale: vencer; ninguém cair; dentro da meta de turnos. */
export function starsOf(battle: BattleState): number {
  if (battle.phase !== "won") return 0;
  const heroesUp = battle.units.filter((u) => u.side === "hero").every((u) => u.hp > 0);
  return 1 + (heroesUp ? 1 : 0) + (battle.turn <= battle.turnGoal ? 1 : 0);
}

/** Total de estrelas de um capítulo (máximo 30). */
export const chapterStars = (save: SaveData, chapter: number) =>
  STAGES.filter((s) => s.chapter === chapter).reduce((sum, s) => sum + (save.campaign.stars[s.index] ?? 0), 0);

/**
 * Entra num estágio: a formação inteira, com HP cheio, contra a luta dele no nível dele. Muta o save
 * e devolve a batalha.
 */
export function startStage(save: SaveData, index: number): BattleState {
  const stage = STAGES[index];
  if (!stage || !stageUnlocked(save, index)) throw new Error(`estágio ${index} fechado`);
  if (battleInProgress(save)) throw new Error("já há uma luta em andamento");
  const heroes = squadSetup(save);
  if (heroes.length === 0) throw new Error("estágio sem esquadrão");
  const { state } = createBattle({
    heroes,
    encounter: { ...ENCOUNTERS[stage.encounterId]!, turnGoal: stage.turnGoal },
    seed: seedState(`${save.seed}:s${save.stageCount}:${stage.code}`),
    enemyLevel: stage.level,
    enemyBoost: stage.boost,
  });
  save.stage = { stageIndex: index, battle: state, played: false };
  save.stageCount++;
  return state;
}

export interface StageOutcome {
  stage: StageDef;
  won: boolean;
  stars: number;
  /** Estrelas que esta luta acendeu pela primeira vez (2 e 3; a 1 é a da vitória). */
  newStars: number[];
  firstClear: boolean;
  fragments: number;
  elixirs: number;
  xp: XpGain[];
  /** O estágio que esta vitória abriu. */
  unlocked: StageDef | null;
  /** O capítulo que esta vitória fechou (venceu o Eclipse dele pela primeira vez). */
  chapterCleared: ChapterDef | null;
}

/** Fim da luta: prêmios, estrelas e o próximo estágio aberto. Muta o save. */
export function finishStage(save: SaveData, battle: BattleState): StageOutcome {
  const current = save.stage;
  const stage = current ? STAGES[current.stageIndex] : undefined;
  if (!stage) throw new Error("nenhuma luta de estágio em andamento");
  const won = battle.phase === "won";
  const stars = starsOf(battle);
  const before = save.campaign.stars[stage.index] ?? 0;
  const firstClear = won && stage.index === save.campaign.cleared;
  const newStars: number[] = [];
  let fragments = 0;
  let elixirs = 0;
  let xp: XpGain[] = [];
  let unlocked: StageDef | null = null;
  let chapterCleared: ChapterDef | null = null;

  if (won) {
    if (firstClear) {
      fragments += stage.fragments;
      elixirs += stage.elixirs;
      save.campaign.cleared = stage.index + 1;
      unlocked = STAGES[stage.index + 1] ?? null;
      if (stage.boss) chapterCleared = chapterOf(stage);
    } else {
      const replay = replayReward(stage);
      fragments += replay.fragments;
      elixirs += replay.elixirs;
    }
    for (let star = Math.max(2, before + 1); star <= stars; star++) {
      newStars.push(star);
      fragments += starBonus(stage);
    }
    const stored = [...save.campaign.stars];
    while (stored.length <= stage.index) stored.push(0);
    stored[stage.index] = Math.max(before, stars);
    save.campaign.stars = stored;
    save.fragments += fragments;
    save.elixirs += elixirs;
    save.stats.battlesWon++;
    if (stage.boss) save.stats.bossCleared = true;
    const fighters = battle.units.filter((u) => u.side === "hero" && u.kind in HEROES).map((u) => u.kind as HeroId);
    xp = grantXp(save, fighters, battleXp(stage.level, stage.boss));
  }
  save.stage = null;
  return { stage, won, stars, newStars, firstClear, fragments, elixirs, xp, unlocked, chapterCleared };
}

/** Capítulos abertos: o primeiro e os que vêm depois de um Eclipse vencido. */
export const chaptersOpen = (save: SaveData) => CHAPTERS.filter((c) => (c.n - 1) * 10 <= save.campaign.cleared);
