import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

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

const vertex = /* glsl */ `
  attribute float size;
  attribute float phase;
  uniform float time;
  uniform float boost;
  varying float vTwinkle;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vTwinkle = 0.55 + 0.45 * sin(time * (0.6 + phase * 1.7) * (0.6 + 0.4 * boost) + phase * 40.0);
    gl_PointSize = size * (300.0 / -mv.z) * (0.8 + 0.2 * boost);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 tint;
  uniform vec3 tint2;
  uniform float tintMix;
  uniform float boost;
  uniform float dim;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    vec3 color = mix(tint, tint2, tintMix);
    gl_FragColor = vec4(color * vTwinkle * 1.6 * boost, core * core * vTwinkle * (1.0 - dim));
  }
`;

/** Céu de fundo: milhares de estrelas num único draw call, cintilando no shader. */
export function Starfield({ count = 1400, radius = 40 }: { count?: number; radius?: number }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Distribuição uniforme numa casca esférica.
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const r = radius * (0.7 + Math.random() * 0.3);
      const s = Math.sqrt(1 - u * u);
      positions.set([r * s * Math.cos(theta), r * u, r * s * Math.sin(theta)], i * 3);
      sizes[i] = Math.random() < 0.06 ? 2.6 + Math.random() * 2 : 0.6 + Math.random() * 1.3;
      phases[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
    return g;
  }, [count, radius]);

  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      tint: { value: new THREE.Color("#dfe6ff") },
      tint2: { value: new THREE.Color("#dfe6ff") },
      tintMix: { value: 0 },
      boost: { value: 1 },
      dim: { value: 0 },
    }),
    [],
  );
  const group = useRef<THREE.Points>(null);

  useFrame((state, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.006;
    // Segue os efeitos do céu com uma mola curta: o clarão sobe rápido, mas sem saltar.
    const k = 1 - Math.exp(-14 * Math.min(delta, 0.1));
    // O R3F clona os uniforms ao montar o material: mexe nos do material, não nos do useMemo.
    const u = (material.current?.uniforms ?? uniforms) as typeof uniforms;
    u.time.value = state.clock.elapsedTime;
    u.boost.value += (skyFx.boost - u.boost.value) * k;
    u.dim.value += (skyFx.dim - u.dim.value) * k;
    u.tintMix.value += (skyFx.tintMix - u.tintMix.value) * k;
    u.tint2.value.lerp(skyFx.tint, k);
  });

  return (
    <points ref={group} geometry={geometry} frustumCulled={false}>
      <shaderMaterial ref={material} vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

/** Nebulosa: esfera grande pintada por dentro com um degradê violeta e ouro. */
export function Nebula() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { dim: { value: 0 }, glow: { value: new THREE.Color(0, 0, 0) } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float dim;
          uniform vec3 glow;
          varying vec3 vDir;
          void main() {
            float h = vDir.y * 0.5 + 0.5;
            // Quase preto azulado, com uma faixa de Via Láctea violeta e um sopro de ouro e azul-petróleo.
            vec3 deep = vec3(0.014, 0.02, 0.05);
            vec3 mid = vec3(0.05, 0.058, 0.15);
            vec3 col = mix(mid, deep, smoothstep(0.35, 0.9, h));
            float band = exp(-pow((vDir.y - 0.12 + 0.25 * vDir.x) * 3.2, 2.0));
            col += vec3(0.16, 0.09, 0.3) * band * 0.5;
            col += vec3(0.3, 0.2, 0.08) * exp(-pow((vDir.x - 0.6) * 2.5, 2.0) - pow((vDir.y - 0.25) * 3.0, 2.0)) * 0.28;
            col += vec3(0.03, 0.12, 0.14) * exp(-pow((vDir.x + 0.7) * 2.2, 2.0) - pow((vDir.y + 0.05) * 2.6, 2.0)) * 0.6;
            // Clarão vindo de cima (onde a cinemática acontece), mais forte no alto.
            col += glow * (0.35 + 0.65 * smoothstep(-0.2, 0.8, vDir.y));
            gl_FragColor = vec4(col * (1.0 - dim), 1.0);
          }
        `,
      }),
    [],
  );
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-14 * Math.min(delta, 0.1));
    const u = material.uniforms;
    u.dim!.value += (skyFx.dim - u.dim!.value) * k;
    (u.glow!.value as THREE.Color).lerp(skyFx.glow, k);
  });
  return (
    <mesh material={material} frustumCulled={false}>
      <sphereGeometry args={[60, 24, 16]} />
    </mesh>
  );
}
