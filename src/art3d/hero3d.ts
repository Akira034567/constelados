import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CONSTELLATIONS, type Constellation } from "../game/data/constellations";
import { Bones, canvas } from "./garments";
import { surfaceMaterial, type Ramp } from "./looks";
import { Poser } from "./pose";
import { reshape, type BodyShape } from "./reshape";
import { BodyMesh } from "./shell";

/**
 * Herói 3D montado sobre o corpo de artista (Quaternius, CC0): o esqueleto, a anatomia e as
 * animações são dele; a aparência (pele, olhos, cabelo, roupa, adereços e pose) é de cada receita.
 */

/**
 * Onde está cada arquivo. Por padrão, em `public/models/quaternius/`. Um build que hospeda os
 * modelos em outro lugar (o artefato do Ateliê, que guarda os .glb como assets) passa
 * `VITE_MODEL_URLS`: um JSON de nome do arquivo → URL.
 */
const HOSTED: Record<string, string> = JSON.parse(import.meta.env.VITE_MODEL_URLS ?? "{}");

export const modelUrl = (file: string): string => HOSTED[file] ?? `${import.meta.env.BASE_URL}models/quaternius/${file}`;

/** Como pintar cada material de origem (pelo nome que o artista deu). */
export interface SurfaceSpec {
  /** Recolorir a textura pelo brilho. */
  ramp?: Ramp;
  /** Ou só tingir. */
  color?: THREE.ColorRepresentation;
  roughness?: number;
  /** Força do relevo do artista (1 = como veio). */
  normalScale?: number;
  /** Veludo: brilho macio nas bordas do tecido. */
  sheen?: number;
  sheenColor?: THREE.ColorRepresentation;
}

/** Pintura por cima de uma textura (maquiagem, íris), em pixels da imagem (u → x, v → y). */
export type Painter = (g: CanvasRenderingContext2D, width: number, height: number) => void;

/** O que a receita recebe para vestir o herói (tudo em repouso, na origem). */
export interface HeroContext {
  rig: THREE.Object3D;
  /** Grupo de fora: adereços que não seguem um osso (cajado, luz na mão). */
  root: THREE.Group;
  body: BodyMesh;
  bones: Bones;
  poser: Poser;
  constellation: Constellation;
  bone(name: string): THREE.Bone;
}

/** Como a animação está sendo usada: a pose de estátua, o feitiço, ou livre. */
export type HeroMode = "pose" | "spell" | "free";

export interface HeroLook {
  /** A cada quadro, depois do mixer. */
  update?(time: number, mode: HeroMode): void;
}

export interface HeroRecipe {
  /** Arquivos .glb; o primeiro é o corpo, que dá o esqueleto. */
  parts: string[];
  /** Altura dos olhos (m), para enquadrar o rosto e o busto. */
  eyeY?: number;
  constellation: string;
  surfaces: Record<string, SurfaceSpec>;
  /** Proporções e rosto do herói (o corpo do artista remodelado em repouso). */
  shape?: BodyShape;
  /** Textura que substitui a de um material (arquivo). */
  textures?: Record<string, string>;
  paint?: Record<string, Painter>;
  dress?: (ctx: HeroContext) => HeroLook;
}

// ------------------------------------------------------------------ montagem

function bonesByName(root: THREE.Object3D): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) map.set(o.name, o as THREE.Bone);
  });
  return map;
}

function painted(source: THREE.Texture, painter: Painter): THREE.Texture {
  const image = source.image as CanvasImageSource & { width: number; height: number };
  const [el, g] = canvas(image.width, image.height);
  g.drawImage(image, 0, 0);
  painter(g, el.width, el.height);
  const tex = new THREE.CanvasTexture(el);
  tex.flipY = source.flipY;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = source.wrapS;
  tex.wrapT = source.wrapT;
  tex.anisotropy = 8;
  return tex;
}

export interface BuiltHero {
  root: THREE.Group;
  /** Objeto com o esqueleto, alvo do AnimationMixer. */
  rig: THREE.Object3D;
  height: number;
  update(time: number, mode: HeroMode): void;
}

/**
 * Junta as peças num só esqueleto, pinta e veste. `textures` são as imagens já carregadas das
 * `recipe.textures`, pelo nome do arquivo.
 */
export function buildHero(recipe: HeroRecipe, gltfs: GLTF[], textures: Record<string, THREE.Texture> = {}): BuiltHero {
  const rig = cloneSkinned(gltfs[0]!.scene);
  const bones = bonesByName(rig);
  // O corpo é a maior malha do primeiro arquivo (os outros são olhos e sobrancelhas).
  let body: THREE.SkinnedMesh | undefined;
  rig.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!body || m.geometry.attributes.position!.count > body.geometry.attributes.position!.count)) body = m;
  });
  if (!body) throw new Error("o primeiro arquivo precisa ter o corpo");
  for (const gltf of gltfs.slice(1)) {
    const part = cloneSkinned(gltf.scene);
    const meshes: THREE.SkinnedMesh[] = [];
    part.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
    });
    for (const mesh of meshes) {
      // Mesmo esqueleto, mesmos nomes: religa a peça aos ossos do corpo.
      const skeleton = new THREE.Skeleton(
        mesh.skeleton.bones.map((b) => bones.get(b.name) ?? b),
        mesh.skeleton.boneInverses,
      );
      rig.add(mesh);
      mesh.bind(skeleton, mesh.bindMatrix);
    }
  }
  if (recipe.shape) reshape(rig, body, recipe.shape);
  rig.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig);

  rig.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const source = mesh.material as THREE.MeshStandardMaterial;
    const spec = recipe.surfaces[source.name] ?? {};
    const file = recipe.textures?.[source.name];
    let map = (file && textures[file]) || source.map;
    if (map && file) {
      map.flipY = false;
      map.colorSpace = THREE.SRGBColorSpace;
    }
    const painter = recipe.paint?.[source.name];
    if (map && painter) map = painted(map, painter);
    mesh.material = surfaceMaterial({
      color: spec.color ?? "#ffffff",
      ramp: spec.ramp,
      map,
      normalMap: source.normalMap,
      roughness: spec.roughness ?? 0.7,
      sheen: spec.sheen ?? 0,
      sheenColor: spec.sheenColor ?? "#ffffff",
    });
    if (spec.normalScale !== undefined) (mesh.material as THREE.MeshPhysicalMaterial).normalScale.setScalar(spec.normalScale);
    mesh.frustumCulled = false;
  });

  const root = new THREE.Group();
  root.add(rig);
  const poser = new Poser(rig, bones);
  const look =
    recipe.dress?.({
      rig,
      root,
      body: new BodyMesh(body),
      bones: new Bones(body),
      poser,
      constellation: CONSTELLATIONS[recipe.constellation]!,
      bone(name) {
        const bone = bones.get(name);
        if (!bone) throw new Error(`osso ${name} não existe`);
        return bone;
      },
    }) ?? {};
  return {
    root,
    rig,
    height: box.max.y - box.min.y,
    update: (time, mode) => look.update?.(time, mode),
  };
}

// ------------------------------------------------------------------ animação

/**
 * Só as rotações dos ossos: as animações vêm de um manequim com proporções um pouco diferentes, e
 * as translações dele deformariam o corpo.
 */
export function retarget(clip: THREE.AnimationClip): THREE.AnimationClip {
  const tracks = clip.tracks.filter((t) => t.name.endsWith(".quaternion"));
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
