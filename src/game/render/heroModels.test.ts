import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O conjunto de heróis montados divide malha e textura com o arquivo carregado, e solta a imagem
 * decodificada depois que ela sobe para a placa de vídeo. Uma textura descartada ou com a imagem
 * fechada num herói em cena sai preta: é isso que estes testes vigiam.
 */

/** No Node não há ImageBitmap: uma imagem de mentira, que zera o tamanho ao fechar (como no navegador). */
class FakeBitmap {
  width = 2048;
  height = 2048;
  close() {
    this.width = 0;
    this.height = 0;
  }
}

const loads: string[] = [];

vi.mock("three/examples/jsm/libs/meshopt_decoder.module.js", () => ({ MeshoptDecoder: {} }));
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    setMeshoptDecoder() {
      return this;
    }
    async loadAsync(url: string) {
      loads.push(url);
      // Um material com cor, relevo e metal/rugosidade (o mesmo objeto nos dois últimos, como no glTF).
      const metalRough = new THREE.Texture(new FakeBitmap());
      const material = new THREE.MeshStandardMaterial({
        map: new THREE.Texture(new FakeBitmap()),
        normalMap: new THREE.Texture(new FakeBitmap()),
        metalnessMap: metalRough,
        roughnessMap: metalRough,
      });
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), material));
      return { scene, animations: [] };
    }
  },
}));

type Models = typeof import("./heroModels");
let models: Models;

beforeEach(async () => {
  vi.resetModules();
  loads.length = 0;
  vi.stubGlobal("ImageBitmap", FakeBitmap);
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => setTimeout(cb, 0));
  models = await import("./heroModels");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function texturesOf(instance: { hero: { root: THREE.Object3D } }): THREE.Texture[] {
  const found = new Set<THREE.Texture>();
  instance.hero.root.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!material) return;
    for (const t of [material.map, material.normalMap, material.metalnessMap, material.roughnessMap]) if (t) found.add(t);
  });
  return [...found];
}

/** O que o renderer faz ao desenhar o herói pela primeira vez: sobe cada textura e avisa. */
function draw(instance: { hero: { root: THREE.Object3D } }) {
  for (const t of texturesOf(instance)) t.onUpdate?.(t);
}

const isOpen = (t: THREE.Texture) => (t.source.data as FakeBitmap).width > 0;

describe("heróis montados", () => {
  it("solta a imagem decodificada depois que todas as texturas dela sobem", async () => {
    const leao = await models.acquireHero("leao", "close");
    expect(texturesOf(leao).every(isOpen)).toBe(true);
    draw(leao);
    expect(texturesOf(leao).some(isOpen)).toBe(false);
  });

  it("um herói em cena nunca tem as texturas descartadas, nem com outros entrando e saindo", async () => {
    const leao = await models.acquireHero("leao", "close");
    draw(leao);
    const disposed: THREE.Texture[] = [];
    for (const t of texturesOf(leao)) t.addEventListener("dispose", () => disposed.push(t));
    // Uma invocação de 10 passando enquanto o Leão está na tela.
    for (const id of ["aries", "touro", "cancer", "virgem", "libra"] as const) {
      const other = await models.acquireHero(id, "close");
      draw(other);
      models.releaseHero(other);
    }
    models.releaseIdleHeroes("close");
    expect(disposed).toEqual([]);
  });

  it("reaproveita o herói parado sem carregar o arquivo de novo", async () => {
    const first = await models.acquireHero("leao", "board");
    models.releaseHero(first);
    const again = await models.acquireHero("leao", "board");
    expect(again).toBe(first);
    expect(loads).toHaveLength(1);
  });

  it("sem os heróis de perto parados, o próximo carrega o arquivo de novo", async () => {
    const leao = await models.acquireHero("leao", "close");
    draw(leao);
    models.releaseHero(leao);
    models.releaseIdleHeroes("close");
    const again = await models.acquireHero("leao", "close");
    expect(again).not.toBe(leao);
    expect(loads).toHaveLength(2);
    expect(texturesOf(again).every(isOpen)).toBe(true);
  });

  it("depois de perder a placa de vídeo, nenhum herói volta com a imagem já fechada", async () => {
    const board = await models.acquireHero("leao", "board");
    draw(board);
    models.releaseHero(board);
    const close = await models.acquireHero("aries", "close");
    draw(close);

    models.resetHeroModels();
    // A cena antiga desmonta depois do reset.
    models.releaseHero(close);

    const board2 = await models.acquireHero("leao", "board");
    const close2 = await models.acquireHero("aries", "close");
    expect(board2).not.toBe(board);
    expect(close2).not.toBe(close);
    expect(texturesOf(board2).every(isOpen)).toBe(true);
    expect(texturesOf(close2).every(isOpen)).toBe(true);
  });

  it("soltar um herói da placa antiga não descarta o arquivo carregado para a nova", async () => {
    const old = await models.acquireHero("leao", "board");
    draw(old);
    models.resetHeroModels();
    const fresh = await models.acquireHero("leao", "board");
    const disposed: THREE.Texture[] = [];
    for (const t of texturesOf(fresh)) t.addEventListener("dispose", () => disposed.push(t));

    models.releaseHero(old);
    await Promise.resolve();
    await Promise.resolve();

    expect(disposed).toEqual([]);
    expect(texturesOf(fresh).every(isOpen)).toBe(true);
  });
});
