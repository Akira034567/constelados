import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { EnemyKind } from "../game/data/enemies";
import type { HeroId } from "../game/data/heroes";
import { EnemyFigure } from "../game/render/EnemyFigure";
import { heroEyeY } from "../game/render/Figurine";
import { acquireHero, type HeroInstance } from "../game/render/heroModels";

/**
 * Estúdio de retratos (só no desenvolvimento): fotografa cada herói 3D e cada Eclipsado com fundo
 * transparente, para a interface usar como imagem. `scripts/render-portraits.mjs` abre esta página
 * no Chromium e chama `window.shoot` para cada um; as imagens vão para `public/portraits/`.
 *
 * - `bust`: cabeça e ombros, de três quartos (chips da batalha, vagas, cartas pequenas);
 * - `full`: corpo inteiro (cartas da Coleção, resumo do Observatório);
 * - `enemy`: os Eclipsados inteiros.
 */

type Framing = "bust" | "full" | "enemy";
export interface Subject {
  kind: "hero" | "enemy";
  id: string;
}

const framing = (new URLSearchParams(location.search).get("framing") ?? "bust") as Framing;
const SIZE: Record<Framing, [number, number]> = { bust: [384, 384], full: [512, 768], enemy: [384, 384] };
/** Renderiza no dobro e reduz: borda lisa mesmo sem MSAA. */
const SUPER = 2;
const [W, H] = SIZE[framing];

/** Alvo (altura) e altura que precisa caber no quadro, em metros. */
function frameFor(subject: Subject): { y: number; fit: number; yaw: number } {
  if (subject.kind === "enemy") {
    if (subject.id === "eclipse") return { y: 1.05, fit: 2.15, yaw: 0 };
    // Cauda do Cometa e feixes do Pulsar ficam escondidos de frente: de três quartos.
    if (subject.id === "cometa" || subject.id === "pulsar") return { y: 0.5, fit: 1.12, yaw: 0.95 };
    return { y: 0.48, fit: 1.12, yaw: 0 };
  }
  const eyeY = heroEyeY(subject.id as HeroId);
  if (framing === "bust") return { y: eyeY - 0.075, fit: 0.76, yaw: 0.32 };
  return { y: 0.9 + (eyeY - 1.656) * 0.5, fit: 2.12, yaw: 0.22 };
}

function Rig({ subject }: { subject: Subject }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { y, fit } = frameFor(subject);
  useEffect(() => {
    camera.fov = 26;
    const distance = fit / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Um pouco de cima, como uma foto de estúdio.
    camera.position.set(0, y + distance * 0.08, distance);
    camera.lookAt(0, y, 0);
    camera.near = 0.05;
    camera.far = 50;
    camera.updateProjectionMatrix();
  }, [camera, y, fit]);
  return null;
}

function Studio() {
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
  return (
    <>
      <ambientLight intensity={0.65} color="#c8d0ff" />
      <hemisphereLight args={["#cfd8ff", "#2a1d4a", 0.55]} />
      {/* Luz principal quente, da frente e do alto. */}
      <directionalLight position={[-2, 3.2, 4]} intensity={2.3} color="#fff1dc" />
      {/* Contraluz frio dos dois lados: recorta a silhueta contra o fundo escuro da interface. */}
      <directionalLight position={[3, 2.5, -3]} intensity={2.6} color="#a9bcff" />
      <directionalLight position={[-3, 2, -2.5]} intensity={1.8} color="#d6b8ff" />
    </>
  );
}

function HeroSubject({ id, onReady }: { id: HeroId; onReady(): void }) {
  const [instance, setInstance] = useState<HeroInstance | null>(null);
  const { yaw } = frameFor({ kind: "hero", id });
  useEffect(() => {
    let alive = true;
    void acquireHero(id).then((got) => alive && setInstance(got));
    return () => {
      alive = false;
    };
  }, [id]);
  const frames = useRef(0);
  useFrame(() => {
    if (!instance) return;
    // Um instante fixo da respiração: o retrato sai igual em toda rodada.
    instance.mixer.setTime(0.8);
    instance.hero.update(0.8, "pose");
    if (++frames.current === 4) onReady();
  });
  if (!instance) return null;
  return <primitive object={instance.hero.root} rotation={[0, yaw, 0]} />;
}

function EnemySubject({ kind, onReady }: { kind: EnemyKind; onReady(): void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 6) onReady();
  });
  return (
    <group rotation={[0, frameFor({ kind: "enemy", id: kind }).yaw, 0]}>
      <EnemyFigure kind={kind} />
    </group>
  );
}

/** Copia o quadro do WebGL reduzindo para o tamanho final (com alfa). */
function capture(source: HTMLCanvasElement): string {
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const g = out.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(source, 0, 0, W, H);
  return out.toDataURL("image/webp", 0.9);
}

interface Job {
  subject: Subject;
  resolve(url: string): void;
}

function Shooter({ job, done }: { job: Job; done(): void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const ready = () => {
    // Desenha agora, para o quadro copiado ser o da pose certa.
    gl.render(scene, camera);
    job.resolve(capture(gl.domElement));
    done();
  };
  const { subject } = job;
  return (
    <>
      <Rig subject={subject} />
      {subject.kind === "hero" ? <HeroSubject id={subject.id as HeroId} onReady={ready} /> : <EnemySubject kind={subject.id as EnemyKind} onReady={ready} />}
    </>
  );
}

declare global {
  interface Window {
    shoot?(subject: Subject): Promise<string>;
    portraitsReady?: boolean;
  }
}

function App() {
  const [job, setJob] = useState<Job | null>(null);
  useEffect(() => {
    window.shoot = (subject) => new Promise((resolve) => setJob({ subject, resolve }));
    window.portraitsReady = true;
  }, []);
  return (
    <div style={{ width: W, height: H }}>
      <Canvas flat dpr={SUPER} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 26 }}>
        <Studio />
        {job && <Shooter key={`${job.subject.kind}:${job.subject.id}`} job={job} done={() => setJob(null)} />}
      </Canvas>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
