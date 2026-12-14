import { useEffect, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { disposeModel, freeDecodedAfterUpload, sharedModels } from "./sharedModels";
import { staticModelUrl } from "./staticHeroes";

/**
 * Peças do corpo do Dragão feitas no Meshy (reduzidas por `scripts/reduce-enemy.mjs`): a corcova, que o
 * jogo dobra para seguir o caminho do corpo em cada casa, e a ponta da cauda. Normalizadas ao carregar:
 * a corcova vai de x = −L/2 a +L/2 com a base em y = 0; a cauda sai da origem para +x.
 */
export interface PartModel {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Comprimento no chão (eixo x) depois de normalizar. */
  span: number;
}

export interface SerpentModels {
  hump: PartModel;
  tail: PartModel;
}

/** Ajuste de cada arquivo: giro em y para o vão ficar em x, e qual ponta da cauda sai do chão. */
export const PART_FILES = {
  hump: { url: staticModelUrl("dragao-corcova.glb"), turn: 0 },
  tail: { url: staticModelUrl("dragao-cauda.glb"), turn: 0, flip: false },
};

/** Tinta sobre a textura: o tone mapping e a luz azulada do tabuleiro lavam o roxo. */
const PART_TINT = "#9a6cff";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/**
 * Cópia com todos os atributos em float: o arquivo reduzido vem quantizado (inteiros normalizados), e
 * dobrar ou mover a peça poria valores fora de [−1, 1], que o atributo cortaria.
 */
function toFloat(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  if (source.index) out.setIndex(source.index.clone());
  for (const [name, attr] of Object.entries(source.attributes)) {
    const size = attr.itemSize;
    const data = new Float32Array(attr.count * size);
    const get = [attr.getX, attr.getY, attr.getZ, attr.getW];
    for (let i = 0; i < attr.count; i++) for (let k = 0; k < size; k++) data[i * size + k] = get[k]!.call(attr, i);
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  return out;
}

async function loadPart(url: string, turn: number, kind: "hump" | "tail", flip = false): Promise<PartModel> {
  const { scene } = await loader.loadAsync(url);
  // As texturas vão para o material copiado abaixo: a imagem fecha quando ele subir para a placa.
  freeDecodedAfterUpload(scene);
  scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh | undefined;
  scene.traverse((o) => {
    if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`sem malha em ${url}`);
  const geometry = toFloat(mesh.geometry).applyMatrix4(mesh.matrixWorld);
  if (turn) geometry.rotateY(turn);
  if (flip) geometry.rotateY(Math.PI);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  if (kind === "hump") {
    const c = box.getCenter(new THREE.Vector3());
    geometry.translate(-c.x, -box.min.y, -c.z);
  } else {
    // A ponta que sai do chão fica na origem: a borda de x mínimo, no meio em z.
    const c = box.getCenter(new THREE.Vector3());
    geometry.translate(-box.min.x, -box.min.y, -c.z);
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const material = (Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material).clone();
  material.side = THREE.DoubleSide;
  // O Meshy entrega metal 1: no ambiente de estúdio do tabuleiro, a escama roxa reflete branco e desbota.
  if (material instanceof THREE.MeshStandardMaterial) {
    material.metalness = 0.15;
    material.roughness = 0.55;
    material.envMapIntensity = 0.25;
    material.color.set(PART_TINT);
  }
  return { geometry, material, span: size.x };
}

/**
 * As duas peças, divididas por todas as partes do corpo em cena. Antes ficavam para sempre depois da
 * primeira luta com o Dragão (12 MB de imagem decodificada, 16 MB na placa de vídeo); agora a imagem
 * fecha depois de subir, e as peças saem da placa quando o corpo sai de cena.
 */
const parts = sharedModels<SerpentModels>({
  load: () =>
    Promise.all([
      loadPart(PART_FILES.hump.url, PART_FILES.hump.turn, "hump"),
      loadPart(PART_FILES.tail.url, PART_FILES.tail.turn, "tail", PART_FILES.tail.flip),
    ]).then(([hump, tail]) => ({ hump, tail })),
  dispose: ({ hump, tail }) => {
    for (const part of [hump, tail]) disposeModel(new THREE.Mesh(part.geometry, part.material), true);
  },
});

export function useSerpentModels(): SerpentModels | null {
  const [models, setModels] = useState<SerpentModels | null>(null);
  useEffect(() => {
    const shared = parts.retain("dragao");
    let live = true;
    shared.value
      .then((m) => live && setModels(m))
      .catch((e) => console.warn("corpo do Dragão sem modelo:", e));
    return () => {
      live = false;
      parts.release(shared);
    };
  }, []);
  return models;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Dobra a corcova pelo caminho no chão (curva de Bézier de `from` a `to` passando por `mid`): o x do
 * modelo corre pelo caminho, o z vai para o lado e o y para cima. `lean` (radianos) deita o arco para o
 * lado: de frente para a câmera, um arco em pé vira um traço.
 */
export function bendHump(model: PartModel, from: THREE.Vector3, mid: THREE.Vector3, to: THREE.Vector3, lean: number, thick = 1, sink = 0.03): THREE.BufferGeometry {
  const at = (u: number) =>
    new THREE.Vector3()
      .addScaledVector(from, (1 - u) * (1 - u))
      .addScaledVector(mid, 2 * u * (1 - u))
      .addScaledVector(to, u * u);
  const tangentAt = (u: number) =>
    new THREE.Vector3()
      .addScaledVector(mid.clone().sub(from), 2 * (1 - u))
      .addScaledVector(to.clone().sub(mid), 2 * u)
      .setY(0)
      .normalize();
  let length = 0;
  for (let i = 0; i < 16; i++) length += at(i / 16).distanceTo(at((i + 1) / 16));
  const s = length / model.span;
  const half = model.span / 2;
  const out = model.geometry.clone();
  const pos = out.getAttribute("position") as THREE.BufferAttribute;
  const nor = out.getAttribute("normal") as THREE.BufferAttribute | undefined;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const cos = Math.cos(lean);
  const sin = Math.sin(lean);
  for (let i = 0; i < pos.count; i++) {
    const u = THREE.MathUtils.clamp((pos.getX(i) + half) / model.span, 0, 1);
    const base = at(u);
    const T = tangentAt(u);
    const side = new THREE.Vector3().crossVectors(T, UP);
    const U = UP.clone().multiplyScalar(cos).addScaledVector(side, sin);
    const S = side.multiplyScalar(cos).addScaledVector(UP, -sin);
    p.copy(base)
      .addScaledVector(S, pos.getZ(i) * s * thick)
      .addScaledVector(U, pos.getY(i) * s);
    p.y -= sink;
    pos.setXYZ(i, p.x, p.y, p.z);
    if (nor) {
      n.set(0, 0, 0).addScaledVector(T, nor.getX(i)).addScaledVector(U, nor.getY(i)).addScaledVector(S, nor.getZ(i)).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
  }
  pos.needsUpdate = true;
  if (nor) nor.needsUpdate = true;
  out.computeBoundingSphere();
  return out;
}
