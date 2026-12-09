import * as THREE from "three";
import { CASSIOPEIA_SHAPE, LASH_Y } from "./cassiopeiaShape";
import { darkLashes, facePainter, FEMALE_FACE, irisPainter } from "./faces";
import { BodyCloud, buildSkirt, paintGlowPanels, piping, shade, smooth, type Skirt, type SkirtLayout } from "./garments";
import { braid, dir, femaleHairline, HairMesh, tail } from "./hairStyles";
import type { HeroContext, HeroLook, HeroRecipe } from "./hero3d";
import { goldMaterial, surfaceMaterial } from "./looks";
import type { ArmGoal } from "./pose";
import { glowMaterial, starGeometry } from "./props";
import { all, between, shell, type Field } from "./shell";
import { buildShoe } from "./shoes";
import { attach, gripOffset, inPose, legsTogether } from "./stance";
import { lyre, taperedTube } from "./weapons";
import { starColor } from "../game/data/constellations";

/**
 * Lira, a Barda de Vega: cura cantando.
 *
 * - cabelo mel repartido ao meio, franja cortina e duas tranças grossas caindo na frente dos ombros,
 *   presas com laço rosa; coroa de flores rosa e creme num ramo de ouro; olhos azuis;
 * - camisa creme de decote largo com babado, corpete rosa de decote quadrado amarrado na frente;
 *   mangas bufantes rosa com faixa malva, mangas creme justas com laço no cotovelo e punho de babado;
 * - faixa malva na cintura com laço atrás e as pontas caindo sobre a saia;
 * - saia longa rosa com a pauta de ouro e as notas na barra e a Lira bordada em luz;
 * - Vega no broche, no meio do decote; brincos de nota musical;
 * - lira de madrepérola e ouro com cordas de luz e a constelação incrustada, apoiada no braço
 *   esquerdo, a direita dedilhando; notas de luz sobem do instrumento.
 */

const PINK = "#ec92b9";
const ROSE = "#c95f8f";
const MAUVE = "#8a4a6a";
const CREAM = "#fff2d8";
const GOLD = "#f2c25a";

/** O braço esquerdo apoia a lira: a mão segura o braço do instrumento, perto da caixa. */
const LYRE_ARM: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.22, 1.15, 0.19),
  pole: new THREE.Vector3(1, -0.6, -0.6),
  hand: { fingers: new THREE.Vector3(-0.45, 0.25, 0.85), palm: new THREE.Vector3(-0.8, 0.2, -0.5) },
  curl: 1.15,
  thumb: 0.6,
};

/** A mão direita sobre as cordas, dedos soltos, dedilhando. */
const PLUCK_ARM: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.03, 1.25, 0.31),
  pole: new THREE.Vector3(-0.6, -1, 0),
  hand: { fingers: new THREE.Vector3(0.95, -0.15, 0.25), palm: new THREE.Vector3(0.25, 0, -0.95) },
  curl: 0.45,
  thumb: 0.15,
};

export function dressLira(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];
  darkLashes(rig, LASH_Y, "#3a2208");

  const pink = surfaceMaterial({ color: PINK, roughness: 0.55, sheen: 0.8, sheenColor: "#ffd6ea" });
  const mauve = surfaceMaterial({ color: MAUVE, roughness: 0.5, sheen: 0.6, sheenColor: "#e8a0c8", side: THREE.DoubleSide });
  const cream = surfaceMaterial({ color: CREAM, roughness: 0.7, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide });
  const gold = goldMaterial(GOLD, 0.28);

  // ---------------------------------------------------------------- camisa e corpete
  const shirtBones = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "neck_01");
  const onShirt: Field = (_p, i) => body.weight(i, shirtBones) - 0.5;
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03");
  const onTorso: Field = (_p, i) => body.weight(i, torso) - 0.5;
  // Decote largo da camisa (mostra as clavículas) e quadrado do corpete.
  const scoop = (p: THREE.Vector3) => THREE.MathUtils.lerp(1.45, 1.405 + 0.25 * p.x * p.x, smooth(-0.02, 0.06, p.z));
  const square = (p: THREE.Vector3) => THREE.MathUtils.lerp(1.375, 1.33 + 0.1 * smooth(0.07, 0.095, Math.abs(p.x)), smooth(-0.03, 0.05, p.z));
  const inside = (p: THREE.Vector3) => 0.2 - Math.abs(p.x);
  objects.push(shell(body, all(onShirt, (p) => scoop(p) - p.y, (p) => p.y - 1.22, inside), cream, { offset: 0.005 }, "chemise"));
  objects.push(shell(body, all(onShirt, (p) => scoop(p) - p.y, (p) => p.y - (scoop(p) - 0.013), inside), cream, { offset: 0.009 }, "chemise:frill"));
  const WAIST: [number, number] = [1.066, 1.1];
  objects.push(shell(body, all(onTorso, (p) => square(p) - p.y, (p) => p.y - WAIST[0]), pink, { offset: 0.009 }, "bodice"));
  objects.push(shell(body, all(onTorso, (p) => square(p) - p.y, (p) => p.y - (square(p) - 0.014)), mauve, { offset: 0.013 }, "bodice:trim"));
  objects.push(shell(body, all(onTorso, between(...WAIST)), mauve, { offset: 0.016 }, "sash"));
  // Fita de veludo no pescoço, de onde pende Vega.
  objects.push(shell(body, all(between(1.478, 1.497), (p) => 0.09 - Math.hypot(p.x, p.z + 0.048)), mauve, { offset: 0.005 }, "choker"));

  // Mangas: bufante rosa no ombro (estufa mais em cima que embaixo), creme justa até o punho.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.3);
  const PUFF: [number, number] = [0.13, 0.3];
  objects.push(
    shell(body, arm(...PUFF), pink, {
      offset: (p) => {
        const t = (Math.abs(p.x) - PUFF[0]) / (PUFF[1] - PUFF[0]);
        return 0.006 + 0.026 * Math.sin(Math.PI * THREE.MathUtils.clamp(t, 0, 1)) ** 0.7 * (0.35 + 0.65 * smooth(1.37, 1.43, p.y));
      },
    }, "sleeve:puff"),
  );
  objects.push(shell(body, arm(0.288, 0.304), mauve, { offset: 0.014 }, "sleeve:band"));
  objects.push(shell(body, arm(0.3, 0.6), cream, { offset: 0.005 }, "sleeve"));
  objects.push(shell(body, arm(0.385, 0.4), mauve, { offset: 0.011 }, "sleeve:ribbon"));
  objects.push(shell(body, arm(0.575, 0.628), cream, { offset: (p) => 0.006 + 0.016 * smooth(0.575, 0.628, Math.abs(p.x)) }, "sleeve:cuff"));

  // Meias creme e sapatilhas rosa.
  const legs = body.bones("thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r");
  const stockings = shell(body, all((_p, i) => body.weight(i, legs) - 0.5, between(0.06, 0.9)), cream, { offset: 0.003 }, "stockings");
  objects.push(stockings);
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.035, ease: 0.008, top: 0.09, material: pink, trim: mauve, capFrom: 0.78 }));

  // ---------------------------------------------------------------- saia
  const skirt = buildSkirt(new BodyCloud([body.mesh.geometry, stockings.geometry]), bones, {
    name: "skirt",
    top: WAIST[0] + 0.004,
    hem: 0.065,
    hemLift: 0.03,
    flare: 0.24,
    folds: 0.06,
    ease: 0.016,
    legRoom: 0.08,
    smoothing: 8,
    material: (layout) => staffCloth(layout, c),
  });
  objects.push(...skirt.meshes, ...sashTails(ctx, skirt, mauve));

  // ---------------------------------------------------------------- cabelo
  const cloud = new BodyCloud([body.mesh.geometry, ...objects.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.name.startsWith("bodice")).map((o) => o.geometry)]);
  const hair = new HairMesh(body, bones, { color: "#c8903e", light: "#f3cf7e", shade: "#7a4c18", sheen: "#ffe3a0" });
  const tieAt = (s: number) => dir(s * 1.95, 1.72);
  hair.cap(femaleHairline, (phi, beta) => 0.004 + 0.004 * smooth(femaleHairline(phi), femaleHairline(phi) - 0.4, beta));
  const pull = (from: THREE.Vector3, s: number, k: number, lift: number) => {
    const tie = tieAt(s);
    if (from.angleTo(tie) < 0.25) return;
    hair.strand(hair.scalpPath(from, tie, (t) => lift + 0.005 * Math.sin(t * Math.PI), 10), { width: 0.042, thick: 0.014, tone: 0.25 * Math.sin(k * 2.3), root: 0.9, taper: 0.85, tip: 0.5, samples: 32, ring: 10 });
  };
  // Da linha do cabelo (testa, lados e nuca) para a trança do seu lado, atrás da orelha.
  const COUNT = 56;
  for (let k = 0; k < COUNT; k++) {
    const phi = -Math.PI + ((k + 0.5) / COUNT) * Math.PI * 2;
    pull(dir(phi, femaleHairline(phi) - 0.04), phi >= 0 ? 1 : -1, k, 0.006);
  }
  // Repartido ao meio, da testa por cima da cabeça até a nuca: uma camada por cima da primeira.
  const PART = 22;
  for (let k = 0; k < PART; k++) {
    const theta = THREE.MathUtils.lerp(-1.02, 1.45, k / (PART - 1));
    for (const s of [-1, 1]) {
      const from = theta < 0 ? dir(0, -theta) : dir(Math.PI, theta);
      from.x += s * 0.03;
      pull(from.normalize(), s, k * 2 + s, 0.011);
    }
  }
  // Franja cortina: do repartido para as têmporas, caindo até as maçãs do rosto.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const u = k / 6;
      const a = hair.on(s * (0.03 + 0.06 * u), 0.62 + 0.12 * u, 0.012);
      const b = hair.on(s * (0.38 + 0.12 * u), 1.12 + 0.04 * u, 0.018);
      const c1 = hair.on(s * (0.9 + 0.08 * u), 1.45, 0.016);
      const d = c1.clone().add(new THREE.Vector3(s * 0.003, -0.045 - 0.025 * u, 0.008));
      hair.strand([a, b, c1, d], { width: 0.03, thick: 0.011, tone: 0.15 + 0.05 * (k % 3), taper: 0.5, samples: 30, ring: 10 });
    }
  }
  // As tranças: do nó atrás da orelha, por cima do ombro, caindo na frente do peito.
  const braidEnds: THREE.Vector3[] = [];
  const braidTangents: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    const tie = hair.on(s * 1.95, 1.7, 0.012);
    const on = (x: number, y: number, out: number) => new THREE.Vector3(s * x, y, cloud.front(s * x, y, 0.025, 0.015) + out);
    const path = [
      tie,
      tie.clone().add(new THREE.Vector3(s * 0.012, -0.05, -0.006)),
      new THREE.Vector3(s * 0.1, 1.475, 0.0),
      on(0.118, 1.4, 0.024),
      on(0.122, 1.3, 0.024),
      on(0.118, 1.2, 0.022),
      on(0.112, 1.1, 0.024),
    ];
    braid(hair, path, { width: 0.05, lobes: 36, thick: 0.022, taper: 0.3 });
    const curve = new THREE.CatmullRomCurve3(path, false, "centripetal");
    const end = curve.getPointAt(1);
    const tangent = curve.getTangentAt(0.999);
    braidEnds.push(end);
    braidTangents.push(tangent);
    // Pontinha solta abaixo do laço.
    tail(hair, [end, end.clone().addScaledVector(tangent, 0.035), end.clone().addScaledVector(tangent, 0.075).add(new THREE.Vector3(0, 0, 0.006))], { count: 7, spread: 0.012, flare: 1.4, width: 0.03, thick: 0.01, seed: s > 0 ? 4 : 8, wave: 0.006 });
  }
  objects.push(hair.mesh());
  for (const o of objects) rig.add(o);

  // Laços e anéis nas pontas das tranças.
  braidEnds.forEach((end, k) => {
    const g = ribbonBow(mauve, gold, 0.03);
    g.position.copy(end).add(new THREE.Vector3(0, 0, 0.012));
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), braidTangents[k]!);
    attach(ctx, g, "spine_03");
  });

  // ---------------------------------------------------------------- coroa de flores
  attach(ctx, flowerCrown(hair, gold), "Head");

  // ---------------------------------------------------------------- broche de Vega e laço da faixa
  const vegaStar = c.stars.find((s) => s.name === "Vega")!;
  const brooch = new THREE.Group();
  brooch.add(new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0035, 10, 32), gold));
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.018, 32), surfaceMaterial({ color: "#2a3a7a", roughness: 0.3 }));
  plate.position.z = -0.001;
  brooch.add(plate);
  const vega = new THREE.Mesh(starGeometry(0.03, 0.036, 0.005, 0.16), glowMaterial(new THREE.Color(starColor(vegaStar.bv)), 3.2));
  vega.position.z = 0.003;
  brooch.add(vega);
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.007, 16, 10), surfaceMaterial({ color: "#ffd0e4", roughness: 0.15 }));
  drop.position.set(0, -0.03, 0.002);
  drop.scale.set(1, 1.3, 1);
  brooch.add(drop);
  // Pende da fita do pescoço, acima do decote (a lira não tapa).
  const by = 1.458;
  brooch.scale.setScalar(0.85);
  brooch.position.set(0, by, cloud.front(0, by, 0.02, 0.012) + 0.007);
  brooch.rotation.x = -0.3;
  attach(ctx, brooch, "neck_01");

  const backBow = ribbonBow(mauve, gold, 0.085);
  const bowY = (WAIST[0] + WAIST[1]) / 2;
  backBow.position.set(0, bowY, new BodyCloud([body.mesh.geometry]).back(0, bowY, 0.04, 0.02) - 0.024);
  backBow.rotation.y = Math.PI;
  attach(ctx, backBow, "pelvis");

  // Brincos: notinha de ouro.
  for (const s of [-1, 1]) {
    const earring = new THREE.Group();
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.012, 6), gold);
    chain.position.y = -0.006;
    earring.add(chain);
    const note = new THREE.Mesh(noteGeometry(1, 0.4), gold);
    note.position.set(-0.004, -0.032, 0);
    earring.add(note);
    earring.position.set(s * 0.074, 1.606, -0.012);
    earring.rotation.y = s * 1.2;
    attach(ctx, earring, "Head");
  }

  // ---------------------------------------------------------------- lira
  const instrument = lyre(c, {
    box: new THREE.MeshPhysicalMaterial({ color: "#fbeee6", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.15, iridescence: 0.8, iridescenceIOR: 1.35 }),
    rim: gold,
    horn: gold,
    string: glowMaterial("#ffd9ec", 2.8),
    inlay: gold,
  });
  const strings = instrument.userData.strings as THREE.Mesh[];
  const LYRE_SCALE = 1.22;
  instrument.scale.setScalar(LYRE_SCALE);
  // A mão segura o braço esquerdo da lira perto da caixa; o instrumento inclina para fora.
  const GRIP_LOCAL = new THREE.Vector3(0.1, 0.17, 0);
  const lyreUp = new THREE.Vector3(0.32, 0.94, -0.08).normalize();
  const lyreFace = new THREE.Vector3(-0.32, 0, 0.95);
  inPose(ctx, [LYRE_ARM, PLUCK_ARM], () => {
    const z = lyreFace.clone().addScaledVector(lyreUp, -lyreFace.dot(lyreUp)).normalize();
    const x = new THREE.Vector3().crossVectors(lyreUp, z);
    instrument.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, lyreUp, z));
    const grip = poser.where("hand_l").add(gripOffset(LYRE_ARM));
    instrument.position.copy(grip).sub(GRIP_LOCAL.clone().multiplyScalar(LYRE_SCALE).applyQuaternion(instrument.quaternion));
    attach(ctx, instrument, "hand_l");
  });

  // Notas de luz que sobem da lira.
  const noteMats = [glowMaterial("#ffc4df", 2.6), glowMaterial("#fff2d8", 2.6), glowMaterial("#ffd27a", 2.4)];
  const notes = Array.from({ length: 7 }, (_, k) => {
    const m = new THREE.Mesh(noteGeometry(k % 3 === 1 ? 2 : 1, 1.3), noteMats[k % 3]!);
    root.add(m);
    return m;
  });
  const source = new THREE.Vector3();

  const stand = legsTogether(poser, 0.09);
  const pluck: ArmGoal = { ...PLUCK_ARM, wrist: PLUCK_ARM.wrist.clone() };
  return {
    update(time, mode) {
      stand();
      const playing = mode === "pose";
      if (playing) {
        poser.arm(LYRE_ARM, 1);
        pluck.wrist.copy(PLUCK_ARM.wrist).add(new THREE.Vector3(0.012 * Math.sin(time * 2.4), 0.01 * Math.sin(time * 4.8), 0));
        poser.arm(pluck, 1);
        poser.turn("Head", new THREE.Vector3(0, 1, 0), 0.12);
        poser.turn("Head", new THREE.Vector3(1, 0, 0), -0.03);
        poser.turn("Head", new THREE.Vector3(0, 0, 1), -0.09);
      } else {
        poser.grip("l", 1.15, 0.6);
      }
      // As cordas vibram quando a onda do dedilhado passa por elas.
      strings.forEach((s, k) => {
        const phase = (((time * 1.1 - k * 0.07) % 1) + 1) % 1;
        const amp = playing ? 0.0016 * Math.exp(-phase * 5) : 0;
        s.position.copy(s.userData.rest as THREE.Vector3);
        s.position.x += amp * Math.sin(time * 90 + k * 1.7);
      });
      const show = mode !== "free";
      rig.updateMatrixWorld(true);
      root.worldToLocal(instrument.localToWorld(source.set(0, 0.2, 0.03)));
      notes.forEach((n, k) => {
        n.visible = show;
        if (!show) return;
        const t = (((time * 0.22 + k / notes.length) % 1) + 1) % 1;
        const a = k * 2.4 + t * 2.2;
        const r = 0.06 + 0.28 * t;
        n.position.set(source.x + Math.cos(a) * r - 0.06 * t, source.y + 0.75 * t, source.z + Math.sin(a) * r * 0.6 + 0.05);
        n.scale.setScalar(smooth(0, 0.12, t) * (1 - smooth(0.75, 1, t)));
        n.rotation.set(0, Math.sin(time * 1.3 + k) * 0.6, Math.sin(time * 2 + k) * 0.25);
      });
    },
  };
}

// ------------------------------------------------------------------ peças

/** Nota musical de luz: colcheia (1) ou duas colcheias ligadas (2). Cabeça na origem, haste para cima. */
function noteGeometry(kind: 1 | 2, scale: number): THREE.BufferGeometry {
  const shapes: THREE.Shape[] = [];
  const head = (x: number, y: number) => {
    const s = new THREE.Shape();
    s.absellipse(x, y, 0.012, 0.0085, 0, Math.PI * 2, false, 0.4);
    shapes.push(s);
  };
  const stem = (x: number, y0: number, y1: number) => {
    const s = new THREE.Shape();
    s.moveTo(x + 0.0085, y0);
    s.lineTo(x + 0.0115, y0);
    s.lineTo(x + 0.0115, y1);
    s.lineTo(x + 0.0085, y1);
    s.closePath();
    shapes.push(s);
  };
  if (kind === 1) {
    head(0, 0);
    stem(0, 0.002, 0.052);
    const flag = new THREE.Shape();
    flag.moveTo(0.0085, 0.052);
    flag.bezierCurveTo(0.012, 0.04, 0.03, 0.036, 0.026, 0.014);
    flag.bezierCurveTo(0.024, 0.026, 0.016, 0.032, 0.0115, 0.034);
    flag.closePath();
    shapes.push(flag);
  } else {
    head(0, 0);
    head(0.032, 0.008);
    stem(0, 0.002, 0.05);
    stem(0.032, 0.01, 0.058);
    const beam = new THREE.Shape();
    beam.moveTo(0.0085, 0.05);
    beam.lineTo(0.0435, 0.058);
    beam.lineTo(0.0435, 0.049);
    beam.lineTo(0.0085, 0.041);
    beam.closePath();
    shapes.push(beam);
  }
  const g = new THREE.ExtrudeGeometry(shapes, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.001, bevelSegments: 2, curveSegments: 12 });
  g.translate(0, 0, -0.0015);
  g.scale(scale, scale, scale);
  return g;
}

/** Laço de fita: duas alças, o nó e duas pontas; aponta para +z, as pontas para −y. */
function ribbonBow(material: THREE.Material, knot: THREE.Material, size: number): THREE.Group {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.42, size * 0.13, 8, 24), material);
    loop.scale.set(1, 0.62, 0.45);
    loop.position.set(s * size * 0.42, 0.04 * size, 0);
    loop.rotation.z = s * 0.25;
    g.add(loop);
    const end = taperedTube(
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * size * 0.2, -size * 0.45, size * 0.05), new THREE.Vector3(s * size * 0.32, -size * 0.95, 0)],
      (t) => size * (0.13 - 0.05 * t),
      material,
      16,
      6,
    );
    end.scale.set(1, 1, 0.35);
    g.add(end);
  }
  const center = new THREE.Mesh(new THREE.SphereGeometry(size * 0.17, 12, 8), knot);
  center.scale.set(1, 1.1, 0.7);
  g.add(center);
  return g;
}

/** As pontas do laço de trás, deitadas na saia (seguem a saia ao andar). */
function sashTails(ctx: HeroContext, skirt: Skirt, material: THREE.Material): THREE.Object3D[] {
  const rows = skirt.points.length;
  const cols = skirt.points[0]!.length;
  const mid = (cols - 1) / 2;
  const at = (i: number, j: number) => {
    const j0 = Math.floor(j);
    const f = j - j0;
    const lerp = <T extends THREE.Vector3>(a: T, b: T) => a.clone().lerp(b, f);
    const p = lerp(skirt.points[i]![j0]!, skirt.points[i]![j0 + 1]!);
    const n = lerp(skirt.normals[i]![j0]!, skirt.normals[i]![j0 + 1]!).normalize();
    return { p: p.addScaledVector(n, 0.004), n, w: skirt.weights[i]![f < 0.5 ? j0 : j0 + 1]! };
  };
  return [-1, 1].map((s, k) => {
    const end = Math.round(rows * (0.42 - 0.07 * k));
    const path = Array.from({ length: end }, (_, i) => at(i, mid + s * (0.4 + 2.2 * (i / end) ** 1.3)));
    return piping(ctx.bones, path, 0.042, 0.004, material, "sash:tail");
  });
}

/** Ramo de ouro em volta da cabeça com flores rosa e creme na frente e folhinhas de ouro. */
function flowerCrown(hair: HairMesh, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const beta = (phi: number) => 0.74 + 0.42 * (1 - Math.cos(phi)) * 0.5;
  const LIFT = 0.024;
  const ring = Array.from({ length: 48 }, (_, k) => {
    const phi = -Math.PI + (k / 48) * Math.PI * 2;
    return hair.on(phi, beta(phi), LIFT);
  });
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 160, 0.0028, 6, true), gold));
  const center = hair.skull.center;
  const petals = [
    surfaceMaterial({ color: "#f59ac2", roughness: 0.5, sheen: 1, sheenColor: "#ffe0ee", side: THREE.DoubleSide }),
    surfaceMaterial({ color: CREAM, roughness: 0.5, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide }),
    surfaceMaterial({ color: "#d4689a", roughness: 0.5, sheen: 1, sheenColor: "#ffc8e0", side: THREE.DoubleSide }),
  ];
  const FLOWERS = [-1.45, -1.0, -0.55, -0.2, 0.2, 0.55, 1.0, 1.45];
  FLOWERS.forEach((phi, k) => {
    const size = 0.028 - 0.005 * (Math.abs(phi) / 1.45);
    const p = hair.on(phi, beta(phi), LIFT + 0.004);
    const flower = blossom(size, petals[k % 3]!, gold);
    flower.position.copy(p);
    flower.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.clone().sub(center).normalize());
    flower.rotateZ(k * 0.7);
    g.add(flower);
  });
  // Folhas entre as flores (e no resto do ramo).
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.quadraticCurveTo(0.006, 0.01, 0, 0.022);
  leaf.quadraticCurveTo(-0.006, 0.01, 0, 0);
  const leafGeometry = new THREE.ShapeGeometry(leaf, 8);
  for (let k = 0; k < 26; k++) {
    const phi = -Math.PI + ((k + 0.5) / 26) * Math.PI * 2;
    const p = hair.on(phi, beta(phi), LIFT);
    const out = p.clone().sub(center).normalize();
    const along = hair.on(phi + 0.05, beta(phi + 0.05), LIFT).sub(p).normalize();
    const m = new THREE.Mesh(leafGeometry, gold);
    m.position.copy(p);
    const side = new THREE.Vector3().crossVectors(out, along).normalize();
    const tip = along.clone().multiplyScalar(0.6).addScaledVector(side, k % 2 ? 0.8 : -0.8).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(tip, out), tip, out));
    g.add(m);
  }
  return g;
}

/** Florzinha de cinco pétalas em concha, com o miolo de ouro; olha para +z. */
function blossom(size: number, petal: THREE.Material, gold: THREE.Material): THREE.Group {
  const shape = new THREE.Shape();
  const N = 100;
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const r = size * (0.3 + 0.7 * Math.abs(Math.cos(2.5 * a)) ** 0.6);
    if (k === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: size * 0.06, bevelEnabled: true, bevelThickness: size * 0.04, bevelSize: size * 0.04, bevelSegments: 2 });
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i)) / size;
    pos.setZ(i, pos.getZ(i) + size * 0.35 * r * r);
  }
  geometry.computeVertexNormals();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geometry, petal));
  const heart = new THREE.Mesh(new THREE.SphereGeometry(size * 0.22, 12, 8), gold);
  heart.position.z = size * 0.08;
  g.add(heart);
  return g;
}

/** Saia rosa: a Lira bordada em luz na frente e a pauta de ouro com notas perto da barra. */
function staffCloth(layout: SkirtLayout, c: HeroContext["constellation"]): THREE.Material {
  const { map, emissiveMap } = paintGlowPanels(layout, c, PINK, CREAM, { at: [0.2, 0.8], v: 0.5, width: 0.2 });
  const el = map.image as HTMLCanvasElement;
  const g = el.getContext("2d")!;
  const W = el.width;
  const H = el.height;
  // Barra creme com a pauta.
  g.fillStyle = shade(CREAM, -0.02);
  g.fillRect(0, H * 0.83, W, H * 0.12);
  g.fillStyle = MAUVE;
  g.fillRect(0, H * 0.82, W, H * 0.012);
  g.fillRect(0, H * 0.95, W, H * 0.05);
  g.strokeStyle = "#c99a3a";
  g.lineWidth = 3;
  const lines = [0.852, 0.869, 0.886, 0.903, 0.92];
  for (const y of lines) {
    g.beginPath();
    g.moveTo(0, y * H);
    g.lineTo(W, y * H);
    g.stroke();
  }
  // Notas na pauta, do tamanho certo em volta da saia.
  const around = layout.around(0.08);
  const count = Math.max(16, Math.round(around / 0.07));
  const step = W / count;
  const gap = (lines[1]! - lines[0]!) * H;
  g.fillStyle = ROSE;
  g.strokeStyle = ROSE;
  g.lineWidth = 4;
  for (let k = 0; k < count; k++) {
    const x = k * step + step * 0.5;
    const y = H * lines[4]! - ((k * 5) % 9) * gap * 0.5;
    g.save();
    g.translate(x, y);
    g.rotate(-0.4);
    g.beginPath();
    g.ellipse(0, 0, gap * 0.62, gap * 0.44, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.moveTo(x + gap * 0.55, y);
    g.lineTo(x + gap * 0.55, y - gap * 3.2);
    if (k % 2) g.quadraticCurveTo(x + gap * 1.6, y - gap * 2.2, x + gap * 1.2, y - gap * 1.2);
    g.stroke();
  }
  map.needsUpdate = true;
  const m = surfaceMaterial({ map, roughness: 0.55, sheen: 0.8, sheenColor: "#ffd6ea", side: THREE.DoubleSide });
  m.emissiveMap = emissiveMap;
  m.emissive = new THREE.Color("#ffffff");
  m.emissiveIntensity = 2;
  return m;
}

export const LIRA: HeroRecipe = {
  parts: ["body_female.glb"],
  constellation: "lira",
  eyeY: 1.656,
  shape: CASSIOPEIA_SHAPE,
  surfaces: {
    MI_Superhero_Female: { roughness: 0.55, normalScale: 0.45 },
    MI_Hair_2: { ramp: [[0.17, "#6b4316"], [0.38, "#c08a3e"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Female: "skin_female_light.jpg" },
  paint: {
    MI_Superhero_Female: facePainter(FEMALE_FACE, {
      glow: { rgb: "255,226,222", alpha: 0.4 },
      shadow: { rgb: "214,110,160", alpha: 0.26 },
      liner: { rgb: "50,24,20", alpha: 0.75, width: 0.0042, wing: 0.35 },
      lips: { rgb: "222,92,132", alpha: 0.8, tint: 0.45 },
      blush: { rgb: "245,120,150", alpha: 0.3 },
    }),
    MI_Eyes: irisPainter({ light: "#e3f2ff", mid: "#5a9be0", dark: "#1f4a8a", rim: "#0d1f3d" }),
  },
  dress: dressLira,
};
