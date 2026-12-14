import { afterEach, describe, expect, it } from "vitest";
import { clamp, edgePush, isZoomed, maxZoom, panRange, resetBoardView, useBoardView } from "./boardView";

describe("vista do tabuleiro (zoom e arrasto)", () => {
  afterEach(() => resetBoardView(false));

  it("aproxima até 2× no 10×10 e 1,5× nos campos pequenos", () => {
    expect(maxZoom(10)).toBe(2);
    expect(maxZoom(5)).toBe(1.5);
    expect(maxZoom(7)).toBe(1.5);
  });

  it("janela menor que o tabuleiro não sai dele", () => {
    // Janela de −2 a 2 num tabuleiro de meia largura 5: anda de −3 a 3.
    expect(panRange(-2, 2, 5)).toEqual([-3, 3]);
    expect(clamp(9, panRange(-2, 2, 5))).toBe(3);
    expect(clamp(-9, panRange(-2, 2, 5))).toBe(-3);
  });

  it("janela maior que o tabuleiro não deixa ele sair dela", () => {
    // Janela de −8 a 8, tabuleiro de −5 a 5: anda no máximo 3 para cada lado.
    expect(panRange(-8, 8, 5)).toEqual([-3, 3]);
    // Janela exatamente do tamanho: não anda.
    expect(panRange(-5, 5, 5)).toEqual([0, 0]);
  });

  it("a vista só anda sozinha com o dedo na faixa da borda", () => {
    expect(edgePush(200, 0, 400, 50)).toBe(0);
    expect(edgePush(0, 0, 400, 50)).toBe(-1);
    expect(edgePush(25, 0, 400, 50)).toBeCloseTo(-0.5);
    expect(edgePush(390, 0, 400, 50)).toBeCloseTo(0.8);
    expect(edgePush(500, 0, 400, 50)).toBe(1);
  });

  it("voltar ao campo inteiro zera zoom e deslocamento", () => {
    useBoardView.setState({ zoom: 1.8, panX: 2, panZ: -1, ease: false });
    expect(isZoomed(useBoardView.getState())).toBe(true);
    resetBoardView();
    expect(useBoardView.getState()).toMatchObject({ zoom: 1, panX: 0, panZ: 0, ease: true });
    expect(isZoomed(useBoardView.getState())).toBe(false);
  });
});
