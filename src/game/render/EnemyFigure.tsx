import { Outlines } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { EnemyKind } from "../data/enemies";
import { GEO, glow, toon } from "./toon";
import { useQuality } from "./quality";

const SHARD = "#6b2fa0";
const SHARD_LIGHT = "#9a4fd0";
const OUTLINE = "#ff7aa8";

/** Aro vermelho no chão: o "pedestal" dos Eclipsados, para ler de longe quem é inimigo. */
function Base({ size = 1 }: { size?: number }) {
  return <mesh geometry={GEO.ring} material={glow("#ff3b6b", 1.6)} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={size} />;
}

/** Eclipsados: cristais, lentes e buracos escuros com brilho magenta, o contraste dos heróis claros. */
export function EnemyFigure({ kind, phase = 1, facing = 0 }: { kind: EnemyKind; phase?: number; facing?: number }) {
  const ref = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  const { outlines } = useQuality();

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + seed;
    if (ref.current) ref.current.position.y = Math.sin(t * 2.4) * 0.04;
    // A coroa do Eclipse gira no próprio plano (de frente para a câmera); o resto gira em pé.
    if (spin.current) spin.current.rotation[kind === "eclipse" ? "z" : "y"] += delta * (kind === "eclipse" ? 0.6 : 1.4);
  });

  const line = outlines ? <Outlines thickness={0.02} color={OUTLINE} /> : null;

  if (kind === "fragmento") {
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group ref={spin} position={[0, 0.5, 0]}>
            <mesh geometry={GEO.orb} material={toon(SHARD)} scale={[0.26, 0.42, 0.26]}>
              {line}
            </mesh>
            <mesh geometry={GEO.orb} material={toon(SHARD_LIGHT)} position={[0.2, -0.12, 0.05]} rotation={[0, 0, 0.6]} scale={[0.11, 0.22, 0.11]}>
              {line}
            </mesh>
            <mesh geometry={GEO.ball} material={glow("#ff3b6b", 2.6)} scale={0.09} position={[0, 0.04, 0.22]} />
          </group>
        </group>
      </group>
    );
  }

  if (kind === "lente") {
    return (
      <group rotation={[0, facing, 0]}>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.55, 0]}>
            <mesh geometry={GEO.torus} material={toon(SHARD)} scale={0.26}>
              {line}
            </mesh>
            <mesh geometry={GEO.disc} material={glow("#ff4fd8", 1.8)} scale={0.2} />
            <mesh geometry={GEO.disc} material={glow("#ff4fd8", 1.8)} scale={0.2} rotation={[0, Math.PI, 0]} />
            <mesh geometry={GEO.cone} material={toon(SHARD_LIGHT)} position={[0, -0.36, 0]} rotation={[Math.PI, 0, 0]} scale={[0.07, 0.2, 0.07]} />
          </group>
        </group>
      </group>
    );
  }

  if (kind === "buraco") {
    return (
      <group>
        <Base />
        <group ref={ref}>
          <group position={[0, 0.5, 0]}>
            <mesh geometry={GEO.sphere} scale={0.24}>
              <meshBasicMaterial color="#020108" />
            </mesh>
            <group ref={spin} rotation={[0.5, 0, 0.2]}>
              <mesh geometry={GEO.torus} material={glow("#ff8a3d", 2)} scale={[0.4, 0.4, 0.5]} rotation={[Math.PI / 2, 0, 0]} />
            </group>
          </group>
        </group>
      </group>
    );
  }

  // Eclipse: disco negro com a coroa acesa; na fase 2 a coroa fica vermelha.
  const corona = phase >= 2 ? "#ff4a3d" : "#ffd27a";
  return (
    <group ref={ref}>
      <group position={[0, 1.05, 0]}>
        <mesh geometry={GEO.sphere} scale={0.62}>
          <meshBasicMaterial color="#020108" />
        </mesh>
        <group ref={spin}>
          <mesh geometry={GEO.torus} material={glow(corona, 2.4)} scale={[0.78, 0.78, 1.4]} />
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return (
              <mesh
                key={i}
                geometry={GEO.cone}
                material={glow(corona, 2)}
                position={[Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0]}
                rotation={[0, 0, a - Math.PI / 2]}
                scale={[0.06, 0.24, 0.06]}
              />
            );
          })}
        </group>
      </group>
    </group>
  );
}
