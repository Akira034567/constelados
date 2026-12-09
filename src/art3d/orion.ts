import * as THREE from "three";
import { starColor } from "../game/data/constellations";
import { buildCape, trunkCloud, type Cape } from "./cape";
import { darkLashes, facePainter, irisPainter, MALE_FACE } from "./faces";
import { furMaterial, furRoll } from "./fur";
import { BodyCloud, buildSkirt, paintGlowPanels, piping, smooth, type Skirt } from "./garments";
import { HairMesh, shortHair } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import { MALE_LASH_Y, maleShape } from "./maleShape";
import type { ArmGoal } from "./pose";
import { diamondGeometry, glowMaterial, pauldron, starGeometry } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, inPose, legsTogether } from "./stance";
import { lightArrow, quiver, recurveBow } from "./weapons";

/**
 * Órion, o Caçador: o herói das Três Marias.
 *
 * - cabelo escuro curto penteado para trás, barba curta; olhos azuis; diadema de ouro com Meissa
 *   (a cabeça de Órion) na testa;
 * - túnica azul de um ombro só; a pele do leão sobre o ombro e o braço esquerdo, com a juba e as
 *   patas;
 * - corpete de couro marinho com rebites; o cinto com as Três Marias no espaçamento real;
 * - saia pregueada azul com Órion bordado em luz e barra de ouro;
 * - ombreira de ouro com Betelgeuse no ombro direito e joelheira com Rigel no joelho esquerdo;
 * - braçadeiras e caneleiras de ouro, botas marinho;
 * - arco recurvo de ouro com corda de luz na mão esquerda, flecha de luz na direita, aljava nas
 *   costas.
 */

const BLUE = "#2f6fe0";
const NAVY = "#142a66";
const GOLD = "#f0be55";

const BOW_HAND: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.34, 1.02, 0.14),
  pole: new THREE.Vector3(1, -0.3, -0.5),
  hand: { fingers: new THREE.Vector3(0.1, -0.15, 1), palm: new THREE.Vector3(-1, 0, 0.1) },
  curl: 1.35,
  thumb: 0.9,
};

const ARROW_HAND: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.3, 0.98, 0.1),
  pole: new THREE.Vector3(-1, -0.2, -0.6),
  hand: { fingers: new THREE.Vector3(-0.1, -0.2, 1), palm: new THREE.Vector3(1, 0, 0.1) },
  curl: 1.3,
  thumb: 0.8,
};

export function dressOrion(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, MALE_LASH_Y, "#1a120c");

  const blue = surfaceMaterial({ color: BLUE, roughness: 0.55, sheen: 0.6, sheenColor: "#9fc2ff" });
  const navy = surfaceMaterial({ color: NAVY, roughness: 0.5, sheen: 0.4, sheenColor: "#5b7fd6" });
  const gold = goldMaterial(GOLD, 0.26);
  const light = glowMaterial("#e9f1ff", 3);
  const starLight = (name: string) => {
    const star = c.stars.find((s) => s.name === name);
    return glowMaterial(new THREE.Color(starColor(star?.bv ?? 0)), 3.4);
  };

  // ---------------------------------------------------------------- roupa justa
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "neck_01");
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  // Túnica de um ombro só: cobre o esquerdo e desce em diagonal até a axila direita.
  const oneShoulder: Field = (p) => Math.min(1.31 + 0.62 * (p.x + 0.16), p.x > 0.12 ? 9 : 1.5) - p.y;
  objects.push(shell(body, all(onShirt, oneShoulder, (p) => p.y - 0.95, (p) => 0.36 - Math.abs(p.x), (p) => (p.x < -0.17 ? -1 : 1)), blue, { offset: 0.007 }, "chiton"));
  objects.push(shell(body, all(onShirt, oneShoulder, (p) => p.y - (Math.min(1.31 + 0.62 * (p.x + 0.16), 1.5) - 0.018), (p) => 0.2 - Math.abs(p.x), (p) => (p.x < -0.17 ? -1 : 1)), gold, { offset: 0.011 }, "chiton:trim"));
  // Corpete de couro marinho com rebites e o cinto das Três Marias.
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  const onTorso: Field = (_p, i) => body.weight(i, torso) - 0.5;
  const CORSET: [number, number] = [1.035, 1.2];
  objects.push(shell(body, all(onTorso, between(...CORSET)), navy, { offset: 0.014 }, "corset"));
  for (const y of [CORSET[0] + 0.006, CORSET[1] - 0.006]) objects.push(shell(body, all(onTorso, between(y - 0.006, y + 0.006)), gold, { offset: 0.018 }, "corset:trim"));
  const BELT: [number, number] = [0.975, 1.035];
  objects.push(shell(body, all(onTorso, between(...BELT)), navy, { offset: 0.022 }, "belt"));
  for (const y of [BELT[0] + 0.004, BELT[1] - 0.004]) objects.push(shell(body, all(onTorso, between(y - 0.004, y + 0.004)), gold, { offset: 0.025 }, "belt:trim"));

  // Braçadeiras de ouro, botas marinho, caneleiras de ouro.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.3);
  objects.push(shell(body, arm(0.5, 0.672), gold, { offset: (p) => 0.009 + 0.007 * smooth(0.55, 0.672, Math.abs(p.x)) }, "bracer"));
  const BOOT_TOP = 0.5;
  const boots = shell(body, between(0.06, BOOT_TOP), navy, { offset: 0.009, smooth: (p) => 0.5 * smooth(0.3, 0.1, p.y) }, "boots");
  objects.push(boots);
  objects.push(shell(body, all(between(0.15, 0.47), (p) => p.z + 0.02), gold, { offset: (p) => 0.017 + 0.006 * smooth(0.4, 0.47, p.y), smooth: () => 0.6 }, "greaves"));
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.025, ease: 0.011, top: 0.1, material: navy, trim: gold, capFrom: 0.8 }));

  // ---------------------------------------------------------------- saia pregueada
  const skirt = buildSkirt(new BodyCloud([body.mesh.geometry, boots.geometry]), bones, {
    name: "skirt",
    top: BELT[0] + 0.004,
    hem: 0.6,
    hemLift: 0.05,
    flare: 0.07,
    folds: 0.06,
    ease: 0.01,
    legRoom: 0.03,
    smoothing: 8,
    material: (layout) => {
      const { map, emissiveMap } = paintGlowPanels(layout, c, BLUE, "#dbe8ff", { at: [0, 1], v: 0.5, width: 0.3 });
      const m = surfaceMaterial({ map, roughness: 0.55, sheen: 0.6, sheenColor: "#9fc2ff", side: THREE.DoubleSide });
      m.emissiveMap = emissiveMap;
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 1.8;
      return m;
    },
  });
  objects.push(...skirt.meshes, hemTrim(ctx, skirt, gold));

  // ---------------------------------------------------------------- pele de leão
  const peltFur = furMaterial("#c48a42", "#ecc27c", "#7a5226", [6, 8], 7);
  const pelt = buildCape(trunkCloud(body, [skirt.geometry]), body, bones, {
    name: "pelt",
    top: 1.52,
    hem: 0.62,
    hemLift: 0.32,
    arc: [1.2, 0.95],
    center: Math.PI - 0.85,
    flare: 0.06,
    folds: 0.05,
    ease: 0.03,
    clear: 0.05,
    material: () => peltFur,
    lining: surfaceMaterial({ color: "#8a5a2c", roughness: 0.8, side: THREE.BackSide }),
  });
  objects.push(...pelt.meshes, ...mane(ctx, pelt));

  // ---------------------------------------------------------------- cabelo e barba
  const hair = new HairMesh(body, bones, { color: "#2e2016", light: "#6e4c32", shade: "#120c08", sheen: "#6e5a48" });
  shortHair(hair, { length: 0.16, spike: 0.006, volume: 0.016, sweep: -0.2, fringe: 1.02, fringeSpread: 1.2, width: 0.055, thick: 0.016, seed: 31 });
  objects.push(hair.mesh());
  const head = body.bones("Head");
  const lips: Field = (p) => (p.x / 0.027) ** 2 + ((p.y - 1.626) / 0.0105) ** 2 - 1;
  const beard: Field = all(
    (_p, i) => body.weight(i, head) - 0.5,
    (p) => 1.646 - 0.03 * smooth(0.03, 0.075, Math.abs(p.x)) - p.y,
    (p) => p.y - 1.565,
    (p) => p.z + 0.005,
    lips,
  );
  objects.push(shell(body, beard, furMaterial("#2a1c12", "#5a4030", "#100a06", [60, 60], 13), { offset: 0.0035 }, "beard"));
  for (const o of objects) rig.add(o);

  // ---------------------------------------------------------------- joias de estrela
  const front = new BodyCloud([body.mesh.geometry]);
  // As Três Marias no cinto: o desenho real (Alnitak, Alnilam, Mintaka), girado para a horizontal.
  const belt = ["Alnitak", "Alnilam", "Mintaka"].map((n) => c.stars.find((s) => s.name === n)!);
  const pts = belt.map((s) => new THREE.Vector2(s.x, -s.y));
  const ang = Math.atan2(pts[2]!.y - pts[0]!.y, pts[2]!.x - pts[0]!.x);
  const mid = pts[1]!.clone();
  const span = pts[0]!.distanceTo(pts[2]!);
  const beltY = (BELT[0] + BELT[1]) / 2;
  belt.forEach((star, k) => {
    const q = pts[k]!.clone().sub(mid).rotateAround(new THREE.Vector2(), -ang).multiplyScalar(0.17 / span);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(diamondGeometry(0.03, 0.022, 0.022, 0.005), gold));
    const s = new THREE.Mesh(starGeometry(0.03, 0.04, 0.007), glowMaterial(new THREE.Color(starColor(star.bv)), 3.6));
    s.position.z = 0.006;
    g.add(s);
    const x = q.x;
    const y = beltY + q.y;
    g.position.set(x, y, front.front(x, y, 0.02, 0.012) + 0.028);
    g.rotation.y = Math.atan2(x, 0.16) * 0.8;
    attach(ctx, g, "pelvis");
  });
  // Betelgeuse na ombreira direita, Rigel na joelheira esquerda.
  const pad = pauldron(-1, gold);
  pad.position.copy(poser.at("upperarm_r"));
  const betel = new THREE.Mesh(starGeometry(0.045, 0.06, 0.009), starLight("Betelgeuse"));
  betel.position.set(-0.06, 0.035, 0.02);
  betel.rotation.y = -0.9;
  pad.add(betel);
  attach(ctx, pad, "upperarm_r");
  {
    const knee = poser.at("calf_l");
    const guard = new THREE.Group();
    guard.add(new THREE.Mesh(diamondGeometry(0.085, 0.085, 0.07, 0.008), gold));
    const rigel = new THREE.Mesh(starGeometry(0.04, 0.055, 0.008), starLight("Rigel"));
    rigel.position.z = 0.01;
    guard.add(rigel);
    guard.position.set(knee.x, knee.y + 0.03, front.front(knee.x, knee.y + 0.03) + 0.014);
    attach(ctx, guard, "calf_l");
  }
  // Rebites no corpete.
  for (let k = 0; k < 7; k++) {
    const x = -0.12 + k * 0.04;
    const y = (CORSET[0] + CORSET[1]) / 2;
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), gold);
    stud.position.set(x, y, front.front(x, y, 0.012, 0.012) + 0.018);
    attach(ctx, stud, "spine_01");
  }
  // Diadema com Meissa na testa.
  const ring: THREE.Vector3[] = [];
  for (let k = 0; k < 48; k++) {
    const phi = (k / 48) * Math.PI * 2;
    const a = Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi)));
    const beta = 0.98 + 0.22 * smooth(0.2, 2.6, a);
    ring.push(hair.on(phi, beta, 0.012));
  }
  const circlet = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true, "centripetal"), 96, 0.0055, 8, true), gold);
  attach(ctx, circlet, "Head");
  const meissa = new THREE.Group();
  meissa.add(new THREE.Mesh(diamondGeometry(0.03, 0.03, 0.022, 0.005), gold));
  const ms = new THREE.Mesh(starGeometry(0.03, 0.042, 0.007), starLight("Meissa"));
  ms.position.z = 0.006;
  meissa.add(ms);
  meissa.position.copy(hair.on(0, 0.98, 0.016));
  meissa.rotation.x = -(0.98 - Math.PI / 2) - Math.PI / 2 + 0.1;
  attach(ctx, meissa, "Head");

  // ---------------------------------------------------------------- arco, flecha e aljava
  const arrowMats = { shaft: light, head: glowMaterial("#ffffff", 3.6), fletch: glowMaterial("#a9c6ff", 2.4) };
  const bow = recurveBow(1.25, { limb: gold, grip: navy, string: glowMaterial("#dbe8ff", 3), tip: glowMaterial("#ffffff", 3.4) });
  const arrow = lightArrow(0.8, arrowMats);
  inPose(ctx, [BOW_HAND, ARROW_HAND], () => {
    // Arco em pé atravessando o punho esquerdo, a barriga para trás.
    bow.position.copy(poser.where("hand_l")).add(new THREE.Vector3(0.0, -0.01, 0.065));
    bow.rotation.y = 0.15;
    attach(ctx, bow, "hand_l");
    // Flecha de luz no punho direito, a ponta para baixo e um pouco para a frente.
    arrow.position.copy(poser.where("hand_r")).add(new THREE.Vector3(0, 0.22, 0.07));
    arrow.rotation.set(Math.PI - 0.25, 0, 0);
    attach(ctx, arrow, "hand_r");
  });
  const quiv = quiver(0.5, { body: navy, rim: gold, arrow: arrowMats }, 5);
  quiv.position.set(-0.09, 1.0, front.back(-0.09, 1.2, 0.05, 0.05) - 0.07);
  quiv.rotation.set(-0.15, 0, 0.42);
  attach(ctx, quiv, "spine_02");

  const stand = legsTogether(poser, 0.11);
  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  return {
    update(time, mode) {
      stand();
      if (mode === "pose") {
        poser.arm(BOW_HAND, 1);
        poser.arm(ARROW_HAND, 1);
        poser.turn("Head", X, -0.08);
        poser.turn("Head", Y, -0.15);
      } else {
        poser.grip("l", 1.35, 0.9);
        poser.grip("r", 1.3, 0.8);
      }
      ms.scale.setScalar(1 + 0.08 * Math.sin(time * 2));
      betel.scale.setScalar(1 + 0.1 * Math.sin(time * 1.3));
    },
  };
}

/** Barra de ouro da saia. */
function hemTrim(ctx: HeroContext, skirt: Skirt, gold: THREE.Material): THREE.Object3D {
  const last = skirt.points.length - 1;
  return piping(ctx.bones, skirt.points[last]!.map((p, j) => ({ p, n: skirt.normals[last]![j]!, w: skirt.weights[last]![j]! })), 0.03, 0.008, gold, "skirt:hem");
}

/** Juba na borda de cima da pele e as patas penduradas nas pontas. */
function mane(ctx: HeroContext, pelt: Cape): THREE.Object3D[] {
  const top = pelt.points[0]!.map((p, j) => ({ p, w: pelt.weights[0]![j]!, out: pelt.normals[0]![j]! }));
  const out: THREE.Object3D[] = [
    furRoll(ctx.bones, top, 0.062, { base: "#8a5420", light: "#d39a4c", dark: "#4a2a0e" }, "pelt:mane", false, 17),
    furRoll(
      ctx.bones,
      top.map((t) => ({ ...t, p: t.p.clone().addScaledVector(t.out, 0.035).add(new THREE.Vector3(0, -0.04, 0)) })),
      0.045,
      { base: "#a86a2a", light: "#e0ac5c", dark: "#5a3412" },
      "pelt:mane",
      false,
      23,
    ),
  ];
  const last = pelt.points.length - 1;
  const hem = pelt.points[last]!.map((p, j) => ({ p, w: pelt.weights[last]![j]!, out: pelt.normals[last]![j]! }));
  out.push(furRoll(ctx.bones, hem, 0.018, { base: "#b07a3a", light: "#e2b46a", dark: "#6a4420" }, "pelt:hem", false, 19));
  // Patas: nas duas pontas da barra, com garras de marfim.
  const pawFur = new THREE.MeshPhysicalMaterial({ color: "#b98042", roughness: 0.85, sheen: 1, sheenColor: new THREE.Color("#f0c886") });
  const claw = new THREE.MeshStandardMaterial({ color: "#f3ead6", roughness: 0.4 });
  for (const j of [0, pelt.points[last]!.length - 1]) {
    const p = pelt.points[last]![j]!;
    const n = pelt.normals[last]![j]!;
    const paw = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), pawFur);
    pad.scale.set(1, 1.25, 0.7);
    paw.add(pad);
    for (let k = 0; k < 4; k++) {
      const cl = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.03, 8), claw);
      cl.position.set((k - 1.5) * 0.016, -0.05, 0.012);
      cl.rotation.x = Math.PI + 0.4;
      paw.add(cl);
    }
    paw.position.copy(p).addScaledVector(n, 0.02).add(new THREE.Vector3(0, -0.04, 0));
    paw.lookAt(paw.position.clone().add(n));
    // A pata vai com o ponto da pele onde está pendurada.
    const w = pelt.weights[last]![j]!;
    const bone = w.slice().sort((a, b) => b[1] - a[1])[0]![0];
    attach(ctx, paw, bone);
  }
  return out;
}

export const ORION: HeroRecipe = {
  parts: ["body_male.glb"],
  constellation: "orion",
  eyeY: 1.699,
  shape: maleShape({ slim: 0.15, eyes: 0.06 }),
  surfaces: {
    MI_Superhero_Male: { roughness: 0.55, normalScale: 0.55 },
    MI_Hair_1: { ramp: [[0.15, "#120c08"], [0.4, "#3a2a1c"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Male: "skin_male_light.jpg" },
  paint: {
    MI_Superhero_Male: facePainter(MALE_FACE, {
      shave: 0.6,
      tan: { rgb: "222,184,150", alpha: 0.3 },
      shadow: { rgb: "90,70,60", alpha: 0.2 },
      liner: { rgb: "30,20,14", alpha: 0.4, width: 0.0022, wing: 0 },
      lips: { rgb: "180,110,95", alpha: 0.4, tint: 0.3 },
    }),
    MI_Eyes: irisPainter({ light: "#d9e8ff", mid: "#5b8ff0", dark: "#1d3f9a", rim: "#0b1a45" }),
  },
  dress: dressOrion,
};
