import * as THREE from "three";
import { skin, skinned, smooth, type Bones, type Weights } from "./garments";
import { Skull } from "./hair";
import { dir } from "./hairStyles";
import { plate } from "./props";
import type { BodyMesh } from "./shell";
import { SkinLookup, TRUNK } from "./skinning";

/**
 * Capuz moldado na cabeça (a mesma calota do cabelo, com folga), com a abertura do rosto em arco, e
 * orelhas de bicho para pôr em cima.
 */

const TAU = Math.PI * 2;

export interface HoodSpec {
  name: string;
  /** Folga sobre a cabeça no alto e na barra (m). */
  ease: [number, number];
  /** β da borda na testa. */
  brow: number;
  /** φ da borda dos lados do rosto. */
  cheek: number;
  /** β da barra. */
  bottom: number;
  /** Bico atrás, no alto (m). */
  peak?: number;
  /** Quanto a barra abre para fora (m por rad de β abaixo do queixo). */
  drape?: number;
  /** Repetição da textura (u em volta, v de cima a baixo). */
  repeat?: [number, number];
  material: THREE.Material;
  lining: THREE.Material;
}

export interface EdgePoint {
  p: THREE.Vector3;
  w: Weights;
  out: THREE.Vector3;
}

export interface Hood {
  meshes: THREE.Object3D[];
  /** Borda do rosto, de baixo à esquerda do herói, pela testa, até embaixo à direita. */
  edge: EdgePoint[];
  /** Barra, em volta, de uma ponta da abertura à outra. */
  hem: EdgePoint[];
  /** Ponto da superfície de fora (φ, β), com uma folga extra. */
  at(phi: number, beta: number, lift?: number): THREE.Vector3;
  skull: Skull;
}

export function buildHood(body: BodyMesh, bones: Bones, spec: HoodSpec): Hood {
  const skull = new Skull(body);
  const lookup = new SkinLookup(body, TRUNK);
  const ROWS = 36;
  const COLS = 72;
  const edgePhi = (beta: number) => spec.cheek * smooth(spec.brow - 0.1, spec.brow + 0.45, beta);
  const radius = (phi: number, beta: number) => {
    const back = Math.exp(-((Math.atan2(Math.sin(phi - Math.PI), Math.cos(phi - Math.PI)) / 0.7) ** 2));
    const ease = THREE.MathUtils.lerp(spec.ease[0], spec.ease[1], smooth(0.2, spec.bottom, beta));
    const peak = (spec.peak ?? 0) * back * Math.exp(-(((beta - 1.0) / 0.45) ** 2));
    const below = Math.max(0, beta - 1.95) * (spec.drape ?? 0.08);
    return skull.r(phi, Math.min(beta, 1.95)) + ease + peak + below;
  };
  const at = (phi: number, beta: number, lift = 0) => skull.center.clone().addScaledVector(dir(phi, beta), radius(phi, beta) + lift);
  const phiAt = (i: number, beta: number) => {
    const e = edgePhi(beta);
    return e + (i / COLS) * (TAU - 2 * e);
  };
  const betaAt = (j: number) => 0.02 + (spec.bottom - 0.02) * (j / ROWS);

  const position: number[] = [];
  const uv: number[] = [];
  const weights: Weights[] = [];
  const grid: THREE.Vector3[][] = [];
  const [ru, rv] = spec.repeat ?? [1, 1];
  for (let j = 0; j <= ROWS; j++) {
    const beta = betaAt(j);
    const row: THREE.Vector3[] = [];
    for (let i = 0; i <= COLS; i++) {
      const p = at(phiAt(i, beta), beta);
      row.push(p);
      position.push(p.x, p.y, p.z);
      uv.push((i / COLS) * ru, (j / ROWS) * rv);
      weights.push(lookup.at(p, 0.05));
    }
    grid.push(row);
  }
  const index: number[] = [];
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const a = j * (COLS + 1) + i;
      const b = a + 1;
      const d = a + COLS + 1;
      const e = d + 1;
      index.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // A face de fora tem que olhar para fora da cabeça.
  const mid = Math.floor(ROWS / 2) * (COLS + 1) + COLS / 2;
  const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, mid);
  const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, mid);
  if (n.dot(p.clone().sub(skull.center)) < 0) {
    const idx = g.index!.array as Uint16Array | Uint32Array;
    for (let t = 0; t < idx.length; t += 3) {
      const tmp = idx[t + 1]!;
      idx[t + 1] = idx[t + 2]!;
      idx[t + 2] = tmp;
    }
    g.computeVertexNormals();
  }
  skin(g, bones, weights);
  const meshes = [skinned(g, spec.material, bones, spec.name), skinned(g, spec.lining, bones, `${spec.name}:lining`)];

  const point = (i: number, j: number): EdgePoint => {
    const beta = betaAt(j);
    const phi = phiAt(i, beta);
    const q = at(phi, beta, 0.004);
    return { p: q, w: lookup.at(q, 0.05), out: q.clone().sub(skull.center).normalize() };
  };
  let j0 = 0;
  while (j0 < ROWS && edgePhi(betaAt(j0)) < 0.01) j0++;
  const edge: EdgePoint[] = [];
  for (let j = ROWS; j >= Math.max(0, j0 - 1); j--) edge.push(point(0, j));
  for (let j = Math.max(0, j0 - 1); j <= ROWS; j++) edge.push(point(COLS, j));
  const hem: EdgePoint[] = [];
  for (let i = 0; i <= COLS; i++) hem.push(point(i, ROWS));
  return { meshes, edge, hem, at, skull };
}

/** Orelha de bicho: lâmina em ponta, côncava para a frente (+z), base na origem, ponta em +y. */
export function animalEar(spec: { height: number; width: number; thick: number; outer: THREE.Material; inner: THREE.Material; tuft?: THREE.Material; tuftLength?: number }): THREE.Group {
  const { height, width, thick } = spec;
  const g = new THREE.Group();
  const surface = (scale: number, z: number) => (u: number, v: number) => {
    const half = (width / 2) * scale * Math.pow(1 - v, 0.85) * (1 + 0.25 * Math.sin(v * Math.PI));
    const x = (2 * u - 1) * half;
    const cup = -0.35 * width * scale * (2 * u - 1) ** 2 * (1 - v * 0.6);
    return new THREE.Vector3(x, v * height * scale, z + cup - 0.1 * height * v * v);
  };
  g.add(new THREE.Mesh(plate(surface(1, 0), 10, 14, thick), spec.outer));
  const inner = new THREE.Mesh(plate(surface(0.72, thick * 0.9), 10, 14, thick * 0.6), spec.inner);
  inner.position.y = height * 0.06;
  g.add(inner);
  if (spec.tuft) {
    const len = spec.tuftLength ?? height * 0.45;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(thick * 0.9, len, 8), spec.tuft);
    tuft.position.set(0, height + len * 0.42, -0.1 * height);
    tuft.rotation.x = -0.25;
    g.add(tuft);
  }
  return g;
}
