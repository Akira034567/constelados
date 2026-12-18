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
  /** Soco da câmera no impacto da ultimate: aproxima um pouco e volta (fração do zoom; decai sozinho). */
  punch: 0,
  /**
   * Recuo de quem leva o golpe da ultimate: a peça é jogada para trás na direção `dx, dz` (no chão,
   * em casas) e volta com mola. Horas da batalha.
   */
  kicks: new Map<string, Kick>(),
};

/**
 * A preparação da ultimate (horas da batalha): do evento `ult` até o golpe sair. O cut-in, a
 * constelação e a energia sendo sugada cabem aqui; a liberação vem `ULT_RELEASE_MS` antes do golpe.
 */
export const ULT_WINDUP_MS = 820;
export const ULT_RELEASE_MS = 200;

/** O salto da ultimate (Leão, Escorpião): quanto dura e a altura do arco para a distância (casas). */
export const ULT_LEAP_MS = 280;
export const leapLift = (t: number, dist: number) => Math.sin(Math.PI * t) * (0.5 + 0.16 * dist);

export interface Kick {
  at: number;
  dx: number;
  dz: number;
  power: number;
}

/** Quanto a peça está deslocada pelo recuo agora (0 a 1 da força): sai num estalo e volta com mola. */
export function kickAmount(kick: Kick, now: number): number {
  const t = (now - kick.at) / 420;
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.12) return Math.sin((t / 0.12) * (Math.PI / 2));
  const back = (t - 0.12) / 0.88;
  return Math.cos(back * Math.PI * 1.5) * (1 - back) ** 2;
}
