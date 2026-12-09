import * as THREE from "three";
import { starSize, type Constellation } from "../game/data/constellations";

/**
 * Roupas geradas a partir do corpo do artista. Cada peça é ajustada aos pontos de repouso do corpo
 * (e da roupa que fica por baixo) e se prende ao mesmo esqueleto, com pesos por osso, então anima
 * junto com o personagem. A anatomia continua a do modelo; aqui só nasce o tecido por cima.
 *
 * Os bordados usam a constelação real: escala uniforme e no máximo rotação, nunca espelho.
 */

// ------------------------------------------------------------------ nuvem de pontos do corpo

/** Pontos de repouso (espaço do personagem), ordenados por altura para consultar por faixas. */
export class BodyCloud {
  private readonly xs: Float32Array;
  private readonly ys: Float32Array;
  private readonly zs: Float32Array;

  constructor(geometries: THREE.BufferGeometry[]) {
    const raw: number[] = [];
    for (const geometry of geometries) {
      const pos = geometry.attributes.position as THREE.BufferAttribute;
      // Malha recortada: só os vértices que algum triângulo ainda usa.
      const used = geometry.index ? new Set<number>(Array.from(geometry.index.array)) : null;
      for (let i = 0; i < pos.count; i++) {
        if (used && !used.has(i)) continue;
        raw.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
    }
    const count = raw.length / 3;
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => raw[a * 3 + 1]! - raw[b * 3 + 1]!);
    this.xs = new Float32Array(count);
    this.ys = new Float32Array(count);
    this.zs = new Float32Array(count);
    order.forEach((src, k) => {
      this.xs[k] = raw[src * 3]!;
      this.ys[k] = raw[src * 3 + 1]!;
      this.zs[k] = raw[src * 3 + 2]!;
    });
  }

  /** Chama `visit` para cada ponto com |y − y0| < dy. */
  band(y0: number, dy: number, visit: (x: number, y: number, z: number) => void) {
    let lo = 0;
    let hi = this.ys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ys[mid]! < y0 - dy) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < this.ys.length && this.ys[i]! <= y0 + dy; i++) visit(this.xs[i]!, this.ys[i]!, this.zs[i]!);
  }

  /** O ponto mais de trás (menor z) perto de (x, y): a superfície das costas. */
  back(x: number, y: number, dx = 0.04, dy = 0.03): number {
    let z = Infinity;
    this.band(y, dy, (px, _py, pz) => {
      if (Math.abs(px - x) < dx && pz < z) z = pz;
    });
    return z;
  }

  /** O ponto mais da frente (maior z) perto de (x, y). */
  front(x: number, y: number, dx = 0.02, dy = 0.01): number {
    let z = -Infinity;
    this.band(y, dy, (px, _py, pz) => {
      if (Math.abs(px - x) < dx && pz > z) z = pz;
    });
    return z;
  }
}

// ------------------------------------------------------------------ esqueleto e pesos

/** Acesso aos ossos do corpo em repouso (o personagem ainda está na origem, sem pai). */
export class Bones {
  constructor(readonly body: THREE.SkinnedMesh) {}

  index(name: string): number {
    const i = this.body.skeleton.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error(`osso ${name} não existe`);
    return i;
  }

  pos(name: string): THREE.Vector3 {
    return this.body.skeleton.bones[this.index(name)]!.getWorldPosition(new THREE.Vector3());
  }
}

export type Weights = [bone: string, weight: number][];

/** Mistura dois conjuntos de pesos: (1 − t)·a + t·b. */
export function blendWeights(a: Weights, b: Weights, t: number): Weights {
  const sum = new Map<string, number>();
  for (const [n, w] of a) sum.set(n, (sum.get(n) ?? 0) + w * (1 - t));
  for (const [n, w] of b) sum.set(n, (sum.get(n) ?? 0) + w * t);
  return [...sum.entries()];
}

export function skin(geometry: THREE.BufferGeometry, bones: Bones, weights: Weights[]) {
  const index = new Uint16Array(weights.length * 4);
  const weight = new Float32Array(weights.length * 4);
  weights.forEach((list, v) => {
    const top = list
      .filter(([, w]) => w > 1e-4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    top.forEach(([name, w], k) => {
      index[v * 4 + k] = bones.index(name);
      weight[v * 4 + k] = w / sum;
    });
  });
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
}

export function skinned(geometry: THREE.BufferGeometry, material: THREE.Material, bones: Bones, name: string): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.bind(bones.body.skeleton, bones.body.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------------ malha em grade

/**
 * Malha de uma grade de pontos (linhas × colunas). Normais pela própria grade (contínuas na costura
 * de uma peça fechada, como a saia); a face da frente é a de fora.
 */
function gridGeometry(points: THREE.Vector3[][], uvs: [number, number][][], closed: boolean): THREE.BufferGeometry {
  const rows = points.length;
  const cols = points[0]!.length;
  const position = new Float32Array(rows * cols * 3);
  const normal = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  // Numa peça fechada a última coluna repete a primeira (só para a textura dar a volta).
  const span = closed ? cols - 1 : cols;
  const at = (r: number, c: number) => {
    const rr = Math.min(rows - 1, Math.max(0, r));
    const cc = closed ? ((c % span) + span) % span : Math.min(cols - 1, Math.max(0, c));
    return points[rr]![cc]!;
  };
  const dRow = new THREE.Vector3();
  const dCol = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const p = points[r]![c]!;
      position.set([p.x, p.y, p.z], k * 3);
      dRow.subVectors(at(r + 1, c), at(r - 1, c));
      dCol.subVectors(at(r, c + 1), at(r, c - 1));
      n.crossVectors(dRow, dCol).normalize();
      normal.set([n.x, n.y, n.z], k * 3);
      uv.set(uvs[r]![c]!, k * 2);
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ constelação como desenho

/**
 * O traçado da constelação como uma linha só (como o W), girado para as pontas ficarem na
 * horizontal e virado para cima. Só rotação e escala: nunca espelho. Largura 1, base em y = 0,
 * y para cima.
 */
export function constellationLine(c: Constellation): { points: THREE.Vector2[]; order: number[] } {
  const neighbors = new Map<number, number[]>();
  for (const [a, b] of c.lines) {
    neighbors.set(a, [...(neighbors.get(a) ?? []), b]);
    neighbors.set(b, [...(neighbors.get(b) ?? []), a]);
  }
  const start = [...neighbors.entries()].find(([, n]) => n.length === 1)?.[0] ?? c.lines[0]![0];
  const order = [start];
  while (order.length < neighbors.size) {
    const next = neighbors.get(order[order.length - 1]!)!.find((n) => !order.includes(n));
    if (next === undefined) break;
    order.push(next);
  }
  let pts = order.map((i) => new THREE.Vector2(c.stars[i]!.x, -c.stars[i]!.y));
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const angle = Math.atan2(last.y - first.y, last.x - first.x);
  pts = pts.map((p) => p.clone().rotateAround(first, -angle));
  // Se o meio afunda, meia-volta (rotação, não espelho).
  if (pts[Math.floor(pts.length / 2)]!.y < pts[1]!.y) pts = pts.map((p) => p.clone().rotateAround(first, Math.PI));
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const scale = 1 / (maxX - minX);
  pts = pts.map((p) => new THREE.Vector2((p.x - (minX + maxX) / 2) * scale, (p.y - minY) * scale));
  if (pts[0]!.x > pts[pts.length - 1]!.x) {
    pts.reverse();
    order.reverse();
  }
  return { points: pts, order };
}

// ------------------------------------------------------------------ texturas bordadas

export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return [el, el.getContext("2d")!];
}

export function texture(el: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(el);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function shade(color: string, amount: number): string {
  const c = new THREE.Color(color);
  return `#${(amount >= 0 ? c.lerp(new THREE.Color("#ffffff"), amount) : c.lerp(new THREE.Color("#000000"), -amount)).getHexString()}`;
}

/** Estrelinha de quatro pontas (bordado miúdo). */
export function sparkle(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

// ------------------------------------------------------------------ saia

/** Medidas reais da saia (m), para pintar sem deformar o desenho. */
export interface SkirtLayout {
  /** Comprimento em volta (de uma borda à outra) na linha v (0 = barra, 1 = cós). */
  around: (v: number) => number;
  /** Comprimento de cima a baixo, pela superfície, na frente. */
  length: number;
}

export interface SkirtSpec {
  name: string;
  /** Altura do cós (m). */
  top: number;
  /** Altura da barra atrás (m). */
  hem: number;
  /** Quanto a barra sobe na frente (m): saia mais curta na frente. */
  hemLift?: number;
  /** Quanto abre do quadril até a barra (m de raio). */
  flare: number;
  /** Profundidade das dobras (fração do raio). */
  folds?: number;
  /** Abertura na frente: meio-ângulo (rad) no cós e na barra. */
  slit?: [number, number];
  /** Folga mínima por cima do que está embaixo (m). */
  ease?: number;
  /** Altura do quadril (m), onde a saia começa a abrir. Padrão: a linha mais larga na metade de cima. */
  hipAt?: number;
  /**
   * Folga extra na frente das coxas logo abaixo do quadril (m), para a perna que avança ao andar.
   * Basta na saia de baixo: a de cima já veste por cima dela.
   */
  legRoom?: number;
  /** Passadas de alisamento do raio (some com os calombos de um corpo irregular por baixo). */
  smoothing?: number;
  material: (layout: SkirtLayout) => THREE.Material;
  /** Avesso (visível pela abertura). */
  lining?: THREE.Material;
}

export interface Skirt {
  meshes: THREE.Object3D[];
  geometry: THREE.BufferGeometry;
  /** A grade (linhas do cós à barra × colunas de uma borda à outra), com normais e pesos. */
  points: THREE.Vector3[][];
  normals: THREE.Vector3[][];
  weights: Weights[][];
  /** Altura do quadril (m) nas laterais: onde a saia começou a abrir. */
  hip: number;
}

/**
 * Pesos da pele por ângulo (em volta de `cz`) e altura, entre `top` e `bottom`: em cada fatia de 1 cm
 * × 5°, os do vértice mais de fora, que é a pele que a roupa justa cobre. Ossos fora de `keep` saem.
 */
function skinOfBody(bones: Bones, cz: number, top: number, bottom: number, keep: Set<string>) {
  const BINS = 72;
  const STEP = 0.01;
  const TAU = Math.PI * 2;
  const g = bones.body.geometry;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const si = g.attributes.skinIndex as THREE.BufferAttribute;
  const sw = g.attributes.skinWeight as THREE.BufferAttribute;
  const used = g.index ? new Set<number>(Array.from(g.index.array)) : null;
  const rows = Math.ceil((top - bottom) / STEP) + 1;
  const best = new Int32Array(rows * BINS).fill(-1);
  const far = new Float32Array(rows * BINS);
  for (let v = 0; v < pos.count; v++) {
    if (used && !used.has(v)) continue;
    const x = pos.getX(v);
    const y = pos.getY(v);
    const z = pos.getZ(v);
    if (y > top || y < bottom || Math.abs(x) > 0.6) continue;
    const row = Math.round((top - y) / STEP);
    const b = Math.floor((((Math.atan2(x, z - cz) + TAU) % TAU) / TAU) * BINS) % BINS;
    const r = Math.hypot(x, z - cz);
    const k = row * BINS + b;
    if (r > far[k]!) {
      far[k] = r;
      best[k] = v;
    }
  }
  const names = bones.body.skeleton.bones.map((b) => b.name);
  return (theta: number, y: number): Weights | null => {
    const row = Math.round((top - y) / STEP);
    if (row < 0 || row >= rows) return null;
    const b0 = Math.floor((((theta % TAU) + TAU) % TAU / TAU) * BINS) % BINS;
    for (const d of [0, 1, -1, 2, -2]) {
      const v = best[row * BINS + ((b0 + d + BINS) % BINS)]!;
      if (v < 0) continue;
      const out: Weights = [];
      for (let c = 0; c < 4; c++) {
        const w = sw.getComponent(v, c);
        const name = names[si.getComponent(v, c)]!;
        if (w > 1e-4 && keep.has(name)) out.push([name, w]);
      }
      const sum = out.reduce((s, [, w]) => s + w, 0);
      if (sum > 0.5) return out.map(([n, w]) => [n, w / sum]);
    }
    return null;
  };
}

export function buildSkirt(cloud: BodyCloud, bones: Bones, spec: SkirtSpec): Skirt {
  // Linhas a cada ~1,5 cm: com a folga pequena, linhas mais espaçadas deixariam o que está por baixo
  // aparecer entre uma e outra.
  const RINGS = Math.max(24, Math.ceil((spec.top - spec.hem) / 0.015));
  const SEG = 112;
  const BINS = 72;
  const TAU = Math.PI * 2;
  const ease = spec.ease ?? 0.006;
  const lift = spec.hemLift ?? 0;
  const slit = spec.slit ?? [0, 0];

  // Centro da cintura (o corpo é simétrico em x).
  let zMin = Infinity;
  let zMax = -Infinity;
  cloud.band(spec.top, 0.03, (x, _y, z) => {
    if (Math.abs(x) > 0.25) return;
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  });
  const cz = (zMin + zMax) / 2;

  // Raio mínimo por ângulo, em níveis de 1 cm: o que está embaixo, com um pouco de dilatação (faixa
  // estreita: senão a cintura "enxerga" o quadril logo abaixo e a saia fica afastada do corpo).
  const LEVEL = 0.01;
  const lowest = spec.hem;
  const levels: Float32Array[] = [];
  for (let y = spec.top; y >= lowest - LEVEL; y -= LEVEL) {
    const bins = new Float32Array(BINS);
    cloud.band(y, 0.009, (x, _y, z) => {
      if (Math.abs(x) > 0.6) return;
      const theta = (Math.atan2(x, z - cz) + TAU) % TAU;
      const b = Math.floor((theta / TAU) * BINS) % BINS;
      bins[b] = Math.max(bins[b]!, Math.hypot(x, z - cz));
    });
    const out = new Float32Array(BINS);
    for (let b = 0; b < BINS; b++) {
      let m = 0;
      for (let d = -1; d <= 1; d++) m = Math.max(m, bins[(b + d + BINS) % BINS]!);
      out[b] = m;
    }
    levels.push(out);
  }
  const required = (y: number, theta: number) => {
    const bins = levels[Math.min(levels.length - 1, Math.max(0, Math.round((spec.top - y) / LEVEL)))]!;
    const f = ((((theta % TAU) + TAU) % TAU) / TAU) * BINS - 0.5;
    const i = Math.floor(f);
    const t = f - i;
    return bins[(i + BINS) % BINS]! * (1 - t) + bins[(i + 1) % BINS]! * t;
  };

  // Grade: ângulo de cada coluna (a abertura cresce para baixo) e altura (a barra sobe na frente).
  const angle = (i: number, j: number) => {
    const g = THREE.MathUtils.lerp(slit[0], slit[1], Math.pow(i / RINGS, 1.3));
    return g + ((TAU - 2 * g) * j) / SEG;
  };
  const hemAt = (theta: number) => spec.hem + lift * Math.pow(0.5 + 0.5 * Math.cos(theta), 1.6);
  const heightAt = (i: number, j: number) => {
    const theta = angle(i, j);
    return spec.top - ((spec.top - hemAt(theta)) * i) / RINGS;
  };

  const means: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    let s = 0;
    for (let j = 0; j <= SEG; j++) s += required(heightAt(i, j), angle(i, j));
    means.push(s / (SEG + 1));
  }
  // O quadril é a linha mais larga na metade de cima: dali para baixo a saia abre.
  // Uma saia por cima de outra que já abre não acha o quadril sozinha: recebe a altura dele.
  let hip = 0;
  if (spec.hipAt !== undefined) {
    const side = Math.round(SEG / 4);
    while (hip < RINGS && heightAt(hip + 1, side) >= spec.hipAt) hip++;
  } else for (let i = 0; i <= RINGS * 0.5; i++) if (means[i]! > means[hip]!) hip = i;

  // Primeiro o justo (nunca estreita descendo), depois a abertura em A, que vai ficando redonda.
  const fitted: number[][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const row: number[] = [];
    for (let j = 0; j <= SEG; j++) {
      let r = required(heightAt(i, j), angle(i, j)) + ease;
      if (i > 0) r = Math.max(r, fitted[i - 1]![j]!);
      row.push(r);
    }
    fitted.push(row);
  }
  // Quanto a saia já abriu (0 no quadril, 1 na barra mais baixa), pela altura de verdade: numa saia
  // mais curta na frente, a frente é o mesmo sino cortado mais alto (não abre mais depressa).
  const hipY = heightAt(hip, Math.round(SEG / 4));
  const below = (i: number, j: number) => (hipY - heightAt(i, j)) / (hipY - spec.hem);
  const opened = (i: number, j: number) => Math.min(1, Math.max(0, below(i, j)));
  const radius: number[][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const base = fitted[i]!;
    const mean = base.reduce((s, v) => s + v, 0) / base.length;
    const row: number[] = [];
    for (let j = 0; j <= SEG; j++) {
      const f = opened(i, j);
      const open = spec.flare * Math.pow(f, 1.2);
      let r = THREE.MathUtils.lerp(base[j]! + open, mean + open, 0.75 * smooth(0, 1, f));
      // Abaixo do quadril, um pouco mais de folga (mais nas laterais): as pernas andam, dobram e abrem.
      const theta = angle(i, j);
      const front = (0.5 + 0.5 * Math.cos(theta)) ** 2;
      const room = (0.025 + 0.025 * Math.abs(Math.sin(theta))) * smooth(0, 0.35, f) + (spec.legRoom ?? 0) * front * smooth(-0.08, 0.12, below(i, j));
      r = Math.max(r, required(heightAt(i, j), angle(i, j)) + ease + room);
      if (i > 0) r = Math.max(r, radius[i - 1]![j]! * 0.999);
      row.push(r);
    }
    radius.push(row);
  }
  // Alisamento opcional: média com os vizinhos, sem deixar a saia entrar no que está embaixo.
  for (let pass = 0; pass < (spec.smoothing ?? 0); pass++) {
    const prev = radius.map((row) => row.slice());
    for (let i = 1; i <= RINGS; i++) {
      for (let j = 0; j <= SEG; j++) {
        const jl = Math.max(0, j - 1);
        const jr = Math.min(SEG, j + 1);
        const il = i - 1;
        const ir = Math.min(RINGS, i + 1);
        const avg = (prev[i]![jl]! + prev[i]![jr]! + prev[il]![j]! + prev[ir]![j]! + 2 * prev[i]![j]!) / 6;
        radius[i]![j] = Math.max(avg, required(heightAt(i, j), angle(i, j)) + ease);
      }
    }
  }

  const foldDepth = spec.folds ?? 0.05;
  const closedRing = slit[0] === 0 && slit[1] === 0;
  const points: THREE.Vector3[][] = [];
  const uvs: [number, number][][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const pRow: THREE.Vector3[] = [];
    const uRow: [number, number][] = [];
    for (let j = 0; j <= SEG; j++) {
      const folds = foldDepth * smooth(0, 1, opened(i, j));
      const theta = angle(i, j);
      // Perto das bordas da abertura o tecido fica liso (senão o avesso aparece nas dobras).
      const edge = closedRing ? 1 : smooth(0, 0.07, Math.min(j / SEG, 1 - j / SEG));
      // As dobras só saem para fora: nada atravessa o que está por baixo.
      const r = radius[i]![j]! * (1 + folds * edge * (0.5 + 0.5 * Math.sin(11 * theta + 0.8 * Math.sin(3 * theta + 0.5))));
      pRow.push(new THREE.Vector3(r * Math.sin(theta), heightAt(i, j), cz + r * Math.cos(theta)));
      uRow.push([j / SEG, 1 - i / RINGS]);
    }
    points.push(pRow);
    uvs.push(uRow);
  }
  const geometry = gridGeometry(points, uvs, closedRing);

  // Pesos: em cima só quadril e lombar; descendo, cada lado acompanha um pouco a coxa do seu lado
  // (a frente acompanha as duas). Na frente, junto da virilha, o tecido já vai com a coxa: a saia é
  // justa ali e o joelho que sobe empurra o pano. Abaixo do quadril nada vai para a canela: a saia
  // não "anda". Tudo pela altura de verdade: duas saias uma sobre a outra se mexem juntas.
  // Da cintura até a virilha a saia veste justo: ali ela se mexe como a própria pele que cobre (os
  // mesmos pesos, pelo ângulo e pela altura; as duas saias pegam o mesmo ponto da pele).
  const leftSign = Math.sign(bones.pos("thigh_l").x) || 1;
  const thighY = bones.pos("thigh_l").y;
  const skinAt = skinOfBody(bones, cz, spec.top + 0.02, thighY - 0.12, new Set(["pelvis", "spine_01", "spine_02", "thigh_l", "thigh_r"]));
  const weights: Weights[][] = [];
  for (let i = 0; i <= RINGS; i++) {
    const up = i < hip ? 1 - i / Math.max(1, hip) : 0;
    const row: Weights[] = [];
    for (let j = 0; j <= SEG; j++) {
      const theta = angle(i, j);
      const side = Math.sin(theta) * leftSign;
      const below = Math.max(0, (thighY - heightAt(i, j)) / thighY);
      const crease = 0.35 * (0.5 + 0.5 * Math.cos(theta)) ** 2 * smooth(-0.05, 0.1, thighY - heightAt(i, j));
      const leg = Math.min(0.8, 0.45 * smooth(0, 0.4, below) * (0.7 + 0.3 * Math.cos(theta)) + crease);
      const wl = leg * Math.min(1, Math.max(0, 0.5 + 0.8 * side));
      const wr = leg * Math.min(1, Math.max(0, 0.5 - 0.8 * side));
      const rest = 1 - wl - wr;
      const own: Weights = [
        ["pelvis", rest * (1 - 0.35 * up)],
        ["spine_01", rest * 0.35 * up],
        ["thigh_l", wl],
        ["thigh_r", wr],
      ];
      const y = heightAt(i, j);
      const k = smooth(thighY - 0.1, thighY - 0.03, y);
      const fromSkin = k > 0 ? skinAt(theta, y) : null;
      row.push(fromSkin ? blendWeights(own, fromSkin, k) : own);
    }
    weights.push(row);
  }
  skin(geometry, bones, weights.flat());

  const normals: THREE.Vector3[][] = [];
  const n = geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i <= RINGS; i++) normals.push(points[i]!.map((_, j) => new THREE.Vector3().fromBufferAttribute(n, i * (SEG + 1) + j)));

  let lengthFront = 0;
  for (let i = 0; i < RINGS; i++) lengthFront += points[i]![1]!.distanceTo(points[i + 1]![1]!);
  const layout: SkirtLayout = {
    around: (v) => {
      const i = Math.round((1 - v) * RINGS);
      let s = 0;
      for (let j = 0; j < SEG; j++) s += points[i]![j]!.distanceTo(points[i]![j + 1]!);
      return s;
    },
    length: lengthFront,
  };
  const meshes: THREE.Object3D[] = [skinned(geometry, spec.material(layout), bones, spec.name)];
  if (spec.lining) meshes.push(skinned(geometry, spec.lining, bones, `${spec.name}:lining`));
  return { meshes, geometry, points, normals, weights, hip: hipY };
}

// ------------------------------------------------------------------ debrum

/**
 * Debrum de ouro em relevo ao longo de um caminho na superfície de uma peça (pontos, normais e
 * pesos da própria peça): fita achatada, deitada no tecido.
 */
export function piping(
  bones: Bones,
  path: { p: THREE.Vector3; n: THREE.Vector3; w: Weights }[],
  width: number,
  thick: number,
  material: THREE.Material,
  name: string,
): THREE.SkinnedMesh {
  const RING = 8;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const weights: Weights[] = [];
  for (let s = 0; s < path.length; s++) {
    const { p, n, w } = path[s]!;
    const prev = path[Math.max(0, s - 1)]!.p;
    const next = path[Math.min(path.length - 1, s + 1)]!.p;
    const t = next.clone().sub(prev).normalize();
    const nn = n.clone().addScaledVector(t, -n.dot(t)).normalize();
    const b = new THREE.Vector3().crossVectors(t, nn).normalize();
    const center = p.clone().addScaledVector(nn, thick * 0.35);
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const q = center
        .clone()
        .addScaledVector(b, (c * width) / 2)
        .addScaledVector(nn, (sn * thick) / 2);
      position.push(q.x, q.y, q.z);
      const m = b
        .clone()
        .multiplyScalar(c / width)
        .addScaledVector(nn, sn / thick)
        .normalize();
      normal.push(m.x, m.y, m.z);
      weights.push(w);
    }
  }
  for (let s = 0; s + 1 < path.length; s++) {
    for (let k = 0; k < RING; k++) {
      const a = s * RING + k;
      const b = s * RING + ((k + 1) % RING);
      index.push(a, a + RING, b, b, a + RING, b + RING);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  skin(g, bones, weights);
  return skinned(g, material, bones, name);
}

/** Uma peça rígida (geometria pronta, já no lugar) presa à pele com os pesos de um ponto. */
export function pinned(bones: Bones, geometry: THREE.BufferGeometry, w: Weights, material: THREE.Material, name: string): THREE.SkinnedMesh {
  const count = geometry.attributes.position!.count;
  skin(
    geometry,
    bones,
    Array.from({ length: count }, () => w),
  );
  return skinned(geometry, material, bones, name);
}

// ------------------------------------------------------------------ tecidos pintados

/**
 * Tecido de uma saia com a constelação bordada em fio de luz nos painéis da frente, nas proporções
 * reais (a escala do desenho compensa o mapeamento da saia: na superfície fica só escala uniforme).
 * Devolve o mapa de cor e o de brilho.
 */
export function paintGlowPanels(
  layout: SkirtLayout,
  c: Constellation,
  base: string,
  thread: string,
  opts: { at: number[]; v: number; width: number; /** Giro do desenho (rad): só rotação, nunca espelho. */ angle?: number },
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const W = 2048;
  const H = 1024;
  const [colorEl, g] = canvas(W, H);
  const [glowEl, e] = canvas(W, H);
  // Base com um leve degradê (mais clara em cima) e estrelinhas miúdas.
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, shade(base, 0.08));
  grad.addColorStop(1, shade(base, -0.12));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  e.fillStyle = "#000000";
  e.fillRect(0, 0, W, H);
  const rnd = random(3);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W;
    const y = H * (0.15 + 0.85 * rnd());
    g.fillStyle = shade(base, 0.35);
    g.globalAlpha = 0.5;
    sparkle(g, x, y, 2 + rnd() * 3);
  }
  g.globalAlpha = 1;
  const around = layout.around(opts.v);
  const sx = W / around;
  const sy = H / layout.length;
  // O desenho inteiro (todas as linhas), na mesma rotação e escala do traçado principal.
  const { points: path, order } = constellationLine(c);
  const first = c.stars[order[0]!]!;
  const last = c.stars[order[order.length - 1]!]!;
  const raw = c.stars.map((st) => new THREE.Vector2(st.x, -st.y));
  const a0 = new THREE.Vector2(first.x, -first.y);
  const a1 = new THREE.Vector2(last.x, -last.y);
  // A transformação que leva o traçado cru ao normalizado (só rotação e escala).
  const rawSpan = a1.clone().sub(a0);
  const normSpan = path[path.length - 1]!.clone().sub(path[0]!);
  const rot = Math.atan2(normSpan.y, normSpan.x) - Math.atan2(rawSpan.y, rawSpan.x);
  const k = normSpan.length() / rawSpan.length();
  let points = raw.map((p) => p.clone().sub(a0).rotateAround(new THREE.Vector2(), rot).multiplyScalar(k).add(path[0]!));
  if (opts.angle) {
    const ys = points.map((p) => p.y);
    const mid = new THREE.Vector2(0, (Math.max(...ys) + Math.min(...ys)) / 2);
    points = points.map((p) => p.clone().rotateAround(mid, opts.angle!).add(new THREE.Vector2(0, 0.18 - mid.y)));
  }
  for (const u of opts.at) {
    const cx = u * W;
    const cy = (1 - opts.v) * H;
    const at = (p: THREE.Vector2) => [cx + p.x * opts.width * sx, cy - (p.y - 0.18) * opts.width * sy] as const;
    for (const [ctx, color, alpha] of [
      [e, thread, 1],
      [g, shade(thread, 0.2), 0.9],
    ] as const) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (const [i, j] of c.lines) {
        ctx.moveTo(...at(points[i]!));
        ctx.lineTo(...at(points[j]!));
      }
      ctx.stroke();
      c.stars.forEach((star, i) => {
        if (!c.lines.some(([a, b]) => a === i || b === i)) return;
        const [x, y] = at(points[i]!);
        const r = 9 + 5 * starSize(star.mag);
        const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 1.8);
        halo.addColorStop(0, "#ffffff");
        halo.addColorStop(0.35, color);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
  }
  const map = texture(colorEl);
  const emissiveMap = texture(glowEl);
  return { map, emissiveMap };
}
