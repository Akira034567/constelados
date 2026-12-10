/**
 * Nível e Ascensão Estelar. Heróis e inimigos crescem pela mesma regra: com o mesmo nível dos dois
 * lados, a luta pesa como no nível 1. Nível acima do inimigo facilita; abaixo, complica.
 */

export const MAX_LEVEL = 40;
export const MAX_ASCENSION = 3;

/** HP cresce 4% do valor base por nível (no 40, 2,56× o base). */
export const HP_GROWTH = 0.04;
export const levelHp = (base: number, level: number) => Math.round(base * (1 + HP_GROWTH * (Math.max(1, level) - 1)));
/** +1 de ataque nos níveis 10, 20, 30 e 40. */
export const levelAtk = (level: number) => Math.floor(Math.max(1, level) / 10);

/** Teto de nível de cada Ascensão: 10, 20, 30, 40. */
export const levelCap = (ascension: number) => Math.min(MAX_LEVEL, 10 * (Math.max(0, ascension) + 1));

/** Experiência para ir do nível `level` ao seguinte. */
export const xpToNext = (level: number) => 20 + 10 * level;

/**
 * Experiência por vitória, para cada herói que entrou na luta (caídos inclusive). O chefe vale 3×.
 * É pouca de propósito: quem sobe o nível de verdade são os Elixires, gastos pelo jogador.
 */
export const battleXp = (enemyLevel: number, boss = false) => (4 + Math.max(1, enemyLevel)) * (boss ? 3 : 1);

/** Experiência de um Elixir Estelar. */
export const ELIXIR_XP = 50;
/** Elixires de uma conta nova: o bastante para aprender a evoluir os três iniciais. */
export const STARTER_ELIXIRS = 30;

export interface AscensionDef {
  level: 1 | 2 | 3;
  name: string;
  /** Bônus que fica valendo a partir desta Ascensão. */
  desc: string;
  /** Poeira Estelar para ascender. */
  cost: number;
  /** Novo teto de nível. */
  cap: number;
}

export const ASCENSIONS: AscensionDef[] = [
  { level: 1, name: "Brilho", desc: "Começa cada luta com 1 de escudo.", cost: 40, cap: levelCap(1) },
  { level: 2, name: "Fulgor", desc: "+1 de ataque.", cost: 100, cap: levelCap(2) },
  { level: 3, name: "Zênite", desc: "+1 de movimento.", cost: 200, cap: levelCap(3) },
];

/** Bônus de status somados de todas as Ascensões até `ascension`. */
export function ascensionBonus(ascension: number): { shield: number; atk: number; move: number } {
  return {
    shield: ascension >= 1 ? 1 : 0,
    atk: ascension >= 2 ? 1 : 0,
    move: ascension >= 3 ? 1 : 0,
  };
}
