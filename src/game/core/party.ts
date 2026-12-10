import { heroStats, type HeroId } from "../data/heroes";
import type { HeroSetup } from "./battle";
import { squadMembers, type SaveData } from "./save";

/** Como o herói está na coleção, mais a vaga dele na formação. */
export interface PartyHero {
  heroId: HeroId;
  awakening: number;
  level?: number;
  ascension?: number;
  slot?: number;
}

/** O herói pronto para a luta, com a vida cheia. */
export function heroSetup(hero: PartyHero, i = 0): HeroSetup {
  const level = hero.level ?? 1;
  const stats = heroStats(hero.heroId, hero.awakening, level, hero.ascension ?? 0);
  return {
    heroId: hero.heroId,
    hp: stats.hp,
    maxHp: stats.hp,
    atk: stats.atk,
    move: stats.move,
    awakening: hero.awakening,
    level,
    shield: stats.shield,
    slot: hero.slot ?? i,
  };
}

/** A formação inteira, de vida cheia, cada um na casa da sua vaga. */
export function squadSetup(save: SaveData): HeroSetup[] {
  return squadMembers(save.squad).flatMap(({ heroId, slot }) => {
    const owned = save.roster[heroId];
    return owned ? [heroSetup({ heroId, awakening: owned.awakening, level: owned.level, ascension: owned.ascension, slot })] : [];
  });
}
