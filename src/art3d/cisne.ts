import * as THREE from "three";
import { starColor } from "../game/data/constellations";
import { buildCape, trunkCloud } from "./cape";
import { CASSIOPEIA_SHAPE, LASH_Y } from "./cassiopeiaShape";
import { darkLashes, facePainter, FEMALE_FACE, irisPainter } from "./faces";
import { featherMaterial, featherMesh, featherRows, mergeFeathers, type FeatherColors, type FeatherPlacement } from "./feathers";
import { BodyCloud, buildSkirt, paintGlowPanels, piping, random, smooth, type Skirt } from "./garments";
import { bun, HairMesh, pulledBack } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import type { ArmGoal } from "./pose";
import { gem, glowMaterial } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, legsTogether } from "./stance";
import { taperedTube } from "./weapons";

/**
 * Cisne, a Cruz do Norte: voa pela Via Láctea de asas abertas.
 *
 * - grandes asas de cisne abertas nas costas (rêmiges, secundárias, coberteiras em fileiras), as
 *   pontas azul-gelo; com os braços abertos, o corpo e as asas desenham a cruz;
 * - cabelo prateado preso num coque alto, mechas soltas nas têmporas; diadema de prata com Albireo,
 *   a estrela dupla (ouro e azul), e asinhas de pena nas têmporas; olhos azul-gelo;
 * - mantelete de penas brancas nos ombros com gola de penas em pé;
 * - corpete branco de decote em V com debrum de prata, faixa azul-ardósia;
 * - mangas de tule azul-gelo com punhos de prata;
 * - vestido longo branco com o Cisne bordado em luz na frente e a barra de penas; sobressaia de tule
 *   aberta na frente;
 * - penas soltas caindo devagar em volta.
 */

const WHITE = "#f3f7ff";
const ICE = "#8fd3ff";
const SLATE = "#5a6f99";

/** Braços abertos e baixos, palmas para a frente: a bênção do vento. */
const OPEN_L: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.42, 1.04, 0.13),
  pole: new THREE.Vector3(0.5, -1, -0.5),
  hand: { fingers: new THREE.Vector3(1, -0.4, 0.14), palm: new THREE.Vector3(0, 0.35, 1) },
  curl: 0.22,
  thumb: 0,
};
const OPEN_R: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.42, 1.04, 0.13),
  pole: new THREE.Vector3(-0.5, -1, -0.5),
  hand: { fingers: new THREE.Vector3(-1, -0.4, 0.14), palm: new THREE.Vector3(0, 0.35, 1) },
  curl: 0.22,
  thumb: 0,
};

export function dressCisne(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, LASH_Y, "#3a4660");

  const white = surfaceMaterial({ color: WHITE, roughness: 0.55, sheen: 1, sheenColor: "#ffffff" });
  const slate = surfaceMaterial({ color: SLATE, roughness: 0.5, sheen: 0.6, sheenColor: "#b8d8ff" });
  const silver = goldMaterial("#dfe7f5", 0.22);
  const tulle = new THREE.MeshPhysicalMaterial({ color: "#a9dbff", roughness: 0.45, sheen: 1, sheenColor: new THREE.Color("#ffffff"), transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });

  // ---------------------------------------------------------------- corpete e mangas
  const upper = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "neck_01");
  const onUpper: Field = (_p, i) => body.weight(i, upper) - 0.5;
  const vee = (p: THREE.Vector3) => THREE.MathUtils.lerp(1.44, Math.min(1.46, 1.31 + 1.1 * Math.abs(p.x)), smooth(-0.01, 0.05, p.z));
  const narrow = (p: THREE.Vector3) => 0.19 - Math.abs(p.x);
  const WAIST: [number, number] = [1.07, 1.1];
  objects.push(shell(body, all(onUpper, (p) => vee(p) - p.y, (p) => p.y - WAIST[0], narrow), white, { offset: 0.008 }, "bodice"));
  objects.push(shell(body, all(onUpper, (p) => vee(p) - p.y, (p) => p.y - (vee(p) - 0.012), narrow), silver, { offset: 0.012 }, "bodice:trim"));
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  objects.push(shell(body, all((_p, i) => body.weight(i, torso) - 0.5, between(...WAIST)), slate, { offset: 0.015 }, "sash"));
  // Tule nos braços, punho de prata.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.3);
  objects.push(shell(body, arm(0.15, 0.61), tulle, { offset: 0.008 }, "sleeves"));
  objects.push(shell(body, arm(0.59, 0.625), silver, { offset: 0.011 }, "sleeves:cuff"));
  const legs = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r");
  const stockings = shell(body, all((_p, i) => body.weight(i, legs) - 0.5, between(0.06, 0.9)), white, { offset: 0.003 }, "stockings");
  objects.push(stockings);
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.035, ease: 0.008, top: 0.09, material: white, trim: silver, capFrom: 0.78 }));

  // ---------------------------------------------------------------- vestido, tule e penas da barra
  const skirt = buildSkirt(new BodyCloud([body.mesh.geometry, stockings.geometry]), bones, {
    name: "gown",
    top: WAIST[0] + 0.004,
    hem: 0.15,
    hemLift: 0.02,
    flare: 0.24,
    folds: 0.06,
    ease: 0.018,
    legRoom: 0.085,
    smoothing: 8,
    material: (layout) => {
      const { map, emissiveMap } = paintGlowPanels(layout, c, WHITE, "#6cbcff", { at: [0, 1], v: 0.56, width: 0.42 });
      // Degradê: branco no corpete, azul-gelo na barra.
      const el = map.image as HTMLCanvasElement;
      const g = el.getContext("2d")!;
      const fade = g.createLinearGradient(0, 0, 0, el.height);
      fade.addColorStop(0, "rgba(255,255,255,0)");
      fade.addColorStop(0.45, "rgba(214,236,255,0.6)");
      fade.addColorStop(1, "rgba(120,180,235,1)");
      g.globalCompositeOperation = "multiply";
      g.fillStyle = fade;
      g.fillRect(0, 0, el.width, el.height);
      g.globalCompositeOperation = "source-over";
      map.needsUpdate = true;
      const m = surfaceMaterial({ map, roughness: 0.55, sheen: 1, sheenColor: "#e8f4ff", side: THREE.DoubleSide });
      m.emissiveMap = emissiveMap;
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 3.4;
      return m;
    },
  });
  objects.push(...skirt.meshes);
  const veil = buildSkirt(new BodyCloud([body.mesh.geometry, skirt.geometry]), bones, {
    name: "veil",
    top: WAIST[0] + 0.004,
    hem: 0.26,
    hemLift: 0.12,
    flare: 0.13,
    folds: 0.07,
    slit: [0.32, 0.95],
    ease: 0.012,
    hipAt: skirt.hip,
    smoothing: 6,
    material: () => tulle,
  });
  objects.push(...veil.meshes, ...veilTrims(ctx, veil, silver));
  const rows = skirt.points.length;
  const featherWhite = (r: number): FeatherColors => ({ root: "#ffffff", tip: r % 2 ? "#dcefff" : "#eef7ff", edge: "#9fd4ff" });
  const hemFeathers = featherRows(
    { points: [skirt.points[rows - 2]!, skirt.points[rows - 1]!], normals: [skirt.normals[rows - 2]!, skirt.normals[rows - 1]!], weights: [skirt.weights[rows - 2]!, skirt.weights[rows - 1]!] },
    { every: 1, spacing: 0.05, length: 0.13, width: 0.055, lift: 0.004, colors: featherWhite, seed: 6 },
  );
  hemFeathers.forEach((f) => (f.at = f.at.clone().addScaledVector(f.down, -0.025)));

  // ---------------------------------------------------------------- mantelete de penas
  const mantle = buildCape(trunkCloud(body, [skirt.geometry]), body, bones, {
    name: "mantle",
    top: 1.515,
    hem: 1.3,
    hemLift: 0.04,
    arc: [Math.PI, Math.PI],
    flare: 0.05,
    folds: 0.02,
    ease: 0.02,
    clear: 0,
    material: () => surfaceMaterial({ color: WHITE, roughness: 0.6, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide }),
  });
  objects.push(...mantle.meshes);
  const mantleFeathers = featherRows(mantle, { every: 2, spacing: 0.032, length: 0.08, width: 0.036, lift: 0.004, colors: featherWhite, seed: 9 });
  const mrows = mantle.points.length;
  const mantleHem = featherRows(
    { points: [mantle.points[mrows - 2]!, mantle.points[mrows - 1]!], normals: [mantle.normals[mrows - 2]!, mantle.normals[mrows - 1]!], weights: [mantle.weights[mrows - 2]!, mantle.weights[mrows - 1]!] },
    { every: 1, spacing: 0.036, length: 0.1, width: 0.04, lift: 0.002, colors: () => ({ root: "#ffffff", tip: "#e6f4ff", edge: ICE }), seed: 12 },
  ).slice(0);
  mantleHem.forEach((f) => (f.at = f.at.clone().addScaledVector(f.down, -0.02)));
  // Gola de penas em pé, em volta do pescoço.
  const collar: FeatherPlacement[] = [];
  const top = mantle.points[0]!;
  for (let j = 0; j < top.length; j += 2) {
    const n = mantle.normals[0]![j]!;
    if (top[j]!.z > 0.02 && Math.abs(top[j]!.x) < 0.05) continue;
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, 0.45).normalize();
    collar.push({ at: top[j]!.clone().addScaledVector(n, 0.004), down: up, out: n, length: 0.07, width: 0.034, w: mantle.weights[0]![j]!, colors: { root: "#ffffff", tip: "#eef8ff", edge: ICE }, curl: -0.14 });
  }
  const plumage = featherMaterial({ sheen: "#d8eeff", roughness: 0.5 });
  objects.push(featherMesh(bones, [...hemFeathers, ...mantleFeathers, ...mantleHem, ...collar], plumage, "feathers"));

  // ---------------------------------------------------------------- cabelo
  const hair = new HairMesh(body, bones, { color: "#c2cce0", light: "#f6f9ff", shade: "#68759a", sheen: "#cfe6ff" });
  const tie = pulledBack(hair, { tie: [Math.PI, 0.6], width: 0.055, thick: 0.012, seed: 5 });
  const center = hair.skull.center;
  const outward = tie.clone().sub(center).normalize();
  bun(hair, tie.clone().addScaledVector(outward, 0.028), outward, 0.058, { width: 0.04, thick: 0.017, seed: 4 });
  // Mechas soltas nas têmporas, ondulando até o queixo.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const a = hair.on(s * (0.85 + 0.15 * k), 1.2 + 0.08 * k, 0.006);
      const b = hair.on(s * (1.05 + 0.12 * k), 1.55, 0.016);
      const ctrl = [a, b];
      for (let j = 1; j <= 4; j++) ctrl.push(b.clone().add(new THREE.Vector3(s * (0.008 + 0.008 * Math.sin(j * 1.7 + k)), -0.035 * j, 0.01 + 0.004 * j)));
      hair.strand(ctrl, { width: 0.022, thick: 0.009, tone: 0.2 + 0.1 * k, taper: 0.4, samples: 32, ring: 8 });
    }
  }
  objects.push(hair.mesh());
  for (const o of objects) rig.add(o);

  // ---------------------------------------------------------------- diadema com Albireo
  const diadem = new THREE.Group();
  const beta = (phi: number) => 0.98 + 0.32 * (1 - Math.cos(phi)) * 0.5;
  const ring = Array.from({ length: 48 }, (_, k) => {
    const phi = -Math.PI + (k / 48) * Math.PI * 2;
    return hair.on(phi, beta(phi), 0.016);
  });
  diadem.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 160, 0.0024, 6, true), silver));
  const front = hair.on(0, beta(0), 0.02);
  const normal = front.clone().sub(center).normalize();
  const setting = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0028, 8, 28), silver);
  frame.scale.set(1.5, 1, 1);
  setting.add(frame);
  const albireo = c.stars.find((s) => s.name === "Albireo")!;
  const gemA = gem(0.02, 0.028, starColor(albireo.bv));
  gemA.position.set(-0.013, 0, 0.003);
  setting.add(gemA);
  const gemB = gem(0.015, 0.021, "#5aa6ff");
  gemB.position.set(0.014, 0, 0.003);
  setting.add(gemB);
  const glowA = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), glowMaterial(starColor(albireo.bv), 4));
  glowA.position.copy(gemA.position).setZ(0.01);
  const glowB = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 10, 8), glowMaterial("#8cc4ff", 4));
  glowB.position.copy(gemB.position).setZ(0.009);
  setting.add(glowA, glowB);
  setting.position.copy(front);
  setting.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  diadem.add(setting);
  // Asinhas de pena nas têmporas, abrindo para trás e para cima.
  const temple: Omit<FeatherPlacement, "w">[] = [];
  for (const s of [-1, 1]) {
    const at = hair.on(s * 1.25, beta(s * 1.25), 0.02);
    const out = at.clone().sub(center).normalize();
    for (let k = 0; k < 4; k++) {
      const up = new THREE.Vector3(s * 0.15, 1, -0.6 - 0.35 * k).normalize();
      temple.push({ at: at.clone().add(new THREE.Vector3(0, 0, -0.006 * k)), down: up, out, length: 0.07 - 0.008 * k, width: 0.024, colors: { root: "#ffffff", tip: "#eef8ff", edge: ICE }, curl: -0.12 });
    }
  }
  diadem.add(new THREE.Mesh(mergeFeathers(temple), plumage));
  attach(ctx, diadem, "Head");

  // ---------------------------------------------------------------- asas
  const back = new BodyCloud([body.mesh.geometry, mantle.geometry]);
  const wings = ([1, -1] as const).map((s) => {
    const rootAt = new THREE.Vector3(s * 0.075, 1.37, back.back(s * 0.075, 1.37, 0.03, 0.03) - 0.01);
    const pivot = new THREE.Group();
    pivot.position.copy(rootAt);
    const wing = buildWing(s, plumage, white);
    pivot.add(wing);
    attach(ctx, pivot, "spine_03");
    return { pivot, rest: pivot.quaternion.clone(), s };
  });

  // ---------------------------------------------------------------- penas soltas caindo
  const drift = Array.from({ length: 5 }, (_, k) => {
    const m = new THREE.Mesh(mergeFeathers([{ at: new THREE.Vector3(), down: new THREE.Vector3(0, -1, 0), out: new THREE.Vector3(0, 0, 1), length: 0.075, width: 0.03, colors: { root: "#ffffff", tip: "#eef8ff", edge: ICE }, curl: 0.12 }]), plumage);
    m.userData.seed = k * 1.37;
    root.add(m);
    return m;
  });

  const stand = legsTogether(poser, 0.08);
  const q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  return {
    update(time, mode) {
      stand();
      if (mode === "pose") {
        poser.arm(OPEN_L, 1);
        poser.arm(OPEN_R, 1);
        poser.turn("Head", new THREE.Vector3(1, 0, 0), -0.07);
        poser.turn("Head", new THREE.Vector3(0, 1, 0), -0.08);
      }
      // As asas respiram: sobem um pouco e voltam, com um leve vaivém para trás.
      const beat = Math.sin(time * 1.3);
      for (const w of wings) {
        const sweep = new THREE.Vector3(w.s * 0.43, 0, 0.9).normalize();
        w.pivot.quaternion.copy(w.rest).multiply(q.setFromAxisAngle(sweep, w.s * 0.07 * beat)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, w.s * 0.05 * (beat - 0.3)));
      }
      const show = mode !== "free";
      drift.forEach((m, k) => {
        m.visible = show;
        if (!show) return;
        const seed = m.userData.seed as number;
        const t = (((time * 0.09 + k / drift.length) % 1) + 1) % 1;
        const side = k % 2 ? 1 : -1;
        m.position.set(side * (0.35 + 0.25 * Math.sin(seed * 3)) + 0.08 * Math.sin(time * 1.1 + seed), 1.9 - 1.75 * t, 0.15 + 0.2 * Math.cos(seed * 5) + 0.05 * Math.sin(time * 0.8 + seed));
        m.rotation.set(Math.sin(time * 1.4 + seed) * 0.7, time * 0.6 + seed, 0.9 + Math.sin(time * 1.9 + seed) * 0.6);
        m.scale.setScalar(smooth(0, 0.08, t) * (1 - smooth(0.88, 1, t)));
      });
    },
  };
}

/**
 * Uma asa de cisne aberta, com a raiz na origem (o pivô nas costas): a borda de ataque sobe para
 * fora e para trás até a "munheca" e desce até a ponta; as rêmiges pendem dela (primárias abrindo
 * em leque na mão, secundárias no antebraço, terciárias perto do corpo) e as coberteiras cobrem as
 * raízes, em fileiras, dos dois lados.
 */
function buildWing(s: 1 | -1, plumage: THREE.Material, white: THREE.Material): THREE.Group {
  const SWEEP = 0.45;
  // Base da asa no espaço do personagem: X para fora (e para trás), Y para cima, Z a face da frente.
  const X = new THREE.Vector3(s * Math.cos(SWEEP), 0, -Math.sin(SWEEP));
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(s * Math.sin(SWEEP), 0, Math.cos(SWEEP));
  const at = (x: number, y: number, z = 0) => X.clone().multiplyScalar(x).addScaledVector(Y, y).addScaledVector(Z, z);
  const dirIn = (x: number, y: number) => X.clone().multiplyScalar(x).addScaledVector(Y, y).normalize();
  const edge = new THREE.CatmullRomCurve3(
    [
      [0, 0],
      [0.14, 0.12],
      [0.32, 0.23],
      [0.5, 0.27],
      [0.64, 0.24],
      [0.79, 0.15],
      [0.94, 0.05],
    ].map(([x, y]) => new THREE.Vector3(x!, y!, 0)),
    false,
    "centripetal",
  );
  const E = (u: number) => edge.getPointAt(Math.min(1, Math.max(0, u)));
  const feathers: Omit<FeatherPlacement, "w">[] = [];
  const flight = (u: number, d: [number, number], length: number, width: number, colors: FeatherColors, z: number, curl = 0.1) => {
    const p = E(u);
    feathers.push({ at: at(p.x, p.y - 0.015, z), down: dirIn(...d), out: Z, length: length * (0.94 + 0.12 * rnd()), width, colors, curl, twist: (rnd() - 0.5) * 0.08 });
  };
  const tipBlue: FeatherColors = { root: "#ffffff", tip: "#9fd2ff", edge: "#5fb0f0" };
  const plain: FeatherColors = { root: "#ffffff", tip: "#e4f2ff", edge: "#a6d8ff" };
  const rnd = random(s > 0 ? 11 : 17);
  // Primárias, em leque: da munheca (quase para baixo) até a ponta (para fora).
  const P = 11;
  for (let k = 0; k < P; k++) {
    const t = k / (P - 1);
    const a = THREE.MathUtils.lerp(-1.25, -0.18, t);
    const len = 0.44 + 0.12 * Math.sin(Math.PI * (0.25 + 0.6 * t));
    flight(THREE.MathUtils.lerp(0.6, 0.99, t), [Math.cos(a), Math.sin(a)], len, 0.075, tipBlue, -0.004 * (k % 2) - 0.002 * t, 0.12);
  }
  // Secundárias: quase para baixo, um pouco para fora.
  const S = 13;
  for (let k = 0; k < S; k++) {
    const t = k / (S - 1);
    const a = THREE.MathUtils.lerp(-1.62, -1.32, t);
    flight(THREE.MathUtils.lerp(0.2, 0.6, t), [Math.cos(a), Math.sin(a)], 0.36 + 0.03 * t, 0.095, plain, -0.004 * (k % 2), 0.08);
  }
  // Terciárias, junto ao corpo, um pouco para dentro.
  for (let k = 0; k < 5; k++) {
    const t = k / 4;
    const a = THREE.MathUtils.lerp(-1.82, -1.66, t);
    flight(THREE.MathUtils.lerp(0.03, 0.2, t), [Math.cos(a), Math.sin(a)], 0.3 + 0.05 * t, 0.075, plain, -0.004 * (k % 2), 0.06);
  }
  // Coberteiras dos dois lados: fileiras cada vez menores, cada uma mais perto da borda e por cima.
  const coverts = [
    { drop: 0.06, length: 0.19, width: 0.06, spacing: 0.04, lift: 0.009 },
    { drop: 0.03, length: 0.12, width: 0.045, spacing: 0.032, lift: 0.016 },
    { drop: 0.008, length: 0.075, width: 0.034, spacing: 0.024, lift: 0.022 },
  ];
  const length = edge.getLength();
  for (const face of [1, -1]) {
    coverts.forEach((row, r) => {
      const n = Math.round((length * 0.97) / row.spacing);
      for (let k = 0; k <= n; k++) {
        const u = 0.02 + (0.95 * (k + (r % 2) * 0.5)) / n;
        if (u > 0.98) continue;
        const p = E(u);
        const tangent = edge.getTangentAt(Math.min(0.999, u));
        // Para baixo e um pouco para a ponta, como as penas de voo dali.
        const down = new THREE.Vector3(tangent.y, -tangent.x, 0).multiplyScalar(-1);
        if (down.y > 0) down.negate();
        down.x += 0.25 + 0.6 * smooth(0.55, 1, u);
        const d = dirIn(down.x, down.y);
        const scale = 1 - 0.3 * smooth(0.7, 1, u);
        feathers.push({
          at: at(p.x, p.y, 0).addScaledVector(d, row.drop).addScaledVector(Z, face * row.lift),
          down: d,
          out: Z.clone().multiplyScalar(face),
          length: row.length * scale * (0.9 + 0.2 * rnd()),
          width: row.width * scale,
          colors: r === 2 ? { root: "#ffffff", tip: "#ffffff", edge: "#e2f2ff" } : plain,
          curl: 0.06,
          twist: (rnd() - 0.5) * 0.14,
        });
      }
    });
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeFeathers(feathers), plumage));
  // O "braço" da asa: volume macio sob as penas pequenas da borda.
  const bone = Array.from({ length: 12 }, (_, k) => {
    const p = E(k / 11);
    return at(p.x, p.y - 0.01, 0);
  });
  g.add(taperedTube(bone, (t) => 0.026 - 0.02 * t, white, 60, 10));
  return g;
}

/** Debrum de prata nas bordas da abertura e na barra do tule. */
function veilTrims(ctx: HeroContext, veil: Skirt, silver: THREE.Material): THREE.Object3D[] {
  const rows = veil.points.length;
  const cols = veil.points[0]!.length;
  const at = (i: number, j: number) => ({ p: veil.points[i]![j]!, n: veil.normals[i]![j]!, w: veil.weights[i]![j]! });
  return [
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, 0)), 0.012, 0.004, silver, "veil:edge"),
    piping(ctx.bones, Array.from({ length: rows }, (_, i) => at(i, cols - 1)), 0.012, 0.004, silver, "veil:edge"),
    piping(ctx.bones, Array.from({ length: cols }, (_, j) => at(rows - 1, j)), 0.012, 0.004, silver, "veil:hem"),
  ];
}

export const CISNE: HeroRecipe = {
  parts: ["body_female.glb"],
  constellation: "cisne",
  eyeY: 1.656,
  shape: CASSIOPEIA_SHAPE,
  surfaces: {
    MI_Superhero_Female: { roughness: 0.55, normalScale: 0.45 },
    MI_Hair_2: { ramp: [[0.17, "#6f7890"], [0.38, "#c9d2e2"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Female: "skin_female_light.jpg" },
  paint: {
    MI_Superhero_Female: facePainter(FEMALE_FACE, {
      glow: { rgb: "236,240,255", alpha: 0.42 },
      shadow: { rgb: "120,170,230", alpha: 0.32 },
      liner: { rgb: "40,48,72", alpha: 0.7, width: 0.004, wing: 0.55 },
      lips: { rgb: "214,130,150", alpha: 0.6, tint: 0.35 },
      blush: { rgb: "230,160,190", alpha: 0.18 },
    }),
    MI_Eyes: irisPainter({ light: "#eaf8ff", mid: "#7cc4f0", dark: "#2a5f8f", rim: "#10263d" }),
  },
  dress: dressCisne,
};
