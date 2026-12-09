import * as THREE from "three";
import { bell, smoothstep as smooth, type BodyShape } from "./reshape";

/**
 * O corpo da Cassiopeia: o da artista, mais esguio. Cintura fina, tronco e ombros mais estreitos,
 * braços, pernas e pescoço mais finos; no rosto, nariz fino, queixo e mandíbula mais delicados,
 * olhos maiores, sobrancelhas finas e arqueadas, lábios mais cheios e com os cantos para cima.
 *
 * Medidas do corpo em repouso (m): cintura em y ≈ 1,16; olhos em (±0,0345, 1,656); ponta do nariz
 * em (0, 1,617, 0,112); cantos da boca em (±0,028, 1,586, 0,075).
 */

const FINGERS = ["index", "middle", "pinky", "ring", "thumb"].flatMap((f) => ["01", "02", "03", "04_leaf"].map((k) => `${f}_${k}`));
const armBones = (s: "l" | "r") => [`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, ...FINGERS.map((f) => `${f}_${s}`)];
const TORSO = ["pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"];

/** Quanto os ombros entram (m, de cada lado). */
const SHOULDER_IN = 0.013;
const EYE = { x: 0.0345, y: 1.656, z: 0.058 };
const EYE_SCALE = 0.09;
/**
 * A malha "Eyebrows" tem duas peças de cada lado: a sobrancelha (y ≥ 1,669) e os cílios de cima
 * (y ≤ 1,664). Abaixo deste y são cílios.
 */
export const LASH_Y = 1.6665;

export const CASSIOPEIA_SHAPE: BodyShape = {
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
    // Linha do meio de cada sobrancelha (por x), para afinar em volta dela.
    const browLine = {
      l: ctx.centers(["Head"], (p) => p.x, { mesh: "Eyebrows", filter: (p) => p.x > 0 && p.y > LASH_Y, window: 0.02 }),
      r: ctx.centers(["Head"], (p) => -p.x, { mesh: "Eyebrows", filter: (p) => p.x < 0 && p.y > LASH_Y, window: 0.02 }),
    };

    const d = new THREE.Vector3();
    const q = new THREE.Vector3();

    return {
      morph(p, v) {
        d.set(0, 0, 0);
        const x = p.x;
        const y = p.y;
        const z = p.z;
        const ax = Math.abs(x);

        if (v.mesh === "Eyes" || (v.mesh === "Eyebrows" && y < LASH_Y)) {
          // O olho inteiro (e os cílios) cresce em volta do próprio centro.
          q.set(Math.sign(x) * EYE.x, EYE.y, EYE.z);
          p.add(d.subVectors(p, q).multiplyScalar(EYE_SCALE));
          return;
        }

        if (v.mesh === "Eyebrows") {
          // Finas e arqueadas: metade da espessura, o arco sobe no terço de fora.
          const s = x >= 0 ? "l" : "r";
          const c = browLine[s](ax);
          const head = v.weight("Head");
          p.y = c.y + (y - c.y) * (1 - 0.5 * head);
          p.y += 0.0015 + 0.0025 * bell(ax, 0.043, 0.012) - 0.002 * smooth(0.052, 0.064, ax);
          // Acompanha os olhos maiores.
          p.y += 0.0012 * bell(ax, EYE.x, 0.02);
          return;
        }

        // ---------------------------------------------------------- corpo
        const head = v.weight("Head");
        const neck = v.weight("neck_01");
        const torso = v.weight(...TORSO);

        // Tronco: cintura bem marcada, costelas e quadril um pouco mais estreitos, barriga lisa.
        if (torso > 0) {
          const sx = 0.035 + 0.13 * bell(y, 1.165, 0.085) + 0.015 * bell(y, 0.99, 0.08);
          d.x += -x * sx * torso;
          const belly = 0.1 * bell(y, 1.1, 0.09) * smooth(0, 0.06, z);
          const depth = 0.04 * bell(y, 1.16, 0.1);
          d.z += -(z + 0.02) * (belly + depth) * torso;
        }

        for (const s of sides) {
          const sg = sign[s];
          if (Math.sign(x) !== sg && ax > 0.001) continue;
          // Ombros para dentro (o braço inteiro vai junto).
          const arm = v.weight(...armBones(s));
          const shoulder = arm + 0.5 * v.weight(`clavicle_${s}`);
          d.x += -sg * SHOULDER_IN * shoulder;
          // Braço mais fino em volta do eixo: mais no braço, menos no antebraço, nada na mão.
          const limb = v.weight(`upperarm_${s}`, `lowerarm_${s}`);
          if (limb > 0) {
            const k = 0.16 * smooth(0.17, 0.25, ax) * (1 - smooth(0.36, 0.44, ax)) + 0.1 * smooth(0.36, 0.44, ax) * (1 - smooth(0.56, 0.64, ax));
            const c = armAxis[s](ax);
            d.y += (c.y - y) * k * limb;
            d.z += (c.z - z) * k * limb;
          }
          // Pernas mais finas (coxa e panturrilha), pés como estão.
          const leg = v.weight(`thigh_${s}`, `calf_${s}`) * smooth(0.06, 0.14, y);
          if (leg > 0) {
            const k = 0.03 + 0.085 * bell(y, 0.74, 0.14) + 0.05 * bell(y, 0.37, 0.1);
            const c = legAxis[s](y);
            d.x += (c.x - x) * k * leg;
            d.z += (c.z - z) * k * leg;
          }
        }

        // Pescoço mais fino.
        if (neck > 0) {
          const c = neckAxis(y);
          const k = 0.11 * neck * (1 - smooth(1.55, 1.6, y));
          d.x += (c.x - x) * k;
          d.z += (c.z - z) * k;
        }

        // ---------------------------------------------------------- rosto
        if (head > 0) {
          const front = smooth(-0.07, -0.01, z);
          // Mandíbula e queixo mais delicados.
          const jaw = smooth(1.625, 1.555, y) * front * head;
          d.x += -x * 0.07 * jaw;
          d.z += -0.003 * smooth(1.578, 1.548, y) * smooth(0.04, 0.075, z) * head;
          d.y += 0.002 * smooth(1.575, 1.545, y) * smooth(0.03, 0.07, z) * head;

          // Nariz fino e um pouco menor (sem achatar: de lado ele continua com perfil).
          const nose = Math.exp(-(((y - 1.617) / 0.026) ** 4)) * smooth(0.06, 0.078, z) * (1 - smooth(0.016, 0.03, ax));
          d.x += -x * 0.36 * nose;
          d.y += (1.622 - y) * 0.07 * nose;
          d.z += (0.074 - z) * 0.08 * nose;
          d.y += 0.001 * nose * smooth(0.095, 0.112, z);

          // Boca: lábios só um pouco mais cheios e os cantos levemente para cima (sorriso suave,
          // que continua reto quando a cabeça vira de lado).
          const mouth = smooth(0.055, 0.07, z);
          const lips = Math.exp(-((ax / 0.026) ** 4)) * Math.exp(-(((y - 1.585) / 0.014) ** 4)) * mouth;
          d.y += (y - 1.586) * 0.08 * lips;
          d.z += 0.001 * lips * bell(y, 1.586, 0.01);
          const corner = smooth(0.006, 0.027, ax) * (1 - smooth(0.036, 0.052, ax)) * bell(y, 1.586, 0.013) * mouth;
          d.y += 0.003 * corner;
          d.x += Math.sign(x) * 0.0006 * corner;
          d.z += -0.0008 * corner;
          // Bochechas um pouco mais cheias no sorriso.
          const cheek = bell(ax, 0.042, 0.014) * bell(y, 1.603, 0.014) * smooth(0.02, 0.05, z) * head;
          d.y += 0.001 * cheek;
          d.z += 0.0012 * cheek;
          d.x += Math.sign(x) * 0.0005 * cheek;
          // Queixo mais curto.
          d.y += 0.0025 * smooth(1.575, 1.545, y) * front * head;

          // Olhos maiores: a pálpebra cresce junto com o olho.
          q.set(Math.sign(x) * EYE.x, EYE.y, EYE.z);
          const r = Math.hypot(x - q.x, y - q.y, z - q.z);
          const eye = (1 - smooth(0.022, 0.04, r)) * head;
          d.x += (x - q.x) * EYE_SCALE * eye;
          d.y += (y - q.y) * EYE_SCALE * eye;
          d.z += (z - q.z) * EYE_SCALE * eye;
        }

        p.add(d);
      },

      bone(name, p) {
        for (const s of sides) if (name === `upperarm_${s}`) p.x -= sign[s] * SHOULDER_IN;
      },
    };
  },
};
