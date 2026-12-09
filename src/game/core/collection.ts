import type { BannerDef } from "../data/banners";
import { DUST_PER_EXTRA, HEROES, MAX_AWAKENING, type HeroId } from "../data/heroes";
import { claimSpark, emptyPity, pullMany, PULL_COST, type PullResult } from "./gacha";
import { Rng } from "./rng";
import { cleanSquad, newHero, squadIds, type SaveData, type Squad } from "./save";

export type GrantKind = "new" | "awaken" | "dust";

export interface Grant {
  kind: GrantKind;
  awakening: number;
  dust: number;
}

export interface RevealedPull extends PullResult, Grant {}

/** Entrega um herói: novo, mais um Despertar, ou Poeira Estelar se já estiver no máximo. */
export function grantHero(save: SaveData, heroId: HeroId, now = new Date()): Grant {
  const owned = save.roster[heroId];
  if (!owned) {
    save.roster[heroId] = newHero(now);
    return { kind: "new", awakening: 0, dust: 0 };
  }
  owned.copies++;
  if (owned.awakening < MAX_AWAKENING) {
    owned.awakening++;
    return { kind: "awaken", awakening: owned.awakening, dust: 0 };
  }
  const dust = DUST_PER_EXTRA[HEROES[heroId].rarity];
  save.dust += dust;
  return { kind: "dust", awakening: owned.awakening, dust };
}

export const pullCost = (count: number) => count * PULL_COST;

/** Cobra, sorteia e entrega. Muta o rascunho do save e devolve o que a revelação precisa mostrar. */
export function performPulls(save: SaveData, banner: BannerDef, count: number, now = new Date()): RevealedPull[] {
  const cost = pullCost(count);
  if (save.fragments < cost) throw new Error("Fragmentos insuficientes");
  const rng = new Rng(save.gacha.rng);
  const { results, pity } = pullMany(banner, save.gacha.pity[banner.id] ?? emptyPity(), rng, count);
  save.fragments -= cost;
  save.gacha.rng = rng.state;
  save.gacha.pity[banner.id] = pity;
  save.stats.pulls += count;
  save.flags.firstPullDone = true;
  return results.map((result) => ({ ...result, ...grantHero(save, result.heroId, now) }));
}

export function claimSparkHero(save: SaveData, banner: BannerDef, heroId: HeroId, now = new Date()): Grant {
  if (!banner.featured6.includes(heroId)) throw new Error("a faísca só vale para o destaque");
  save.gacha.pity[banner.id] = claimSpark(save.gacha.pity[banner.id] ?? emptyPity());
  return grantHero(save, heroId, now);
}

/**
 * Troca a formação. Cada posição é uma vaga (vazia = `null`); herói repetido ou que o jogador não
 * tem vira vaga vazia.
 */
export function setSquad(save: SaveData, squad: Squad): void {
  const clean = cleanSquad(squad, save.roster);
  if (squadIds(clean).length === 0) throw new Error("o esquadrão precisa de ao menos 1 herói");
  save.squad = clean;
}
