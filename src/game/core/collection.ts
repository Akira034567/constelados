import { bannerById, featuredAt, type BannerDef } from "../data/banners";
import { DUST_PER_EXTRA, HEROES, MAX_AWAKENING, type HeroId } from "../data/heroes";
import { pullMany, PULL_COST, SPARK_COST, STANDARD_RULES, STARTER_PULLS, STARTER_RULES, type GachaRules, type PullResult } from "./gacha";
import { Rng } from "./rng";
import { cleanSquad, newHero, squadIds, TEAM_COUNT, type SaveData, type Squad } from "./save";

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

/** Onde se puxa: no banner em destaque da rotação ou na Estreia. */
export type BannerSlot = "featured" | "starter";

/** Ainda sobram puxadas da Estreia. */
export const starterOpen = (save: SaveData) => save.gacha.starter.pulls < STARTER_PULLS;
export const starterLeft = (save: SaveData) => Math.max(0, STARTER_PULLS - save.gacha.starter.pulls);

/** O banner e as regras de cada vaga agora (`null`: a Estreia ainda não foi escolhida ou acabou). */
export function resolveBanner(save: SaveData, slot: BannerSlot, now = new Date()): { banner: BannerDef; rules: GachaRules } | null {
  if (slot === "featured") return { banner: featuredAt(now).banner, rules: STANDARD_RULES };
  const banner = save.gacha.starter.bannerId ? bannerById(save.gacha.starter.bannerId) : undefined;
  return banner && starterOpen(save) ? { banner, rules: STARTER_RULES } : null;
}

/** A conta nova escolhe a Estreia. Dá para trocar enquanto não houver puxada nela. */
export function chooseStarter(save: SaveData, bannerId: string): void {
  if (!bannerById(bannerId)) throw new Error("banner desconhecido");
  if (save.gacha.starter.pulls > 0) throw new Error("a Estreia já começou");
  save.gacha.starter.bannerId = bannerId as HeroId;
}

/** Cobra, sorteia e entrega. Muta o rascunho do save e devolve o que a revelação precisa mostrar. */
export function performPulls(save: SaveData, slot: BannerSlot, count: number, now = new Date()): { banner: BannerDef; results: RevealedPull[] } {
  const cost = pullCost(count);
  if (save.fragments < cost) throw new Error("Fragmentos insuficientes");
  const target = resolveBanner(save, slot, now);
  if (!target) throw new Error("sem Estreia para puxar");
  if (slot === "starter" && count > starterLeft(save)) throw new Error(`a Estreia só tem ${STARTER_PULLS} puxadas`);
  const { banner, rules } = target;
  const rng = new Rng(save.gacha.rng);
  const { results, pity } = pullMany(banner, save.gacha.pity, rng, count, rules);
  save.fragments -= cost;
  save.gacha.rng = rng.state;
  save.gacha.pity = pity;
  if (slot === "starter") save.gacha.starter.pulls += count;
  else save.gacha.spark[banner.id] = (save.gacha.spark[banner.id] ?? 0) + count;
  save.stats.pulls += count;
  save.flags.firstPullDone = true;
  return { banner, results: results.map((result) => ({ ...result, ...grantHero(save, result.heroId, now) })) };
}

/** Faísca: com SPARK_COST puxadas no banner em destaque, leva o ★6 dele. */
export function claimSparkHero(save: SaveData, now = new Date()): Grant {
  const { banner } = featuredAt(now);
  const spark = save.gacha.spark[banner.id] ?? 0;
  if (spark < SPARK_COST) throw new Error("faísca insuficiente");
  save.gacha.spark[banner.id] = spark - SPARK_COST;
  return grantHero(save, banner.hero6, now);
}

/**
 * Troca a formação do time da vez. Cada posição é uma vaga (vazia = `null`); herói repetido ou que o
 * jogador não tem vira vaga vazia.
 */
export function setSquad(save: SaveData, squad: Squad): void {
  setTeam(save, save.team, squad);
}

/**
 * Monta o time `team` e, se ele tiver alguém, faz dele o da vez (a formação da próxima luta). Escolher
 * um time já montado é montá-lo igual. O time da vez nunca fica vazio; os outros podem (ainda não
 * montados).
 */
export function setTeam(save: SaveData, team: number, squad: Squad): void {
  if (!Number.isInteger(team) || team < 0 || team >= TEAM_COUNT) throw new Error("time inválido");
  const clean = cleanSquad(squad, save.roster);
  const empty = squadIds(clean).length === 0;
  if (empty && team === save.team) throw new Error("o esquadrão precisa de ao menos 1 herói");
  save.teams[team] = clean;
  if (empty) return;
  save.team = team;
  save.squad = [...clean];
}
