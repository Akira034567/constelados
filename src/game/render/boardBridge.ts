/**
 * Ponte entre a interface HTML e o tabuleiro 3D: converte um ponto da tela em casas (contínuo), com a
 * câmera atual. Preenchida pela cena enquanto o tabuleiro está montado.
 *
 * `insets`: quanto a interface cobre em cima e embaixo (px, a partir das bordas do canvas). A câmera
 * enquadra o tabuleiro no vão livre entre as duas, então nenhuma casa fica atrás do HUD.
 */
export const boardBridge: {
  screenToBoard?: (clientX: number, clientY: number) => { x: number; y: number } | null;
  insets: { top: number; bottom: number };
  /**
   * Vez do Eclipse, com zoom: a câmera vai até estas casas (quem ataca e o que ele acerta). `null`
   * devolve a vista do jogador. Diz se a câmera andou (para dar tempo de ela chegar antes do golpe).
   */
  follow?: (cells: { x: number; y: number }[] | null) => boolean;
  /** Com zoom, leva a vista até estas casas e deixa lá (toque no chip da intenção). */
  focus?: (cells: { x: number; y: number }[]) => void;
  /** Closes passageiros marcados pela luta (o golpe final), em horas do relógio da batalha. */
  cues: CameraCue[];
} = { insets: { top: 120, bottom: 260 }, cues: [] };

/**
 * Um close passageiro: a câmera chega mais perto de uma peça e volta, sem mexer na vista do jogador.
 * Sobe em `rise`, fica `hold` e desce em `fall` (ms do relógio da batalha, a partir de `at`); `zoom`
 * multiplica o zoom de agora e `pull` é quanto o centro da vista anda até a peça (0 a 1).
 */
export interface CameraCue {
  at: number;
  rise: number;
  hold: number;
  fall: number;
  x: number;
  y: number;
  size: number;
  zoom: number;
  pull: number;
}

/** O ponto da tela está sobre o HUD (barra, painel, botões)? Soltar a mira ali desiste do tiro. */
export function isOverHud(clientX: number, clientY: number): boolean {
  const el = typeof document === "undefined" ? null : document.elementFromPoint(clientX, clientY);
  return !!el?.closest(".interactive");
}
