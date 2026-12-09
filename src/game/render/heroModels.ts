import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BuiltHero } from "../../art3d/game";
import type { HeroId } from "../data/heroes";

/**
 * Heróis 3D do jogo: carrega os arquivos uma vez, monta cada herói numa fila (um por vez, com um
 * respiro entre eles para a tela não congelar) e guarda os montados para reaproveitar entre as cenas.
 * Montar um herói custa de 0,2 a 1 s; reaproveitar é de graça.
 */

export interface HeroInstance {
  heroId: HeroId;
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

const gltfLoader = new GLTFLoader();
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

const pool: HeroInstance[] = [];
let queue: Promise<unknown> = Promise.resolve();

/** Deixa o navegador desenhar um quadro antes do próximo trabalho pesado. */
const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

async function build(heroId: HeroId): Promise<HeroInstance> {
  const { HERO_RECIPES, buildHero, retarget } = await art();
  const recipe = HERO_RECIPES[heroId];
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
  return { heroId, hero, mixer, busy: true, freedAt: 0 };
}

function takeFree(heroId: HeroId): HeroInstance | undefined {
  const free = pool.find((i) => i.heroId === heroId && !i.busy);
  if (free) free.busy = true;
  return free;
}

/** Um herói montado só para quem pediu (devolva com `releaseHero`). */
export function acquireHero(heroId: HeroId): Promise<HeroInstance> {
  const free = takeFree(heroId);
  if (free) return Promise.resolve(free);
  // Na fila: se um aquecimento deste herói terminar antes, usa o dele.
  const job = queue.then(async () => {
    const ready = takeFree(heroId);
    if (ready) return ready;
    const instance = await build(heroId);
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
const warming = new Set<HeroId>();

export function prewarmHeroes(ids: HeroId[]) {
  for (const id of new Set(ids)) {
    if (warming.has(id) || pool.some((i) => i.heroId === id)) continue;
    warming.add(id);
    void acquireHero(id)
      .then(releaseHero, () => undefined)
      .finally(() => warming.delete(id));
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
