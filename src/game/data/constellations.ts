import { CONSTELLATION_DATA } from "./constellations.gen";

/**
 * As constelações como estão no céu: posições, magnitudes e cores reais (d3-celestial, BSD-3), em
 * projeção estereográfica vista da Terra (norte para cima, leste à esquerda). Os dados saem de
 * `scripts/gen-constellations.mjs`; aqui ficam só os tipos e os utilitários de desenho.
 *
 * Regra de fidelidade: qualquer arte pode **escalar uniformemente e girar** o desenho, nunca esticar
 * nem espelhar.
 */
export interface ConstellationStar {
  /** Normalizado: a maior dimensão da constelação mede 1; y cresce para baixo. */
  x: number;
  y: number;
  /** Magnitude visual (menor = mais brilhante). */
  mag: number;
  /** Índice de cor B−V (negativo = azul, ~1,5 = vermelho). */
  bv: number;
  hip: number;
  /** Nome próprio (Betelgeuse, Vega...), quando existe. */
  name?: string;
  /** Designação de Bayer ou Flamsteed (α, β, 38...). */
  desig?: string;
  ra: number;
  dec: number;
}

export interface Constellation {
  /** Código IAU (Ori, Cas...). */
  code: string;
  width: number;
  height: number;
  /** Graus de céu por unidade normalizada, perto do centro. */
  degPerUnit: number;
  center: { ra: number; dec: number };
  /** Normalização da projeção estereográfica (para `project`). */
  projection: { minX: number; minY: number; span: number };
  /** Da mais brilhante para a mais fraca. */
  stars: ConstellationStar[];
  lines: [number, number][];
}

export const CONSTELLATIONS: Record<string, Constellation> = CONSTELLATION_DATA;

/** Raio relativo pela magnitude: ~1,25 para as de primeira grandeza, ~0,35 no limite do olho nu. */
export function starSize(mag: number): number {
  return Math.max(0.35, 1.25 - 0.2 * mag);
}

const BV_STOPS: [number, [number, number, number]][] = [
  [-0.35, [155, 176, 255]],
  [0, [202, 216, 255]],
  [0.4, [248, 247, 255]],
  [0.65, [255, 244, 232]],
  [1.0, [255, 220, 170]],
  [1.4, [255, 190, 120]],
  [2.0, [255, 150, 90]],
];

/** Cor aproximada da estrela pelo índice B−V (Rigel azulada, Antares e Betelgeuse alaranjadas). */
export function starColor(bv: number): string {
  const v = Math.min(2, Math.max(-0.35, bv));
  let i = 0;
  while (i < BV_STOPS.length - 2 && v > BV_STOPS[i + 1]![0]) i++;
  const [a, ca] = BV_STOPS[i]!;
  const [b, cb] = BV_STOPS[i + 1]!;
  const t = (v - a) / (b - a);
  const mix = (k: number) => Math.round(ca[k]! + (cb[k]! - ca[k]!) * t);
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

/** Rótulo curto da estrela: nome próprio, senão a designação. */
export function starLabel(star: ConstellationStar): string {
  return star.name ?? star.desig ?? `HIP ${star.hip}`;
}

/**
 * Projeta qualquer ponto do céu (RA/Dec em graus) nas coordenadas normalizadas da constelação: a mesma
 * projeção dos dados. Serve para o polo celeste e a grade de coordenadas atrás das ilustrações.
 */
export function project(c: Constellation, ra: number, dec: number): { x: number; y: number } {
  const R = Math.PI / 180;
  const ra0 = c.center.ra * R;
  const dec0 = c.center.dec * R;
  const a = ra * R;
  const d = dec * R;
  const cosc = Math.sin(dec0) * Math.sin(d) + Math.cos(dec0) * Math.cos(d) * Math.cos(a - ra0);
  const k = 2 / (1 + cosc);
  const X = k * Math.cos(d) * Math.sin(a - ra0);
  const Y = k * (Math.cos(dec0) * Math.sin(d) - Math.sin(dec0) * Math.cos(d) * Math.cos(a - ra0));
  return { x: (-X - c.projection.minX) / c.projection.span, y: (-Y - c.projection.minY) / c.projection.span };
}

/** Procura uma estrela pelo nome próprio. */
export function findStar(c: Constellation, name: string): ConstellationStar | undefined {
  return c.stars.find((s) => s.name === name);
}
