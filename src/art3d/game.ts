/**
 * O que o jogo usa dos heróis 3D, num ponto só: o jogo carrega este módulo sob demanda, e o código
 * dos heróis (receitas, roupas, cabelo, armas) vira um pedaço separado do bundle.
 */
export { buildHero, modelUrl, retarget, type BuiltHero } from "./hero3d";
export { HERO_RECIPES } from "./heroes3d";
