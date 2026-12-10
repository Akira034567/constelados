import type { Family, HeroClass, Rarity } from "../core/types";
import { ascensionBonus, levelAtk, levelHp } from "./progression";

export type HeroId = "lince" | "flecha" | "corvo" | "lira" | "cisne" | "escorpiao" | "cassiopeia" | "orion";

/** Detalhes da miniatura procedural, além do acessório da classe. */
export type FigureFeature = "ears" | "beak" | "wings" | "crown" | "stinger" | "belt" | "hood" | "plume";

export interface AbilityText {
  name: string;
  desc: string;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  rarity: Rarity;
  cls: HeroClass;
  family: Family;
  stats: { hp: number; atk: number; move: number };
  /** Carga da ultimate; 0 = sem ultimate (★3 e ★4). */
  ultCost: number;
  skill: AbilityText;
  passive?: AbilityText;
  ult?: AbilityText;
  palette: { body: string; accent: string; trim: string };
  features: FigureFeature[];
  lore: string;
}

export const HEROES: Record<HeroId, HeroDef> = {
  lince: {
    id: "lince",
    name: "Lince",
    title: "O Vigia Tênue",
    rarity: 3,
    cls: "guardiao",
    family: "boreal",
    stats: { hp: 14, atk: 2, move: 3 },
    ultCost: 0,
    skill: {
      name: "Investida",
      desc: "Avança até 2 casas em linha. Se parar colado num inimigo, causa dano e o empurra. Inimigos adjacentes passam a mirar o Lince.",
    },
    palette: { body: "#c9a46a", accent: "#f2e3c4", trim: "#5b4a3a" },
    features: ["ears"],
    lore: "Tão apagado que só quem tem olhos de lince o encontra. Por isso mesmo ninguém passa por ele.",
  },
  flecha: {
    id: "flecha",
    name: "Flecha",
    title: "A Seta do Verão",
    rarity: 3,
    cls: "arqueiro",
    family: "boreal",
    stats: { hp: 9, atk: 3, move: 3 },
    ultCost: 0,
    skill: { name: "Disparo", desc: "Acerta o primeiro inimigo em linha reta, até 4 casas." },
    palette: { body: "#4fb3a9", accent: "#e8f6f2", trim: "#1e5f5a" },
    features: ["plume"],
    lore: "Pequena, reta e sempre apontada. Dizem que foi disparada por Hércules e nunca caiu.",
  },
  corvo: {
    id: "corvo",
    name: "Corvo",
    title: "O Mensageiro",
    rarity: 3,
    cls: "lamina",
    family: "austral",
    stats: { hp: 10, atk: 3, move: 4 },
    ultCost: 0,
    skill: { name: "Bicada", desc: "Golpe numa casa adjacente. +2 de dano se o alvo estiver isolado." },
    palette: { body: "#3b3f5c", accent: "#9aa7ff", trim: "#191b2e" },
    features: ["beak"],
    lore: "Pousado nas costas da Hidra, o Corvo sabe onde cada inimigo está sozinho.",
  },
  lira: {
    id: "lira",
    name: "Lira",
    title: "A Harpa de Vega",
    rarity: 4,
    cls: "curandeiro",
    family: "boreal",
    stats: { hp: 9, atk: 1, move: 3 },
    ultCost: 0,
    skill: { name: "Acorde", desc: "Cura 4 de HP de um aliado a até 3 casas (pode ser ela mesma); +1 a cada 10 níveis." },
    passive: { name: "Ressonância", desc: "O aliado curado ganha +1 de movimento neste turno." },
    palette: { body: "#f0a3c4", accent: "#fff2d8", trim: "#8a4a6a" },
    features: ["hood"],
    lore: "Vega brilha no braço da lira de Orfeu. Cada nota devolve um pouco de luz.",
  },
  cisne: {
    id: "cisne",
    name: "Cisne",
    title: "A Cruz do Norte",
    rarity: 4,
    cls: "mistico",
    family: "boreal",
    stats: { hp: 10, atk: 1, move: 3 },
    ultCost: 0,
    skill: { name: "Asas", desc: "Empurra todas as unidades adjacentes 1 casa e causa 1 de dano aos inimigos." },
    passive: { name: "Corrente de Ar", desc: "Colisões causadas pelo Cisne doem +1." },
    palette: { body: "#e9f1ff", accent: "#8fd3ff", trim: "#5a6f99" },
    features: ["wings"],
    lore: "Voa pela Via Láctea de asas abertas. Quando bate as asas, o céu inteiro se afasta.",
  },
  escorpiao: {
    id: "escorpiao",
    name: "Escorpião",
    title: "O Coração de Antares",
    rarity: 6,
    cls: "lamina",
    family: "zodiaco",
    stats: { hp: 11, atk: 3, move: 4 },
    ultCost: 4,
    skill: { name: "Ferrão", desc: "Golpe adjacente que envenena (2 de dano por rodada, 2 rodadas) e atravessa o alvo." },
    passive: {
      name: "Peçonha",
      desc: "Inimigos envenenados causam −1 de dano. Fora do turno, o Escorpião revida: inimigo colado que o atacar é envenenado na hora.",
    },
    ult: {
      name: "Bote Final",
      desc: "Salta para perto de qualquer inimigo envenenado e causa 4 de dano. Se ele ficar com 30% do HP ou menos, é executado.",
    },
    palette: { body: "#c2413b", accent: "#ffb36b", trim: "#4a1414" },
    features: ["stinger"],
    lore: "Antares, rival de Marte, pulsa no peito do Escorpião. Ele e Órion nunca dividem o céu.",
  },
  cassiopeia: {
    id: "cassiopeia",
    name: "Cassiopeia",
    title: "A Rainha no Trono",
    rarity: 5,
    cls: "mistico",
    family: "boreal",
    stats: { hp: 10, atk: 2, move: 3 },
    ultCost: 4,
    skill: { name: "Reflexo", desc: "Troca de lugar duas unidades a até 3 casas dela." },
    passive: { name: "Espelho", desc: "Inimigos deslocados por ela levam 1 de dano." },
    ult: { name: "Trono", desc: "Gira uma área 3×3 em 90°, levando junto a mira dos inimigos." },
    palette: { body: "#7c5cff", accent: "#ffd86b", trim: "#2e2166" },
    features: ["crown"],
    lore: "Presa ao trono que gira em torno do polo, a rainha aprendeu a girar o mundo junto.",
  },
  orion: {
    id: "orion",
    name: "Órion",
    title: "O Caçador",
    rarity: 6,
    cls: "arqueiro",
    family: "austral",
    stats: { hp: 12, atk: 3, move: 3 },
    ultCost: 5,
    skill: { name: "Lança de Luz", desc: "Raio perfurante em linha reta (até 5 casas) que só fere inimigos." },
    passive: { name: "Caçada", desc: "O primeiro abate de cada turno devolve a ação do Órion." },
    ult: { name: "Três Marias", desc: "Três tiros marcados: escolha 3 alvos (pode repetir)." },
    palette: { body: "#2f6fe0", accent: "#ffe7a3", trim: "#142a66" },
    features: ["belt"],
    lore: "O caçador das Três Marias. No céu do Brasil ele aparece de cabeça para baixo, e mesmo assim não erra.",
  },
};

export const HERO_IDS = Object.keys(HEROES) as HeroId[];

export const CLASS_LABEL: Record<HeroClass, string> = {
  guardiao: "Guardião",
  lamina: "Lâmina",
  arqueiro: "Arqueiro",
  mistico: "Místico",
  curandeiro: "Curandeiro",
};

export const FAMILY_LABEL: Record<Family, string> = {
  boreal: "Boreal",
  austral: "Austral",
  zodiaco: "Zodíaco",
};

export const FAMILY_BONUS: Record<Family, string> = {
  boreal: "Aurora: Boreais começam com 2 de escudo",
  austral: "Cruzeiro: Austrais ganham +1 de ataque",
  zodiaco: "Eclíptica: Zodiacais começam com 1 de carga",
};

export const RARITY_LABEL: Record<Rarity, string> = {
  3: "Estrela Anã",
  4: "Gigante",
  5: "Supergigante",
  6: "Nova",
};

/** Magnitude = custo de esquadrão nos modos com teto. */
export const MAGNITUDE: Record<Rarity, number> = { 3: 1, 4: 2, 5: 3, 6: 4 };

/** Poeira Estelar por duplicata além do 6º Despertar. */
export const DUST_PER_EXTRA: Record<Rarity, number> = { 3: 5, 4: 20, 5: 60, 6: 150 };

export const MAX_AWAKENING = 6;

export interface HeroStats {
  hp: number;
  atk: number;
  move: number;
  /** Escudo com que entra em cada luta (Ascensão I). */
  shield: number;
}

/**
 * Status do herói com nível, Ascensão e Despertares (sem bônus de família, que dependem do
 * esquadrão). O nível escala o HP base; os Despertares somam por cima.
 */
export function heroStats(id: HeroId, awakening: number, level = 1, ascension = 0): HeroStats {
  const base = HEROES[id].stats;
  const bonus = ascensionBonus(ascension);
  return {
    hp: levelHp(base.hp, level) + awakening,
    atk: base.atk + (awakening >= 3 ? 1 : 0) + (awakening >= 6 ? 1 : 0) + levelAtk(level) + bonus.atk,
    move: base.move + bonus.move,
    shield: bonus.shield,
  };
}
