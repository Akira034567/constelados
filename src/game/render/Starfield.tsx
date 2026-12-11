import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { currentSky, SKY_PALETTES, type SkyName, type SkyPalette } from "./sky";

/**
 * Efeitos do céu inteiro, escritos por quem dirige a cena (a cinemática do Observatório) e lidos a
 * cada quadro aqui, com suavização. Fora disso fica nos valores neutros.
 * - `boost`: brilho e tamanho das estrelas (1 = normal);
 * - `dim`: 0 → 1 apaga o céu (o eclipse antes da ★6);
 * - `tint` / `tintMix`: cor das estrelas (arco-íris na supernova);
 * - `glow`: cor somada à nebulosa (clarões dourados, aurora).
 */
export const skyFx = {
  boost: 1,
  dim: 0,
  tint: new THREE.Color("#dfe6ff"),
  tintMix: 0,
  glow: new THREE.Color(0, 0, 0),
};

export function resetSkyFx(): void {
  skyFx.boost = 1;
  skyFx.dim = 0;
  skyFx.tintMix = 0;
  skyFx.glow.setRGB(0, 0, 0);
}

// ------------------------------------------------------------------ céu do dia e da noite

const skyNow = (): SkyName => (typeof location === "undefined" ? "aurora" : currentSky(location.search, new Date()));

/** O céu da hora, conferido a cada meio minuto e ao voltar para o jogo (a virada das 6h e das 18h). */
function useSky(): SkyName {
  const [sky, setSky] = useState(skyNow);
  useEffect(() => {
    const check = () => setSky(skyNow());
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return sky;
}

/** Quanto dura a passagem de um céu para o outro quando a hora vira com o jogo aberto. */
const SKY_FADE_SECONDS = 4;

// ------------------------------------------------------------------ nebulosa (gerada uma vez)

const NOISE = /* glsl */ `
  // Ruído de gradiente 3D com hash próprio (sem tabela), e fbm com rotação entre as oitavas.
  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n000 = dot(hash3(i + vec3(0, 0, 0)), f - vec3(0, 0, 0));
    float n100 = dot(hash3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
    float n010 = dot(hash3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
    float n110 = dot(hash3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
    float n001 = dot(hash3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
    float n101 = dot(hash3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
    float n011 = dot(hash3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
    float n111 = dot(hash3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
    return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
  }
  const mat3 ROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
      sum += amp * gnoise(p);
      p = ROT * p * 2.03 + 0.17;
      amp *= 0.5;
    }
    // O ruído de gradiente varia pouco em torno de zero: estica para ocupar 0–1.
    return clamp(sum * 1.55 + 0.5, 0.0, 1.0);
  }
  // fbm "crespo": dobra o ruído para virar filamentos (as cristas do gás).
  float ridged(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      float n = 1.0 - abs(gnoise(p) * 2.0);
      sum += amp * n * n;
      p = ROT * p * 2.1 + 0.31;
      amp *= 0.5;
    }
    return sum;
  }
`;

const BAKE_FRAGMENT = /* glsl */ `
  uniform vec3 low;
  uniform vec3 high;
  uniform vec3 gasA;
  uniform vec3 gasB;
  uniform vec3 accent;
  uniform vec3 core;
  uniform float starDensity;
  varying vec3 vDir;
  ${NOISE}

  // Estrelinhas de fundo, uma por célula de uma grade 3D (a poeira de estrelas da Via Láctea).
  float starDust(vec3 d, float cells, float radius, float threshold) {
    vec3 p = d * cells;
    vec3 cell = floor(p);
    vec3 h = hash3(cell) * 0.5 + 0.5;
    if (h.z < threshold) return 0.0;
    vec3 point = cell + 0.15 + 0.7 * h;
    float dist = length(p - point) / cells;
    return smoothstep(radius, 0.0, dist) * (0.35 + 0.65 * fract(h.x * 13.7));
  }

  void main() {
    vec3 d = normalize(vDir);
    // Para onde as câmeras olham (o -z, um pouco acima do horizonte): ali fica o coração da nebulosa.
    vec3 focusDir = normalize(vec3(0.14, 0.04, -1.0));
    float focus = max(dot(d, focusDir), 0.0);

    // Fundo: azul quase preto, um pouco mais claro perto do horizonte.
    vec3 col = mix(low, high, smoothstep(-0.35, 0.75, d.y));

    // Plano da galáxia: uma faixa inclinada que atravessa a vista.
    vec3 n = normalize(vec3(-0.42, 0.88, 0.0));
    float h = dot(d, n);
    float band = exp(-pow(h / 0.34, 2.0));
    float spine = exp(-pow(h / 0.11, 2.0));

    // Gás: fbm com o domínio torcido por outro fbm (dá as volutas de nuvem).
    vec3 q = d * 2.1;
    vec3 warp = vec3(fbm(q + vec3(1.3, 4.1, 2.7)), fbm(q + vec3(7.7, 0.3, 5.1)), fbm(q + vec3(3.1, 8.6, 0.9)));
    float cloud = fbm(d * 2.6 + warp * 1.6);
    float wisps = ridged(d * 3.4 + warp * 2.2);
    float density = smoothstep(0.38, 0.9, cloud) * (0.3 + 0.7 * band) + 0.9 * pow(wisps, 3.0) * band;
    density *= 0.22 + 0.78 * smoothstep(0.25, 0.97, focus);

    // Cor do gás: duas cores principais e um acento que aparece em manchas.
    float hue = smoothstep(0.32, 0.72, fbm(d * 1.25 + vec3(11.0, 2.0, 5.0)));
    vec3 gas = mix(gasA, gasB, hue);
    gas = mix(gas, accent, smoothstep(0.58, 0.86, fbm(d * 2.3 + vec3(20.0, 4.0, 9.0))) * 0.85);
    col += gas * density * 0.55 + mix(gas, vec3(1.0), 0.3) * pow(density, 3.0) * 0.55;

    // O coração: brilho quente e macio, mais forte onde há gás.
    float heart = pow(focus, 26.0);
    float halo = pow(focus, 6.0);
    col += core * (heart * (0.18 + 0.4 * cloud) + halo * 0.035);

    // Faixas de poeira escura que cortam a galáxia, como na Via Láctea de verdade.
    float lanes = fbm(d * 5.5 + warp * 2.4 + vec3(4.0, 1.0, 7.0));
    float dust = smoothstep(0.5, 0.7, lanes) * (0.35 + 0.65 * spine);
    col *= 1.0 - 0.72 * dust;

    // Brilho difuso das estrelas que não se resolvem, só dentro da faixa.
    float fine = fbm(d * 38.0);
    col += vec3(0.78, 0.84, 1.0) * pow(fine, 5.0) * band * 0.28 * (1.0 - 0.6 * dust);

    // Poeira de estrelas, mais densa na faixa.
    float stars = starDust(d, 160.0, 0.0026, 0.965 - 0.06 * band)
      + starDust(d + 3.7, 340.0, 0.0017, 0.975 - 0.08 * band) * 0.6;
    vec3 starTint = mix(vec3(0.75, 0.83, 1.0), vec3(1.0, 0.9, 0.75), fbm(d * 9.0));
    col += starTint * stars * starDensity * (1.0 - 0.7 * dust);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const DIR_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Lado do cubemap por qualidade: mais estrelas nítidas no alto, menos memória no baixo. */
const BAKE_SIZE = { low: 512, medium: 1024, high: 1536 } as const;

/**
 * Pinta a nebulosa uma vez num cubemap: depois disso o céu custa uma leitura de textura por pixel.
 *
 * Sem buffer de profundidade: a pintura é uma esfera só, sem teste de profundidade, e o buffer ficava
 * preso enquanto o céu existe (seis faces: 24 MB no médio). Mipmaps só no alto: com fov de 40°, o
 * cubo de 512 ou 1024 é sempre ampliado na tela (no celular, até nos cantos das faces), e o mipmap só
 * gastava um terço a mais; o de 1536 chega a ser reduzido numa janela pequena, e lá ele evita cintilar.
 */
function bakeNebula(gl: THREE.WebGLRenderer, size: number, palette: SkyPalette): THREE.WebGLCubeRenderTarget {
  const mipmaps = size > BAKE_SIZE.medium;
  const target = new THREE.WebGLCubeRenderTarget(size, {
    depthBuffer: false,
    generateMipmaps: mipmaps,
    minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: DIR_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
    uniforms: {
      low: { value: new THREE.Color(palette.low) },
      high: { value: new THREE.Color(palette.high) },
      gasA: { value: new THREE.Color(palette.gasA) },
      gasB: { value: new THREE.Color(palette.gasB) },
      accent: { value: new THREE.Color(palette.accent) },
      core: { value: new THREE.Color(palette.core) },
      // Em cubemaps pequenos as estrelinhas viram borrões: menos delas.
      starDensity: { value: size >= 1024 ? 1 : 0.55 },
    },
  });
  const geometry = new THREE.SphereGeometry(10, 64, 32);
  scene.add(new THREE.Mesh(geometry, material));
  const camera = new THREE.CubeCamera(0.1, 100, target);
  const previous = gl.getRenderTarget();
  camera.update(gl, scene);
  gl.setRenderTarget(previous);
  geometry.dispose();
  material.dispose();
  return target;
}

/**
 * O céu de fundo: a nebulosa pintada uma vez, girando devagar, com o apagar e o clarão das cinemáticas.
 * Quando a hora vira (6h ou 18h), pinta o outro céu e passa para ele devagar.
 */
export function Nebula({ quality = "medium" }: { quality?: keyof typeof BAKE_SIZE }) {
  const gl = useThree((s) => s.gl);
  const mesh = useRef<THREE.Mesh>(null);
  const sky = useSky();
  /** O céu na tela e o que está entrando por cima dele (só durante a passagem). */
  const shown = useRef<THREE.WebGLCubeRenderTarget | null>(null);
  const incoming = useRef<THREE.WebGLCubeRenderTarget | null>(null);
  const fade = useRef(0);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          sky: { value: null as THREE.CubeTexture | null },
          next: { value: null as THREE.CubeTexture | null },
          blend: { value: 0 },
          ready: { value: 0 },
          fallback: { value: new THREE.Color() },
          dim: { value: 0 },
          glow: { value: new THREE.Color(0, 0, 0) },
        },
        vertexShader: DIR_VERTEX,
        fragmentShader: /* glsl */ `
          uniform samplerCube sky;
          uniform samplerCube next;
          uniform float blend;
          uniform float ready;
          uniform vec3 fallback;
          uniform float dim;
          uniform vec3 glow;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 col = ready > 0.5 ? textureCube(sky, d).rgb : fallback * 0.5;
            if (blend > 0.0) col = mix(col, textureCube(next, d).rgb, blend);
            // Clarão vindo de cima (onde a cinemática acontece), mais forte no alto.
            col += glow * (0.35 + 0.65 * smoothstep(-0.2, 0.8, d.y));
            gl_FragColor = vec4(col * (1.0 - dim), 1.0);
          }
        `,
      }),
    [],
  );

  useEffect(() => {
    const u = material.uniforms;
    if (!shown.current) (u.fallback!.value as THREE.Color).set(SKY_PALETTES[sky].low);
    // Gera depois do primeiro quadro: a tela aparece antes, e a nebulosa entra em seguida.
    const id = requestAnimationFrame(() => {
      const target = bakeNebula(gl, BAKE_SIZE[quality], SKY_PALETTES[sky]);
      if (!shown.current) {
        shown.current = target;
        u.sky!.value = target.texture;
        u.ready!.value = 1;
        return;
      }
      // Já havia uma passagem no meio: ela termina na hora e a nova começa dali.
      if (incoming.current) {
        shown.current.dispose();
        shown.current = incoming.current;
        u.sky!.value = shown.current.texture;
      }
      incoming.current = target;
      u.next!.value = target.texture;
      fade.current = 0;
    });
    return () => cancelAnimationFrame(id);
  }, [gl, material, sky, quality]);

  useEffect(
    () => () => {
      shown.current?.dispose();
      incoming.current?.dispose();
      shown.current = null;
      incoming.current = null;
    },
    [],
  );

  useFrame((_, delta) => {
    const k = 1 - Math.exp(-14 * Math.min(delta, 0.1));
    const u = material.uniforms;
    u.dim!.value += (skyFx.dim - u.dim!.value) * k;
    (u.glow!.value as THREE.Color).lerp(skyFx.glow, k);
    if (incoming.current) {
      fade.current = Math.min(1, fade.current + Math.min(delta, 0.1) / SKY_FADE_SECONDS);
      const t = fade.current;
      u.blend!.value = t * t * (3 - 2 * t);
      if (t >= 1) {
        shown.current?.dispose();
        shown.current = incoming.current;
        incoming.current = null;
        u.sky!.value = shown.current.texture;
        u.next!.value = null;
        u.blend!.value = 0;
      }
    }
    // Deriva lenta: o céu nunca está parado, mas ninguém vê o movimento acontecendo.
    if (mesh.current) mesh.current.rotation.y += delta * 0.004;
  });

  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[60, 48, 24]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ estrelas que cintilam

const STAR_VERTEX = /* glsl */ `
  attribute float size;
  attribute float phase;
  attribute vec3 color;
  uniform float time;
  uniform float boost;
  uniform float twinkle;
  uniform float pixelRatio;
  varying float vTwinkle;
  varying vec3 vColor;
  varying float vMag;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float speed = (0.5 + phase * 1.6) * (0.6 + 0.4 * boost);
    vTwinkle = mix(1.0, 0.62 + 0.38 * sin(time * speed + phase * 40.0), twinkle);
    vColor = color;
    vMag = size;
    // size é a magnitude (0 = fraquinha, 1 = das mais brilhantes do céu).
    gl_PointSize = (1.8 + size * 24.0) * pixelRatio * (0.85 + 0.15 * boost);
    gl_Position = projectionMatrix * mv;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform vec3 tint;
  uniform float tintMix;
  uniform float boost;
  uniform float dim;
  varying float vTwinkle;
  varying vec3 vColor;
  varying float vMag;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    // Núcleo nítido + halo macio; as grandes ganham as quatro pontas de difração.
    float core = exp(-d * d * 180.0);
    float halo = exp(-d * 9.0) * 0.35;
    float spikes = 0.0;
    if (vMag > 0.72) {
      float sx = exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 7.0);
      float sy = exp(-abs(p.x) * 90.0) * exp(-abs(p.y) * 7.0);
      spikes = (sx + sy) * 0.55;
    }
    float a = (core + halo + spikes) * vTwinkle * (1.0 - dim);
    if (a < 0.01) discard;
    vec3 c = mix(vColor, tint, tintMix);
    gl_FragColor = vec4(c * (1.0 + 0.6 * core) * boost, a);
  }
`;

/** Temperatura de cor das estrelas: azuladas, brancas, amarelas e algumas alaranjadas. */
const STAR_COLORS = ["#aac4ff", "#cfdcff", "#f4f6ff", "#fff1d6", "#ffd9a8", "#ffbf8a"].map((c) => new THREE.Color(c));
const STAR_WEIGHTS = [0.16, 0.24, 0.28, 0.17, 0.1, 0.05];

function pickColor(r: number): THREE.Color {
  let acc = 0;
  for (let i = 0; i < STAR_WEIGHTS.length; i++) {
    acc += STAR_WEIGHTS[i]!;
    if (r < acc) return STAR_COLORS[i]!;
  }
  return STAR_COLORS[2]!;
}

/** Céu de fundo: milhares de estrelas num único draw call, com cor, magnitude e cintilação próprias. */
export function Starfield({ count = 1400, radius = 40, reduced = false }: { count?: number; radius?: number; reduced?: boolean }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const gl = useThree((s) => s.gl);
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    // Mesmo plano da galáxia da nebulosa: parte das estrelas se junta perto dele.
    const normal = new THREE.Vector3(-0.42, 0.88, 0).normalize();
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 6; tries++) {
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        v.set(s * Math.cos(theta), u, s * Math.sin(theta));
        // Aceita sempre fora da faixa com chance menor: a faixa fica mais cheia.
        if (Math.random() < 0.35 + 0.65 * Math.exp(-((v.dot(normal) / 0.3) ** 2))) break;
      }
      const r = radius * (0.75 + Math.random() * 0.25);
      positions.set([v.x * r, v.y * r, v.z * r], i * 3);
      // Magnitudes: muitas fracas, poucas brilhantes (uma lei de potência).
      sizes[i] = Math.pow(Math.random(), 5.5);
      phases[i] = Math.random();
      const c = pickColor(Math.random());
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, [count, radius]);

  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      tint: { value: new THREE.Color("#dfe6ff") },
      tintMix: { value: 0 },
      boost: { value: 1 },
      dim: { value: 0 },
      twinkle: { value: reduced ? 0.25 : 1 },
      pixelRatio: { value: 1 },
    }),
    [reduced],
  );
  const group = useRef<THREE.Points>(null);

  useFrame((state, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.004;
    // Segue os efeitos do céu com uma mola curta: o clarão sobe rápido, mas sem saltar.
    const k = 1 - Math.exp(-14 * Math.min(delta, 0.1));
    // O R3F clona os uniforms ao montar o material: mexe nos do material, não nos do useMemo.
    const u = (material.current?.uniforms ?? uniforms) as typeof uniforms;
    u.time.value = state.clock.elapsedTime;
    u.pixelRatio.value = gl.getPixelRatio();
    u.boost.value += (skyFx.boost - u.boost.value) * k;
    u.dim.value += (skyFx.dim - u.dim.value) * k;
    u.tintMix.value += (skyFx.tintMix - u.tintMix.value) * k;
    u.tint.value.lerp(skyFx.tint, k);
  });

  return (
    <points ref={group} geometry={geometry} frustumCulled={false} renderOrder={-9}>
      <shaderMaterial ref={material} vertexShader={STAR_VERTEX} fragmentShader={STAR_FRAGMENT} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

// ------------------------------------------------------------------ estrelas cadentes

const METEOR_FRAGMENT = /* glsl */ `
  uniform float life;
  varying vec2 vUv;
  void main() {
    // Cabeça clara à direita, cauda que some à esquerda; afina nas bordas.
    float along = vUv.x;
    float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float tail = pow(along, 2.4);
    float head = exp(-pow((1.0 - along) * 18.0, 2.0)) * 1.4;
    float fade = sin(3.14159 * clamp(life, 0.0, 1.0));
    float a = (tail + head) * pow(across, 3.0) * fade;
    gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * (1.0 + head), a);
  }
`;

/** De tempos em tempos uma estrela risca o céu, sempre do lado que a câmera vê. */
export function ShootingStars() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { life: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: METEOR_FRAGMENT,
      }),
    [],
  );
  const state = useRef({ next: 4 + Math.random() * 6, start: -1, from: new THREE.Vector3(), dir: new THREE.Vector3() });

  useFrame(({ clock, camera }) => {
    const m = mesh.current;
    if (!m) return;
    const t = clock.elapsedTime;
    const s = state.current;
    if (s.start < 0 && t > s.next) {
      // Começa num ponto do céu à frente da câmera, um pouco acima do centro.
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
      const up = new THREE.Vector3().crossVectors(right, forward).normalize();
      s.from
        .copy(camera.position)
        .addScaledVector(forward, 30)
        .addScaledVector(right, (Math.random() - 0.5) * 22)
        .addScaledVector(up, 4 + Math.random() * 8);
      const side = Math.random() < 0.5 ? -1 : 1;
      s.dir
        .copy(right)
        .multiplyScalar(side)
        .addScaledVector(up, -0.45 - Math.random() * 0.3)
        .normalize();
      s.start = t;
    }
    if (s.start < 0) {
      m.visible = false;
      return;
    }
    const life = (t - s.start) / 0.9;
    if (life >= 1) {
      s.start = -1;
      s.next = t + 7 + Math.random() * 11;
      m.visible = false;
      return;
    }
    m.visible = true;
    material.uniforms.life!.value = life;
    const length = 5.5;
    const head = s.from.clone().addScaledVector(s.dir, life * 16);
    m.position.copy(head).addScaledVector(s.dir, -length / 2);
    // Deita o risco na direção do movimento, de frente para a câmera.
    m.quaternion.copy(camera.quaternion);
    const screenDir = s.dir.clone().applyQuaternion(camera.quaternion.clone().invert());
    m.rotateZ(Math.atan2(screenDir.y, screenDir.x));
    m.scale.set(length, 0.09, 1);
  });

  return (
    <mesh ref={mesh} material={material} frustumCulled={false} visible={false} renderOrder={-8}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
