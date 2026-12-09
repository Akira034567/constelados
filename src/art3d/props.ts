import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { starSize, type Constellation } from "../game/data/constellations";
import { constellationLine } from "./garments";
import { goldMaterial } from "./looks";

/**
 * Adereços rígidos: estrelas de quatro pontas, joias, a tiara de luas, o cajado, a constelação que
 * flutua e o pedestal. Peças de ouro e pedra; o que brilha é emissivo forte (só ele passa do limiar
 * do bloom).
 */

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ materiais

/** Luz de estrela: branca com o halo violeta (o bloom espalha). */
export function glowMaterial(color: THREE.ColorRepresentation = "#f3ecff", intensity = 3.2): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: intensity, roughness: 0.3, toneMapped: false });
}

/** Pedra violeta lapidada. */
export function gemMaterial(color: THREE.ColorRepresentation = "#9b5cff"): THREE.MeshPhysicalMaterial {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: c,
    emissive: c,
    emissiveIntensity: 0.55,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    flatShading: true,
  });
}

// ------------------------------------------------------------------ formas

/** Estrela de quatro pontas (lados côncavos), centrada, ponta de cima em y = h/2. */
export function starShape(w: number, h: number, waist = 0.22): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const k = waist * Math.min(hw, hh);
  s.moveTo(0, hh);
  s.quadraticCurveTo(k, k, hw, 0);
  s.quadraticCurveTo(k, -k, 0, -hh);
  s.quadraticCurveTo(-k, -k, -hw, 0);
  s.quadraticCurveTo(-k, k, 0, hh);
  return s;
}

/** Estrela de quatro pontas em relevo (frente e verso abaulados), de frente para +z. */
export function starGeometry(w: number, h: number, depth = Math.min(w, h) * 0.18, waist = 0.22): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(starShape(w, h, waist), {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.9,
    bevelSize: Math.min(w, h) * 0.035,
    bevelSegments: 3,
    curveSegments: 10,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Losango em relevo (ponta de cima `up`, de baixo `down`), de frente para +z. */
export function diamondGeometry(w: number, up: number, down: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, up);
  s.lineTo(w / 2, 0);
  s.lineTo(0, -down);
  s.lineTo(-w / 2, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.6, bevelSize: depth * 0.6, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Pedra lapidada (losango com pirâmide na frente). */
export function gem(w: number, h: number, color = "#9b5cff"): THREE.Mesh {
  const g = new THREE.OctahedronGeometry(0.5, 0);
  g.scale(w, h, Math.min(w, h) * 0.7);
  return new THREE.Mesh(g, gemMaterial(color));
}

/** Lua crescente (forma), pontas para cima, de raio r e espessura máxima t. */
export function crescentShape(r: number, t: number, open = 0.55): THREE.Shape {
  const s = new THREE.Shape();
  const a0 = -Math.PI / 2 - (Math.PI - open);
  const a1 = -Math.PI / 2 + (Math.PI - open);
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const p = [Math.cos(a) * r, Math.sin(a) * r];
    if (i === 0) s.moveTo(p[0]!, p[1]!);
    else s.lineTo(p[0]!, p[1]!);
  }
  // Volta pelo arco de dentro, deslocado para cima: o crescente afina nas pontas.
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    const thin = Math.sin(((a - a0) / (a1 - a0)) * Math.PI);
    const ri = r - t * thin;
    s.lineTo(Math.cos(a) * ri, Math.sin(a) * ri + t * 0.35 * thin);
  }
  return s;
}

function extrude(shape: THREE.Shape, depth: number, bevel = depth * 0.5): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ lâminas curvas

/** Malha de uma grade de pontos, com a frente virada para `facing` (no meio da grade). */
function gridGeometry(points: THREE.Vector3[][], facing: THREE.Vector3): THREE.BufferGeometry {
  const rows = points.length;
  const cols = points[0]!.length;
  const position = new Float32Array(rows * cols * 3);
  points.forEach((row, r) => row.forEach((p, c) => position.set([p.x, p.y, p.z], (r * cols + c) * 3)));
  // A ordem dos triângulos sai da normal do quadrado do meio.
  const r = Math.min(rows - 2, rows >> 1);
  const c = Math.min(cols - 2, cols >> 1);
  const a = points[r]![c]!;
  const n = new THREE.Vector3().crossVectors(points[r + 1]![c]!.clone().sub(a), points[r]![c + 1]!.clone().sub(a));
  const flip = n.dot(facing) < 0;
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const k = i * cols + j;
      if (flip) index.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols);
      else index.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Lâmina curva com espessura e borda arredondada. A superfície do meio é `surface(u, v)`, com u e v
 * de 0 a 1; a lâmina cresce `thick / 2` para cada lado. Frente, verso e bordas têm vértices próprios
 * (aresta viva entre eles, como numa peça de metal).
 */
export function plate(surface: (u: number, v: number) => THREE.Vector3, nu: number, nv: number, thick: number): THREE.BufferGeometry {
  const P = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => surface(i / nu, j / nv)));
  const du = (i: number, j: number) => P[Math.min(nu, i + 1)]![j]!.clone().sub(P[Math.max(0, i - 1)]![j]!);
  const dv = (i: number, j: number) => P[i]![Math.min(nv, j + 1)]!.clone().sub(P[i]![Math.max(0, j - 1)]!);
  const N = P.map((row, i) => row.map((_, j) => new THREE.Vector3().crossVectors(du(i, j), dv(i, j)).normalize()));
  const h = thick / 2;
  const mid = (grid: THREE.Vector3[][]) => grid[grid.length >> 1]![grid[0]!.length >> 1]!;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    parts.push(gridGeometry(P.map((row, i) => row.map((p, j) => p.clone().addScaledVector(N[i]![j]!, s * h))), mid(N).clone().multiplyScalar(s)));
  }
  // Bordas: meia-volta da frente ao verso, bojuda para fora.
  const RIM = 5;
  const rim = (border: [number, number][], out: (i: number, j: number) => THREE.Vector3) => {
    const outs = border.map(([i, j]) => {
      const n = N[i]![j]!;
      const o = out(i, j);
      return o.addScaledVector(n, -o.dot(n)).normalize();
    });
    const grid = border.map(([i, j], k) =>
      Array.from({ length: RIM }, (_, m) => {
        const a = (m / (RIM - 1)) * Math.PI;
        return P[i]![j]!.clone().addScaledVector(N[i]![j]!, Math.cos(a) * h).addScaledVector(outs[k]!, Math.sin(a) * h);
      }),
    );
    parts.push(gridGeometry(grid, outs[outs.length >> 1]!));
  };
  const us = Array.from({ length: nu + 1 }, (_, i) => i);
  const vs = Array.from({ length: nv + 1 }, (_, j) => j);
  rim(vs.map((j) => [0, j]), (i, j) => du(i, j).negate());
  rim(vs.map((j) => [nu, j]), (i, j) => du(i, j));
  rim(us.map((i) => [i, 0]), (i, j) => dv(i, j).negate());
  rim(us.map((i) => [i, nv]), (i, j) => dv(i, j));
  return mergeGeometries(parts)!;
}

/** Linha de luz entre dois pontos. */
function beam(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8, 1, true), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

// ------------------------------------------------------------------ constelação de luz

/**
 * A constelação como estrelas de luz ligadas por fios violeta, no desenho real (só escala e a
 * rotação que deixa as pontas para cima). Largura `width`, centrada em x, base em y = 0, de frente
 * para +z.
 */
export function lightConstellation(c: Constellation, width: number, starScale = 1): THREE.Group {
  const { points, order } = constellationLine(c);
  const group = new THREE.Group();
  const line = glowMaterial("#b98cff", 2.2);
  const pts = points.map((p) => new THREE.Vector3(p.x * width, p.y * width, 0));
  for (let i = 0; i + 1 < pts.length; i++) group.add(beam(pts[i]!, pts[i + 1]!, width * 0.009, line));
  const light = glowMaterial("#fbf6ff", 3.4);
  order.forEach((index, k) => {
    const star = c.stars[index]!;
    const size = width * 0.11 * starScale * (0.55 + 0.25 * starSize(star.mag));
    const m = new THREE.Mesh(starGeometry(size * 0.8, size, size * 0.12, 0.18), light);
    m.position.copy(pts[k]!);
    m.name = star.name ?? star.desig ?? "";
    group.add(m);
  });
  return group;
}

/** Anel de órbita (arco de luz com uma estrelinha). */
export function orbit(radius: number, tilt: number, arc = TAU * 0.8): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.028, 8, 96, arc), glowMaterial("#a878ff", 2.6));
  g.add(ring);
  const star = new THREE.Mesh(starGeometry(radius * 0.32, radius * 0.4), glowMaterial("#fbf6ff", 3.4));
  star.position.set(Math.cos(arc) * radius, Math.sin(arc) * radius, 0);
  g.add(star);
  g.rotation.x = tilt;
  return g;
}

// ------------------------------------------------------------------ tiara

/** Forma da cabeça onde a tiara assenta: elipse (semieixos rx, rz) com o centro em z. */
export interface CrownFit {
  rx: number;
  rz: number;
  z: number;
}

/**
 * Tiara da referência: aro de ouro que sobe das têmporas para o meio, onde nasce uma peça em ponta
 * com a pedra grande (e uma gotinha com pedra menor descendo na testa); nas têmporas, duas luas
 * crescentes como chifres, abertas para dentro e para cima; o W de luz flutua logo acima. Origem na
 * altura do aro nas têmporas.
 */
export function tiara(c: Constellation, fit: CrownFit): THREE.Group {
  const group = new THREE.Group();
  const gold = goldMaterial("#f4c04e", 0.24);
  const SIDE = 1.1;
  const RISE = 0.02;
  const lift = (a: number) => RISE * (1 - Math.abs(a / SIDE) ** 1.4);
  const around = (a: number, y: number, grow = 0) =>
    new THREE.Vector3(Math.sin(a) * (fit.rx + grow), y, fit.z + Math.cos(a) * (fit.rz + grow));
  // Aro: fita em V, um pouco mais estreita em cima (acompanha a cabeça).
  const H = 0.013;
  const band = plate(
    (u, v) => {
      const a = (u - 0.5) * 2 * SIDE;
      return around(a, lift(a) + (v - 0.5) * H, -0.004 * (v - 0.5));
    },
    56,
    2,
    0.0045,
  );
  group.add(new THREE.Mesh(band, gold));
  // Peça do meio: losango alto (ponta de cima longa), deitada na testa.
  const front = around(0, RISE);
  const crest = new THREE.Group();
  crest.position.set(0, RISE, front.z + 0.003);
  crest.rotation.x = -0.2;
  const kite = new THREE.Shape();
  kite.moveTo(0, 0.062);
  kite.quadraticCurveTo(0.006, 0.022, 0.027, 0.002);
  kite.quadraticCurveTo(0.012, -0.012, 0, -0.036);
  kite.quadraticCurveTo(-0.012, -0.012, -0.027, 0.002);
  kite.quadraticCurveTo(-0.006, 0.022, 0, 0.062);
  crest.add(new THREE.Mesh(extrude(kite, 0.005, 0.0025), gold));
  const big = gem(0.026, 0.042);
  big.position.set(0, 0.022, 0.005);
  crest.add(big);
  const small = gem(0.011, 0.016);
  small.position.set(0, -0.019, 0.0045);
  crest.add(small);
  group.add(crest);
  // Chifres de lua nas têmporas: a ponta de dentro encosta no fim do aro, a de fora sobe.
  for (const s of [-1, 1]) {
    const r = 0.04;
    const OPEN = 1.3;
    const TURN = 0.96;
    const moon = new THREE.Mesh(extrude(crescentShape(r, 0.024, OPEN), 0.011, 0.005), gold);
    // O "U" gira no próprio plano até a abertura olhar para dentro e para cima: uma ponta sobe, a
    // outra desce até o aro.
    moon.rotation.z = s * TURN;
    // Essa ponta de baixo (ângulo π/2 − OPEN do lado de dentro, depois do giro) fica na origem.
    const g = Math.PI / 2 - OPEN - TURN;
    moon.position.set(s * Math.cos(g) * r, -Math.sin(g) * r, 0);
    const horn = new THREE.Group();
    horn.add(moon);
    const end = around(s * SIDE, lift(SIDE), 0.002);
    horn.position.copy(end);
    horn.rotation.y = s * 0.45;
    group.add(horn);
  }
  // O W flutuando acima.
  const w = lightConstellation(c, 0.3, 1.5);
  w.position.set(0, 0.03, 0.02);
  w.name = "floating-w";
  group.add(w);
  return group;
}

// ------------------------------------------------------------------ ombreiras

/**
 * Ombreira: duas lâminas de ouro dobradas em volta do alto do braço, largas do lado do ombro e
 * abertas do lado do corpo, com a ponta de cima (de fora, com o braço caído) mais longa. Espaço local:
 * origem na articulação do ombro, braço para `side` × x, frente +z.
 */
export function pauldron(side: 1 | -1, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const ARC = 1.95;
  // A borda de cima recua no lado de fora (`drop`): com o braço caído e aberto, ela não sobe muito
  // acima da linha do ombro; a ponta (`tip`) devolve um bico no meio.
  const layers = [
    { t0: -0.012, t1: 0.038, r0: 0.094, r1: 0.068, tip: 0.012, drop: 0.03 },
    { t0: 0.03, t1: 0.08, r0: 0.08, r1: 0.06, tip: 0.008, drop: 0.012 },
  ];
  for (const l of layers) {
    const g = plate(
      (u, v) => {
        const a = (u - 0.5) * 2 * ARC;
        const up = Math.cos(a);
        const rim = l.t0 + l.drop * Math.max(0, up) - l.tip * Math.max(0, up) ** 8;
        const t = THREE.MathUtils.lerp(rim, l.t1, v);
        const r = THREE.MathUtils.lerp(l.r0, l.r1, v) + 0.01 * (1 - v) ** 2;
        return new THREE.Vector3(side * t, up * r, Math.sin(a) * r);
      },
      44,
      6,
      0.006,
    );
    group.add(new THREE.Mesh(g, material));
  }
  return group;
}

// ------------------------------------------------------------------ cajado

/**
 * Cajado: haste violeta com fita de ouro em espiral, ponteira, e no topo uma lua crescente com a
 * estrela de luz no meio e um anel de órbita. A origem é o ponto da empunhadura; o cajado desce
 * `below` e sobe `above`.
 */
export function staff(below: number, above: number): THREE.Group {
  const group = new THREE.Group();
  const gold = goldMaterial("#f4c04e", 0.22);
  const shaftMat = new THREE.MeshPhysicalMaterial({ color: "#5b2bb0", roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const r = 0.014;
  const bottom = -below;
  const top = above;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, top - bottom - 0.08, 20), shaftMat);
  shaft.position.y = (top - 0.02 + bottom + 0.06) / 2;
  group.add(shaft);
  // Fita em espiral.
  const turns = 7;
  const from = bottom + 0.12;
  const to = top - 0.12;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const a = t * turns * TAU;
    pts.push(new THREE.Vector3(Math.cos(a) * (r + 0.002), from + (to - from) * t, Math.sin(a) * (r + 0.002)));
  }
  const ribbon = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 500, 0.0058, 6), gold);
  group.add(ribbon);
  // Anéis e ponteira.
  for (const y of [bottom + 0.1, top - 0.1]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.022, 20), gold);
    ring.position.y = y;
    group.add(ring);
  }
  const tip = new THREE.Mesh(new THREE.ConeGeometry(r * 1.4, 0.1, 20), gold);
  tip.rotation.x = Math.PI;
  tip.position.y = bottom + 0.05;
  group.add(tip);
  // Topo: colar em ponta, lua, estrela, órbita.
  const collar = new THREE.Mesh(new THREE.ConeGeometry(r * 2.2, 0.07, 4), gold);
  collar.position.y = top - 0.035;
  collar.rotation.y = Math.PI / 4;
  group.add(collar);
  const head = new THREE.Group();
  head.position.y = top + 0.1;
  const moon = new THREE.Mesh(extrude(crescentShape(0.105, 0.032, 0.75), 0.016), gold);
  moon.rotation.z = 0.5;
  head.add(moon);
  const moonTip = new THREE.Mesh(starGeometry(0.03, 0.05, 0.006), gold);
  moonTip.position.set(-0.06, 0.1, 0);
  head.add(moonTip);
  const star = new THREE.Mesh(starGeometry(0.11, 0.13, 0.016, 0.16), glowMaterial("#fbf6ff", 4));
  star.position.set(0.008, 0.012, 0);
  head.add(star);
  const ring = orbit(0.1, 1.15);
  ring.rotation.z = 0.25;
  ring.name = "staff-orbit";
  head.add(ring);
  head.name = "staff-head";
  group.add(head);
  return group;
}

// ------------------------------------------------------------------ pedestal

/** Pedestal violeta com aro e rosa dos ventos de ouro. Topo em y = 0. */
export function pedestal(radius = 0.62, height = 0.12): THREE.Group {
  const group = new THREE.Group();
  const stone = new THREE.MeshPhysicalMaterial({ color: "#4b2596", roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const gold = goldMaterial("#f4c04e", 0.3);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, height, 96), stone);
  base.position.y = -height / 2;
  group.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.013, 12, 128), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.004;
  group.add(rim);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.82, 0.006, 8, 128), gold);
  inner.rotation.x = Math.PI / 2;
  inner.position.y = 0.001;
  group.add(inner);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 0.004, 96), new THREE.MeshPhysicalMaterial({ color: "#5d30b4", roughness: 0.5 }));
  disc.position.y = 0;
  group.add(disc);
  // Rosa dos ventos: estrela de quatro pontas grande e outra menor na diagonal.
  for (const [s, rot] of [
    [radius * 1.5, 0],
    [radius * 0.85, Math.PI / 4],
  ] as const) {
    const g = new THREE.ShapeGeometry(starShape(s, s, 0.16));
    const m = new THREE.Mesh(g, gold);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rot;
    m.position.y = 0.0035 + (rot ? 0.0004 : 0);
    group.add(m);
  }
  return group;
}
