import * as THREE from "three";
import { CONSTELLATIONS } from "../../data/constellations";

/**
 * Efeitos de forma, com shader próprio: corte em arco, onda no chão, raio, coluna de luz, círculo
 * mágico, bolha de escudo e a constelação da ultimate. Cada tipo tem um estoque de malhas reusadas.
 * Todos usam alfa pré-multiplicado: saída com alfa 0 soma luz; com alfa, cobre (o miolo escuro dos
 * raios do Eclipse).
 */

const BLEND = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
};

// ------------------------------------------------------------------ corte

function arcGeometry(arc: number, radius: number, width: number, segments = 36): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = -arc / 2 + arc * u;
    const w = width * Math.sin(Math.PI * u) ** 0.6;
    const inner = radius - w * 0.3;
    const outer = radius + w * 0.7;
    pos.push(Math.cos(theta) * inner, Math.sin(theta) * inner, 0, Math.cos(theta) * outer, Math.sin(theta) * outer, 0);
    uv.push(u, 0, u, 1);
    if (i < segments) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

export const SLASH_SHAPES = {
  /** Lâmina: arco largo e cheio. */
  blade: arcGeometry(THREE.MathUtils.degToRad(150), 0.5, 0.3),
  /** Garra: arcos longos e finos (três lado a lado). */
  claw: arcGeometry(THREE.MathUtils.degToRad(50), 0.95, 0.13),
  /** Golpe largo das ultimates. */
  wide: arcGeometry(THREE.MathUtils.degToRad(200), 0.8, 0.36),
};
export type SlashShape = keyof typeof SLASH_SHAPES;

const SLASH_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCore;
  uniform float uHead;
  uniform float uTail;
  uniform float uAlpha;
  uniform float uFlip;
  varying vec2 vUv;
  void main() {
    float along = uFlip > 0.5 ? 1.0 - vUv.x : vUv.x;
    float behind = uHead - along;
    if (behind < 0.0 || behind > uTail) discard;
    float k = 1.0 - behind / uTail;
    float edge = vUv.y;
    float body = smoothstep(0.0, 0.6, edge) * (1.0 - smoothstep(0.88, 1.0, edge));
    float rim = smoothstep(0.6, 0.9, edge) * (1.0 - smoothstep(0.92, 1.0, edge));
    float a = (body * 0.55 + rim) * pow(k, 1.3) * uAlpha;
    vec3 col = mix(uColor, uCore, rim * k);
    gl_FragColor = vec4(col * a, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ onda no chão

const RING_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uRadius;
  uniform float uWidth;
  uniform float uAlpha;
  uniform float uFill;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float d = (r - uRadius) / uWidth;
    float ring = exp(-d * d);
    float inside = (1.0 - smoothstep(0.0, uRadius + 0.001, r)) * uFill;
    float a = (ring + inside) * uAlpha * (1.0 - smoothstep(0.85, 1.0, r));
    gl_FragColor = vec4(mix(uColor, vec3(1.0), ring * ring * 0.35) * a, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ raio

const BEAM_VERTEX = /* glsl */ `
  uniform vec3 uFrom;
  uniform vec3 uTo;
  uniform float uWidth;
  varying vec2 vBeam;
  void main() {
    float along = position.x + 0.5;
    float side = position.y * 2.0;
    vec3 p = mix(uFrom, uTo, along);
    vec3 dir = normalize(uTo - uFrom);
    vec3 view = normalize(cameraPosition - p);
    vec3 sideV = normalize(cross(dir, view));
    p += sideV * side * uWidth * 0.5;
    vBeam = vec2(along, side);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uDarkCore;
  uniform float uAlpha;
  uniform float uTime;
  uniform float uLength;
  uniform float uDark;
  varying vec2 vBeam;
  void main() {
    float s = abs(vBeam.y);
    float x = vBeam.x * uLength;
    float wave = 0.78 + 0.22 * sin(x * 9.0 - uTime * 38.0) * sin(x * 3.1 + uTime * 11.0);
    float core = exp(-pow(s * 3.4, 2.0));
    float glow = exp(-s * 2.6) * wave;
    float ends = smoothstep(0.0, 0.04, vBeam.x) * (1.0 - smoothstep(0.96, 1.0, vBeam.x));
    float a = uAlpha * ends;
    if (uDark > 0.5) {
      vec3 rgb = uColor * glow * (1.0 - core) * a + uDarkCore * core * a;
      gl_FragColor = vec4(rgb, core * a * 0.85);
    } else {
      vec3 rgb = (uColor * glow + vec3(1.0) * core) * a;
      gl_FragColor = vec4(rgb, 0.0);
    }
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ coluna de luz

const PILLAR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    vUv = uv;
    vec3 n = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vEdge = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const PILLAR_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uTime;
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    float h = vUv.y;
    float fade = pow(1.0 - h, 1.5) * smoothstep(0.0, 0.06, h);
    float stripes = 0.6 + 0.4 * sin(vUv.x * 6.2832 * 6.0 + h * 10.0 - uTime * 12.0);
    float a = fade * mix(0.3, 1.0, vEdge) * stripes * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), vEdge * vEdge * 0.4) * a, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ círculo mágico

const RUNE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uRot;
  uniform float uDraw;
  varying vec2 vUv;
  float line(float d, float w) { return 1.0 - smoothstep(0.0, w, abs(d)); }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float raw = atan(p.y, p.x);
    float a = raw + uRot;
    float drawn = step(fract((raw + 3.14159) / 6.28318 + 0.25), uDraw);
    float rings = line(r - 0.95, 0.03) + line(r - 0.83, 0.018) + line(r - 0.4, 0.014) * 0.8;
    float seg = fract(a / 6.28318 * 28.0);
    float glyphs = step(0.86, r) * step(r, 0.92) * (1.0 - smoothstep(0.18, 0.26, abs(seg - 0.5)));
    float t1 = r * cos(mod(a, 2.0944) - 1.0472) - 0.415;
    float t2 = r * cos(mod(a + 1.0472, 2.0944) - 1.0472) - 0.415;
    float star = (line(t1, 0.016) + line(t2, 0.016)) * step(r, 0.84);
    float m = (rings + glyphs * 0.7 + star) * drawn;
    float fill = (1.0 - r) * 0.14;
    float alpha = (min(m, 1.4) + fill) * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), min(m, 1.0) * 0.25) * alpha, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ bolha de escudo

const DOME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vRim;
  void main() {
    vUv = uv;
    vec3 n = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const DOME_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uTime;
  varying vec2 vUv;
  varying float vRim;
  void main() {
    float rim = pow(vRim, 2.2);
    vec2 g = vec2(vUv.x * 18.0, vUv.y * 9.0);
    vec2 f = abs(fract(g + vec2(0.0, uTime * 0.4)) - 0.5);
    float grid = 1.0 - smoothstep(0.0, 0.06, min(f.x, f.y));
    float a = (rim * 0.95 + grid * 0.22 * (0.3 + rim) + 0.05) * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), rim * 0.3) * a, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ estouro do impacto

/**
 * O "clarão" de anime no ponto do golpe: um miolo branco e raios finos de comprimentos desiguais,
 * de frente para a câmera. Cresce num instante e se apaga.
 */
const BURST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCore;
  uniform float uAlpha;
  uniform float uSpikes;
  uniform float uRot;
  uniform float uGrow;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n * 12.9898 + uSeed * 78.233) * 43758.5453); }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x) + uRot;
    float slot = a / 6.28318 * uSpikes;
    float id = floor(slot + 0.5);
    float off = abs(slot - id);
    float len = (0.45 + 0.55 * hash(id)) * uGrow;
    float thin = 0.035 + 0.05 * (1.0 - r);
    float ray = (1.0 - smoothstep(0.0, thin * uSpikes * 0.35, off * r * 6.0)) * (1.0 - smoothstep(len * 0.55, len, r));
    float core = exp(-r * r / max(0.002, uGrow * uGrow * 0.03));
    float halo = exp(-r * 7.5 / max(0.15, uGrow)) * 0.28;
    float m = (ray + core + halo) * uAlpha;
    vec3 col = mix(uColor, uCore, clamp(core * 1.4 + ray * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(col * m, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ onda de choque

/** Anel de frente para a câmera que se abre rápido: borda grossa e clara, miolo quase vazio. */
const SHOCK_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uRadius;
  uniform float uWidth;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float d = (r - uRadius) / uWidth;
    float edge = exp(-d * d * 2.2);
    float a = edge * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), edge * 0.25) * a, 0.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ rachadura no chão

/**
 * O chão rachado onde a ultimate bate: um queimado escuro (cobre) com rachaduras em brasa que se
 * abrem do centro e esfriam da cor branca para a do herói e daí para o escuro.
 */
const CRACK_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uGrow;
  uniform float uHeat;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n * 91.345 + uSeed * 47.853) * 24634.6345); }
  float noise(float x) {
    float i = floor(x);
    float f = fract(x);
    return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)) * 2.0 - 1.0;
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float lines = 0.0;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      float theta = fi / 9.0 * 6.28318 + (hash(fi) - 0.5) * 0.55;
      float reach = (0.5 + 0.5 * hash(fi + 20.0)) * uGrow;
      float bend = noise(r * 7.0 + fi * 3.7) * 0.22 + noise(r * 19.0 + fi) * 0.06;
      float da = atan(sin(a - theta - bend), cos(a - theta - bend));
      float dist = abs(da) * r;
      float w = 0.022 * (1.0 - r * 0.7);
      float crack = (1.0 - smoothstep(w * 0.3, w, dist)) * (1.0 - smoothstep(reach * 0.75, reach, r)) * step(0.06, r);
      lines = max(lines, crack);
    }
    float scorch = (1.0 - smoothstep(0.0, 0.62 * uGrow + 0.05, r)) * 0.55;
    float hot = lines * uAlpha;
    vec3 glow = mix(uColor, vec3(1.0), uHeat * uHeat) * (0.35 + uHeat * 1.1);
    gl_FragColor = vec4(glow * hot, max(scorch * uAlpha * 0.8, hot * 0.4));
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ constelação

const SIGIL_VERTEX = /* glsl */ `
  attribute float aSeg;
  attribute vec2 aLine;
  varying float vSeg;
  varying vec2 vLine;
  void main() {
    vSeg = aSeg;
    vLine = aLine;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SIGIL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uReveal;
  uniform float uAlpha;
  varying float vSeg;
  varying vec2 vLine;
  void main() {
    float shown = clamp(uReveal - vSeg, 0.0, 1.0);
    if (vLine.x > shown) discard;
    float core = exp(-vLine.y * vLine.y * 7.0);
    float a = core * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), core * core * core) * a, 0.0);
    #include <colorspace_fragment>
  }
`;

interface SigilShape {
  geometry: THREE.BufferGeometry;
  /** Estrelas no plano local (lado maior = 1, centradas). */
  stars: { x: number; y: number; mag: number }[];
  segments: number;
}

const sigils = new Map<string, SigilShape>();

/** A constelação do herói em linhas finas, já centrada, com o lado maior medindo 1. */
export function sigilShape(id: string): SigilShape | null {
  const cached = sigils.get(id);
  if (cached) return cached;
  const c = CONSTELLATIONS[id];
  if (!c) return null;
  const stars = c.stars.map((s) => ({ x: s.x - c.width / 2, y: c.height / 2 - s.y, mag: s.mag }));
  const pos: number[] = [];
  const seg: number[] = [];
  const line: number[] = [];
  const index: number[] = [];
  const width = 0.016;
  c.lines.forEach(([ia, ib], i) => {
    const a = stars[ia]!;
    const b = stars[ib]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * width;
    const ny = (dx / len) * width;
    const base = pos.length / 3;
    pos.push(a.x + nx, a.y + ny, 0, a.x - nx, a.y - ny, 0, b.x + nx, b.y + ny, 0, b.x - nx, b.y - ny, 0);
    seg.push(i, i, i, i);
    line.push(0, 1, 0, -1, 1, 1, 1, -1);
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("aSeg", new THREE.Float32BufferAttribute(seg, 1));
  geometry.setAttribute("aLine", new THREE.Float32BufferAttribute(line, 2));
  geometry.setIndex(index);
  const shape = { geometry, stars, segments: c.lines.length };
  sigils.set(id, shape);
  return shape;
}

// ------------------------------------------------------------------ estoque

type Uniforms = Record<string, THREE.IUniform>;

interface Active {
  mesh: THREE.Mesh;
  kind: string;
  start: number;
  duration: number;
  tick: (t: number, now: number, mesh: THREE.Mesh, u: Uniforms) => void;
}

const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** Quadrado em pé, para o que fica de frente para a câmera. */
const QUAD = new THREE.PlaneGeometry(1, 1);
const BEAM_PLANE = new THREE.PlaneGeometry(1, 1, 24, 1);
const PILLAR = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
const DOME = new THREE.SphereGeometry(1, 28, 18);

function material(vertexShader: string, fragmentShader: string, uniforms: Uniforms, opts: Partial<THREE.ShaderMaterialParameters> = {}) {
  return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...BLEND, ...opts });
}

const color = () => ({ value: new THREE.Color() });

const FACTORY: Record<string, () => THREE.Mesh> = {
  slash: () =>
    new THREE.Mesh(
      SLASH_SHAPES.blade,
      material(UV_VERTEX, SLASH_FRAGMENT, { uColor: color(), uCore: color(), uHead: { value: 0 }, uTail: { value: 0.6 }, uAlpha: { value: 1 }, uFlip: { value: 0 } }, { side: THREE.DoubleSide, depthTest: false }),
    ),
  ring: () =>
    new THREE.Mesh(PLANE, material(UV_VERTEX, RING_FRAGMENT, { uColor: color(), uRadius: { value: 0 }, uWidth: { value: 0.05 }, uAlpha: { value: 1 }, uFill: { value: 0 } })),
  beam: () =>
    new THREE.Mesh(
      BEAM_PLANE,
      material(
        BEAM_VERTEX,
        BEAM_FRAGMENT,
        {
          uFrom: { value: new THREE.Vector3() },
          uTo: { value: new THREE.Vector3() },
          uWidth: { value: 0.3 },
          uColor: color(),
          uDarkCore: color(),
          uAlpha: { value: 1 },
          uTime: { value: 0 },
          uLength: { value: 1 },
          uDark: { value: 0 },
        },
        { depthTest: false, side: THREE.DoubleSide },
      ),
    ),
  pillar: () => new THREE.Mesh(PILLAR, material(PILLAR_VERTEX, PILLAR_FRAGMENT, { uColor: color(), uAlpha: { value: 1 }, uTime: { value: 0 } }, { side: THREE.DoubleSide })),
  rune: () => new THREE.Mesh(PLANE, material(UV_VERTEX, RUNE_FRAGMENT, { uColor: color(), uAlpha: { value: 1 }, uRot: { value: 0 }, uDraw: { value: 0 } })),
  dome: () => new THREE.Mesh(DOME, material(DOME_VERTEX, DOME_FRAGMENT, { uColor: color(), uAlpha: { value: 1 }, uTime: { value: 0 } }, { side: THREE.FrontSide })),
  sigil: () =>
    new THREE.Mesh(
      new THREE.BufferGeometry(),
      material(SIGIL_VERTEX, SIGIL_FRAGMENT, { uColor: color(), uReveal: { value: 0 }, uAlpha: { value: 1 } }, { depthTest: false, side: THREE.DoubleSide }),
    ),
  burst: () =>
    new THREE.Mesh(
      QUAD,
      material(
        UV_VERTEX,
        BURST_FRAGMENT,
        { uColor: color(), uCore: color(), uAlpha: { value: 1 }, uSpikes: { value: 12 }, uRot: { value: 0 }, uGrow: { value: 0 }, uSeed: { value: 0 } },
        { depthTest: false, side: THREE.DoubleSide },
      ),
    ),
  shock: () =>
    new THREE.Mesh(QUAD, material(UV_VERTEX, SHOCK_FRAGMENT, { uColor: color(), uRadius: { value: 0 }, uWidth: { value: 0.05 }, uAlpha: { value: 1 } }, { depthTest: false, side: THREE.DoubleSide })),
  crack: () =>
    new THREE.Mesh(PLANE, material(UV_VERTEX, CRACK_FRAGMENT, { uColor: color(), uAlpha: { value: 1 }, uGrow: { value: 0 }, uHeat: { value: 1 }, uSeed: { value: 0 } })),
};

const ORDER: Record<string, number> = { crack: 9, ring: 12, rune: 11, pillar: 25, dome: 26, slash: 45, beam: 44, sigil: 46, shock: 47, burst: 48 };

export class MeshFx {
  readonly group = new THREE.Group();
  private readonly free = new Map<string, THREE.Mesh[]>();
  private readonly active: Active[] = [];
  private readonly camera: () => THREE.Camera;

  constructor(camera: () => THREE.Camera) {
    this.camera = camera;
  }

  private take(kind: string): { mesh: THREE.Mesh; u: Uniforms } {
    const mesh = this.free.get(kind)?.pop() ?? FACTORY[kind]!();
    mesh.renderOrder = ORDER[kind] ?? 30;
    mesh.visible = true;
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    this.group.add(mesh);
    return { mesh, u: (mesh.material as THREE.ShaderMaterial).uniforms };
  }

  private run(kind: string, start: number, duration: number, mesh: THREE.Mesh, tick: Active["tick"]) {
    this.active.push({ mesh, kind, start, duration, tick });
  }

  update(now: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i]!;
      const t = (now - fx.start) / fx.duration;
      if (t >= 1) {
        this.group.remove(fx.mesh);
        const list = this.free.get(fx.kind) ?? [];
        list.push(fx.mesh);
        this.free.set(fx.kind, list);
        this.active.splice(i, 1);
        continue;
      }
      if (t < 0) {
        fx.mesh.visible = false;
        continue;
      }
      fx.mesh.visible = true;
      fx.tick(t, now, fx.mesh, (fx.mesh.material as THREE.ShaderMaterial).uniforms);
    }
  }

  clear(): void {
    for (const fx of this.active) this.group.remove(fx.mesh);
    this.active.length = 0;
  }

  dispose(): void {
    this.clear();
    for (const list of this.free.values()) for (const mesh of list) (mesh.material as THREE.Material).dispose();
    this.free.clear();
  }

  /**
   * Corte em arco que varre de um lado a outro, sempre de frente para a câmera (visto de cima, um arco
   * deitado no chão sumiria de perfil). `center` é o meio do arco (onde o golpe cai); o arco se abre
   * na direção do golpe na tela, girado por `tilt` (radianos); `flip` inverte o sentido da varrida;
   * `offset` desloca o arco de lado (as garras).
   */
  slash(o: { at: number; center: THREE.Vector3; dir: THREE.Vector3; color: THREE.Color; core?: THREE.Color; shape?: SlashShape; scale?: number; tilt?: number; flip?: boolean; duration?: number; offset?: number }) {
    const { mesh, u } = this.take("slash");
    mesh.geometry = SLASH_SHAPES[o.shape ?? "blade"];
    const radius = o.shape === "claw" ? 0.95 : o.shape === "wide" ? 0.8 : 0.5;
    const scale = o.scale ?? 1;
    const camera = this.camera();
    const n = camera.position.clone().sub(o.center).normalize();
    const x = o.dir.clone().addScaledVector(n, -o.dir.dot(n));
    if (x.lengthSq() < 0.04) x.set(1, 0, 0).applyQuaternion(camera.quaternion);
    x.normalize().applyAxisAngle(n, o.tilt ?? 0);
    const y = new THREE.Vector3().crossVectors(n, x);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n));
    mesh.scale.setScalar(scale);
    // O meio do arco cai em `center`: o centro do círculo fica atrás, do lado de quem bate.
    mesh.position.copy(o.center).addScaledVector(x, -radius * scale).addScaledVector(y, o.offset ?? 0);
    u.uFlip!.value = o.flip ? 1 : 0;
    u.uColor!.value.copy(o.color);
    u.uCore!.value.copy(o.core ?? new THREE.Color(1.2, 1.2, 1.2));
    const tail = o.shape === "claw" ? 0.75 : 0.6;
    u.uTail!.value = tail;
    this.run("slash", o.at, o.duration ?? 260, mesh, (t, _now, _m, uu) => {
      uu.uHead!.value = ease.out(Math.min(1, t / 0.7)) * (1 + tail);
      uu.uAlpha!.value = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    });
  }

  /** Onda no chão que se abre. */
  ring(o: { at: number; center: THREE.Vector3; color: THREE.Color; radius: number; width?: number; duration?: number; fill?: number; y?: number; alpha?: number }) {
    const { mesh, u } = this.take("ring");
    mesh.position.copy(o.center).setY(o.y ?? 0.04);
    mesh.scale.setScalar(o.radius * 2.2);
    u.uColor!.value.copy(o.color);
    u.uFill!.value = o.fill ?? 0;
    const width = (o.width ?? 0.12) / (o.radius * 1.1);
    const alpha = o.alpha ?? 1;
    this.run("ring", o.at, o.duration ?? 450, mesh, (t, _now, _m, uu) => {
      uu.uRadius!.value = (0.08 + ease.out(t) * 0.82);
      uu.uWidth!.value = width * (1 - t * 0.5);
      uu.uAlpha!.value = alpha * (1 - t) ** 1.4;
    });
  }

  /** Raio reto de `from` a `to` (com miolo branco; `dark` deixa o miolo escuro). */
  beam(o: { at: number; from: THREE.Vector3; to: THREE.Vector3; color: THREE.Color; width?: number; duration?: number; dark?: THREE.Color }) {
    const { mesh, u } = this.take("beam");
    u.uFrom!.value.copy(o.from);
    u.uTo!.value.copy(o.to);
    u.uColor!.value.copy(o.color);
    u.uLength!.value = o.from.distanceTo(o.to);
    u.uDark!.value = o.dark ? 1 : 0;
    if (o.dark) u.uDarkCore!.value.copy(o.dark);
    const width = o.width ?? 0.32;
    this.run("beam", o.at, o.duration ?? 380, mesh, (t, now, _m, uu) => {
      const grow = Math.min(1, t / 0.12);
      const shrink = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
      uu.uWidth!.value = width * (0.4 + 0.6 * grow) * (0.3 + 0.7 * shrink) * (1 + 0.08 * Math.sin(now * 0.08));
      uu.uAlpha!.value = Math.min(1, t / 0.06) * shrink;
      uu.uTime!.value = now / 1000;
    });
  }

  /** Coluna de luz que sobe do chão. */
  pillar(o: { at: number; center: THREE.Vector3; color: THREE.Color; radius?: number; height?: number; duration?: number; alpha?: number }) {
    const { mesh, u } = this.take("pillar");
    mesh.position.copy(o.center).setY(0);
    const radius = o.radius ?? 0.42;
    const height = o.height ?? 2.2;
    u.uColor!.value.copy(o.color);
    const alpha = o.alpha ?? 1;
    this.run("pillar", o.at, o.duration ?? 700, mesh, (t, now, m, uu) => {
      const r = radius * (0.55 + 0.45 * ease.out(Math.min(1, t * 3))) * (1 - t * 0.35);
      m.scale.set(r, height * ease.out(Math.min(1, t * 4)), r);
      uu.uAlpha!.value = alpha * (t < 0.15 ? t / 0.15 : (1 - t) / 0.85);
      uu.uTime!.value = now / 1000;
    });
  }

  /** Círculo mágico no chão: desenha-se girando e some. */
  rune(o: { at: number; center: THREE.Vector3; color: THREE.Color; size?: number; duration?: number; spin?: number }) {
    const { mesh, u } = this.take("rune");
    mesh.position.copy(o.center).setY(0.035);
    const size = o.size ?? 1.2;
    u.uColor!.value.copy(o.color);
    const spin = o.spin ?? 1.4;
    this.run("rune", o.at, o.duration ?? 800, mesh, (t, _now, m, uu) => {
      m.scale.setScalar(size * (0.7 + 0.3 * ease.out(Math.min(1, t * 2.5))));
      uu.uDraw!.value = ease.out(Math.min(1, t / 0.35));
      uu.uRot!.value = t * spin;
      uu.uAlpha!.value = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    });
  }

  /** Bolha de escudo que estoura para fora e some. */
  dome(o: { at: number; center: THREE.Vector3; color: THREE.Color; radius?: number; duration?: number }) {
    const { mesh, u } = this.take("dome");
    mesh.position.copy(o.center);
    const radius = o.radius ?? 0.62;
    u.uColor!.value.copy(o.color);
    this.run("dome", o.at, o.duration ?? 600, mesh, (t, now, m, uu) => {
      const pop = t < 0.25 ? ease.out(t / 0.25) * 1.08 : 1.08 - 0.08 * Math.min(1, (t - 0.25) / 0.2);
      m.scale.set(radius * pop, radius * pop * 0.9, radius * pop);
      uu.uAlpha!.value = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
      uu.uTime!.value = now / 1000;
    });
  }

  /**
   * A constelação do herói no ar, de frente para a câmera: as linhas se desenham uma a uma, seguram e
   * somem. Devolve as estrelas em coordenadas do mundo (para acender faíscas nelas).
   */
  sigil(o: { at: number; heroId: string; center: THREE.Vector3; size: number; color: THREE.Color; duration?: number; reveal?: number }): THREE.Vector3[] {
    const shape = sigilShape(o.heroId);
    if (!shape) return [];
    const { mesh, u } = this.take("sigil");
    mesh.geometry = shape.geometry;
    mesh.position.copy(o.center);
    mesh.scale.setScalar(o.size);
    mesh.quaternion.copy(this.camera().quaternion);
    u.uColor!.value.copy(o.color);
    const duration = o.duration ?? 1700;
    const reveal = (o.reveal ?? 520) / duration;
    this.run("sigil", o.at, duration, mesh, (t, _now, m, uu) => {
      m.quaternion.copy(this.camera().quaternion);
      uu.uReveal!.value = ease.inOut(Math.min(1, t / reveal)) * (shape.segments + 1);
      uu.uAlpha!.value = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
    });
    mesh.updateMatrixWorld(true);
    const matrix = new THREE.Matrix4().compose(o.center, this.camera().quaternion, new THREE.Vector3(o.size, o.size, o.size));
    return shape.stars.map((s) => new THREE.Vector3(s.x, s.y, 0).applyMatrix4(matrix));
  }

  /** O clarão do golpe: miolo branco e raios finos, de frente para a câmera; abre num instante. */
  burst(o: { at: number; center: THREE.Vector3; color: THREE.Color; core?: THREE.Color; size: number; duration?: number; spikes?: number }) {
    const { mesh, u } = this.take("burst");
    mesh.position.copy(o.center);
    mesh.scale.setScalar(o.size);
    u.uColor!.value.copy(o.color);
    u.uCore!.value.copy(o.core ?? new THREE.Color(1.4, 1.4, 1.4));
    u.uSpikes!.value = o.spikes ?? 12;
    u.uSeed!.value = Math.random() * 100;
    const turn = Math.random() * Math.PI;
    this.run("burst", o.at, o.duration ?? 220, mesh, (t, _now, m, uu) => {
      m.quaternion.copy(this.camera().quaternion);
      uu.uGrow!.value = 0.3 + 0.7 * ease.out(Math.min(1, t / 0.18));
      uu.uRot!.value = turn + t * 0.35;
      uu.uAlpha!.value = t < 0.12 ? 1 : (1 - (t - 0.12) / 0.88) ** 2.4;
    });
  }

  /** Onda de choque de frente para a câmera: anel claro que se abre rápido e afina. */
  shock(o: { at: number; center: THREE.Vector3; color: THREE.Color; radius: number; width?: number; duration?: number; alpha?: number }) {
    const { mesh, u } = this.take("shock");
    mesh.position.copy(o.center);
    mesh.scale.setScalar(o.radius * 2.1);
    u.uColor!.value.copy(o.color);
    const width = o.width ?? 0.04;
    const alpha = o.alpha ?? 1;
    this.run("shock", o.at, o.duration ?? 340, mesh, (t, _now, m, uu) => {
      m.quaternion.copy(this.camera().quaternion);
      uu.uRadius!.value = 0.12 + 0.8 * ease.out(t);
      uu.uWidth!.value = width * (1 - t * 0.6);
      uu.uAlpha!.value = alpha * (1 - t) ** 1.2;
    });
  }

  /** O chão rachado e queimado: as rachaduras abrem do centro em brasa, esfriam e somem. */
  crack(o: { at: number; center: THREE.Vector3; color: THREE.Color; radius: number; duration?: number }) {
    const { mesh, u } = this.take("crack");
    mesh.position.copy(o.center).setY(0.03);
    mesh.scale.setScalar(o.radius * 2);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    u.uColor!.value.copy(o.color);
    u.uSeed!.value = Math.random() * 100;
    const duration = o.duration ?? 1600;
    this.run("crack", o.at, duration, mesh, (t, _now, _m, uu) => {
      uu.uGrow!.value = 0.35 + 0.65 * ease.out(Math.min(1, t / 0.08));
      uu.uHeat!.value = Math.max(0, 1 - t * 2.4);
      uu.uAlpha!.value = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    });
  }
}

/**
 * O clarão de tela da ultimate (o "quadro de impacto"): a tela inteira acende na cor do golpe por um
 * instante, mais forte no meio. Soma luz por cima de tudo.
 */
export function flashMesh(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        uniform vec3 uTint;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 1.5;
          float a = uAlpha * (1.0 - 0.55 * smoothstep(0.1, 1.0, d));
          gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.15) * a, 0.0);
        }
      `,
      uniforms: { uAlpha: { value: 0 }, uTint: { value: new THREE.Color("#ffffff") } },
      ...BLEND,
      depthTest: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 60;
  return mesh;
}

/** Escurece a tela em volta (vinheta) enquanto uma ultimate acontece. Quadro na tela inteira. */
export function dimMesh(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        uniform vec3 uTint;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 1.6;
          float a = uAlpha * (0.6 + 0.4 * smoothstep(0.2, 1.0, d));
          gl_FragColor = vec4(uTint * a, a);
        }
      `,
      uniforms: { uAlpha: { value: 0 }, uTint: { value: new THREE.Color("#05030f") } },
      ...BLEND,
      depthTest: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}
