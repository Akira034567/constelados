import * as THREE from "three";
import { starColor } from "../game/data/constellations";
import { darkLashes, facePainter, irisPainter, MALE_FACE } from "./faces";
import { BodyCloud, buildSkirt, paintGlowPanels, piping, smooth, type Skirt } from "./garments";
import { braid, HairMesh, shortHair } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe, Painter } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import { MALE_LASH_Y, maleShape } from "./maleShape";
import type { ArmGoal } from "./pose";
import { gem, glowMaterial, orbit, starGeometry } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, inPose, legsTogether } from "./stance";
import { chitinPauldron, stingerBlade, taperedTube } from "./weapons";

/**
 * Escorpião, o Coração de Antares: duelista do sul, rival de Órion.
 *
 * - cabelo preto com reflexo carmim, laterais curtas e o alto para trás; a trança comprida desce
 *   pelas costas com anéis de ouro e termina num ferrão de ouro;
 * - olhos âmbar-vermelhos com delineado em asa e marcas de garra carmim sob os olhos;
 * - casaca carmim aberta de gola alta, com o Escorpião bordado em luz nas abas de trás;
 * - colete escuro com Antares pulsando no peito, faixa laranja na cintura com as pontas soltas;
 * - ombreiras de quitina em gomos com friso de ouro; manoplas de quitina nos antebraços;
 * - calça escura, botas carmim com biqueira de ouro;
 * - espada-ferrão com guarda de pinças na mão direita, veneno de luz na palma esquerda.
 */

const CRIMSON = "#a4282a";
const ORANGE = "#ff9a45";
const BLOOD = "#4a1414";
const GOLD = "#eab04a";

const BLADE_HAND: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.3, 1.0, 0.2),
  pole: new THREE.Vector3(-1, -0.3, -0.4),
  hand: { fingers: new THREE.Vector3(0.1, -0.3, 1), palm: new THREE.Vector3(1, 0, 0) },
  curl: 1.35,
  thumb: 0.9,
};

const VENOM_HAND: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.22, 1.24, 0.3),
  pole: new THREE.Vector3(1, -0.6, -0.3),
  hand: { fingers: new THREE.Vector3(0.3, 0.5, 0.8), palm: new THREE.Vector3(0.1, 0.8, -0.5) },
  curl: 0.45,
  thumb: 0.2,
};

export function dressEscorpiao(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, MALE_LASH_Y, "#120606");

  const crimson = surfaceMaterial({ color: CRIMSON, roughness: 0.45, sheen: 0.35, sheenColor: "#e0604a" });
  const blood = surfaceMaterial({ color: BLOOD, roughness: 0.55, sheen: 0.5, sheenColor: "#c2413b" });
  const black = surfaceMaterial({ color: "#1c0d0d", roughness: 0.6, sheen: 0.4, sheenColor: "#7a2a22" });
  const sash = surfaceMaterial({ color: "#f07a2a", roughness: 0.6, sheen: 0.5, sheenColor: "#ffc890", side: THREE.DoubleSide });
  const chitin = new THREE.MeshPhysicalMaterial({ color: "#5a1616", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 0.4, sheenColor: new THREE.Color("#ff6a4a") });
  const gold = goldMaterial(GOLD, 0.26);
  const antaresColor = starColor(c.stars.find((s) => s.name === "Antares")?.bv ?? 1.8);

  // ---------------------------------------------------------------- roupa justa
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "neck_01");
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  // Colete escuro justo (com mangas compridas).
  objects.push(shell(body, all(onShirt, (p) => 0.64 - Math.abs(p.x), (p) => (Math.abs(p.x) > 0.13 ? 1 : 1.53 - p.y), (p) => p.y - 0.93), black, { offset: 0.006 }, "vest"));
  // Casaca carmim aberta: decote fundo até a cintura, gola alta em pé atrás.
  const coat: Field = (p, i) => {
    const open = 0.035 + 0.1 * smooth(1.05, 1.45, p.y);
    const front = smooth(0.0, 0.06, p.z);
    return Math.min(onShirt(p, i), 0.5 - Math.abs(p.x), THREE.MathUtils.lerp(1, Math.abs(p.x) - open, front), (Math.abs(p.x) > 0.13 ? 1 : 1.56 - p.y));
  };
  objects.push(shell(body, all(coat, (p) => p.y - 1.03), crimson, { offset: 0.013 }, "coat"));
  // Debrum de ouro na abertura da frente.
  const lapel: Field = (p, i) => {
    const open = 0.035 + 0.1 * smooth(1.05, 1.45, p.y);
    return Math.min(onShirt(p, i), smooth(0.0, 0.06, p.z) - 0.5, Math.abs(p.x) - open, open + 0.016 - Math.abs(p.x), 1.5 - p.y, p.y - 1.03);
  };
  objects.push(shell(body, lapel, gold, { offset: 0.017 }, "coat:lapel"));
  // Faixa laranja na cintura.
  const BELT: [number, number] = [0.975, 1.045];
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  objects.push(shell(body, all((_p, i) => body.weight(i, torso) - 0.5, between(...BELT)), sash, { offset: 0.02 }, "sash"));
  // Manoplas de quitina: gomos no antebraço.
  for (let k = 0; k < 4; k++) {
    const x0 = 0.5 + k * 0.042;
    objects.push(shell(body, all(between(x0, x0 + 0.046, (p) => Math.abs(p.x)), (p) => p.y - 1.3, (p) => 0.675 - Math.abs(p.x)), chitin, { offset: (p) => 0.008 + 0.008 * smooth(x0, x0 + 0.046, Math.abs(p.x)) }, "gauntlet"));
  }
  // Calça e botas.
  const hips = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "pelvis");
  const pants = shell(body, all((_p, i) => body.weight(i, hips) - 0.5, between(0.3, 0.99)), black, { offset: 0.006 }, "pants");
  objects.push(pants);
  const BOOT_TOP = 0.5;
  const boots = shell(body, between(0.06, BOOT_TOP), blood, { offset: (p) => 0.009 + 0.008 * smooth(0.4, BOOT_TOP, p.y), smooth: (p) => 0.5 * smooth(0.3, 0.1, p.y) }, "boots");
  objects.push(boots, shell(body, between(BOOT_TOP - 0.025, BOOT_TOP), gold, { offset: 0.019 }, "boots:top"));
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.035, ease: 0.011, top: 0.1, material: blood, trim: gold, capFrom: 0.74 }));

  // ---------------------------------------------------------------- abas da casaca
  const tails = buildSkirt(new BodyCloud([body.mesh.geometry, boots.geometry, pants.geometry]), bones, {
    name: "coat:tails",
    top: BELT[0] + 0.006,
    hem: 0.36,
    hemLift: 0.36,
    flare: 0.12,
    folds: 0.04,
    slit: [0.3, 0.85],
    ease: 0.016,
    legRoom: 0.035,
    smoothing: 8,
    material: (layout) => {
      const { map, emissiveMap } = paintGlowPanels(layout, c, CRIMSON, ORANGE, { at: [0.5], v: 0.48, width: 0.42 });
      const m = surfaceMaterial({ map, roughness: 0.45, sheen: 0.35, sheenColor: "#e0604a" });
      m.emissiveMap = emissiveMap;
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 1.8;
      return m;
    },
    lining: surfaceMaterial({ color: "#2a0a0a", roughness: 0.6, sheen: 0.6, sheenColor: CRIMSON, side: THREE.BackSide }),
  });
  objects.push(...tails.meshes, ...trims(ctx, tails, gold));

  // ---------------------------------------------------------------- cabelo e trança
  const hair = new HairMesh(body, bones, { color: "#1e0f10", light: "#6e2a26", shade: "#080404", sheen: "#7a2a22" });
  shortHair(hair, { length: 0.05, spike: 0.004, volume: 0.02, sweep: 0, fringe: 0.92, fringeSpread: 1.0, width: 0.05, thick: 0.015, seed: 41, whorl: [Math.PI, 0.9] });
  const back = new BodyCloud([body.mesh.geometry]);
  const braidPath: THREE.Vector3[] = [hair.on(Math.PI, 1.3, 0.012)];
  for (const [y, x] of [
    [1.56, 0.0],
    [1.44, 0.015],
    [1.3, 0.03],
    [1.16, 0.035],
    [1.02, 0.02],
    [0.9, 0.0],
  ] as const) {
    braidPath.push(new THREE.Vector3(x, y, back.back(x, y, 0.04, 0.03) - 0.035 - 0.02 * smooth(1.5, 1.2, y)));
  }
  braid(hair, braidPath, { width: 0.055, lobes: 22, thick: 0.03, taper: 0.45 });
  objects.push(hair.mesh());
  for (const o of objects) rig.add(o);
  // Anéis de ouro na trança e o ferrão na ponta.
  const braidCurve = new THREE.CatmullRomCurve3(braidPath, false, "centripetal");
  const boneAt = (y: number) => (y > 1.5 ? "neck_01" : y > 1.25 ? "spine_03" : y > 1.1 ? "spine_02" : y > 0.98 ? "spine_01" : "pelvis");
  for (const t of [0.22, 0.45, 0.68]) {
    const p = braidCurve.getPointAt(t);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026 * (1 - 0.35 * t), 0.006, 8, 20), gold);
    ring.position.copy(p);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), braidCurve.getTangentAt(t));
    attach(ctx, ring, boneAt(p.y));
  }
  const end = braidCurve.getPointAt(1);
  const stinger: THREE.Vector3[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    const a = t * Math.PI * 0.9;
    stinger.push(end.clone().add(new THREE.Vector3(0, -0.05 * Math.sin(a) - 0.02 * t, -0.05 * (1 - Math.cos(a)))));
  }
  const sting = taperedTube(stinger, (t) => 0.016 * (1 - t) ** 0.9 + 0.001, gold, 32, 10);
  attach(ctx, sting, "pelvis");
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.02, 14, 12), gold);
  bulb.position.copy(end);
  bulb.scale.set(1, 1.2, 1);
  attach(ctx, bulb, "pelvis");

  // ---------------------------------------------------------------- Antares e ombreiras
  const front = new BodyCloud([body.mesh.geometry]);
  const antares = new THREE.Group();
  const heart = gem(0.05, 0.065, antaresColor);
  antares.add(heart);
  const glow = new THREE.Mesh(starGeometry(0.05, 0.075, 0.006), glowMaterial(new THREE.Color(antaresColor), 3.4));
  glow.position.z = 0.018;
  antares.add(glow);
  for (let k = 0; k < 4; k++) {
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.035, 6), gold);
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    claw.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.035, 0.006);
    claw.rotation.z = a - Math.PI / 2;
    antares.add(claw);
  }
  const hx = 0.05;
  const hy = 1.32;
  antares.position.set(hx, hy, front.front(hx, hy, 0.02, 0.012) + 0.022);
  attach(ctx, antares, "spine_03");
  for (const [side, s] of [
    ["l", 1],
    ["r", -1],
  ] as const) {
    const pad = chitinPauldron(s, chitin, gold, 3);
    pad.position.copy(poser.at(`upperarm_${side}`)).add(new THREE.Vector3(-s * 0.01, 0.045, 0));
    attach(ctx, pad, `upperarm_${side}`);
  }
  // Pontas soltas da faixa no quadril esquerdo.
  for (let k = 0; k < 2; k++) {
    const len = 0.32 - k * 0.07;
    const x = 0.12 + k * 0.03;
    const y = BELT[0];
    const z = front.front(x, y, 0.03, 0.02);
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.05, len, 1, 8), sash);
    const pos = ribbon.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const t = (0.5 - pos.getY(i) / len);
      pos.setZ(i, 0.02 * Math.sin(t * 5) * t);
    }
    ribbon.geometry.computeVertexNormals();
    ribbon.position.set(x, y - len / 2 + 0.01, z + 0.02 + k * 0.006);
    ribbon.rotation.z = 0.12 + k * 0.1;
    attach(ctx, ribbon, "pelvis");
  }

  // ---------------------------------------------------------------- espada e veneno
  const blade = stingerBlade({
    blade: new THREE.MeshStandardMaterial({ color: "#3a1212", metalness: 0.8, roughness: 0.2 }),
    edge: glowMaterial(ORANGE, 3),
    gold,
    grip: crimson,
    gem: glowMaterial(new THREE.Color(antaresColor), 2.6),
  });
  inPose(ctx, [BLADE_HAND, VENOM_HAND], () => {
    const f = BLADE_HAND.hand.fingers.clone().normalize();
    const palm = BLADE_HAND.hand.palm.clone().addScaledVector(f, -BLADE_HAND.hand.palm.dot(f)).normalize();
    blade.position.copy(poser.where("hand_r")).addScaledVector(f, 0.065).addScaledVector(palm, 0.026);
    // Lâmina para a frente e para baixo, saindo do lado do polegar.
    const Y = new THREE.Vector3(0.05, -0.35, 1).normalize();
    const Z = new THREE.Vector3(-1, 0, 0);
    const X = new THREE.Vector3().crossVectors(Y, Z).normalize();
    blade.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)));
    attach(ctx, blade, "hand_r");
  });
  const venom = new THREE.Group();
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 2), glowMaterial(ORANGE, 2.6));
  venom.add(orb);
  const swirl = orbit(0.06, 1.2, Math.PI * 1.4);
  swirl.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = glowMaterial("#ff7a4a", 2.4);
  });
  venom.add(swirl);
  root.add(venom);

  const stand = legsTogether(poser, 0.12);
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const heartMat = glow.material as THREE.MeshStandardMaterial;
  const palmOffset = new THREE.Vector3();
  return {
    update(time, mode) {
      stand();
      if (mode === "pose") {
        poser.arm(BLADE_HAND, 1);
        poser.arm(VENOM_HAND, 1);
        poser.turn("Head", X, 0.05);
        poser.turn("Head", Y, 0.18);
      } else {
        poser.grip("r", 1.35, 0.9);
      }
      // Antares pulsa como um coração.
      const beat = Math.max(0, Math.sin(time * 3.2)) ** 6;
      heartMat.emissiveIntensity = 2.6 + 2.4 * beat;
      glow.scale.setScalar(1 + 0.12 * beat);
      palmOffset.set(0.04, 0.07, 0.02);
      venom.position.copy(poser.where("hand_l")).add(palmOffset);
      venom.position.y += Math.sin(time * 1.7) * 0.006;
      venom.visible = mode !== "free";
      swirl.rotation.z = time * 1.3;
      orb.rotation.y = time * 0.8;
    },
  };
}

function trims(ctx: HeroContext, skirt: Skirt, gold: THREE.Material): THREE.Object3D[] {
  const rows = skirt.points.length;
  const cols = skirt.points[0]!.length;
  const at = (i: number, j: number) => ({ p: skirt.points[i]![j]!, n: skirt.normals[i]![j]!, w: skirt.weights[i]![j]! });
  return [
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, 0)), 0.02, 0.007, gold, "coat:edge"),
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, cols - 1)), 0.02, 0.007, gold, "coat:edge"),
    piping(ctx.bones, Array.from({ length: cols }, (_, j) => at(rows - 1, j)), 0.02, 0.007, gold, "coat:hem"),
  ];
}

/** Marcas de garra carmim sob os olhos. */
const clawMarks: Painter = (g, w, h) => {
  g.strokeStyle = "rgba(176,30,30,0.75)";
  g.lineCap = "round";
  for (const [u, v, s] of MALE_FACE.eyes) {
    for (let k = 0; k < 2; k++) {
      g.lineWidth = (0.0028 - k * 0.0006) * w;
      const x0 = (u + s * (0.006 + k * 0.009)) * w;
      const y0 = (v + 0.022) * h;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + s * 0.004 * w, y0 + 0.012 * h, x0 + s * 0.001 * w, y0 + (0.022 - k * 0.005) * h);
      g.stroke();
    }
  }
};

export const ESCORPIAO: HeroRecipe = {
  parts: ["body_male.glb"],
  constellation: "escorpiao",
  eyeY: 1.699,
  shape: maleShape({ slim: 0.45, eyes: 0.1 }),
  surfaces: {
    MI_Superhero_Male: { roughness: 0.55, normalScale: 0.5 },
    MI_Hair_1: { ramp: [[0.15, "#080404"], [0.4, "#2a1212"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Male: "skin_male_light.jpg" },
  paint: {
    MI_Superhero_Male: facePainter(MALE_FACE, {
      shave: 0.85,
      tan: { rgb: "214,166,128", alpha: 0.38 },
      shadow: { rgb: "120,30,30", alpha: 0.3, deep: "70,10,10" },
      liner: { rgb: "20,6,6", alpha: 0.75, width: 0.003, wing: 0.9 },
      lips: { rgb: "150,70,64", alpha: 0.45, tint: 0.4 },
      extra: clawMarks,
    }),
    MI_Eyes: irisPainter({ light: "#ffe2a8", mid: "#f08a2c", dark: "#9a1e10", rim: "#3a0606" }),
  },
  dress: dressEscorpiao,
};
