import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useNav } from "../../app/nav";
import { useMeta } from "../../store/meta";
import { haptic, sfx } from "../../ui/feedback";
import type { HeroId } from "../data/heroes";
import { useCameraRig } from "./cameraRig";
import { ConstellationHalo } from "./ConstellationHalo";
import { Figurine } from "./Figurine";
import { heroSpin } from "./heroSpin";
import { GEO, glow, toon } from "./toon";

/** Plataforma flutuante: o pedaço de carta celeste onde o esquadrão posa. */
function Platform({ radius = 2.1 }: { radius?: number }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ring.current) ring.current.rotation.z += delta * 0.15;
  });
  return (
    <group>
      <mesh material={toon("#1b2452")} position={[0, -0.12, 0]}>
        <cylinderGeometry args={[radius, radius * 0.82, 0.24, 6]} />
      </mesh>
      <mesh material={glow("#6d7cff", 1.3)} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.96, radius, 6]} />
      </mesh>
      <mesh ref={ring} material={glow("#f5c04a", 1.2)} position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.55, radius * 0.565, 48, 1, 0, Math.PI * 1.6]} />
      </mesh>
    </group>
  );
}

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

export function HomeScene() {
  const squad = useMeta((s) => s.save.squad);
  const go = useNav((s) => s.go);
  const screen = useNav((s) => s.screen);
  // No Esquadrão a formação ocupa o alto e as cartas o pé da tela: o time encolhe e desce para o
  // vão entre os dois painéis.
  const squadView = screen === "squad";
  useCameraRig({ target: [0, squadView ? 1.55 : 0.95, 0], fitWidth: squadView ? 5.2 : 3.6, elevation: 14 });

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
            <Figurine heroId={heroId} />
          </group>
        ) : null,
      )}
    </group>
  );
}

export function HeroScene({ heroId }: { heroId: HeroId }) {
  const group = useRef<THREE.Group>(null);
  // A ficha cobre a metade de baixo da tela: o alvo fica abaixo da miniatura para ela subir.
  useCameraRig({ target: [0, -1.05, 0], fitWidth: 3.8, elevation: 8 });
  useFrame((_, delta) => {
    if (!heroSpin.dragging) {
      heroSpin.velocity *= Math.exp(-3 * delta);
      heroSpin.angle += (heroSpin.velocity + 0.25) * delta;
    }
    if (group.current) group.current.rotation.y = heroSpin.angle;
  });
  return (
    <group>
      <Platform radius={1.1} />
      <group ref={group} scale={1.3}>
        <Figurine key={heroId} heroId={heroId} />
      </group>
      <mesh geometry={GEO.ring} material={glow("#a78bfa", 1.2)} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={2.4} />
      <group position={[0, 1.5, -1.2]}>
        <DrawnConstellation key={heroId} heroId={heroId} />
      </group>
    </group>
  );
}

/** A constelação se desenha atrás da miniatura toda vez que a ficha abre. */
function DrawnConstellation({ heroId }: { heroId: HeroId }) {
  const start = useRef(performance.now());
  return <ConstellationHalo constellationId={heroId} size={2.2} starScale={0.55} progress={() => Math.min(1, (performance.now() - start.current) / 1600)} />;
}

/** Fundo para telas sem cena própria: só o céu, com a câmera alta e lenta. */
export function SkyScene() {
  useCameraRig({ target: [0, 3, -6], fitWidth: 6, elevation: 4, speed: 2 });
  return null;
}
