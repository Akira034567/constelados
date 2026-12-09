import * as THREE from "three";
import { bell, smoothstep as smooth, type BodyShape } from "./reshape";

/**
 * O corpo masculino dos heróis: o do artista (um super-herói maciço) mais jovem e atlético. Ombros,
 * peito, braços e pescoço menos volumosos, cintura mais fina; no rosto, olhos maiores, nariz e
 * mandíbula mais finos, queixo mais curto e sobrancelhas mais finas e menos franzidas.
 *
 * Medidas do corpo em repouso (m): olhos em (±0,0338, 1,6986, 0,066); ponta do nariz em
 * (0, 1,657, 0,115); boca em y ≈ 1,625; queixo em y ≈ 1,585; topo da cabeça em 1,81.
 */

const FINGERS = ["index", "middle", "pinky", "ring", "thumb"].flatMap((f) => ["01", "02", "03", "04_leaf"].map((k) => `${f}_${k}`));
const armBones = (s: "l" | "r") => [`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, ...FINGERS.map((f) => `${f}_${s}`)];
const TORSO = ["pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"];

export const MALE_EYE = { x: 0.0338, y: 1.6986, z: 0.066 };
/** A malha "Eyebrows" do corpo masculino: abaixo deste y são os cílios de cima. */
export const MALE_LASH_Y = 1.7049;

export interface MaleBuild {
  /** 0 = como o artista; 1 = o mais esguio (mensageiro). */
  slim: number;
  /** Quanto os olhos crescem em volta do centro. */
  eyes?: number;
}

export function maleShape({ slim, eyes = 0.1 }: MaleBuild): BodyShape {
  const shoulderIn = 0.006 + 0.016 * slim;
  return {
    build(ctx) {
      const sides = ["l", "r"] as const;
      const sign = { l: 1, r: -1 };
      const armAxis = {
        l: ctx.centers([`upperarm_l`, `lowerarm_l`], (p) => p.x, { filter: (p) => p.x > 0 }),
        r: ctx.centers([`upperarm_r`, `lowerarm_r`], (p) => -p.x, { filter: (p) => p.x < 0 }),
      };
      const legAxis = {
        l: ctx.centers([`thigh_l`, `calf_l`], (p) => p.y, { filter: (p) => p.x > 0 }),
        r: ctx.centers([`thigh_r`, `calf_r`], (p) => p.y, { filter: (p) => p.x < 0 }),
      };
      const neckAxis = ctx.centers(["neck_01"], (p) => p.y);
      const browLine = {
        l: ctx.centers(["Head"], (p) => p.x, { mesh: "Eyebrows", filter: (p) => p.x > 0 && p.y > MALE_LASH_Y, window: 0.02 }),
        r: ctx.centers(["Head"], (p) => -p.x, { mesh: "Eyebrows", filter: (p) => p.x < 0 && p.y > MALE_LASH_Y, window: 0.02 }),
      };
      const E = MALE_EYE;
      const d = new THREE.Vector3();
      const q = new THREE.Vector3();

      return {
        morph(p, v) {
          d.set(0, 0, 0);
          const x = p.x;
          const y = p.y;
          const z = p.z;
          const ax = Math.abs(x);

          if (v.mesh === "Eyes" || (v.mesh === "Eyebrows" && y < MALE_LASH_Y)) {
            q.set(Math.sign(x) * E.x, E.y, E.z);
            p.add(d.subVectors(p, q).multiplyScalar(eyes));
            return;
          }
          if (v.mesh === "Eyebrows") {
            // Mais finas, um pouco mais altas e menos franzidas (o começo, perto do nariz, sobe).
            const s = x >= 0 ? "l" : "r";
            const c = browLine[s](ax);
            const head = v.weight("Head");
            p.y = c.y + (y - c.y) * (1 - 0.35 * head);
            p.y += 0.002 + 0.003 * (1 - smooth(0.012, 0.035, ax));
            p.y += 0.0012 * bell(ax, E.x, 0.02);
            return;
          }

          const head = v.weight("Head");
          const neck = v.weight("neck_01");
          const torso = v.weight(...TORSO);

          if (torso > 0) {
            // Peito e dorsais menos largos, cintura mais fina; peitoral menos saltado.
            const sx = 0.04 + slim * (0.05 + 0.05 * bell(y, 1.3, 0.12)) + (0.06 + 0.05 * slim) * bell(y, 1.13, 0.08);
            d.x += -x * sx * torso;
            const pecs = (0.12 + 0.1 * slim) * bell(y, 1.33, 0.07) * smooth(0.02, 0.09, z);
            const belly = 0.08 * bell(y, 1.1, 0.08) * smooth(0, 0.06, z);
            d.z += -(z - 0.01) * (pecs + belly) * torso;
            // Trapézio mais baixo: o pescoço parece mais longo.
            d.y += -0.005 * bell(y, 1.47, 0.04) * smooth(0.05, 0.12, ax) * (1 - smooth(0.17, 0.22, ax)) * torso;
          }

          for (const s of sides) {
            const sg = sign[s];
            if (Math.sign(x) !== sg && ax > 0.001) continue;
            const arm = v.weight(...armBones(s));
            const shoulder = arm + 0.5 * v.weight(`clavicle_${s}`);
            d.x += -sg * shoulderIn * shoulder;
            const limb = v.weight(`upperarm_${s}`, `lowerarm_${s}`);
            if (limb > 0) {
              const k =
                (0.14 + 0.12 * slim) * smooth(0.15, 0.24, ax) * (1 - smooth(0.36, 0.44, ax)) +
                (0.08 + 0.08 * slim) * smooth(0.36, 0.44, ax) * (1 - smooth(0.56, 0.64, ax));
              const c = armAxis[s](ax);
              d.y += (c.y - y) * k * limb;
              d.z += (c.z - z) * k * limb;
            }
            const leg = v.weight(`thigh_${s}`, `calf_${s}`) * smooth(0.06, 0.14, y);
            if (leg > 0) {
              const k = 0.02 + slim * 0.05 + 0.05 * bell(y, 0.74, 0.14) + 0.04 * bell(y, 0.37, 0.1);
              const c = legAxis[s](y);
              d.x += (c.x - x) * k * leg;
              d.z += (c.z - z) * k * leg;
            }
          }

          if (neck > 0) {
            const c = neckAxis(y);
            const k = (0.07 + 0.04 * slim) * neck * (1 - smooth(1.6, 1.65, y));
            d.x += (c.x - x) * k;
            d.z += (c.z - z) * k;
          }

          if (head > 0) {
            const front = smooth(-0.07, -0.01, z);
            // Mandíbula e queixo mais finos e mais curtos: rosto mais jovem.
            const jaw = smooth(1.67, 1.595, y) * front * head;
            d.x += -x * 0.1 * jaw;
            d.z += -0.005 * smooth(1.615, 1.585, y) * smooth(0.04, 0.08, z) * head;
            d.y += 0.004 * smooth(1.61, 1.58, y) * smooth(0.02, 0.07, z) * head;
            // Terço de baixo do rosto mais curto (boca e queixo sobem um pouco).
            d.y += 0.005 * smooth(1.665, 1.6, y) * front * head;
            // Maçãs do rosto um pouco mais altas.
            const cheek = bell(ax, 0.048, 0.014) * bell(y, 1.665, 0.014) * smooth(0.02, 0.05, z) * head;
            d.z += 0.0015 * cheek;

            // Nariz mais fino e menor.
            const nose = Math.exp(-(((y - 1.66) / 0.03) ** 4)) * smooth(0.075, 0.095, z) * (1 - smooth(0.018, 0.034, ax));
            d.x += -x * 0.4 * nose;
            d.y += (1.664 - y) * 0.08 * nose;
            d.z += (0.09 - z) * 0.16 * nose;

            // Boca: cantos levemente para cima (expressão confiante, não brava).
            const mouth = smooth(0.06, 0.075, z);
            const corner = smooth(0.008, 0.024, ax) * (1 - smooth(0.032, 0.048, ax)) * bell(y, 1.626, 0.012) * mouth;
            d.y += 0.0016 * corner;

            // Olhos maiores: a pálpebra cresce junto.
            q.set(Math.sign(x) * E.x, E.y, E.z);
            const r = Math.hypot(x - q.x, y - q.y, z - q.z);
            const eye = (1 - smooth(0.022, 0.04, r)) * head;
            d.x += (x - q.x) * eyes * eye;
            d.y += (y - q.y) * eyes * eye;
            d.z += (z - q.z) * eyes * eye;
          }

          p.add(d);
        },

        bone(name, p) {
          for (const s of sides) if (name === `upperarm_${s}`) p.x -= sign[s] * shoulderIn;
        },
      };
    },
  };
}
