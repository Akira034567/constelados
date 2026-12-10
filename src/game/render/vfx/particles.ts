import * as THREE from "three";
import { ATLAS_COLS, ATLAS_ROWS, CELL, atlasTexture, type Cell } from "./atlas";

/**
 * Partículas dos efeitos: um único desenho instanciado (uma chamada de desenho para todas), simulado
 * na CPU. Cada partícula é um quadradinho virado para a câmera com um desenho do atlas. A mistura é
 * de alfa pré-multiplicado: `additive` soma luz (brilhos, faíscas), sem ele cobre (fumaça, pedra).
 */
export interface Spawn {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Segundos. */
  life: number;
  /** Tamanho no mundo (casas). */
  size: number;
  sizeEnd?: number;
  /** Cor linear; acima de 1 vira brilho no bloom. */
  color: THREE.Color;
  alpha?: number;
  cell: Cell;
  rot?: number;
  spin?: number;
  /** Aceleração para baixo (casas/s²); negativa sobe. */
  gravity?: number;
  /** Freio do movimento, por segundo. */
  drag?: number;
  /** Estica na direção do movimento (rastros, faíscas): fator por unidade de velocidade. */
  stretch?: number;
  /** Comprimento do risco (casas), no lugar de `stretch`: estica até ele na velocidade de saída. */
  length?: number;
  /** Miolo branco onde o desenho é mais denso (0–1). */
  hot?: number;
  additive?: boolean;
  /** Fração da vida para aparecer. */
  fadeIn?: number;
  /** Fração da vida a partir da qual some. */
  fadeOut?: number;
  /** Segundos até nascer. */
  delay?: number;
  /** Órbita horizontal em volta de (x, z): raio e velocidade angular (rad/s). */
  orbit?: { r: number; w: number; a?: number; rEnd?: number };
  /** Atração para um ponto (casas/s² por casa de distância). */
  pull?: { x: number; y: number; z: number; k: number };
}

const QUAD = new THREE.PlaneGeometry(1, 1);

const vertexShader = /* glsl */ `
  attribute vec3 iPos;
  attribute vec3 iVel;
  attribute vec4 iColor;
  attribute vec4 iData;
  attribute vec2 iMisc;
  uniform vec2 uGrid;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec2 vMisc;
  void main() {
    vec4 center = modelViewMatrix * vec4(iPos, 1.0);
    vec2 corner = position.xy;
    float size = iData.x;
    vec2 offset;
    if (iData.w > 0.0) {
      vec2 v = (modelViewMatrix * vec4(iVel, 0.0)).xy;
      float speed = length(v);
      vec2 dir = speed > 1e-4 ? v / speed : vec2(1.0, 0.0);
      vec2 side = vec2(-dir.y, dir.x);
      float along = size * (1.0 + iData.w * speed);
      offset = dir * corner.x * along + side * corner.y * size;
    } else {
      float c = cos(iData.y);
      float s = sin(iData.y);
      offset = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c) * size;
    }
    center.xy += offset;
    gl_Position = projectionMatrix * center;
    float cell = iData.z;
    float col = mod(cell, uGrid.x);
    float row = floor(cell / uGrid.x);
    vec2 local = corner + 0.5;
    vUv = vec2((col + local.x) / uGrid.x, 1.0 - (row + 1.0 - local.y) / uGrid.y);
    vColor = iColor;
    vMisc = iMisc;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;
  varying vec2 vMisc;
  void main() {
    float shape = texture2D(uMap, vUv).a;
    float a = shape * vColor.a;
    if (a < 0.004) discard;
    float peak = max(1.0, max(vColor.r, max(vColor.g, vColor.b)));
    vec3 rgb = mix(vColor.rgb, vec3(peak), vMisc.x * smoothstep(0.5, 1.0, shape));
    gl_FragColor = vec4(rgb * a, a * (1.0 - vMisc.y));
    #include <colorspace_fragment>
  }
`;

export class ParticleLayer {
  readonly mesh: THREE.Mesh;
  private count = 0;
  private readonly max: number;
  // Estado de simulação (estrutura de vetores).
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly col: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly fade: Float32Array;
  private readonly cell: Float32Array;
  private readonly stretch: Float32Array;
  private readonly misc: Float32Array;
  private readonly orbit: Float32Array;
  private readonly pull: Float32Array;
  // Atributos do desenho.
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aColor: THREE.InstancedBufferAttribute;
  private readonly aData: THREE.InstancedBufferAttribute;
  private readonly aMisc: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;

  constructor(max: number, depthTest: boolean) {
    this.max = max;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.fade = new Float32Array(max * 2);
    this.cell = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.misc = new Float32Array(max * 2);
    this.orbit = new Float32Array(max * 6);
    this.pull = new Float32Array(max * 4);

    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = QUAD.index;
    geometry.setAttribute("position", QUAD.getAttribute("position"));
    const dyn = (size: number) => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
      attr.setUsage(THREE.DynamicDrawUsage);
      return attr;
    };
    this.aPos = dyn(3);
    this.aVel = dyn(3);
    this.aColor = dyn(4);
    this.aData = dyn(4);
    this.aMisc = dyn(2);
    geometry.setAttribute("iPos", this.aPos);
    geometry.setAttribute("iVel", this.aVel);
    geometry.setAttribute("iColor", this.aColor);
    geometry.setAttribute("iData", this.aData);
    geometry.setAttribute("iMisc", this.aMisc);
    geometry.instanceCount = 0;
    this.geometry = geometry;

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uMap: { value: atlasTexture() }, uGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) } },
      transparent: true,
      depthWrite: false,
      depthTest,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = depthTest ? 20 : 40;
  }

  get alive(): number {
    return this.count;
  }

  spawn(s: Spawn): void {
    if (this.count >= this.max) return;
    const i = this.count++;
    const i3 = i * 3;
    this.p[i3] = s.x;
    this.p[i3 + 1] = s.y;
    this.p[i3 + 2] = s.z;
    this.v[i3] = s.vx ?? 0;
    this.v[i3 + 1] = s.vy ?? 0;
    this.v[i3 + 2] = s.vz ?? 0;
    this.age[i] = -(s.delay ?? 0);
    this.life[i] = Math.max(0.01, s.life);
    this.size0[i] = s.size;
    this.size1[i] = s.sizeEnd ?? s.size;
    this.rot[i] = s.rot ?? 0;
    this.spin[i] = s.spin ?? 0;
    const i4 = i * 4;
    this.col[i4] = s.color.r;
    this.col[i4 + 1] = s.color.g;
    this.col[i4 + 2] = s.color.b;
    this.col[i4 + 3] = s.alpha ?? 1;
    this.gravity[i] = s.gravity ?? 0;
    this.drag[i] = s.drag ?? 0;
    this.fade[i * 2] = s.fadeIn ?? 0.08;
    this.fade[i * 2 + 1] = s.fadeOut ?? 0.35;
    this.cell[i] = CELL[s.cell];
    const speed = Math.hypot(s.vx ?? 0, s.vy ?? 0, s.vz ?? 0);
    this.stretch[i] = s.length ? Math.max(0, s.length / s.size - 1) / Math.max(speed, 0.05) : (s.stretch ?? 0);
    this.misc[i * 2] = s.hot ?? 0;
    this.misc[i * 2 + 1] = s.additive === false ? 0 : 1;
    const i6 = i * 6;
    if (s.orbit) {
      this.orbit[i6] = s.orbit.r;
      this.orbit[i6 + 1] = s.orbit.w;
      this.orbit[i6 + 2] = s.orbit.a ?? Math.random() * Math.PI * 2;
      this.orbit[i6 + 3] = s.x;
      this.orbit[i6 + 4] = s.z;
      this.orbit[i6 + 5] = s.orbit.rEnd ?? s.orbit.r;
    } else this.orbit[i6] = -1;
    if (s.pull) {
      this.pull[i4] = s.pull.x;
      this.pull[i4 + 1] = s.pull.y;
      this.pull[i4 + 2] = s.pull.z;
      this.pull[i4 + 3] = s.pull.k;
    } else this.pull[i4 + 3] = 0;
  }

  /** Copia a partícula `from` para `to` (para tirar as mortas sem buracos). */
  private move(from: number, to: number): void {
    const copy = (arr: Float32Array, n: number) => {
      for (let k = 0; k < n; k++) arr[to * n + k] = arr[from * n + k]!;
    };
    copy(this.p, 3);
    copy(this.v, 3);
    copy(this.age, 1);
    copy(this.life, 1);
    copy(this.size0, 1);
    copy(this.size1, 1);
    copy(this.rot, 1);
    copy(this.spin, 1);
    copy(this.col, 4);
    copy(this.gravity, 1);
    copy(this.drag, 1);
    copy(this.fade, 2);
    copy(this.cell, 1);
    copy(this.stretch, 1);
    copy(this.misc, 2);
    copy(this.orbit, 6);
    copy(this.pull, 4);
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.age[i]! += dt;
      if (this.age[i]! >= this.life[i]!) {
        this.count--;
        if (i !== this.count) this.move(this.count, i);
        continue;
      }
      i++;
    }
    const pos = this.aPos.array as Float32Array;
    const vel = this.aVel.array as Float32Array;
    const color = this.aColor.array as Float32Array;
    const data = this.aData.array as Float32Array;
    const misc = this.aMisc.array as Float32Array;
    for (let j = 0; j < this.count; j++) {
      const j3 = j * 3;
      const j4 = j * 4;
      const age = this.age[j]!;
      if (age < 0) {
        // Ainda não nasceu: fica invisível no lugar.
        color[j4 + 3] = 0;
        data[j4] = 0;
        pos[j3] = this.p[j3]!;
        pos[j3 + 1] = this.p[j3 + 1]!;
        pos[j3 + 2] = this.p[j3 + 2]!;
        continue;
      }
      const t = age / this.life[j]!;
      const damp = Math.exp(-this.drag[j]! * dt);
      let vx = this.v[j3]! * damp;
      let vy = this.v[j3 + 1]! * damp - this.gravity[j]! * dt;
      let vz = this.v[j3 + 2]! * damp;
      const k = this.pull[j4 + 3]!;
      if (k !== 0) {
        vx += (this.pull[j4]! - this.p[j3]!) * k * dt;
        vy += (this.pull[j4 + 1]! - this.p[j3 + 1]!) * k * dt;
        vz += (this.pull[j4 + 2]! - this.p[j3 + 2]!) * k * dt;
      }
      this.v[j3] = vx;
      this.v[j3 + 1] = vy;
      this.v[j3 + 2] = vz;
      const j6 = j * 6;
      const r0 = this.orbit[j6]!;
      if (r0 >= 0) {
        // Órbita: o centro anda com a velocidade; a partícula gira em volta dele.
        this.orbit[j6 + 3]! += vx * dt;
        this.orbit[j6 + 4]! += vz * dt;
        const r = r0 + (this.orbit[j6 + 5]! - r0) * t;
        const a = this.orbit[j6 + 2]! + this.orbit[j6 + 1]! * age;
        const nx = this.orbit[j6 + 3]! + Math.cos(a) * r;
        const nz = this.orbit[j6 + 4]! + Math.sin(a) * r;
        vel[j3] = (nx - this.p[j3]!) / Math.max(dt, 1e-3);
        vel[j3 + 2] = (nz - this.p[j3 + 2]!) / Math.max(dt, 1e-3);
        vel[j3 + 1] = vy;
        this.p[j3] = nx;
        this.p[j3 + 2] = nz;
        this.p[j3 + 1]! += vy * dt;
      } else {
        this.p[j3]! += vx * dt;
        this.p[j3 + 1]! += vy * dt;
        this.p[j3 + 2]! += vz * dt;
        vel[j3] = vx;
        vel[j3 + 1] = vy;
        vel[j3 + 2] = vz;
      }
      pos[j3] = this.p[j3]!;
      pos[j3 + 1] = this.p[j3 + 1]!;
      pos[j3 + 2] = this.p[j3 + 2]!;
      this.rot[j]! += this.spin[j]! * dt;

      const fadeIn = this.fade[j * 2]!;
      const fadeOut = this.fade[j * 2 + 1]!;
      const appear = fadeIn > 0 ? Math.min(1, t / fadeIn) : 1;
      const vanish = t <= fadeOut ? 1 : 1 - (t - fadeOut) / Math.max(1e-3, 1 - fadeOut);
      const eased = 1 - (1 - t) * (1 - t);
      color[j4] = this.col[j4]!;
      color[j4 + 1] = this.col[j4 + 1]!;
      color[j4 + 2] = this.col[j4 + 2]!;
      color[j4 + 3] = this.col[j4 + 3]! * appear * vanish * vanish;
      data[j4] = this.size0[j]! + (this.size1[j]! - this.size0[j]!) * eased;
      data[j4 + 1] = this.rot[j]!;
      data[j4 + 2] = this.cell[j]!;
      data[j4 + 3] = this.stretch[j]!;
      misc[j * 2] = this.misc[j * 2]!;
      misc[j * 2 + 1] = this.misc[j * 2 + 1]!;
    }
    this.geometry.instanceCount = this.count;
    for (const attr of [this.aPos, this.aVel, this.aColor, this.aData, this.aMisc]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  clear(): void {
    this.count = 0;
    this.geometry.instanceCount = 0;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
