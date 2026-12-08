/**
 * Padrões reais das constelações, simplificados. Coordenadas normalizadas em [0, 1] com y para
 * baixo; `m` é o brilho relativo (1 = mais brilhante). Servem ao halo 3D, às cartas da coleção e à
 * revelação do gacha.
 */
export interface ConstellationStar {
  x: number;
  y: number;
  m: 1 | 2 | 3;
}

export interface Constellation {
  stars: ConstellationStar[];
  lines: [number, number][];
}

const s = (x: number, y: number, m: 1 | 2 | 3 = 2): ConstellationStar => ({ x, y, m });

export const CONSTELLATIONS: Record<string, Constellation> = {
  // Lince: cadeia longa e tênue de estrelas fracas.
  lince: {
    stars: [s(0.12, 0.08, 3), s(0.22, 0.24), s(0.36, 0.34, 3), s(0.46, 0.5), s(0.6, 0.6, 3), s(0.7, 0.72), s(0.82, 0.84, 1), s(0.9, 0.94)],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]],
  },
  // Flecha (Sagitta): ponta, haste e a bifurcação das penas.
  flecha: {
    stars: [s(0.9, 0.2, 1), s(0.62, 0.4, 2), s(0.48, 0.46, 3), s(0.2, 0.5, 2), s(0.24, 0.72, 2)],
    lines: [[0, 1], [1, 2], [2, 3], [2, 4]],
  },
  // Corvo: o quadrilátero de Gienah, Algorab, Kraz e Minkar, com Alchiba.
  corvo: {
    stars: [s(0.18, 0.3, 1), s(0.8, 0.24, 2), s(0.76, 0.78, 1), s(0.24, 0.72, 2), s(0.06, 0.88, 3)],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4]],
  },
  // Lira: Vega e o paralelogramo.
  lira: {
    stars: [s(0.5, 0.08, 1), s(0.68, 0.16, 3), s(0.44, 0.36, 3), s(0.72, 0.44, 2), s(0.66, 0.86, 2), s(0.34, 0.78, 2)],
    lines: [[0, 1], [0, 2], [2, 3], [3, 4], [4, 5], [5, 2]],
  },
  // Cisne: a Cruz do Norte, de Deneb a Albireo.
  cisne: {
    stars: [s(0.5, 0.05, 1), s(0.5, 0.38, 1), s(0.5, 0.64, 3), s(0.5, 0.95, 2), s(0.2, 0.3, 2), s(0.06, 0.16, 3), s(0.8, 0.46, 2), s(0.94, 0.64, 3)],
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [1, 6], [6, 7]],
  },
  // Cassiopeia: o W.
  cassiopeia: {
    stars: [s(0.05, 0.34, 2), s(0.28, 0.7, 1), s(0.5, 0.46, 1), s(0.72, 0.76, 2), s(0.95, 0.3, 2)],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  // Escorpião: as garras, Antares no coração e a cauda curva até Shaula.
  escorpiao: {
    stars: [
      s(0.58, 0.04, 2),
      s(0.46, 0.12, 2),
      s(0.36, 0.2, 3),
      s(0.32, 0.29, 2),
      s(0.33, 0.39, 1),
      s(0.3, 0.49, 3),
      s(0.28, 0.6, 2),
      s(0.3, 0.72, 2),
      s(0.38, 0.85, 3),
      s(0.52, 0.93, 2),
      s(0.68, 0.9, 1),
      s(0.78, 0.8, 2),
      s(0.72, 0.7, 2),
      s(0.84, 0.66, 1),
    ],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]],
  },
  // Órion: ombros, as Três Marias e os pés (Saiph e Rigel).
  orion: {
    stars: [
      s(0.5, 0.04, 3),
      s(0.24, 0.16, 1),
      s(0.74, 0.2, 2),
      s(0.4, 0.53, 2),
      s(0.5, 0.5, 2),
      s(0.6, 0.47, 2),
      s(0.3, 0.92, 2),
      s(0.8, 0.88, 1),
    ],
    lines: [[0, 1], [0, 2], [1, 3], [2, 5], [3, 4], [4, 5], [3, 6], [5, 7]],
  },
};
