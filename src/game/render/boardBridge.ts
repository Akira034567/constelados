/**
 * Ponte entre a interface HTML e o tabuleiro 3D: converte um ponto da tela em casas (contínuo), com a
 * câmera atual. Preenchida pela cena enquanto o tabuleiro está montado.
 */
export const boardBridge: { screenToBoard?: (clientX: number, clientY: number) => { x: number; y: number } | null } = {};

/** O ponto da tela está sobre o HUD (barra, painel, botões)? Soltar a mira ali desiste do tiro. */
export function isOverHud(clientX: number, clientY: number): boolean {
  const el = typeof document === "undefined" ? null : document.elementFromPoint(clientX, clientY);
  return !!el?.closest(".interactive");
}
