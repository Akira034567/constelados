import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Os modelos dos inimigos são divididos entre as peças em cena: a imagem decodificada fecha depois de
 * subir para a placa de vídeo, e o modelo sai da placa quando a última peça do tipo sai de cena. Uma
 * textura descartada ou com a imagem fechada numa peça em cena sai preta: é isso que estes testes vigiam.
 */

/** No Node não há ImageBitmap: uma imagem de mentira, que zera o tamanho ao fechar (como no navegador). */
class FakeBitmap {
  width = 1024;
  height = 1024;
  close() {
    this.width = 0;
    this.height = 0;
  }
}

const loads: string[] = [];
let failNext = false;

vi.mock("three/examples/jsm/libs/meshopt_decoder.module.js", () => ({ MeshoptDecoder: {} }));
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    setMeshoptDecoder() {
      return this;
    }
    async loadAsync(url: string) {
      loads.push(url);
      if (failNext) {
        failNext = false;
        throw new Error("sem rede");
      }
      const metalRough = new THREE.Texture(new FakeBitmap());
      const material = new THREE.MeshStandardMaterial({
        map: new THREE.Texture(new FakeBitmap()),
        normalMap: new THREE.Texture(new FakeBitmap()),
        metalnessMap: metalRough,
        roughnessMap: metalRough,
      });
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
      return { scene, animations: [] };
    }
  },
}));

type Enemies = typeof import("./enemyModels");
type Shared = typeof import("./sharedModels");
let enemies: Enemies;
let shared: Shared;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  loads.length = 0;
  failNext = false;
  vi.stubGlobal("ImageBitmap", FakeBitmap);
  enemies = await import("./enemyModels");
  shared = await import("./sharedModels");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function texturesOf(root: THREE.Object3D): THREE.Texture[] {
  return [...shared.texturesOf(root)];
}

/** O que o renderer faz ao desenhar a peça pela primeira vez: sobe cada textura e avisa. */
function draw(root: THREE.Object3D) {
  for (const t of texturesOf(root)) t.onUpdate?.(t);
}

const isOpen = (t: THREE.Texture) => (t.source.data as FakeBitmap).width > 0;

function watchDispose(root: THREE.Object3D): THREE.Texture[] {
  const disposed: THREE.Texture[] = [];
  for (const t of texturesOf(root)) t.addEventListener("dispose", () => disposed.push(t));
  return disposed;
}

/** Deixa as promessas já resolvidas andarem (o descarte espera o modelo carregado). */
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

describe("modelos dos inimigos", () => {
  it("solta a imagem decodificada depois que todas as texturas dela sobem", async () => {
    const model = enemies.retainEnemyModel("fragmento")!;
    const template = await model.value;
    expect(texturesOf(template).every(isOpen)).toBe(true);
    draw(template.clone());
    expect(texturesOf(template).some(isOpen)).toBe(false);
  });

  it("várias peças do mesmo tipo dividem um arquivo, e ele só sai depois que a última sai", async () => {
    const a = enemies.retainEnemyModel("fragmento")!;
    const b = enemies.retainEnemyModel("fragmento")!;
    expect(b).toBe(a);
    const template = await a.value;
    draw(template);
    const disposed = watchDispose(template);

    enemies.releaseEnemyModel(a);
    vi.advanceTimersByTime(shared.LINGER_MS * 2);
    await settle();
    expect(disposed).toEqual([]);

    enemies.releaseEnemyModel(b);
    vi.advanceTimersByTime(shared.LINGER_MS - 1);
    await settle();
    expect(disposed).toEqual([]);
    vi.advanceTimersByTime(1);
    await settle();
    expect(disposed).toHaveLength(3);
    expect(loads).toHaveLength(1);
  });

  it("uma peça que volta logo reaproveita o carregado, sem descartar nem carregar de novo", async () => {
    const first = enemies.retainEnemyModel("lente")!;
    const template = await first.value;
    draw(template);
    const disposed = watchDispose(template);
    enemies.releaseEnemyModel(first);
    vi.advanceTimersByTime(shared.LINGER_MS / 2);

    const again = enemies.retainEnemyModel("lente")!;
    expect(again).toBe(first);
    vi.advanceTimersByTime(shared.LINGER_MS * 2);
    await settle();
    expect(disposed).toEqual([]);
    expect(loads).toHaveLength(1);
  });

  it("descartado, o próximo pedido carrega o arquivo de novo, com a imagem aberta", async () => {
    const first = enemies.retainEnemyModel("buraco")!;
    draw(await first.value);
    enemies.releaseEnemyModel(first);
    vi.advanceTimersByTime(shared.LINGER_MS);
    await settle();

    const again = enemies.retainEnemyModel("buraco")!;
    expect(again).not.toBe(first);
    expect(texturesOf(await again.value).every(isOpen)).toBe(true);
    expect(loads).toHaveLength(2);
  });

  it("depois de perder a placa de vídeo, nenhuma peça volta com a imagem já fechada", async () => {
    const old = enemies.retainEnemyModel("cometa")!;
    const oldTemplate = await old.value;
    draw(oldTemplate);

    shared.resetSharedModels();
    const fresh = enemies.retainEnemyModel("cometa")!;
    expect(fresh).not.toBe(old);
    const template = await fresh.value;
    expect(texturesOf(template).every(isOpen)).toBe(true);
    const disposed = watchDispose(template);

    // A cena antiga desmonta depois do reset: o modelo dela sai já, e o novo fica.
    const oldDisposed = watchDispose(oldTemplate);
    enemies.releaseEnemyModel(old);
    await settle();
    expect(oldDisposed).toHaveLength(3);
    vi.advanceTimersByTime(shared.LINGER_MS * 2);
    await settle();
    expect(disposed).toEqual([]);
  });

  it("carregado só para esperar (os retratos), sai sozinho se nenhuma peça pedir", async () => {
    const template = await enemies.loadEnemyModel("meteoro")!;
    const disposed = watchDispose(template);
    vi.advanceTimersByTime(shared.LINGER_MS);
    await settle();
    expect(disposed).toHaveLength(3);
  });

  it("com o Eclipse em campo, o modelo dos Fragmentos que ele invoca fica pronto mesmo sem Fragmento vivo", async () => {
    const eclipse = enemies.retainForPiece("eclipse");
    const first = enemies.retainForPiece("fragmento");
    const fragment = await first.model!.value;
    draw(fragment);
    const disposed = watchDispose(fragment);

    // Os primeiros Fragmentos morrem bem antes de o Eclipse chegar à metade do HP.
    first.release();
    vi.advanceTimersByTime(shared.LINGER_MS * 3);
    await settle();
    expect(disposed).toEqual([]);
    const summoned = enemies.retainForPiece("fragmento");
    expect(await summoned.model!.value).toBe(fragment);
    expect(loads.filter((u) => u.includes("fragmento"))).toHaveLength(1);

    // Fim da luta: sai o Eclipse e, com ele, o que ele segurava.
    summoned.release();
    eclipse.release();
    vi.advanceTimersByTime(shared.LINGER_MS);
    await settle();
    expect(disposed).toHaveLength(3);
  });

  it("um arquivo que falhou (sem rede) é pedido de novo pela próxima peça", async () => {
    failNext = true;
    const failed = enemies.retainEnemyModel("pulsar")!;
    await expect(failed.value).rejects.toThrow("sem rede");
    enemies.releaseEnemyModel(failed);
    await settle();

    const again = enemies.retainEnemyModel("pulsar")!;
    expect(again).not.toBe(failed);
    expect(texturesOf(await again.value).every(isOpen)).toBe(true);
    expect(loads).toHaveLength(2);
  });
});
