import * as THREE from "three";
import { random, skin, skinned, smooth, type Bones, type Weights } from "./garments";
import { Skull } from "./hair";
import type { BodyMesh } from "./shell";
import { SkinLookup, TRUNK } from "./skinning";

/**
 * Penteados esculpidos para os outros heróis: a mesma calota justa à cabeça da Cassiopeia, com
 * mechas em forma de fita (largas, achatadas e com ponta) deitadas sobre ela. Cada mecha segue um
 * caminho na cabeça (de uma direção a outra, pela superfície) ou solto no ar (rabo de cavalo,
 * trança). Os pesos vêm da pele mais perto: a cabeça leva o que está nela, o tronco o que cai nas
 * costas.
 */

const TAU = Math.PI * 2;

export interface HairColors {
  color: string;
  light: string;
  shade: string;
  /** Brilho de veludo nas bordas. */
  sheen?: string;
}

export interface StrandOptions {
  width: number;
  thick: number;
  /** −1 sombra … 0 base … 1 luz. */
  tone?: number;
  /** Onde a ponta começa a afinar (fração do comprimento). */
  taper?: number;
  /** Largura na raiz (fração). */
  root?: number;
  /** Largura na ponta (fração). */
  tip?: number;
  samples?: number;
  ring?: number;
  /** Direção "de fora" para achatar a mecha. Padrão: a partir do centro da cabeça. */
  out?: (p: THREE.Vector3) => THREE.Vector3;
}

/** Direção (unitária) a partir do centro da cabeça, por φ (0 = frente, +x = esquerda do herói) e β (0 = topo). */
export function dir(phi: number, beta: number): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(beta) * Math.sin(phi), Math.cos(beta), Math.sin(beta) * Math.cos(phi));
}

function angles(d: THREE.Vector3): [number, number] {
  return [Math.atan2(d.x, d.z), Math.acos(THREE.MathUtils.clamp(d.y / d.length(), -1, 1))];
}

/** Linha do cabelo masculina: testa alta, acima das orelhas, nuca curta. */
export function maleHairline(phi: number): number {
  const a = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
  return 0.95 + 0.48 * smooth(0.3, 1.35, a) + 0.62 * smooth(1.7, 2.7, a);
}

/** Linha do cabelo feminina (a da Cassiopeia). */
export function femaleHairline(phi: number): number {
  const a = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
  return 1.1 + 0.7 * smooth(0.25, 1.45, a) + 0.05 * smooth(1.7, 3.0, a);
}

export class HairMesh {
  readonly skull: Skull;
  private readonly lookup: SkinLookup;
  private readonly cache = new Map<string, Weights>();
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];
  private readonly weights: Weights[] = [];
  readonly base: THREE.Color;
  readonly light: THREE.Color;
  readonly shade: THREE.Color;
  /** Altura da calota acima da cabeça (m), para as mechas deitarem por cima. */
  capLift: (phi: number, beta: number) => number = () => 0.004;

  constructor(
    readonly body: BodyMesh,
    private readonly bones: Bones,
    readonly colors: HairColors,
  ) {
    this.skull = new Skull(body);
    this.lookup = new SkinLookup(body, TRUNK);
    this.base = new THREE.Color(colors.color);
    this.light = new THREE.Color(colors.light);
    this.shade = new THREE.Color(colors.shade);
  }

  /** Pesos da pele mais perto (em cache por centímetro). */
  weightAt(p: THREE.Vector3): Weights {
    const key = `${Math.round(p.x * 100)},${Math.round(p.y * 100)},${Math.round(p.z * 100)}`;
    let w = this.cache.get(key);
    if (!w) {
      w = this.lookup.at(p, 0.05);
      this.cache.set(key, w);
    }
    return w;
  }

  tone(t: number): THREE.Color {
    return t >= 0 ? this.base.clone().lerp(this.light, t) : this.base.clone().lerp(this.shade, -t);
  }

  /** Ponto na cabeça, por cima da calota. */
  on(phi: number, beta: number, lift = 0): THREE.Vector3 {
    return this.skull.at(phi, beta, this.capLift(phi, beta) + lift);
  }

  /**
   * Caminho deitado na cabeça, da direção `a` à `b` pelo arco mais curto, a `lift(t)` acima da
   * calota.
   */
  scalpPath(a: THREE.Vector3, b: THREE.Vector3, lift: (t: number) => number, n = 7): THREE.Vector3[] {
    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
    const out: THREE.Vector3[] = [];
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      const q = qa.clone().slerp(qb, t);
      const d = a.clone().normalize().applyQuaternion(q);
      const [phi, beta] = angles(d);
      out.push(this.on(phi, beta, lift(t)));
    }
    return out;
  }

  /** Calota justa até a linha do cabelo. */
  cap(hairline: (phi: number) => number, lift: (phi: number, beta: number) => number, tone = 0) {
    this.capLift = lift;
    const PHI = 72;
    const ROWS = 30;
    const start = this.position.length / 3;
    const c = this.tone(tone);
    for (let j = 0; j <= ROWS; j++) {
      for (let i = 0; i <= PHI; i++) {
        const phi = (i / PHI) * TAU;
        const beta = 0.02 + (hairline(phi) - 0.02) * (j / ROWS);
        const p = this.skull.at(phi, beta, lift(phi, beta));
        this.position.push(p.x, p.y, p.z);
        const n = p.clone().sub(this.skull.center).normalize();
        this.normal.push(n.x, n.y, n.z);
        const col = c.clone().lerp(this.light, 0.25 * (1 - beta / 2)).lerp(this.shade, 0.3 * smooth(1.2, 2, beta));
        this.color.push(col.r, col.g, col.b);
        this.weights.push(this.weightAt(p));
      }
    }
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < PHI; i++) {
        const a = start + j * (PHI + 1) + i;
        this.index.push(a, a + PHI + 1, a + 1, a + 1, a + PHI + 1, a + PHI + 2);
      }
    }
  }

  /** Mecha: fita achatada ao longo de uma curva, com raiz mais fina e ponta afinando. */
  strand(ctrl: THREE.Vector3[], o: StrandOptions) {
    const SAMPLES = o.samples ?? 40;
    const RING = o.ring ?? 10;
    const taperFrom = o.taper ?? 0.55;
    const root = o.root ?? 0.6;
    const tipW = o.tip ?? 0.06;
    const curve = new THREE.CatmullRomCurve3(ctrl, false, "centripetal");
    const pts = curve.getSpacedPoints(SAMPLES);
    const tone = this.tone(o.tone ?? 0);
    const center = this.skull.center;
    const outOf = o.out ?? ((p: THREE.Vector3) => p.clone().sub(center));
    const start = this.position.length / 3;
    const bw = new THREE.Vector3();
    const nw = new THREE.Vector3();
    let lastBw: THREE.Vector3 | null = null;
    for (let s = 0; s <= SAMPLES; s++) {
      const t = s / SAMPLES;
      const p = pts[s]!;
      const tangent = curve.getTangentAt(THREE.MathUtils.clamp(t, 0.001, 0.999)).normalize();
      const out = outOf(p).normalize();
      bw.crossVectors(tangent, out);
      if (bw.lengthSq() < 1e-6) bw.copy(lastBw ?? new THREE.Vector3(1, 0, 0));
      bw.normalize();
      if (lastBw && bw.dot(lastBw) < 0) bw.negate();
      lastBw = bw.clone();
      nw.crossVectors(bw, tangent).normalize();
      const swell = root + (1 - root) * smooth(0, 0.18, t);
      const taper = 1 - (1 - tipW) * Math.pow(smooth(taperFrom, 1, t), 1.2);
      const w = (o.width / 2) * swell * taper;
      const h = (o.thick / 2) * swell * (0.5 + 0.5 * taper);
      const weights = this.weightAt(p);
      for (let k = 0; k < RING; k++) {
        const psi = (k / RING) * TAU;
        const c = Math.cos(psi);
        const sn = Math.sin(psi);
        const q = p.clone().addScaledVector(bw, c * w).addScaledVector(nw, sn * h);
        this.position.push(q.x, q.y, q.z);
        const n = bw
          .clone()
          .multiplyScalar(c / Math.max(w, 1e-4))
          .addScaledVector(nw, sn / Math.max(h, 1e-4))
          .normalize();
        this.normal.push(n.x, n.y, n.z);
        const col = tone
          .clone()
          .lerp(this.shade, 0.4 * Math.max(0, -sn))
          .lerp(this.light, 0.18 * Math.max(0, sn) + 0.2 * smooth(0.7, 1, t));
        this.color.push(col.r, col.g, col.b);
        this.weights.push(weights);
      }
    }
    for (let s = 0; s < SAMPLES; s++) {
      for (let k = 0; k < RING; k++) {
        const a = start + s * RING + k;
        const b = start + s * RING + ((k + 1) % RING);
        this.index.push(a, a + RING, b, b, a + RING, b + RING);
      }
    }
    // Tampas da raiz e da ponta.
    for (const [s, flip] of [
      [0, true],
      [SAMPLES, false],
    ] as const) {
      const p = pts[s]!;
      const tip = this.position.length / 3;
      this.position.push(p.x, p.y, p.z);
      const tn = curve.getTangentAt(s === 0 ? 0.001 : 0.999);
      if (flip) tn.negate();
      this.normal.push(tn.x, tn.y, tn.z);
      this.color.push(tone.r, tone.g, tone.b);
      this.weights.push(this.weightAt(p));
      const ring = start + s * RING;
      for (let k = 0; k < RING; k++) {
        const a = ring + k;
        const b = ring + ((k + 1) % RING);
        if (flip) this.index.push(a, b, tip);
        else this.index.push(a, tip, b);
      }
    }
  }

  /** Malha pronta, presa ao esqueleto. */
  mesh(name = "hair"): THREE.SkinnedMesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    skin(g, this.bones, this.weights);
    const material = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.45,
      sheen: 0.35,
      sheenColor: new THREE.Color(this.colors.sheen ?? this.colors.light),
      sheenRoughness: 0.4,
      clearcoat: 0.15,
      clearcoatRoughness: 0.4,
      side: THREE.DoubleSide,
    });
    return skinned(g, material, this.bones, name);
  }
}

// ------------------------------------------------------------------ cabelo curto

export interface ShortHairSpec {
  hairline?: (phi: number) => number;
  /** Quanto as mechas de trás e dos lados passam da linha do cabelo (rad de β). */
  length: number;
  /** Quanto as pontas saem da cabeça (m): 0 penteado, 0,02 arrepiado. */
  spike: number;
  /** Volume da calota no alto (m). */
  volume: number;
  /** Para onde a franja cai: φ do centro dela (rad, + = esquerda do herói). */
  sweep: number;
  /** Até onde a franja desce (β na testa; a sobrancelha fica perto de 1,45). */
  fringe: number;
  /** Largura da franja (rad de φ). */
  fringeSpread?: number;
  /** Redemoinho (φ, β). */
  whorl?: [number, number];
  width?: number;
  thick?: number;
  seed?: number;
  /** Mechas que caem na frente das orelhas (costeletas), comprimento em β. */
  sideburns?: number;
}

export function shortHair(h: HairMesh, s: ShortHairSpec) {
  const hairline = s.hairline ?? maleHairline;
  const rnd = random(s.seed ?? 11);
  const width = s.width ?? 0.05;
  const thick = s.thick ?? 0.016;
  h.cap(hairline, (phi, beta) => {
    const edge = smooth(hairline(phi), hairline(phi) - 0.4, beta);
    return 0.003 + s.volume * edge * (1 - smooth(0.4, 1.6, beta) * 0.6);
  });
  const whorl = dir(...(s.whorl ?? [Math.PI, 0.55]));
  const spikeLift = (from: number, amount: number) => (t: number) => thick * 0.35 + amount * Math.pow(smooth(from, 1, t), 1.5);

  // Mechas de trás e dos lados, em três camadas: as de baixo chegam à linha do cabelo, as de cima
  // nascem mais perto do redemoinho e cobrem a raiz das de baixo.
  const layers = [
    { from: 0.55, count: 22, reach: 1.0 },
    { from: 0.25, count: 18, reach: 0.82 },
    { from: 0.0, count: 12, reach: 0.6 },
  ];
  layers.forEach((layer, li) => {
    for (let k = 0; k < layer.count; k++) {
      const phi = ((k + 0.5 * li + 0.3 * rnd()) / layer.count) * TAU;
      const a = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
      // A frente é da franja.
      if (a < 0.9 && li < 2) continue;
      const end = hairline(phi) + s.length * (0.6 + 0.4 * smooth(1.2, 2.8, a)) * (0.8 + 0.3 * rnd());
      const beta = THREE.MathUtils.lerp(0.35, end, layer.reach);
      const target = dir(phi, beta);
      const startDir = whorl.clone().lerp(target, layer.from).normalize();
      const path = h.scalpPath(startDir, target, spikeLift(0.55, s.spike * (0.6 + 0.6 * rnd())), 8);
      h.strand(path, { width: width * (0.9 + 0.3 * rnd()), thick, tone: (li - 1) * 0.25 + 0.2 * (rnd() - 0.5), taper: 0.45, samples: 32, ring: 8 });
    }
  });

  // Franja: nasce no alto e cai sobre a testa, puxada para um lado.
  const spread = s.fringeSpread ?? 1.4;
  const FRINGE = 9;
  for (let k = 0; k < FRINGE; k++) {
    const u = k / (FRINGE - 1) - 0.5;
    const phiEnd = s.sweep * 0.5 + u * spread;
    const len = s.fringe - 0.12 * Math.abs(u) * 2 + 0.05 * (rnd() - 0.5);
    const end = dir(phiEnd + s.sweep * 0.3, Math.min(len, hairline(phiEnd) + 0.5));
    const start = dir(phiEnd * 0.4 - s.sweep * 0.2, 0.28 + 0.1 * rnd());
    const path = h.scalpPath(start, end, spikeLift(0.7, s.spike * 0.5 * (0.5 + rnd())), 9);
    h.strand(path, { width: width * (1.05 + 0.25 * rnd()), thick: thick * 1.1, tone: 0.25 + 0.25 * rnd(), taper: 0.5, samples: 36, ring: 8 });
  }
  // Costeletas.
  if (s.sideburns) {
    for (const side of [-1, 1]) {
      const start = dir(side * 1.0, 0.9);
      const end = dir(side * 1.28, hairline(side * 1.28) + s.sideburns);
      h.strand(h.scalpPath(start, end, () => thick * 0.3, 6), { width: width * 0.8, thick: thick * 0.8, tone: -0.1, taper: 0.5, samples: 24, ring: 8 });
    }
  }
}

// ------------------------------------------------------------------ cabelo preso

export interface PulledSpec {
  hairline?: (phi: number) => number;
  /** Para onde tudo é puxado (φ, β): o nó do rabo de cavalo ou do coque. */
  tie: [number, number];
  width?: number;
  thick?: number;
  seed?: number;
}

/** Cabelo puxado para um ponto (rabo de cavalo, coque): mechas rentes da linha do cabelo até o nó. */
export function pulledBack(h: HairMesh, s: PulledSpec): THREE.Vector3 {
  const hairline = s.hairline ?? femaleHairline;
  const rnd = random(s.seed ?? 7);
  const width = s.width ?? 0.06;
  const thick = s.thick ?? 0.012;
  h.cap(hairline, (phi, beta) => 0.004 + 0.004 * smooth(hairline(phi), hairline(phi) - 0.4, beta));
  const tie = dir(...s.tie);
  const COUNT = 30;
  for (let k = 0; k < COUNT; k++) {
    const phi = ((k + 0.4 * rnd()) / COUNT) * TAU;
    const from = dir(phi, hairline(phi) - 0.04);
    if (from.angleTo(tie) < 0.3) continue;
    const path = h.scalpPath(from, tie, (t) => thick * 0.4 + 0.004 * Math.sin(t * Math.PI), 9);
    h.strand(path, { width, thick, tone: 0.3 * (rnd() - 0.5), root: 0.9, taper: 0.85, tip: 0.5, samples: 30, ring: 8 });
  }
  const [phi, beta] = s.tie;
  return h.on(phi, beta, 0.01);
}

/** Feixe de mechas que sai de um ponto e segue um caminho (rabo de cavalo, mechas soltas). */
export function tail(h: HairMesh, path: THREE.Vector3[], o: { count: number; spread: number; flare: number; width: number; thick: number; seed?: number; wave?: number }) {
  const rnd = random(o.seed ?? 3);
  const curve = new THREE.CatmullRomCurve3(path, false, "centripetal");
  const pts = curve.getSpacedPoints(16);
  for (let k = 0; k < o.count; k++) {
    const a = (k / o.count) * TAU + rnd() * 0.5;
    const r = o.spread * (0.4 + 0.6 * rnd());
    const phase = rnd() * TAU;
    const ctrl = pts.map((p, i) => {
      const t = i / (pts.length - 1);
      const tangent = curve.getTangentAt(Math.min(0.999, Math.max(0.001, t)));
      const side = new THREE.Vector3(0, 1, 0).cross(tangent);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const up = new THREE.Vector3().crossVectors(tangent, side).normalize();
      const open = r * (1 + o.flare * smooth(0.1, 0.8, t)) * (1 - 0.6 * smooth(0.85, 1, t));
      const wave = (o.wave ?? 0.015) * Math.sin(t * 7 + phase) * smooth(0.2, 0.6, t);
      return p
        .clone()
        .addScaledVector(side, Math.cos(a) * open + wave)
        .addScaledVector(up, Math.sin(a) * open * 0.7);
    });
    h.strand(ctrl, {
      width: o.width * (0.85 + 0.3 * rnd()),
      thick: o.thick,
      tone: 0.4 * (rnd() - 0.5),
      root: 0.8,
      taper: 0.55 + 0.2 * rnd(),
      samples: 48,
      ring: 10,
      out: (p) => p.clone().sub(curve.getPointAt(0.5)).setY(0),
    });
  }
}

/** Trança: gomos alternados ao longo de um caminho. */
export function braid(h: HairMesh, path: THREE.Vector3[], o: { width: number; lobes: number; thick: number; taper?: number }) {
  const curve = new THREE.CatmullRomCurve3(path, false, "centripetal");
  for (let k = 0; k < o.lobes; k++) {
    const t0 = k / o.lobes;
    const t1 = (k + 1.6) / o.lobes;
    const tm = Math.min(1, (t0 + t1) / 2);
    const shrink = 1 - (o.taper ?? 0.5) * tm;
    const w = o.width * shrink;
    const p0 = curve.getPointAt(Math.min(1, t0));
    const p1 = curve.getPointAt(Math.min(1, t1));
    const pm = curve.getPointAt(tm);
    const tangent = curve.getTangentAt(Math.min(0.999, tm));
    const out = pm.clone().setY(0).normalize();
    if (out.lengthSq() < 1e-4) out.set(0, 0, -1);
    const side = new THREE.Vector3().crossVectors(tangent, out).normalize();
    const s = k % 2 ? 1 : -1;
    const ctrl = [
      p0.clone().addScaledVector(side, s * w * 0.45),
      pm.clone().addScaledVector(side, s * w * 0.05).addScaledVector(out, o.thick * 0.35),
      p1.clone().addScaledVector(side, -s * w * 0.4),
    ];
    h.strand(ctrl, { width: w * 0.75, thick: o.thick * shrink, tone: 0.15 * s, root: 0.55, taper: 0.6, tip: 0.35, samples: 14, ring: 10, out: () => out });
  }
}

/** Coque: mechas enroladas em volta de um centro. */
export function bun(h: HairMesh, center: THREE.Vector3, axis: THREE.Vector3, radius: number, o: { width: number; thick: number; seed?: number }) {
  const rnd = random(o.seed ?? 5);
  const z = axis.clone().normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
  const y = new THREE.Vector3().crossVectors(z, x);
  const LOOPS = 7;
  for (let k = 0; k < LOOPS; k++) {
    const tilt = (k / LOOPS) * Math.PI;
    const r = radius * (0.7 + 0.25 * rnd());
    const ctrl: THREE.Vector3[] = [];
    for (let s = 0; s <= 10; s++) {
      const a = (s / 10) * TAU * 0.85 + tilt;
      const lat = Math.sin(tilt * 2 + s * 0.4) * 0.45;
      ctrl.push(
        center
          .clone()
          .addScaledVector(x, Math.cos(a) * r * Math.cos(lat))
          .addScaledVector(y, Math.sin(a) * r * Math.cos(lat))
          .addScaledVector(z, Math.sin(lat) * r * 0.8 + radius * 0.2),
      );
    }
    h.strand(ctrl, { width: o.width, thick: o.thick, tone: 0.3 * (rnd() - 0.4), root: 0.7, taper: 0.8, tip: 0.3, samples: 40, ring: 8, out: (p) => p.clone().sub(center) });
  }
}
