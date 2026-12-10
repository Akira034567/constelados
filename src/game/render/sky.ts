/**
 * O céu segue o relógio de quem joga: Aurora de dia (6h às 18h) e Abismo de noite (18h às 6h).
 * Cada céu é uma paleta da mesma nebulosa. `?ceu=aurora|abismo` fixa um deles, para comparar.
 * Cores em valores de tela (o shader escreve direto, sem conversão).
 */
export interface SkyPalette {
  /** Fundo: embaixo (perto do horizonte) e no alto. */
  low: string;
  high: string;
  /** Gás que brilha: duas cores principais e um acento. */
  gasA: string;
  gasB: string;
  accent: string;
  /** O coração da nebulosa, onde a luz se concentra. */
  core: string;
}

export const SKY_PALETTES = {
  aurora: { low: "#0b1432", high: "#03050d", gasA: "#1c8a9c", gasB: "#5a3cb4", accent: "#d0508f", core: "#ffd9a0" },
  abismo: { low: "#061636", high: "#02040b", gasA: "#1767a8", gasB: "#2a3f9e", accent: "#3fd1d6", core: "#e8f4ff" },
} satisfies Record<string, SkyPalette>;

export type SkyName = keyof typeof SKY_PALETTES;

/** Hora (local) em que o dia começa e em que a noite começa. */
export const DAY_STARTS = 6;
export const NIGHT_STARTS = 18;

/** O céu da hora local: Aurora das 6h às 17h59, Abismo das 18h às 5h59. */
export function skyAt(date: Date): SkyName {
  const hour = date.getHours();
  return hour >= DAY_STARTS && hour < NIGHT_STARTS ? "aurora" : "abismo";
}

/** O céu de agora, a menos que a URL peça um (`?ceu=abismo`). */
export function currentSky(search: string, date: Date): SkyName {
  const asked = new URLSearchParams(search).get("ceu");
  return asked && asked in SKY_PALETTES ? (asked as SkyName) : skyAt(date);
}
