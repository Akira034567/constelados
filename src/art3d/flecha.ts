import * as THREE from "three";
import { buildCape, trunkCloud, type Cape } from "./cape";
import { LASH_Y, CASSIOPEIA_SHAPE } from "./cassiopeiaShape";
import { darkLashes, facePainter, FEMALE_FACE, irisPainter } from "./faces";
import { featherMaterial, featherMesh } from "./feathers";
import { BodyCloud, buildSkirt, canvas, piping, smooth, type SkirtLayout } from "./garments";
import { dir, HairMesh, pulledBack, tail } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import type { ArmGoal } from "./pose";
import { glowMaterial } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, inPose, legsTogether } from "./stance";
import { figureMesh, lightArrow, quiver, recurveBow, uprightAngle } from "./weapons";

/**
 * Flecha, a Seta do Verão: pequena, reta e sempre apontada.
 *
 * - rabo de cavalo alto ruivo com penas verde-água e brancas no laço, franja de lado e mechas
 *   soltas emoldurando o rosto; sardas; olhos verde-água;
 * - túnica verde-água com gola branca em V, capinha branca com debrum verde-escuro;
 * - corpete de couro com cadarço, saia curta com divisas brancas ("flechas") na barra;
 * - meia-calça verde-escura, botas de couro com dobra verde-água; braçadeira de arqueira;
 * - aljava nas costas; arco recurvo de madeira com corda de luz, puxado até o rosto, e a Flecha
 *   (a constelação) brilhando ao longo da seta.
 */

const TEAL = "#3fa59b";
const MINT = "#e8f6f2";
const DEEP = "#1e5f5a";
const LEATHER = "#7a4e2c";

/** Braço do arco esticado para a frente, mão fechada no punho do arco (polegar para cima). */
const BOW_ARM: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.13, 1.39, 0.43),
  pole: new THREE.Vector3(1, -0.3, 0),
  hand: { fingers: new THREE.Vector3(-1, 0, 0.25), palm: new THREE.Vector3(-0.25, 0, -1) },
  curl: 1.3,
  thumb: 0.5,
};

/** Mão da corda puxada até a bochecha, cotovelo alto para trás. */
const DRAW_ARM: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.075, 1.5, 0.03),
  pole: new THREE.Vector3(-1, 0.25, -0.7),
  hand: { fingers: new THREE.Vector3(0.15, 0.1, 1), palm: new THREE.Vector3(1, 0, -0.1) },
  curl: 0.8,
  thumb: 0.4,
};

export function dressFlecha(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, LASH_Y, "#2a1208");

  const teal = surfaceMaterial({ color: TEAL, roughness: 0.6, sheen: 0.7, sheenColor: "#bff5ea" });
  const deep = surfaceMaterial({ color: DEEP, roughness: 0.6, sheen: 0.5, sheenColor: "#6fd0c2" });
  const mint = surfaceMaterial({ color: MINT, roughness: 0.7, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide });
  const leather = surfaceMaterial({ color: LEATHER, roughness: 0.5, sheen: 0.3, sheenColor: "#d8a070" });
  const gold = goldMaterial("#e9c060", 0.3);

  // ---------------------------------------------------------------- roupa justa
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "neck_01");
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  const vee = (p: THREE.Vector3) => THREE.MathUtils.lerp(1.45, Math.min(1.45, 1.335 + 0.75 * Math.abs(p.x)), smooth(-0.01, 0.05, p.z));
  // Túnica: mangas curtas, decote em V.
  objects.push(shell(body, all(onShirt, (p) => (Math.abs(p.x) > 0.13 ? 1 : vee(p) - p.y), (p) => 0.27 - Math.abs(p.x), (p) => p.y - 0.95), teal, { offset: 0.006 }, "tunic"));
  // Gola branca na borda do V.
  objects.push(shell(body, all(onShirt, (p) => (Math.abs(p.x) > 0.13 ? -1 : vee(p) - p.y), (p) => p.y - (vee(p) - 0.022), (p) => p.y - 0.95), mint, { offset: 0.01 }, "tunic:collar"));
  // Corpete de couro.
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  const onTorso: Field = (_p, i) => body.weight(i, torso) - 0.5;
  const CORSET: [number, number] = [1.06, 1.2];
  objects.push(shell(body, all(onTorso, between(...CORSET)), leather, { offset: 0.012 }, "corset"));
  // Braçadeira de arqueira no braço do arco e punho na outra.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.25);
  objects.push(shell(body, all(arm(0.42, 0.59), (p) => p.x), leather, { offset: (p) => 0.008 + 0.006 * smooth(0.45, 0.59, Math.abs(p.x)) }, "bracer"));
  objects.push(shell(body, all(arm(0.55, 0.59), (p) => -p.x), deep, { offset: 0.008 }, "cuff"));
  // Meia-calça e botas com dobra.
  const hips = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "pelvis");
  const tights = shell(body, all((_p, i) => body.weight(i, hips) - 0.5, between(0.3, 1.0)), deep, { offset: 0.004 }, "tights");
  objects.push(tights);
  const BOOT_TOP = 0.46;
  const boots = shell(body, between(0.06, BOOT_TOP), leather, { offset: (p) => 0.008 + 0.006 * smooth(0.36, BOOT_TOP, p.y) + 0.006 * smooth(0.32, 0.18, p.y), smooth: (p) => 0.3 * smooth(0.3, 0.1, p.y) }, "boots");
  objects.push(boots, shell(body, between(BOOT_TOP - 0.05, BOOT_TOP), teal, { offset: 0.018 }, "boots:cuff"));
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.03, ease: 0.009, top: 0.1, material: leather, trim: deep, capFrom: 0.8 }));

  // ---------------------------------------------------------------- saia e capinha
  const skirt = buildSkirt(new BodyCloud([body.mesh.geometry, tights.geometry, boots.geometry]), bones, {
    name: "skirt",
    top: CORSET[0] + 0.004,
    hem: 0.7,
    hemLift: 0.04,
    flare: 0.08,
    folds: 0.045,
    ease: 0.012,
    legRoom: 0.03,
    smoothing: 8,
    material: (layout) => chevronCloth(layout),
  });
  objects.push(...skirt.meshes);
  const capelet = buildCape(trunkCloud(body, [skirt.geometry]), body, bones, {
    name: "capelet",
    top: 1.49,
    hem: 1.28,
    hemLift: 0.06,
    arc: [Math.PI, Math.PI],
    flare: 0.04,
    folds: 0.05,
    ease: 0.016,
    clear: 0,
    material: () => surfaceMaterial({ color: MINT, roughness: 0.7, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide }),
  });
  objects.push(...capelet.meshes, hemPiping(ctx, capelet, deep));

  // ---------------------------------------------------------------- cabelo
  const hair = new HairMesh(body, bones, { color: "#a8461f", light: "#e48a4e", shade: "#5a200c", sheen: "#ffb27a" });
  const tie = pulledBack(hair, { tie: [Math.PI, 0.72], width: 0.06, thick: 0.012, seed: 3 });
  const center = hair.skull.center;
  const back = tie.clone().sub(center).setY(0).normalize();
  const cloud = new BodyCloud([body.mesh.geometry, capelet.geometry]);
  const behind = (x: number, y: number, extra: number) => new THREE.Vector3(x, y, cloud.back(x, y, 0.05, 0.03) - extra);
  tail(
    hair,
    [
      tie,
      tie.clone().addScaledVector(back, 0.06).add(new THREE.Vector3(0, 0.035, 0)),
      tie.clone().addScaledVector(back, 0.12).add(new THREE.Vector3(0, -0.04, 0)),
      behind(0.01, 1.42, 0.07),
      behind(0.03, 1.28, 0.06),
      behind(0.02, 1.16, 0.05),
    ],
    { count: 11, spread: 0.022, flare: 1.2, width: 0.05, thick: 0.018, seed: 9, wave: 0.02 },
  );
  // Franja de lado e mechas que emolduram o rosto.
  for (let k = 0; k < 6; k++) {
    const u = k / 5;
    const start = dir(0.35 - 0.1 * u, 0.25 + 0.06 * u);
    const end = dir(0.45 - 1.15 * u, 1.18 + 0.12 * Math.sin(u * Math.PI));
    hair.strand(hair.scalpPath(start, end, (t) => 0.006 + 0.008 * Math.sin(t * Math.PI), 9), { width: 0.05, thick: 0.013, tone: 0.2 + 0.1 * (k % 2), taper: 0.5, samples: 32, ring: 8 });
  }
  for (const s of [-1, 1]) {
    const start = hair.on(s * 0.9, 0.95, 0.006);
    const temple = hair.on(s * 1.25, 1.45, 0.012);
    hair.strand([start, temple, temple.clone().add(new THREE.Vector3(s * 0.008, -0.06, 0.012)), temple.clone().add(new THREE.Vector3(s * 0.004, -0.12, 0.02))], { width: 0.032, thick: 0.012, tone: 0.15, taper: 0.45, samples: 28, ring: 8 });
  }
  objects.push(hair.mesh());
  for (const o of objects) rig.add(o);
  // Laço e penas no rabo de cavalo.
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 8, 20), deep);
  band.position.copy(tie).addScaledVector(back, 0.02);
  band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), back.clone().add(new THREE.Vector3(0, 0.4, 0)).normalize());
  attach(ctx, band, "Head");
  const plume = featherMesh(
    bones,
    [0, 1, 2].map((k) => ({
      at: tie.clone().addScaledVector(back, 0.015).add(new THREE.Vector3((k - 1) * 0.012, 0.01, 0)),
      down: new THREE.Vector3((k - 1) * 0.35, 1, -0.6).normalize(),
      out: back.clone().negate().add(new THREE.Vector3(0, 0.3, 0)).normalize(),
      length: 0.13 - 0.02 * Math.abs(k - 1),
      width: 0.035,
      w: [["Head", 1]] as [string, number][],
      colors: k === 1 ? { root: "#ffffff", tip: MINT, edge: "#bff5ea" } : { root: DEEP, tip: TEAL, edge: "#bff5ea" },
      curl: -0.1,
    })),
    featherMaterial({ sheen: "#d6fff6" }),
    "plume",
  );
  rig.add(plume);

  // ---------------------------------------------------------------- aljava, arco e seta
  const front = new BodyCloud([body.mesh.geometry]);
  const arrowMats = { shaft: surfaceMaterial({ color: "#d9b98a", roughness: 0.6 }), head: glowMaterial("#e8fff9", 2.8), fletch: surfaceMaterial({ color: MINT, roughness: 0.6, side: THREE.DoubleSide }) };
  const quiv = quiver(0.46, { body: leather, rim: deep, arrow: arrowMats }, 6);
  quiv.position.set(-0.06, 0.98, front.back(-0.06, 1.2, 0.05, 0.05) - 0.09);
  quiv.rotation.set(-0.2, 0, 0.5);
  attach(ctx, quiv, "spine_02");

  const bow = recurveBow(1.05, { limb: surfaceMaterial({ color: "#6a4024", roughness: 0.45, sheen: 0.3, sheenColor: "#e0a070" }), grip: deep, string: glowMaterial("#d6fff6", 2.6), tip: gold });
  const string = bow.userData.string as THREE.Mesh;
  const tips = [new THREE.Vector3(), new THREE.Vector3()];
  inPose(ctx, [BOW_ARM, DRAW_ARM], () => {
    const f = BOW_ARM.hand.fingers.clone().normalize();
    const palm = BOW_ARM.hand.palm.clone().addScaledVector(f, -BOW_ARM.hand.palm.dot(f)).normalize();
    bow.position.copy(poser.where("hand_l")).addScaledVector(f, 0.06).addScaledVector(palm, 0.022);
    attach(ctx, bow, "hand_l");
  });
  // Pontas do arco (no espaço do arco) para a corda puxada.
  const height = (string.geometry as THREE.CylinderGeometry).parameters.height;
  const local = [new THREE.Vector3(0, height / 2, 0).add(string.position), new THREE.Vector3(0, -height / 2, 0).add(string.position)];
  // Corda puxada (dois segmentos) e a seta, no espaço do herói.
  const stringMat = string.material as THREE.Material;
  const drawn = [0, 1].map(() => new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1, 6), stringMat));
  drawn.forEach((m) => root.add(m));
  const arrow = lightArrow(0.72, arrowMats);
  root.add(arrow);
  // A constelação da Flecha ao longo da seta (rotação só: o desenho fica deitado na haste).
  const sagitta = figureMesh(c, { size: 0.2, angle: uprightAngle(c, true), line: glowMaterial("#bff5ea", 2.2), lineRadius: 0.0018, star: 0.03, glow: 3 });
  arrow.add(sagitta);
  sagitta.position.set(0, 0.42, 0.03);

  const stand = legsTogether(poser, 0.1);
  const nock = new THREE.Vector3();
  const grip = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(1, a.distanceTo(b), 1);
    m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
  };
  return {
    update(time, mode) {
      stand();
      const drawing = mode === "pose";
      if (drawing) {
        poser.arm(BOW_ARM, 1);
        poser.arm(DRAW_ARM, 1);
        poser.turn("Head", new THREE.Vector3(0, 1, 0), 0.25);
        poser.turn("Head", new THREE.Vector3(0, 0, 1), -0.08);
      } else {
        poser.grip("l", 1.3, 0.5);
      }
      string.visible = !drawing;
      for (const m of drawn) m.visible = drawing;
      arrow.visible = drawing;
      if (!drawing) return;
      rig.updateMatrixWorld(true);
      for (let k = 0; k < 2; k++) root.worldToLocal(bow.localToWorld(tips[k]!.copy(local[k]!)));
      nock.copy(poser.where("hand_r")).add(new THREE.Vector3(0.012, 0.0, 0.07));
      place(drawn[0]!, tips[0]!, nock);
      place(drawn[1]!, nock, tips[1]!);
      root.worldToLocal(bow.localToWorld(grip.set(0, 0, 0)));
      arrow.position.copy(nock);
      arrow.quaternion.setFromUnitVectors(up, grip.clone().sub(nock).normalize());
      sagitta.rotation.y = Math.sin(time * 1.5) * 0.15;
    },
  };
}

/** Pano verde-água com divisas brancas (pontas de flecha) perto da barra. */
function chevronCloth(layout: SkirtLayout): THREE.Material {
  const W = 1024;
  const H = 512;
  const [el, g] = canvas(W, H);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#47b0a5");
  grad.addColorStop(1, "#2e8a80");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // Divisas do tamanho certo na barra (a textura vai em volta da saia).
  const around = layout.around(0.15);
  const count = Math.max(12, Math.round(around / 0.09));
  const step = W / count;
  for (const [y, color, lw] of [
    [0.8, MINT, 10],
    [0.9, DEEP, 7],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.lineJoin = "miter";
    for (let k = 0; k < count; k++) {
      const x = k * step + step / 2;
      g.beginPath();
      g.moveTo(x - step * 0.35, y * H - step * 0.25);
      g.lineTo(x, y * H);
      g.lineTo(x + step * 0.35, y * H - step * 0.25);
      g.stroke();
    }
  }
  g.fillStyle = DEEP;
  g.fillRect(0, H * 0.965, W, H * 0.035);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return surfaceMaterial({ map, roughness: 0.6, sheen: 0.7, sheenColor: "#bff5ea", side: THREE.DoubleSide });
}

function hemPiping(ctx: HeroContext, cape: Cape, material: THREE.Material): THREE.Object3D {
  const last = cape.points.length - 1;
  return piping(ctx.bones, cape.points[last]!.map((p, j) => ({ p, n: cape.normals[last]![j]!, w: cape.weights[last]![j]! })), 0.022, 0.006, material, "capelet:hem");
}

export const FLECHA: HeroRecipe = {
  parts: ["body_female.glb"],
  constellation: "flecha",
  eyeY: 1.656,
  shape: CASSIOPEIA_SHAPE,
  surfaces: {
    MI_Superhero_Female: { roughness: 0.55, normalScale: 0.45 },
    MI_Hair_2: { ramp: [[0.17, "#5a200c"], [0.38, "#b0582c"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Female: "skin_female_light.jpg" },
  paint: {
    MI_Superhero_Female: facePainter(FEMALE_FACE, {
      glow: { rgb: "255,224,206", alpha: 0.36 },
      shadow: { rgb: "96,170,150", alpha: 0.35 },
      liner: { rgb: "40,20,10", alpha: 0.75, width: 0.004, wing: 0.5 },
      lips: { rgb: "226,110,96", alpha: 0.75, tint: 0.4 },
      blush: { rgb: "240,130,110", alpha: 0.22 },
      freckles: { rgb: "170,90,50", alpha: 0.5, count: 46 },
    }),
    MI_Eyes: irisPainter({ light: "#dcfff3", mid: "#3fbfa8", dark: "#1a6b5e", rim: "#0b2b26" }),
  },
  dress: dressFlecha,
};
