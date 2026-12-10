import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { BuiltHero } from "../../art3d/game";
import type { HeroId } from "../data/heroes";
import { STATIC_HEROES, staticModelUrl, type HeroDetail, type StaticHeroModel } from "./staticHeroes";

/**
 * Heróis 3D do jogo: carrega os arquivos uma vez, monta cada herói numa fila (um por vez, com um
 * respiro entre eles para a tela não congelar) e guarda os montados para reaproveitar entre as cenas.
 * Montar um herói custa de 0,2 a 1 s; reaproveitar é de graça.
 *
 * Herói com modelo pronto (`STATIC_HEROES`) não é montado: o arquivo da versão pedida entra como
 * está, parado. Os outros só têm uma versão, servida para qualquer pedido.
 */

export interface HeroInstance {
  heroId: HeroId;
  detail: HeroDetail;
  hero: BuiltHero;
  mixer: THREE.AnimationMixer;
  busy: boolean;
  /** Quando foi devolvido (para descartar os mais antigos parados). */
  freedAt: number;
}

/** Quantos heróis montados podem ficar parados na memória. */
const MAX_IDLE = 5;
/** A animação de fundo da pose de estátua (respiração). */
const IDLE_CLIP = "Idle_Loop";

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const textureLoader = new THREE.TextureLoader();
const files = new Map<string, Promise<unknown>>();
/** O código dos heróis, num pedaço do bundle à parte (o tabuleiro abre sem esperar por ele). */
const art = () => import("../../art3d/game");

function load<T>(file: string, loader: (url: string) => Promise<T>): Promise<T> {
  let hit = files.get(file) as Promise<T> | undefined;
  if (!hit) {
    hit = art().then(({ modelUrl }) => loader(modelUrl(file)));
    // Falhou (sem rede): tenta de novo na próxima vez.
    hit.catch(() => files.delete(file));
    files.set(file, hit);
  }
  return hit;
}

const loadGltf = (file: string) => load<GLTF>(file, (url) => gltfLoader.loadAsync(url));
const loadTexture = (file: string) => load<THREE.Texture>(file, (url) => textureLoader.loadAsync(url));

function loadStatic(file: string): Promise<GLTF> {
  const key = `heroes/${file}`;
  let hit = files.get(key) as Promise<GLTF> | undefined;
  if (!hit) {
    hit = gltfLoader.loadAsync(staticModelUrl(file));
    hit.catch(() => files.delete(key));
    files.set(key, hit);
  }
  return hit;
}

/** Só heróis com modelo pronto têm duas versões; os outros respondem sempre com a única que têm. */
const detailFor = (heroId: HeroId, detail: HeroDetail): HeroDetail => (STATIC_HEROES[heroId] ? detail : "close");

const pool: HeroInstance[] = [];
let queue: Promise<unknown> = Promise.resolve();

/** Deixa o navegador desenhar um quadro antes do próximo trabalho pesado. */
const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** Modelo pronto: de pé no chão, centrado na casa e na altura combinada. Divide malha e textura com o arquivo. */
async function buildStatic(heroId: HeroId, model: StaticHeroModel, detail: HeroDetail): Promise<HeroInstance> {
  const gltf = await loadStatic(model[detail]);
  await breathe();
  const body = gltf.scene.clone();
  const box = new THREE.Box3().setFromObject(body);
  const scale = model.height / (box.max.y - box.min.y);
  body.scale.setScalar(scale);
  body.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
  const root = new THREE.Group();
  root.add(body);
  const hero: BuiltHero = { root, rig: root, height: model.height, update: () => {} };
  return { heroId, detail, hero, mixer: new THREE.AnimationMixer(root), busy: true, freedAt: 0 };
}

async function build(heroId: HeroId, detail: HeroDetail): Promise<HeroInstance> {
  const model = STATIC_HEROES[heroId];
  if (model) return buildStatic(heroId, model, detail);
  const { HERO_RECIPES, buildHero, retarget } = await art();
  const recipe = HERO_RECIPES[heroId];
  if (!recipe) throw new Error(`${heroId}: sem modelo pronto nem receita 3D`);
  const textureFiles = Object.values(recipe.textures ?? {});
  const [gltfs, textures, anims] = await Promise.all([
    Promise.all(recipe.parts.map(loadGltf)),
    Promise.all(textureFiles.map(loadTexture)),
    loadGltf("anims.glb"),
  ]);
  await breathe();
  const hero = buildHero(
    recipe,
    gltfs,
    Object.fromEntries(textureFiles.map((f, i) => [f, textures[i]!])),
  );
  const mixer = new THREE.AnimationMixer(hero.rig);
  const clip = anims.animations.find((a) => a.name === IDLE_CLIP);
  if (clip) mixer.clipAction(retarget(clip)).play();
  // Um passo já na pose, para o primeiro quadro não mostrar o T.
  mixer.update(0);
  hero.update(0, "pose");
  return { heroId, detail: "close", hero, mixer, busy: true, freedAt: 0 };
}

function takeFree(heroId: HeroId, detail: HeroDetail): HeroInstance | undefined {
  const free = pool.find((i) => i.heroId === heroId && i.detail === detail && !i.busy);
  if (free) free.busy = true;
  return free;
}

/** Um herói montado só para quem pediu (devolva com `releaseHero`). */
export function acquireHero(heroId: HeroId, wanted: HeroDetail = "close"): Promise<HeroInstance> {
  const detail = detailFor(heroId, wanted);
  const free = takeFree(heroId, detail);
  if (free) return Promise.resolve(free);
  // Na fila: se um aquecimento deste herói terminar antes, usa o dele.
  const job = queue.then(async () => {
    const ready = takeFree(heroId, detail);
    if (ready) return ready;
    const instance = await build(heroId, detail);
    pool.push(instance);
    await breathe();
    return instance;
  });
  queue = job.catch(() => undefined);
  return job;
}

export function releaseHero(instance: HeroInstance) {
  instance.busy = false;
  instance.freedAt = performance.now();
  instance.hero.root.removeFromParent();
  const idle = pool.filter((i) => !i.busy).sort((a, b) => a.freedAt - b.freedAt);
  for (const old of idle.slice(0, Math.max(0, idle.length - MAX_IDLE))) {
    pool.splice(pool.indexOf(old), 1);
    dispose(old.hero.root);
  }
}

/** Monta de antemão (sem mostrar) os heróis que logo vão aparecer. */
const warming = new Set<string>();

export function prewarmHeroes(ids: HeroId[], wanted: HeroDetail = "close") {
  for (const id of new Set(ids)) {
    const detail = detailFor(id, wanted);
    const key = `${id}:${detail}`;
    if (warming.has(key) || pool.some((i) => i.heroId === id && i.detail === detail)) continue;
    warming.add(key);
    void acquireHero(id, detail)
      .then(releaseHero, () => undefined)
      .finally(() => warming.delete(key));
  }
}

/**
 * Libera a memória de vídeo de um herói descartado. As geometrias e texturas compartilhadas com os
 * arquivos carregados só perdem a cópia na placa: voltam a subir se outro herói usar.
 */
function dispose(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const t of textures) t.dispose();
}
