import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { phaseTime, revealTimeline, signatureStar, starMoment, useSummon } from "../../../store/summon";
import type { Rarity } from "../../core/types";
import { CONSTELLATIONS, starColor, starSize } from "../../data/constellations";
import type { HeroId } from "../../data/heroes";
import { Figurine } from "../Figurine";
import { useReducedMotion } from "../quality";
import { skyFx } from "../Starfield";
import { additive, clamp01, easeInOut, easeOut, OMEN_COLOR, QUAD, SKY, SKY_SIZE, SOFT_DOT, SOFT_RING, span, STAR_CROSS } from "./fx";

/**
 * A revelação de um herói: a constelação dele se desenha no céu (estrela por estrela, depois as
 * linhas), a estrela mais famosa brilha com o nome, tudo vira um ponto de luz, um feixe desce até o
 * altar e o herói desce dentro dele. Segredos das ★5+: as Três Marias acendem em fila antes do Órion,
 * o coração de Antares bate antes do Escorpião, e o trono gira em volta do W da Cassiopeia.
 */

const tmp = new THREE.Color();
/** Cinturão do Órion, na ordem em que acendem (Alnitak, Alnilam, Mintaka). */
const BELT = ["Alnitak", "Alnilam", "Mintaka"];

function egg(heroId: HeroId, rarity: Rarity): "orion" | "escorpiao" | "cassiopeia" | null {
  if (rarity < 5) return null;
  return heroId === "orion" || heroId === "escorpiao" || heroId === "cassiopeia" ? heroId : null;
}

function Label({ text, at, until, position, tone = "#fff3c4" }: { text: string; at: number; until: number; position: [number, number, number]; tone?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const t = phaseTime();
    if (ref.current) ref.current.style.opacity = String(span(t, at, at + 0.25) * (1 - span(t, until - 0.25, until)));
  });
  return (
    <Html position={position} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
      <div
        ref={ref}
        className="display whitespace-nowrap text-[15px] tracking-[0.32em] uppercase"
        style={{ opacity: 0, color: tone, textShadow: `0 0 14px ${tone}88, 0 0 3px #000, 0 1px 2px #000` }}
      >
        {text}
      </div>
    </Html>
  );
}

function SkyConstellation({ heroId, rarity }: { heroId: HeroId; rarity: Rarity }) {
  const reduced = useReducedMotion();
  const tl = useMemo(() => revealTimeline(heroId, rarity, reduced), [heroId, rarity, reduced]);
  const data = CONSTELLATIONS[heroId]!;
  const special = reduced ? null : egg(heroId, rarity);
  const color = OMEN_COLOR[rarity];
  const points = useMemo(() => data.stars.map((s) => new THREE.Vector3((s.x - data.width / 2) * SKY_SIZE, (data.height / 2 - s.y) * SKY_SIZE, 0)), [data]);
  const signature = signatureStar(heroId);

  /** Quando cada estrela acende (as do segredo acendem antes). */
  const lightAt = useMemo(() => {
    const times = data.stars.map((_, i) => starMoment(tl, i, data.stars.length));
    if (special === "orion") BELT.forEach((name, k) => {
      const i = data.stars.findIndex((s) => s.name === name);
      if (i >= 0) times[i] = tl.egg[0] + 0.1 + k * 0.22;
    });
    if (special === "escorpiao") times[0] = tl.egg[0] + 0.02;
    return times;
  }, [data, tl, special]);

  const lines = useMemo(
    () =>
      data.lines.map(([a, b]) => {
        const from = points[a]!;
        const to = points[b]!;
        return { from, to, length: from.distanceTo(to), angle: Math.atan2(to.y - from.y, to.x - from.x) };
      }),
    [data, points],
  );

  const root = useRef<THREE.Group>(null);
  const cores = useRef<(THREE.Mesh | null)[]>([]);
  const halos = useRef<(THREE.Mesh | null)[]>([]);
  const lineRefs = useRef<(THREE.Mesh | null)[]>([]);
  const flare = useRef<THREE.Mesh>(null);
  const throne = useRef<THREE.Group>(null);

  const coreMats = useMemo(() => data.stars.map((s) => additive(SOFT_DOT, starColor(s.bv), 2.8)), [data]);
  const haloMat = useMemo(() => additive(SOFT_DOT, color, 0.9), [color]);
  const lineMat = useMemo(() => additive(null, color, 1.5), [color]);
  const flareMat = useMemo(() => additive(STAR_CROSS, "#ffffff", 2.6), []);
  const throneMat = useMemo(() => additive(null, "#ffd36b", 1.6), []);
  const throneTicks = useMemo(() => Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2), []);
  const heartMat = useMemo(() => (special === "escorpiao" ? additive(SOFT_DOT, "#ff3b3b", 2.2) : null), [special]);

  // Nos segredos, o céu começa aproximado no detalhe (o cinturão, o coração) e se abre para a
  // constelação inteira enquanto as outras estrelas acendem. Só escala: o desenho não deforma.
  const focus = useMemo(() => {
    if (special === "orion") {
      const belt = BELT.map((name) => data.stars.findIndex((s) => s.name === name)).filter((i) => i >= 0);
      if (belt.length) return { at: belt.reduce((acc, i) => acc.add(points[i]!), new THREE.Vector3()).multiplyScalar(1 / belt.length), zoom: 2.3 };
    }
    if (special === "escorpiao") return { at: points[0]!.clone(), zoom: 1.7 };
    return null;
  }, [special, data, points]);
  const offset = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, clock }) => {
    const t = phaseTime();
    const g = root.current;
    if (!g) return;
    g.quaternion.copy(camera.quaternion);
    // Colapso: tudo encolhe para o centro, brilhando, e some num ponto.
    const collapse = span(t, tl.collapse[0], tl.collapse[1]);
    const zoom = focus ? 1 + (focus.zoom - 1) * (1 - easeInOut(span(t, tl.stars[0] - 0.2, tl.stars[0] + 0.7))) : 1;
    g.scale.setScalar(zoom * (1 - Math.pow(collapse, 2) * 0.97));
    if (focus) g.position.copy(offset.copy(focus.at).multiplyScalar(-(zoom - 1)).applyQuaternion(camera.quaternion));
    g.visible = t < tl.collapse[1] + 0.05;
    const boostAll = 1 + collapse * 1.5;

    data.stars.forEach((s, i) => {
      const local = span(t, lightAt[i]!, lightAt[i]! + 0.28);
      const pop = local === 0 ? 0 : local < 1 ? Math.sin(local * Math.PI) * 0.6 + local : 1;
      // Com zoom, as posições se afastam mas o brilho de cada estrela mantém o tamanho na tela.
      let size = (starSize(s.mag) * 0.15 * pop) / zoom;
      if (special === "escorpiao" && i === 0) {
        // Lub-dub: duas batidas, duas vezes.
        const beats = [0.05, 0.25, 0.6, 0.8].map((d) => tl.egg[0] + d);
        const beat = beats.reduce((acc, b) => Math.max(acc, Math.exp(-Math.pow((t - b) * 14, 2))), 0);
        size *= 1 + beat * 1.4;
        if (heartMat) heartMat.color.set("#ff3b3b").multiplyScalar(1.6 + beat * 2);
      }
      const core = cores.current[i];
      if (core) {
        core.visible = pop > 0;
        core.scale.setScalar(size * 1.5);
        coreMats[i]!.color.set(starColor(s.bv)).multiplyScalar(2.6 * boostAll);
      }
      const halo = halos.current[i];
      if (halo) {
        halo.visible = pop > 0;
        halo.scale.setScalar(size * 3.3 * (0.9 + 0.1 * Math.sin(clock.elapsedTime * 3 + i)));
      }
    });
    // ★6: halos e linhas em holográfico, passeando pelas cores.
    if (rarity === 6) {
      tmp.setHSL((clock.elapsedTime * 0.12) % 1, 0.75, 0.72);
      haloMat.color.copy(tmp).multiplyScalar(0.9);
      lineMat.color.copy(tmp).multiplyScalar(1.5);
    }

    lines.forEach((line, i) => {
      const mesh = lineRefs.current[i];
      if (!mesh) return;
      const local = clamp01((span(t, tl.lines[0], tl.lines[1]) * lines.length - i) * 1.6);
      mesh.visible = local > 0;
      const length = line.length * easeOut(local);
      mesh.scale.set(length, special === "cassiopeia" && t > tl.lines[1] ? 0.032 : 0.02, 1);
      mesh.position.set(line.from.x + Math.cos(line.angle) * length * 0.5, line.from.y + Math.sin(line.angle) * length * 0.5, -0.01);
      mesh.rotation.z = line.angle;
    });
    // No W da Cassiopeia as linhas viram ouro quando o trono aparece.
    if (special === "cassiopeia") lineMat.color.set(t > tl.lines[1] ? "#ffd36b" : color).multiplyScalar(1.6);

    if (flare.current) {
      const f = t - tl.flare;
      flare.current.visible = f > 0 && f < 1.2;
      const k = clamp01(f / 0.25);
      flare.current.scale.setScalar((0.3 + easeOut(k) * 1.5) * (1 - clamp01((f - 0.25) / 0.95) * 0.6));
      flare.current.rotation.z = f * 0.4;
      flareMat.color.set("#ffffff").multiplyScalar(2.6 * (1 - clamp01((f - 0.2) / 1)));
    }

    if (throne.current) {
      const show = span(t, tl.lines[1] - 0.1, tl.lines[1] + 0.35);
      throne.current.visible = show > 0;
      throne.current.scale.setScalar(0.85 + show * 0.15);
      throne.current.rotation.z = -(t - tl.lines[1]) * 0.9;
      throneMat.opacity = show;
    }
  });

  const sig = points[signature]!;
  const belt = special === "orion" ? BELT.map((name) => data.stars.findIndex((s) => s.name === name)).filter((i) => i >= 0) : [];
  const beltMid = belt.length ? belt.reduce((acc, i) => acc.add(points[i]!), new THREE.Vector3()).multiplyScalar(1 / belt.length) : null;
  const radius = Math.max(data.width, data.height) * SKY_SIZE * 0.62;

  return (
    <group position={SKY}>
      <group ref={root}>
        {lines.map((_, i) => (
          <mesh key={`l${i}`} ref={(m) => void (lineRefs.current[i] = m)} geometry={QUAD} material={lineMat} visible={false} />
        ))}
        {data.stars.map((_, i) => (
          <group key={`s${i}`} position={points[i]}>
            <mesh ref={(m) => void (halos.current[i] = m)} geometry={QUAD} material={special === "escorpiao" && i === 0 && heartMat ? heartMat : haloMat} visible={false} />
            <mesh ref={(m) => void (cores.current[i] = m)} geometry={QUAD} material={coreMats[i]} visible={false} />
          </group>
        ))}
        <mesh ref={flare} geometry={QUAD} material={flareMat} position={sig} visible={false} />
        {special === "cassiopeia" && (
          <group ref={throne} visible={false}>
            <mesh material={throneMat}>
              <ringGeometry args={[radius, radius + 0.025, 96]} />
            </mesh>
            <mesh material={throneMat}>
              <ringGeometry args={[radius * 0.9, radius * 0.9 + 0.012, 96]} />
            </mesh>
            {throneTicks.map((a, i) => (
              <mesh key={i} geometry={QUAD} material={throneMat} position={[Math.cos(a) * radius * 0.95, Math.sin(a) * radius * 0.95, 0]} rotation={[0, 0, a]} scale={[i % 6 === 0 ? 0.16 : 0.07, 0.014, 1]} />
            ))}
          </group>
        )}
        {data.stars[signature]?.name && (
          <Label text={data.stars[signature]!.name!} at={tl.flare} until={tl.collapse[0] + 0.1} position={[sig.x, sig.y - 0.42, 0]} />
        )}
        {special === "orion" && beltMid && <Label text="As Três Marias" at={tl.egg[0] + 0.3} until={tl.stars[0] + 0.3} position={[beltMid.x, beltMid.y - 0.4, 0]} />}
        {special === "escorpiao" && <Label text="Coração Rubro" at={tl.egg[0] + 0.15} until={tl.stars[0] + 0.2} position={[points[0]!.x, points[0]!.y + 0.38, 0]} tone="#ffb0a0" />}
      </group>
    </group>
  );
}

const PILLAR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const PILLAR_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float time;
  varying vec2 vUv;
  void main() {
    // Mais forte no pé, esfumando no alto; faixas de energia subindo.
    float fade = pow(1.0 - vUv.y, 0.7) * smoothstep(0.0, 0.04, vUv.y);
    float bands = 0.75 + 0.25 * sin(vUv.y * 40.0 - time * 7.0) * sin(vUv.x * 18.0 + time);
    float edge = 0.45 + 0.55 * pow(abs(sin(vUv.x * 3.14159)), 2.0);
    gl_FragColor = vec4(color * 1.6, fade * bands * edge * strength);
  }
`;

const LINE_DIR = new THREE.Vector3().copy(SKY).negate();
const LINE_LENGTH = LINE_DIR.length();
const LINE_QUAT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), LINE_DIR.clone().normalize().negate());
const PILLAR_GEO = new THREE.CylinderGeometry(0.28, 0.62, LINE_LENGTH + 0.8, 32, 1, true).translate(0, (LINE_LENGTH + 0.8) / 2, 0);
const CORE_GEO = new THREE.CylinderGeometry(0.05, 0.12, LINE_LENGTH + 0.8, 16, 1, true).translate(0, (LINE_LENGTH + 0.8) / 2, 0);
const ORIGIN = new THREE.Vector3();

function pillarMaterial(color: string) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 0 }, time: { value: 0 } },
    vertexShader: PILLAR_VERTEX,
    fragmentShader: PILLAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** O feixe de luz, o herói descendo e o impacto no altar. */
function Descent({ heroId, rarity }: { heroId: HeroId; rarity: Rarity }) {
  const reduced = useReducedMotion();
  const tl = useMemo(() => revealTimeline(heroId, rarity, reduced), [heroId, rarity, reduced]);
  const color = OMEN_COLOR[rarity];
  const hero = useRef<THREE.Group>(null);
  const shocks = useRef<THREE.Group>(null);
  const motes = useRef<THREE.Points>(null);
  const groundGlow = useRef<THREE.Mesh>(null);
  const pillar = useRef<THREE.Group>(null);
  const beam = useMemo(() => pillarMaterial(color), [color]);
  const core = useMemo(() => pillarMaterial("#ffffff"), []);
  const shockMats = useMemo(() => [0, 1].map(() => additive(SOFT_RING, color, 1.5)), [color]);
  const point = useMemo(() => new THREE.Vector3(), []);
  const groundMat = useMemo(() => additive(SOFT_DOT, color, 1.8), [color]);
  const moteGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 40;
    const positions = new Float32Array(n * 3);
    const seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) seeds[i] = Math.random();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.userData.seeds = seeds;
    return g;
  }, []);
  const moteMat = useMemo(
    () => new THREE.PointsMaterial({ map: SOFT_DOT, color: new THREE.Color(color).multiplyScalar(2), size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [color],
  );
  // Cada herói revelado monta um Descent novo: sem isto, as faíscas de todos ficavam na placa.
  useEffect(() => () => moteGeo.dispose(), [moteGeo]);

  useFrame(({ clock }) => {
    const t = phaseTime();
    const time = clock.elapsedTime;
    // Feixe: acende no colapso, segura na descida e se desfaz depois do pouso.
    const strength = span(t, tl.collapse[0] + 0.1, tl.collapse[1]) * (1 - span(t, tl.land + 0.15, tl.land + 1.2));
    beam.uniforms.strength!.value = strength * 0.9;
    core.uniforms.strength!.value = strength * 1.1;
    // Apagado, o feixe nem é desenhado (ele cobre meia tela: no celular, isso pesa).
    if (pillar.current) pillar.current.visible = strength > 0.002;
    beam.uniforms.time!.value = core.uniforms.time!.value = time;

    // O herói desce pelo feixe, girando devagar até parar de frente.
    const p = span(t, tl.descend[0], tl.descend[1]);
    const h = hero.current;
    if (h) {
      const travel = easeOut(p);
      h.visible = t >= tl.descend[0];
      h.position.copy(SKY).lerp(ORIGIN, travel);
      h.scale.setScalar(1.35 * (0.5 + 0.5 * easeOut(clamp01(p / 0.35))));
      h.rotation.y = reduced ? 0 : Math.pow(1 - travel, 2) * Math.PI * 2.2;
    }

    // Impacto: dois anéis no chão do altar e um clarão rasteiro.
    const since = t - tl.land;
    shocks.current?.children.forEach((ring, i) => {
      const local = since - i * 0.14;
      const k = clamp01(local / 0.85);
      ring.visible = !reduced && local > 0 && k < 1;
      ring.scale.setScalar(0.8 + easeOut(k) * (3.4 + rarity * 0.5));
      shockMats[i]!.color.set(color).multiplyScalar(1.8 * Math.pow(1 - k, 1.5));
    });
    if (groundGlow.current) {
      const g = since < 0 ? strength * 0.5 : Math.max(strength * 0.5, 1 - clamp01(since / 0.9));
      groundGlow.current.visible = g > 0.01;
      groundGlow.current.scale.setScalar(1.6 + g * 1.6);
      groundMat.color.set(color).multiplyScalar(1.8 * g);
    }

    // Faíscas caindo dentro do feixe enquanto ele existe.
    const m = motes.current;
    if (m) {
      m.visible = !reduced && strength > 0.05;
      const pos = moteGeo.attributes.position as THREE.BufferAttribute;
      const seeds = moteGeo.userData.seeds as Float32Array;
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i]!;
        const fall = (time * (0.25 + s * 0.35) + s) % 1;
        point.copy(SKY).lerp(ORIGIN, fall);
        const a = s * 40 + time * (0.5 + s);
        const r = 0.15 + 0.45 * fall * ((s * 7) % 1);
        pos.setXYZ(i, point.x + Math.cos(a) * r, point.y, point.z + Math.sin(a) * r);
      }
      pos.needsUpdate = true;
      moteMat.opacity = strength;
    }
  });

  return (
    <group>
      <group ref={pillar} quaternion={LINE_QUAT} visible={false}>
        <mesh geometry={PILLAR_GEO} material={beam} />
        <mesh geometry={CORE_GEO} material={core} />
      </group>
      <points ref={motes} geometry={moteGeo} material={moteMat} frustumCulled={false} />
      <mesh ref={groundGlow} geometry={QUAD} material={groundMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} visible={false} />
      <group ref={shocks}>
        {shockMats.map((mat, i) => (
          <mesh key={i} geometry={QUAD} material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} visible={false} />
        ))}
      </group>
      <group ref={hero} visible={false}>
        <Figurine heroId={heroId} pedestal={false} />
      </group>
    </group>
  );
}

/** Mantém o céu em sintonia com a revelação (brilho no desenho, clarão no pouso). */
function RevealSky({ heroId, rarity }: { heroId: HeroId; rarity: Rarity }) {
  const reduced = useReducedMotion();
  const tl = useMemo(() => revealTimeline(heroId, rarity, reduced), [heroId, rarity, reduced]);
  useFrame(() => {
    const t = phaseTime();
    const landing = t < tl.land ? 0 : Math.pow(1 - clamp01((t - tl.land) / 1.2), 2);
    const drawing = 1 - span(t, tl.collapse[0], tl.descend[1]);
    skyFx.dim = 0;
    skyFx.tintMix = 0;
    skyFx.boost = 1 + 0.7 * drawing + (reduced ? 0 : landing * (rarity >= 5 ? 1.5 : 0.6));
    skyFx.glow.copy(tmp.set(OMEN_COLOR[rarity])).multiplyScalar(reduced ? 0 : 0.05 * span(t, tl.collapse[0], tl.collapse[1]) * (1 - span(t, tl.land, tl.land + 1.2)) + landing * (rarity >= 5 ? 0.14 : 0.06));
  });
  return null;
}

export function Reveal() {
  const cursor = useSummon((s) => s.cursor);
  const queue = useSummon((s) => s.queue);
  const results = useSummon((s) => s.results);
  const result = results[queue[cursor] ?? -1];
  if (!result) return null;
  return (
    <group key={`${cursor}-${result.heroId}`}>
      <RevealSky heroId={result.heroId} rarity={result.rarity} />
      <SkyConstellation heroId={result.heroId} rarity={result.rarity} />
      <Descent heroId={result.heroId} rarity={result.rarity} />
    </group>
  );
}

/** Para a câmera: quanto da descida já aconteceu (0 → 1), ou `null` fora da revelação. */
export function descentProgress(): number | null {
  const { phase, cursor, queue, results } = useSummon.getState();
  if (phase !== "reveal") return null;
  const result = results[queue[cursor] ?? -1];
  if (!result) return null;
  const tl = revealTimeline(result.heroId, result.rarity);
  return easeInOut(span(phaseTime(), tl.descend[0] - 0.1, tl.descend[1]));
}
