import type * as THREE from "three";

/** Um ponto onde há efeito tocando: a plaquinha de vida que o cobrir na tela esmaece até `until`. */
export interface HotZone {
  x: number;
  y: number;
  z: number;
  /** Raio no mundo. */
  r: number;
  until: number;
  /** Peça dona do ponto (quem ataca): a própria plaquinha não esmaece por ele. */
  owner?: string;
}

/**
 * Ponte entre as peças do tabuleiro e os efeitos: onde cada peça está desenhada agora (com o pulinho,
 * a investida e o empurrão), os pedidos de tremer a câmera e onde os efeitos estão tocando (para as
 * plaquinhas de vida, que são HTML por cima da cena, não taparem o golpe).
 */
export const vfxBridge = {
  /** Posição desenhada de cada peça (o mesmo vetor do grupo 3D, atualizado a cada quadro). */
  units: new Map<string, THREE.Vector3>(),
  /** Força do tremor da câmera; os efeitos somam e ela decai sozinha. */
  shake: 0,
  /** Pontos com efeito tocando agora. */
  hot: [] as HotZone[],
  /** Escurecimento da ultimate (0 a ~0,45): as plaquinhas esmaecem junto. */
  dim: 0,
};
