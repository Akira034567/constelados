import type { EnemyBoost } from "../core/battle/types";
import { ENCOUNTERS } from "./encounters";

/**
 * Carta Celeste: a campanha da Expedição. Dez capítulos de dez estágios, cada estágio uma luta com
 * o esquadrão de HP cheio. Vencer abre o seguinte; o décimo de cada capítulo é o Eclipse. Os
 * inimigos sobem de nível a cada estágio e, nos capítulos altos, ganham reforço além do nível: lá
 * no fim, só um esquadrão bem evoluído e desperto passa.
 *
 * Do VI em diante a campanha passa do Eclipse Total: o tabuleiro cresce (6×7, 6×8, 7×8), ganha
 * destroços que travam o caminho e param raios, e os inimigos entram com armadura e escudo. O IX e
 * o X são campos abertos de 10×10 com um exército em cada luta: de 9 a 13 inimigos.
 */
export interface ChapterDef {
  /** 1 a 10. */
  n: number;
  numeral: string;
  name: string;
  /** Uma linha sobre o capítulo. */
  blurb: string;
  /** Cor do capítulo no mapa. */
  tint: string;
  /** Reforço dos inimigos de todo o capítulo. */
  boost: EnemyBoost;
}

export const CHAPTERS: ChapterDef[] = [
  { n: 1, numeral: "I", name: "Crepúsculo", blurb: "As primeiras estrelas a apagar, perto do horizonte.", tint: "#7fe3f0", boost: { hp: 1, atk: 0 } },
  { n: 2, numeral: "II", name: "Lua Nova", blurb: "Sem lua, o Eclipse avança mais rápido.", tint: "#a993ff", boost: { hp: 1.1, atk: 0 } },
  { n: 3, numeral: "III", name: "Meia-Noite", blurb: "O céu mais fundo, onde as Lentes caçam em bando.", tint: "#ff9de2", boost: { hp: 1.2, atk: 1 } },
  { n: 4, numeral: "IV", name: "Penumbra", blurb: "A borda da sombra: Buracos Negros por toda parte.", tint: "#ff8a6b", boost: { hp: 1.32, atk: 1 } },
  { n: 5, numeral: "V", name: "Eclipse Total", blurb: "O coração da escuridão. Só os despertos voltam.", tint: "#edc56b", boost: { hp: 1.45, atk: 2 } },
  {
    n: 6,
    numeral: "VI",
    name: "Céu Partido",
    blurb: "Além do Eclipse, o céu racha: destroços travam o caminho.",
    tint: "#8fe0a8",
    boost: { hp: 1.55, atk: 2, shield: 1 },
  },
  {
    n: 7,
    numeral: "VII",
    name: "Mar de Estilhaços",
    blurb: "Pedra quebrada até onde a vista alcança, e cada Eclipsado de couraça.",
    tint: "#6fb8ff",
    boost: { hp: 1.64, atk: 2, armor: 1, shield: 1 },
  },
  {
    n: 8,
    numeral: "VIII",
    name: "Vazio",
    blurb: "Onde a última estrela apagou. Dois Eclipses guardam o fim do céu.",
    tint: "#ff6b8b",
    boost: { hp: 1.73, atk: 3, armor: 1, shield: 2 },
  },
  {
    n: 9,
    numeral: "IX",
    name: "Via Láctea",
    blurb: "O céu inteiro vira campo de batalha: o Eclipse manda um exército em cada luta.",
    tint: "#b9a6ff",
    boost: { hp: 1.83, atk: 3, armor: 1, shield: 2 },
  },
  {
    n: 10,
    numeral: "X",
    name: "Grande Atrator",
    blurb: "A força que puxa as galáxias. Ali o Eclipse junta todos os exércitos, e três Eclipses esperam.",
    tint: "#ffb366",
    boost: { hp: 1.93, atk: 3, armor: 1, shield: 3 },
  },
];

export const STAGES_PER_CHAPTER = 10;

/** As lutas de cada capítulo, na ordem dos estágios (o último é o chefe). */
// Os Eclipsados novos entram aos poucos: Cometa, Meteoro e Labareda no I; Pulsar, Asteroide, Anã
// Branca e Magnetar no II; Espectro e Gigante Vermelha no III; Quasar no IV. Do VI em diante o
// tabuleiro cresce e ganha destroços; no IX e no X ele chega a 10×10.
const ROUTES: string[][] = [
  ["vanguarda", "emboscada", "sentinelas", "cauda", "lentes-gemeas", "chuva", "horizonte", "brasa", "pinca", "eclipse"],
  ["sentinelas", "cauda", "farol", "cinturao", "gravidade", "escolta", "chuva", "campo", "cerco", "eclipse"],
  ["farol", "sombras", "cerco", "escolta", "vortice", "berco", "campo", "abismo", "tempestade", "eclipse-coroa"],
  ["cinturao", "vortice", "farol-abismo", "abismo", "berco", "bombardeio", "sombras", "tempestade", "abismo", "eclipse-penumbra"],
  ["abismo", "farol-abismo", "tempestade", "berco", "bombardeio", "vortice", "farol-abismo", "cerco", "abismo", "eclipse-total"],
  ["destrocos", "fenda", "muralha", "estilhacos", "fenda", "cratera", "muralha", "corredor", "cratera", "eclipse-partido"],
  ["arquipelago", "recife", "naufragio", "redemoinho", "arquipelago", "farol-partido", "correnteza", "naufragio", "farol-partido", "eclipse-mare"],
  ["labirinto", "catedral", "vigilia", "colapso", "labirinto", "coroa-negra", "catedral", "abismo-final", "coroa-negra", "eclipse-duplo"],
  ["braco-espiral", "nuvem-de-magalhaes", "aglomerado", "rio-de-estrelas", "bojo", "braco-espiral", "saco-de-carvao", "aglomerado", "bojo", "eclipse-galactico"],
  ["superaglomerado", "grande-muralha", "vazio-de-bootes", "jato", "superaglomerado", "lente-gravitacional", "horizonte-de-eventos", "jato", "lente-gravitacional", "eclipse-atrator"],
];

/** Nível dos inimigos no 1º e no 9º estágio de cada capítulo (o chefe fica um acima do 9º). */
const LEVELS: [number, number][] = [
  [1, 8],
  [9, 17],
  [18, 26],
  [27, 35],
  [36, 44],
  [46, 50],
  [52, 56],
  [58, 62],
  [64, 68],
  [70, 74],
];

/** Cada estágio leva o nome de uma estrela de verdade, das mais brilhantes do céu. */
const STAR_NAMES = [
  "Sírius", "Canopus", "Arcturus", "Vega", "Capela", "Rigel", "Prócion", "Achernar", "Betelgeuse",
  "Hadar", "Altair", "Acrux", "Aldebaran", "Spica", "Pólux", "Fomalhaut", "Deneb", "Mimosa",
  "Régulo", "Adhara", "Castor", "Gacrux", "Shaula", "Bellatrix", "Elnath", "Miaplacidus", "Alnilam",
  "Alnair", "Alnitak", "Alioth", "Dubhe", "Mirfak", "Wezen", "Sargas", "Kaus Australis", "Avior",
  "Alkaid", "Menkalinan", "Atria", "Alhena", "Mirzam", "Alphard", "Polaris", "Hamal", "Nunki",
  "Antares", "Mintaka", "Saiph", "Schedar", "Caph", "Merak", "Phecda", "Kochab", "Eltanin",
  "Rastaban", "Sheliak", "Tarazed", "Sadalmelik", "Sheratan", "Alcíone", "Maia", "Electra", "Taígeta",
  "Mérope", "Algorab", "Zubenelgenubi", "Acrab", "Ascella", "Suhail", "Naos", "Aludra", "Menkent",
  "Toliman", "Graffias", "Alsafi", "La Superba", "Khambalia", "Lesath", "Alkalurops", "Azelfafage", "Situla",
  "Baham", "Auva", "Wezn", "Subra", "Tegmine", "Alshat", "Hoedus", "Alkarab", "Dziban",
];

const BOSS_NAMES = [
  "Eclipse do Crepúsculo",
  "Eclipse da Lua Nova",
  "Eclipse da Meia-Noite",
  "Eclipse da Penumbra",
  "O Eclipse Total",
  "Eclipse do Céu Partido",
  "Eclipse dos Estilhaços",
  "Os Eclipses do Vazio",
  "Eclipse da Via Láctea",
  "Os Eclipses do Grande Atrator",
];

export interface StageDef {
  /** 0 a 99, na ordem do mapa. */
  index: number;
  chapter: number;
  /** 1 a 10 dentro do capítulo. */
  number: number;
  /** "2-7". */
  code: string;
  name: string;
  encounterId: string;
  level: number;
  boss: boolean;
  turnGoal: number;
  boost: EnemyBoost;
  /** Prêmio da primeira vitória. */
  fragments: number;
  elixirs: number;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

function buildStages(): StageDef[] {
  const out: StageDef[] = [];
  let starName = 0;
  CHAPTERS.forEach((chapter, c) => {
    const [from, to] = LEVELS[c]!;
    for (let k = 0; k < STAGES_PER_CHAPTER; k++) {
      const boss = k === STAGES_PER_CHAPTER - 1;
      const encounterId = ROUTES[c]![k]!;
      const level = boss ? to + 1 : Math.round(from + ((to - from) * k) / (STAGES_PER_CHAPTER - 2));
      const scale = 1 + 0.25 * c;
      out.push({
        index: out.length,
        chapter: chapter.n,
        number: k + 1,
        code: `${chapter.n}-${k + 1}`,
        name: boss ? BOSS_NAMES[c]! : STAR_NAMES[starName++]!,
        encounterId,
        level,
        boss,
        turnGoal: ENCOUNTERS[encounterId]!.turnGoal,
        // Dentro do capítulo o reforço cresce um pouco, para o 9º não pesar como o 1º. Armadura e
        // escudo do capítulo valem iguais em todos os estágios.
        boost: { ...chapter.boost, hp: Math.round(chapter.boost.hp * (1 + 0.006 * k) * 1000) / 1000 },
        fragments: round5((boss ? 300 : 40) * scale),
        elixirs: (3 + 2 * c) * (boss ? 3 : 1),
      });
    }
  });
  return out;
}

export const STAGES: StageDef[] = buildStages();

export const stagesOf = (chapter: number) => STAGES.filter((s) => s.chapter === chapter);
export const chapterOf = (stage: StageDef) => CHAPTERS[stage.chapter - 1]!;

/** Estrelas de um estágio: vencer; ninguém cair; vencer dentro da meta de turnos. */
export const STAR_RULES = ["Vencer a luta", "Nenhum herói cai", "Vencer dentro da meta de turnos"] as const;

/** Fragmentos extras de cada estrela nova (a 2ª e a 3ª; a 1ª é o prêmio da vitória). */
export const starBonus = (stage: StageDef) => round5(stage.fragments * 0.25);

/** Prêmio de repetir um estágio já vencido. */
export const replayReward = (stage: StageDef) => ({ fragments: round5(stage.fragments * 0.15), elixirs: Math.max(1, Math.ceil(stage.elixirs / 3)) });

/**
 * Varreduras por dia, somando todos os estágios. O limite (e a varredura não dar Fragmentos) é o que
 * impede a Carta Celeste de virar fonte de gemas e de Elixires sem jogar.
 */
export const SWEEPS_PER_DAY = 10;
/** O que uma varredura rende: os Elixires da repetição e nenhum Fragmento (a experiência vem à parte). */
export const sweepReward = (stage: StageDef) => ({ elixirs: replayReward(stage).elixirs });
