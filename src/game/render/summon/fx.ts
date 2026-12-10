import * as THREE from "three";
import type { Rarity } from "../../core/types";

/** Peças visuais compartilhadas pela cinemática do Observatório. */

/** Onde a constelação se desenha no céu (e de onde o herói desce). */
export const SKY = new THREE.Vector3(0, 4.4, -1.4);
/** Tamanho da constelação desenhada (a maior dimensão dela, em unidades do mundo). */
export const SKY_SIZE = 2.3;

/** Cor da raridade no céu: azul-gelo, violeta, ouro e (na ★6) holográfico. */
export const OMEN_COLOR: Record<Rarity, string> = { 3: "#9fd2ff", 4: "#b794ff", 5: "#ffcf5e", 6: "#ff9de2" };

function canvasTexture(size: number, paint: (g: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Brilho redondo e macio (halo das estrelas, faíscas). */
export const SOFT_DOT = canvasTexture(64, (g, s) => {
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.7)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
});

/** Cruz de quatro raios (o brilho de lente das estrelas grandes). */
export const STAR_CROSS = canvasTexture(128, (g, s) => {
  const c = s / 2;
  for (const [w, h] of [
    [s, 3],
    [3, s],
  ]) {
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(c - w! / 2, c - h! / 2, w!, h!);
  }
  const core = g.createRadialGradient(c, c, 0, c, c, s * 0.16);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = core;
  g.fillRect(0, 0, s, s);
});

/** Anel macio (onda de choque): fino, com bordas esfumadas e um rastro por dentro. */
export const SOFT_RING = canvasTexture(256, (g, s) => {
  const c = s / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.05)");
  grad.addColorStop(0.86, "rgba(255,255,255,0.35)");
  grad.addColorStop(0.93, "rgba(255,255,255,1)");
  grad.addColorStop(0.97, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
});

/** Rastro da estrela cadente: transparente na cauda, opaco na cabeça. */
export const TRAIL = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 16;
  const g = canvas.getContext("2d")!;
  const along = g.createLinearGradient(0, 0, 128, 0);
  along.addColorStop(0, "rgba(255,255,255,0)");
  along.addColorStop(0.75, "rgba(255,255,255,0.55)");
  along.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = along;
  g.fillRect(0, 0, 128, 16);
  // Afina nas bordas.
  g.globalCompositeOperation = "destination-in";
  const across = g.createLinearGradient(0, 0, 0, 16);
  across.addColorStop(0, "rgba(0,0,0,0)");
  across.addColorStop(0.5, "rgba(0,0,0,1)");
  across.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = across;
  g.fillRect(0, 0, 128, 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

/** Plano com a âncora na ponta direita (a cabeça da estrela); o resto fica para trás. */
export const TRAIL_GEO = new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0);
export const QUAD = new THREE.PlaneGeometry(1, 1);

/** Material aditivo com cor acima de 1 (o bloom pega, quando ligado). */
export function additive(map: THREE.Texture | null, color: THREE.ColorRepresentation, intensity = 1.6): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    color: new THREE.Color(color).multiplyScalar(intensity),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0 → 1 dentro de [a, b]. */
export const span = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp01((t - a) / (b - a)));
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** Mola amortecida: passa um pouco de 1 e volta. */
export const springOut = (x: number) => (x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(9 * x));
