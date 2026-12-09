import * as THREE from "three";
import { smooth } from "./garments";
import type { HeroContext } from "./hero3d";
import type { ArmGoal, Poser } from "./pose";

/**
 * Ajudantes de pose comuns aos heróis: pernas mais juntas nas animações paradas, prender adereços aos
 * ossos (na pose de estátua ou em repouso) e o encaixe da mão em volta de um cabo.
 */

/**
 * Pernas mais juntas: as animações paradas abrem os pés bem além do quadril; o tornozelo vem para
 * `stance` da linha do centro (mantendo a altura) e o pé de trás chega um pouco para a frente. No
 * andar os pés já passam por baixo do quadril, e aí nada muda.
 */
export function legsTogether(poser: Poser, stance = 0.085, step: [number, number] = [-0.2, 0.15]) {
  const ankle = new THREE.Vector3();
  return () => {
    for (const s of ["l", "r"] as const) {
      const sign = Math.sign(poser.at(`thigh_${s}`).x);
      const hipX = sign * poser.where(`thigh_${s}`).x;
      ankle.copy(poser.where(`foot_${s}`));
      const out = sign * ankle.x;
      const w = smooth(0.02, 0.05, out - hipX);
      if (w <= 0) continue;
      ankle.x = sign * THREE.MathUtils.lerp(out, Math.min(out, stance), w);
      ankle.z = THREE.MathUtils.lerp(ankle.z, THREE.MathUtils.clamp(ankle.z, ...step), w);
      poser.leg(s, ankle);
    }
  };
}

/** Prende o objeto (já posto no espaço do personagem) ao osso, mantendo onde está agora. */
export function attach(ctx: HeroContext, object: THREE.Object3D, bone: string) {
  ctx.rig.add(object);
  ctx.rig.updateMatrixWorld(true);
  ctx.bone(bone).attach(object);
}

/**
 * Põe os braços na pose de estátua, deixa `place` posicionar e prender os adereços (no espaço do
 * personagem, já com as mãos no lugar) e volta o esqueleto ao repouso. Na pose o adereço fica
 * exatamente onde foi desenhado; nas outras animações vai junto com o osso.
 */
export function inPose(ctx: HeroContext, goals: ArmGoal[], place: () => void) {
  const snap = ctx.poser.snapshot();
  for (const goal of goals) ctx.poser.arm(goal, 1);
  ctx.rig.updateMatrixWorld(true);
  place();
  ctx.poser.restore(snap);
}

/** Onde fica o centro do punho fechado, a partir do punho, para uma orientação de mão. */
export function gripOffset(goal: ArmGoal, along = 0.068, palm = 0.026): THREE.Vector3 {
  const f = goal.hand.fingers.clone().normalize();
  const p = goal.hand.palm.clone().addScaledVector(f, -goal.hand.palm.dot(f)).normalize();
  return f.multiplyScalar(along).addScaledVector(p, palm);
}
