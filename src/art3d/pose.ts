import * as THREE from "three";

/**
 * Pose por cima da animação: depois do AnimationMixer, os braços vão para alvos no espaço do
 * personagem (IK de dois ossos com o cotovelo no plano certo), a mão gira para a orientação pedida
 * e os dedos fecham. É assim que a Cassiopeia segura o cajado e abre a palma para a constelação em
 * qualquer animação, sem precisar de animação nova.
 *
 * Tudo é medido no esqueleto em repouso (pose T: braços em ±x, palmas para baixo, polegar para a
 * frente).
 */

export interface HandFrame {
  /** Para onde apontam os dedos. */
  fingers: THREE.Vector3;
  /** Para onde olha a palma. */
  palm: THREE.Vector3;
}

export interface ArmGoal {
  side: "l" | "r";
  /** Alvo do punho, no espaço do personagem (m). */
  wrist: THREE.Vector3;
  /** Para onde o cotovelo aponta (espaço do personagem). */
  pole: THREE.Vector3;
  hand: HandFrame;
  /** Quanto os dedos fecham (rad por junta): 0 aberta, ~1.4 punho. */
  curl: number;
  /** Fecha o polegar por cima dos dedos (punho em volta do cajado). */
  thumb?: number;
}

interface Rest {
  bone: THREE.Bone;
  /** Rotação de mundo (= do personagem) em repouso. */
  world: THREE.Quaternion;
  local: THREE.Quaternion;
}

const FINGERS = ["index", "middle", "ring", "pinky"] as const;

/** Base ortonormal (x = a, y = b ortogonalizado, z = a × b) como quaternion. */
function frame(a: THREE.Vector3, b: THREE.Vector3): THREE.Quaternion {
  const x = a.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, b).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

export class Poser {
  private readonly rest = new Map<string, Rest>();
  private readonly restPos = new Map<string, THREE.Vector3>();

  /** `rig` precisa estar em repouso, na origem, sem pai girado. */
  constructor(
    private readonly rig: THREE.Object3D,
    bones: Map<string, THREE.Bone>,
  ) {
    rig.updateMatrixWorld(true);
    for (const [name, bone] of bones) {
      this.rest.set(name, { bone, world: bone.getWorldQuaternion(new THREE.Quaternion()), local: bone.quaternion.clone() });
      this.restPos.set(name, bone.getWorldPosition(new THREE.Vector3()));
    }
  }

  /** Posição de repouso de um osso (espaço do personagem). */
  at(name: string): THREE.Vector3 {
    return this.restPos.get(name)!.clone();
  }

  private r(name: string): Rest {
    const r = this.rest.get(name);
    if (!r) throw new Error(`osso ${name} não existe`);
    return r;
  }

  /** Põe a rotação de mundo do osso (no espaço do personagem) e atualiza a cadeia. */
  private setWorld(name: string, q: THREE.Quaternion) {
    const { bone } = this.r(name);
    const parent = bone.parent!;
    parent.updateWorldMatrix(true, false);
    const rigQ = this.rig.getWorldQuaternion(new THREE.Quaternion());
    const parentQ = parent.getWorldQuaternion(new THREE.Quaternion());
    // mundo = rigQ · q  →  local = parentQ⁻¹ · rigQ · q
    bone.quaternion.copy(parentQ.invert().multiply(rigQ).multiply(q));
    bone.updateMatrixWorld(true);
  }

  /** Posição atual do osso no espaço do personagem. */
  private now(name: string): THREE.Vector3 {
    const { bone } = this.r(name);
    bone.updateWorldMatrix(true, false);
    return this.rig.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  }

  /** Aplica o alvo de um braço com peso 0–1 (mistura com a animação). */
  arm(goal: ArmGoal, weight = 1) {
    if (weight <= 0) return;
    const s = goal.side;
    const upper = `upperarm_${s}`;
    const lower = `lowerarm_${s}`;
    const hand = `hand_${s}`;
    const before = [upper, lower, hand].map((n) => this.r(n).bone.quaternion.clone());

    // Comprimentos de repouso.
    const l1 = this.at(upper).distanceTo(this.at(lower));
    const l2 = this.at(lower).distanceTo(this.at(hand));
    const shoulder = this.now(upper);
    const toTarget = goal.wrist.clone().sub(shoulder);
    const d = THREE.MathUtils.clamp(toTarget.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const dir = toTarget.normalize();
    const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pole = goal.pole.clone().addScaledVector(dir, -goal.pole.dot(dir)).normalize();
    const elbow = shoulder.clone().addScaledVector(dir, l1 * cosA).addScaledVector(pole, l1 * sinA);
    const wrist = shoulder.clone().addScaledVector(dir, d);

    // Em repouso o braço aponta para ±x e o cotovelo dobra para a frente (+z): a normal do plano
    // de dobra é eixo × frente.
    const axisRest = this.at(lower).sub(this.at(upper)).normalize();
    const bendRest = new THREE.Vector3().crossVectors(axisRest, new THREE.Vector3(0, 0, 1));
    const upperDir = elbow.clone().sub(shoulder).normalize();
    const lowerDir = wrist.clone().sub(elbow).normalize();
    let bend = new THREE.Vector3().crossVectors(upperDir, lowerDir);
    if (bend.lengthSq() < 1e-8) bend = new THREE.Vector3().crossVectors(upperDir, pole.clone().negate());
    bend.normalize();
    const restFrame = frame(axisRest, bendRest).invert();
    const qUpper = frame(upperDir, bend).multiply(restFrame);
    const qLower = frame(lowerDir, bend).multiply(restFrame);

    // Mão: dedos e palma pedidos. Em repouso os dedos seguem o braço e a palma olha para baixo.
    const handRest = frame(axisRest, new THREE.Vector3(0, -1, 0)).invert();
    const qHand = frame(goal.hand.fingers, goal.hand.palm).multiply(handRest);
    // Metade da torção do punho vai para o antebraço (evita o "embrulho de bala" no pulso).
    const residual = qHand.clone().multiply(qLower.clone().invert());
    const twistAxis = lowerDir;
    const r = new THREE.Vector3(residual.x, residual.y, residual.z);
    const proj = twistAxis.clone().multiplyScalar(r.dot(twistAxis));
    const twist = new THREE.Quaternion(proj.x, proj.y, proj.z, residual.w).normalize();
    const halfTwist = new THREE.Quaternion().slerp(twist, 0.5);
    const qLowerTwisted = halfTwist.multiply(qLower);

    this.setWorld(upper, qUpper.multiply(this.r(upper).world));
    this.setWorld(lower, qLowerTwisted.multiply(this.r(lower).world));
    this.setWorld(hand, qHand.multiply(this.r(hand).world));
    this.fingers(s, goal.curl, goal.thumb ?? 0);

    if (weight < 1) {
      [upper, lower, hand].forEach((n, k) => {
        const bone = this.r(n).bone;
        bone.quaternion.copy(before[k]!.slerp(bone.quaternion.clone(), weight));
      });
    }
  }

  /** Fecha os dedos (em volta do eixo de dobra de repouso, que é o mesmo para todos). */
  private fingers(side: "l" | "r", curl: number, thumb: number) {
    const sign = side === "l" ? 1 : -1;
    // Dedos em ±x, palma para −y: fechar é girar x para −y, em volta de z (sinal pelo lado).
    const axisWorld = new THREE.Vector3(0, 0, -sign);
    for (const f of FINGERS) {
      for (let j = 1; j <= 3; j++) {
        const name = `${f}_0${j}_${side}`;
        const rest = this.rest.get(name);
        if (!rest) continue;
        const axisLocal = axisWorld.clone().applyQuaternion(rest.world.clone().invert());
        const angle = curl * (j === 1 ? 0.9 : 1.05);
        rest.bone.quaternion.copy(rest.local).multiply(new THREE.Quaternion().setFromAxisAngle(axisLocal, angle));
      }
    }
    if (thumb > 0) {
      // O polegar fecha por cima, em volta do eixo dos dedos.
      const thumbAxis = new THREE.Vector3(sign, 0, 0);
      for (let j = 1; j <= 3; j++) {
        const rest = this.rest.get(`thumb_0${j}_${side}`);
        if (!rest) continue;
        const axisLocal = thumbAxis.clone().applyQuaternion(rest.world.clone().invert());
        rest.bone.quaternion.copy(rest.local).multiply(new THREE.Quaternion().setFromAxisAngle(axisLocal, thumb * (j === 1 ? 0.5 : 0.8)));
      }
    }
    this.rig.updateMatrixWorld(true);
  }

  /**
   * Gira o osso por cima da animação, em torno de um eixo do espaço do personagem (levantar o queixo,
   * inclinar a cabeça). O resto da cadeia vai junto.
   */
  turn(name: string, axis: THREE.Vector3, angle: number) {
    const { bone } = this.r(name);
    bone.updateWorldMatrix(true, false);
    const rigQ = this.rig.getWorldQuaternion(new THREE.Quaternion());
    const current = rigQ.clone().invert().multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    this.setWorld(name, new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), angle).multiply(current));
  }

  /** Rotação atual do osso no espaço do personagem. */
  private orientation(name: string): THREE.Quaternion {
    const { bone } = this.r(name);
    bone.updateWorldMatrix(true, false);
    const rigQ = this.rig.getWorldQuaternion(new THREE.Quaternion());
    return rigQ.invert().multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  }

  /**
   * Leva o tornozelo da animação até `ankle` (espaço do personagem): o joelho dobra ou estica para a
   * nova distância e a perna inteira gira no quadril. O pé fica com a mesma orientação de antes
   * (sola no chão).
   */
  leg(side: "l" | "r", ankle: THREE.Vector3) {
    const thigh = `thigh_${side}`;
    const calf = `calf_${side}`;
    const foot = `foot_${side}`;
    const footQ = this.orientation(foot);
    const hip = this.now(thigh);
    const knee = this.now(calf);
    const l1 = knee.distanceTo(hip);
    const l2 = this.now(foot).distanceTo(knee);
    // Dobra do joelho para a nova distância (lei dos cossenos), em volta do eixo da dobra atual.
    const u1 = knee.clone().sub(hip).normalize();
    const u2 = this.now(foot).sub(knee).normalize();
    let hinge = new THREE.Vector3().crossVectors(u1, u2);
    // Perna reta: dobra com o joelho para a frente (coxa para a frente, canela para trás).
    if (hinge.lengthSq() < 1e-8) hinge = new THREE.Vector3(1, 0, 0);
    hinge.normalize();
    const d = THREE.MathUtils.clamp(ankle.distanceTo(hip), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const bend = Math.acos(THREE.MathUtils.clamp(u1.dot(u2), -1, 1));
    const want = Math.acos(THREE.MathUtils.clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
    if (Math.abs(want - bend) > 1e-5) this.turn(calf, hinge, want - bend);
    // A perna toda gira no quadril até o tornozelo apontar para o alvo.
    const from = this.now(foot).sub(hip).normalize();
    const to = ankle.clone().sub(hip).normalize();
    this.setWorld(thigh, new THREE.Quaternion().setFromUnitVectors(from, to).multiply(this.orientation(thigh)));
    this.setWorld(foot, footQ);
  }

  /** Posição atual (espaço do personagem) de um osso, para prender adereços que não giram junto. */
  where(name: string): THREE.Vector3 {
    return this.now(name);
  }

  /** Fecha a mão (em volta de um cabo), por cima da animação. */
  grip(side: "l" | "r", curl: number, thumb = 0) {
    this.fingers(side, curl, thumb);
  }

  /** Guarda a rotação de todos os ossos (para pôr uma pose, prender um adereço e voltar). */
  snapshot(): Map<string, THREE.Quaternion> {
    const out = new Map<string, THREE.Quaternion>();
    for (const [name, { bone }] of this.rest) out.set(name, bone.quaternion.clone());
    return out;
  }

  restore(snap: Map<string, THREE.Quaternion>) {
    for (const [name, q] of snap) this.r(name).bone.quaternion.copy(q);
    this.rig.updateMatrixWorld(true);
  }
}
