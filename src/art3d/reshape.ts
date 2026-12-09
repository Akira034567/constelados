import * as THREE from "three";

/**
 * Remodelagem do corpo do artista para um herói: afinar a cintura, estreitar os ombros, afinar o
 * nariz, levantar os cantos da boca… Tudo acontece em repouso, antes de vestir: os vértices de cada
 * malha (corpo, olhos, sobrancelhas) se movem por campos suaves, os ossos que precisarem vão junto, e
 * as matrizes de ligação são refeitas, então as animações continuam valendo no corpo novo.
 */

/** O que um campo de forma sabe de um vértice. */
export interface ShapeVertex {
  /** Nome da malha (`Superhero_Female`, `Eyes`, `Eyebrows`). */
  mesh: string;
  /** Peso somado do vértice nos ossos dados (0–1). */
  weight(...bones: string[]): number;
}

export interface ShapeContext {
  /** Posição de repouso de um osso (espaço do personagem). */
  at(name: string): THREE.Vector3;
  /**
   * Centro das seções de uma malha (por padrão o corpo) ao longo de `key` (a altura, por exemplo):
   * média dos vértices com peso nos ossos dados e dentro do filtro, alisada numa janela (m). Serve
   * para afinar um membro em volta do próprio eixo.
   */
  centers(bones: string[], key: (p: THREE.Vector3) => number, options?: CenterOptions): (k: number) => THREE.Vector3;
}

export interface CenterOptions {
  filter?: (p: THREE.Vector3) => boolean;
  mesh?: string;
  /** Janela da média móvel (m); 0,05 por padrão. */
  window?: number;
}

export interface BodyShape {
  /** Prepara os campos (medidas do corpo) e devolve o deslocamento de cada vértice. */
  build(ctx: ShapeContext): {
    /** Move `p` (no lugar). */
    morph(p: THREE.Vector3, v: ShapeVertex): void;
    /** Nova posição de repouso de um osso (no lugar); os filhos vão junto. */
    bone?(name: string, p: THREE.Vector3): void;
  };
}

/** Malhas com esqueleto dentro do rig. */
function skinnedMeshes(rig: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  rig.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh);
  });
  return out;
}

export function reshape(rig: THREE.Object3D, body: THREE.SkinnedMesh, shape: BodyShape): void {
  rig.updateMatrixWorld(true);
  const meshes = skinnedMeshes(rig);
  const bones = body.skeleton.bones;
  const rest = new Map(bones.map((b) => [b.name, b.getWorldPosition(new THREE.Vector3())] as const));

  const at = (name: string) => {
    const p = rest.get(name);
    if (!p) throw new Error(`osso ${name} não existe`);
    return p.clone();
  };

  const boneIds = (mesh: THREE.SkinnedMesh, names: string[]) =>
    new Set(names.map((n) => mesh.skeleton.bones.findIndex((b) => b.name === n)).filter((i) => i >= 0));
  const weightOf = (index: THREE.BufferAttribute, weight: THREE.BufferAttribute, i: number, ids: ReadonlySet<number>) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (ids.has(index.getComponent(i, k))) w += weight.getComponent(i, k);
    return w;
  };

  const ctx: ShapeContext = {
    at,
    centers(names, key, options = {}) {
      const mesh = options.mesh ? meshes.find((m) => m.name === options.mesh) : body;
      if (!mesh) throw new Error(`malha ${options.mesh} não existe`);
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const index = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
      const weight = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
      const ids = boneIds(mesh, names);
      const STEP = 0.01;
      const reach = Math.max(0, Math.round((options.window ?? 0.05) / STEP / 2));
      const sums = new Map<number, [number, number, number, number]>();
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        if (weightOf(index, weight, i, ids) < 0.5) continue;
        p.fromBufferAttribute(pos, i);
        if (options.filter && !options.filter(p)) continue;
        const k = Math.round(key(p) / STEP);
        const s = sums.get(k) ?? [0, 0, 0, 0];
        s[0] += p.x;
        s[1] += p.y;
        s[2] += p.z;
        s[3] += 1;
        sums.set(k, s);
      }
      const keys = [...sums.keys()].sort((a, b) => a - b);
      if (!keys.length) throw new Error(`sem vértices em ${names.join(",")}`);
      const mean = (k: number) => {
        const s = sums.get(k)!;
        return new THREE.Vector3(s[0] / s[3], s[1] / s[3], s[2] / s[3]);
      };
      // Média móvel para o eixo não seguir os calombos.
      const smoothed = new Map<number, THREE.Vector3>();
      for (const k of keys) {
        const acc = new THREE.Vector3();
        let n = 0;
        for (let d = -reach; d <= reach; d++) {
          if (!sums.has(k + d)) continue;
          acc.add(mean(k + d));
          n++;
        }
        smoothed.set(k, acc.multiplyScalar(1 / n));
      }
      const lo = keys[0]!;
      const hi = keys[keys.length - 1]!;
      return (value: number) => {
        const f = THREE.MathUtils.clamp(value / STEP, lo, hi);
        let a = Math.floor(f);
        while (a > lo && !smoothed.has(a)) a--;
        let b = Math.ceil(f);
        while (b < hi && !smoothed.has(b)) b++;
        const pa = smoothed.get(a) ?? smoothed.get(b)!;
        const pb = smoothed.get(b) ?? pa;
        return pa.clone().lerp(pb, b > a ? (f - a) / (b - a) : 0);
      };
    },
  };

  const fields = shape.build(ctx);

  // ---------------------------------------------------------------- vértices
  const p = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry.clone();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const index = g.attributes.skinIndex as THREE.BufferAttribute;
    const weight = g.attributes.skinWeight as THREE.BufferAttribute;
    const names = mesh.skeleton.bones.map((b) => b.name);
    const cache = new Map<string, Set<number>>();
    const ids = (list: string[]) => {
      const key = list.join(",");
      let set = cache.get(key);
      if (!set) {
        set = new Set(list.map((n) => names.indexOf(n)).filter((i) => i >= 0));
        cache.set(key, set);
      }
      return set;
    };
    // Vértices na mesma posição (costuras de UV) andam juntos.
    const moved = new Map<string, THREE.Vector3>();
    const before = pos.clone();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const key = `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
      let q = moved.get(key);
      if (!q) {
        q = p.clone();
        const vertex = i;
        fields.morph(q, { mesh: mesh.name, weight: (...list) => weightOf(index, weight, vertex, ids(list)) });
        moved.set(key, q);
      }
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    pos.needsUpdate = true;
    adjustNormals(g, before);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    mesh.geometry = g;
  }

  // ---------------------------------------------------------------- ossos
  if (!fields.bone) return;
  const oldWorld = new Map(bones.map((b) => [b, b.matrixWorld.clone()] as const));
  // Do pai para o filho: cada osso vai para a posição nova (em espaço do personagem).
  const target = new Map<THREE.Bone, THREE.Vector3>();
  for (const b of bones) {
    const q = rest.get(b.name)!.clone();
    fields.bone(b.name, q);
    if (q.distanceToSquared(rest.get(b.name)!) > 1e-12) target.set(b, q);
  }
  const ordered = bones.slice().sort((a, b) => depth(a) - depth(b));
  for (const b of ordered) {
    const q = target.get(b);
    if (!q) continue;
    b.parent!.updateMatrixWorld(true);
    b.position.copy(b.parent!.worldToLocal(q.clone()));
    b.updateMatrixWorld(true);
  }
  rig.updateMatrixWorld(true);
  // A malha não pode se mexer em repouso: M_novo · Inv_novo = M_velho · Inv_velho.
  const fix = new Map<THREE.Bone, THREE.Matrix4>();
  for (const b of bones) {
    const old = oldWorld.get(b)!;
    if (old.equals(b.matrixWorld)) continue;
    fix.set(b, b.matrixWorld.clone().invert().multiply(old));
  }
  for (const mesh of meshes) {
    const skeleton = mesh.skeleton;
    // Lista nova: a de origem é dividida com o modelo carregado (e com outros clones dele).
    skeleton.boneInverses = skeleton.boneInverses.map((inverse, k) => {
      const m = fix.get(skeleton.bones[k]!);
      return m ? m.clone().multiply(inverse) : inverse;
    });
  }
}

function depth(o: THREE.Object3D): number {
  let d = 0;
  for (let p = o.parent; p; p = p.parent) d++;
  return d;
}

/**
 * Normais depois de deformar: soma à normal do artista a mudança da normal geométrica (calculada
 * antes e depois, soldada nas costuras). Mantém as escolhas do artista e acompanha a forma nova.
 */
function adjustNormals(g: THREE.BufferGeometry, before: THREE.BufferAttribute) {
  const normal = g.attributes.normal as THREE.BufferAttribute | undefined;
  if (!normal) return;
  const after = g.attributes.position as THREE.BufferAttribute;
  const count = after.count;
  const weld = new Int32Array(count);
  const ids = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(before.getX(i) * 1e4)},${Math.round(before.getY(i) * 1e4)},${Math.round(before.getZ(i) * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    weld[i] = id;
  }
  const tris = g.index ? g.index.array : Uint32Array.from({ length: count }, (_, i) => i);
  const geometric = (pos: THREE.BufferAttribute) => {
    const acc = new Float32Array(ids.size * 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < tris.length; t += 3) {
      const i = tris[t]!;
      const j = tris[t + 1]!;
      const k = tris[t + 2]!;
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, j);
      c.fromBufferAttribute(pos, k);
      const n = b.sub(a).cross(c.sub(a));
      for (const v of [i, j, k]) {
        const w = weld[v]! * 3;
        acc[w] = acc[w]! + n.x;
        acc[w + 1] = acc[w + 1]! + n.y;
        acc[w + 2] = acc[w + 2]! + n.z;
      }
    }
    for (let w = 0; w < acc.length; w += 3) {
      const len = Math.hypot(acc[w]!, acc[w + 1]!, acc[w + 2]!) || 1;
      acc[w] = acc[w]! / len;
      acc[w + 1] = acc[w + 1]! / len;
      acc[w + 2] = acc[w + 2]! / len;
    }
    return acc;
  };
  const n0 = geometric(before);
  const n1 = geometric(after);
  const n = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const w = weld[i]! * 3;
    n.fromBufferAttribute(normal, i);
    n.x += n1[w]! - n0[w]!;
    n.y += n1[w + 1]! - n0[w + 1]!;
    n.z += n1[w + 2]! - n0[w + 2]!;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  normal.needsUpdate = true;
}

// ------------------------------------------------------------------ ajudas para os campos

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Sino: 1 em `c`, cai a ~0 a `r` de distância. */
export const bell = (x: number, c: number, r: number) => Math.exp(-(((x - c) / r) ** 2));
