import * as THREE from "three";

/** Rampa de 3 faixas do toon shader: sombra, meio-tom e luz, sem degradê. */
const gradientMap = (() => {
  const texture = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
})();

const toonCache = new Map<string, THREE.MeshToonMaterial>();
const glowCache = new Map<string, THREE.MeshBasicMaterial>();

/** Material toon compartilhado por cor (as miniaturas reaproveitam tudo). */
export function toon(color: string): THREE.MeshToonMaterial {
  let material = toonCache.get(color);
  if (!material) {
    material = new THREE.MeshToonMaterial({ color, gradientMap });
    toonCache.set(color, material);
  }
  return material;
}

/**
 * Brilho para o bloom: cor acima de 1 e sem tone mapping. Só estrelas, olhos e habilidades usam,
 * para o bloom não lavar a cena inteira.
 */
export function glow(color: string, intensity = 2.2): THREE.MeshBasicMaterial {
  const cacheKey = `${color}:${intensity}`;
  let material = glowCache.get(cacheKey);
  if (!material) {
    material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false });
    glowCache.set(cacheKey, material);
  }
  return material;
}

/** Geometrias low-poly compartilhadas. */
export const GEO = {
  pedestal: new THREE.CylinderGeometry(0.42, 0.47, 0.14, 6),
  pedestalRim: new THREE.CylinderGeometry(0.44, 0.44, 0.03, 6),
  robe: new THREE.CylinderGeometry(0.16, 0.3, 0.6, 6),
  chest: new THREE.CylinderGeometry(0.2, 0.16, 0.2, 6),
  belt: new THREE.TorusGeometry(0.2, 0.035, 3, 6),
  head: new THREE.IcosahedronGeometry(0.16, 0),
  eye: new THREE.BoxGeometry(0.035, 0.05, 0.02),
  cone: new THREE.ConeGeometry(1, 1, 4),
  cone6: new THREE.ConeGeometry(1, 1, 6),
  orb: new THREE.OctahedronGeometry(1, 0),
  ball: new THREE.IcosahedronGeometry(1, 0),
  shield: new THREE.CylinderGeometry(0.2, 0.2, 0.05, 6),
  staff: new THREE.CylinderGeometry(0.022, 0.022, 0.95, 5),
  bow: new THREE.TorusGeometry(0.3, 0.025, 3, 10, Math.PI),
  wing: new THREE.BoxGeometry(0.05, 0.34, 0.46),
  box: new THREE.BoxGeometry(1, 1, 1),
  tile: new THREE.BoxGeometry(0.94, 0.16, 0.94),
  plane: new THREE.PlaneGeometry(1, 1),
  ring: new THREE.RingGeometry(0.34, 0.42, 6),
  disc: new THREE.CircleGeometry(1, 24),
  sphere: new THREE.SphereGeometry(1, 12, 8),
  torus: new THREE.TorusGeometry(1, 0.08, 4, 24),
  line: new THREE.CylinderGeometry(1, 1, 1, 4),
};

/** Textura listrada das casas em perigo: o padrão comunica sem depender só do vermelho. */
export const dangerTexture = (() => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(255, 70, 100, 0.35)";
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = "rgba(255, 120, 140, 0.95)";
  ctx.lineWidth = 7;
  for (let i = -64; i < 128; i += 18) {
    ctx.beginPath();
    ctx.moveTo(i, 64);
    ctx.lineTo(i + 64, 0);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();
