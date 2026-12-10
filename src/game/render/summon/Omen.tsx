import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { maxRarity, omenTimeline, phaseTime, useSummon } from "../../../store/summon";
import { useReducedMotion } from "../quality";
import { skyFx } from "../Starfield";
import { additive, clamp01, easeOut, OMEN_COLOR, QUAD, SKY, SOFT_DOT, SOFT_RING, span, STAR_CROSS, TRAIL, TRAIL_GEO } from "./fx";

/**
 * O presságio: estrelas cadentes (uma por puxada) que se encontram num clarão, com o segredo de cada
 * raridade:
 * - ★3: uma estrela azul-gelo e um sino;
 * - ★4: uma aurora violeta se abre atrás, com harpa;
 * - ★5: chuva de meteoros dourados, clarão de ouro (às vezes a estrela vem azul e vira ouro no voo);
 * - ★6: o céu inteiro apaga num silêncio de eclipse, e então uma supernova holográfica.
 */

const tmp = new THREE.Color();
const BLUE = new THREE.Color(OMEN_COLOR[3]);

interface Track {
  from: THREE.Vector3;
  to: THREE.Vector3;
  delay: number;
}

function makeTracks(count: number, fly: number, spreadX = 1): Track[] {
  return Array.from({ length: count }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    return {
      from: SKY.clone().add(new THREE.Vector3(side * (1.6 + Math.random() * 1.6) * spreadX, 2.4 + Math.random() * 1.6, 0.4 - Math.random() * 0.8)),
      to: SKY.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.35, 0)),
      delay: fly + i * 0.075 + Math.random() * 0.05,
    };
  });
}

/** Cor da estrela agora: holográfica na ★6, e a troca azul → ouro da ★5. */
function omenColor(rarity: number, t: number, turn: number, fakeOut: boolean, out: THREE.Color): THREE.Color {
  if (rarity === 6) return out.setHSL((t * 0.55) % 1, 0.85, 0.68);
  if (rarity === 5 && fakeOut && t < turn) return out.copy(BLUE);
  return out.set(OMEN_COLOR[rarity as 3 | 4 | 5 | 6]);
}

function ShootingStars({ tracks, flight, color }: { tracks: Track[]; flight: number; color(t: number, out: THREE.Color): THREE.Color }) {
  const group = useRef<THREE.Group>(null);
  const head = useMemo(() => additive(SOFT_DOT, "#ffffff", 2.4), []);
  const tail = useMemo(() => additive(TRAIL, "#ffffff", 1.8), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const t = phaseTime();
    color(t, tmp);
    head.color.copy(tmp).multiplyScalar(2.6);
    tail.color.copy(tmp).multiplyScalar(1.9);
    group.current?.children.forEach((star, i) => {
      const track = tracks[i]!;
      const local = span(t, track.delay, track.delay + flight);
      star.visible = local > 0 && local < 1;
      if (!star.visible) return;
      // Acelera no fim, como quem cai.
      const k = Math.pow(local, 1.5);
      star.position.copy(track.from).lerp(track.to, k);
      star.quaternion.copy(camera.quaternion);
      dir.copy(track.to).sub(track.from).applyQuaternion(camera.quaternion.clone().invert());
      const trail = star.children[1]!;
      trail.rotation.z = Math.atan2(dir.y, dir.x);
      trail.scale.set(0.5 + k * 1.3, 0.09, 1);
    });
  });
  return (
    <group ref={group}>
      {tracks.map((_, i) => (
        <group key={i} visible={false}>
          <mesh geometry={QUAD} material={head} scale={0.42} />
          <mesh geometry={TRAIL_GEO} material={tail} />
        </group>
      ))}
    </group>
  );
}

/** O clarão onde as estrelas se encontram: núcleo branco, halo na cor da raridade, cruz e ondas. */
function Burst({ at, rarity, reduced }: { at: number; rarity: number; reduced: boolean }) {
  const core = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const cross = useRef<THREE.Mesh>(null);
  const rings = useRef<THREE.Group>(null);
  const coreMat = useMemo(() => additive(SOFT_DOT, "#ffffff", 2), []);
  const haloMat = useMemo(() => additive(SOFT_DOT, "#ffffff", 1), []);
  const crossMat = useMemo(() => additive(STAR_CROSS, "#ffffff", 2), []);
  const ringMats = useMemo(() => [0, 1, 2].map(() => additive(SOFT_RING, "#ffffff", 1)), []);
  const size = rarity === 6 ? 6.5 : rarity === 5 ? 4.4 : rarity === 4 ? 3.1 : 2.3;
  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFrame(({ camera, clock }) => {
    const t = phaseTime() - at;
    const life = t < 0 ? 0 : 1 - clamp01(t / (rarity === 6 ? 1.7 : 1.2));
    const grow = easeOut(clamp01(t / 0.45));
    const hue = rarity === 6 ? tmp.setHSL((clock.elapsedTime * 0.5) % 1, 0.9, 0.68) : tmp.set(OMEN_COLOR[rarity as 3 | 4 | 5 | 6]);
    for (const mesh of [core.current, halo.current, cross.current]) {
      if (!mesh) continue;
      mesh.visible = t >= 0 && life > 0;
      mesh.quaternion.copy(camera.quaternion);
    }
    const scale = reduced ? 0.45 : 1;
    // O núcleo explode e encolhe rápido; o halo colorido fica e se abre devagar.
    core.current?.scale.setScalar((0.3 + grow * size * 0.42) * scale);
    coreMat.color.copy(white).multiplyScalar(2.2 * Math.pow(life, 3));
    halo.current?.scale.setScalar((0.5 + grow * size * 1.15) * scale);
    haloMat.color.copy(hue).multiplyScalar(1.15 * life * life);
    if (cross.current) {
      cross.current.scale.setScalar((0.5 + grow * size * 1.25) * scale);
      cross.current.rotation.z += 0.004;
      crossMat.color.copy(hue).lerp(white, 0.55).multiplyScalar(1.8 * life * life);
    }
    rings.current?.children.forEach((ring, i) => {
      const local = t - i * 0.14;
      const k = clamp01(local / 1);
      ring.visible = !reduced && local > 0 && k < 1 && (rarity >= 4 || i === 0) && (rarity >= 5 || i < 2);
      ring.quaternion.copy(camera.quaternion);
      ring.scale.setScalar(0.4 + easeOut(k) * size * (1.1 + i * 0.25));
      ringMats[i]!.color.copy(hue).lerp(white, 0.25).multiplyScalar(0.9 * Math.pow(1 - k, 1.6));
    });
  });
  return (
    <group position={SKY}>
      <mesh ref={halo} geometry={QUAD} material={haloMat} visible={false} renderOrder={3} />
      <mesh ref={core} geometry={QUAD} material={coreMat} visible={false} renderOrder={4} />
      <mesh ref={cross} geometry={QUAD} material={crossMat} visible={false} renderOrder={4} />
      <group ref={rings}>
        {ringMats.map((m, i) => (
          <mesh key={i} geometry={QUAD} material={m} visible={false} renderOrder={3} />
        ))}
      </group>
    </group>
  );
}

/** ★6: raios de luz arco-íris saindo da supernova. */
function SupernovaRays({ at }: { at: number }) {
  const group = useRef<THREE.Group>(null);
  const mats = useMemo(() => Array.from({ length: 14 }, () => additive(SOFT_DOT, "#ffffff", 2)), []);
  const angles = useMemo(() => mats.map((_, i) => (i / mats.length) * Math.PI * 2 + Math.random() * 0.2), [mats]);
  useFrame(({ camera, clock }) => {
    const t = phaseTime() - at;
    const g = group.current;
    if (!g) return;
    g.visible = t > 0 && t < 1.8;
    g.quaternion.copy(camera.quaternion);
    g.rotation.z += 0.002;
    const life = 1 - clamp01(t / 1.8);
    g.children.forEach((ray, i) => {
      const len = easeOut(clamp01(t / 0.6)) * (5 + (i % 3) * 1.6);
      ray.scale.set(0.12, len, 1);
      ray.position.set(Math.cos(angles[i]!) * len * 0.5, Math.sin(angles[i]!) * len * 0.5, 0);
      ray.rotation.z = angles[i]! - Math.PI / 2;
      mats[i]!.color.setHSL((i / mats.length + clock.elapsedTime * 0.3) % 1, 0.9, 0.7).multiplyScalar(2.2 * life);
    });
  });
  return (
    <group position={SKY}>
      <group ref={group} visible={false}>
        {mats.map((m, i) => (
          <mesh key={i} geometry={QUAD} material={m} />
        ))}
      </group>
    </group>
  );
}

const AURORA_VERTEX = /* glsl */ `
  uniform float time;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.y += sin(p.x * 0.9 + time * 1.3) * 0.35 + sin(p.x * 2.1 - time * 0.8) * 0.12;
    p.z += sin(p.x * 0.6 + time) * 0.4;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const AURORA_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float x = vUv.x * 13.0;
    float y = vUv.y;
    // A borda de baixo acesa e nítida; para cima, a cortina se desfaz.
    float curtain = smoothstep(0.0, 0.07, y) * exp(-y * 2.6);
    // Estrias finas que escorrem, dobradas por uma onda lenta.
    float fold = sin(x * 0.7 + time * 0.5) * 1.6;
    float rays = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(x * 7.0 + fold + time * 0.9), 3.0);
    rays *= 0.75 + 0.25 * sin(x * 19.0 - time * 1.7);
    float bands = 0.55 + 0.45 * sin(x * 0.45 - time * 0.35);
    float edge = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
    vec3 low = vec3(0.3, 1.0, 0.75);
    vec3 high = vec3(0.72, 0.42, 1.0);
    vec3 color = mix(low, high, smoothstep(0.05, 0.5, y));
    gl_FragColor = vec4(color * 1.5, curtain * rays * bands * edge * strength);
  }
`;

/** ★4: cortina de aurora violeta e verde ondulando atrás das estrelas. */
function Aurora({ until }: { until: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, strength: { value: 0 } },
        vertexShader: AURORA_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const geometry = useMemo(() => new THREE.PlaneGeometry(13, 4.2, 128, 1), []);
  useFrame(({ clock }) => {
    const t = phaseTime();
    material.uniforms.time!.value = clock.elapsedTime;
    material.uniforms.strength!.value = 0.95 * span(t, 0.1, 0.9) * (1 - span(t, until - 0.5, until + 0.4));
  });
  return <mesh geometry={geometry} material={material} position={[SKY.x, SKY.y - 0.2, SKY.z - 2.5]} rotation={[0.2, 0, -0.1]} />;
}

/** ★5: chuva de meteoros dourados cruzando o céu. */
function MeteorShower({ from, to }: { from: number; to: number }) {
  const tracks = useMemo(
    () =>
      Array.from({ length: 18 }, () => {
        const start = new THREE.Vector3(SKY.x + 1 + Math.random() * 4.5, SKY.y + 2.2 + Math.random() * 2.5, SKY.z - 1.5 - Math.random() * 2);
        const travel = new THREE.Vector3(-3.2 - Math.random(), -2.4 - Math.random(), 0);
        return { from: start, to: start.clone().add(travel), delay: from + Math.random() * (to - from) };
      }),
    [from, to],
  );
  return <ShootingStars tracks={tracks} flight={0.55} color={(_, out) => out.set(OMEN_COLOR[5])} />;
}

/** Clarão de tela cheia (um plano colado na frente da câmera). */
function ScreenFlash({ at, color, peak, length }: { at: number; color: string; peak: number; length: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [color],
  );
  const forward = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const t = phaseTime() - at;
    const m = mesh.current;
    if (!m) return;
    const o = t < 0 ? 0 : t < 0.06 ? (t / 0.06) * peak : peak * Math.pow(1 - clamp01((t - 0.06) / length), 2);
    m.visible = o > 0.005;
    material.opacity = o;
    camera.getWorldDirection(forward);
    m.position.copy(camera.position).addScaledVector(forward, 0.3);
    m.quaternion.copy(camera.quaternion);
  });
  return <mesh ref={mesh} geometry={QUAD} material={material} scale={3} renderOrder={50} visible={false} />;
}

export function Omen() {
  const results = useSummon((s) => s.results);
  const fakeOut = useSummon((s) => s.fakeOut);
  const reduced = useReducedMotion();
  const rarity = maxRarity(results);
  const tl = useMemo(() => omenTimeline(rarity, reduced), [rarity, reduced]);
  const count = Math.min(10, Math.max(1, results.length));
  const tracks = useMemo(() => makeTracks(count, tl.fly, rarity === 6 ? 1.3 : 1), [count, tl.fly, rarity]);

  // O céu acompanha o presságio: brilha, apaga (★6) e ganha a cor da raridade no clarão.
  useFrame(({ clock }) => {
    const t = phaseTime();
    const burst = t < tl.burst ? 0 : Math.pow(1 - clamp01((t - tl.burst) / 1.4), 2);
    const color = tmp.set(OMEN_COLOR[rarity]);
    if (reduced) {
      skyFx.boost = 1.5;
      skyFx.dim = 0;
      skyFx.glow.setRGB(0, 0, 0);
      return;
    }
    if (rarity === 6) {
      const dark = t < tl.burst ? span(t, 0.05, 0.45) : 1 - span(t, tl.burst, tl.burst + 0.7);
      skyFx.dim = t < tl.blackout ? 0.97 * dark : t < tl.burst ? 0.9 : 0.97 * dark;
      skyFx.boost = t < tl.burst ? 1.4 : 1.6 + 3.2 * burst;
      skyFx.tintMix = t < tl.burst ? 0 : 1;
      skyFx.tint.setHSL((clock.elapsedTime * 0.25) % 1, 0.8, 0.72);
      skyFx.glow.copy(tmp.setHSL((clock.elapsedTime * 0.25) % 1, 0.7, 0.5)).multiplyScalar(0.22 * burst);
      return;
    }
    skyFx.dim = 0;
    skyFx.tintMix = 0;
    // "O céu com as estrelas brilha": tudo cintila mais forte enquanto as estrelas caem.
    skyFx.boost = 1.9 + burst * (rarity >= 5 ? 2 : 1);
    const ambient = rarity === 4 ? 0.06 * span(t, 0.2, 1) : 0;
    skyFx.glow.copy(color).multiplyScalar(ambient + burst * (rarity === 5 ? 0.12 : rarity === 4 ? 0.09 : 0.05));
  });

  const starColor = (t: number, out: THREE.Color) => omenColor(rarity, t, tl.turn, fakeOut, out);
  return (
    <group>
      <ShootingStars tracks={tracks} flight={tl.flight} color={starColor} />
      <Burst at={tl.burst} rarity={rarity} reduced={reduced} />
      {!reduced && rarity === 4 && <Aurora until={tl.end} />}
      {!reduced && rarity === 5 && <MeteorShower from={tl.fly + 0.4} to={tl.burst + 0.7} />}
      {!reduced && rarity === 6 && <SupernovaRays at={tl.burst} />}
      {!reduced && rarity === 5 && fakeOut && <ScreenFlash at={tl.turn} color="#ffd36b" peak={0.18} length={0.3} />}
      {!reduced && <ScreenFlash at={tl.burst} color={rarity === 6 ? "#ffffff" : OMEN_COLOR[rarity]} peak={rarity === 6 ? 0.85 : rarity === 5 ? 0.38 : 0.16} length={rarity === 6 ? 0.8 : 0.35} />}
    </group>
  );
}
