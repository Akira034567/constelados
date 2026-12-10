import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useMeta } from "../../store/meta";
import { useSummon } from "../../store/summon";
import { useNow } from "../../ui/time";
import { resolveBanner } from "../core/collection";
import { useCameraRig, type RigOptions } from "./cameraRig";
import { Figurine } from "./Figurine";
import { prewarmHeroes } from "./heroModels";
import { resetSkyFx, skyFx } from "./Starfield";
import { additive, easeInOut, OMEN_COLOR, SKY } from "./summon/fx";
import { Omen } from "./summon/Omen";
import { descentProgress, Reveal } from "./summon/Reveal";
import { Telescope } from "./summon/Telescope";
import { glow } from "./toon";

/**
 * O Observatório: um altar de pedra escura com um astrolábio gravado em ouro, o telescópio de latão
 * e o herói em destaque. A câmera acompanha a cinemática: sobe com o telescópio, olha o céu durante
 * o presságio e o desenho da constelação, e desce junto com o herói até o altar.
 */

const STONE = new THREE.MeshStandardMaterial({ color: "#12162e", metalness: 0.5, roughness: 0.42 });
const STONE_EDGE = new THREE.MeshStandardMaterial({ color: "#232a55", metalness: 0.7, roughness: 0.3 });
const ENGRAVE = glow("#edc56b", 0.75);
const ENGRAVE_SOFT = glow("#edc56b", 0.4);

/** Altar redondo com anéis e marcas de astrolábio; o anel do meio gira devagar. */
function Dais() {
  const turning = useRef<THREE.Group>(null);
  const inlay = useRef<THREE.Mesh>(null);
  const inlayMat = useMemo(() => additive(null, "#edc56b", 1), []);
  const ticks = useMemo(() => Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2), []);
  useFrame((_, delta) => {
    if (turning.current) turning.current.rotation.z += delta * 0.06;
    // O hexágono central acende na cor da raridade enquanto um herói é revelado.
    const { phase, results, queue, cursor } = useSummon.getState();
    const result = phase === "reveal" ? results[queue[cursor] ?? -1] : undefined;
    inlayMat.color.set(result ? OMEN_COLOR[result.rarity] : "#edc56b").multiplyScalar(result ? 1.6 : 0.8);
  });
  return (
    <group>
      <mesh material={STONE} position={[0, -0.13, 0]}>
        <cylinderGeometry args={[2.05, 1.85, 0.26, 96]} />
      </mesh>
      <mesh material={STONE_EDGE} position={[0, 0.005, 0]}>
        <cylinderGeometry args={[2.06, 2.06, 0.02, 96]} />
      </mesh>
      <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <mesh material={ENGRAVE}>
          <ringGeometry args={[1.86, 1.875, 128]} />
        </mesh>
        <mesh material={ENGRAVE_SOFT}>
          <ringGeometry args={[1.66, 1.67, 128]} />
        </mesh>
        {ticks.map((a, i) => (
          <mesh key={i} material={i % 4 === 0 ? ENGRAVE : ENGRAVE_SOFT} position={[Math.cos(a) * 1.76, Math.sin(a) * 1.76, 0]} rotation={[0, 0, a]}>
            <planeGeometry args={[i % 4 === 0 ? 0.16 : 0.08, 0.008]} />
          </mesh>
        ))}
        <group ref={turning}>
          <mesh material={ENGRAVE_SOFT}>
            <ringGeometry args={[1.12, 1.13, 128, 1, 0, Math.PI * 1.55]} />
          </mesh>
          <mesh material={ENGRAVE_SOFT}>
            <ringGeometry args={[0.98, 0.985, 128, 1, Math.PI, Math.PI * 1.2]} />
          </mesh>
        </group>
        <mesh ref={inlay} material={inlayMat} rotation={[0, 0, Math.PI / 6]}>
          <ringGeometry args={[0.5, 0.52, 6]} />
        </mesh>
      </group>
    </group>
  );
}

/** O ★6 do banner que o Observatório mostra (nada, enquanto a Estreia não foi escolhida). */
function Featured() {
  const slot = useSummon((s) => s.slot);
  const now = useNow(60_000);
  const heroId = useMeta((s) => resolveBanner(s.save, slot, now)?.banner.hero6 ?? null);
  if (!heroId) return null;
  return (
    <group position={[0.55, 0, -0.15]} scale={1.25}>
      <Figurine key={heroId} heroId={heroId} />
    </group>
  );
}

const IDLE: RigOptions = { target: [0, 1.05, 0], fitWidth: 3.6, elevation: 6, speed: 4 };
/** O começo da mira: o telescópio em primeiro plano. */
const AIM: RigOptions = { target: [-0.4, 1.05, 0.45], fitWidth: 3.1, elevation: 5, speed: 4 };
/** O fim da mira: olhando pelo cano do telescópio, já quase no céu. */
const AIM_UP: RigOptions = { target: [-0.15, 2.7, -0.4], fitWidth: 3.5, elevation: -4, speed: 4 };
const SKY_VIEW: RigOptions = { target: [SKY.x, SKY.y, SKY.z], fitWidth: 3.3, elevation: -10, speed: 3.2 };
/** Depois do pouso: o herói alto na tela, a carta do nome embaixo. */
const LANDED: RigOptions = { target: [0, 0.5, 0], fitWidth: 2.7, elevation: 6, speed: 5 };

const lerp3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

function mix(a: RigOptions, b: RigOptions, k: number, speed: number): RigOptions {
  return {
    target: lerp3(a.target, b.target, k),
    fitWidth: a.fitWidth + (b.fitWidth - a.fitWidth) * k,
    elevation: a.elevation + (b.elevation - a.elevation) * k,
    speed,
  };
}

function cameraFor(): RigOptions {
  const { phase, aim } = useSummon.getState();
  // A câmera sobe junto com o telescópio e já começa a olhar o céu.
  if (phase === "aim") return mix(AIM, AIM_UP, easeInOut(aim), 6);
  if (phase === "shoot") return SKY_VIEW;
  if (phase === "reveal") {
    const p = descentProgress() ?? 0;
    return p <= 0 ? SKY_VIEW : mix(SKY_VIEW, LANDED, p, 7);
  }
  // No resultado, a câmera fica no céu: as cartas são o assunto.
  if (phase === "summary") return { target: [0, 5.6, -5], fitWidth: 5, elevation: -6, speed: 2.5 };
  return IDLE;
}

/** Fora do presságio e da revelação: o céu calmo, um pouco mais vivo enquanto o jogador mira. */
function CalmSky() {
  useFrame(() => {
    const { phase, aim } = useSummon.getState();
    if (phase === "shoot" || phase === "reveal") return;
    skyFx.dim = 0;
    skyFx.tintMix = 0;
    skyFx.boost = phase === "aim" ? 1 + aim * 1.4 : 1;
    skyFx.glow.setRGB(0.04, 0.03, 0.01).multiplyScalar(phase === "aim" ? aim : 0);
  });
  useEffect(() => resetSkyFx, []);
  return null;
}

export function SummonScene() {
  const phase = useSummon((s) => s.phase);
  const results = useSummon((s) => s.results);
  const queue = useSummon((s) => s.queue);
  const cursor = useSummon((s) => s.cursor);
  // Os heróis que vão descer são montados um de cada vez, um passo à frente: o primeiro enquanto o
  // jogador mira, o seguinte durante a revelação do atual. Montar vários juntos travaria o arrasto.
  useEffect(() => {
    const next = phase === "aim" ? 0 : phase === "reveal" ? cursor + 1 : -1;
    const index = next >= 0 ? queue[next] : undefined;
    if (index !== undefined) prewarmHeroes([results[index]!.heroId]);
  }, [phase, cursor, queue, results]);
  useCameraRig(cameraFor);
  return (
    <group>
      <CalmSky />
      <Dais />
      <Telescope />
      {(phase === "idle" || phase === "aim") && <Featured />}
      {phase === "shoot" && <Omen />}
      {phase === "reveal" && <Reveal />}
    </group>
  );
}
