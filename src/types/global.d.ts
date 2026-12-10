import type { Pos } from "../game/core/types";

declare global {
  interface Window {
    /** Ponte para os testes e2e: posição das casas na tela e acesso ao estado da batalha. */
    __constelados?: {
      cellToScreen?(x: number, y: number): Pos;
      battle?: typeof import("../store/battle");
      core?: typeof import("../game/core/battle");
      meta?: typeof import("../store/meta");
      nav?: typeof import("../app/nav").useNav;
      /** Só no dev: encena um resultado do Observatório e congela o relógio (screenshots da cinemática). */
      summon?: Record<string, unknown>;
    };
  }
}
