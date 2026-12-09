import * as THREE from "three";
import { canvas, random, skin, skinned, type Bones, type Weights } from "./garments";

/**
 * Pelo e penugem de estatueta: tufos esculpidos (relevo em mechas curtas) em vez de fios soltos. A
 * textura pinta mechas claras e escuras e dá o relevo; o rolo de pelo é um tubo de tufos para as
 * bordas (capuz, gola, punhos, cano das botas).
 */

const TAU = Math.PI * 2;

/** Textura de pelo: mechas curtas e curvas, claras por cima, escuras na raiz. Repete. */
const furCache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

/** As texturas de pelo, pintadas uma vez por combinação de cores (os heróis repetidos reaproveitam). */
export function furTextures(base: string, light: string, dark: string, seed = 1, spots?: string): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = [base, light, dark, seed, spots].join("|");
  const hit = furCache.get(key);
  if (hit) {
    // Cada material ajusta a própria repetição: um clone da textura divide a mesma imagem.
    return { map: hit.map.clone(), bump: hit.bump.clone() };
  }
  const made = paintFur(base, light, dark, seed, spots);
  furCache.set(key, made);
  return { map: made.map.clone(), bump: made.bump.clone() };
}

function paintFur(base: string, light: string, dark: string, seed: number, spots?: string): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const S = 512;
  const [el, g] = canvas(S, S);
  const [bel, b] = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, S, S);
  const rnd = random(seed);
  // Pintas (de lince, de leopardo): manchas irregulares por baixo das mechas.
  if (spots) {
    g.fillStyle = spots;
    for (let i = 0; i < 70; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 6 + rnd() * 9;
      g.globalAlpha = 0.55 + 0.3 * rnd();
      for (let k = 0; k < 4; k++) {
        for (const dx of [-S, 0, S]) {
          for (const dy of [-S, 0, S]) {
            g.beginPath();
            g.ellipse(x + dx + (rnd() - 0.5) * r, y + dy + (rnd() - 0.5) * r, r * (0.5 + 0.5 * rnd()), r * (0.4 + 0.4 * rnd()), rnd() * Math.PI, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }
    g.globalAlpha = 1;
  }
  // A textura repete: um tufo perto da borda reaparece do outro lado (só as cópias que caem no quadro).
  const shifts = (v: number, reach: number) => [-S, 0, S].filter((d) => v + d + reach > 0 && v + d - reach < S);
  const tuft = (ctx: CanvasRenderingContext2D, x: number, y: number, len: number, bend: number, width: number, color: string) => {
    const reach = Math.abs(len) + Math.abs(bend) + width;
    for (const dx of shifts(x, reach)) {
      for (const dy of shifts(y, reach)) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + dx, y + dy);
        ctx.quadraticCurveTo(x + dx + bend * 0.5, y + dy + len * 0.5, x + dx + bend, y + dy + len);
        ctx.stroke();
      }
    }
  };
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const len = 14 + rnd() * 22;
    const bend = (rnd() - 0.5) * 14;
    const t = rnd();
    const color = t < 0.35 ? dark : t < 0.75 ? base : light;
    g.globalAlpha = 0.55;
    tuft(g, x, y, len, bend, 2 + rnd() * 3, color);
    b.globalAlpha = 0.35;
    tuft(b, x, y, len, bend, 3 + rnd() * 3, t < 0.35 ? "#303030" : "#e0e0e0");
  }
  const make = (c: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  return { map: make(el, true), bump: make(bel, false) };
}

/** Material de pelo (macio, com veludo e relevo de mechas). `repeat` = quantas vezes a textura cabe numa unidade de UV. */
export function furMaterial(base: string, light: string, dark: string, repeat: [number, number] = [6, 6], seed = 1, spots?: string): THREE.MeshPhysicalMaterial {
  const { map, bump } = furTextures(base, light, dark, seed, spots);
  map.repeat.set(...repeat);
  bump.repeat.set(...repeat);
  return new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: 2.2,
    roughness: 0.85,
    sheen: 1,
    sheenColor: new THREE.Color(light),
    sheenRoughness: 0.5,
    side: THREE.DoubleSide,
  });
}

/**
 * Rolo de pelo ao longo de um caminho: tubo com tufos (o raio ondula em volta e ao longo), cor
 * clara por fora e mais escura por dentro. Os pesos são os do caminho.
 */
export function furRoll(
  bones: Bones,
  path: { p: THREE.Vector3; w: Weights; out?: THREE.Vector3 }[],
  radius: number,
  colors: { base: string; light: string; dark: string },
  name: string,
  closed = false,
  seed = 2,
): THREE.SkinnedMesh {
  const RING = 14;
  const rnd = random(seed);
  const base = new THREE.Color(colors.base);
  const light = new THREE.Color(colors.light);
  const dark = new THREE.Color(colors.dark);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const weights: Weights[] = [];
  const n = path.length;
  const phases = Array.from({ length: 5 }, () => rnd() * TAU);
  let prevSide: THREE.Vector3 | null = null;
  for (let s = 0; s < n; s++) {
    const { p, w, out } = path[s]!;
    const prev = path[closed ? (s - 1 + n) % n : Math.max(0, s - 1)]!.p;
    const next = path[closed ? (s + 1) % n : Math.min(n - 1, s + 1)]!.p;
    const t = next.clone().sub(prev).normalize();
    const up = (out ?? new THREE.Vector3(0, 1, 0)).clone();
    const side = new THREE.Vector3().crossVectors(t, up);
    if (side.lengthSq() < 1e-6) side.copy(prevSide ?? new THREE.Vector3(1, 0, 0));
    side.normalize();
    prevSide = side.clone();
    const nrm = new THREE.Vector3().crossVectors(side, t).normalize();
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * TAU;
      // Tufos: ondulação em volta e ao longo.
      const lump = 1 + 0.16 * Math.sin(a * 3 + s * 1.7 + phases[0]!) + 0.12 * Math.sin(s * 0.9 + a * 5 + phases[1]!) + 0.08 * Math.sin(s * 2.3 + phases[2]!);
      const r = radius * lump;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const q = p.clone().addScaledVector(nrm, sn * r).addScaledVector(side, c * r);
      position.push(q.x, q.y, q.z);
      const m = nrm.clone().multiplyScalar(sn).addScaledVector(side, c).normalize();
      normal.push(m.x, m.y, m.z);
      const col = base.clone().lerp(light, Math.max(0, sn) * 0.6 * (0.6 + 0.4 * Math.sin(a * 5 + s * 1.3))).lerp(dark, Math.max(0, -sn) * 0.5);
      color.push(col.r, col.g, col.b);
      weights.push(w);
    }
  }
  const segs = closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const s2 = (s + 1) % n;
    for (let k = 0; k < RING; k++) {
      const a = s * RING + k;
      const b = s * RING + ((k + 1) % RING);
      const d = s2 * RING + k;
      const e = s2 * RING + ((k + 1) % RING);
      index.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  skin(g, bones, weights);
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.9,
    sheen: 1,
    sheenColor: new THREE.Color(colors.light),
    sheenRoughness: 0.5,
  });
  return skinned(g, material, bones, name);
}

/**
 * Anel em volta de um membro na altura `y` (cano de bota, punho): o contorno da pele mais `ease`,
 * com os pesos de cada ponto. `side` escolhe a perna ou o braço (+1 = esquerda do herói, x > 0).
 */
export function limbRing(body: import("./shell").BodyMesh, lookup: import("./skinning").SkinLookup, y: number, side: 1 | -1, ease: number, axis: "y" | "x" = "y", count = 28): { p: THREE.Vector3; w: Weights; out: THREE.Vector3 }[] {
  const pts: THREE.Vector3[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < body.count; i++) {
    body.p(i, p);
    const h = axis === "y" ? p.y : Math.abs(p.x);
    if (Math.abs(h - y) > 0.008 || Math.sign(p.x) !== side) continue;
    if (axis === "x" && p.y < 1.3) continue;
    pts.push(p.clone());
  }
  const c = pts.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(Math.max(1, pts.length));
  const BINS = count;
  const far = new Float32Array(BINS);
  for (const q of pts) {
    const a = axis === "y" ? Math.atan2(q.x - c.x, q.z - c.z) : Math.atan2(q.y - c.y, q.z - c.z);
    const b = Math.floor(((a + TAU) % TAU) / TAU * BINS) % BINS;
    far[b] = Math.max(far[b]!, axis === "y" ? Math.hypot(q.x - c.x, q.z - c.z) : Math.hypot(q.y - c.y, q.z - c.z));
  }
  const out: { p: THREE.Vector3; w: Weights; out: THREE.Vector3 }[] = [];
  for (let b = 0; b < BINS; b++) {
    const r = Math.max(far[b]!, far[(b + 1) % BINS]!, far[(b + BINS - 1) % BINS]!) + ease;
    const a = ((b + 0.5) / BINS) * TAU;
    const d = axis === "y" ? new THREE.Vector3(Math.sin(a), 0, Math.cos(a)) : new THREE.Vector3(0, Math.sin(a), Math.cos(a));
    const q = c.clone().addScaledVector(d, r);
    out.push({ p: q, w: lookup.at(c.clone().addScaledVector(d, r - ease), 0.03), out: d });
  }
  return out;
}
