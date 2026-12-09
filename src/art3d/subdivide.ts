import * as THREE from "three";

/**
 * Malha de alta contagem para o teste de "personagem pesado": congela o herói numa pose (sem
 * esqueleto) e subdivide as malhas pelo esquema de Loop, com quinas vivas onde a normal quebra
 * (joias e facetas continuam retas; pele, cabelo e tecido arredondam).
 */

// ------------------------------------------------------------------ congelar a pose

/** Copia tudo o que está visível para um grupo estático, em espaço do mundo, sem ossos. */
export function bakeStatic(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const out = new THREE.Group();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) {
      const src = mesh.geometry;
      const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : undefined;
      skinned?.skeleton.update();
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const count = src.attributes.position!.count;
      const pos = new Float32Array(count * 3);
      const nor = new Float32Array(count * 3);
      const srcNormal = src.attributes.normal as THREE.BufferAttribute | undefined;
      for (let i = 0; i < count; i++) {
        mesh.getVertexPosition(i, p);
        if (srcNormal) {
          n.fromBufferAttribute(srcNormal, i);
          if (skinned) {
            // A mistura de ossos é afim: a normal sai da diferença de dois pontos transformados.
            q.fromBufferAttribute(src.attributes.position as THREE.BufferAttribute, i);
            const base = skinned.applyBoneTransform(i, q.clone());
            n.multiplyScalar(1e-3).add(q);
            n.copy(skinned.applyBoneTransform(i, n)).sub(base);
          }
          n.applyMatrix3(normalMatrix).normalize();
          nor.set([n.x, n.y, n.z], i * 3);
        }
        p.applyMatrix4(mesh.matrixWorld);
        pos.set([p.x, p.y, p.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      if (srcNormal) g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      for (const [name, attr] of Object.entries(src.attributes)) {
        if (name === "position" || name === "normal" || name === "skinIndex" || name === "skinWeight") continue;
        g.setAttribute(name, (attr as THREE.BufferAttribute).clone());
      }
      g.setIndex(src.index ? src.index.clone() : Array.from({ length: count }, (_, i) => i));
      for (const group of src.groups) g.addGroup(group.start, group.count, group.materialIndex);
      if (!srcNormal) g.computeVertexNormals();
      const copy = new THREE.Mesh(g, mesh.material);
      copy.name = mesh.name;
      copy.renderOrder = mesh.renderOrder;
      copy.frustumCulled = false;
      out.add(copy);
      return;
    }
    if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) {
      const copy = o.clone(false);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      copy.frustumCulled = false;
      out.add(copy);
    }
  });
  return out;
}

export function triangleCount(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    total += (g.index ? g.index.count : g.attributes.position!.count) / 3;
  });
  return Math.round(total);
}

// ------------------------------------------------------------------ Loop

/** Quinas: onde as normais de dois lados de uma aresta diferem mais que isso (cosseno). */
const CREASE = 0.8;

/** Um passo de Loop: cada triângulo vira quatro. Mantém UVs, grupos e costuras. */
export function loopSubdivide(geometry: THREE.BufferGeometry, weldIn?: Int32Array): { geometry: THREE.BufferGeometry; weld: Int32Array } {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  const index = geometry.index!.array;
  const count = position.count;

  // Solda por posição (costuras de UV e de normal viram um vértice só para a topologia).
  let weld = weldIn;
  let welded = 0;
  if (!weld) {
    weld = new Int32Array(count);
    const ids = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(position.getX(i) * 1e5)},${Math.round(position.getY(i) * 1e5)},${Math.round(position.getZ(i) * 1e5)}`;
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
      }
      weld[i] = id;
    }
    welded = ids.size;
  } else {
    for (let i = 0; i < count; i++) welded = Math.max(welded, weld[i]! + 1);
  }

  const wpos = new Float64Array(welded * 3);
  for (let i = 0; i < count; i++) {
    const w = weld[i]! * 3;
    wpos[w] = position.getX(i);
    wpos[w + 1] = position.getY(i);
    wpos[w + 2] = position.getZ(i);
  }

  // Arestas soldadas: faces e os vértices originais de cada lado.
  interface Edge {
    a: number;
    b: number;
    /** Vértice oposto (soldado) de cada face. */
    opp: number[];
    /** Vértices originais nas pontas, por face: [va, vb]. */
    ends: [number, number][];
    id: number;
  }
  const edges = new Map<number, Edge>();
  const list: Edge[] = [];
  const tris = index.length / 3;
  const edgeOf = (wa: number, wb: number): Edge => {
    const a = Math.min(wa, wb);
    const b = Math.max(wa, wb);
    const key = a * welded + b;
    let e = edges.get(key);
    if (!e) {
      e = { a, b, opp: [], ends: [], id: list.length };
      edges.set(key, e);
      list.push(e);
    }
    return e;
  };
  const faceEdges = new Int32Array(tris * 3);
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      const v0 = index[t * 3 + k]!;
      const v1 = index[t * 3 + ((k + 1) % 3)]!;
      const v2 = index[t * 3 + ((k + 2) % 3)]!;
      const e = edgeOf(weld[v0]!, weld[v1]!);
      e.opp.push(weld[v2]!);
      e.ends.push(weld[v0]! === e.a ? [v0, v1] : [v1, v0]);
      faceEdges[t * 3 + k] = e.id;
    }
  }

  const dot = (i: number, j: number) =>
    normal ? normal.getX(i) * normal.getX(j) + normal.getY(i) * normal.getY(j) + normal.getZ(i) * normal.getZ(j) : 1;
  const sharp = new Uint8Array(list.length);
  for (const e of list) {
    if (e.opp.length !== 2) sharp[e.id] = 1;
    else {
      const [f, g] = e.ends as [[number, number], [number, number]];
      if ((f[0] !== g[0] && dot(f[0], g[0]) < CREASE) || (f[1] !== g[1] && dot(f[1], g[1]) < CREASE)) sharp[e.id] = 1;
    }
  }

  // Vizinhos de cada vértice soldado.
  const valence = new Int32Array(welded);
  const sharpCount = new Int32Array(welded);
  const ring = new Float64Array(welded * 3);
  const sharpRing = new Float64Array(welded * 3);
  for (const e of list) {
    for (const [v, u] of [
      [e.a, e.b],
      [e.b, e.a],
    ] as const) {
      valence[v]!++;
      for (let c = 0; c < 3; c++) ring[v * 3 + c]! += wpos[u * 3 + c]!;
      if (sharp[e.id]) {
        sharpCount[v]!++;
        for (let c = 0; c < 3; c++) sharpRing[v * 3 + c]! += wpos[u * 3 + c]!;
      }
    }
  }

  // Novas posições: vértices antigos e pontos de aresta.
  const newWelded = welded + list.length;
  const npos = new Float64Array(newWelded * 3);
  for (let v = 0; v < welded; v++) {
    const s = sharpCount[v]!;
    const nv = valence[v]!;
    for (let c = 0; c < 3; c++) {
      const x = wpos[v * 3 + c]!;
      let r: number;
      if (s > 2 || nv < 2) r = x;
      else if (s === 2) r = 0.75 * x + 0.125 * sharpRing[v * 3 + c]!;
      else {
        const beta = nv === 3 ? 3 / 16 : 3 / (8 * nv);
        r = (1 - nv * beta) * x + beta * ring[v * 3 + c]!;
      }
      npos[v * 3 + c] = r;
    }
  }
  for (const e of list) {
    const o = (welded + e.id) * 3;
    for (let c = 0; c < 3; c++) {
      const a = wpos[e.a * 3 + c]!;
      const b = wpos[e.b * 3 + c]!;
      npos[o + c] = sharp[e.id] ? 0.5 * (a + b) : 0.375 * (a + b) + 0.125 * (wpos[e.opp[0]! * 3 + c]! + wpos[e.opp[1]! * 3 + c]!);
    }
  }

  // Vértices de saída: os antigos (com seus atributos) e um por par de vértices originais.
  const mids = new Map<number, number>();
  const midPairs: number[] = [];
  const midWeld: number[] = [];
  const midOf = (va: number, vb: number, edge: number): number => {
    const a = Math.min(va, vb);
    const b = Math.max(va, vb);
    const key = a * count + b;
    let m = mids.get(key);
    if (m === undefined) {
      m = count + midPairs.length / 2;
      mids.set(key, m);
      midPairs.push(a, b);
      midWeld.push(welded + edge);
    }
    return m;
  };
  const faces = new Uint32Array(tris * 12);
  for (let t = 0; t < tris; t++) {
    const v = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
    const m = [0, 1, 2].map((k) => midOf(v[k]!, v[(k + 1) % 3]!, faceEdges[t * 3 + k]!));
    faces.set([v[0]!, m[0]!, m[2]!, v[1]!, m[1]!, m[0]!, v[2]!, m[2]!, m[1]!, m[0]!, m[1]!, m[2]!], t * 12);
  }

  const total = count + midPairs.length / 2;
  const out = new THREE.BufferGeometry();
  const outWeld = new Int32Array(total);
  outWeld.set(weld);
  outWeld.set(midWeld, count);
  const pos = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = npos[outWeld[i]! * 3 + c]!;
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    if (name === "position") continue;
    const a = attr as THREE.BufferAttribute;
    const size = a.itemSize;
    const arr = new Float32Array(total * size);
    for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) arr[i * size + c] = a.getComponent(i, c);
    for (let m = 0; m < midPairs.length / 2; m++) {
      const i = midPairs[m * 2]!;
      const j = midPairs[m * 2 + 1]!;
      for (let c = 0; c < size; c++) arr[(count + m) * size + c] = 0.5 * (a.getComponent(i, c) + a.getComponent(j, c));
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(total > 65535 ? faces : Uint16Array.from(faces), 1));
  for (const group of geometry.groups) out.addGroup(group.start * 4, group.count * 4, group.materialIndex);
  return { geometry: out, weld: outWeld };
}

/**
 * Normais suaves pela superfície nova, sem atravessar as quinas: cada canto soma só as faces cujo
 * canto tem normal parecida com a dele (a normal interpolada guarda de que lado da quina ele está).
 */
export function smoothNormals(geometry: THREE.BufferGeometry, weld: Int32Array): void {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  const index = geometry.index!.array;
  const count = position.count;
  const faceNormals = new Float32Array(index.length);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    a.fromBufferAttribute(position, index[t]!);
    b.fromBufferAttribute(position, index[t + 1]!);
    c.fromBufferAttribute(position, index[t + 2]!);
    const n = b.sub(a).cross(c.sub(a));
    faceNormals.set([n.x, n.y, n.z], t);
  }
  // Cantos agrupados por vértice soldado.
  let welded = 0;
  for (let i = 0; i < count; i++) welded = Math.max(welded, weld[i]! + 1);
  const start = new Int32Array(welded + 1);
  for (let k = 0; k < index.length; k++) start[weld[index[k]!]! + 1]!++;
  for (let w = 0; w < welded; w++) start[w + 1]! += start[w]!;
  const fill = start.slice();
  const corners = new Int32Array(index.length);
  for (let k = 0; k < index.length; k++) corners[fill[weld[index[k]!]!]!++] = k;

  const result = new Float32Array(count * 3);
  const seen = new Uint8Array(count);
  for (let k = 0; k < index.length; k++) {
    const i = index[k]!;
    if (seen[i]) continue;
    seen[i] = 1;
    const w = weld[i]!;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let s = start[w]!; s < start[w + 1]!; s++) {
      const corner = corners[s]!;
      const j = index[corner]!;
      const same = j === i || normal.getX(i) * normal.getX(j) + normal.getY(i) * normal.getY(j) + normal.getZ(i) * normal.getZ(j) > CREASE;
      if (!same) continue;
      const f = corner - (corner % 3);
      x += faceNormals[f]!;
      y += faceNormals[f + 1]!;
      z += faceNormals[f + 2]!;
    }
    const len = Math.hypot(x, y, z) || 1;
    result.set([x / len, y / len, z / len], i * 3);
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(result, 3));
}

/**
 * Subdivide as malhas de `group` até o total ficar perto de `target` triângulos, sem passar de
 * `max`: um nível por vez, primeiro nas malhas menos subdivididas e maiores (corpo, vestido, cabelo).
 */
export function subdivideTo(group: THREE.Object3D, target: number, max: number): void {
  const meshes: { mesh: THREE.Mesh; level: number; weld?: Int32Array }[] = [];
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push({ mesh: o as THREE.Mesh, level: 0 });
  });
  const tris = (m: THREE.Mesh) => m.geometry.index!.count / 3;
  let total = meshes.reduce((s, m) => s + tris(m.mesh), 0);
  while (total < target) {
    const next = meshes
      .filter((m) => total + 3 * tris(m.mesh) <= max && tris(m.mesh) >= 8)
      .sort((x, y) => x.level - y.level || tris(y.mesh) - tris(x.mesh))[0];
    if (!next) break;
    const before = tris(next.mesh);
    const { geometry, weld } = loopSubdivide(next.mesh.geometry, next.weld);
    next.mesh.geometry.dispose();
    next.mesh.geometry = geometry;
    next.weld = weld;
    next.level++;
    total += 3 * before;
  }
  for (const m of meshes) if (m.weld && m.mesh.geometry.attributes.normal) smoothNormals(m.mesh.geometry, m.weld);
}
