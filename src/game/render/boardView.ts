import { create } from "zustand";

/**
 * A vista do tabuleiro: o quanto o jogador aproximou (pinça, roda do mouse) e para onde arrastou.
 * `zoom` 1 é o enquadramento da luta inteira; `panX`/`panZ` deslocam o centro da vista no chão, em
 * casas. `ease`: a câmera desliza até a vista (o botão de voltar ao campo inteiro), em vez de pular.
 */
export interface BoardView {
  zoom: number;
  panX: number;
  panZ: number;
  ease: boolean;
}

export const useBoardView = create<BoardView>(() => ({ zoom: 1, panX: 0, panZ: 0, ease: false }));

/** Abaixo disto conta como sem zoom: a vista volta ao centro e o botão de voltar some. */
export const ZOOM_EPS = 0.02;

/** Até onde dá para aproximar: num campo de 10 casas, 2×; nos pequenos, 1,5×. */
export const maxZoom = (boardW: number) => Math.max(1.5, boardW / 5);

export const isZoomed = (v: Pick<BoardView, "zoom">) => v.zoom > 1 + ZOOM_EPS;

/** Volta ao campo inteiro (deslizando, por padrão). */
export const resetBoardView = (ease = true) => useBoardView.setState({ zoom: 1, panX: 0, panZ: 0, ease });

/**
 * Faixa de deslocamento num eixo. `w0`/`w1`: as bordas da janela no chão com a vista centrada;
 * `half`: meia largura do tabuleiro (com folga). Janela menor que o tabuleiro: ela não sai dele.
 * Janela maior: o tabuleiro não sai dela.
 */
export function panRange(w0: number, w1: number, half: number): [number, number] {
  const lo = -half - w0;
  const hi = half - w1;
  return lo <= hi ? [lo, hi] : [hi, lo];
}

export const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

/**
 * Quanto a vista anda sozinha com o dedo perto da borda (arrastando herói ou mirando), de −1 a 1:
 * zero fora da faixa `band`, cheio colado na borda.
 */
export function edgePush(v: number, lo: number, hi: number, band: number): number {
  if (v < lo + band) return -Math.min(1, (lo + band - v) / band);
  if (v > hi - band) return Math.min(1, (v - (hi - band)) / band);
  return 0;
}
