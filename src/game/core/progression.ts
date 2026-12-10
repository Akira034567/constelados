import type { HeroId } from "../data/heroes";
import { ASCENSIONS, ELIXIR_XP, levelCap, MAX_ASCENSION, xpToNext } from "../data/progression";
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

/**
 * Experiência para cada herói da lista (os que entraram na luta). Um herói ganha uma vez só, mesmo
 * que tenha lutado com duas peças (Castor e Pólux).
 */
export function grantXp(save: SaveData, heroIds: HeroId[], amount: number): XpGain[] {
  return [...new Set(heroIds)].flatMap((heroId) => {
    const owned = save.roster[heroId];
    return owned ? [{ heroId, amount, ...addXp(owned, amount) }] : [];
  });
}

// ------------------------------------------------------------------ Elixires

/** Experiência que falta para o herói chegar ao nível `target` (0 se já chegou). */
export function xpToReach(owned: OwnedHero, target: number): number {
  let need = -owned.xp;
  for (let n = owned.level; n < target; n++) need += xpToNext(n);
  return Math.max(0, need);
}

/** Elixires para chegar ao nível `target` (limitado ao teto da Ascensão). */
export function elixirsFor(owned: OwnedHero, target: number): number {
  const goal = Math.min(target, levelCap(owned.ascension));
  return Math.ceil(xpToReach(owned, goal) / ELIXIR_XP);
}

/** O maior nível que `elixirs` alcançam (até o teto da Ascensão). */
export function levelWithElixirs(owned: OwnedHero, elixirs: number): number {
  const cap = levelCap(owned.ascension);
  let level = owned.level;
  while (level < cap && elixirsFor(owned, level + 1) <= elixirs) level++;
  return level;
}

export interface ElixirUse extends XpGain {
  spent: number;
}

/**
 * Gasta os Elixires que levam o herói ao nível `target` (no máximo o teto) e sobe o nível. Lança se
 * não houver Elixires bastantes ou se o herói já estiver lá.
 */
export function feedElixirs(save: SaveData, heroId: HeroId, target: number): ElixirUse {
  const owned = save.roster[heroId];
  if (!owned) throw new Error(`${heroId} não está na coleção`);
  const spent = elixirsFor(owned, target);
  if (spent <= 0) throw new Error("já está nesse nível");
  if (spent > save.elixirs) throw new Error("Elixires insuficientes");
  save.elixirs -= spent;
  const amount = spent * ELIXIR_XP;
  return { heroId, amount, spent, ...addXp(owned, amount) };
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
