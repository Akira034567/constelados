import * as THREE from "three";
import { BodyCloud, skin, skinned, smooth, type Bones, type SkirtLayout, type Weights } from "./garments";
import type { BodyMesh } from "./shell";
import { SkinLookup } from "./skinning";

/**
 * Capa: pano que cai dos ombros pelas costas. Como a saia, mede o corpo em fatias (sem os braços, que
 * em repouso estão abertos em T) e nunca estreita descendo; abre em sino até a barra e faz dobras só
 * para fora. Cobre um arco em volta das costas que pode abrir descendo. Os pesos são os da pele mais
 * perto (tronco e clavículas): a capa vai com as costas e os ombros, não com as pernas.
 */

const TAU = Math.PI * 2;

export interface CapeSpec {
  name: string;
  /** Altura do alto da capa (m), na linha dos ombros. */
  top: number;
  /** Altura da barra atrás (m). */
  hem: number;
  /** Quanto a barra sobe nas pontas da frente (m). */
  hemLift?: number;
  /** Meio-arco coberto em volta das costas (rad), no alto e na barra. */
  arc: [number, number];
  /** Meio do arco (rad; 0 = frente, π/2 = esquerda do herói, π = costas). Padrão: as costas. */
  center?: number;
  flare: number;
  folds?: number;
  ease?: number;
  /** Quanto a capa se afasta das costas embaixo (m), para as pernas andarem. */
  clear?: number;
  material: (layout: SkirtLayout) => THREE.Material;
  lining?: THREE.Material;
  /** Ossos que a capa pode seguir. */
  keep?: string[];
}

export interface Cape {
  meshes: THREE.Object3D[];
  geometry: THREE.BufferGeometry;
  points: THREE.Vector3[][];
  normals: THREE.Vector3[][];
  weights: Weights[][];
}

/** Pontos do corpo sem os braços abertos (mas com o alto dos ombros). */
export function trunkCloud(body: BodyMesh, extra: THREE.BufferGeometry[] = []): BodyCloud {
  const arms = body.bones(...body.boneNames.filter((n) => /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n)));
  const pos: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < body.count; i++) {
    body.p(i, p);
    if (body.weight(i, arms) > 0.5 && Math.abs(p.x) > 0.2) continue;
    pos.push(p.x, p.y, p.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return new BodyCloud([g, ...extra]);
}

export function buildCape(cloud: BodyCloud, body: BodyMesh, bones: Bones, spec: CapeSpec): Cape {
  const RINGS = Math.max(24, Math.ceil((spec.top - spec.hem) / 0.02));
  const SEG = 72;
  const BINS = 72;
  const ease = spec.ease ?? 0.012;
  const lookup = new SkinLookup(body, spec.keep ?? ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "clavicle_l", "clavicle_r"]);

  // Eixo: o meio do tronco na altura dos ombros.
  let zMin = Infinity;
  let zMax = -Infinity;
  cloud.band(spec.top - 0.08, 0.03, (x, _y, z) => {
    if (Math.abs(x) > 0.12) return;
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  });
  const cz = (zMin + zMax) / 2;

  const LEVEL = 0.01;
  const levels: Float32Array[] = [];
  for (let y = spec.top + 0.02; y >= spec.hem - LEVEL; y -= LEVEL) {
    const bins = new Float32Array(BINS);
    cloud.band(y, 0.012, (x, _y, z) => {
      if (Math.abs(x) > 0.45) return;
      const theta = (Math.atan2(x, z - cz) + TAU) % TAU;
      const b = Math.floor((theta / TAU) * BINS) % BINS;
      bins[b] = Math.max(bins[b]!, Math.hypot(x, z - cz));
    });
    const out = new Float32Array(BINS);
    for (let b = 0; b < BINS; b++) {
      let m = 0;
      for (let d = -2; d <= 2; d++) m = Math.max(m, bins[(b + d + BINS) % BINS]!);
      out[b] = m;
    }
    levels.push(out);
  }
  const required = (y: number, theta: number) => {
    const bins = levels[Math.min(levels.length - 1, Math.max(0, Math.round((spec.top + 0.02 - y) / LEVEL)))]!;
    const f = ((((theta % TAU) + TAU) % TAU) / TAU) * BINS - 0.5;
    const i = Math.floor(f);
    const t = f - i;
    return bins[(i + BINS) % BINS]! * (1 - t) + bins[(i + 1) % BINS]! * t;
  };

  const lift = spec.hemLift ?? 0;
  const angle = (i: number, j: number) => {
    const half = THREE.MathUtils.lerp(spec.arc[0], spec.arc[1], smooth(0, 1, i / RINGS));
    return (spec.center ?? Math.PI) - half + (2 * half * j) / SEG;
  };
  const heightAt = (i: number, j: number) => {
    const u = (2 * j) / SEG - 1;
    const hem = spec.hem + lift * Math.pow(Math.abs(u), 2);
    return spec.top - ((spec.top - hem) * i) / RINGS;
  };

  const radius: number[][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const row: number[] = [];
    for (let j = 0; j <= SEG; j++) {
      const y = heightAt(i, j);
      const theta = angle(i, j);
      const f = i / RINGS;
      const back = Math.max(0, -Math.cos(theta)) * Math.max(0, Math.cos(theta - (spec.center ?? Math.PI)));
      let r = required(y, theta) + ease + (spec.clear ?? 0.06) * smooth(0.25, 1, f) * back + spec.flare * Math.pow(f, 1.3);
      if (i > 0) r = Math.max(r, radius[i - 1]![j]! * (1 - 0.002));
      row.push(r);
    }
    radius.push(row);
  }

  const folds = spec.folds ?? 0.05;
  const points: THREE.Vector3[][] = [];
  const uvs: [number, number][][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const pr: THREE.Vector3[] = [];
    const ur: [number, number][] = [];
    for (let j = 0; j <= SEG; j++) {
      const theta = angle(i, j);
      const f = i / RINGS;
      const edge = smooth(0, 0.08, Math.min(j / SEG, 1 - j / SEG));
      const r = radius[i]![j]! * (1 + folds * smooth(0.1, 1, f) * edge * (0.5 + 0.5 * Math.sin(9 * theta + 0.7 * Math.sin(2 * theta))));
      pr.push(new THREE.Vector3(r * Math.sin(theta), heightAt(i, j), cz + r * Math.cos(theta)));
      ur.push([j / SEG, 1 - i / RINGS]);
    }
    points.push(pr);
    uvs.push(ur);
  }

  // Malha (frente = de fora).
  const rows = RINGS + 1;
  const cols = SEG + 1;
  const position = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j;
      const p = points[i]![j]!;
      position.set([p.x, p.y, p.z], k * 3);
      uv.set(uvs[i]![j]!, k * 2);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const nAttr = geometry.attributes.normal as THREE.BufferAttribute;
  const mid = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const pm = points[Math.floor(rows / 2)]![Math.floor(cols / 2)]!;
  if (new THREE.Vector3().fromBufferAttribute(nAttr, mid).dot(new THREE.Vector3(pm.x, 0, pm.z - cz)) < 0) {
    const idx = geometry.index!.array as Uint16Array | Uint32Array;
    for (let t = 0; t < idx.length; t += 3) {
      const tmp = idx[t + 1]!;
      idx[t + 1] = idx[t + 2]!;
      idx[t + 2] = tmp;
    }
    geometry.computeVertexNormals();
  }

  // Pesos da pele mais perto, medidos um pouco para dentro (na pele que a capa cobre).
  const weights: Weights[][] = points.map((row) =>
    row.map((p) => {
      const inward = new THREE.Vector3(p.x, p.y, p.z);
      const dx = p.x;
      const dz = p.z - cz;
      const len = Math.hypot(dx, dz) || 1;
      const r = required(p.y, Math.atan2(dx, dz));
      inward.x = (dx / len) * r;
      inward.z = cz + (dz / len) * r;
      return lookup.at(inward, 0.05);
    }),
  );
  skin(geometry, bones, weights.flat());
  const normals = points.map((row, i) => row.map((_, j) => new THREE.Vector3().fromBufferAttribute(nAttr, i * cols + j)));

  let length = 0;
  for (let i = 0; i < RINGS; i++) length += points[i]![SEG >> 1]!.distanceTo(points[i + 1]![SEG >> 1]!);
  const layout: SkirtLayout = {
    around: (v) => {
      const i = Math.round((1 - v) * RINGS);
      let s = 0;
      for (let j = 0; j < SEG; j++) s += points[i]![j]!.distanceTo(points[i]![j + 1]!);
      return s;
    },
    length,
  };
  const meshes: THREE.Object3D[] = [skinned(geometry, spec.material(layout), bones, spec.name)];
  if (spec.lining) meshes.push(skinned(geometry, spec.lining, bones, `${spec.name}:lining`));
  return { meshes, geometry, points, normals, weights };
}
