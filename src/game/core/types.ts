export type Rarity = 3 | 4 | 5 | 6;
export type HeroClass = "guardiao" | "lamina" | "arqueiro" | "mistico" | "curandeiro";
export type Family = "boreal" | "austral" | "zodiaco";

export interface Pos {
  x: number;
  y: number;
}

/** Direções no sentido horário, com y crescendo para baixo (para o lado do jogador). */
export type Dir = 0 | 1 | 2 | 3;
export const UP: Dir = 0;
export const RIGHT: Dir = 1;
export const DOWN: Dir = 2;
export const LEFT: Dir = 3;
export const DIRS: readonly Dir[] = [UP, RIGHT, DOWN, LEFT];
export const DIR_VEC: Record<Dir, Pos> = {
  0: { x: 0, y: -1 },
  1: { x: 1, y: 0 },
  2: { x: 0, y: 1 },
  3: { x: -1, y: 0 },
};
