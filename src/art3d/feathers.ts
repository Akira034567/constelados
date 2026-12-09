import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { random, skin, skinned, type Bones, type Weights } from "./garments";

/**
 * Penas esculpidas: lâminas em ponta com a nervura no meio (a raque), um pouco curvas, com cor da
 * raiz à ponta. Servem para capas de penas, golas, asas e penachos. Cada pena é rígida e vai com os
 * pesos do ponto onde nasce.
 */

export interface FeatherColors {
  root: string;
  tip: string;
  /** Brilho na ponta (iridescência do corvo, branco do cisne). */
  edge?: string;
}

/**
 * Pena com a raiz na origem, a ponta em +y (comprimento `length`) e a face de fora em +z. `curl`
 * dobra a pena para trás (−z) na ponta; `notch` faz o recorte em V na ponta.
 */
export function featherGeometry(length: number, width: number, colors: FeatherColors, o: { curl?: number; notch?: number; thick?: number; asym?: number } = {}): THREE.BufferGeometry {
  const NU = 6;
  const NV = 12;
  const thick = o.thick ?? Math.max(0.002, width * 0.06);
  const curl = o.curl ?? 0.15;
  const asym = o.asym ?? 0;
  const position: number[] = [];
  const color: number[] = [];
  const root = new THREE.Color(colors.root);
  const tip = new THREE.Color(colors.tip);
  const edge = new THREE.Color(colors.edge ?? colors.tip);
  const index: number[] = [];
  const point = (u: number, v: number, side: number) => {
    // Contorno: estreita na raiz, larga no meio, ponta arredondada (ou em V).
    const half = (width / 2) * Math.pow(Math.sin(Math.min(1, v * 1.08) * Math.PI * 0.92), 0.7) * (0.35 + 0.65 * Math.min(1, v * 3));
    const a = 2 * u - 1;
    const notch = (o.notch ?? 0) * Math.abs(a) * v ** 4;
    const x = a * half * (1 + asym * a);
    const y = v * length - notch * length * 0.2;
    // Raque no meio, bordas um pouco para trás; a pena dobra na ponta.
    const z = 0.25 * thick * (1 - a * a) * side - 0.18 * width * a * a - curl * length * v * v;
    return new THREE.Vector3(x, y, z + side * thick * 0.5);
  };
  for (const side of [1, -1]) {
    const start = position.length / 3;
    for (let j = 0; j <= NV; j++) {
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const v = j / NV;
        const p = point(u, v, side);
        position.push(p.x, p.y, p.z);
        const a = Math.abs(2 * u - 1);
        const c = root.clone().lerp(tip, Math.pow(v, 0.8)).lerp(edge, 0.5 * a * v);
        color.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = start + j * (NU + 1) + i;
        const b = a + 1;
        const d = a + NU + 1;
        const e = d + 1;
        if (side > 0) index.push(a, b, d, b, e, d);
        else index.push(a, d, b, b, d, e);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function featherMaterial(o: { roughness?: number; sheen?: string; metal?: number } = {}): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: o.roughness ?? 0.5,
    metalness: o.metal ?? 0,
    sheen: 0.8,
    sheenColor: new THREE.Color(o.sheen ?? "#ffffff"),
    sheenRoughness: 0.35,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
  });
}

/** Uma pena posta: raiz em `at`, ponta para `down` (ao longo da superfície), face para `out`. */
export interface FeatherPlacement {
  at: THREE.Vector3;
  down: THREE.Vector3;
  out: THREE.Vector3;
  length: number;
  width: number;
  w: Weights;
  colors: FeatherColors;
  curl?: number;
  notch?: number;
  /** Giro em volta de `out` (rad). */
  twist?: number;
}

/** As penas postas, juntas numa geometria só (no espaço em que foram postas). */
export function mergeFeathers(feathers: Omit<FeatherPlacement, "w">[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  for (const f of feathers) {
    const g = featherGeometry(f.length, f.width, f.colors, { curl: f.curl, notch: f.notch });
    const y = f.down.clone().normalize();
    const z = f.out.clone().addScaledVector(y, -f.out.dot(y)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    m.makeBasis(x, y, z);
    if (f.twist) m.multiply(new THREE.Matrix4().makeRotationZ(f.twist));
    m.setPosition(f.at);
    g.applyMatrix4(m);
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

/** Junta as penas numa malha só, presa ao esqueleto pelos pesos de cada raiz. */
export function featherMesh(bones: Bones, feathers: FeatherPlacement[], material: THREE.Material, name: string): THREE.SkinnedMesh {
  const merged = mergeFeathers(feathers);
  const weights: Weights[] = [];
  const per = merged.attributes.position!.count / Math.max(1, feathers.length);
  for (const f of feathers) for (let k = 0; k < per; k++) weights.push(f.w);
  skin(merged, bones, weights);
  return skinned(merged, material, bones, name);
}

/**
 * Penas em fileiras sobre uma peça em grade (capa, saia): cada linha da grade escolhida ganha uma
 * fileira desencontrada da anterior; as de cima cobrem a raiz das de baixo (como num pássaro).
 */
export function featherRows(
  grid: { points: THREE.Vector3[][]; normals: THREE.Vector3[][]; weights: Weights[][] },
  o: { every: number; spacing: number; length: number; width: number; colors: (row: number, k: number) => FeatherColors; lift?: number; seed?: number; from?: number },
): FeatherPlacement[] {
  const rnd = random(o.seed ?? 4);
  const out: FeatherPlacement[] = [];
  const rows = grid.points.length;
  const courses = Math.ceil((rows - (o.from ?? 0)) / o.every);
  let r = 0;
  for (let i = o.from ?? 0; i < rows; i += o.every, r++) {
    const row = grid.points[i]!;
    const below = grid.points[Math.min(rows - 1, i + 1)]!;
    // Comprimento da linha, para espaçar por distância.
    const acc = [0];
    for (let j = 1; j < row.length; j++) acc.push(acc[j - 1]! + row[j]!.distanceTo(row[j - 1]!));
    const total = acc[acc.length - 1]!;
    const count = Math.max(2, Math.round(total / o.spacing));
    let j = 0;
    for (let k = 0; k <= count; k++) {
      const s = ((k + (r % 2 ? 0.5 : 0)) / count) * total;
      if (s > total) continue;
      while (j < row.length - 2 && acc[j + 1]! < s) j++;
      const t = (s - acc[j]!) / Math.max(1e-6, acc[j + 1]! - acc[j]!);
      const at = row[j]!.clone().lerp(row[j + 1]!, t);
      const n = grid.normals[i]![j]!.clone().lerp(grid.normals[i]![j + 1]!, t).normalize();
      const down = below[j]!.clone().lerp(below[j + 1]!, t).sub(at);
      if (down.lengthSq() < 1e-8) down.set(0, -1, 0);
      at.addScaledVector(n, (o.lift ?? 0.004) + 0.0025 * (courses - r));
      out.push({
        at,
        down: down.normalize(),
        out: n,
        length: o.length * (0.9 + 0.2 * rnd()),
        width: o.width * (0.9 + 0.2 * rnd()),
        w: grid.weights[i]![j]!,
        colors: o.colors(r, k),
        curl: 0.08 + 0.06 * rnd(),
        twist: (rnd() - 0.5) * 0.15,
      });
    }
  }
  return out;
}
