import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O protótipo de texturas comprimidas (desligado por padrão): a flag liga e desliga pela URL e fica
 * gravada no aparelho, e a textura comprimida sai da placa de vídeo junto com a do three, que não
 * apaga uma `ExternalTexture` sozinho (cada herói descartado vazaria a dele).
 */

vi.mock("three/examples/jsm/libs/meshopt_decoder.module.js", () => ({ MeshoptDecoder: {} }));
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    setMeshoptDecoder() {
      return this;
    }
  },
}));

const KEY = "constelados.texturas";

/** Um navegador mínimo: a URL e o `localStorage`. */
function browser(search: string, stored: Record<string, string> = {}) {
  const store = new Map(Object.entries(stored));
  vi.stubGlobal("window", { location: { search } });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

const load = () => import("./compressedTextures");

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a flag do protótipo", () => {
  it("vem desligada", async () => {
    browser("");
    expect((await load()).compressedTexturesWanted).toBe(false);
  });

  it("liga com ?texturas=comprimidas e fica gravada", async () => {
    const store = browser("?texturas=comprimidas");
    expect((await load()).compressedTexturesWanted).toBe(true);
    expect(store.get(KEY)).toBe("comprimidas");
  });

  it("gravada, continua ligada sem o parâmetro", async () => {
    browser("", { [KEY]: "comprimidas" });
    expect((await load()).compressedTexturesWanted).toBe(true);
  });

  it("desliga com ?texturas=normais e esquece", async () => {
    const store = browser("?texturas=normais", { [KEY]: "comprimidas" });
    expect((await load()).compressedTexturesWanted).toBe(false);
    expect(store.has(KEY)).toBe(false);
  });
});

describe("a textura comprimida", () => {
  it("sai da placa de vídeo uma vez, quando o three descarta a textura", async () => {
    browser("");
    const { deleteOnDispose } = await load();
    const handle = {} as WebGLTexture;
    const texture = new THREE.ExternalTexture(handle);
    // Dois materiais com a mesma textura (como a cor dividida entre as peças de um modelo).
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: texture })));
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: texture })));
    const gl = { deleteTexture: vi.fn() };
    deleteOnDispose(root, gl as unknown as WebGL2RenderingContext);

    expect(gl.deleteTexture).not.toHaveBeenCalled();
    texture.dispose();
    expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
    expect(gl.deleteTexture).toHaveBeenCalledWith(handle);
    texture.dispose();
    expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
  });

  it("textura comum não é tocada", async () => {
    browser("");
    const { deleteOnDispose } = await load();
    const texture = new THREE.Texture();
    const root = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: texture }));
    const gl = { deleteTexture: vi.fn() };
    deleteOnDispose(root, gl as unknown as WebGL2RenderingContext);
    texture.dispose();
    expect(gl.deleteTexture).not.toHaveBeenCalled();
  });
});
