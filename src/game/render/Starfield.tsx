import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const vertex = /* glsl */ `
  attribute float size;
  attribute float phase;
  uniform float time;
  varying float vTwinkle;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vTwinkle = 0.55 + 0.45 * sin(time * (0.6 + phase * 1.7) + phase * 40.0);
    gl_PointSize = size * (300.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 tint;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(tint * vTwinkle * 1.6, core * core * vTwinkle);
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

  const uniforms = useMemo(() => ({ time: { value: 0 }, tint: { value: new THREE.Color("#dfe6ff") } }), []);
  const group = useRef<THREE.Points>(null);

  useFrame((state, delta) => {
    if (material.current) material.current.uniforms.time!.value = state.clock.elapsedTime;
    if (group.current) group.current.rotation.y += delta * 0.006;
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
        uniforms: {},
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            float h = vDir.y * 0.5 + 0.5;
            vec3 deep = vec3(0.027, 0.043, 0.12);
            vec3 mid = vec3(0.09, 0.1, 0.3);
            vec3 col = mix(mid, deep, smoothstep(0.35, 0.9, h));
            float band = exp(-pow((vDir.y - 0.12 + 0.25 * vDir.x) * 3.2, 2.0));
            col += vec3(0.22, 0.12, 0.38) * band * 0.55;
            col += vec3(0.35, 0.22, 0.08) * exp(-pow((vDir.x - 0.6) * 2.5, 2.0) - pow((vDir.y - 0.25) * 3.0, 2.0)) * 0.35;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [],
  );
  return (
    <mesh material={material} frustumCulled={false}>
      <sphereGeometry args={[60, 24, 16]} />
    </mesh>
  );
}
