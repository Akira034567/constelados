import type { EnemyBoost } from "../core/battle/types";
import { ENCOUNTERS } from "./encounters";

/**
 * Carta Celeste: a campanha da Expedição. Cinco capítulos de dez estágios, cada estágio uma luta com
 * o esquadrão de HP cheio. Vencer abre o seguinte; o décimo de cada capítulo é o Eclipse. Os
 * inimigos sobem de nível a cada estágio e, nos capítulos altos, ganham reforço além do nível: lá
 * no fim, só um esquadrão bem evoluído e desperto passa.
 */
export interface ChapterDef {
  /** 1 a 5. */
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
];

export const STAGES_PER_CHAPTER = 10;

/** As lutas de cada capítulo, na ordem dos estágios (o último é o chefe). */
// Os Eclipsados novos entram aos poucos: Cometa, Meteoro e Labareda no I; Pulsar, Asteroide, Anã
// Branca e Magnetar no II; Espectro e Gigante Vermelha no III; Quasar no IV.
const ROUTES: string[][] = [
  ["vanguarda", "emboscada", "sentinelas", "cauda", "lentes-gemeas", "chuva", "horizonte", "brasa", "pinca", "eclipse"],
  ["sentinelas", "cauda", "farol", "cinturao", "gravidade", "escolta", "chuva", "campo", "cerco", "eclipse"],
  ["farol", "sombras", "cerco", "escolta", "vortice", "berco", "campo", "abismo", "tempestade", "eclipse-coroa"],
  ["cinturao", "vortice", "farol-abismo", "abismo", "berco", "bombardeio", "sombras", "tempestade", "abismo", "eclipse-penumbra"],
  ["abismo", "farol-abismo", "tempestade", "berco", "bombardeio", "vortice", "farol-abismo", "cerco", "abismo", "eclipse-total"],
];

/** Nível dos inimigos no 1º e no 9º estágio de cada capítulo (o chefe fica um acima do 9º). */
const LEVELS: [number, number][] = [
  [1, 8],
  [9, 17],
  [18, 26],
  [27, 35],
  [36, 44],
];

/** Cada estágio leva o nome de uma estrela de verdade, das mais brilhantes do céu. */
const STAR_NAMES = [
  "Sírius", "Canopus", "Arcturus", "Vega", "Capela", "Rigel", "Prócion", "Achernar", "Betelgeuse",
  "Hadar", "Altair", "Acrux", "Aldebaran", "Spica", "Pólux", "Fomalhaut", "Deneb", "Mimosa",
  "Régulo", "Adhara", "Castor", "Gacrux", "Shaula", "Bellatrix", "Elnath", "Miaplacidus", "Alnilam",
  "Alnair", "Alnitak", "Alioth", "Dubhe", "Mirfak", "Wezen", "Sargas", "Kaus Australis", "Avior",
  "Alkaid", "Menkalinan", "Atria", "Alhena", "Mirzam", "Alphard", "Polaris", "Hamal", "Nunki",
];

const BOSS_NAMES = ["Eclipse do Crepúsculo", "Eclipse da Lua Nova", "Eclipse da Meia-Noite", "Eclipse da Penumbra", "O Eclipse Total"];

export interface StageDef {
  /** 0 a 49, na ordem do mapa. */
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
        // Dentro do capítulo o reforço cresce um pouco, para o 9º não pesar como o 1º.
        boost: { hp: Math.round(chapter.boost.hp * (1 + 0.006 * k) * 1000) / 1000, atk: chapter.boost.atk },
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
