import { Outlines } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { Rarity } from "../core/types";
import { HEROES, type HeroId } from "../data/heroes";
import { ConstellationHalo } from "./ConstellationHalo";
import { acquireHero, releaseHero, type HeroInstance } from "./heroModels";
import { GEO, glow, toon } from "./toon";
import { useQuality } from "./quality";

const PEDESTAL: Record<Rarity, string> = { 3: "#aeb9cc", 4: "#8b6cf0", 5: "#e8b23e", 6: "#ffffff" };
const OUTLINE = "#0a0e26";
/** Escala do herói (1,70 m de corpo) na miniatura: um pouco mais de uma casa de altura. */
const SCALE = 0.7;
const PEDESTAL_TOP = 0.15;

/** Malha com contorno toon (casco invertido) quando a qualidade permite. */
function Part({
  geometry,
  material,
  position,
  outline = true,
  children,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position?: [number, number, number];
  outline?: boolean;
  children?: ReactNode;
}) {
  const { outlines } = useQuality();
  return (
    <mesh geometry={geometry} material={material} position={position}>
      {outline && outlines && <Outlines thickness={0.022} color={OUTLINE} />}
      {children}
    </mesh>
  );
}

/** Pedestal da ★6: a cor gira pelo arco-íris, como a moldura holográfica das cartas. */
function HoloPedestal() {
  const material = useMemo(() => toon("#ffffff").clone(), []);
  useFrame(({ clock }) => {
    material.color.setHSL((clock.elapsedTime * 0.12) % 1, 0.75, 0.72);
  });
  return <Part geometry={GEO.pedestal} material={material} position={[0, 0.07, 0]} />;
}

/** Enquanto o herói é montado: a estrela dele pulsando sobre o pedestal. */
function Forming({ color }: { color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(() => glow(color, 2), [color]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    m.scale.setScalar(0.07 + 0.02 * Math.sin(t * 5));
    m.rotation.y = t * 2;
  });
  return <mesh ref={ref} geometry={GEO.orb} material={material} position={[0, 0.55, 0]} />;
}

/** O herói 3D, emprestado do conjunto de heróis montados enquanto está na cena. */
function HeroBody({ heroId }: { heroId: HeroId }) {
  const [instance, setInstance] = useState<HeroInstance | null>(null);
  useEffect(() => {
    let alive = true;
    let held: HeroInstance | null = null;
    acquireHero(heroId).then(
      (got) => {
        if (!alive) return releaseHero(got);
        held = got;
        setInstance(got);
      },
      () => undefined,
    );
    return () => {
      alive = false;
      setInstance(null);
      if (held) releaseHero(held);
    };
  }, [heroId]);

  useFrame(({ clock }, delta) => {
    if (!instance) return;
    instance.mixer.update(Math.min(delta, 0.05));
    instance.hero.update(clock.elapsedTime, "pose");
  });

  if (!instance) return <Forming color={HEROES[heroId].palette.accent} />;
  return <primitive object={instance.hero.root} dispose={null} scale={SCALE} />;
}

interface FigurineProps {
  heroId: HeroId;
  /** Halo da constelação atrás da miniatura. */
  halo?: boolean;
  pedestal?: boolean;
}

/** Miniatura do herói: o herói 3D de pé no pedestal da cor da raridade. */
export function Figurine({ heroId, halo = false, pedestal = true }: FigurineProps) {
  const def = HEROES[heroId];
  return (
    <group>
      {pedestal &&
        (def.rarity === 6 ? (
          <HoloPedestal />
        ) : (
          <>
            <Part geometry={GEO.pedestal} material={toon(PEDESTAL[def.rarity])} position={[0, 0.07, 0]} />
            <Part geometry={GEO.pedestalRim} material={glow(PEDESTAL[def.rarity], def.rarity >= 5 ? 1.6 : 1.1)} position={[0, 0.15, 0]} outline={false} />
          </>
        ))}
      <group position={[0, pedestal ? PEDESTAL_TOP : 0, 0]}>
        <HeroBody heroId={heroId} />
      </group>
      {halo && <ConstellationHalo constellationId={heroId} size={1.5} position={[0, 1.05, -0.55]} />}
    </group>
  );
}
