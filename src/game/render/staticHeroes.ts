import type { HeroId } from "../data/heroes";

/**
 * Heróis com modelo final pronto (feito fora do jogo e reduzido por `scripts/reduce-hero.mjs`):
 * entram como estão, parados, sem esqueleto nem receita. Cada um tem duas versões do mesmo
 * original: `close` para a ficha, o zoom e o Observatório, e `board` para o tabuleiro e o início,
 * onde a peça aparece pequena.
 */
export interface StaticHeroModel {
  close: string;
  board: string;
  /** Altura total da peça (m), do chão ao ponto mais alto; o modelo é escalado para ela. */
  height: number;
  /** Altura dos olhos (m) depois da escala, para enquadrar o rosto. */
  eyeY: number;
}

export const STATIC_HEROES: Partial<Record<HeroId, StaticHeroModel>> = {
  // Agachada, com a cauda por cima: a ponta do ferrão é o ponto mais alto.
  escorpiao: { close: "escorpiao-perto.glb", board: "escorpiao-tabuleiro.glb", height: 1.7, eyeY: 1.05 },
};

/** Qual versão do modelo a cena pede. */
export type HeroDetail = "close" | "board";

const HOSTED: Record<string, string> = JSON.parse(import.meta.env.VITE_MODEL_URLS ?? "{}");

/** Onde está o arquivo: `public/models/heroes/`, ou a URL que o build passar em `VITE_MODEL_URLS`. */
export const staticModelUrl = (file: string): string => HOSTED[file] ?? `${import.meta.env.BASE_URL}models/heroes/${file}`;
