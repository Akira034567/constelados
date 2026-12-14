import type { Pos } from "../core/types";

/**
 * Arenas do duelo. Todas simétricas por um giro de 180° (o que um time vê, o outro vê igual na vista
 * dele), com os destroços longe das duas fileiras de cada lado (onde os esquadrões entram).
 */
export interface ArenaDef {
  id: string;
  name: string;
  w: number;
  h: number;
  /** Destroços (casas fora do jogo, como a borda). */
  walls: Pos[];
}

/** Tamanho padrão do duelo: 6 de largura, 8 de altura (3 fileiras livres entre os esquadrões). */
export const ARENA_W = 6;
export const ARENA_H = 8;

export const ARENAS: Record<string, ArenaDef> = {
  "campo-aberto": { id: "campo-aberto", name: "Campo Aberto", w: ARENA_W, h: ARENA_H, walls: [] },
  pilares: {
    id: "pilares",
    name: "Pilares",
    w: ARENA_W,
    h: ARENA_H,
    walls: [
      { x: 2, y: 3 },
      { x: 3, y: 4 },
    ],
  },
  estilhacos: {
    id: "estilhacos",
    name: "Estilhaços",
    w: ARENA_W,
    h: ARENA_H,
    walls: [
      { x: 0, y: 3 },
      { x: 5, y: 4 },
      { x: 3, y: 3 },
      { x: 2, y: 4 },
    ],
  },
  corredor: {
    id: "corredor",
    name: "Corredor",
    w: ARENA_W,
    h: ARENA_H,
    walls: [
      { x: 1, y: 3 },
      { x: 1, y: 4 },
      { x: 4, y: 3 },
      { x: 4, y: 4 },
    ],
  },
};

export const ARENA_IDS = Object.keys(ARENAS);

/** A arena padrão do duelo. */
export const DEFAULT_ARENA = "campo-aberto";
