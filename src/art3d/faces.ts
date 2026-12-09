import * as THREE from "three";
import type { Painter } from "./hero3d";

/**
 * Pintura do rosto na textura da pele do pacote: a roupa de baixo cinza vira pele, a pele ganha um
 * tom, e por cima vêm sombra, delineado, boca, blush e sardas. As posições são em coordenadas da
 * textura (u → x, v → y); o corpo feminino e o masculino usam quase o mesmo mapa.
 */

export interface FaceLayout {
  /** Centro de cada olho (u, v) e o lado de fora (−1 à direita do personagem, +1 à esquerda). */
  eyes: [u: number, v: number, out: number][];
  mouth: [u: number, v: number];
  cheeks: [u: number, v: number][];
}

export const FEMALE_FACE: FaceLayout = {
  eyes: [
    [0.1312, 0.175, -1],
    [0.238, 0.175, 1],
  ],
  mouth: [0.1848, 0.2638],
  cheeks: [
    [0.106, 0.218],
    [0.263, 0.218],
  ],
};

export const MALE_FACE: FaceLayout = {
  eyes: [
    [0.1405, 0.1665, -1],
    [0.2318, 0.1665, 1],
  ],
  mouth: [0.186, 0.2635],
  cheeks: [
    [0.118, 0.217],
    [0.254, 0.217],
  ],
};

export interface FaceSpec {
  /** Luz por cima da pele inteira (modo "screen"): clareia e dá o tom. */
  glow?: { rgb: string; alpha: number };
  /** Ou escurece (modo "multiply"): pele morena, bronzeada. */
  tan?: { rgb: string; alpha: number };
  shadow?: { rgb: string; alpha: number; deep?: string };
  liner?: { rgb: string; alpha: number; width: number; /** Gatinho (0 = sem). */ wing: number };
  lips?: { rgb: string; alpha: number; /** Só tinge (homens) ou tinge e escurece. */ tint?: number };
  blush?: { rgb: string; alpha: number };
  /** Sardas no nariz e nas bochechas. */
  freckles?: { rgb: string; alpha: number; count: number };
  /** Tira a sombra de barba do pacote (queixo, buço, mandíbula): 0–1. */
  shave?: number;
  /** Pintura de guerra, tatuagem: por último, por cima de tudo. */
  extra?: Painter;
}

/** Mancha macia (elipse com borda esfumada). */
export function blob(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rgb: string, alpha: number) {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, `rgba(${rgb},${alpha})`);
  grad.addColorStop(0.55, `rgba(${rgb},${alpha * 0.65})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * A roupa de baixo pintada na pele do pacote (cinza) vira pele: nada dela aparece num decote, numa
 * fenda ou num ombro de fora. A borda da roupa (pixels meio cinza, meio pele) entra também.
 */
export function cleanUnderwear(g: CanvasRenderingContext2D, w: number, h: number) {
  const image = g.getImageData(0, 0, w, h);
  const px = image.data;
  let r = 0;
  let gr = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 16) {
    const max = Math.max(px[i]!, px[i + 1]!, px[i + 2]!);
    const min = Math.min(px[i]!, px[i + 1]!, px[i + 2]!);
    if (max - min > 40) {
      r += px[i]!;
      gr += px[i + 1]!;
      b += px[i + 2]!;
      n++;
    }
  }
  r /= n;
  gr /= n;
  b /= n;
  let mask = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    const i = k * 4;
    const max = Math.max(px[i]!, px[i + 1]!, px[i + 2]!);
    const min = Math.min(px[i]!, px[i + 1]!, px[i + 2]!);
    if (max - min < 24 && max > 90) mask[k] = 1;
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = mask.slice();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (!mask[k] && (mask[k - 1] || mask[k + 1] || mask[k - w] || mask[k + w])) next[k] = 1;
      }
    }
    mask = next;
  }
  for (let k = 0; k < w * h; k++) {
    if (!mask[k]) continue;
    px[k * 4] = r;
    px[k * 4 + 1] = gr;
    px[k * 4 + 2] = b;
  }
  g.putImageData(image, 0, 0);
}

/** Pseudoaleatório determinístico (as sardas ficam sempre no mesmo lugar). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function facePainter(layout: FaceLayout, spec: FaceSpec): Painter {
  return (g, w, h) => {
    cleanUnderwear(g, w, h);
    if (spec.shave) {
      // A cor da pele na bochecha cobre a barba (sem tocar nos lábios).
      const [cu, cv] = layout.cheeks[0]!;
      const px = g.getImageData(Math.round(cu * w) - 4, Math.round(cv * h) - 4, 9, 9).data;
      let r = 0;
      let gg = 0;
      let b = 0;
      for (let i = 0; i < px.length; i += 4) {
        r += px[i]!;
        gg += px[i + 1]!;
        b += px[i + 2]!;
      }
      const rgb = `${Math.round(r / 81)},${Math.round(gg / 81)},${Math.round(b / 81)}`;
      const [mu, mv] = layout.mouth;
      const a = spec.shave;
      blob(g, mu * w, (mv + 0.036) * h, 0.06 * w, 0.03 * h, rgb, a);
      for (const s of [-1, 1]) blob(g, (mu + s * 0.055) * w, (mv + 0.012) * h, 0.03 * w, 0.035 * h, rgb, a * 0.9);
      blob(g, mu * w, (mv - 0.017) * h, 0.04 * w, 0.008 * h, rgb, a * 0.9);
    }
    if (spec.glow) {
      g.save();
      g.globalCompositeOperation = "screen";
      g.fillStyle = `rgba(${spec.glow.rgb},${spec.glow.alpha})`;
      g.fillRect(0, 0, w, h);
      g.restore();
    }
    if (spec.tan) {
      g.save();
      g.globalCompositeOperation = "multiply";
      g.fillStyle = `rgba(${spec.tan.rgb},${spec.tan.alpha})`;
      g.fillRect(0, 0, w, h);
      g.restore();
    }
    for (const [u, v, s] of layout.eyes) {
      if (spec.shadow) {
        blob(g, (u + s * 0.003) * w, (v - 0.012) * h, 0.031 * w, 0.017 * h, spec.shadow.rgb, spec.shadow.alpha);
        if (spec.shadow.deep) blob(g, (u + s * 0.024) * w, (v - 0.008) * h, 0.012 * w, 0.008 * h, spec.shadow.deep, spec.shadow.alpha * 0.75);
      }
      if (spec.liner) {
        const { rgb, alpha, width, wing } = spec.liner;
        g.strokeStyle = `rgba(${rgb},${alpha})`;
        g.lineWidth = width * w;
        g.lineCap = "round";
        g.beginPath();
        g.ellipse(u * w, (v + 0.002) * h, 0.021 * w, 0.0125 * h, 0, Math.PI + 0.12, Math.PI * 2 - 0.12);
        g.stroke();
        if (wing > 0) {
          const end = s < 0 ? Math.PI + 0.12 : Math.PI * 2 - 0.12;
          const ex = u + 0.021 * Math.cos(end);
          const ey = v + 0.002 + 0.0125 * Math.sin(end);
          g.fillStyle = `rgba(${rgb},${alpha})`;
          g.beginPath();
          g.moveTo(ex * w, (ey - 0.0035 * wing) * h);
          g.quadraticCurveTo((ex + s * 0.007 * wing) * w, (ey - 0.002 * wing) * h, (ex + s * 0.013 * wing) * w, (ey - 0.009 * wing) * h);
          g.quadraticCurveTo((ex + s * 0.006 * wing) * w, (ey + 0.001) * h, (ex - s * 0.002) * w, (ey + 0.002) * h);
          g.closePath();
          g.fill();
        }
      }
    }
    const [mu, mv] = layout.mouth;
    if (spec.lips) {
      g.save();
      g.globalCompositeOperation = "color";
      blob(g, mu * w, mv * h, 0.032 * w, 0.0135 * h, spec.lips.rgb, spec.lips.alpha);
      g.restore();
      if (spec.lips.tint !== 0) {
        g.save();
        g.globalCompositeOperation = "multiply";
        blob(g, mu * w, mv * h, 0.028 * w, 0.0115 * h, spec.lips.rgb, (spec.lips.tint ?? 0.5) * spec.lips.alpha);
        g.restore();
      }
    }
    if (spec.blush) for (const [u, v] of layout.cheeks) blob(g, u * w, v * h, 0.03 * w, 0.02 * h, spec.blush.rgb, spec.blush.alpha);
    if (spec.freckles) {
      const rand = rng(7);
      g.fillStyle = `rgba(${spec.freckles.rgb},${spec.freckles.alpha})`;
      for (let k = 0; k < spec.freckles.count; k++) {
        // Ponte do nariz e maçãs do rosto: uma faixa que passa por baixo dos olhos.
        const t = rand();
        const [u0, v0] = layout.cheeks[0]!;
        const [u1] = layout.cheeks[1]!;
        const u = u0 + (u1 - u0) * t + (rand() - 0.5) * 0.02;
        const v = v0 - 0.012 + (rand() - 0.5) * 0.022 - 0.008 * Math.sin(t * Math.PI);
        g.beginPath();
        g.arc(u * w, v * h, (0.0012 + rand() * 0.0012) * w, 0, Math.PI * 2);
        g.fill();
      }
    }
    spec.extra?.(g, w, h);
  };
}

export interface IrisSpec {
  /** Do centro para a borda. */
  light: string;
  mid: string;
  dark: string;
  rim: string;
  /** Raio da íris na textura do olho (0,106 é o da Cassiopeia). */
  r?: number;
  /** Fenda vertical (olho de felino) em vez de pupila redonda. */
  slit?: boolean;
}

/** Íris por cima da castanha do pacote, com pupila e dois brilhos. */
export function irisPainter(spec: IrisSpec): Painter {
  return (g, w, h) => {
    const x = 0.498 * w;
    const y = 0.494 * h;
    const r = (spec.r ?? 0.106) * w;
    const grad = g.createRadialGradient(x, y + r * 0.2, r * 0.15, x, y, r);
    grad.addColorStop(0, spec.light);
    grad.addColorStop(0.4, spec.mid);
    grad.addColorStop(0.85, spec.dark);
    grad.addColorStop(1, spec.rim);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#120a1c";
    g.beginPath();
    if (spec.slit) g.ellipse(x, y, r * 0.14, r * 0.62, 0, 0, Math.PI * 2);
    else g.arc(x, y, r * 0.36, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(x - r * 0.32, y - r * 0.34, r * 0.17, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.7;
    g.beginPath();
    g.arc(x + r * 0.3, y + r * 0.32, r * 0.08, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  };
}

/**
 * Cílios escuros e marcados: a malha "Eyebrows" do pacote tem sobrancelhas e cílios juntos, no mesmo
 * material do cabelo; os triângulos abaixo de `lashY` (os cílios) vão para um segundo material.
 */
export function darkLashes(rig: THREE.Object3D, lashY: number, color: THREE.ColorRepresentation) {
  const mesh = rig.getObjectByName("Eyebrows") as THREE.SkinnedMesh | undefined;
  if (!mesh?.geometry.index) return;
  const g = mesh.geometry.clone();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const index = g.index!.array;
  const brow: number[] = [];
  const lash: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t]!, index[t + 1]!, index[t + 2]!];
    (tri.every((i) => pos.getY(i) < lashY) ? lash : brow).push(...tri);
  }
  g.setIndex([...brow, ...lash]);
  g.clearGroups();
  g.addGroup(0, brow.length, 0);
  g.addGroup(brow.length, lash.length, 1);
  mesh.geometry = g;
  mesh.material = [mesh.material as THREE.Material, new THREE.MeshStandardMaterial({ color, roughness: 0.5 })];
}
