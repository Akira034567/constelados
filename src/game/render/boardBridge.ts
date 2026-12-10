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
} = { insets: { top: 120, bottom: 260 } };

/** O ponto da tela está sobre o HUD (barra, painel, botões)? Soltar a mira ali desiste do tiro. */
export function isOverHud(clientX: number, clientY: number): boolean {
  const el = typeof document === "undefined" ? null : document.elementFromPoint(clientX, clientY);
  return !!el?.closest(".interactive");
}
