import * as THREE from "three";

/**
 * Roupas justas recortadas do próprio corpo do artista: escolhe-se uma região da pele (por um campo
 * escalar: dentro onde ≥ 0), recorta-se a malha exatamente na curva do campo, e empurra-se a
 * superfície para fora pela normal. Cada vértice herda os pesos de osso da pele que estava embaixo,
 * então a peça deforma igual ao corpo em qualquer animação (corpete, luvas, botas, gargantilha).
 */

/** O corpo em repouso (espaço do personagem): posição, normal suave e pesos por vértice. */
export class BodyMesh {
  readonly count: number;
  readonly position: THREE.BufferAttribute;
  readonly skinIndex: THREE.BufferAttribute;
  readonly skinWeight: THREE.BufferAttribute;
  readonly uv: THREE.BufferAttribute | undefined;
  /** Normais suaves, iguais dos dois lados das costuras de UV. */
  readonly normal: Float32Array;
  /** Vértices na mesma posição (costuras de UV) têm o mesmo id. */
  readonly weld: Int32Array;
  readonly triangles: Uint32Array;
  readonly boneNames: string[];

  constructor(readonly mesh: THREE.SkinnedMesh) {
    const g = mesh.geometry;
    this.position = g.attributes.position as THREE.BufferAttribute;
    this.skinIndex = g.attributes.skinIndex as THREE.BufferAttribute;
    this.skinWeight = g.attributes.skinWeight as THREE.BufferAttribute;
    this.uv = g.attributes.uv as THREE.BufferAttribute | undefined;
    this.count = this.position.count;
    this.boneNames = mesh.skeleton.bones.map((b) => b.name);
    this.triangles = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: this.count }, (_, i) => i);

    // Solda por posição (1/10 mm).
    this.weld = new Int32Array(this.count);
    const ids = new Map<string, number>();
    for (let i = 0; i < this.count; i++) {
      const key = `${Math.round(this.position.getX(i) * 1e4)},${Math.round(this.position.getY(i) * 1e4)},${Math.round(this.position.getZ(i) * 1e4)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
      }
      this.weld[i] = id;
    }
    // Normal por área das faces, somada no vértice soldado.
    const acc = new Float32Array(ids.size * 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < this.triangles.length; t += 3) {
      const [i, j, k] = [this.triangles[t]!, this.triangles[t + 1]!, this.triangles[t + 2]!];
      a.fromBufferAttribute(this.position, i);
      b.fromBufferAttribute(this.position, j);
      c.fromBufferAttribute(this.position, k);
      const n = b.sub(a).cross(c.sub(a));
      for (const v of [i, j, k]) {
        const w = this.weld[v]! * 3;
        acc[w] = acc[w]! + n.x;
        acc[w + 1] = acc[w + 1]! + n.y;
        acc[w + 2] = acc[w + 2]! + n.z;
      }
    }
    this.normal = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const w = this.weld[i]! * 3;
      const len = Math.hypot(acc[w]!, acc[w + 1]!, acc[w + 2]!) || 1;
      this.normal[i * 3] = acc[w]! / len;
      this.normal[i * 3 + 1] = acc[w + 1]! / len;
      this.normal[i * 3 + 2] = acc[w + 2]! / len;
    }
  }

  p(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.fromBufferAttribute(this.position, i);
  }

  n(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.normal[i * 3]!, this.normal[i * 3 + 1]!, this.normal[i * 3 + 2]!);
  }

  bone(name: string): number {
    const i = this.boneNames.indexOf(name);
    if (i < 0) throw new Error(`osso ${name} não existe`);
    return i;
  }

  /** Soma dos pesos do vértice nos ossos dados (0–1). */
  weight(i: number, bones: ReadonlySet<number>): number {
    let w = 0;
    for (let k = 0; k < 4; k++) if (bones.has(this.skinIndex.getComponent(i, k))) w += this.skinWeight.getComponent(i, k);
    return w;
  }

  bones(...names: string[]): Set<number> {
    return new Set(names.map((n) => this.bone(n)));
  }
}

/** Campo escalar no corpo em repouso: a região é onde ele é ≥ 0. */
export type Field = (p: THREE.Vector3, i: number) => number;

/** Interseção de campos. */
export const all =
  (...fields: Field[]): Field =>
  (p, i) =>
    Math.min(...fields.map((f) => f(p, i)));

/** Faixa em altura: y entre `from` e `to`. */
export const between =
  (from: number, to: number, axis: (p: THREE.Vector3) => number = (p) => p.y): Field =>
  (p) =>
    Math.min(axis(p) - from, to - axis(p));

interface Vertex {
  p: THREE.Vector3;
  n: THREE.Vector3;
  uv: [number, number];
  skin: Map<number, number>;
  /** Chave geométrica (para achar a borda através das costuras de UV). */
  key: string;
}

/** Pedaço da pele recortado na curva do campo. */
export interface Carved {
  vertices: Vertex[];
  triangles: number[];
  /** Arestas da borda, na ordem dos triângulos (a → b). */
  boundary: [number, number][];
}

/** Recorta a pele onde o campo é ≥ 0, cortando os triângulos exatamente na curva de nível zero. */
export function carve(body: BodyMesh, field: Field): Carved {
  const values = new Float32Array(body.count);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < body.count; i++) values[i] = field(body.p(i, tmp), i);

  const vertices: Vertex[] = [];
  const original = new Map<number, number>();
  const cut = new Map<string, number>();
  const skinOf = (i: number) => {
    const m = new Map<number, number>();
    for (let k = 0; k < 4; k++) {
      const w = body.skinWeight.getComponent(i, k);
      if (w > 0) m.set(body.skinIndex.getComponent(i, k), (m.get(body.skinIndex.getComponent(i, k)) ?? 0) + w);
    }
    return m;
  };
  const uvOf = (i: number): [number, number] => (body.uv ? [body.uv.getX(i), body.uv.getY(i)] : [0, 0]);
  const keep = (i: number) => {
    let v = original.get(i);
    if (v === undefined) {
      v = vertices.length;
      vertices.push({ p: body.p(i), n: body.n(i), uv: uvOf(i), skin: skinOf(i), key: `v${body.weld[i]}` });
      original.set(i, v);
    }
    return v;
  };
  const split = (i: number, j: number) => {
    const [a, b] = i < j ? [i, j] : [j, i];
    const id = `${a}:${b}`;
    let v = cut.get(id);
    if (v === undefined) {
      const t = values[a]! / (values[a]! - values[b]!);
      const p = body.p(a).lerp(body.p(b), t);
      const n = body.n(a).lerp(body.n(b), t).normalize();
      const ua = uvOf(a);
      const ub = uvOf(b);
      const skin = new Map<number, number>();
      for (const [bone, w] of skinOf(a)) skin.set(bone, (skin.get(bone) ?? 0) + w * (1 - t));
      for (const [bone, w] of skinOf(b)) skin.set(bone, (skin.get(bone) ?? 0) + w * t);
      const wa = body.weld[a]!;
      const wb = body.weld[b]!;
      const key = wa < wb ? `e${wa}:${wb}:${t.toFixed(4)}` : `e${wb}:${wa}:${(1 - t).toFixed(4)}`;
      v = vertices.length;
      vertices.push({ p, n, uv: [ua[0] + (ub[0] - ua[0]) * t, ua[1] + (ub[1] - ua[1]) * t], skin, key });
      cut.set(id, v);
    }
    return v;
  };

  const triangles: number[] = [];
  const tri = body.triangles;
  for (let t = 0; t < tri.length; t += 3) {
    const ids = [tri[t]!, tri[t + 1]!, tri[t + 2]!];
    const inside = ids.map((i) => values[i]! >= 0);
    if (!inside.some(Boolean)) continue;
    if (inside.every(Boolean)) {
      triangles.push(keep(ids[0]!), keep(ids[1]!), keep(ids[2]!));
      continue;
    }
    // Recorte do triângulo pelo semiplano (Sutherland–Hodgman com um plano só).
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const i = ids[k]!;
      const j = ids[(k + 1) % 3]!;
      if (inside[k]) poly.push(keep(i));
      if (inside[k] !== inside[(k + 1) % 3]) poly.push(split(i, j));
    }
    for (let k = 1; k + 1 < poly.length; k++) triangles.push(poly[0]!, poly[k]!, poly[k + 1]!);
  }

  // Borda: arestas que só um triângulo usa (pela posição, não pelo índice: costura de UV não é borda).
  const edges = new Map<string, { count: number; a: number; b: number }>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t + k]!;
      const b = triangles[t + ((k + 1) % 3)]!;
      const ka = vertices[a]!.key;
      const kb = vertices[b]!.key;
      if (ka === kb) continue;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(id);
      if (e) e.count++;
      else edges.set(id, { count: 1, a, b });
    }
  }
  const boundary: [number, number][] = [];
  for (const e of edges.values()) if (e.count === 1) boundary.push([e.a, e.b]);
  return { vertices, triangles, boundary };
}

export interface ShellOptions {
  /** Distância da pele (m), constante ou por ponto. */
  offset: number | ((p: THREE.Vector3) => number);
  /** Fecha a borda com uma parede até a pele (a peça parece ter espessura). */
  rim?: boolean;
  /** Alisa a forma (0–1 por ponto): some com dedos e vincos por baixo, como numa bota. */
  smooth?: (p: THREE.Vector3) => number;
}

/** Alisamento laplaciano da pele recortada (pela posição: as costuras de UV andam juntas). */
function smoothed(carved: Carved, amount: (p: THREE.Vector3) => number, passes = 24): THREE.Vector3[] {
  const keyOf = carved.vertices.map((v) => v.key);
  const ids = new Map<string, number>();
  keyOf.forEach((k) => {
    if (!ids.has(k)) ids.set(k, ids.size);
  });
  const id = keyOf.map((k) => ids.get(k)!);
  const pos: THREE.Vector3[] = Array.from({ length: ids.size }, () => new THREE.Vector3());
  carved.vertices.forEach((v, i) => pos[id[i]!]!.copy(v.p));
  const weight = pos.map((p) => amount(p));
  const links: Set<number>[] = pos.map(() => new Set<number>());
  for (let t = 0; t < carved.triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = id[carved.triangles[t + k]!]!;
      const b = id[carved.triangles[t + ((k + 1) % 3)]!]!;
      if (a === b) continue;
      links[a]!.add(b);
      links[b]!.add(a);
    }
  }
  const border = new Set<number>();
  for (const [a, b] of carved.boundary) {
    border.add(id[a]!);
    border.add(id[b]!);
  }
  for (let pass = 0; pass < passes; pass++) {
    const next = pos.map((p, i) => {
      const w = weight[i]!;
      if (w <= 0 || border.has(i) || links[i]!.size === 0) return p.clone();
      const avg = new THREE.Vector3();
      for (const j of links[i]!) avg.add(pos[j]!);
      avg.divideScalar(links[i]!.size);
      return p.clone().lerp(avg, w);
    });
    next.forEach((p, i) => pos[i]!.copy(p));
  }
  return carved.vertices.map((_, i) => pos[id[i]!]!.clone());
}

/**
 * Geometria da peça: a pele recortada empurrada para fora, com os pesos de osso da pele. A parede da
 * borda desce até perto da pele.
 */
export function shellGeometry(carved: Carved, { offset, rim = true, smooth }: ShellOptions): THREE.BufferGeometry {
  const off = typeof offset === "number" ? () => offset : offset;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const pushSkin = (skin: Map<number, number>) => {
    const top = [...skin.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      skinIndex.push(top[k]?.[0] ?? 0);
      skinWeight.push((top[k]?.[1] ?? 0) / sum);
    }
  };
  const base = smooth ? smoothed(carved, smooth) : carved.vertices.map((v) => v.p);
  const outer = carved.vertices.map((v, i) => base[i]!.clone().addScaledVector(v.n, off(v.p)));
  carved.vertices.forEach((v, i) => {
    const p = outer[i]!;
    position.push(p.x, p.y, p.z);
    normal.push(v.n.x, v.n.y, v.n.z);
    uv.push(v.uv[0], v.uv[1]);
    pushSkin(v.skin);
  });
  const index = [...carved.triangles];

  if (rim) {
    const e1 = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (const [a, b] of carved.boundary) {
      const va = carved.vertices[a]!;
      const vb = carved.vertices[b]!;
      const ia = va.p.clone().addScaledVector(va.n, 0.0012);
      const ib = vb.p.clone().addScaledVector(vb.n, 0.0012);
      // Para fora da peça: perpendicular à aresta e à normal. Num triângulo a → b → c com a face de
      // fora para a normal, o lado de fora da aresta é (b − a) × n.
      e1.subVectors(vb.p, va.p);
      side.crossVectors(e1, va.n.clone().add(vb.n)).normalize();
      const first = position.length / 3;
      for (const [p, v] of [
        [outer[a]!, va],
        [outer[b]!, vb],
        [ib, vb],
        [ia, va],
      ] as const) {
        position.push(p.x, p.y, p.z);
        normal.push(side.x, side.y, side.z);
        uv.push(v.uv[0], v.uv[1]);
        pushSkin(v.skin);
      }
      index.push(first, first + 3, first + 1, first + 1, first + 3, first + 2);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  return g;
}

/** Peça justa pronta: recorte + espessura + mesmo esqueleto do corpo. */
export function shell(body: BodyMesh, field: Field, material: THREE.Material, options: ShellOptions, name: string): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(shellGeometry(carve(body, field), options), material);
  mesh.name = name;
  mesh.bind(body.mesh.skeleton, body.mesh.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}
