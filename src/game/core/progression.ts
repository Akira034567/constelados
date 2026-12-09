import type { HeroId } from "../data/heroes";
import { ASCENSIONS, levelCap, MAX_ASCENSION, xpToNext } from "../data/progression";
import type { OwnedHero, SaveData } from "./save";

/** O que uma vitória fez com um herói, para a tela de resultado. */
export interface XpGain {
  heroId: HeroId;
  amount: number;
  from: number;
  to: number;
  /** Chegou (ou já estava) no teto da Ascensão: o excedente se perdeu. */
  capped: boolean;
}

/** Soma experiência e sobe quantos níveis couberem, até o teto da Ascensão. Muta o herói. */
export function addXp(owned: OwnedHero, amount: number): Omit<XpGain, "heroId" | "amount"> {
  const from = owned.level;
  const cap = levelCap(owned.ascension);
  let xp = owned.xp + Math.max(0, Math.floor(amount));
  while (owned.level < cap && xp >= xpToNext(owned.level)) {
    xp -= xpToNext(owned.level);
    owned.level++;
  }
  const capped = owned.level >= cap;
  owned.xp = capped ? 0 : xp;
  return { from, to: owned.level, capped };
}

/** Experiência para cada herói da lista (os que entraram na luta). */
export function grantXp(save: SaveData, heroIds: HeroId[], amount: number): XpGain[] {
  return heroIds.flatMap((heroId) => {
    const owned = save.roster[heroId];
    return owned ? [{ heroId, amount, ...addXp(owned, amount) }] : [];
  });
}

export type AscendBlock = "max" | "level" | "dust" | null;

/** Por que o herói ainda não pode ascender (`null` = pode). */
export function ascendBlock(save: SaveData, heroId: HeroId): AscendBlock {
  const owned = save.roster[heroId];
  if (!owned || owned.ascension >= MAX_ASCENSION) return "max";
  if (owned.level < levelCap(owned.ascension)) return "level";
  if (save.dust < ASCENSIONS[owned.ascension]!.cost) return "dust";
  return null;
}

/** Ascensão Estelar: cobra a Poeira, abre o próximo teto de nível e liga o bônus. */
export function ascend(save: SaveData, heroId: HeroId): number {
  const block = ascendBlock(save, heroId);
  if (block) throw new Error(`não pode ascender (${block})`);
  const owned = save.roster[heroId]!;
  save.dust -= ASCENSIONS[owned.ascension]!.cost;
  owned.ascension++;
  return owned.ascension;
}
