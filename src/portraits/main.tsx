import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { EnemyKind } from "../game/data/enemies";
import type { HeroId } from "../game/data/heroes";
import { EnemyFigure } from "../game/render/EnemyFigure";
import { ENEMY_MODELS, loadEnemyModel } from "../game/render/enemyModels";
import type { Twin } from "../game/data/twins";
import { heroEyeY, isolateTwin } from "../game/render/Figurine";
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
  /** Um irmão só dos Gêmeos (o busto de cada peça da batalha). */
  twin?: Twin;
}

const params = new URLSearchParams(location.search);
const framing = (params.get("framing") ?? "bust") as Framing;
/** `?debug=head`: marca com uma bolinha o centro da cabeça encontrado (para conferir o enquadramento). */
const debugHead = params.get("debug") === "head";
const SIZE: Record<Framing, [number, number]> = { bust: [384, 384], full: [512, 768], enemy: [384, 384] };
/** Renderiza no dobro e reduz: borda lisa mesmo sem MSAA. */
const SUPER = 2;
const [W, H] = SIZE[framing];

/** Alvo (altura) e altura que precisa caber no quadro, em metros. */
function frameFor(subject: Subject): { y: number; fit: number; yaw: number } {
  if (subject.kind === "enemy") {
    if (subject.id === "eclipse") return { y: 1.05, fit: 2.15, yaw: 0 };
    // Modelo pronto: no centro dele. Os feixes do Pulsar somem de frente, então ele sai de três quartos
    // (os outros ficam sempre de frente; veja `EnemyFigure`).
    const model = ENEMY_MODELS[subject.id as EnemyKind];
    if (subject.id === "pulsar" && model) return { y: model.y - 0.04, fit: model.size * 0.85, yaw: 0.95 };
    if (model) return { y: model.y - 0.07, fit: model.size * 1.22, yaw: 0 };
    return { y: 0.48, fit: 1.12, yaw: 0 };
  }
  const eyeY = heroEyeY(subject.id as HeroId);
  if (framing === "bust") return { y: eyeY - 0.075, fit: 0.76, yaw: 0.32 };
  return { y: 0.9 + (eyeY - 1.656) * 0.5, fit: 2.12, yaw: 0.22 };
}

/**
 * Centro da cabeça, no espaço do herói (antes do giro do retrato). Os modelos não têm a cabeça no
 * meio: o Órion estica o arco, o Escorpião se inclina, o Cisne abre uma asa. Na faixa da altura dos
 * olhos, procura a janela do tamanho de uma cabeça com mais malha (rosto e cabelo são a parte mais
 * detalhada do modelo; asa, arco e capa, as mais lisas) e tira a média do que cai nela.
 */
function findHead(root: THREE.Object3D, eyeY: number): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const local = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const xs: number[] = [];
  const zs: number[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    // O irmão escondido dos Gêmeos não conta.
    if (!mesh.isMesh || !mesh.visible) return;
    local.multiplyMatrices(toRoot, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(local);
      // Dos olhos até a boca: acima disso entram chifres, orelhas e coroas.
      if (v.y > eyeY - 0.09 && v.y < eyeY + 0.04) {
        xs.push(v.x);
        zs.push(v.z);
      }
    }
  });
  if (xs.length === 0) return new THREE.Vector3(0, eyeY, 0);
  const CELL = 0.02;
  const HALF = 4; // janela de 18 cm: uma cabeça
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const nx = Math.ceil((Math.max(...xs) - minX) / CELL) + 1;
  const nz = Math.ceil((Math.max(...zs) - minZ) / CELL) + 1;
  // Tabela de somas: a contagem de qualquer janela sai em tempo constante.
  const sum = new Float64Array((nx + 1) * (nz + 1));
  for (let i = 0; i < xs.length; i++) {
    const cx = Math.floor((xs[i]! - minX) / CELL);
    const cz = Math.floor((zs[i]! - minZ) / CELL);
    sum[(cz + 1) * (nx + 1) + cx + 1]! += 1;
  }
  for (let z = 1; z <= nz; z++)
    for (let x = 1; x <= nx; x++) {
      const k = z * (nx + 1) + x;
      sum[k] = sum[k]! + sum[k - 1]! + sum[k - nx - 1]! - sum[k - nx - 2]!;
    }
  const count = (x0: number, z0: number, x1: number, z1: number) => {
    const a = Math.max(0, x0);
    const b = Math.max(0, z0);
    const c = Math.min(nx, x1);
    const d = Math.min(nz, z1);
    return sum[d * (nx + 1) + c]! - sum[b * (nx + 1) + c]! - sum[d * (nx + 1) + a]! + sum[b * (nx + 1) + a]!;
  };
  let best = -1;
  let bx = 0;
  let bz = 0;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const n = count(x - HALF, z - HALF, x + HALF + 1, z + HALF + 1);
      if (n > best) [best, bx, bz] = [n, x, z];
    }
  const cx = minX + (bx + 0.5) * CELL;
  const cz = minZ + (bz + 0.5) * CELL;
  // Média do que está perto do pico: o centro da cabeça, não da célula.
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (let i = 0; i < xs.length; i++) {
    if (Math.hypot(xs[i]! - cx, zs[i]! - cz) > 0.11) continue;
    sx += xs[i]!;
    sz += zs[i]!;
    n++;
  }
  return new THREE.Vector3(sx / n, eyeY, sz / n);
}

/**
 * Onde a busca da cabeça erra, porque cabelo, cocar, cajado ou o bicho ao lado pesam mais que o
 * rosto: quanto o rosto está fora do meio no busto, em frações da largura do quadro (+ = à direita).
 * Medido nos bustos, numa grade de 10%.
 */
const FACE_NUDGE: Partial<Record<HeroId, number>> = {
  homem_velho: -0.5, // o cajado ao lado do rosto
  pegaso: -0.3, // o cavalo alado
  unicornio: -0.12, // o unicórnio
  lebre: 0.41, // as orelhas e o cabelo ao vento
  cerbero: 0.41, // o cabelo comprido
  indio: 0.44, // o cocar e a aljava
  telescopio: 0.33, // o coque com as fitas
  caes_de_caca: 0.29, // a aljava
  microscopio: 0.24, // o coque
  esquadro: 0.21, // o coque
  escorpiao: 0.12,
  mesa: 0.16, // a nuvem
  vela: 0.19, // a vela do barco
  argo_navis: 0.08, // o navio
  veado: 0.16, // a galhada
};

/** O ponto `p` do herói depois do giro `yaw` em torno do eixo vertical. */
const turned = (p: THREE.Vector3, yaw: number) => p.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

function Rig({ subject, head }: { subject: Subject; head: THREE.Vector3 | null }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { y, fit, yaw } = frameFor(subject);
  // No busto a câmera segue a cabeça; corpo inteiro e inimigos ficam no meio.
  const at = framing === "bust" && head ? turned(head, yaw) : new THREE.Vector3();
  const nudge = framing === "bust" && subject.kind === "hero" ? (FACE_NUDGE[subject.id as HeroId] ?? 0) * fit : 0;
  const [ax, az] = [at.x + nudge, at.z];
  useEffect(() => {
    camera.fov = 26;
    const distance = fit / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Um pouco de cima, como uma foto de estúdio.
    camera.position.set(ax, y + distance * 0.08, az + distance);
    camera.lookAt(ax, y, az);
    camera.near = 0.05;
    camera.far = 50;
    camera.updateProjectionMatrix();
  }, [camera, y, fit, ax, az]);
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

function HeroSubject({ id, twin, head, onHead, onReady }: { id: HeroId; twin?: Twin; head: THREE.Vector3 | null; onHead(p: THREE.Vector3): void; onReady(): void }) {
  const [instance, setInstance] = useState<HeroInstance | null>(null);
  /** O que vai para a foto: o herói, ou um irmão só dos Gêmeos, centrado e de frente como no tabuleiro. */
  const [subject, setSubject] = useState<THREE.Object3D | null>(null);
  const { yaw } = frameFor({ kind: "hero", id });
  useEffect(() => {
    let alive = true;
    void acquireHero(id).then((got) => {
      if (!alive) return;
      got.hero.root.rotation.set(0, 0, 0);
      let shot: THREE.Object3D = got.hero.root;
      if (twin) {
        const place = isolateTwin(got.hero.root, twin);
        const shift = new THREE.Group();
        shift.position.copy(place.offset);
        shift.add(got.hero.root);
        const turn = new THREE.Group();
        turn.rotation.y = place.facing;
        turn.add(shift);
        shot = new THREE.Group().add(turn);
      }
      // O par dos Gêmeos: o busto procura a cabeça de Castor (o rosto da carta), com Pólux ao lado.
      const solo = id === "gemeos" && !twin ? isolateTwin(got.hero.root, "castor") : null;
      onHead(findHead(shot, heroEyeY(id)));
      solo?.restore();
      setSubject(shot);
      setInstance(got);
    });
    return () => {
      alive = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = useRef(0);
  useFrame(() => {
    if (!instance || !head) return;
    // Um instante fixo da respiração: o retrato sai igual em toda rodada.
    instance.mixer.setTime(0.8);
    instance.hero.update(0.8, "pose");
    if (++frames.current === 4) onReady();
  });
  if (!instance || !subject) return null;
  return (
    <>
      <primitive object={subject} rotation={[0, yaw, 0]} />
      {debugHead && head && (
        <mesh position={turned(head, yaw)}>
          <sphereGeometry args={[0.012, 12, 8]} />
          <meshBasicMaterial color="#ff2a55" depthTest={false} />
        </mesh>
      )}
    </>
  );
}

function EnemySubject({ kind, onReady }: { kind: EnemyKind; onReady(): void }) {
  const frames = useRef(0);
  // Com modelo pronto, só fotografa depois que ele chegou (antes aparece a figura de código).
  const [loaded, setLoaded] = useState(!ENEMY_MODELS[kind]);
  useEffect(() => {
    void loadEnemyModel(kind)?.then(() => setLoaded(true));
  }, [kind]);
  useFrame(() => {
    if (loaded && ++frames.current === 6) onReady();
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
  const [head, setHead] = useState<THREE.Vector3 | null>(null);
  return (
    <>
      <Rig subject={subject} head={head} />
      {subject.kind === "hero" ? (
        <HeroSubject id={subject.id as HeroId} twin={subject.twin} head={head} onHead={setHead} onReady={ready} />
      ) : (
        <EnemySubject kind={subject.id as EnemyKind} onReady={ready} />
      )}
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
        {job && <Shooter key={`${job.subject.kind}:${job.subject.id}:${job.subject.twin ?? ""}`} job={job} done={() => setJob(null)} />}
      </Canvas>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
