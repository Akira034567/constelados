import * as THREE from "three";
import { buildHair } from "./hair";
import { BodyCloud, buildSkirt, paintGlowPanels, piping, pinned, smooth, type Bones, type Skirt, type Weights } from "./garments";
import { goldMaterial, surfaceMaterial } from "./looks";
import type { HeroContext, HeroLook, HeroRecipe, Painter } from "./hero3d";
import type { ArmGoal } from "./pose";
import { diamondGeometry, gem, glowMaterial, lightConstellation, orbit, pauldron, staff, starGeometry, tiara } from "./props";
import { all, between, shell, type Field } from "./shell";
import { CASSIOPEIA_SHAPE, LASH_Y } from "./cassiopeiaShape";
import { buildShoe } from "./shoes";
import { BodyProfile, buildSleeve } from "./sleeve";

/**
 * Cassiopeia, a rainha: o visual da imagem de referência sobre o corpo do artista.
 *
 * - cabelo lavanda longo e ondulado, olhos violeta, maquiagem violeta;
 * - tiara de ouro com luas crescentes e o W de luz flutuando acima;
 * - corpete tomara que caia violeta com debrum de ouro e a estrela no peito; gargantilha;
 * - ombreiras de ouro dobradas e mangas largas lavanda caindo dos ombros; braços violeta com punhos
 *   de ouro;
 * - cinto de ouro com fivela em losango; sobressaia violeta aberta na frente, forro e saia de baixo
 *   lavanda, o W bordado em luz nos painéis e estrelas de ouro nas pontas;
 * - botas altas violeta com joelheiras de ouro;
 * - cajado com a lua e a estrela na mão direita, e a constelação flutuando sobre a palma esquerda.
 */

const PURPLE = "#5420ad";
/**
 * Cinto largo (m) da cintura ao alto do quadril: o corpete desce até ele e as saias começam por baixo
 * dele, então o tronco não parece curto e o cinto fica inteiro à vista.
 */
const BELT: [number, number] = [1.093, 1.138];
const SKIRT_TOP = BELT[0] + 0.006;
const LAVENDER = "#b29ce6";
const GOLD = "#f4c04e";

/** A pose da referência, no espaço do personagem (m). */
const STAFF_HAND: ArmGoal = {
  side: "r",
  wrist: new THREE.Vector3(-0.34, 1.05, 0.14),
  pole: new THREE.Vector3(-0.5, -0.4, -1),
  hand: { fingers: new THREE.Vector3(0.2, 0, 1), palm: new THREE.Vector3(1, 0, -0.2) },
  curl: 1.35,
  thumb: 0.9,
};

const OPEN_HAND: ArmGoal = {
  side: "l",
  wrist: new THREE.Vector3(0.43, 1.2, 0.17),
  pole: new THREE.Vector3(0.3, -1, -0.5),
  hand: { fingers: new THREE.Vector3(1, 0.2, 0.55), palm: new THREE.Vector3(0, 1, 0) },
  curl: 0.22,
};

export function dressCassiopeia(ctx: HeroContext): HeroLook {
  const { body, bones, poser, rig, root, constellation: c } = ctx;
  const objects: THREE.Object3D[] = [];

  const purple = surfaceMaterial({ color: PURPLE, roughness: 0.46, sheen: 0.35, sheenColor: "#9d6cf5" });
  const lavender = surfaceMaterial({ color: "#a48ce0", roughness: 0.6, sheen: 0.55, sheenColor: "#efe8ff", side: THREE.DoubleSide });
  const gold = goldMaterial(GOLD, 0.27);
  darkLashes(rig);

  // ---------------------------------------------------------------- peças justas
  const torso = body.bones("pelvis", "spine_01", "spine_02", "spine_03", "thigh_l", "thigh_r");
  const onTorso: Field = (_p, i) => body.weight(i, torso) - 0.5;
  // Decote coração alto: cobre o busto, sobe um pouco sobre cada lado e afunda de leve no meio;
  // atrás é reto.
  const neckline = (p: THREE.Vector3) => {
    const ax = Math.abs(p.x);
    const front = 1.362 + 0.012 * Math.exp(-(((ax - 0.08) / 0.045) ** 2)) - 0.03 * Math.exp(-((p.x / 0.028) ** 2));
    return THREE.MathUtils.lerp(1.33, front, smooth(-0.04, 0.05, p.z));
  };
  const top: Field = (p) => neckline(p) - p.y;
  objects.push(shell(body, all(onTorso, top, (p) => p.y - 1.06), purple, { offset: 0.007 }, "bodice"));
  objects.push(shell(body, all(onTorso, top, (p) => p.y - (neckline(p) - 0.016)), gold, { offset: 0.012 }, "bodice:trim"));
  objects.push(shell(body, all(onTorso, between(...BELT)), gold, { offset: 0.017 }, "belt"));
  // Gargantilha.
  objects.push(shell(body, all(between(1.49, 1.514), (p) => 0.09 - Math.hypot(p.x, p.z + 0.048)), gold, { offset: 0.005 }, "choker"));

  // Braços (em repouso estão em ±x): violeta do ombro ao punho, punho de ouro. O alto fica sob a
  // ombreira e a manga larga.
  const arm = (from: number, to: number): Field => all(between(from, to, (p) => Math.abs(p.x)), (p) => p.y - 1.3);
  objects.push(shell(body, arm(0.186, 0.644), purple, { offset: 0.007 }, "glove"));
  objects.push(shell(body, arm(0.612, 0.647), gold, { offset: 0.012 }, "glove:cuff"));

  // Botas até acima do joelho, abrindo um pouco no cano; biqueira e sola de ouro.
  const bootTop = 0.7;
  const boots = shell(body, between(0.06, bootTop), purple, { offset: (p) => 0.0065 + 0.008 * smooth(0.55, bootTop, p.y) }, "boots");
  const bootTrim = shell(body, between(bootTop - 0.026, bootTop), gold, { offset: 0.019 }, "boots:top");
  objects.push(boots, bootTrim);
  for (const side of ["l", "r"] as const) objects.push(buildShoe(body, side, { toe: 0.045, ease: 0.009, top: 0.1, material: purple, trim: gold, capFrom: 0.72 }));

  // ---------------------------------------------------------------- saias
  // As saias vestem justo: medem o corpo já com as botas (o cano de ouro não fura o tecido).
  const legs = [body.mesh.geometry, boots.geometry, bootTrim.geometry];
  const cloud = new BodyCloud([body.mesh.geometry]);
  const under = buildSkirt(new BodyCloud(legs), bones, {
    name: "underskirt",
    top: SKIRT_TOP,
    hem: 0.36,
    hemLift: 0.44,
    flare: 0.08,
    folds: 0.035,
    legRoom: 0.035,
    material: () => surfaceMaterial({ color: LAVENDER, roughness: 0.55, sheen: 1, sheenColor: "#ffffff", side: THREE.DoubleSide }),
  });
  objects.push(...under.meshes);
  const over = buildSkirt(new BodyCloud([...legs, under.geometry]), bones, {
    name: "overskirt",
    top: SKIRT_TOP,
    hem: 0.03,
    flare: 0.15,
    folds: 0.055,
    slit: [0.06, 0.95],
    ease: 0.008,
    hipAt: under.hip,
    material: (layout) => {
      const { map, emissiveMap } = paintGlowPanels(layout, c, PURPLE, "#d9b8ff", { at: [0.1, 0.9], v: 0.3, width: 0.2 });
      const m = surfaceMaterial({ map, roughness: 0.48, sheen: 0.4, sheenColor: "#9d6cf5" });
      m.emissiveMap = emissiveMap;
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 2.4;
      return m;
    },
    lining: surfaceMaterial({ color: "#b9a3ee", roughness: 0.55, sheen: 1, sheenColor: "#ffffff", side: THREE.BackSide }),
  });
  objects.push(...over.meshes);
  objects.push(...skirtTrims(bones, over, gold));

  // ---------------------------------------------------------------- cabelo
  objects.push(
    buildHair(body, new BodyCloud([body.mesh.geometry, under.geometry, over.geometry]), {
      color: "#a891de",
      light: "#d9cff6",
      shade: "#6a55a6",
      ends: [0.6, 0.84],
      spread: 0.42,
    }),
  );
  for (const o of objects) rig.add(o);

  // ---------------------------------------------------------------- mangas largas
  // A cauda das mangas não entra no corpo nem nas saias (os braços ficam de fora da silhueta).
  const armBones = body.bones(...body.mesh.skeleton.bones.map((b) => b.name).filter((n) => /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(n)));
  const v = new THREE.Vector3();
  const profile = new BodyProfile((visit) => {
    const count = body.mesh.geometry.attributes.position!.count;
    for (let i = 0; i < count; i++) {
      if (body.weight(i, armBones) > 0.3) continue;
      body.p(i, v);
      if (v.y < 1.45) visit(v.x, v.y, v.z);
    }
    for (const g of [under.geometry, over.geometry]) {
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) visit(pos.getX(i), pos.getY(i), pos.getZ(i));
    }
  });
  const sleeves = (["l", "r"] as const).map((side) =>
    buildSleeve(
      { side, from: 0.06, to: 0.25, r0: 0.066, r1: 0.125, arc: [-2.6, 2.3], tail: 0.45, flare: 0.09, material: lavender, trim: gold, body: profile },
      poser,
      ctx.bone(`upperarm_${side}`),
      root,
    ),
  );
  for (const sleeve of sleeves) root.add(...sleeve.objects);

  // ---------------------------------------------------------------- adereços presos aos ossos
  const attach = (object: THREE.Object3D, bone: string) => {
    rig.add(object);
    rig.updateMatrixWorld(true);
    ctx.bone(bone).attach(object);
  };
  // Estrela de luz no peito.
  const chest = new THREE.Mesh(starGeometry(0.085, 0.125, 0.014, 0.18), glowMaterial("#f6eeff", 2.2));
  chest.position.set(0, 1.292, 0.134);
  attach(chest, "spine_03");
  // Pingente da gargantilha.
  const pendant = new THREE.Group();
  const setting = new THREE.Mesh(diamondGeometry(0.024, 0.012, 0.03, 0.004), gold);
  pendant.add(setting);
  const pendantGem = gem(0.012, 0.022);
  pendantGem.position.set(0, -0.006, 0.004);
  pendant.add(pendantGem);
  pendant.position.set(0, 1.49, cloud.front(0, 1.495) + 0.014);
  pendant.rotation.x = -0.25;
  attach(pendant, "neck_01");
  // Fivela do cinto.
  const buckle = new THREE.Group();
  buckle.add(new THREE.Mesh(diamondGeometry(0.1, 0.04, 0.11, 0.007), gold));
  const buckleGem = gem(0.04, 0.062);
  buckleGem.position.set(0, -0.012, 0.007);
  buckle.add(buckleGem);
  const beltMid = (BELT[0] + BELT[1]) / 2;
  buckle.position.set(0, beltMid, cloud.front(0, beltMid, 0.03) + 0.021);
  attach(buckle, "pelvis");
  // Joelheiras.
  for (const s of ["l", "r"] as const) {
    const knee = poser.at(`calf_${s}`);
    const guard = new THREE.Group();
    guard.add(new THREE.Mesh(diamondGeometry(0.088, 0.09, 0.065, 0.008), gold));
    const g = gem(0.028, 0.044);
    g.position.set(0, 0.008, 0.008);
    guard.add(g);
    guard.position.set(knee.x, knee.y + 0.035, cloud.front(knee.x, knee.y + 0.035) + 0.012);
    attach(guard, `calf_${s}`);
  }
  // Brincos: estrela de ouro pendurada.
  for (const s of [-1, 1]) {
    const earring = new THREE.Group();
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.016, 6), gold);
    chain.position.y = -0.008;
    earring.add(chain);
    const star = new THREE.Mesh(starGeometry(0.022, 0.032, 0.004), gold);
    star.position.y = -0.03;
    earring.add(star);
    earring.position.set(s * 0.074, 1.608, -0.012);
    earring.rotation.y = s * 1.2;
    attach(earring, "Head");
  }
  // Ombreiras: presas ao alto do braço, dobradas em volta do ombro.
  for (const [side, s] of [["l", 1], ["r", -1]] as const) {
    const pad = pauldron(s, gold);
    pad.position.copy(poser.at(`upperarm_${side}`));
    attach(pad, `upperarm_${side}`);
  }
  // Tiara com o W flutuando, no alto da testa (o cabelo é rente no alto da cabeça).
  const crown = tiara(c, { rx: 0.126, rz: 0.11, z: -0.004 });
  crown.position.set(0, 1.698, 0);
  crown.rotation.x = -0.1;
  attach(crown, "Head");
  const floatingW = crown.getObjectByName("floating-w")!;
  const floatingY = floatingW.position.y;

  // ---------------------------------------------------------------- adereços que seguem as mãos
  // O cajado fica de pé: segue a posição do punho, não a rotação (a mão já está virada para ele).
  const grip = (goal: ArmGoal) => {
    const f = goal.hand.fingers.clone().normalize();
    const p = goal.hand.palm.clone().addScaledVector(f, -goal.hand.palm.dot(f)).normalize();
    return f.multiplyScalar(0.068).addScaledVector(p, 0.026);
  };
  const staffOffset = grip(STAFF_HAND);
  const staffGrip = STAFF_HAND.wrist.clone().add(staffOffset);
  // Um pouco inclinado para fora: a lua fica ao lado da cabeça, sem tapar o W da tiara.
  const rod = staff(staffGrip.y - 0.005, 1.6 - staffGrip.y);
  rod.position.copy(staffGrip);
  rod.rotation.z = 0.07;
  root.add(rod);
  const staffOrbit = rod.getObjectByName("staff-orbit")!;

  const palmLight = new THREE.Group();
  const w = lightConstellation(c, 0.2, 1.1);
  w.position.set(0, 0.04, 0);
  palmLight.add(w);
  const swirl = orbit(0.12, 1.25, Math.PI * 1.5);
  swirl.position.y = 0.07;
  palmLight.add(swirl);
  root.add(palmLight);

  const handPos = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const palmOffset = OPEN_HAND.hand.fingers.clone().normalize().multiplyScalar(0.05);

  // Pernas mais juntas: as animações paradas abrem os pés bem além do quadril; o tornozelo vem para
  // perto da linha do centro (mantendo a altura), e o pé de trás chega um pouco para a frente (o
  // calcanhar não encosta na barra). No andar os pés já passam por baixo do quadril, e aí nada muda.
  const STANCE = 0.085;
  const STEP: [number, number] = [-0.2, 0.15];
  const ankle = new THREE.Vector3();
  const legsTogether = () => {
    for (const s of ["l", "r"] as const) {
      const sign = Math.sign(poser.at(`thigh_${s}`).x);
      const hipX = sign * poser.where(`thigh_${s}`).x;
      ankle.copy(poser.where(`foot_${s}`));
      const out = sign * ankle.x;
      const w = smooth(0.02, 0.05, out - hipX);
      if (w <= 0) continue;
      ankle.x = sign * THREE.MathUtils.lerp(out, Math.min(out, STANCE), w);
      ankle.z = THREE.MathUtils.lerp(ankle.z, THREE.MathUtils.clamp(ankle.z, ...STEP), w);
      poser.leg(s, ankle);
    }
  };

  return {
    update(time, mode) {
      legsTogether();
      // Braço do cajado sempre; a mão aberta só na pose (nas outras animações a mão esquerda é dela).
      poser.arm(STAFF_HAND, 1);
      if (mode === "pose") {
        poser.arm(OPEN_HAND, 1);
        // Queixo erguido e a cabeça um pouco inclinada, olhando para quem vê.
        poser.turn("neck_01", X, -0.05);
        poser.turn("Head", X, -0.12);
        poser.turn("Head", Z, 0.05);
      }
      // Cajado na mão.
      rod.position.copy(poser.where("hand_r")).add(staffOffset);
      rod.position.y = Math.max(rod.position.y, staffGrip.y - 0.03);
      staffOrbit.rotation.z = time * 0.6;
      // Constelação sobre a palma esquerda.
      handPos.copy(poser.where("hand_l"));
      palmLight.position.copy(handPos).add(palmOffset);
      palmLight.position.y += 0.07 + Math.sin(time * 1.6) * 0.008;
      palmLight.visible = mode === "pose" || mode === "spell";
      swirl.rotation.z = time * 0.9;
      for (const sleeve of sleeves) sleeve.update(time);
      floatingW.position.y = floatingY + Math.sin(time * 1.3) * 0.004;
    },
  };
}

/**
 * Cílios escuros e marcados, como na referência: a malha "Eyebrows" do pacote tem sobrancelhas e
 * cílios juntos, no mesmo material lavanda; os triângulos dos cílios vão para um segundo material.
 */
function darkLashes(rig: THREE.Object3D) {
  const mesh = rig.getObjectByName("Eyebrows") as THREE.SkinnedMesh | undefined;
  if (!mesh?.geometry.index) return;
  const g = mesh.geometry.clone();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const index = g.index!.array;
  const brow: number[] = [];
  const lash: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t]!, index[t + 1]!, index[t + 2]!];
    (tri.every((i) => pos.getY(i) < LASH_Y) ? lash : brow).push(...tri);
  }
  g.setIndex([...brow, ...lash]);
  g.clearGroups();
  g.addGroup(0, brow.length, 0);
  g.addGroup(brow.length, lash.length, 1);
  mesh.geometry = g;
  mesh.material = [mesh.material as THREE.Material, new THREE.MeshStandardMaterial({ color: "#24103a", roughness: 0.5 })];
}

/** Debrum de ouro nas bordas da abertura e na barra, e uma estrela de ouro em cada ponta. */
function skirtTrims(bones: Bones, skirt: Skirt, gold: THREE.Material): THREE.Object3D[] {
  const rows = skirt.points.length;
  const cols = skirt.points[0]!.length;
  const at = (i: number, j: number) => ({ p: skirt.points[i]![j]!, n: skirt.normals[i]![j]!, w: skirt.weights[i]![j]! });
  const left = Array.from({ length: rows }, (_, i) => at(i, 0));
  const right = Array.from({ length: rows }, (_, i) => at(i, cols - 1));
  const hem = Array.from({ length: cols }, (_, j) => at(rows - 1, j));
  const out: THREE.Object3D[] = [
    piping(bones, left, 0.026, 0.009, gold, "overskirt:edge"),
    piping(bones, right, 0.026, 0.009, gold, "overskirt:edge"),
    piping(bones, hem, 0.026, 0.009, gold, "overskirt:hem"),
  ];
  for (const corner of [left[rows - 1]!, right[rows - 1]!]) {
    const g = starGeometry(0.06, 0.08, 0.01);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), corner.n, new THREE.Vector3(0, 1, 0));
    // lookAt aponta −z para a normal; a estrela olha para +z: meia-volta.
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
    g.applyMatrix4(m);
    g.translate(corner.p.x + corner.n.x * 0.012, corner.p.y + 0.045, corner.p.z + corner.n.z * 0.012);
    out.push(pinned(bones, g, corner.w as Weights, gold, "overskirt:star"));
  }
  return out;
}

// ------------------------------------------------------------------ rosto

/** Mancha macia (elipse com borda esfumada). */
function blob(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rgb: string, alpha: number) {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, `rgba(${rgb},${alpha})`);
  grad.addColorStop(0.55, `rgba(${rgb},${alpha * 0.65})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Maquiagem da rainha na textura da pele: sombra violeta, delineado, boca rosada e blush. */
const makeup: Painter = (g, w, h) => {
  // A roupa de baixo pintada na pele do pacote (cinza) vira pele: nada dela aparece no decote ou na
  // fenda da saia.
  const image = g.getImageData(0, 0, w, h);
  const px = image.data;
  let r = 0;
  let gr = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 16) {
    const max = Math.max(px[i]!, px[i + 1]!, px[i + 2]!);
    const min = Math.min(px[i]!, px[i + 1]!, px[i + 2]!);
    if (max - min > 40) {
      r += px[i]!;
      gr += px[i + 1]!;
      b += px[i + 2]!;
      n++;
    }
  }
  r /= n;
  gr /= n;
  b /= n;
  // A borda da roupa (pixels meio cinza, meio pele) entra também: a máscara cresce 3 px.
  let mask = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    const i = k * 4;
    const max = Math.max(px[i]!, px[i + 1]!, px[i + 2]!);
    const min = Math.min(px[i]!, px[i + 1]!, px[i + 2]!);
    if (max - min < 24 && max > 90) mask[k] = 1;
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = mask.slice();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (!mask[k] && (mask[k - 1] || mask[k + 1] || mask[k - w] || mask[k + w])) next[k] = 1;
      }
    }
    mask = next;
  }
  for (let k = 0; k < w * h; k++) {
    if (!mask[k]) continue;
    px[k * 4] = r;
    px[k * 4 + 1] = gr;
    px[k * 4 + 2] = b;
  }
  g.putImageData(image, 0, 0);
  // Pele mais clara e rosada, como na referência.
  g.save();
  g.globalCompositeOperation = "screen";
  g.fillStyle = "rgba(255,214,206,0.42)";
  g.fillRect(0, 0, w, h);
  g.restore();
  const eyes: [number, number, number][] = [
    [0.1312, 0.175, -1],
    [0.238, 0.175, 1],
  ];
  for (const [u, v, s] of eyes) {
    blob(g, (u + s * 0.003) * w, (v - 0.012) * h, 0.031 * w, 0.017 * h, "150,88,226", 0.72);
    blob(g, (u + s * 0.024) * w, (v - 0.008) * h, 0.012 * w, 0.008 * h, "120,60,205", 0.55);
    // Delineado grosso com o gatinho para fora e para cima.
    g.strokeStyle = "rgba(30,11,52,0.92)";
    g.lineWidth = 0.0055 * w;
    g.lineCap = "round";
    g.beginPath();
    g.ellipse(u * w, (v + 0.002) * h, 0.021 * w, 0.0125 * h, 0, Math.PI + 0.12, Math.PI * 2 - 0.12);
    g.stroke();
    const end = s < 0 ? Math.PI + 0.12 : Math.PI * 2 - 0.12;
    const ex = u + 0.021 * Math.cos(end);
    const ey = v + 0.002 + 0.0125 * Math.sin(end);
    g.fillStyle = "rgba(30,11,52,0.92)";
    g.beginPath();
    g.moveTo(ex * w, (ey - 0.0035) * h);
    g.quadraticCurveTo((ex + s * 0.007) * w, (ey - 0.002) * h, (ex + s * 0.013) * w, (ey - 0.009) * h);
    g.quadraticCurveTo((ex + s * 0.006) * w, (ey + 0.001) * h, (ex - s * 0.002) * w, (ey + 0.002) * h);
    g.closePath();
    g.fill();
  }
  // Boca: só a cor muda (o desenho dos lábios fica).
  g.save();
  g.globalCompositeOperation = "color";
  blob(g, 0.1848 * w, 0.2638 * h, 0.032 * w, 0.0135 * h, "236,92,142", 0.95);
  g.restore();
  g.save();
  g.globalCompositeOperation = "multiply";
  blob(g, 0.1848 * w, 0.2638 * h, 0.028 * w, 0.0115 * h, "232,128,160", 0.5);
  // Covinhas do sorriso: um traço curto e leve subindo de cada canto.
  g.strokeStyle = "rgba(205,120,130,0.25)";
  g.lineWidth = 0.0022 * w;
  g.lineCap = "round";
  for (const s of [-1, 1]) {
    const cu = 0.1848 + s * 0.034;
    g.beginPath();
    g.moveTo(cu * w, 0.2635 * h);
    g.quadraticCurveTo((cu + s * 0.003) * w, 0.2628 * h, (cu + s * 0.0045) * w, 0.2598 * h);
    g.stroke();
  }
  g.restore();
  for (const u of [0.106, 0.263]) blob(g, u * w, 0.218 * h, 0.03 * w, 0.02 * h, "244,128,160", 0.2);
};

/** Íris violeta por cima da castanha. */
const violetIris: Painter = (g, w, h) => {
  const x = 0.498 * w;
  const y = 0.494 * h;
  const r = 0.106 * w;
  const grad = g.createRadialGradient(x, y + r * 0.2, r * 0.15, x, y, r);
  grad.addColorStop(0, "#e2c8ff");
  grad.addColorStop(0.4, "#a467f5");
  grad.addColorStop(0.85, "#5b25bd");
  grad.addColorStop(1, "#2a0c62");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#170a2e";
  g.beginPath();
  g.arc(x, y, r * 0.36, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(x - r * 0.32, y - r * 0.34, r * 0.17, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.7;
  g.beginPath();
  g.arc(x + r * 0.3, y + r * 0.32, r * 0.08, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
};

export const CASSIOPEIA: HeroRecipe = {
  parts: ["body_female.glb"],
  constellation: "cassiopeia",
  shape: CASSIOPEIA_SHAPE,
  surfaces: {
    // Pele lisa: metade do relevo do pacote (os músculos e vincos de super-heroína).
    MI_Superhero_Female: { roughness: 0.55, normalScale: 0.45 },
    // Sobrancelhas (mesma textura do cabelo do pacote): lavanda acinzentada.
    MI_Hair_2: { ramp: [[0.17, "#6c5a9a"], [0.38, "#b3a5dc"]], roughness: 0.6 },
    MI_Eyes: { roughness: 0.15 },
  },
  textures: { MI_Superhero_Female: "skin_female_light.jpg" },
  paint: { MI_Superhero_Female: makeup, MI_Eyes: violetIris },
  dress: dressCassiopeia,
};
