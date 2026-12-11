import type { SparkEncodeOptions, SparkGL, SparkGLTextureResult } from "@ludicon/spark.js";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { plainStaticLoad, setStaticLoader, type StaticLoad } from "./heroModels";

/**
 * PROTÓTIPO, desligado por padrão: as texturas dos heróis vão para a placa de vídeo comprimidas
 * (ASTC no celular, BC7 no computador, ETC2/EAC onde só houver esses), codificadas na hora pelo
 * spark.js com a própria placa. Comprimida, a textura ocupa um quarto do espaço (a cor de um herói de
 * perto: ~5 MB em vez de 21), sem mudar o arquivo baixado.
 *
 * Liga com `?texturas=comprimidas` (fica gravado no aparelho) e desliga com `?texturas=normais`.
 *
 * Licença: o JavaScript do spark.js é MIT, mas os shaders são da Ludicon, gratuitos para uso não
 * comercial ou até US$ 100 mil de receita (https://ludicon.com/sparkjs/eula.html).
 */

const KEY = "constelados.texturas";

function readWanted(): boolean {
  if (typeof window === "undefined") return false;
  const param = new URLSearchParams(window.location.search).get("texturas");
  try {
    if (param === "comprimidas") localStorage.setItem(KEY, "comprimidas");
    else if (param === "normais") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "comprimidas";
  } catch {
    return param === "comprimidas";
  }
}

export const compressedTexturesWanted = readWanted();

/** O que o protótipo fez até agora (também em `window.__texturas`, para conferir no aparelho). */
export const compressedStatus = {
  wanted: compressedTexturesWanted,
  active: false,
  formats: [] as string[],
  used: {} as Record<string, number>,
  textures: 0,
  /** Na placa de vídeo, comprimidas, e o que ocupariam sem compressão (RGBA, com mipmaps). */
  bytes: 0,
  rawBytes: 0,
  failed: 0,
  error: "",
};

/** Quantas codificações estão em andamento, e se o three precisa reler o estado do WebGL. */
let encoding = 0;
let stale = false;

/** Os heróis pedidos antes de existir o codificador esperam por ele (no máximo `WAIT_MS`). */
const WAIT_MS = 8000;
let waiting: ((load: StaticLoad | Promise<StaticLoad>) => void) | null = null;

function waitForRenderer() {
  setStaticLoader(
    new Promise<StaticLoad>((resolve) => {
      waiting = resolve;
      // Sem placa de vídeo a tempo: segue com as texturas de sempre.
      setTimeout(() => {
        if (waiting !== resolve) return;
        waiting = null;
        resolve(plainStaticLoad);
      }, WAIT_MS);
    }),
  );
}

let current: SparkGL | null = null;

/** Libera, junto com a textura do three, a textura comprimida (o three não apaga uma `ExternalTexture`). */
export function deleteOnDispose(root: THREE.Object3D, gl: WebGL2RenderingContext) {
  const seen = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        const texture = value as THREE.ExternalTexture;
        if (!texture?.isExternalTexture || seen.has(texture)) continue;
        seen.add(texture);
        const handle = texture.sourceTexture as WebGLTexture | null;
        const onDispose = () => {
          texture.removeEventListener("dispose", onDispose);
          if (handle) gl.deleteTexture(handle);
        };
        texture.addEventListener("dispose", onDispose);
      }
    }
  });
}

/** Como o spark.js decodifica as imagens: os bytes do arquivo, sem gerenciamento de cor nem alfa pré-multiplicado. */
const DECODE: ImageBitmapOptions = { imageOrientation: "none", colorSpaceConversion: "none", premultiplyAlpha: "none" };

/** Desenha um nível dos mipmaps de uma textura sRGB (lida em luz linear) de volta em bytes sRGB. */
function mipPass() {
  const material = new THREE.ShaderMaterial({
    uniforms: { source: { value: null as THREE.Texture | null }, lod: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D source;
      uniform float lod;
      varying vec2 vUv;
      vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      void main() {
        vec4 c = textureLod(source, vUv, lod);
        gl_FragColor = vec4(toSrgb(c.rgb), c.a);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  return { material, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}

/**
 * A cor (sRGB), com mipmaps tirados em luz linear. O spark.js 0.1.6, no WebGL, faz os mipmaps da imagem
 * como ela está (`generateMipmap` numa textura RGBA8): a média de valores sRGB escurece os níveis
 * pequenos, e a peça do tabuleiro, que usa esses níveis, saía ~12% mais escura. Aqui o three faz os
 * mipmaps numa textura sRGB (a placa tira a média em luz linear), cada nível volta a bytes sRGB num
 * alvo RGBA8, e o spark.js comprime nível por nível dentro da mesma textura.
 */
async function encodeColor(
  spark: SparkGL,
  renderer: THREE.WebGLRenderer,
  pass: ReturnType<typeof mipPass>,
  url: string,
  options: SparkEncodeOptions,
): Promise<SparkGLTextureResult> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), DECODE);
  const { width, height } = bitmap;
  // A mesma cadeia que o spark.js faria: até 4x4.
  const levels = Math.max(1, Math.floor(Math.log2(Math.min(width, height) / 4)) + 1);
  const source = new THREE.Texture(bitmap);
  source.colorSpace = THREE.SRGBColorSpace;
  source.flipY = false;
  source.generateMipmaps = true;
  source.minFilter = THREE.LinearMipmapLinearFilter;
  source.needsUpdate = true;
  try {
    const first = await spark.encodeTexture(bitmap, { ...options, mips: false, generateMipmaps: false, mipmapCount: levels });
    let bytes = first.byteLength;
    renderer.resetState();
    renderer.initTexture(source);
    pass.material.uniforms.source!.value = source;
    for (let level = 1; level < levels; level++) {
      const w = Math.max(1, width >> level);
      const h = Math.max(1, height >> level);
      const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      try {
        pass.material.uniforms.lod!.value = level;
        renderer.resetState();
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.render(pass.scene, pass.camera);
        renderer.setRenderTarget(previous);
        const handle = (renderer.properties.get(target.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
        const part = await spark.encodeTexture({ texture: handle, width: w, height: h }, { format: first.sparkFormat, srgb: true, outputTexture: first, outputMipLevel: level });
        bytes += part.byteLength;
      } finally {
        target.dispose();
      }
    }
    return { ...first, byteLength: bytes };
  } finally {
    pass.material.uniforms.source!.value = null;
    source.dispose();
    bitmap.close();
  }
}

async function createLoader(renderer: THREE.WebGLRenderer): Promise<StaticLoad> {
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) throw new Error("sem WebGL2");
  const [{ SparkGL }, { registerSparkLoader }] = await Promise.all([
    import("@ludicon/spark.js"),
    import("@ludicon/spark.js/three-gltf"),
  ]);
  const spark = await SparkGL.create(gl);
  const formats = spark.getSupportedFormats();
  if (formats.length === 0) {
    void spark.dispose();
    throw new Error("a placa de vídeo não aceita nenhum formato comprimido");
  }
  const pass = mipPass();
  // O spark.js usa o WebGL do jogo: o three precisa reler o estado depois de cada codificação.
  const counted = {
    encodeTexture: (source: Parameters<SparkGL["encodeTexture"]>[0], options: SparkEncodeOptions = {}) => {
      encoding++;
      stale = true;
      const sRgbWithMips = options.srgb && (options.mips || options.generateMipmaps) && typeof source === "string";
      return (sRgbWithMips ? encodeColor(spark, renderer, pass, source, options) : spark.encodeTexture(source, options))
        .then((result: SparkGLTextureResult) => {
          compressedStatus.textures++;
          compressedStatus.used[result.sparkFormat] = (compressedStatus.used[result.sparkFormat] ?? 0) + 1;
          compressedStatus.bytes += result.byteLength;
          compressedStatus.rawBytes += (result.width * result.height * 4 * (result.mipmapCount > 1 ? 4 : 3)) / 3;
          showBadge();
          return result;
        })
        .catch((err: unknown) => {
          // O carregador do spark.js cai para a textura de sempre.
          compressedStatus.failed++;
          compressedStatus.error = String(err);
          showBadge();
          throw err;
        })
        .finally(() => {
          encoding--;
          stale = true;
        });
    },
  } as unknown as SparkGL;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  registerSparkLoader(loader, counted, { mips: true });
  current = spark;
  compressedStatus.active = true;
  compressedStatus.formats = formats;
  showBadge();
  return async (url) => {
    const gltf = await loader.loadAsync(url);
    deleteOnDispose(gltf.scene, gl);
    return gltf;
  };
}

/** O canvas ganhou um WebGL: os próximos heróis vêm com texturas comprimidas nele. */
export function startCompressedTextures(renderer: THREE.WebGLRenderer) {
  if (!compressedTexturesWanted) return;
  const ready = createLoader(renderer).catch((err: unknown) => {
    compressedStatus.active = false;
    compressedStatus.error = String(err);
    showBadge();
    return plainStaticLoad;
  });
  if (waiting) {
    waiting(ready);
    waiting = null;
  }
  setStaticLoader(ready);
}

/**
 * O WebGL foi perdido: o codificador era daquele contexto. Até o canvas novo, os heróis pedidos
 * esperam (senão sairiam texturas de um contexto morto).
 */
export function suspendCompressedTextures() {
  if (!compressedTexturesWanted) return;
  if (current) void current.dispose();
  current = null;
  compressedStatus.active = false;
  waitForRenderer();
}

if (compressedTexturesWanted) {
  waitForRenderer();
  (window as unknown as { __texturas: typeof compressedStatus }).__texturas = compressedStatus;
}

/**
 * Dentro do canvas: antes de desenhar, se o spark.js mexeu no WebGL, o three esquece o que achava que
 * estava ligado (o spark.js restaura quase tudo, mas devolve a textura da unidade ativa na unidade 0).
 */
export function CompressedTexturesGuard() {
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    if (!stale) return;
    gl.resetState();
    stale = encoding > 0;
  });
  return null;
}

const MB = 1024 * 1024;
let badge: HTMLElement | null = null;

/** Um selo no canto, para saber no aparelho se o protótipo está valendo e quanto ele poupou. */
function showBadge() {
  if (typeof document === "undefined") return;
  if (!badge) {
    badge = document.createElement("div");
    badge.style.cssText =
      "position:fixed;left:4px;bottom:4px;z-index:99999;font:10px/1.3 monospace;color:#cfe;background:#0009;padding:2px 5px;border-radius:4px;pointer-events:none;max-width:70vw";
    document.body.appendChild(badge);
  }
  const s = compressedStatus;
  const used = Object.entries(s.used)
    .map(([format, n]) => `${format}×${n}`)
    .join(" ");
  badge.textContent = s.active
    ? `comprimidas: ${s.textures} codificadas, ${(s.bytes / MB).toFixed(0)} MB (seriam ${(s.rawBytes / MB).toFixed(0)}) ${used}${s.failed ? ` · ${s.failed} falharam` : ""}`
    : `comprimidas: desligado${s.error ? ` (${s.error})` : ""}`;
}
