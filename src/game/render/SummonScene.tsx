import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { maxRarity, SHOOT_MS, useSummon } from "../../store/summon";
import type { Rarity } from "../core/types";
import { CURRENT_BANNER } from "../data/banners";
import { useCameraRig } from "./cameraRig";
import { ConstellationHalo } from "./ConstellationHalo";
import { Figurine } from "./Figurine";
import { prewarmHeroes } from "./heroModels";
import { GEO, glow, toon } from "./toon";

/** Feixe de luz da revelação: cilindro aberto, mais largo embaixo, somado ao fundo. */
const PILLAR = new THREE.CylinderGeometry(0.5, 0.85, 5.2, 16, 1, true);

/** Cor das estrelas cadentes: denuncia a maior raridade antes da revelação. */
const SHOOT_COLOR: Record<Rarity, string> = { 3: "#9ecbff", 4: "#b18cff", 5: "#ffd36b", 6: "#ff9de2" };

/** Aros finos do astrolábio: ficam atrás da cena para nunca cortar a miniatura. */
const RING = new THREE.TorusGeometry(1, 0.018, 4, 64);

function Astrolabe() {
  const rings = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const { phase, aim } = useSummon.getState();
    const speed = phase === "shoot" ? 3 : phase === "aim" ? 0.3 + aim * 2.5 : 0.25;
    const g = rings.current;
    if (!g) return;
    // Na revelação e no resumo os aros recuam: o palco é do herói.
    const target = phase === "reveal" || phase === "summary" ? 0.001 : 1;
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x, target, 1 - Math.exp(-6 * delta)));
    g.children.forEach((ring, i) => {
      ring.rotation.x += delta * speed * (i === 1 ? -0.7 : 0.5);
      ring.rotation.y += delta * speed * (i === 2 ? 0.9 : -0.4);
    });
  });
  return (
    <group ref={rings} position={[0, 1.5, -1.6]}>
      <mesh geometry={RING} material={glow("#f5c04a", 1.6)} scale={1.25} />
      <mesh geometry={RING} material={glow("#a78bfa", 1.6)} scale={1.08} rotation={[1.1, 0, 0]} />
      <mesh geometry={RING} material={glow("#67e8f9", 1.4)} scale={0.92} rotation={[0, 1.2, 0.4]} />
    </group>
  );
}

function Telescope() {
  const tube = useRef<THREE.Group>(null);
  useFrame(() => {
    const { aim, phase } = useSummon.getState();
    const target = phase === "idle" ? 0.35 : THREE.MathUtils.lerp(0.35, 1.15, aim);
    if (tube.current) tube.current.rotation.z = THREE.MathUtils.lerp(tube.current.rotation.z, target, 0.2);
  });
  return (
    <group position={[-1.05, 0, 0.7]} rotation={[0, 0.5, 0]}>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return <mesh key={i} geometry={GEO.staff} material={toon("#3b4370")} position={[Math.cos(a) * 0.18, 0.4, Math.sin(a) * 0.18]} rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]} />;
      })}
      <group ref={tube} position={[0, 0.88, 0]}>
        <mesh material={toon("#c9a46a")} position={[0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.13, 0.09, 1.2, 8]} />
        </mesh>
        <mesh material={toon("#5b4a3a")} position={[1.02, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.15, 0.15, 0.08, 8]} />
        </mesh>
        <mesh geometry={GEO.disc} material={glow("#a5f3fc", 1.6)} position={[1.065, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={0.12} />
      </group>
    </group>
  );
}

function ShootingStars() {
  const results = useSummon((s) => s.results);
  const count = Math.min(10, Math.max(1, results.length));
  const rarity = maxRarity(results);
  const group = useRef<THREE.Group>(null);
  const flash = useRef<THREE.Mesh>(null);
  const tracks = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        delay: i * 0.11,
        from: new THREE.Vector3(-3.2 + Math.random() * 1.2, 4.6 + Math.random() * 0.8, -2.5),
        to: new THREE.Vector3(0.3 + Math.random() * 1.6, 0.9 + Math.random() * 0.6, -0.6),
      })),
    [count],
  );
  const material = useMemo(() => glow(SHOOT_COLOR[rarity], 3).clone(), [rarity]);

  useFrame(({ clock }) => {
    const { phaseStartedAt } = useSummon.getState();
    const t = (performance.now() - phaseStartedAt) / 1000;
    if (rarity === 6) material.color.setHSL((clock.elapsedTime * 0.6) % 1, 0.9, 0.7).multiplyScalar(3);
    group.current?.children.forEach((child, i) => {
      const track = tracks[i]!;
      const local = THREE.MathUtils.clamp((t - track.delay) / 0.85, 0, 1);
      child.visible = local > 0 && local < 1;
      child.position.copy(track.from).lerp(track.to, local);
      child.lookAt(track.to);
    });
    // Clarão no fim: todas as estrelas se encontram no centro.
    const f = THREE.MathUtils.clamp((t - SHOOT_MS / 1000 + 0.7) / 0.7, 0, 1);
    if (flash.current) {
      flash.current.visible = f > 0;
      flash.current.scale.setScalar(0.2 + f * (rarity >= 5 ? 3.5 : 2.2));
      (flash.current.material as THREE.MeshBasicMaterial).opacity = 1 - f;
    }
  });

  return (
    <>
      <group ref={group}>
        {tracks.map((_, i) => (
          <mesh key={i} geometry={GEO.ball} material={material} scale={[0.035, 0.035, 0.85]} />
        ))}
      </group>
      <mesh ref={flash} geometry={GEO.sphere} position={[0, 1.3, -0.4]}>
        <meshBasicMaterial color={new THREE.Color(SHOOT_COLOR[rarity]).multiplyScalar(2)} transparent toneMapped={false} />
      </mesh>
    </>
  );
}

function Reveal() {
  const cursor = useSummon((s) => s.cursor);
  const queue = useSummon((s) => s.queue);
  const results = useSummon((s) => s.results);
  const result = results[queue[cursor] ?? -1];
  const halo = useRef<THREE.Group>(null);
  const figure = useRef<THREE.Group>(null);
  const pillar = useRef<THREE.Mesh>(null);
  if (!result) return null;
  const color = SHOOT_COLOR[result.rarity];

  return (
    <RevealFrame key={`${cursor}-${result.heroId}`} halo={halo} figure={figure} pillar={pillar}>
      <group ref={halo} position={[0, 1.5, -0.3]}>
        <ConstellationHalo
          constellationId={result.heroId}
          size={2.4}
          color={color}
          progress={() => Math.min(1, (performance.now() - useSummon.getState().phaseStartedAt) / 1500)}
        />
      </group>
      <mesh ref={pillar} geometry={PILLAR} position={[0, 2.6, -0.4]}>
        <meshBasicMaterial color={color} transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <group ref={figure} scale={0}>
        <Figurine heroId={result.heroId} />
      </group>
    </RevealFrame>
  );
}

/** Linha do tempo da revelação: desenha (0–1,5 s), condensa (1,5–1,9 s), pousa com mola (1,7–2,4 s). */
function RevealFrame({
  halo,
  figure,
  pillar,
  children,
}: {
  halo: React.RefObject<THREE.Group | null>;
  figure: React.RefObject<THREE.Group | null>;
  pillar: React.RefObject<THREE.Mesh | null>;
  children: React.ReactNode;
}) {
  useFrame(() => {
    const t = (performance.now() - useSummon.getState().phaseStartedAt) / 1000;
    const condense = THREE.MathUtils.clamp((t - 1.5) / 0.4, 0, 1);
    if (halo.current) {
      halo.current.scale.setScalar(1 - condense * 0.95);
      halo.current.position.y = 1.5 - condense * 0.6;
      halo.current.visible = condense < 1;
    }
    const land = THREE.MathUtils.clamp((t - 1.7) / 0.7, 0, 1);
    // Mola amortecida: passa um pouco do tamanho e volta.
    const spring = land === 0 ? 0 : 1 - Math.exp(-6 * land) * Math.cos(10 * land);
    if (figure.current) {
      figure.current.scale.setScalar(spring * 1.35);
      figure.current.rotation.y = (1 - land) * Math.PI * 2;
    }
    const beam = THREE.MathUtils.clamp((t - 1.4) / 0.3, 0, 1) * (1 - THREE.MathUtils.clamp((t - 2.6) / 0.8, 0, 1));
    if (pillar.current) {
      pillar.current.visible = beam > 0.01;
      pillar.current.scale.set(0.4 + beam * 0.6, 1, 0.4 + beam * 0.6);
      (pillar.current.material as THREE.MeshBasicMaterial).opacity = 0.32 * beam;
    }
  });
  return <group>{children}</group>;
}

function Featured() {
  return (
    <group position={[0.35, 0, 0]} scale={1.2}>
      <Figurine heroId={CURRENT_BANNER.featured6[0]!} />
    </group>
  );
}

export function SummonScene() {
  const phase = useSummon((s) => s.phase);
  const results = useSummon((s) => s.results);
  // Enquanto as estrelas cadentes caem, os heróis sorteados já vão sendo montados.
  useEffect(() => prewarmHeroes(results.map((r) => r.heroId)), [results]);
  useCameraRig({ target: [0, 1.25, 0], fitWidth: 3.4, elevation: 6 });
  return (
    <group>
      <Astrolabe />
      <Telescope />
      <mesh material={toon("#1b2452")} position={[0, -0.12, 0]}>
        <cylinderGeometry args={[1.9, 1.6, 0.24, 6]} />
      </mesh>
      {phase === "idle" && <Featured />}
      {phase === "shoot" && <ShootingStars />}
      {phase === "reveal" && <Reveal />}
    </group>
  );
}

