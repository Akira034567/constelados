import * as THREE from "three";
import { starColor, starSize, type Constellation } from "../game/data/constellations";
import { smooth } from "./garments";
import { gem, glowMaterial, plate, starGeometry } from "./props";

/**
 * Armas e emblemas dos heróis. As constelações entram com o desenho real: escala uniforme e no
 * máximo rotação, nunca espelho nem esticão.
 */

// ------------------------------------------------------------------ constelação no plano

export interface Figure {
  /** Estrelas no plano (x à direita, y para cima), centradas; o maior lado mede 1. */
  points: THREE.Vector2[];
  lines: [number, number][];
  width: number;
  height: number;
}

/** O desenho da constelação como se vê no céu, girado por `angle` (rad, anti-horário). */
export function figure(c: Constellation, angle = 0): Figure {
  let pts = c.stars.map((s) => new THREE.Vector2(s.x, -s.y).rotateAround(new THREE.Vector2(), angle));
  const box = new THREE.Box2().setFromPoints(pts);
  const size = box.getSize(new THREE.Vector2());
  const center = box.getCenter(new THREE.Vector2());
  const scale = 1 / Math.max(size.x, size.y);
  pts = pts.map((p) => p.clone().sub(center).multiplyScalar(scale));
  return { points: pts, lines: c.lines, width: size.x * scale, height: size.y * scale };
}

/** Ângulo que deixa a constelação mais comprida na vertical (ou na horizontal). */
export function uprightAngle(c: Constellation, vertical = true): number {
  let best = 0;
  let bestScore = -Infinity;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI;
    const f = figure(c, a);
    const score = vertical ? f.height / f.width : f.width / f.height;
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8, 1, true), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

export interface FigureStyle {
  /** Tamanho do maior lado (m). */
  size: number;
  angle?: number;
  /** Onde cada ponto do plano vai parar (superfície curva): posição e normal. Padrão: plano z = 0. */
  place?: (x: number, y: number) => { p: THREE.Vector3; n: THREE.Vector3 };
  line: THREE.Material;
  lineRadius: number;
  /** Tamanho das estrelas (m, a de primeira grandeza). */
  star: number;
  /** Estrelas na cor real (B−V) ou brancas. */
  trueColor?: boolean;
  glow?: number;
}

/** A constelação como estrelas de luz ligadas por fios (de ouro ou de luz). */
export function figureMesh(c: Constellation, style: FigureStyle): THREE.Group {
  const f = figure(c, style.angle ?? 0);
  const place = style.place ?? ((x: number, y: number) => ({ p: new THREE.Vector3(x, y, 0), n: new THREE.Vector3(0, 0, 1) }));
  const group = new THREE.Group();
  const at = f.points.map((p) => place(p.x * style.size, p.y * style.size));
  for (const [i, j] of f.lines) {
    const a = at[i]!;
    // Segmentos curtos para acompanhar a curva.
    const steps = 6;
    let prev = a.p.clone().addScaledVector(a.n, style.lineRadius);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = THREE.MathUtils.lerp(f.points[i]!.x, f.points[j]!.x, t) * style.size;
      const y = THREE.MathUtils.lerp(f.points[i]!.y, f.points[j]!.y, t) * style.size;
      const q = place(x, y);
      const next = q.p.clone().addScaledVector(q.n, style.lineRadius);
      group.add(rod(prev, next, style.lineRadius, style.line));
      prev = next;
    }
  }
  c.stars.forEach((star, k) => {
    const size = style.star * (0.45 + 0.4 * starSize(star.mag));
    const color = style.trueColor ? starColor(star.bv) : "#fbf6ff";
    const m = new THREE.Mesh(starGeometry(size * 0.8, size, size * 0.14, 0.18), glowMaterial(new THREE.Color(color), style.glow ?? 3.2));
    const { p, n } = at[k]!;
    m.position.copy(p).addScaledVector(n, size * 0.12 + style.lineRadius);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    m.name = star.name ?? star.desig ?? "";
    group.add(m);
  });
  return group;
}

// ------------------------------------------------------------------ lança

export interface SpearSpec {
  /** Do punho para baixo e para cima (m). */
  below: number;
  above: number;
  blade: number;
  wood: THREE.Material;
  metal: THREE.Material;
  gold: THREE.Material;
  /** Tufo embaixo da lâmina. */
  tuft?: THREE.Material;
}

/** Lança de pé: o punho na origem, a ponta em +y. A lâmina é uma folha com nervura. */
export function spear(spec: SpearSpec): THREE.Group {
  const g = new THREE.Group();
  const R = 0.014;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.1, spec.below + spec.above, 12), spec.wood);
  shaft.position.y = (spec.above - spec.below) / 2;
  g.add(shaft);
  // Anéis de ouro e o pé.
  for (const y of [spec.above - 0.02, spec.above - 0.09, 0.09, -0.08, -spec.below + 0.03]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 1.15, R * 0.35, 8, 20), spec.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  const foot = new THREE.Mesh(new THREE.ConeGeometry(R * 1.2, 0.05, 12), spec.gold);
  foot.rotation.x = Math.PI;
  foot.position.y = -spec.below - 0.02;
  g.add(foot);
  // Encaixe e lâmina em folha.
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.9, R * 1.3, 0.07, 12), spec.gold);
  socket.position.y = spec.above + 0.035;
  g.add(socket);
  const L = spec.blade;
  const W = L * 0.24;
  const leaf = (u: number, v: number) => {
    const half = (W / 2) * Math.pow(Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.95), 0.8) * (1 - 0.5 * smooth(0.6, 1, v)) + 0.004 * (1 - v);
    const x = (2 * u - 1) * half;
    // Nervura no meio: a lâmina engrossa no centro.
    return new THREE.Vector3(x, v * L, 0.006 * (1 - Math.abs(2 * u - 1)) ** 2);
  };
  const blade = new THREE.Mesh(plate(leaf, 8, 24, 0.006), spec.metal);
  blade.position.y = spec.above + 0.065;
  g.add(blade);
  // Asas do encaixe (orelhas de lince).
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 4), spec.gold);
    wing.position.set(s * 0.022, spec.above + 0.06, 0);
    wing.rotation.z = -s * 0.9;
    g.add(wing);
  }
  if (spec.tuft) {
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.11, 6), spec.tuft);
      t.position.set(Math.cos(a) * 0.016, spec.above - 0.045, Math.sin(a) * 0.016);
      t.rotation.set(Math.sin(a) * 0.35 + Math.PI, 0, -Math.cos(a) * 0.35);
      g.add(t);
    }
  }
  return g;
}

// ------------------------------------------------------------------ escudo-torre

export interface ShieldSpec {
  width: number;
  height: number;
  /** Raio da curva (m). */
  curve: number;
  face: THREE.Material;
  panel: THREE.Material;
  rim: THREE.Material;
  constellation: Constellation;
  line: THREE.Material;
}

/** Contorno do escudo (fração da meia largura por altura 0–1): arco em cima, cantos chanfrados embaixo. */
function shieldWidth(v: number): number {
  if (v > 0.78) return Math.sqrt(Math.max(0, 1 - ((v - 0.78) / 0.22) ** 2));
  return 0.86 + 0.14 * smooth(0, 0.14, v);
}

/** Escudo-torre curvo, frente para +z, centro na origem. Tem o painel do meio e a constelação de ouro e luz. */
export function towerShield(spec: ShieldSpec): THREE.Group {
  const { width: W, height: H, curve: R } = spec;
  const g = new THREE.Group();
  const surf = (scale: number, lift: number) => (u: number, v: number) => {
    const x = (2 * u - 1) * (W / 2) * scale * shieldWidth(v);
    const a = x / R;
    const y = (v - 0.5) * H * scale + (1 - scale) * 0.02;
    return new THREE.Vector3((R + lift) * Math.sin(a), y, (R + lift) * Math.cos(a) - R);
  };
  g.add(new THREE.Mesh(plate(surf(1, 0), 16, 28, 0.018), spec.face));
  g.add(new THREE.Mesh(plate(surf(0.82, 0.011), 14, 24, 0.006), spec.panel));
  // Aro de ouro: sobe pelo lado esquerdo, faz o arco, desce pelo direito e volta pela base.
  const ring: THREE.Vector3[] = [];
  for (let k = 0; k <= 40; k++) ring.push(surf(1, 0.004)(0, (k / 40) * 0.78));
  for (let k = 1; k <= 40; k++) {
    const ang = Math.PI * (1 - k / 40);
    const x = (Math.cos(ang) * W) / 2;
    const y = (0.78 + 0.22 * Math.sin(ang) - 0.5) * H;
    const a = x / R;
    ring.push(new THREE.Vector3((R + 0.004) * Math.sin(a), y, (R + 0.004) * Math.cos(a) - R));
  }
  for (let k = 39; k >= 0; k--) ring.push(surf(1, 0.004)(1, (k / 40) * 0.78));
  for (let k = 1; k < 20; k++) ring.push(surf(1, 0.004)(1 - k / 20, 0));
  const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true, "centripetal"), 200, 0.012, 8, true), spec.rim);
  g.add(rim);
  // Rebites no aro.
  for (let k = 0; k < ring.length; k += 9) {
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), spec.rim);
    stud.position.copy(ring[k]!);
    stud.position.z += 0.008;
    g.add(stud);
  }
  // Constelação no painel: em pé, do tamanho do painel.
  const c = spec.constellation;
  const angle = uprightAngle(c, true);
  const f = figure(c, angle);
  const size = Math.min((H * 0.62) / f.height, (W * 0.62) / f.width);
  const place = (x: number, y: number) => {
    const a = x / R;
    const r = R + 0.017;
    return { p: new THREE.Vector3(r * Math.sin(a), y - 0.01, r * Math.cos(a) - R), n: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)) };
  };
  g.add(figureMesh(c, { size, angle, place, line: spec.line, lineRadius: 0.004, star: 0.05, trueColor: true, glow: 2.6 }));
  // Olho de lince no alto: amêndoa de ouro com a pedra âmbar.
  const eye = new THREE.Group();
  const almond = new THREE.Shape();
  almond.moveTo(-0.05, 0);
  almond.quadraticCurveTo(0, 0.04, 0.05, 0);
  almond.quadraticCurveTo(0, -0.04, -0.05, 0);
  eye.add(new THREE.Mesh(new THREE.ExtrudeGeometry(almond, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), spec.rim));
  const stone = gem(0.03, 0.03, "#f0a020");
  stone.position.z = 0.012;
  eye.add(stone);
  eye.position.set(0, H * 0.36, 0.022);
  g.add(eye);
  // Alças atrás.
  for (const y of [-0.12, 0.12]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.02), spec.face);
    strap.position.set(0, y, -0.02);
    g.add(strap);
  }
  return g;
}

// ------------------------------------------------------------------ adaga crescente

/**
 * Adaga de lâmina crescente (garra de corvo): o cabo em ±y com o centro do punho na origem; a
 * lâmina nasce na ponta −y e curva para +x, afinando até a ponta. Frente da lâmina em +z.
 */
export function crescentDagger(m: { blade: THREE.Material; edge: THREE.Material; grip: THREE.Material; metal: THREE.Material }, size = 1): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * size, 0.013 * size, 0.1 * size, 10), m.grip);
  g.add(handle);
  // Faixas de couro no cabo.
  for (let k = 0; k < 4; k++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.0135 * size, 0.0025 * size, 6, 16), m.grip);
    band.rotation.x = Math.PI / 2;
    band.position.y = (-0.035 + k * 0.023) * size;
    g.add(band);
  }
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.016 * size, 12, 10), m.metal);
  pommel.position.y = 0.058 * size;
  g.add(pommel);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.05 * size, 0.012 * size, 0.026 * size), m.metal);
  guard.position.y = -0.056 * size;
  g.add(guard);
  // Lâmina: arco de raio R a partir da ponta do cabo, largura afinando.
  const R = 0.1 * size;
  const y0 = -0.062 * size;
  const SPAN = 1.9;
  const surf = (inset: number) => (u: number, v: number) => {
    const a = Math.PI + v * SPAN;
    const w = (0.03 * Math.pow(1 - v, 0.7) + 0.002) * size - inset;
    const r = R + (u - 0.5) * Math.max(0.001, w);
    return new THREE.Vector3(R + r * Math.cos(a), y0 + r * Math.sin(a), 0);
  };
  g.add(new THREE.Mesh(plate(surf(0), 4, 30, 0.005 * size), m.blade));
  // Fio de luz na borda de fora.
  const edge: THREE.Vector3[] = [];
  for (let k = 0; k <= 30; k++) {
    const v = k / 30;
    const a = Math.PI + v * SPAN;
    const w = (0.03 * Math.pow(1 - v, 0.7) + 0.002) * size;
    const r = R - w / 2;
    edge.push(new THREE.Vector3(R + r * Math.cos(a), y0 + r * Math.sin(a), 0));
  }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 40, 0.0022 * size, 6, false), m.edge));
  return g;
}

// ------------------------------------------------------------------ arco e flechas

/** Tubo que afina: raio por fração do comprimento. */
export function taperedTube(points: THREE.Vector3[], radius: (t: number) => number, material: THREE.Material, segments = 48, ring = 10): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const g = new THREE.TubeGeometry(curve, segments, 1, ring, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  // Reescala cada anel em volta do centro da curva.
  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    const c = curve.getPointAt(t);
    const r = radius(t);
    for (let k = 0; k <= ring; k++) {
      const i = s * (ring + 1) + k;
      p.fromBufferAttribute(pos, i).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

/**
 * Arco recurvo em pé: o punho na origem, as pontas em ±y, a barriga do arco para −z (para o
 * arqueiro) e as pontas recurvadas para a frente (+z). A corda é de luz.
 */
export function recurveBow(height: number, m: { limb: THREE.Material; grip: THREE.Material; string: THREE.Material; tip?: THREE.Material }): THREE.Group {
  const g = new THREE.Group();
  const H = height / 2;
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= 24; k++) {
    const t = (k / 24) * 2 - 1;
    const a = Math.abs(t);
    const z = 0.11 * height * (a * a - 1) * 0.5 + 0.07 * height * smooth(0.78, 1, a) ** 1.5;
    pts.push(new THREE.Vector3(0, t * H, z));
  }
  g.add(taperedTube(pts, (t) => 0.004 + 0.012 * (1 - Math.abs(2 * t - 1)) ** 0.6, m.limb, 80));
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.11, 12), m.grip);
  grip.position.z = pts[12]!.z;
  g.add(grip);
  const top = pts[0]!;
  const bottom = pts[24]!;
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, top.distanceTo(bottom), 6), m.string);
  string.position.copy(top).add(bottom).multiplyScalar(0.5);
  g.add(string);
  if (m.tip) {
    for (const p of [top, bottom]) {
      const tip = new THREE.Mesh(starGeometry(0.03, 0.04, 0.006), m.tip);
      tip.position.copy(p);
      g.add(tip);
    }
  }
  g.userData.string = string;
  return g;
}

/** Flecha de luz: haste, ponta em estrela e penas de luz. Ponta em +y, comprimento `length`, base na origem. */
export function lightArrow(length: number, m: { shaft: THREE.Material; head: THREE.Material; fletch: THREE.Material }): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, length, 6), m.shaft);
  shaft.position.y = length / 2;
  g.add(shaft);
  const head = new THREE.Mesh(starGeometry(0.03, 0.06, 0.006, 0.16), m.head);
  head.position.y = length + 0.02;
  g.add(head);
  for (let k = 0; k < 3; k++) {
    const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.07), m.fletch);
    vane.position.set(0, 0.05, 0);
    vane.rotation.y = (k / 3) * Math.PI;
    vane.translateX(0.011);
    g.add(vane);
  }
  return g;
}

/** Aljava: tubo de couro com aros, cheio de flechas (as pontas para cima). Boca em +y, base na origem. */
export function quiver(height: number, m: { body: THREE.Material; rim: THREE.Material; arrow: { shaft: THREE.Material; head: THREE.Material; fletch: THREE.Material } }, arrows = 5): THREE.Group {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, height, 16, 1, true), m.body);
  tube.position.y = height / 2;
  g.add(tube);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), m.body);
  bottom.rotation.x = Math.PI / 2;
  g.add(bottom);
  for (const y of [0.02, height * 0.5, height - 0.01]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035 + (0.01 * y) / height + 0.002, 0.004, 8, 24), m.rim);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  for (let k = 0; k < arrows; k++) {
    const a = (k / arrows) * Math.PI * 2;
    // As flechas vão com a ponta para baixo dentro da aljava: só as penas aparecem em cima.
    const arrow = lightArrow(height * 1.05, m.arrow);
    arrow.rotation.x = Math.PI;
    arrow.position.set(Math.cos(a) * 0.02, height + 0.12 + 0.02 * (k % 2), Math.sin(a) * 0.02);
    g.add(arrow);
  }
  return g;
}

// ------------------------------------------------------------------ quitina e ferrão

/**
 * Ombreira de quitina: placas curvas sobrepostas, como os gomos da cauda do escorpião. Centro no
 * alto do ombro; `side` = +1 esquerda do herói (x > 0). Cada placa tem um friso de ouro.
 */
export function chitinPauldron(side: 1 | -1, shell: THREE.Material, rim: THREE.Material, plates = 3): THREE.Group {
  const g = new THREE.Group();
  for (let k = 0; k < plates; k++) {
    const R = 0.085 + 0.012 * k;
    const y0 = 0.03 - 0.035 * k;
    const surf = (u: number, v: number) => {
      // Arco em volta do ombro (de trás para a frente) e caindo para fora.
      const a = (u - 0.5) * 2.4;
      const b = 0.15 + v * 1.0;
      return new THREE.Vector3(side * R * Math.sin(b), y0 + R * Math.cos(b) - 0.06, R * Math.sin(a) * 0.9).add(new THREE.Vector3(side * 0.01 * k, 0, 0));
    };
    const m = new THREE.Mesh(plate((u, v) => {
      const p = surf(u, v);
      const a = (u - 0.5) * 2.4;
      // Abre em leque: o arco da frente e de trás acompanha a curva do ombro.
      return new THREE.Vector3(p.x * (0.6 + 0.4 * Math.cos(a)), p.y, p.z);
    }, 16, 8, 0.008), shell);
    g.add(m);
    const edge: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const p = surf(u, 1);
      const a = (u - 0.5) * 2.4;
      edge.push(new THREE.Vector3(p.x * (0.6 + 0.4 * Math.cos(a)), p.y, p.z));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 32, 0.0045, 6, false), rim));
  }
  return g;
}

/**
 * Espada-ferrão: lâmina de agulha que curva na ponta, guarda de duas pinças de ouro, cabo carmim e
 * pomo de pedra. Punho na origem, lâmina para +y.
 */
export function stingerBlade(m: { blade: THREE.Material; edge: THREE.Material; gold: THREE.Material; grip: THREE.Material; gem: THREE.Material }): THREE.Group {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.12, 10), m.grip);
  g.add(grip);
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), m.gem);
  pommel.position.y = -0.075;
  pommel.scale.set(1, 1.4, 1);
  g.add(pommel);
  // Pinças: dois arcos de ouro que abraçam a base da lâmina.
  for (const s of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const a = t * Math.PI * 0.85;
      pts.push(new THREE.Vector3(s * (0.01 + 0.045 * Math.sin(a)), 0.065 + 0.07 * (1 - Math.cos(a)) * 0.6, 0));
    }
    g.add(taperedTube(pts, (t) => 0.009 * (1 - 0.75 * t) + 0.002, m.gold, 24, 8));
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.006, 8, 16), m.gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.064;
  g.add(ring);
  // Lâmina: agulha que afina e curva para a frente na ponta.
  const blade: THREE.Vector3[] = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    blade.push(new THREE.Vector3(0, 0.07 + 0.55 * t, 0.06 * smooth(0.6, 1, t) ** 2));
  }
  g.add(taperedTube(blade, (t) => 0.013 * (1 - t) ** 0.8 + 0.0008, m.blade, 48, 10));
  // Veio de luz ao longo da lâmina.
  g.add(taperedTube(blade.map((p) => p.clone().add(new THREE.Vector3(0, 0, 0.004))), (t) => 0.004 * (1 - t) + 0.0006, m.edge, 48, 6));
  return g;
}

// ------------------------------------------------------------------ lira

/**
 * Lira de mão: caixa de ressonância embaixo (origem no fundo dela), dois braços de ouro que sobem e
 * se abrem em volutas, a travessa no alto e as cordas de luz. A face, com a constelação incrustada
 * (desenho real, em pé como no céu), olha para +z. As cordas ficam em `userData.strings`.
 */
export function lyre(
  c: Constellation,
  m: { box: THREE.Material; rim: THREE.Material; horn: THREE.Material; string: THREE.Material; inlay: THREE.Material },
): THREE.Group {
  const g = new THREE.Group();
  // Caixa: casco arredondado embaixo, reto em cima.
  const shape = new THREE.Shape();
  shape.moveTo(-0.068, 0.112);
  shape.lineTo(0.068, 0.112);
  shape.bezierCurveTo(0.094, 0.082, 0.1, 0.03, 0.062, 0.006);
  shape.bezierCurveTo(0.032, -0.01, -0.032, -0.01, -0.062, 0.006);
  shape.bezierCurveTo(-0.1, 0.03, -0.094, 0.082, -0.068, 0.112);
  const box = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 4, curveSegments: 24 }),
    m.box,
  );
  box.position.z = -0.013;
  g.add(box);
  const FACE = 0.021;
  // Friso de ouro em volta da face.
  const outline = shape.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x * 0.93, 0.056 + (p.y - 0.056) * 0.9, FACE));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline, true), 120, 0.0022, 6, true), m.rim));
  // Braços em S com volutas, mais grossos embaixo.
  for (const s of [-1, 1]) {
    const pts = [
      [0.058, 0.098],
      [0.094, 0.16],
      [0.106, 0.235],
      [0.086, 0.305],
      [0.086, 0.355],
      [0.108, 0.392],
      [0.138, 0.398],
      [0.15, 0.382],
      [0.138, 0.37],
    ].map(([x, y]) => new THREE.Vector3(s * x!, y!, 0));
    g.add(taperedTube(pts, (t) => 0.0115 - 0.0075 * t, m.horn, 90));
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 12, 8), m.horn);
    bead.position.copy(pts[pts.length - 1]!);
    g.add(bead);
  }
  // Travessa com cravelhas.
  const YOKE = 0.328;
  const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.205, 12), m.horn);
  yoke.rotation.z = Math.PI / 2;
  yoke.position.y = YOKE;
  g.add(yoke);
  const COUNT = 7;
  const strings: THREE.Mesh[] = [];
  for (let k = 0; k < COUNT; k++) {
    const u = k / (COUNT - 1) - 0.5;
    const peg = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 6), m.rim);
    peg.position.set(u * 0.12, YOKE + 0.006, 0.004);
    g.add(peg);
    const a = new THREE.Vector3(u * 0.074, 0.026, FACE + 0.009);
    const b = new THREE.Vector3(u * 0.12, YOKE, 0.004);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, a.distanceTo(b), 5), m.string);
    string.position.copy(a).add(b).multiplyScalar(0.5);
    string.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    string.userData.rest = string.position.clone();
    strings.push(string);
    g.add(string);
  }
  // Cavalete onde as cordas apoiam.
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.007, 0.008), m.rim);
  bridge.position.set(0, 0.026, FACE + 0.004);
  g.add(bridge);
  // A constelação incrustada na face, atrás das cordas.
  const inlay = figureMesh(c, { size: 0.074, line: m.inlay, lineRadius: 0.0011, star: 0.017, trueColor: true, glow: 2.6 });
  inlay.position.set(0, 0.066, FACE + 0.001);
  g.add(inlay);
  g.userData.strings = strings;
  return g;
}
