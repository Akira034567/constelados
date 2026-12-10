import { PerformanceMonitor } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useNav } from "../../app/nav";
import { useMeta } from "../../store/meta";
import { BoardScene } from "./BoardScene";
import { useQuality, useReducedMotion } from "./quality";
import { HeroScene, HomeScene, SkyScene } from "./scenes";
import { Nebula, ShootingStars, Starfield } from "./Starfield";
import { SummonScene } from "./SummonScene";

function SceneSwitch() {
  const screen = useNav((s) => s.screen);
  const heroId = useNav((s) => s.heroId);
  switch (screen) {
    case "home":
    case "squad":
      return <HomeScene />;
    case "hero":
      return heroId ? <HeroScene heroId={heroId} /> : <SkyScene />;
    case "observatory":
      return <SummonScene />;
    case "battle":
      return <BoardScene />;
    default:
      return <SkyScene />;
  }
}

/**
 * Reflexos dos heróis 3D (ouro, prata, veludo): um ambiente de estúdio gerado na hora, sem baixar
 * nada. Os materiais toon e de brilho do resto do jogo não usam reflexo e não mudam.
 */
function HeroEnvironment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/**
 * Um único canvas WebGL para o app inteiro: o céu é o mesmo entre as telas e só a cena troca.
 * No celular, um contexto só pesa bem menos que um por tela.
 */
export default function Stage() {
  const quality = useQuality();
  const level = useMeta((s) => s.save.settings.quality);
  const reduced = useReducedMotion();
  const [dprCap, setDprCap] = useState(quality.dpr[1]);
  return (
    <Canvas
      className="stage"
      flat
      dpr={[quality.dpr[0], Math.min(dprCap, quality.dpr[1])]}
      gl={{ antialias: quality.antialias, powerPreference: "high-performance" }}
      camera={{ fov: 40, position: [0, 2, 9], near: 0.1, far: 200 }}
    >
      {/* Celular sofrendo: baixa a resolução antes de perder quadros. */}
      <PerformanceMonitor onDecline={() => setDprCap(1)} onIncline={() => setDprCap(quality.dpr[1])} />
      <color attach="background" args={["#070b1f"]} />
      <HeroEnvironment />
      <ambientLight intensity={0.9} color="#c8d0ff" />
      <hemisphereLight args={["#bcd0ff", "#2a1d4a", 0.6]} />
      <directionalLight position={[3, 6, 5]} intensity={2.2} color="#fff4e0" />
      <Nebula quality={level} />
      <Starfield key={`${quality.stars}:${reduced}`} count={quality.stars} reduced={reduced} />
      {!reduced && <ShootingStars />}
      <Suspense fallback={null}>
        <SceneSwitch />
      </Suspense>
      {quality.bloom && (
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0.85} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
