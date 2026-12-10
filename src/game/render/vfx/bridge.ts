import type * as THREE from "three";

/**
 * Ponte entre as peças do tabuleiro e os efeitos: onde cada peça está desenhada agora (com o pulinho,
 * a investida e o empurrão), e os pedidos de tremer a câmera.
 */
export const vfxBridge = {
  /** Posição desenhada de cada peça (o mesmo vetor do grupo 3D, atualizado a cada quadro). */
  units: new Map<string, THREE.Vector3>(),
  /** Força do tremor da câmera; os efeitos somam e ela decai sozinha. */
  shake: 0,
};
