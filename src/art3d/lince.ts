import * as THREE from "three";
import { buildCape, trunkCloud, type Cape } from "./cape";
import { darkLashes, facePainter, irisPainter, MALE_FACE } from "./faces";
import { furMaterial, furRoll, limbRing } from "./fur";
import { SkinLookup } from "./skinning";
import { BodyCloud, buildSkirt, canvas, paintGlowPanels, random, smooth, type SkirtLayout } from "./garments";
import { maleHairline, HairMesh, shortHair } from "./hairStyles";
import { animalEar, buildHood } from "./headwear";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import { MALE_LASH_Y, maleShape } from "./maleShape";
import type { ArmGoal } from "./pose";
import { gem } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, gripOffset, legsTogether } from "./stance";
import { spear, towerShield } from "./weapons";

/**
 * Lince, o Vigia Tênue: sentinela das florestas do norte.
 *
 * - capuz de pele castanha com orelhas de lince (tufos pretos nas pontas) e borda de pelo creme;
 *   franja castanha por baixo; olhos âmbar;
 * - manto curto de pelo creme sobre os ombros; capa castanha com a constelação do Lince bordada em
 *   fio de luz (tênue, como ele);
 * - camisa de linho creme, gibão de couro marrom com debrum castanho, cinto com o olho de lince;
 * - saiote de tiras de couro com rebites de ouro; calça escura; braçadeiras e botas de couro com
 *   pelo no cano;
 * - escudo-torre com a constelação em ouro e luz, plantado no chão, e a lança na mão direita.
 */

const TAWNY = "#b58a52";
const CREAM = "#f2e3c4";
const BROWN = "#5b4a3a";
const DARK = "#2e241c";
const GOLD = "#e7b450";

/** Lança: em pé, ao lado do corpo. */
const SPEAR_HAND: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.33, 1.0, 0.13),
  pole: new THREE.Vector3(-0.5, -0.4, -1),
  hand: { fingers: new THREE.Vector3(0.2, 0, 1), palm: new THREE.Vector3(1, 0, -0.2) },
  curl: 1.35,
  thumb: 0.9,
};

/** Mão esquerda pousada no alto do escudo. */
const SHIELD_HAND: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.37, 0.99, 0.16),
  pole: new THREE.Vector3(1, -0.2, -0.6),
  hand: { fingers: new THREE.Vector3(0.15, -0.35, 1), palm: new THREE.Vector3(0, -1, 0.1) },
  curl: 0.7,
  thumb: 0.3,
};

const SHIELD = { width: 0.5, height: 0.92 };

export function dressLince(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, MALE_LASH_Y, "#2a1c12");

  const leather = surfaceMaterial({ color: BROWN, roughness: 0.55, sheen: 0.3, sheenColor: "#a07a58" });
  const tawny = surfaceMaterial({ color: TAWNY, roughness: 0.6, sheen: 0.4, sheenColor: "#f0cf98" });
  const linen = surfaceMaterial({ color: CREAM, roughness: 0.75, sheen: 0.8, sheenColor: "#ffffff" });
  const dark = surfaceMaterial({ color: DARK, roughness: 0.7, sheen: 0.4, sheenColor: "#6b5848" });
  const gold = goldMaterial(GOLD, 0.3);
  const steel = new THREE.MeshStandardMaterial({ color: "#d9dde3", metalness: 1, roughness: 0.22 });
  const furColors = { base: "#dcc49a", light: "#f6e9cc", dark: "#a88a62" };

  // ---------------------------------------------------------------- roupa justa
  const torsoBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "neck_01");
  const onTorso: Field = (_p, i) => body.weight(i, torsoBones) - 0.5;
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  // Camisa: gola redonda, mangas até o meio do braço.
  const crew: Field = (p) => (Math.abs(p.x) > 0.15 ? 1 : THREE.MathUtils.lerp(1.5, 1.475, smooth(-0.02, 0.06, p.z)) - p.y);
  objects.push(shell(body, all(onShirt, crew, (p) => p.y - 0.95, (p) => 0.4 - Math.abs(p.x)), linen, { offset: 0.006 }, "shirt"));
  // Gibão: decote em V até o peito, cava aberta.
  const vee: Field = (p) => {
    const front = 1.3 + 0.55 * Math.abs(p.x);
    return THREE.MathUtils.lerp(1.44, Math.min(1.44, front), smooth(-0.01, 0.05, p.z)) - p.y;
  };
  const onVest: Field = (p, i) => Math.min(onShirt(p, i), 0.19 - Math.abs(p.x));
  objects.push(shell(body, all(onVest, vee, (p) => p.y - 0.97), leather, { offset: 0.013 }, "jerkin"));
  // Talabarte: tira de couro do ombro direito ao quadril esquerdo, na frente e atrás.
  const BALDRIC = { n: new THREE.Vector2(0.795, 0.606), d: 0.726, half: 0.022 };
  const baldric: Field = (p) => BALDRIC.half - Math.abs(BALDRIC.n.x * p.x + BALDRIC.n.y * p.y - BALDRIC.d);
  objects.push(shell(body, all(onVest, baldric, (p) => p.y - 0.97), dark, { offset: 0.02 }, "baldric"));
  // Cinto.
  const BELT: [number, number] = [0.985, 1.035];
  objects.push(shell(body, all(onTorso, between(...BELT)), dark, { offset: 0.021 }, "belt"));

  // Braçadeiras (antebraço em ±x em repouso) com aros de ouro.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.3);
  objects.push(shell(body, arm(0.5, 0.675), tawny, { offset: (p) => 0.009 + 0.006 * smooth(0.55, 0.675, Math.abs(p.x)) }, "bracer"));
  for (const [a, b] of [
    [0.5, 0.515],
    [0.66, 0.675],
  ] as const) objects.push(shell(body, arm(a, b), gold, { offset: 0.016 }, "bracer:ring"));

  // Calça e botas com pelo no cano.
  const legBones = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r");
  const onLegs: Field = (_p, i) => body.weight(i, legBones) - 0.5;
  const pants = shell(body, all(onLegs, between(0.3, 0.99)), dark, { offset: 0.006 }, "pants");
  objects.push(pants);
  const BOOT_TOP = 0.42;
  const boots = shell(body, between(0.06, BOOT_TOP), leather, { offset: (p) => 0.009 + 0.01 * smooth(0.3, BOOT_TOP, p.y), smooth: (p) => 0.5 * smooth(0.3, 0.1, p.y) }, "boots");
  objects.push(boots);
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.02, ease: 0.011, top: 0.1, material: leather, trim: dark, capFrom: 0.78 }));
  const legLookup = new SkinLookup(body, ["calf_l", "calf_r", "thigh_l", "thigh_r"]);
  for (const s of [1, -1] as const) objects.push(furRoll(bones, limbRing(body, legLookup, BOOT_TOP - 0.005, s, 0.022), 0.02, furColors, "boots:fur", true, 11 + s));

  // ---------------------------------------------------------------- saiote de tiras
  const under = new BodyCloud([body.mesh.geometry, boots.geometry, pants.geometry]);
  const kilt = buildSkirt(under, bones, {
    name: "kilt",
    top: BELT[0] + 0.004,
    hem: 0.66,
    hemLift: 0.06,
    flare: 0.05,
    folds: 0.012,
    ease: 0.01,
    legRoom: 0.03,
    smoothing: 8,
    material: (layout) => kiltMaterial(layout),
  });
  objects.push(...kilt.meshes);

  // ---------------------------------------------------------------- capa e manto
  const cape = buildCape(trunkCloud(body, [kilt.geometry]), body, bones, {
    name: "cape",
    top: 1.47,
    hem: 0.42,
    hemLift: 0.12,
    arc: [1.05, 1.45],
    flare: 0.06,
    folds: 0.06,
    ease: 0.03,
    clear: 0.06,
    material: (layout) => {
      const { map, emissiveMap } = paintGlowPanels(layout, c, "#8a6438", "#ffe2a6", { at: [0.5], v: 0.32, width: 0.42, angle: Math.PI / 2 });
      const m = surfaceMaterial({ map, roughness: 0.62, sheen: 0.5, sheenColor: "#e8c48c" });
      m.emissiveMap = emissiveMap;
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 1.4;
      return m;
    },
    lining: surfaceMaterial({ color: "#6e4e32", roughness: 0.8, sheen: 0.6, sheenColor: "#c9a476", side: THREE.BackSide }),
  });
  objects.push(...cape.meshes);
  objects.push(capeHem(ctx, cape, furColors));

  const mantleFur = furMaterial("#d6bb8c", "#f7e8c8", "#9c7d55", [5, 3], 4, "#5a4030");
  const mantle = buildCape(trunkCloud(body, [cape.geometry]), body, bones, {
    name: "mantle",
    top: 1.53,
    hem: 1.27,
    hemLift: 0.06,
    arc: [Math.PI, Math.PI],
    flare: 0.05,
    folds: 0.08,
    ease: 0.022,
    clear: 0,
    material: () => mantleFur,
  });
  objects.push(...mantle.meshes);
  const mantleHem = mantle.points[mantle.points.length - 1]!.map((p, j) => ({ p, w: mantle.weights[mantle.points.length - 1]![j]!, out: mantle.normals[mantle.points.length - 1]![j]! }));
  objects.push(furRoll(bones, mantleHem, 0.022, furColors, "mantle:hem", true, 5));

  // ---------------------------------------------------------------- cabelo e capuz
  const hair = new HairMesh(body, bones, { color: "#7a5434", light: "#b58a5c", shade: "#3e2816" });
  shortHair(hair, { length: 0.12, spike: 0.008, volume: 0.006, sweep: -0.5, fringe: 1.32, fringeSpread: 1.3, width: 0.052, thick: 0.014, hairline: maleHairline });
  objects.push(hair.mesh());

  const hoodFur = furMaterial(TAWNY, "#e2bd84", "#6e4f2c", [8, 4], 2);
  hoodFur.side = THREE.FrontSide;
  const hood = buildHood(body, bones, {
    name: "hood",
    ease: [0.03, 0.04],
    brow: 0.62,
    cheek: 1.12,
    bottom: 2.25,
    drape: 0.06,
    material: hoodFur,
    lining: surfaceMaterial({ color: "#7a5a3a", roughness: 0.85, sheen: 0.8, sheenColor: "#d9b98a", side: THREE.BackSide }),
  });
  objects.push(...hood.meshes);
  objects.push(furRoll(bones, hood.edge, 0.012, { base: "#cfae7c", light: "#efdcb8", dark: "#8f6f48" }, "hood:edge", false, 6));
  for (const o of objects) rig.add(o);

  // Orelhas de lince no capuz.
  const earOuter = surfaceMaterial({ color: TAWNY, roughness: 0.75, sheen: 1, sheenColor: "#f3d7a6" });
  const earInner = surfaceMaterial({ color: "#f6e6c8", roughness: 0.85, sheen: 1, sheenColor: "#ffffff" });
  const tuft = surfaceMaterial({ color: "#1d1611", roughness: 0.7 });
  for (const s of [-1, 1]) {
    const ear = animalEar({ height: 0.1, width: 0.075, thick: 0.009, outer: earOuter, inner: earInner, tuft, tuftLength: 0.05 });
    const phi = s * 0.78;
    const beta = 0.55;
    const p = hood.at(phi, beta, -0.004);
    ear.position.copy(p);
    const up = p.clone().sub(hood.skull.center).normalize();
    ear.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    ear.rotateY(-s * 0.45);
    attach(ctx, ear, "Head");
  }

  // ---------------------------------------------------------------- fivela
  const front = new BodyCloud([body.mesh.geometry]);
  const buckle = new THREE.Group();
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.045, 0);
  plateShape.quadraticCurveTo(0, 0.04, 0.045, 0);
  plateShape.quadraticCurveTo(0, -0.04, -0.045, 0);
  buckle.add(new THREE.Mesh(new THREE.ExtrudeGeometry(plateShape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }), gold));
  const amber = gem(0.026, 0.026, "#f0a020");
  amber.position.z = 0.012;
  buckle.add(amber);
  const beltMid = (BELT[0] + BELT[1]) / 2;
  buckle.position.set(0, beltMid, front.front(0, beltMid, 0.03) + 0.022);
  attach(ctx, buckle, "pelvis");

  // Rebites de ouro no talabarte, na frente.
  for (let k = 0; k < 6; k++) {
    const t = (k + 0.5) / 6;
    const x = THREE.MathUtils.lerp(-0.15, 0.13, t);
    const y = (BALDRIC.d - BALDRIC.n.x * x) / BALDRIC.n.y;
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 8), gold);
    stud.position.set(x, y, front.front(x, y, 0.015, 0.012) + 0.022);
    attach(ctx, stud, y > 1.2 ? "spine_03" : "spine_02");
  }

  // ---------------------------------------------------------------- lança e escudo
  const spearMesh = spear({ below: 0.95, above: 1.05, blade: 0.26, wood: surfaceMaterial({ color: "#6b4a2c", roughness: 0.6 }), metal: steel, gold, tuft: earInner });
  const spearOffset = gripOffset(SPEAR_HAND);
  root.add(spearMesh);

  const shield = towerShield({
    ...SHIELD,
    curve: 0.55,
    face: leather,
    panel: surfaceMaterial({ color: "#a67c48", roughness: 0.55, sheen: 0.5, sheenColor: "#f0cf98" }),
    rim: gold,
    constellation: c,
    line: gold,
  });
  // Na pose: plantado no chão à esquerda, um pouco à frente, virado de leve para fora.
  const planted = new THREE.Object3D();
  planted.position.set(0.4, SHIELD.height / 2 + 0.005, 0.2);
  planted.rotation.y = 0.32;
  root.add(planted);
  // Nas outras animações: preso ao antebraço esquerdo, por fora. Em repouso o antebraço está em +x
  // com a palma para baixo: o alto do escudo aponta para o cotovelo (−x) e a frente para cima (+y),
  // virada um pouco para a frente; com o braço caído, fica de pé e de frente para fora.
  const strapped = new THREE.Object3D();
  {
    const tilt = 0.5;
    const Y = new THREE.Vector3(-1, 0, 0);
    const Z = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt));
    const X = new THREE.Vector3().crossVectors(Y, Z);
    strapped.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    strapped.position.copy(poser.at("lowerarm_l").lerp(poser.at("hand_l"), 0.5)).addScaledVector(Z, 0.075);
    attach(ctx, strapped, "lowerarm_l");
  }

  const stand = legsTogether(poser, 0.1);
  let place: "planted" | "strapped" | null = null;

  return {
    update(time, mode) {
      stand();
      poser.arm(SPEAR_HAND, 1);
      const want = mode === "pose" ? "planted" : "strapped";
      if (mode === "pose") {
        poser.arm(SHIELD_HAND, 1);
        poser.turn("Head", new THREE.Vector3(1, 0, 0), -0.06);
        poser.turn("Head", new THREE.Vector3(0, 1, 0), 0.12);
      } else {
        poser.grip("l", 1.2, 0.6);
      }
      if (want !== place) {
        (want === "planted" ? planted : strapped).add(shield);
        place = want;
      }
      spearMesh.position.copy(poser.where("hand_r")).add(spearOffset);
      spearMesh.rotation.z = 0.04 + Math.sin(time * 0.8) * 0.005;
    },
  };
}

/** Saiote: tiras de couro castanho e marrom, rebites de ouro em cima, abertas embaixo. */
function kiltMaterial(layout: SkirtLayout): THREE.Material {
  const W = 1024;
  const H = 512;
  const [el, g] = canvas(W, H);
  const [ael, a] = canvas(W, H);
  const STRIPS = Math.max(14, Math.round(layout.around(0.5) / 0.065));
  a.fillStyle = "#ffffff";
  a.fillRect(0, 0, W, H);
  const rnd = random(9);
  for (let k = 0; k < STRIPS; k++) {
    const x0 = (k / STRIPS) * W;
    const x1 = ((k + 1) / STRIPS) * W;
    const base = k % 2 ? "#9b7443" : "#6a523b";
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, base);
    grad.addColorStop(1, new THREE.Color(base).multiplyScalar(0.8).getStyle());
    g.fillStyle = grad;
    g.fillRect(x0, 0, x1 - x0, H);
    // Borda de cada tira e o pesponto.
    g.fillStyle = "rgba(30,20,12,0.55)";
    g.fillRect(x0, 0, 3, H);
    g.strokeStyle = "rgba(255,230,190,0.45)";
    g.setLineDash([8, 8]);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0 + 9, H * 0.12);
    g.lineTo(x0 + 9, H * 0.97);
    g.moveTo(x1 - 9, H * 0.12);
    g.lineTo(x1 - 9, H * 0.97);
    g.stroke();
    g.setLineDash([]);
    // Rebites.
    for (const y of [0.06]) {
      g.fillStyle = GOLD;
      g.beginPath();
      g.arc((x0 + x1) / 2, y * H, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.beginPath();
      g.arc((x0 + x1) / 2 - 2, y * H - 2, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    // Fenda entre as tiras na parte de baixo; ponta arredondada.
    a.fillStyle = "#000000";
    const gap = 6 + rnd() * 2;
    a.fillRect(x0 - gap / 2, H * 0.3, gap, H);
    a.beginPath();
    a.arc(x0, H * 0.3, gap / 2, 0, Math.PI * 2);
    a.fill();
  }
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const alphaMap = new THREE.CanvasTexture(ael);
  const m = surfaceMaterial({ map, roughness: 0.55, sheen: 0.3, sheenColor: "#e8c48c", side: THREE.DoubleSide });
  m.alphaMap = alphaMap;
  m.alphaTest = 0.5;
  return m;
}

/** Barra da capa: um rolo fino de pelo creme. */
function capeHem(ctx: HeroContext, cape: Cape, colors: { base: string; light: string; dark: string }) {
  const last = cape.points.length - 1;
  const path = cape.points[last]!.map((p, j) => ({ p, w: cape.weights[last]![j]!, out: cape.normals[last]![j]! }));
  return furRoll(ctx.bones, path, 0.014, colors, "cape:hem", false, 8);
}

export const LINCE: HeroRecipe = {
  parts: ["body_male.glb"],
  constellation: "lince",
  eyeY: 1.699,
  shape: maleShape({ slim: 0.35 }),
  surfaces: {
    MI_Superhero_Male: { roughness: 0.58, normalScale: 0.45 },
    MI_Hair_1: { ramp: [[0.15, "#4a2c16"], [0.4, "#8a5a30"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Male: "skin_male_light.jpg" },
  paint: {
    MI_Superhero_Male: facePainter(MALE_FACE, {
      shave: 0.85,
      glow: { rgb: "255,222,204", alpha: 0.28 },
      shadow: { rgb: "120,84,52", alpha: 0.25 },
      liner: { rgb: "40,24,14", alpha: 0.38, width: 0.0022, wing: 0 },
      lips: { rgb: "196,112,100", alpha: 0.45, tint: 0.3 },
      blush: { rgb: "230,130,110", alpha: 0.1 },
    }),
    MI_Eyes: irisPainter({ light: "#fff1b0", mid: "#e2a62c", dark: "#9a5a10", rim: "#3d2306", slit: false }),
  },
  dress: dressLince,
};

