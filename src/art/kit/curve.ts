/**
 * Ferramentas de desenho: formas autoradas como listas de pontos viram curvas suaves (Catmull-Rom →
 * Bézier) e traços de nanquim com espessura variável. Tudo puro, roda no navegador e no Node.
 */

/** Ponto [x, y]; um terceiro valor 1 marca quina (a curva chega e sai reta). */
export type P = readonly [number, number] | readonly [number, number, 1];

const isCorner = (p: P) => p.length === 3;

interface Seg {
  p0: readonly [number, number];
  c1: readonly [number, number];
  c2: readonly [number, number];
  p1: readonly [number, number];
}

function segments(points: readonly P[], closed: boolean, tension: number): Seg[] {
  const n = points.length;
  const at = (i: number): P => (closed ? points[((i % n) + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!);
  const out: Seg[] = [];
  const count = closed ? n : n - 1;
  const k = tension / 6;
  for (let i = 0; i < count; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const t1 = isCorner(p1) ? [0, 0] : [(p2[0] - p0[0]) * k, (p2[1] - p0[1]) * k];
    const t2 = isCorner(p2) ? [0, 0] : [(p3[0] - p1[0]) * k, (p3[1] - p1[1]) * k];
    out.push({
      p0: [p1[0], p1[1]],
      c1: [p1[0] + t1[0]!, p1[1] + t1[1]!],
      c2: [p2[0] - t2[0]!, p2[1] - t2[1]!],
      p1: [p2[0], p2[1]],
    });
  }
  return out;
}

const f = (v: number) => Math.round(v * 10) / 10;

/** Caminho SVG suave passando por todos os pontos. */
export function curve(points: readonly P[], closed = true, tension = 1): string {
  if (points.length < 2) return "";
  const segs = segments(points, closed, tension);
  let d = `M${f(points[0]![0])} ${f(points[0]![1])}`;
  for (const s of segs) d += `C${f(s.c1[0])} ${f(s.c1[1])} ${f(s.c2[0])} ${f(s.c2[1])} ${f(s.p1[0])} ${f(s.p1[1])}`;
  return closed ? `${d}Z` : d;
}

/** Amostra a curva em pontos (para traços e para posicionar enfeites ao longo dela). */
export function sample(points: readonly P[], closed = false, perSegment = 10, tension = 1): [number, number][] {
  const segs = segments(points, closed, tension);
  const out: [number, number][] = [];
  segs.forEach((s, si) => {
    for (let i = 0; i < perSegment; i++) {
      if (si > 0 && i === 0) continue;
      const t = i / (perSegment - 1);
      const u = 1 - t;
      out.push([
        u * u * u * s.p0[0] + 3 * u * u * t * s.c1[0] + 3 * u * t * t * s.c2[0] + t * t * t * s.p1[0],
        u * u * u * s.p0[1] + 3 * u * u * t * s.c1[1] + 3 * u * t * t * s.c2[1] + t * t * t * s.p1[1],
      ]);
    }
  });
  return out;
}

export interface InkOptions {
  /** Fração do comprimento que afina em cada ponta. */
  taper?: [number, number];
  /** Variação de pressão ao longo do traço (0 = constante). */
  pressure?: number;
  seed?: number;
  /** Espessura mínima nas pontas, em fração da máxima. */
  tip?: number;
}

/**
 * Traço de nanquim: uma fita fechada que engrossa no meio e afina nas pontas, com leve variação de
 * pressão. É o que tira a cara de "contorno de vetor" do desenho.
 */
export function ink(points: readonly P[], width: number, opts: InkOptions = {}): string {
  const { taper = [0.25, 0.3], pressure = 0.18, seed = 1, tip = 0.08 } = opts;
  const pts = sample(points, false, 12);
  if (pts.length < 2) return "";
  // Comprimento acumulado.
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const total = acc[acc.length - 1]! || 1;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const t = acc[i]! / total;
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const inT = taper[0] > 0 ? Math.min(1, t / taper[0]) : 1;
    const outT = taper[1] > 0 ? Math.min(1, (1 - t) / taper[1]) : 1;
    const ease = (v: number) => tip + (1 - tip) * Math.sin((v * Math.PI) / 2);
    const press = 1 - pressure + pressure * (0.5 + 0.5 * Math.sin(t * 9.1 + seed * 2.3));
    const w = (width / 2) * ease(inT) * ease(outT) * press;
    left.push([pts[i]![0] + nx * w, pts[i]![1] + ny * w]);
    right.push([pts[i]![0] - nx * w, pts[i]![1] - ny * w]);
  }
  const ring = [...left, ...right.reverse()];
  let d = `M${f(ring[0]![0])} ${f(ring[0]![1])}`;
  for (let i = 1; i < ring.length; i++) d += `L${f(ring[i]![0])} ${f(ring[i]![1])}`;
  return `${d}Z`;
}

/**
 * Ondula uma linha: reamostra e desloca os pontos pela normal com uma senoide que some nas pontas.
 * Serve para cabelo e tecido (ondas Art Nouveau sem autorar cada ponto).
 */
export function wave(points: readonly P[], amp: number, waves: number, n = 24, phase = 0): P[] {
  const pts = sample(points, false, 8);
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const total = acc[acc.length - 1]!;
  const out: P[] = [];
  for (let k = 0; k < n; k++) {
    const target = (k / (n - 1)) * total;
    let i = 1;
    while (i < acc.length - 1 && acc[i]! < target) i++;
    const t0 = acc[i - 1]!;
    const local = (target - t0) / Math.max(1e-6, acc[i]! - t0);
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const x = a[0] + (b[0] - a[0]) * local;
    const y = a[1] + (b[1] - a[1]) * local;
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const t = k / (n - 1);
    const off = amp * Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2 * waves + phase);
    out.push([x + nx * off, y + ny * off]);
  }
  return out;
}

/** Gerador pseudoaleatório determinístico (para estrelas de fundo, grãos, hachuras). */
export function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Aplica escala uniforme + rotação (+ translação): a única transformação permitida nas constelações. */
export function fitStars<T extends { x: number; y: number }>(
  stars: readonly T[],
  fit: { origin: { x: number; y: number }; at: [number, number]; scale: number; rotate: number },
): (T & { px: number; py: number })[] {
  const r = (fit.rotate * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return stars.map((star) => {
    const x = star.x - fit.origin.x;
    const y = star.y - fit.origin.y;
    return { ...star, px: fit.at[0] + fit.scale * (x * c - y * s), py: fit.at[1] + fit.scale * (x * s + y * c) };
  });
}
