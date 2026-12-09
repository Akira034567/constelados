import * as THREE from "three";
import type { BodyMesh } from "./shell";

/**
 * Sapato de bico fino feito em volta do pé do artista: fatias do pé (do calcanhar aos dedos) viram
 * seções arredondadas com sola reta, e o bico se alonga além dos dedos. Cada vértice copia os pesos
 * do ponto do pé mais próximo, então dobra com o pé. A biqueira e a sola podem ter outro material.
 */

export interface ShoeSpec {
  /** Quanto o bico passa dos dedos (m). */
  toe: number;
  /** Folga em volta do pé (m). */
  ease: number;
  /** Altura máxima do cano do sapato (m): acima disso é a bota. */
  top: number;
  material: THREE.Material;
  /** Biqueira e sola. */
  trim: THREE.Material;
  /** Onde começa a biqueira, em fração do comprimento (0 calcanhar, 1 ponta). */
  capFrom: number;
}

const SLICES = 30;
const AROUND = 24;

export function buildShoe(body: BodyMesh, side: "l" | "r", spec: ShoeSpec): THREE.SkinnedMesh {
  const foot = body.bones(`foot_${side}`, `ball_${side}`);
  const pts: { p: THREE.Vector3; i: number }[] = [];
  for (let i = 0; i < body.count; i++) {
    if (body.weight(i, foot) < 0.5) continue;
    const p = body.p(i);
    if (p.y < 0.13) pts.push({ p, i });
  }
  const zs = pts.map(({ p }) => p.z);
  const zMin = Math.min(...zs) - 0.004;
  const zToes = Math.max(...zs);
  const zTip = zToes + spec.toe;

  // Seções: do pé quando há pé, afinando até a ponta depois dos dedos.
  interface Section {
    z: number;
    cx: number;
    hw: number;
    top: number;
  }
  const sections: Section[] = [];
  let lastFoot: Section | null = null;
  for (let k = 0; k <= SLICES; k++) {
    const t = k / SLICES;
    const z = THREE.MathUtils.lerp(zMin, zTip, t);
    if (z <= zToes) {
      let xMin = Infinity;
      let xMax = -Infinity;
      let top = 0;
      for (const { p } of pts) {
        if (Math.abs(p.z - z) > 0.014) continue;
        xMin = Math.min(xMin, p.x);
        xMax = Math.max(xMax, p.x);
        top = Math.max(top, p.y);
      }
      if (!Number.isFinite(xMin)) continue;
      lastFoot = { z, cx: (xMin + xMax) / 2, hw: (xMax - xMin) / 2 + spec.ease, top: Math.min(top, spec.top) + spec.ease };
      sections.push(lastFoot);
    } else if (lastFoot) {
      // Bico: estreita e baixa até a ponta.
      const f = (z - zToes) / (zTip - zToes);
      sections.push({
        z,
        cx: lastFoot.cx,
        hw: THREE.MathUtils.lerp(lastFoot.hw, 0.006, Math.pow(f, 0.8)),
        top: THREE.MathUtils.lerp(lastFoot.top, 0.022, Math.pow(f, 0.9)),
      });
    }
  }
  // Alisa a silhueta (as fatias do pé são serrilhadas).
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 1; k + 1 < sections.length; k++) {
      const [a, b, c] = [sections[k - 1]!, sections[k]!, sections[k + 1]!];
      b.hw = (a.hw + 2 * b.hw + c.hw) / 4;
      b.top = (a.top + 2 * b.top + c.top) / 4;
      b.cx = (a.cx + 2 * b.cx + c.cx) / 4;
    }
  }

  const position: number[] = [];
  const bottom = -0.001;
  const sgnPow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (const s of sections) {
    const mid = (bottom + s.top) / 2;
    const hh = (s.top - bottom) / 2;
    for (let a = 0; a < AROUND; a++) {
      const ang = (a / AROUND) * Math.PI * 2;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      position.push(s.cx + s.hw * sgnPow(c, 0.55), mid + hh * sgnPow(sn, sn < 0 ? 0.2 : 0.85), s.z);
    }
  }
  // Tampas: calcanhar e ponta.
  const heel = position.length / 3;
  const first = sections[0]!;
  position.push(first.cx, (bottom + first.top) / 2, first.z - 0.006);
  const tip = position.length / 3;
  const last = sections[sections.length - 1]!;
  position.push(last.cx, 0.012, last.z + 0.004);

  // Triângulos, separados em cabedal e biqueira/sola (dois materiais).
  const upper: number[] = [];
  const trim: number[] = [];
  const capFrom = Math.round(spec.capFrom * (sections.length - 1));
  const isSole = (a: number) => Math.sin((a / AROUND) * Math.PI * 2) < -0.82;
  for (let k = 0; k + 1 < sections.length; k++) {
    for (let a = 0; a < AROUND; a++) {
      const b = (a + 1) % AROUND;
      const i0 = k * AROUND + a;
      const i1 = k * AROUND + b;
      const j0 = (k + 1) * AROUND + a;
      const j1 = (k + 1) * AROUND + b;
      const list = k >= capFrom || (isSole(a) && isSole(b)) ? trim : upper;
      list.push(i0, i1, j0, i1, j1, j0);
    }
  }
  for (let a = 0; a < AROUND; a++) {
    const b = (a + 1) % AROUND;
    upper.push(heel, b, a);
    const base = (sections.length - 1) * AROUND;
    trim.push(base + a, base + b, tip);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex([...upper, ...trim]);
  g.addGroup(0, upper.length, 0);
  g.addGroup(upper.length, trim.length, 1);
  g.computeVertexNormals();

  // Pesos do ponto do pé mais próximo.
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const q = new THREE.Vector3();
  for (let v = 0; v < position.length / 3; v++) {
    q.set(position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!);
    let best = pts[0]!;
    let bestD = Infinity;
    for (const pt of pts) {
      const d = pt.p.distanceToSquared(q);
      if (d < bestD) {
        bestD = d;
        best = pt;
      }
    }
    for (let k = 0; k < 4; k++) {
      skinIndex.push(body.skinIndex.getComponent(best.i, k));
      skinWeight.push(body.skinWeight.getComponent(best.i, k));
    }
  }
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));

  const mesh = new THREE.SkinnedMesh(g, [spec.material, spec.trim]);
  mesh.name = `shoe_${side}`;
  mesh.bind(body.mesh.skeleton, body.mesh.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}
