import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { CONSTELLATIONS, starSize } from "../data/constellations";
import { GEO, glow } from "./toon";

interface Props {
  constellationId: string;
  size?: number;
  color?: string;
  /** 0 → 1: as estrelas acendem e as linhas crescem uma a uma (revelação do gacha). */
  progress?: number | (() => number);
  position?: [number, number, number];
  /** Multiplica o tamanho das estrelas (o fundo da ficha usa estrelas menores). */
  starScale?: number;
}

/** A constelação em 3D: estrelas brilhantes ligadas por linhas finas, num plano de frente para a câmera. */
export function ConstellationHalo({ constellationId, size = 1, color = "#cfe0ff", progress = 1, position, starScale = 1 }: Props) {
  const { stars, lines, width, height } = CONSTELLATIONS[constellationId]!;
  // Proporção real do céu: centraliza pela largura e altura verdadeiras, sem esticar.
  const points = useMemo(
    () => stars.map((s) => new THREE.Vector3((s.x - width / 2) * size, (height / 2 - s.y) * size, 0)),
    [stars, size, width, height],
  );
  const segments = useMemo(
    () =>
      lines.map(([a, b]) => {
        const from = points[a]!;
        const to = points[b]!;
        const mid = from.clone().add(to).multiplyScalar(0.5);
        const length = from.distanceTo(to);
        const angle = Math.atan2(to.y - from.y, to.x - from.x) - Math.PI / 2;
        return { from, to, mid, length, angle };
      }),
    [lines, points],
  );

  const starRefs = useRef<(THREE.Mesh | null)[]>([]);
  const lineRefs = useRef<(THREE.Mesh | null)[]>([]);
  const starMaterial = glow("#ffffff", 2.6);
  const lineMaterial = glow(color, 1.4);

  useFrame(() => {
    const p = typeof progress === "function" ? progress() : progress;
    // Primeiro metade do tempo para as estrelas, depois as linhas uma por uma.
    const starPhase = Math.min(1, p * 2);
    starRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const local = THREE.MathUtils.clamp(starPhase * stars.length - i, 0, 1);
      const base = starSize(stars[i]!.mag) * 0.04 * size * starScale;
      mesh.scale.setScalar(base * (local < 1 ? local * 1.6 : 1));
    });
    const linePhase = THREE.MathUtils.clamp(p * 2 - 1, 0, 1);
    segments.forEach((seg, i) => {
      const mesh = lineRefs.current[i];
      if (!mesh) return;
      const local = THREE.MathUtils.clamp(linePhase * segments.length - i, 0, 1);
      mesh.scale.set(0.011 * size, seg.length * local, 0.011 * size);
      // Cresce a partir da estrela de origem.
      mesh.position.copy(seg.from).lerp(seg.to, local / 2);
    });
  });

  return (
    <group position={position}>
      {points.map((p, i) => (
        <mesh key={`s${i}`} ref={(m) => void (starRefs.current[i] = m)} geometry={GEO.ball} material={starMaterial} position={p} />
      ))}
      {segments.map((seg, i) => (
        <mesh key={`l${i}`} ref={(m) => void (lineRefs.current[i] = m)} geometry={GEO.line} material={lineMaterial} rotation={[0, 0, seg.angle]} />
      ))}
    </group>
  );
}
