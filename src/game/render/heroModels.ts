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
  /** O arquivo de modelo pronto de onde saiu: divide malha e textura com ele. */
  source?: StaticFile;
  /** A placa de vídeo para a qual foi montado (veja `resetHeroModels`). */
  generation: number;
}

/**
 * Quantos heróis montados podem ficar parados na memória, por versão. Parado ainda ocupa a placa de
 * vídeo: a versão de perto tem a cor em 2048² e o relevo e o metal em 1024² (~32 MB de textura), a do
 * tabuleiro, a cor em 1024² e os outros dois em 512² (~8 MB).
 * O tabuleiro guarda o time inteiro (o início e a luta trocam os mesmos cinco); de perto, só o
 * suficiente para o próximo herói da invocação já estar pronto.
 */
const MAX_IDLE: Record<HeroDetail, number> = { close: 2, board: 6 };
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

/** Como um arquivo de modelo pronto é lido. */
export type StaticLoad = (url: string) => Promise<GLTF>;
export const plainStaticLoad: StaticLoad = (url) => gltfLoader.loadAsync(url);
let staticLoad: Promise<StaticLoad> = Promise.resolve(plainStaticLoad);

/**
 * Troca como os próximos arquivos de modelo pronto são lidos; sem argumento, volta ao normal. Usado
 * pelo protótipo de texturas comprimidas (`compressedTextures.ts`), que pode pedir para esperar.
 */
export function setStaticLoader(next?: Promise<StaticLoad>) {
  staticLoad = next ?? Promise.resolve(plainStaticLoad);
}

/**
 * Cada placa de vídeo é uma geração. O navegador pode tirar o WebGL da página, e o canvas novo
 * começa outra (`resetHeroModels`): o que foi carregado para a anterior não volta a ser usado.
 */
let generation = 0;

/**
 * Um arquivo de modelo pronto carregado e quantos heróis montados (ou sendo montados) o usam. Antes o
 * arquivo ficava na memória para sempre: cada herói visto somava ~60 MB (as imagens decodificadas e a
 * malha), e umas poucas invocações de 10 esgotavam a memória do celular, que derrubava o WebGL da página.
 *
 * A conta é do arquivo carregado, não do nome: depois de `resetHeroModels`, o mesmo nome volta a ser
 * carregado do zero, e soltar um herói da geração anterior não pode descartar o arquivo da nova.
 */
interface StaticFile {
  file: string;
  gltf: Promise<GLTF>;
  users: number;
}

/** Os arquivos carregados para a placa de vídeo atual. */
const statics = new Map<string, StaticFile>();

function retainStatic(file: string): StaticFile {
  let entry = statics.get(file);
  if (!entry) {
    const gltf = staticLoad.then((read) => read(staticModelUrl(file))).then((loaded) => {
      freeDecodedAfterUpload(loaded.scene);
      return loaded;
    });
    const created: StaticFile = { file, gltf, users: 0 };
    // Falhou (sem rede): o próximo pedido tenta de novo.
    gltf.catch(() => statics.get(file) === created && statics.delete(file));
    statics.set(file, created);
    entry = created;
  }
  entry.users++;
  return entry;
}

/** O último herói do arquivo foi descartado: o arquivo sai da placa e da memória. */
function releaseStatic(entry: StaticFile) {
  entry.users--;
  if (entry.users > 0) return;
  if (statics.get(entry.file) === entry) statics.delete(entry.file);
  entry.gltf.then(
    (gltf) => dispose(gltf.scene, true),
    () => undefined,
  );
}

/** Só heróis com modelo pronto têm duas versões; os outros respondem sempre com a única que têm. */
const detailFor = (heroId: HeroId, detail: HeroDetail): HeroDetail => (STATIC_HEROES[heroId] ? detail : "close");

const pool: HeroInstance[] = [];
let queue: Promise<unknown> = Promise.resolve();

/** Deixa o navegador desenhar um quadro antes do próximo trabalho pesado. */
const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** Modelo pronto: de pé no chão, centrado na casa e na altura combinada. Divide malha e textura com o arquivo. */
async function buildStatic(heroId: HeroId, model: StaticHeroModel, detail: HeroDetail): Promise<HeroInstance> {
  const born = generation;
  // Conta antes de carregar: o arquivo não pode ser descartado no meio da montagem.
  const source = retainStatic(model[detail]);
  try {
    const gltf = await source.gltf;
    await breathe();
    const body = gltf.scene.clone();
    const box = new THREE.Box3().setFromObject(body);
    const scale = model.height / (box.max.y - box.min.y);
    body.scale.setScalar(scale);
    body.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
    const root = new THREE.Group();
    root.add(body);
    const hero: BuiltHero = { root, rig: root, height: model.height, update: () => {} };
    return { heroId, detail, hero, mixer: new THREE.AnimationMixer(root), busy: true, freedAt: 0, source, generation: born };
  } catch (err) {
    releaseStatic(source);
    throw err;
  }
}

async function build(heroId: HeroId, detail: HeroDetail): Promise<HeroInstance> {
  const model = STATIC_HEROES[heroId];
  if (model) return buildStatic(heroId, model, detail);
  const born = generation;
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
  return { heroId, detail: "close", hero, mixer, busy: true, freedAt: 0, generation: born };
}

/** Tira um herói do conjunto e solta o que só ele usava. */
function evict(instance: HeroInstance) {
  const at = pool.indexOf(instance);
  if (at >= 0) pool.splice(at, 1);
  // Modelo pronto: malha e textura são do arquivo, que só sai quando o último herói dele sair.
  if (instance.source) releaseStatic(instance.source);
  else dispose(instance.hero.root);
}

function takeFree(heroId: HeroId, detail: HeroDetail): HeroInstance | undefined {
  const free = pool.find((i) => i.heroId === heroId && i.detail === detail && !i.busy && i.generation === generation);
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
    let instance = await build(heroId, detail);
    // A placa de vídeo trocou no meio da montagem: o que foi montado era para a anterior.
    if (instance.generation !== generation) {
      evict(instance);
      instance = await build(heroId, detail);
    }
    pool.push(instance);
    await breathe();
    return instance;
  });
  queue = job.catch(() => undefined);
  return job;
}

/** Descarta os parados mais antigos de uma versão, deixando no máximo `keep`. */
function trim(detail: HeroDetail, keep: number) {
  const idle = pool.filter((i) => !i.busy && i.detail === detail).sort((a, b) => a.freedAt - b.freedAt);
  for (const old of idle.slice(0, Math.max(0, idle.length - keep))) evict(old);
}

export function releaseHero(instance: HeroInstance) {
  instance.busy = false;
  instance.freedAt = performance.now();
  instance.hero.root.removeFromParent();
  // De uma placa de vídeo que já se foi: não serve para mais ninguém.
  if (instance.generation !== generation) return evict(instance);
  trim(instance.detail, MAX_IDLE[instance.detail]);
}

/**
 * Descarta os heróis parados de uma versão. No celular, os de perto (~32 MB de textura na placa de
 * vídeo cada) só servem na ficha e no Observatório: guardados, iam junto para a luta e o início, e
 * a memória que sobrava não dava mais para as texturas do tabuleiro.
 */
export function releaseIdleHeroes(detail: HeroDetail) {
  trim(detail, 0);
}

/**
 * A placa de vídeo foi perdida e o canvas vai ser montado de novo. As imagens dos modelos já foram
 * fechadas depois de subir (`freeDecodedAfterUpload`) e não sobem de novo: os heróis montados e os
 * arquivos carregados ficam para trás, e cada herói pedido daqui em diante é carregado do zero. Os que
 * ainda estão em cena saem quando a cena desmontar.
 */
export function resetHeroModels() {
  generation++;
  statics.clear();
  for (const instance of pool.filter((i) => !i.busy)) evict(instance);
}

/** Monta de antemão (sem mostrar) os heróis que logo vão aparecer. */
const warming = new Set<string>();

export function prewarmHeroes(ids: HeroId[], wanted: HeroDetail = "close") {
  for (const id of new Set(ids)) {
    const detail = detailFor(id, wanted);
    const key = `${id}:${detail}`;
    if (warming.has(key) || pool.some((i) => i.heroId === id && i.detail === detail && i.generation === generation)) continue;
    warming.add(key);
    void acquireHero(id, detail)
      .then(releaseHero, () => undefined)
      .finally(() => warming.delete(key));
  }
}

/** Cada textura dos materiais das malhas de `root`. */
function texturesOf(root: THREE.Object3D): Set<THREE.Texture> {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  return textures;
}

/**
 * A imagem decodificada de uma textura só serve para subir para a placa de vídeo. Guardada depois
 * disso, ela ocupava a memória uma segunda vez (16 MB por imagem 2048², 24 MB por herói de perto), e
 * no celular a memória da placa e a do resto são uma só: com alguns heróis na tela, o navegador ficava
 * sem espaço para as texturas (que saíam pretas) ou derrubava a página. Assim que todas as texturas que
 * usam a imagem subiram, ela é fechada.
 *
 * Fechada, a imagem não sobe de novo. O three.js só sobe outra vez se a imagem mudar de versão ou se os
 * parâmetros da textura mudarem, e nenhum dos dois acontece com um modelo pronto; a placa de vídeo
 * perdida é tratada à parte, por `resetHeroModels`.
 */
function freeDecodedAfterUpload(root: THREE.Object3D) {
  if (typeof ImageBitmap === "undefined") return;
  const bySource = new Map<THREE.Texture["source"], THREE.Texture[]>();
  for (const texture of texturesOf(root)) {
    if (!(texture.source.data instanceof ImageBitmap)) continue;
    const list = bySource.get(texture.source);
    if (list) list.push(texture);
    else bySource.set(texture.source, [texture]);
  }
  for (const [source, textures] of bySource) {
    const pending = new Set(textures);
    for (const texture of textures) {
      texture.onUpdate = () => {
        texture.onUpdate = null;
        pending.delete(texture);
        if (pending.size === 0) (source.data as ImageBitmap).close();
      };
    }
  }
}

/**
 * Libera a memória de vídeo de um herói descartado. As geometrias e texturas compartilhadas com os
 * arquivos carregados só perdem a cópia na placa: voltam a subir se outro herói usar. Com `final`,
 * ninguém mais vai usar: as imagens decodificadas também são soltas na hora, sem esperar a coleta.
 */
function dispose(root: THREE.Object3D, final = false) {
  const textures = texturesOf(root);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  });
  for (const t of textures) {
    t.dispose();
    const image: unknown = t.source.data;
    if (final && typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
  }
}
