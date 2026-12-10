import type { HeroId } from "../game/data/heroes";
import { CASSIOPEIA } from "./cassiopeia";
import { CISNE } from "./cisne";
import { CORVO } from "./corvo";
import { ESCORPIAO } from "./escorpiao";
import { FLECHA } from "./flecha";
import type { HeroRecipe } from "./hero3d";
import { LINCE } from "./lince";
import { LIRA } from "./lira";
import { ORION } from "./orion";

/** A receita 3D dos heróis montados em código (os de modelo pronto ficam em `staticHeroes.ts`). */
export const HERO_RECIPES: Partial<Record<HeroId, HeroRecipe>> = {
  lince: LINCE,
  flecha: FLECHA,
  corvo: CORVO,
  lira: LIRA,
  cisne: CISNE,
  escorpiao: ESCORPIAO,
  cassiopeia: CASSIOPEIA,
  orion: ORION,
};
