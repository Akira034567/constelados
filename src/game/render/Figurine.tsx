import { Outlines } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import type { Rarity } from "../core/types";
import { HEROES, type HeroId } from "../data/heroes";
import { ConstellationHalo } from "./ConstellationHalo";
import { GEO, glow, toon } from "./toon";
import { useQuality } from "./quality";

const PEDESTAL: Record<Rarity, string> = { 3: "#aeb9cc", 4: "#8b6cf0", 5: "#e8b23e", 6: "#ffffff" };
const OUTLINE = "#0a0e26";

/** Malha com contorno toon (casco invertido) quando a qualidade permite. */
function Part({
  geometry,
  material,
  position,
  rotation,
  scale,
  outline = true,
  children,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  outline?: boolean;
  children?: ReactNode;
}) {
  const { outlines } = useQuality();
  return (
    <mesh geometry={geometry} material={material} position={position} rotation={rotation} scale={scale}>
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

interface FigurineProps {
  heroId: HeroId;
  /** Halo da constelação atrás da miniatura. */
  halo?: boolean;
  pedestal?: boolean;
  idle?: boolean;
}

/**
 * Miniatura procedural: pedestal hexagonal da cor da raridade, manto, peito, cabeça icosaedro,
 * acessório da classe e os detalhes do herói. Tudo em primitivas compartilhadas, sem arquivos.
 */
export function Figurine({ heroId, halo = false, pedestal = true, idle = true }: FigurineProps) {
  const def = HEROES[heroId];
  const { body, accent, trim } = def.palette;
  const bodyRef = useRef<THREE.Group>(null);
  const orbRef = useRef<THREE.Mesh>(null);
  const seed = useMemo(() => Math.random() * 10, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    if (bodyRef.current && idle) {
      bodyRef.current.position.y = Math.sin(t * 2) * 0.025;
      bodyRef.current.rotation.y = Math.sin(t * 0.7) * 0.12;
    }
    if (orbRef.current) {
      orbRef.current.position.set(Math.cos(t * 1.6) * 0.34, 0.78 + Math.sin(t * 3) * 0.05, Math.sin(t * 1.6) * 0.34);
      orbRef.current.rotation.y = t * 2;
    }
  });

  const skin = accent;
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

      <group ref={bodyRef}>
        <group position={[0, pedestal ? 0.15 : 0, 0]}>
          <Part geometry={GEO.robe} material={toon(body)} position={[0, 0.3, 0]} />
          <Part geometry={GEO.belt} material={toon(trim)} position={[0, 0.48, 0]} rotation={[Math.PI / 2, 0, 0]} outline={false} />
          <Part geometry={GEO.chest} material={toon(accent)} position={[0, 0.7, 0]} />
          <Part geometry={GEO.head} material={toon(skin)} position={[0, 0.94, 0]} />
          {/* Olhos e a estrela da testa. */}
          <mesh geometry={GEO.eye} material={toon("#141833")} position={[-0.055, 0.95, 0.145]} />
          <mesh geometry={GEO.eye} material={toon("#141833")} position={[0.055, 0.95, 0.145]} />
          <mesh geometry={GEO.orb} material={glow("#fff3c4", 2.4)} position={[0, 1.04, 0.13]} scale={0.026} />

          <ClassGear cls={def.cls} accent={accent} trim={trim} body={body} orbRef={orbRef} />
          {def.features.map((feature) => (
            <Feature key={feature} feature={feature} body={body} accent={accent} trim={trim} />
          ))}
        </group>
      </group>

      {halo && <ConstellationHalo constellationId={heroId} size={1.5} position={[0, 1.05, -0.55]} />}
    </group>
  );
}

function ClassGear({
  cls,
  accent,
  trim,
  body,
  orbRef,
}: {
  cls: string;
  accent: string;
  trim: string;
  body: string;
  orbRef: React.RefObject<THREE.Mesh | null>;
}) {
  switch (cls) {
    case "guardiao":
      return (
        <group position={[-0.27, 0.5, 0.12]} rotation={[Math.PI / 2, 0, -0.35]}>
          <Part geometry={GEO.shield} material={toon(trim)} />
          <mesh geometry={GEO.orb} material={glow(accent, 1.6)} position={[0, -0.04, 0]} scale={0.05} />
        </group>
      );
    case "lamina":
      return (
        <>
          <Part geometry={GEO.cone} material={toon("#dfe6ff")} position={[-0.3, 0.45, 0.08]} rotation={[0.3, 0, 0.5]} scale={[0.04, 0.38, 0.04]} />
          <Part geometry={GEO.cone} material={toon("#dfe6ff")} position={[0.3, 0.45, 0.08]} rotation={[0.3, 0, -0.5]} scale={[0.04, 0.38, 0.04]} />
        </>
      );
    case "arqueiro":
      return (
        <group position={[0.3, 0.6, 0.02]} rotation={[0, 0, -Math.PI / 2]}>
          <Part geometry={GEO.bow} material={toon(trim)} />
          <mesh geometry={GEO.line} material={glow(accent, 1.4)} scale={[0.006, 0.6, 0.006]} rotation={[0, 0, Math.PI / 2]} />
        </group>
      );
    case "mistico":
      return <mesh ref={orbRef} geometry={GEO.orb} material={glow(accent, 2.2)} scale={0.085} />;
    case "curandeiro":
      return (
        <group position={[0.3, 0.5, 0.05]}>
          <Part geometry={GEO.staff} material={toon(body)} />
          <mesh geometry={GEO.orb} material={glow(trim === "#8a4a6a" ? "#ffd6ec" : accent, 2.2)} position={[0, 0.52, 0]} scale={0.075} />
        </group>
      );
    default:
      return null;
  }
}

function Feature({ feature, body, accent, trim }: { feature: string; body: string; accent: string; trim: string }) {
  switch (feature) {
    case "ears":
      return (
        <>
          <Part geometry={GEO.cone} material={toon(body)} position={[-0.09, 1.11, 0]} rotation={[0, 0, 0.25]} scale={[0.06, 0.16, 0.06]} />
          <Part geometry={GEO.cone} material={toon(body)} position={[0.09, 1.11, 0]} rotation={[0, 0, -0.25]} scale={[0.06, 0.16, 0.06]} />
          <mesh geometry={GEO.cone} material={toon("#1a1a2a")} position={[-0.11, 1.21, 0]} rotation={[0, 0, 0.25]} scale={[0.02, 0.06, 0.02]} />
          <mesh geometry={GEO.cone} material={toon("#1a1a2a")} position={[0.11, 1.21, 0]} rotation={[0, 0, -0.25]} scale={[0.02, 0.06, 0.02]} />
        </>
      );
    case "beak":
      return <Part geometry={GEO.cone} material={toon("#f5c04a")} position={[0, 0.9, 0.2]} rotation={[Math.PI / 2, 0, 0]} scale={[0.06, 0.16, 0.05]} />;
    case "wings":
      return (
        <>
          <Part geometry={GEO.wing} material={toon(body)} position={[-0.27, 0.72, -0.12]} rotation={[0.2, 0.5, 0.5]} />
          <Part geometry={GEO.wing} material={toon(body)} position={[0.27, 0.72, -0.12]} rotation={[0.2, -0.5, -0.5]} />
        </>
      );
    case "crown":
      return (
        <group position={[0, 1.1, 0]}>
          {[0, 1, 2, 3, 4].map((i) => {
            const a = (i / 5) * Math.PI * 2;
            return <mesh key={i} geometry={GEO.cone} material={glow("#ffd86b", 1.5)} position={[Math.cos(a) * 0.1, 0.04, Math.sin(a) * 0.1]} scale={[0.03, 0.09, 0.03]} />;
          })}
        </group>
      );
    case "stinger":
      return (
        <group position={[0, 0.25, -0.28]}>
          {[0, 1, 2, 3].map((i) => (
            <Part key={i} geometry={GEO.ball} material={toon(i % 2 ? accent : body)} position={[0, i * 0.16, -Math.sin(i * 0.7) * 0.12]} scale={0.075 - i * 0.008} />
          ))}
          <mesh geometry={GEO.cone} material={glow(accent, 2)} position={[0, 0.66, 0.02]} rotation={[0.9, 0, 0]} scale={[0.05, 0.16, 0.05]} />
        </group>
      );
    case "belt":
      // As Três Marias no cinto.
      return (
        <>
          {[-0.09, 0, 0.09].map((x, i) => (
            <mesh key={i} geometry={GEO.orb} material={glow("#ffe7a3", 2.8)} position={[x, 0.49 + i * 0.012, 0.215]} scale={0.032} />
          ))}
        </>
      );
    case "hood":
      return <Part geometry={GEO.cone6} material={toon(body)} position={[0, 1.2, -0.03]} rotation={[-0.15, 0, 0]} scale={[0.16, 0.24, 0.16]} />;
    case "plume":
      return <Part geometry={GEO.cone} material={toon(trim)} position={[0.06, 1.12, -0.06]} rotation={[-0.5, 0, -0.4]} scale={[0.035, 0.24, 0.035]} />;
    default:
      return null;
  }
}
