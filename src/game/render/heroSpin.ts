/**
 * Giro e zoom da miniatura na ficha do herói: a interface escreve, a cena 3D lê a cada quadro. Mora
 * num módulo sem three para a tela não puxar o 3D para o pacote principal.
 *
 * - `zoom`: 1 é o corpo inteiro; até `MAX_HERO_ZOOM` a câmera chega no rosto.
 * - `freeCenter`: onde fica o meio da área livre acima da ficha, em fração da altura da tela (a
 *   cena centraliza o rosto ali quando aproxima).
 * - `pinching`: pinça em andamento (a câmera segue o dedo mais de perto).
 * - `faceFront`: a miniatura está se virando de frente (ao sair do corpo inteiro para o zoom, para
 *   não aproximar das costas); girar com o dedo cancela.
 */
export const heroSpin = { angle: 0, velocity: 0, dragging: false, zoom: 1, freeCenter: 0.26, pinching: false, faceFront: false };

export const MAX_HERO_ZOOM = 3;

export const clampHeroZoom = (z: number) => Math.min(MAX_HERO_ZOOM, Math.max(1, z));
