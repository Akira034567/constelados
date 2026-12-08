import type { Rarity } from "../core/types";
import { HEROES, HERO_IDS, type HeroId } from "./heroes";

export interface BannerDef {
  id: string;
  name: string;
  subtitle: string;
  /** ★6 em destaque (50/50). */
  featured6: HeroId[];
  /** ★5 em destaque: metade das saídas ★5. */
  featured5: HeroId[];
  pool: Record<Rarity, HeroId[]>;
}

const poolByRarity = (rarity: Rarity) => HERO_IDS.filter((id) => HEROES[id].rarity === rarity);

export const BANNERS: Record<string, BannerDef> = {
  cacador: {
    id: "cacador",
    name: "O Cinturão do Caçador",
    subtitle: "Órion em destaque · Escorpião e Cassiopeia com taxa aumentada",
    featured6: ["orion"],
    featured5: ["escorpiao", "cassiopeia"],
    pool: { 3: poolByRarity(3), 4: poolByRarity(4), 5: poolByRarity(5), 6: poolByRarity(6) },
  },
};

export const CURRENT_BANNER = BANNERS.cacador!;
