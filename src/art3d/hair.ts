import * as THREE from "three";
import type { BodyCloud } from "./garments";
import type { BodyMesh } from "./shell";

/**
 * Cabelo esculpido: uma calota justa à cabeça (com a risca no meio) e mechas largas e onduladas que
 * nascem nela, descem por trás dos ombros e se abrem até as coxas, como um cabelo de estatueta. Tudo
 * nasce em repouso a partir das medidas do corpo e se prende ao esqueleto: a parte de cima segue a
 * cabeça, o resto segue o tronco.
 */

export interface HairSpec {
  /** Lavanda base, luz e sombra. */
  color: string;
  light: string;
  shade: string;
  /** Altura das pontas mais curtas e mais longas (m). */
  ends: [number, number];
  /** Quanto o cabelo abre embaixo (meia largura, m). */
  spread: number;
}

const TAU = Math.PI * 2;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calota: raio da cabeça por direção (φ em volta, 0 = frente; β a partir do topo). */
export class Skull {
  readonly center: THREE.Vector3;
  private readonly PHI = 48;
  private readonly BETA = 28;
  private readonly radius: Float32Array;

  constructor(body: BodyMesh) {
    const head = body.bones("Head");
    const pts: THREE.Vector3[] = [];
    const p = new THREE.Vector3();
    for (let i = 0; i < body.count; i++) if (body.weight(i, head) > 0.6) pts.push(body.p(i, p).clone());
    const box = new THREE.Box3().setFromPoints(pts);
    this.center = new THREE.Vector3(0, box.max.y - 0.112, (box.min.z + box.max.z) / 2 - 0.004);
    this.radius = new Float32Array(this.PHI * this.BETA);
    for (const q of pts) {
      const d = q.clone().sub(this.center);
      const r = d.length();
      const phi = (Math.atan2(d.x, d.z) + TAU) % TAU;
      const beta = Math.acos(THREE.MathUtils.clamp(d.y / r, -1, 1));
      const i = Math.floor((phi / TAU) * this.PHI) % this.PHI;
      const j = Math.min(this.BETA - 1, Math.floor((beta / Math.PI) * this.BETA));
      this.radius[j * this.PHI + i] = Math.max(this.radius[j * this.PHI + i]!, r);
    }
    // Dilata e preenche os buracos (direções sem vértice), depois alisa.
    for (let pass = 0; pass < 4; pass++) {
      const next = new Float32Array(this.radius);
      for (let j = 0; j < this.BETA; j++) {
        for (let i = 0; i < this.PHI; i++) {
          let m = 0;
          let sum = 0;
          let n = 0;
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              const jj = Math.min(this.BETA - 1, Math.max(0, j + dj));
              const v = this.radius[jj * this.PHI + ((i + di + this.PHI) % this.PHI)]!;
              m = Math.max(m, v);
              if (v > 0) {
                sum += v;
                n++;
              }
            }
          }
          next[j * this.PHI + i] = pass < 2 ? m : n ? (sum / n) * 0.5 + m * 0.5 : m;
        }
      }
      this.radius.set(next);
    }
  }

  /** Raio da cabeça na direção (φ, β), interpolado. */
  r(phi: number, beta: number): number {
    const fi = ((((phi % TAU) + TAU) % TAU) / TAU) * this.PHI - 0.5;
    const fj = THREE.MathUtils.clamp((beta / Math.PI) * this.BETA - 0.5, 0, this.BETA - 1.001);
    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const ti = fi - i0;
    const tj = fj - j0;
    const at = (i: number, j: number) => this.radius[Math.min(this.BETA - 1, j) * this.PHI + ((i + this.PHI) % this.PHI)]!;
    return (at(i0, j0) * (1 - ti) + at(i0 + 1, j0) * ti) * (1 - tj) + (at(i0, j0 + 1) * (1 - ti) + at(i0 + 1, j0 + 1) * ti) * tj;
  }

  dir(phi: number, beta: number): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(beta) * Math.sin(phi), Math.cos(beta), Math.sin(beta) * Math.cos(phi));
  }

  /** Ponto na superfície da cabeça + `lift`. */
  at(phi: number, beta: number, lift: number): THREE.Vector3 {
    return this.center.clone().addScaledVector(this.dir(phi, beta), this.r(phi, beta) + lift);
  }
}

/** Linha do cabelo: até onde a calota desce (β), por φ. Testa na frente, orelhas dos lados, nuca atrás. */
function hairline(phi: number): number {
  const a = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
  return 1.1 + 0.7 * smooth(0.25, 1.45, a) + 0.05 * smooth(1.7, 3.0, a);
}

/** Volume da calota: mais alto no cocuruto, rente na testa, com o sulco da risca. */
function lift(phi: number, beta: number): number {
  const a = Math.atan2(Math.sin(phi), Math.cos(phi));
  const edge = smooth(hairline(phi), hairline(phi) - 0.35, beta);
  // Um pouco de volume atrás, no cocuruto; dos lados a calota fica rente (a cabeça não alarga).
  const crown = 0.007 + 0.008 * smooth(1.2, 2.6, Math.abs(a)) * (1 - smooth(1.0, 1.9, beta));
  const part = 0.007 * Math.exp(-((a / 0.07) ** 2)) * (1 - smooth(0.6, 1.1, beta));
  return 0.004 + (crown - part) * edge + 0.006 * smooth(1.2, 2.2, beta);
}

interface Skin {
  index: number[];
  weight: number[];
}

/** Pesos por altura: cabeça em cima, tronco no meio, quadril embaixo. */
function hairWeights(body: BodyMesh, y: number, skin: Skin) {
  const head = smooth(1.43, 1.56, y);
  const chest = (1 - head) * smooth(0.95, 1.3, y);
  const hips = 1 - head - chest;
  const list: [string, number][] = [
    ["Head", head],
    ["spine_03", chest * 0.75],
    ["neck_01", chest * 0.25 * smooth(1.3, 1.45, y)],
    ["spine_02", chest * 0.25 * (1 - smooth(1.3, 1.45, y))],
    ["pelvis", hips],
  ];
  const top = list.filter(([, w]) => w > 1e-4).slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
  for (let k = 0; k < 4; k++) {
    const entry = top[k];
    skin.index.push(entry ? body.bone(entry[0]) : 0);
    skin.weight.push(entry ? entry[1] / sum : 0);
  }
}

interface Lock {
  /** Caminho em cima da cabeça: de (φa, βa) a (φb, βb). */
  phiA: number;
  betaA: number;
  phiB: number;
  betaB: number;
  /** Posição lateral embaixo (−1 a 1) e camada (0 por dentro, 1 por fora). */
  u: number;
  layer: number;
  end: number;
  width: number;
  thick: number;
  phase: number;
  tone: number;
}

export function buildHair(body: BodyMesh, cloud: BodyCloud, spec: HairSpec): THREE.SkinnedMesh {
  const skull = new Skull(body);
  const rnd = random(5);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const skin: Skin = { index: [], weight: [] };
  const base = new THREE.Color(spec.color);
  const light = new THREE.Color(spec.light);
  const shade = new THREE.Color(spec.shade);

  // ---------------------------------------------------------------- calota
  {
    const PHI = 72;
    const ROWS = 30;
    const start = position.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i <= PHI; i++) {
        const phi = (i / PHI) * TAU;
        const beta = 0.02 + (hairline(phi) - 0.02) * (j / ROWS);
        const p = skull.at(phi, beta, lift(phi, beta));
        position.push(p.x, p.y, p.z);
        const n = p.clone().sub(skull.center).normalize();
        normal.push(n.x, n.y, n.z);
        const a = Math.atan2(Math.sin(phi), Math.cos(phi));
        const groove = Math.exp(-((a / 0.09) ** 2)) * (1 - smooth(0.5, 1.0, beta));
        const c = base.clone().lerp(light, 0.35 * (1 - beta / 2)).lerp(shade, 0.55 * groove);
        color.push(c.r, c.g, c.b);
        hairWeights(body, p.y, skin);
      }
    }
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < PHI; i++) {
        const a = start + j * (PHI + 1) + i;
        const b = a + 1;
        const d = a + PHI + 1;
        const e = d + 1;
        index.push(a, d, b, b, d, e);
      }
    }
  }

  // ---------------------------------------------------------------- mechas
  const locks: Lock[] = [];
  // Mechas largas de trás e dos lados, em duas camadas desencontradas. As de trás nascem no
  // cocuruto, as dos lados perto da risca: todas descem pela calota até a nuca ou atrás da orelha.
  const COLS = 7;
  for (const layer of [0, 1]) {
    for (let k = 0; k <= COLS; k++) {
      const u = -1 + (2 * (k + (layer ? 0.5 : 0))) / COLS;
      if (u > 1.0001) continue;
      const side = Math.sign(u) || 1;
      const au = Math.abs(u);
      const phiB = side * (Math.PI / 2 + (Math.PI / 2) * (1 - au) * 0.92);
      locks.push({
        phiA: side * (0.45 + (Math.PI - 0.75) * (1 - au)),
        betaA: 0.2 + 0.06 * rnd(),
        phiB,
        betaB: 1.95 + 0.2 * (1 - au),
        u,
        layer,
        end: THREE.MathUtils.lerp(spec.ends[0], spec.ends[1], 0.35 + 0.65 * (1 - au) * (0.7 + 0.3 * rnd())) + 0.05 * layer,
        width: 0.135 - 0.012 * layer + 0.01 * rnd(),
        thick: 0.042,
        phase: 0.15 * rnd(),
        tone: layer ? 0.2 + 0.25 * rnd() : -0.25 - 0.25 * rnd(),
      });
    }
  }
  // Volume dos lados: mechas de fora, que abrem mais.
  for (const side of [-1, 1]) {
    locks.push({
      phiA: side * 0.3,
      betaA: 0.25,
      phiB: side * 1.75,
      betaB: 1.95,
      u: side * 1.12,
      layer: 0.6,
      end: spec.ends[0] + 0.02,
      width: 0.13,
      thick: 0.045,
      phase: 0.1,
      tone: 0.05,
    });
  }
  // Mechas da frente: saem da risca, cobrem as têmporas e as orelhas e vão para trás dos ombros.
  for (const side of [-1, 1]) {
    for (const k of [0, 1]) {
      locks.push({
        phiA: side * (0.06 + 0.12 * k),
        betaA: 0.22 + 0.08 * k,
        phiB: side * (1.5 + 0.3 * k),
        betaB: 1.92 - 0.08 * k,
        u: side * (1.0 - 0.15 * k),
        layer: 1.5,
        end: spec.ends[0] + 0.1 + 0.08 * k,
        width: 0.1,
        thick: 0.036,
        phase: 0.2 + 0.1 * k,
        tone: 0.45,
      });
    }
  }

  const SAMPLES = 120;
  const RING = 12;
  for (const lock of locks) {
    const side = Math.sign(lock.u) || 1;
    // Caminho em cima da cabeça, deitado na calota.
    const ctrl: THREE.Vector3[] = [];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const phi = THREE.MathUtils.lerp(lock.phiA, lock.phiB, smooth(0, 1, t) * 0.6 + t * 0.4);
      const beta = THREE.MathUtils.lerp(lock.betaA, lock.betaB, t);
      // Rente à calota no alto da cabeça (o volume fica para baixo das orelhas).
      ctrl.push(skull.at(phi, beta, lift(phi, beta) + lock.thick * (-0.4 + 0.5 * smooth(0.25, 1, t)) + 0.003 * lock.layer));
    }
    // Queda: por trás dos ombros, abrindo para os lados, em ondas largas (todas no mesmo ritmo,
    // como um cabelo esculpido).
    const exit = ctrl[ctrl.length - 1]!;
    const levels = [1.5, 1.42, 1.33, 1.23, 1.12, 1.0, 0.88, 0.76, 0.64, 0.52, 0.4];
    const au = Math.min(1, Math.abs(lock.u));
    for (const y of levels) {
      if (y < lock.end + 0.03) break;
      // Meia largura do cabelo nessa altura.
      const half = THREE.MathUtils.lerp(0.13, spec.spread, Math.pow(smooth(1.47, 0.7, y), 0.7));
      let x = lock.u * half * (0.6 + 0.4 * au);
      x = THREE.MathUtils.lerp(exit.x, x, smooth(1.58, 1.36, y));
      const wave = 0.065 * smooth(1.36, 1.05, y) * Math.sin(((1.4 - y) / 0.38) * TAU + lock.phase * TAU);
      x += wave * (0.45 + 0.55 * au);
      const fallback = -0.15 - 0.03 * au - 0.03 * lock.layer;
      const behind = cloud.back(x, y, 0.05, 0.035) - 0.04 - 0.03 * lock.layer;
      let z = Math.min(fallback, behind);
      z = THREE.MathUtils.lerp(exit.z, z, smooth(1.6, 1.42, y));
      z -= 0.02 * Math.sin(((1.4 - y) / 0.38) * TAU + 1.6 + lock.phase * TAU);
      ctrl.push(new THREE.Vector3(x, y, z));
    }
    // Ponta: um cacho que vira para fora, afinando.
    const last = ctrl[ctrl.length - 1]!;
    ctrl.push(new THREE.Vector3(last.x + side * 0.03 * (0.3 + au), lock.end + 0.01, last.z - 0.008));
    ctrl.push(new THREE.Vector3(last.x + side * 0.055 * (0.3 + au), lock.end + 0.022, last.z - 0.01));

    const curve = new THREE.CatmullRomCurve3(ctrl, false, "centripetal");
    const frames = curve.getSpacedPoints(SAMPLES);
    const start = position.length / 3;
    const tone = lock.tone >= 0 ? base.clone().lerp(light, lock.tone) : base.clone().lerp(shade, -lock.tone);
    for (let s = 0; s <= SAMPLES; s++) {
      const t = s / SAMPLES;
      const p = frames[s]!;
      const tangent = curve.getTangentAt(Math.min(0.999, Math.max(0.001, t))).normalize();
      // Largura na direção "em volta" do corpo (ou da cabeça, em cima).
      const axis = p.y > 1.55 ? skull.center : new THREE.Vector3(0, p.y, -0.02);
      const radial = p.clone().sub(axis);
      radial.y = p.y > 1.55 ? radial.y : 0;
      radial.normalize();
      const bw = new THREE.Vector3().crossVectors(tangent, radial).normalize();
      const nw = new THREE.Vector3().crossVectors(bw, tangent).normalize();
      const swell = (0.45 + 0.55 * smooth(0, 0.12, t)) * (1 + 0.12 * Math.sin(t * Math.PI));
      const taper = 1 - 0.9 * Math.pow(smooth(0.78, 1, t), 1.6);
      const w = (lock.width / 2) * swell * taper;
      // Mechas achatadas na cabeça, cheias embaixo.
      const flat = 0.6 + 0.4 * smooth(1.62, 1.48, p.y);
      const h = (lock.thick / 2) * swell * (0.45 + 0.55 * taper) * flat;
      for (let k = 0; k < RING; k++) {
        const psi = (k / RING) * TAU;
        const c = Math.cos(psi);
        const sn = Math.sin(psi);
        const q = p.clone().addScaledVector(bw, c * w).addScaledVector(nw, sn * h);
        position.push(q.x, q.y, q.z);
        // Normal da elipse.
        const n = bw
          .clone()
          .multiplyScalar(c / Math.max(w, 1e-4))
          .addScaledVector(nw, sn / Math.max(h, 1e-4))
          .normalize();
        normal.push(n.x, n.y, n.z);
        // Sombra por dentro (lado do corpo) e luz nas pontas.
        const col = tone
          .clone()
          .lerp(shade, 0.35 * Math.max(0, -sn))
          .lerp(light, 0.25 * smooth(0.6, 1, t));
        color.push(col.r, col.g, col.b);
        hairWeights(body, q.y, skin);
      }
    }
    for (let s = 0; s < SAMPLES; s++) {
      for (let k = 0; k < RING; k++) {
        const a = start + s * RING + k;
        const b = start + s * RING + ((k + 1) % RING);
        const d = a + RING;
        const e = b + RING;
        index.push(a, d, b, b, d, e);
      }
    }
    // Tampa da ponta.
    const tipCenter = frames[SAMPLES]!;
    const tip = position.length / 3;
    position.push(tipCenter.x, tipCenter.y, tipCenter.z);
    const tn = curve.getTangentAt(0.999);
    normal.push(tn.x, tn.y, tn.z);
    color.push(tone.r, tone.g, tone.b);
    hairWeights(body, tipCenter.y, skin);
    for (let k = 0; k < RING; k++) index.push(start + SAMPLES * RING + k, tip, start + SAMPLES * RING + ((k + 1) % RING));
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skin.index, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skin.weight, 4));
  g.setIndex(index);
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.45,
    sheen: 0.35,
    sheenColor: new THREE.Color("#efe6ff"),
    sheenRoughness: 0.4,
    clearcoat: 0.15,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.name = "hair";
  mesh.bind(body.mesh.skeleton, body.mesh.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}
