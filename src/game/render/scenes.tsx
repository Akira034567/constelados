import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useNav } from "../../app/nav";
import { useMeta } from "../../store/meta";
import { haptic, sfx } from "../../ui/feedback";
import type { HeroId } from "../data/heroes";
import { useCameraRig, type RigOptions } from "./cameraRig";
import { ConstellationHalo } from "./ConstellationHalo";
import { Figurine, figurineEyeY } from "./Figurine";
import { heroSpin, MAX_HERO_ZOOM } from "./heroSpin";
import { squadBridge } from "./squadBridge";
import { glow } from "./toon";

// ------------------------------------------------------------------ plataforma (astrolábio)

/**
 * Gravação do astrolábio, desenhada uma vez num canvas: anéis concêntricos, a régua de graus na
 * borda, os doze raios do zodíaco e algumas estrelas soltas. Branca: o material tinge de ouro.
 */
const engraving = (() => {
  if (typeof document === "undefined") return null;
  const size = 1024;
  const c = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.translate(c, c);
  g.strokeStyle = "#ffffff";
  g.fillStyle = "#ffffff";
  const ring = (r: number, width: number, alpha: number) => {
    g.globalAlpha = alpha;
    g.lineWidth = width;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  };
  ring(c * 0.97, 3, 0.9);
  ring(c * 0.93, 1.5, 0.55);
  ring(c * 0.8, 1.2, 0.35);
  ring(c * 0.58, 2, 0.55);
  ring(c * 0.555, 1, 0.3);
  ring(c * 0.3, 1, 0.25);
  // Régua de graus entre os dois anéis de fora: traço maior a cada 10°, médio a cada 5°.
  for (let i = 0; i < 360; i += 2.5) {
    const major = i % 30 === 0;
    const mid = i % 10 === 0;
    const a = (i * Math.PI) / 180;
    const r1 = c * 0.93;
    const r2 = c * (major ? 0.86 : mid ? 0.885 : 0.905);
    g.globalAlpha = major ? 0.8 : mid ? 0.5 : 0.3;
    g.lineWidth = major ? 2.4 : 1.2;
    g.beginPath();
    g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    g.stroke();
  }
  // Doze raios do zodíaco, do anel do meio até a régua.
  g.globalAlpha = 0.16;
  g.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    g.beginPath();
    g.moveTo(Math.cos(a) * c * 0.3, Math.sin(a) * c * 0.3);
    g.lineTo(Math.cos(a) * c * 0.8, Math.sin(a) * c * 0.8);
    g.stroke();
  }
  // Losangos nas doze divisões, no anel do meio.
  g.globalAlpha = 0.7;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * c * 0.568;
    const y = Math.sin(a) * c * 0.568;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-9, 0);
    g.lineTo(0, -4);
    g.lineTo(9, 0);
    g.lineTo(0, 4);
    g.closePath();
    g.fill();
    g.restore();
  }
  // Poeira de estrelas entre os anéis (semente fixa: o desenho é sempre o mesmo).
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    const r = c * (0.32 + rand() * 0.46);
    g.globalAlpha = 0.25 + rand() * 0.5;
    g.beginPath();
    g.arc(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rand() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
})();

/** Aura macia em volta do disco (vista de cima, como luz rebatida no céu). */
const aura = (() => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  grad.addColorStop(0, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();

const DISC_STONE = new THREE.MeshStandardMaterial({ color: "#0b0e24", metalness: 0.2, roughness: 0.78, envMapIntensity: 0.18 });
const DISC_EDGE = new THREE.MeshStandardMaterial({ color: "#2a2f55", metalness: 0.6, roughness: 0.35, envMapIntensity: 0.5 });

/** Plataforma flutuante: um astrolábio de pedra escura com a gravação acesa em ouro. */
function Platform({ radius = 2.1 }: { radius?: number }) {
  const plate = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const engraved = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: engraving,
        color: new THREE.Color("#edc56b").multiplyScalar(1.05),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const glowAura = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: aura,
        color: "#6b5cd6",
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  useFrame((_, delta) => {
    // A gravação gira devagar, como um astrolábio de verdade acompanhando o céu.
    if (plate.current) plate.current.rotation.z += delta * 0.03;
    if (inner.current) inner.current.rotation.z -= delta * 0.12;
  });
  return (
    <group>
      <mesh material={glowAura} position={[0, -0.2, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={radius * 3.2}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh material={DISC_STONE} position={[0, -0.09, 0]}>
        <cylinderGeometry args={[radius, radius * 0.9, 0.16, 96]} />
      </mesh>
      <mesh material={DISC_EDGE} position={[0, -0.005, 0]}>
        <cylinderGeometry args={[radius * 1.005, radius * 1.005, 0.012, 96, 1, true]} />
      </mesh>
      <mesh ref={plate} material={engraved} position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius * 0.995, 96]} />
      </mesh>
      {/* Arco interno aceso que gira ao contrário: o ponteiro do astrolábio. */}
      <mesh ref={inner} material={glow("#edc56b", 1.35)} position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.6, radius * 0.612, 96, 1, 0, Math.PI * 0.9]} />
      </mesh>
      <mesh material={glow("#f6dc9a", 1.25)} position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.985, radius, 128]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ cenas

/**
 * Vagas do esquadrão em duas fileiras, como uma foto de time. Espelham a formação da batalha: as
 * vagas 1 e 2 na frente da câmera, no centro (a fileira de trás no tabuleiro); as 3 e 4 atrás,
 * nas pontas (uma fileira mais perto dos inimigos).
 */
const SLOTS: [number, number, number][] = [
  [-0.55, 0, 0.5],
  [0.55, 0, 0.5],
  [-1.2, 0, -0.45],
  [1.2, 0, -0.45],
];

/** O que o time ocupa na altura (m), já com a perspectiva: dos pés da fileira da frente às cabeças da de trás. */
const TEAM_BOTTOM = -0.15;
const TEAM_TOP = 1.7;

/**
 * Esquadrão: o time cabe no vão entre a Formação e a bandeja, medido pela tela (`squadBridge`), e
 * fica no meio dele. Nunca maior que o enquadramento antigo (5,2 m de largura); num vão apertado
 * encolhe até 9 m, em vez de passar por trás dos painéis.
 */
function squadFrame(size: { width: number; height: number }): RigOptions {
  const gap = squadBridge.gap;
  if (!gap || size.height <= 0) return { target: [0, 1.55, 0], fitWidth: 5.2, elevation: 14 };
  const aspect = size.width / size.height;
  const share = Math.max(0.08, (gap.bottom - gap.top) / size.height);
  const middle = (gap.top + gap.bottom) / 2 / size.height;
  const fit = THREE.MathUtils.clamp(((TEAM_TOP - TEAM_BOTTOM) / (0.9 * share)) * aspect, 5.2, 9);
  const visible = fit / aspect;
  return { target: [0, (TEAM_TOP + TEAM_BOTTOM) / 2 + (middle - 0.5) * visible, 0], fitWidth: fit, elevation: 14 };
}

export function HomeScene() {
  const squad = useMeta((s) => s.save.squad);
  const go = useNav((s) => s.go);
  const screen = useNav((s) => s.screen);
  // No Esquadrão a formação ocupa o alto e as cartas o pé da tela: o time encolhe e desce para o
  // vão entre os dois painéis.
  const squadView = screen === "squad";
  const size = useThree((s) => s.size);
  useCameraRig(() => (squadView ? squadFrame(size) : { target: [0, 0.6, 0], fitWidth: 3.7, elevation: 14 }));

  return (
    <group>
      <Platform />
      {squad.map((heroId, i) =>
        heroId ? (
          <group
            key={heroId}
            position={SLOTS[i]}
            rotation={[0, -SLOTS[i]![0] * 0.12, 0]}
            onClick={(e) => {
              e.stopPropagation();
              haptic("tap");
              sfx("select");
              go("hero", { heroId });
            }}
          >
            <Figurine heroId={heroId} detail="board" />
          </group>
        ) : null,
      )}
    </group>
  );
}

/** Enquadramento da ficha sem zoom: a ficha cobre a metade de baixo, então o alvo fica abaixo da miniatura. */
const HERO_FIT = 3.8;
const HERO_TARGET_Y = -1.05;
/** Escala da miniatura na ficha. */
const HERO_SCALE = 1.3;

export function HeroScene({ heroId }: { heroId: HeroId }) {
  const group = useRef<THREE.Group>(null);
  const size = useThree((s) => s.size);
  const aspect = useRef(1);
  aspect.current = size.width / size.height;
  // Rosto e ombros: um pouco abaixo dos olhos, para o zoom máximo pegar cabeça e peito.
  const face = (figurineEyeY(heroId) - 0.22) * HERO_SCALE;

  /**
   * Zoom: a câmera chega mais perto (a largura enquadrada cai com o zoom) e o ponto de interesse
   * sai do meio do corpo e vai para o rosto, que fica no meio da área livre acima da ficha. Sem
   * zoom, o enquadramento é exatamente o de antes.
   */
  useCameraRig(() => {
    const z = heroSpin.zoom;
    const fit = HERO_FIT / z;
    // Distância (em fração da tela) do centro da imagem até o meio da área livre.
    const off = 0.5 - heroSpin.freeCenter;
    const restCenter = HERO_TARGET_Y + (off * HERO_FIT) / aspect.current;
    const t = Math.min(1, ((z - 1) / (MAX_HERO_ZOOM - 1)) * 1.8);
    const focus = restCenter + (face - restCenter) * t;
    return { target: [0, focus - (off * fit) / aspect.current, 0], fitWidth: fit, elevation: 8, speed: heroSpin.pinching ? 12 : 5 };
  });
  useFrame((_, delta) => {
    if (heroSpin.faceFront) {
      // Vira de frente pelo caminho mais curto e para ali.
      const front = Math.round(heroSpin.angle / (Math.PI * 2)) * Math.PI * 2;
      heroSpin.angle += (front - heroSpin.angle) * (1 - Math.exp(-6 * delta));
      if (Math.abs(front - heroSpin.angle) < 0.002) {
        heroSpin.angle = front;
        heroSpin.faceFront = false;
      }
    } else if (!heroSpin.dragging) {
      heroSpin.velocity *= Math.exp(-3 * delta);
      // Aproximado, a miniatura para de girar sozinha (senão o rosto foge da câmera).
      const idle = heroSpin.zoom > 1.05 ? 0 : 0.25;
      heroSpin.angle += (heroSpin.velocity + idle) * delta;
    }
    if (group.current) group.current.rotation.y = heroSpin.angle;
  });
  return (
    <group>
      <Platform radius={1.05} />
      <group ref={group} scale={HERO_SCALE}>
        <Figurine key={heroId} heroId={heroId} />
      </group>
      <group position={[0, 1.5, -1.2]}>
        <DrawnConstellation key={heroId} heroId={heroId} />
      </group>
    </group>
  );
}

/** A constelação se desenha atrás da miniatura toda vez que a ficha abre. */
function DrawnConstellation({ heroId }: { heroId: HeroId }) {
  const start = useRef(performance.now());
  return <ConstellationHalo constellationId={heroId} size={2.2} starScale={0.5} color="#5d5590" progress={() => Math.min(1, (performance.now() - start.current) / 1600)} />;
}

/** Fundo para telas sem cena própria: só o céu, com a câmera alta e lenta. */
export function SkyScene() {
  useCameraRig({ target: [0, 3, -6], fitWidth: 6, elevation: 4, speed: 2 });
  return null;
}
