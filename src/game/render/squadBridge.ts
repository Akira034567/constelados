/**
 * O vão livre do Esquadrão, entre o painel da Formação e a bandeja dos heróis (px a partir do topo
 * do canvas), medido pela tela. A cena encaixa o time 3D nele, então nenhum boneco fica atrás da
 * bandeja. `null` fora do Esquadrão.
 */
export const squadBridge: { gap: { top: number; bottom: number } | null } = { gap: null };
