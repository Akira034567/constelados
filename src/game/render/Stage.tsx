import { PerformanceMonitor } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useNav } from "../../app/nav";
import { useMeta } from "../../store/meta";
import { ErrorBoundary } from "../../ui/ErrorBoundary";
import { BoardScene } from "./BoardScene";
import {
  CompressedTexturesGuard,
  compressedTexturesWanted,
  startCompressedTextures,
  suspendCompressedTextures,
} from "./compressedTextures";
import { releaseIdleHeroes, resetHeroModels } from "./heroModels";
import { useQuality, useReducedMotion } from "./quality";
import { HeroScene, HomeScene, SkyScene } from "./scenes";
import { resetSharedModels } from "./sharedModels";
import { Nebula, ShootingStars, Starfield } from "./Starfield";
import { SummonScene } from "./SummonScene";

/** Celular e tablet, marcados no index.html antes de tudo. */
const isTouch = () => document.documentElement.classList.contains("is-touch");

/**
 * Celular de tela densa (2x ou mais): o serrilhado quase não aparece, e o antialias (MSAA) guarda
 * cada pixel da tela quatro vezes, em cor e profundidade: ~45 MB de placa de vídeo num celular comum em 2x.
 */
const denseTouch = () => isTouch() && window.devicePixelRatio >= 2;

/** As telas que mostram heróis de perto: a ficha e o Observatório. */
const CLOSE_SCREENS = new Set(["hero", "observatory"]);

function SceneSwitch() {
  const screen = useNav((s) => s.screen);
  const heroId = useNav((s) => s.heroId);
  useEffect(() => {
    // No celular, os heróis de perto guardados ao sair da ficha ou do Observatório (até dois, ~37 MB
    // de placa de vídeo cada) iam junto para a luta e o início, e não sobrava espaço para o resto.
    if (isTouch() && !CLOSE_SCREENS.has(screen)) releaseIdleHeroes("close");
  }, [screen]);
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
 * O navegador pode tirar o WebGL da página (a placa de vídeo reiniciou, faltou memória). Quando ele
 * devolve, o three.js sobe de novo malhas e texturas, mas o que foi pintado na placa uma vez só (a
 * nebulosa do céu, os reflexos do ambiente) volta preto: a tela escurecia e os efeitos ficavam
 * errados até recarregar. Por isso, perdeu o contexto, monta um canvas novo, que pinta tudo de novo:
 * assim que o navegador devolver, ou depois de 2,5 s se ele não devolver. Os heróis, os inimigos e o
 * corpo do Dragão também são carregados de novo: as imagens deles foram soltas depois de subir para a
 * placa que se perdeu.
 */
function watchContext(canvas: HTMLCanvasElement, remount: () => void) {
  let timer = 0;
  let lost = false;
  const again = () => {
    if (!lost) return;
    lost = false;
    window.clearTimeout(timer);
    if (canvas.isConnected) remount();
  };
  canvas.addEventListener("webglcontextlost", () => {
    // Desmontar o canvas também perde o contexto: só conta se ele ainda está na página.
    if (!canvas.isConnected || lost) return;
    lost = true;
    timer = window.setTimeout(again, 2500);
  });
  canvas.addEventListener("webglcontextrestored", again);
}

/**
 * O ritmo dos quadros do canvas. No celular, 60 fixos: poupa bateria nas telas de 90/120 Hz.
 *
 * No PC, um quadro a cada atualização do monitor (`fps` nulo). Num monitor de 144/240 Hz com G-Sync
 * ou FreeSync, o monitor acompanha o ritmo da página: com o canvas preso a 60 e o resto da página
 * (animações da interface) a 240, ele trocava de frequência o tempo todo, e um painel VA muda de
 * brilho a cada troca: em cena escura, a tela piscava preta. Desenhar o céu custa menos de 1 ms por
 * quadro, então o canvas acompanha o monitor e a frequência fica parada.
 */
function FrameCap({ fps }: { fps: number | null }) {
  const advance = useThree((s) => s.advance);
  const clock = useThree((s) => s.clock);
  useEffect(() => {
    const step = fps ? 1000 / fps : 0;
    let last = performance.now();
    let prev = last;
    let time = clock.elapsedTime;
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      // 2 ms de folga: o requestAnimationFrame oscila um pouco em volta do vsync.
      if (step && t - last < step - 2) return;
      last = t - last > step * 2 ? t : last + step;
      // Depois de um engasgo, a animação anda no máximo 0,1 s (nada pula de lugar).
      time += Math.min(t - prev, 100) / 1000;
      prev = t;
      advance(time, true);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advance, clock, fps]);
  return null;
}

/**
 * Um único canvas WebGL para o app inteiro: o céu é o mesmo entre as telas e só a cena troca.
 * No celular, um contexto só pesa bem menos que um por tela.
 */
export default function Stage() {
  const sceneKey = useNav((s) => `${s.screen}:${s.heroId ?? ""}`);
  const [generation, setGeneration] = useState(0);
  const quality = useQuality();
  const level = useMeta((s) => s.save.settings.quality);
  const reduced = useReducedMotion();
  const [dprCap, setDprCap] = useState(quality.dpr[1]);
  const touch = isTouch();
  const msaa = quality.antialias && !denseTouch();
  return (
    <Canvas
      key={generation}
      onCreated={({ gl }) => {
        startCompressedTextures(gl);
        watchContext(gl.domElement, () => {
          resetHeroModels();
          resetSharedModels();
          suspendCompressedTextures();
          setGeneration((g) => g + 1);
        });
      }}
      className="stage"
      frameloop="never"
      flat
      dpr={[quality.dpr[0], Math.min(dprCap, quality.dpr[1])]}
      gl={{ antialias: msaa, powerPreference: "high-performance" }}
      camera={{ fov: 40, position: [0, 2, 9], near: 0.1, far: 200 }}
    >
      <FrameCap fps={touch ? 60 : null} />
      {compressedTexturesWanted && <CompressedTexturesGuard />}
      {/* Celular sofrendo: baixa a resolução antes de perder quadros. Depois de 3 idas e vindas fica
          na resolução baixa: cada troca redimensiona o canvas, e trocar sem parar pisca a tela. */}
      <PerformanceMonitor flipflops={3} onDecline={() => setDprCap(1)} onIncline={() => setDprCap(quality.dpr[1])} onFallback={() => setDprCap(1)} />
      <color attach="background" args={["#070b1f"]} />
      <HeroEnvironment />
      <ambientLight intensity={0.9} color="#c8d0ff" />
      <hemisphereLight args={["#bcd0ff", "#2a1d4a", 0.6]} />
      <directionalLight position={[3, 6, 5]} intensity={2.2} color="#fff4e0" />
      <Nebula quality={level} />
      <Starfield key={`${quality.stars}:${reduced}`} count={quality.stars} reduced={reduced} />
      {!reduced && <ShootingStars />}
      {/* Uma cena que falha some sozinha: o céu e a interface continuam. */}
      <ErrorBoundary resetKey={sceneKey}>
        <Suspense fallback={null}>
          <SceneSwitch />
        </Suspense>
      </ErrorBoundary>
      {quality.bloom && (
        <EffectComposer multisampling={msaa ? 4 : 0}>
          <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0.85} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
