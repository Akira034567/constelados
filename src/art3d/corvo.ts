import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildCape, trunkCloud } from "./cape";
import { darkLashes, facePainter, irisPainter, MALE_FACE } from "./faces";
import { featherMaterial, featherMesh, featherRows, type FeatherPlacement } from "./feathers";
import { BodyCloud, buildSkirt, piping, smooth, type Skirt } from "./garments";
import { HairMesh, shortHair } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { surfaceMaterial } from "./looks";
import { MALE_LASH_Y, MALE_EYE, maleShape } from "./maleShape";
import type { ArmGoal } from "./pose";
import { glowMaterial, plate } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, inPose, legsTogether } from "./stance";
import { crescentDagger, figureMesh, uprightAngle } from "./weapons";

/**
 * Corvo, o Mensageiro: o que sabe onde cada inimigo está sozinho.
 *
 * - cabelo preto-azulado arrepiado, franja caindo sobre a máscara;
 * - meia-máscara laqueada com bico de corvo e olhos cinza-azulados;
 * - capa de penas pretas com pontas iridescentes, cobrindo os ombros, e gola de penas em pé;
 * - túnica escura de gola alta, casaca ardósia aberta com abas compridas e debrum de prata;
 * - arreio em X com argola de prata, cinto e a bolsa de mensageiro com o Corvo em prata e luz;
 * - braços enfaixados, botas altas com fivelas;
 * - duas adagas crescentes de fio periwinkle, em pegada invertida.
 */

const SLATE = "#3b3f5c";
const NIGHT = "#191b2e";
const PERI = "#9aa7ff";
const SILVER = "#cdd3e6";

const RIGHT: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.17, 1.2, 0.3),
  pole: new THREE.Vector3(-1, -0.4, -0.3),
  hand: { fingers: new THREE.Vector3(0.45, -0.1, 0.9), palm: new THREE.Vector3(0.1, -1, 0) },
  curl: 1.35,
  thumb: 0.9,
};

const LEFT: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.33, 0.98, 0.08),
  pole: new THREE.Vector3(1, -0.1, -0.6),
  hand: { fingers: new THREE.Vector3(0.1, -1, 0.35), palm: new THREE.Vector3(-1, 0, 0) },
  curl: 1.35,
  thumb: 0.9,
};

export function dressCorvo(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, MALE_LASH_Y, "#0e0f1a");

  const night = surfaceMaterial({ color: NIGHT, roughness: 0.6, sheen: 0.6, sheenColor: "#5a64b8" });
  const slate = surfaceMaterial({ color: SLATE, roughness: 0.55, sheen: 0.6, sheenColor: "#8e98e8" });
  const leather = surfaceMaterial({ color: "#24212a", roughness: 0.45, sheen: 0.3, sheenColor: "#6b6680" });
  const wraps = surfaceMaterial({ color: "#3a3d55", roughness: 0.8, sheen: 0.5, sheenColor: "#8088b8" });
  const silver = new THREE.MeshStandardMaterial({ color: SILVER, metalness: 1, roughness: 0.25 });
  const lacquer = new THREE.MeshPhysicalMaterial({ color: "#1d1f30", roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.6, sheenColor: new THREE.Color(PERI) });

  // ---------------------------------------------------------------- roupa justa
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "neck_01");
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  // Túnica de gola alta e mangas compridas (até o enfaixado).
  objects.push(shell(body, all(onShirt, (p) => 0.53 - Math.abs(p.x), (p) => (Math.abs(p.x) > 0.12 ? 1 : 1.585 - p.y), (p) => p.y - 0.93), night, { offset: 0.006 }, "tunic"));
  // Gola alta: faixa em volta do pescoço com debrum.
  const collar: Field = all(between(1.5, 1.585), (p) => 0.085 - Math.hypot(p.x, p.z + 0.03));
  objects.push(shell(body, collar, slate, { offset: 0.016 }, "collar"));
  objects.push(shell(body, all(between(1.568, 1.585), (p) => 0.085 - Math.hypot(p.x, p.z + 0.03)), silver, { offset: 0.02 }, "collar:trim"));
  // Colete da casaca (sem mangas) por cima da túnica.
  const vest: Field = (p, i) => Math.min(onShirt(p, i), 0.19 - Math.abs(p.x));
  const coatNeck: Field = (p) => THREE.MathUtils.lerp(1.5, Math.min(1.5, 1.34 + 0.6 * Math.abs(p.x)), smooth(0, 0.05, p.z)) - p.y;
  objects.push(shell(body, all(vest, coatNeck, (p) => p.y - 0.97), slate, { offset: 0.012 }, "coat"));
  // Arreio em X: duas tiras do ombro ao quadril oposto, frente e costas.
  const strap = (sx: number): Field => {
    const n = new THREE.Vector2(0.795 * sx, 0.606);
    const d = n.x * (-0.17 * sx) + n.y * 1.42;
    return (p) => 0.018 - Math.abs(n.x * p.x + n.y * p.y - d);
  };
  for (const sx of [1, -1]) objects.push(shell(body, all(vest, strap(sx), (p) => p.y - 0.99), leather, { offset: 0.019 }, "harness"));
  const BELT: [number, number] = [0.99, 1.035];
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  objects.push(shell(body, all((_p, i) => body.weight(i, torso) - 0.5, between(...BELT)), leather, { offset: 0.02 }, "belt"));

  // Antebraços enfaixados: faixas em diagonal, uma sobre a outra.
  for (let k = 0; k < 6; k++) {
    const x0 = 0.5 + k * 0.025;
    const band: Field = (p) => {
      const ax = Math.abs(p.x) + 0.25 * (p.z + 0.07);
      return p.y < 1.3 ? -1 : Math.min(ax - x0, x0 + 0.036 - ax, 0.67 - Math.abs(p.x));
    };
    objects.push(shell(body, band, wraps, { offset: 0.008 + 0.0015 * (k % 2) }, "wraps"));
  }

  // Calça e botas altas com fivelas.
  const hips = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "pelvis");
  const pants = shell(body, all((_p, i) => body.weight(i, hips) - 0.5, between(0.3, 0.99)), night, { offset: 0.006 }, "pants");
  objects.push(pants);
  const BOOT_TOP = 0.56;
  const boots = shell(body, between(0.06, BOOT_TOP), leather, { offset: (p) => 0.009 + 0.008 * smooth(0.45, BOOT_TOP, p.y), smooth: (p) => 0.5 * smooth(0.3, 0.1, p.y) }, "boots");
  objects.push(boots);
  objects.push(shell(body, between(BOOT_TOP - 0.03, BOOT_TOP), slate, { offset: 0.02 }, "boots:cuff"));
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.03, ease: 0.011, top: 0.1, material: leather, trim: night, capFrom: 0.8 }));

  // ---------------------------------------------------------------- abas da casaca
  const tails = buildSkirt(new BodyCloud([body.mesh.geometry, boots.geometry, pants.geometry]), bones, {
    name: "coat:tails",
    top: BELT[0] + 0.004,
    hem: 0.5,
    hemLift: 0.3,
    flare: 0.09,
    folds: 0.03,
    slit: [0.22, 0.75],
    ease: 0.016,
    legRoom: 0.03,
    smoothing: 8,
    material: () => surfaceMaterial({ color: SLATE, roughness: 0.55, sheen: 0.6, sheenColor: "#8e98e8" }),
    lining: surfaceMaterial({ color: "#2a2d52", roughness: 0.6, sheen: 0.8, sheenColor: PERI, side: THREE.BackSide }),
  });
  objects.push(...tails.meshes, ...tailTrims(ctx, tails, silver));

  // ---------------------------------------------------------------- capa de penas
  const cape = buildCape(trunkCloud(body, [tails.geometry]), body, bones, {
    name: "cape",
    top: 1.535,
    hem: 0.62,
    hemLift: 0.18,
    arc: [1.75, 1.35],
    flare: 0.07,
    folds: 0.03,
    ease: 0.03,
    clear: 0.06,
    material: () => surfaceMaterial({ color: "#14151f", roughness: 0.7, sheen: 0.5, sheenColor: PERI }),
    lining: surfaceMaterial({ color: "#20223a", roughness: 0.7, side: THREE.BackSide }),
  });
  objects.push(...cape.meshes);
  const rows = cape.points.length;
  const feathers: FeatherPlacement[] = featherRows(cape, {
    every: 3,
    spacing: 0.05,
    length: 0.13,
    width: 0.042,
    lift: 0.005,
    colors: (r) => ({ root: "#10111a", tip: r % 3 === 1 ? "#2f3558" : "#22263e", edge: r % 2 ? "#7c89ff" : "#4b56a8" }),
  });
  // A última fileira, mais comprida, passa da barra.
  const hemRow = featherRows({ points: [cape.points[rows - 2]!, cape.points[rows - 1]!], normals: [cape.normals[rows - 2]!, cape.normals[rows - 1]!], weights: [cape.weights[rows - 2]!, cape.weights[rows - 1]!] }, {
    every: 1,
    spacing: 0.045,
    length: 0.16,
    width: 0.05,
    lift: 0.002,
    colors: () => ({ root: "#151726", tip: "#2a2f50", edge: "#8a96ff" }),
  }).slice(0, 999);
  hemRow.forEach((f) => (f.at = f.at.clone().addScaledVector(f.down, -0.03)));
  // Gola de penas em pé, em volta do pescoço.
  const collarRing: FeatherPlacement[] = [];
  const top = cape.points[0]!;
  for (let j = 0; j < top.length; j += 3) {
    const n = cape.normals[0]![j]!;
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, 0.5).normalize();
    collarRing.push({ at: top[j]!.clone().addScaledVector(n, 0.004), down: up, out: n, length: 0.085, width: 0.04, w: cape.weights[0]![j]!, colors: { root: "#10111a", tip: "#2b3052", edge: PERI }, curl: -0.12 });
  }
  objects.push(featherMesh(bones, [...feathers, ...hemRow, ...collarRing], featherMaterial({ sheen: "#3f4888", roughness: 0.42 }), "cape:feathers"));

  // ---------------------------------------------------------------- cabelo
  const hair = new HairMesh(body, bones, { color: "#1a1c2e", light: "#3d4672", shade: "#08090f", sheen: "#353d6e" });
  shortHair(hair, { length: 0.22, spike: 0.024, volume: 0.012, sweep: 0.7, fringe: 1.42, fringeSpread: 1.5, width: 0.046, thick: 0.015, seed: 21 });
  objects.push(hair.mesh());
  for (const o of objects) rig.add(o);

  // ---------------------------------------------------------------- máscara de corvo
  // Meia-máscara recortada do rosto, com os buracos dos olhos e as pontas subindo para as têmporas.
  const ex = MALE_EYE.x;
  const ey = MALE_EYE.y + 0.001;
  const hole = (sx: number): Field => (p) => ((p.x - sx * ex) / 0.024) ** 2 + ((p.y - ey) / 0.0145) ** 2 - 1;
  const mask: Field = all(
    (p) => p.z - 0.03,
    (p) => 0.092 - Math.abs(p.x),
    (p) => 1.732 + 0.022 * smooth(0.035, 0.085, Math.abs(p.x)) - p.y,
    (p) => p.y - (1.668 + 0.016 * smooth(0.015, 0.08, Math.abs(p.x)) - 0.006 * smooth(0.02, 0, Math.abs(p.x))),
    hole(1),
    hole(-1),
  );
  const headOnly = body.bones("Head");
  rig.add(shell(body, all(mask, (_p, i) => body.weight(i, headOnly) - 0.5), lacquer, { offset: 0.0075 }, "mask"));
  // Bico: casca curva sobre o nariz, da ponte até passar da ponta.
  const S = new THREE.Vector2(1.706, 0.097);
  const E = new THREE.Vector2(1.652, 0.152);
  const d = E.clone().sub(S);
  const L = d.length();
  d.normalize();
  const n = new THREE.Vector2(-d.y, d.x);
  if (n.x < 0) n.negate();
  const beak = new THREE.Mesh(
    plate(
      (u, v) => {
        const half = 0.026 * Math.pow(1 - v, 0.7) + 0.0015;
        const a = 2 * u - 1;
        const arch = half * 0.9 * (1 - a * a);
        const bulge = 0.008 * Math.sin(Math.PI * v) - 0.006 * v * v;
        const c2 = S.clone().addScaledVector(d, L * v).addScaledVector(n, arch + bulge);
        return new THREE.Vector3(a * half, c2.x, c2.y);
      },
      8,
      16,
      0.004,
    ),
    lacquer,
  );
  attach(ctx, beak, "Head");
  // Linha de luz na testa da máscara (o "olho" do mensageiro).
  const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.006, 0), glowMaterial(PERI, 3));
  mark.scale.set(0.8, 1.6, 0.5);
  mark.position.set(0, 1.738, 0.098);
  attach(ctx, mark, "Head");
  // Brinco de pena.
  const earFeather = featherMesh(bones, [{ at: new THREE.Vector3(-0.078, 1.668, -0.01), down: new THREE.Vector3(0, -1, 0.1), out: new THREE.Vector3(-1, 0, 0), length: 0.07, width: 0.02, w: [["Head", 1]], colors: { root: "#10111a", tip: "#2b3052", edge: PERI } }], featherMaterial({ sheen: PERI }), "earring");
  rig.add(earFeather);

  // ---------------------------------------------------------------- bolsa de mensageiro
  const front = new BodyCloud([body.mesh.geometry]);
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.15, 0.065, 3, 0.02), leather);
  bag.add(bagBody);
  const flap = new THREE.Mesh(new RoundedBoxGeometry(0.205, 0.1, 0.012, 3, 0.005), slate);
  flap.position.set(0, 0.03, 0.035);
  bag.add(flap);
  const angle = uprightAngle(c, false);
  const fig = figureMesh(c, { size: 0.085, angle, line: silver, lineRadius: 0.0018, star: 0.018, trueColor: false, glow: 2.4 });
  fig.position.set(0, 0.03, 0.043);
  bag.add(fig);
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.008), silver);
  clasp.position.set(0, -0.022, 0.043);
  bag.add(clasp);
  bag.position.set(-0.2, 0.9, front.front(-0.17, 0.92, 0.03, 0.02) - 0.02);
  bag.rotation.y = -0.85;
  attach(ctx, bag, "pelvis");
  // Argola de prata no cruzamento do arreio.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 8, 20), silver);
  ring.position.set(0, 1.205, front.front(0, 1.205, 0.02, 0.012) + 0.024);
  attach(ctx, ring, "spine_02");
  // Fivelas das botas.
  for (const sx of [1, -1]) {
    for (const y of [0.32, 0.45]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.016, 0.006), silver);
      const x = sx * 0.13;
      b.position.set(x, y, front.front(x, y, 0.04, 0.012) + 0.012);
      attach(ctx, b, `calf_${sx > 0 ? "l" : "r"}`);
    }
  }

  // ---------------------------------------------------------------- adagas
  const dagger = () =>
    crescentDagger({
      blade: new THREE.MeshStandardMaterial({ color: "#aab2d6", metalness: 1, roughness: 0.18 }),
      edge: glowMaterial(PERI, 2.6),
      grip: leather,
      metal: silver,
    }, 1.4);
  // Presas à mão: o cabo atravessa o punho fechado (do indicador ao mindinho) e a lâmina sai do lado
  // do mindinho (pegada invertida), curvando para o cotovelo.
  inPose(ctx, [RIGHT, LEFT], () => {
    for (const goal of [RIGHT, LEFT]) {
      const s = goal.side;
      const f = goal.hand.fingers.clone().normalize();
      const palm = goal.hand.palm.clone().addScaledVector(f, -goal.hand.palm.dot(f)).normalize();
      // Do indicador ao mindinho: perpendicular aos dedos e à palma, para o lado do mindinho.
      const sideAxis = new THREE.Vector3().crossVectors(f, palm).multiplyScalar(s === "l" ? -1 : 1);
      const blade = dagger();
      // y do cabo = para o polegar (o contrário do mindinho); x da lâmina = para o cotovelo.
      const Y = sideAxis.clone().negate();
      const elbow = poser.where(`lowerarm_${s}`).sub(poser.where(`hand_${s}`)).normalize();
      const X = elbow.addScaledVector(Y, -elbow.dot(Y)).normalize();
      const Z = new THREE.Vector3().crossVectors(X, Y);
      blade.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      blade.position.copy(poser.where(`hand_${s}`)).addScaledVector(f, 0.06).addScaledVector(palm, 0.028);
      attach(ctx, blade, `hand_${s}`);
    }
  });

  const stand = legsTogether(poser, 0.11);
  const X = new THREE.Vector3(1, 0, 0);
  const Zx = new THREE.Vector3(0, 0, 1);
  return {
    update(time, mode) {
      stand();
      if (mode === "pose") {
        poser.arm(RIGHT, 1);
        poser.arm(LEFT, 1);
        poser.turn("Head", X, 0.08);
        poser.turn("Head", Zx, 0.07);
      } else {
        poser.grip("l", 1.35, 0.9);
        poser.grip("r", 1.35, 0.9);
      }
      mark.scale.y = 1.6 + 0.2 * Math.sin(time * 2.2);
    },
  };
}

/** Debrum de prata nas bordas e na barra das abas da casaca. */
function tailTrims(ctx: HeroContext, skirt: Skirt, silver: THREE.Material): THREE.Object3D[] {
  const rows = skirt.points.length;
  const cols = skirt.points[0]!.length;
  const at = (i: number, j: number) => ({ p: skirt.points[i]![j]!, n: skirt.normals[i]![j]!, w: skirt.weights[i]![j]! });
  return [
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, 0)), 0.014, 0.006, silver, "coat:edge"),
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, cols - 1)), 0.014, 0.006, silver, "coat:edge"),
    piping(ctx.bones, Array.from({ length: cols }, (_, j) => at(rows - 1, j)), 0.014, 0.006, silver, "coat:hem"),
  ];
}

export const CORVO: HeroRecipe = {
  parts: ["body_male.glb"],
  constellation: "corvo",
  eyeY: 1.699,
  shape: maleShape({ slim: 0.6, eyes: 0.12 }),
  surfaces: {
    MI_Superhero_Male: { roughness: 0.58, normalScale: 0.45 },
    MI_Hair_1: { ramp: [[0.15, "#0a0b14"], [0.4, "#2a2d45"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Male: "skin_male_light.jpg" },
  paint: {
    MI_Superhero_Male: facePainter(MALE_FACE, {
      shave: 0.85,
      glow: { rgb: "236,228,240", alpha: 0.32 },
      shadow: { rgb: "70,74,130", alpha: 0.3 },
      liner: { rgb: "16,16,30", alpha: 0.6, width: 0.0026, wing: 0.4 },
      lips: { rgb: "170,110,120", alpha: 0.4, tint: 0.3 },
    }),
    MI_Eyes: irisPainter({ light: "#eef1ff", mid: "#97a3dc", dark: "#3e4785", rim: "#121530" }),
  },
  dress: dressCorvo,
};
