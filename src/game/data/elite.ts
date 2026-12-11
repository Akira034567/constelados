import type { EnemyBoost } from "../core/battle/types";
import { CHAPTERS, STAGES } from "./campaign";
import { ENCOUNTERS } from "./encounters";

/**
 * Elite: a Carta Celeste de novo, mais funda. Cada capítulo ganha cinco estágios Elite, abertos
 * quando o Eclipse do capítulo cai na campanha normal. Os inimigos vêm acima do nível do chefe e
 * com uma **Distorção** do capítulo inteiro (escudo, armadura ou passo a mais). Pagam
 * **Astrolábios**, a moeda da Loja, e Poeira Estelar.
 */

/** A regra que pesa em todas as lutas Elite de um capítulo. */
export interface Distortion {
  name: string;
  desc: string;
  boost: Pick<EnemyBoost, "shield" | "armor" | "move">;
}

export const DISTORTIONS: Distortion[] = [
  { name: "Vigília", desc: "Os inimigos entram com 2 de escudo.", boost: { shield: 2 } },
  { name: "Passo Largo", desc: "Os inimigos andam 1 casa a mais.", boost: { move: 1 } },
  { name: "Couraça", desc: "Os inimigos têm +1 de armadura.", boost: { armor: 1 } },
  { name: "Sombra Longa", desc: "Os inimigos andam 1 casa a mais e entram com 2 de escudo.", boost: { move: 1, shield: 2 } },
  { name: "Noite Sem Fim", desc: "Os inimigos têm +1 de armadura e entram com 3 de escudo.", boost: { armor: 1, shield: 3 } },
  { name: "Rachadura", desc: "Os inimigos têm +1 de armadura e andam 1 casa a mais.", boost: { armor: 1, move: 1 } },
  { name: "Maré Escura", desc: "Os inimigos entram com 5 de escudo.", boost: { shield: 5 } },
  {
    name: "Fim do Céu",
    desc: "Os inimigos têm +1 de armadura, andam 1 casa a mais e entram com 4 de escudo.",
    boost: { armor: 1, move: 1, shield: 4 },
  },
  {
    name: "Correnteza Galáctica",
    desc: "Os inimigos têm +1 de armadura, andam 1 casa a mais e entram com 5 de escudo.",
    boost: { armor: 1, move: 1, shield: 5 },
  },
  {
    name: "Atração Total",
    desc: "Os inimigos têm +2 de armadura, andam 1 casa a mais e entram com 5 de escudo.",
    boost: { armor: 2, move: 1, shield: 5 },
  },
];

export const ELITE_PER_CHAPTER = 5;

/** As lutas de cada capítulo Elite (a última é o chefe), um degrau acima das da campanha. */
const ROUTES: string[][] = [
  ["cauda", "brasa", "horizonte", "pinca", "eclipse"],
  ["farol", "cinturao", "escolta", "campo", "eclipse-coroa"],
  ["sombras", "cerco", "vortice", "berco", "eclipse-penumbra"],
  ["tempestade", "bombardeio", "farol-abismo", "abismo", "eclipse-total"],
  ["farol-abismo", "berco", "tempestade", "bombardeio", "eclipse-total"],
  ["fenda", "muralha", "cratera", "corredor", "eclipse-partido"],
  ["recife", "naufragio", "redemoinho", "farol-partido", "eclipse-mare"],
  ["catedral", "vigilia", "colapso", "abismo-final", "eclipse-duplo"],
  ["nuvem-de-magalhaes", "aglomerado", "bojo", "saco-de-carvao", "eclipse-galactico"],
  ["grande-muralha", "vazio-de-bootes", "lente-gravitacional", "horizonte-de-eventos", "eclipse-atrator"],
];

/** Estrelas que não estão na campanha: cada estágio Elite tem a sua. */
const NAMES = [
  "Algol", "Mira", "Thuban", "Albireo",
  "Mizar", "Alcor", "Vindemiatrix", "Rasalhague",
  "Sadr", "Enif", "Markab", "Alpheratz",
  "Diphda", "Menkar", "Ankaa", "Algieba",
  "Denebola", "Zosma", "Izar", "Alphecca",
  "Gienah", "Kraz", "Alchiba", "Furud",
  "Wazn", "Arneb", "Nihal", "Phact",
  "Cursa", "Zaurak", "Acamar", "Gomeisa",
  "Kurhah", "Alrakis", "Elkurud", "Keid",
  "Zibal", "Sceptrum", "Alterf", "Copernicus",
];

const BOSS_NAMES = [
  "Sombra do Crepúsculo",
  "Sombra da Lua Nova",
  "Sombra da Meia-Noite",
  "Sombra da Penumbra",
  "A Sombra Total",
  "Sombra do Céu Partido",
  "Sombra dos Estilhaços",
  "A Sombra do Vazio",
  "Sombra da Via Láctea",
  "A Sombra do Grande Atrator",
];

export interface EliteStageDef {
  /** 0 a 49, capítulo a capítulo. */
  index: number;
  chapter: number;
  /** 1 a 5 dentro do capítulo. */
  number: number;
  /** "E2-3". */
  code: string;
  name: string;
  encounterId: string;
  level: number;
  boss: boolean;
  turnGoal: number;
  boost: EnemyBoost;
  /** Prêmio da primeira vitória. */
  astrolabes: number;
  dust: number;
}

function buildElite(): EliteStageDef[] {
  const bosses = STAGES.filter((s) => s.boss);
  const out: EliteStageDef[] = [];
  let name = 0;
  CHAPTERS.forEach((chapter, c) => {
    // Começa dois níveis acima do Eclipse do capítulo e sobe um por estágio.
    const base = bosses[c]!.level + 2;
    for (let k = 0; k < ELITE_PER_CHAPTER; k++) {
      const boss = k === ELITE_PER_CHAPTER - 1;
      const encounterId = ROUTES[c]![k]!;
      out.push({
        index: out.length,
        chapter: chapter.n,
        number: k + 1,
        code: `E${chapter.n}-${k + 1}`,
        name: boss ? BOSS_NAMES[c]! : NAMES[name++]!,
        encounterId,
        level: base + k,
        boss,
        turnGoal: ENCOUNTERS[encounterId]!.turnGoal,
        boost: { hp: Math.round(chapter.boost.hp * 1.1 * 1000) / 1000, atk: chapter.boost.atk, ...DISTORTIONS[c]!.boost },
        astrolabes: (15 + 10 * c) * (boss ? 3 : 1),
        dust: (8 + 6 * c) * (boss ? 2 : 1),
      });
    }
  });
  return out;
}

export const ELITE_STAGES: EliteStageDef[] = buildElite();

export const eliteOf = (chapter: number) => ELITE_STAGES.filter((s) => s.chapter === chapter);
export const distortionOf = (stage: EliteStageDef) => DISTORTIONS[stage.chapter - 1]!;

/** Astrolábios de cada estrela nova (a 2ª e a 3ª). */
export const ELITE_STAR_ASTROLABES = 5;

/** Prêmio de repetir um estágio Elite já vencido. */
export const eliteReplay = (stage: EliteStageDef) => ({
  astrolabes: Math.max(3, Math.round(stage.astrolabes * 0.2)),
  dust: Math.max(1, Math.ceil(stage.dust / 3)),
});
