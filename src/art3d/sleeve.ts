import * as THREE from "three";
import { smooth } from "./garments";
import type { Poser } from "./pose";

/**
 * Manga larga (manga de anjo): tecido em volta do braço do ombro ao cotovelo, aberta ali, com a parte
 * de baixo caindo em cauda até as coxas. A parte do braço segue o osso; a cauda cai pela gravidade
 * a cada quadro, então pende certo em qualquer pose ou animação, sem simulação de pano.
 */

// ------------------------------------------------------------------ silhueta do corpo vestido

/**
 * Raio do corpo vestido em volta do eixo vertical, por altura e direção: o máximo dos pontos de
 * repouso (tronco, pernas, saias), engordado para os lados. Serve para empurrar o pano para fora.
 */
export class BodyProfile {
  private static readonly Y0 = 0.1;
  private static readonly DY = 0.02;
  private static readonly ANGLES = 48;
  private readonly rows: number;
  private readonly table: Float32Array;

  constructor(
    points: (visit: (x: number, y: number, z: number) => void) => void,
    private readonly cz = -0.02,
  ) {
    const { Y0, DY, ANGLES } = BodyProfile;
    this.rows = Math.ceil((1.6 - Y0) / DY);
    const raw = new Float32Array(this.rows * ANGLES);
    points((x, y, z) => {
      const row = Math.floor((y - Y0) / DY);
      if (row < 0 || row >= this.rows) return;
      const dz = z - cz;
      const k = this.bin(Math.atan2(dz, x));
      raw[row * ANGLES + k] = Math.max(raw[row * ANGLES + k]!, Math.hypot(x, dz));
    });
    // Engorda: cada célula fica com o máximo das vizinhas (altura ± 1, direção ± 2).
    this.table = new Float32Array(raw.length);
    for (let r = 0; r < this.rows; r++) {
      for (let k = 0; k < ANGLES; k++) {
        let m = 0;
        for (let dr = -1; dr <= 1; dr++) {
          const rr = r + dr;
          if (rr < 0 || rr >= this.rows) continue;
          for (let dk = -2; dk <= 2; dk++) m = Math.max(m, raw[rr * ANGLES + ((k + dk + ANGLES) % ANGLES)]!);
        }
        this.table[r * ANGLES + k] = m;
      }
    }
  }

  private bin(angle: number): number {
    const { ANGLES } = BodyProfile;
    return ((Math.round((angle / (Math.PI * 2)) * ANGLES) % ANGLES) + ANGLES) % ANGLES;
  }

  /** Empurra `p` para fora do corpo (com folga `margin`), na horizontal. */
  push(p: THREE.Vector3, margin: number) {
    const { Y0, DY, ANGLES } = BodyProfile;
    const row = Math.floor((p.y - Y0) / DY);
    if (row < 0 || row >= this.rows) return;
    const dz = p.z - this.cz;
    const rho = Math.hypot(p.x, dz);
    const need = this.table[row * ANGLES + this.bin(Math.atan2(dz, p.x))]!;
    if (need <= 0 || rho >= need + margin || rho < 1e-6) return;
    const k = (need + margin) / rho;
    p.x *= k;
    p.z = this.cz + dz * k;
  }
}

// ------------------------------------------------------------------ fita que se mexe

/** Tubo achatado ao longo de um caminho que muda a cada quadro (topologia fixa). */
class LiveRibbon {
  private static readonly RING = 6;
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;

  constructor(
    private readonly count: number,
    private readonly width: number,
    private readonly thick: number,
    material: THREE.Material,
    name: string,
  ) {
    const { RING } = LiveRibbon;
    const g = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(count * RING * 3), 3);
    this.position.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.position);
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * RING * 3), 3));
    const index: number[] = [];
    for (let s = 0; s + 1 < count; s++) {
      for (let k = 0; k < RING; k++) {
        const a = s * RING + k;
        const b = s * RING + ((k + 1) % RING);
        index.push(a, a + RING, b, b, a + RING, b + RING);
      }
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
  }

  /** Caminho e normal do pano em cada ponto (a fita deita no pano). */
  update(path: THREE.Vector3[], normals: THREE.Vector3[]) {
    const { RING } = LiveRibbon;
    const t = new THREE.Vector3();
    const n = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let s = 0; s < this.count; s++) {
      t.subVectors(path[Math.min(this.count - 1, s + 1)]!, path[Math.max(0, s - 1)]!).normalize();
      n.copy(normals[s]!).addScaledVector(t, -normals[s]!.dot(t)).normalize();
      b.crossVectors(t, n).normalize();
      for (let k = 0; k < RING; k++) {
        const a = (k / RING) * Math.PI * 2;
        const p = path[s]!;
        const x = (Math.cos(a) * this.width) / 2;
        const y = (Math.sin(a) * this.thick) / 2;
        this.position.setXYZ(s * RING + k, p.x + b.x * x + n.x * y, p.y + b.y * x + n.y * y, p.z + b.z * x + n.z * y);
      }
    }
    this.position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// ------------------------------------------------------------------ manga

export interface SleeveSpec {
  side: "l" | "r";
  /** Distância do ombro (m, ao longo do braço) onde a manga começa e onde abre. */
  from: number;
  to: number;
  /** Raio no começo e na abertura. */
  r0: number;
  r1: number;
  /** Ângulos cobertos em volta do braço: 0 = em cima na pose T (fora, com o braço caído), +π/2 = frente. */
  arc: [number, number];
  /** Comprimento da cauda que cai da abertura (no lado oposto ao antebraço). */
  tail: number;
  /** Quanto a barra da cauda abre para fora do corpo (m). */
  flare: number;
  material: THREE.Material;
  trim: THREE.Material;
  body: BodyProfile;
}

export interface Sleeve {
  objects: THREE.Object3D[];
  update(time: number): void;
}

export function buildSleeve(spec: SleeveSpec, poser: Poser, bone: THREE.Bone, root: THREE.Object3D): Sleeve {
  const COLS = 30;
  const ARM_ROWS = 9;
  const TAIL_ROWS = 16;
  const ROWS = ARM_ROWS + TAIL_ROWS;
  const sign = spec.side === "l" ? 1 : -1;

  // Repouso (pose T): eixo do braço e as direções em volta dele.
  const S = poser.at(`upperarm_${spec.side}`);
  const E = poser.at(`lowerarm_${spec.side}`);
  const axis = E.clone().sub(S).normalize();
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const fwd = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).addScaledVector(up, -up.z).normalize();
  const dirs = Array.from({ length: COLS }, (_, k) => {
    const a = THREE.MathUtils.lerp(spec.arc[0], spec.arc[1], k / (COLS - 1));
    return up.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a));
  });
  const ease = (j: number) => j / (ARM_ROWS - 1);
  const restArm = Array.from({ length: ARM_ROWS }, (_, j) => {
    const v = ease(j);
    const t = THREE.MathUtils.lerp(spec.from, spec.to, v);
    const r = THREE.MathUtils.lerp(spec.r0, spec.r1, v ** 1.4);
    return dirs.map((d) => S.clone().addScaledVector(axis, t).addScaledVector(d, r));
  });
  // O osso em repouso, no espaço do personagem (o grupo de fora ainda está na origem).
  root.updateMatrixWorld(true);
  const restInverse = bone.matrixWorld.clone().invert();

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(ROWS * COLS * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(ROWS * COLS * 3), 3));
  const uv = new Float32Array(ROWS * COLS * 2);
  for (let j = 0; j < ROWS; j++) for (let k = 0; k < COLS; k++) uv.set([k / (COLS - 1), j / (ROWS - 1)], (j * COLS + k) * 2);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const index: number[] = [];
  for (let j = 0; j + 1 < ROWS; j++) {
    for (let k = 0; k + 1 < COLS; k++) {
      const a = j * COLS + k;
      // Frente de fora: com sign > 0 os ângulos crescem de cima para a frente (giro em volta de +x).
      if (sign > 0) index.push(a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS);
      else index.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1);
    }
  }
  geometry.setIndex(index);
  const cloth = new THREE.Mesh(geometry, spec.material);
  cloth.name = `sleeve_${spec.side}`;
  cloth.frustumCulled = false;
  const hem = new LiveRibbon(COLS, 0.02, 0.007, spec.trim, `sleeve_${spec.side}:hem`);

  const M = new THREE.Matrix4();
  const R = new THREE.Matrix3();
  const g = new THREE.Vector3(0, -1, 0);
  const p = new THREE.Vector3();
  const axisNow = new THREE.Vector3();
  const dirNow = new THREE.Vector3();
  const forearm = new THREE.Vector3();
  const away = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const pull = new THREE.Vector3();
  const ring = new THREE.Vector3();
  const control = new THREE.Vector3();
  const end = new THREE.Vector3();
  const hemPath = Array.from({ length: COLS }, () => new THREE.Vector3());
  const hemNormals = Array.from({ length: COLS }, () => new THREE.Vector3());
  const radial = Array.from({ length: COLS }, () => new THREE.Vector3());
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  const perp = (v: THREE.Vector3, n: THREE.Vector3) => v.addScaledVector(n, -v.dot(n));

  return {
    objects: [cloth, hem.mesh],
    update(time) {
      bone.updateWorldMatrix(true, false);
      M.copy(root.matrixWorld).invert().multiply(bone.matrixWorld).multiply(restInverse);
      R.setFromMatrix4(M);
      axisNow.copy(axis).applyMatrix3(R).normalize();
      // Para onde a cauda cai: longe do antebraço, para baixo e para fora do corpo.
      const elbow = poser.where(`lowerarm_${spec.side}`);
      forearm.copy(poser.where(`hand_${spec.side}`)).sub(elbow);
      perp(forearm, axisNow).normalize();
      away.set(elbow.x, 0, elbow.z + 0.02).normalize();
      outward.copy(away);
      perp(away, axisNow);
      pull.copy(g);
      perp(pull, axisNow);
      pull.multiplyScalar(1.2).addScaledVector(forearm, -1).addScaledVector(away, 0.7);
      if (pull.lengthSq() < 1e-6) pull.copy(forearm).negate();
      pull.normalize();
      // Com o braço erguido (o cotovelo na frente do peito, num feitiço), a cauda cairia na frente do
      // corpo como um avental: ela encurta conforme o braço sobe.
      const lift = 0.05 + 0.95 * smooth(0.55, 0.85, -axisNow.y);

      for (let j = 0; j < ARM_ROWS; j++) {
        for (let k = 0; k < COLS; k++) {
          p.copy(restArm[j]![k]!).applyMatrix4(M);
          if (j > 1) spec.body.push(p, 0.012);
          position.setXYZ(j * COLS + k, p.x, p.y, p.z);
        }
      }
      for (let k = 0; k < COLS; k++) {
        ring.copy(restArm[ARM_ROWS - 1]![k]!).applyMatrix4(M);
        dirNow.copy(dirs[k]!).applyMatrix3(R).normalize();
        radial[k]!.copy(dirNow);
        const w = smooth(-0.6, 0.7, dirNow.dot(pull));
        const len = spec.tail * w * lift;
        // Sai na direção do braço e se curva para baixo (curva de Bézier até a barra), abrindo para
        // fora do corpo.
        control.copy(ring).addScaledVector(axisNow, 0.3 * len).addScaledVector(dirNow, 0.03 * w);
        end.copy(ring).addScaledVector(g, len).addScaledVector(dirNow, 0.06 * w).addScaledVector(outward, spec.flare * w);
        // Dobras: a barra ondula para dentro e para fora em volta do braço.
        end.addScaledVector(dirNow, 0.028 * w * Math.sin(k * 0.95 + 0.6));
        // Um balanço leve na barra.
        end.x += Math.sin(time * 1.1 + k * 0.17 + sign) * 0.012 * w;
        end.z += Math.cos(time * 0.9 + k * 0.13) * 0.01 * w;
        for (let j = 1; j <= TAIL_ROWS; j++) {
          const s = j / TAIL_ROWS;
          p.copy(ring)
            .multiplyScalar((1 - s) ** 2)
            .addScaledVector(control, 2 * (1 - s) * s)
            .addScaledVector(end, s * s);
          spec.body.push(p, 0.014);
          position.setXYZ((ARM_ROWS - 1 + j) * COLS + k, p.x, p.y, p.z);
        }
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
      for (let k = 0; k < COLS; k++) {
        const v = (ROWS - 1) * COLS + k;
        hemPath[k]!.fromBufferAttribute(position, v);
        hemNormals[k]!.fromBufferAttribute(normal, v);
        // Onde a cauda some (só a borda da abertura), o pano é o cone do braço: normal radial.
        if (hemNormals[k]!.lengthSq() < 0.25) hemNormals[k]!.copy(radial[k]!);
      }
      hem.update(hemPath, hemNormals);
    },
  };
}
