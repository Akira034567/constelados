import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type * as THREE from "three";
import { useBattle } from "../../../store/battle";
import { battleNow, battleRate } from "../../../store/battleClock";
import { useMeta } from "../../../store/meta";
import { useReducedMotion } from "../quality";
import { VfxDirector } from "./director";
import { dimMesh } from "./meshes";

/** Os efeitos da luta: o diretor lê a linha do tempo a cada quadro e desenha o que está acontecendo. */
export function BattleVfx() {
  const camera = useThree((s) => s.camera);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const quality = useMeta((s) => s.save.settings.quality);
  const reduced = useReducedMotion();
  const director = useMemo(() => new VfxDirector(() => cameraRef.current), []);
  const dim = useMemo(() => dimMesh(), []);

  useEffect(() => director.configure(quality === "low" ? 0.5 : 1, reduced), [director, quality, reduced]);
  useEffect(
    () => () => {
      director.dispose();
      dim.geometry.dispose();
      (dim.material as THREE.Material).dispose();
    },
    [director, dim],
  );

  useFrame((_, delta) => {
    const { fx, state } = useBattle.getState();
    // No relógio da batalha: na vez do Eclipse em 2× ou 3×, os efeitos correm junto.
    director.frame(fx, state, battleNow(), Math.min(delta, 0.05) * battleRate());
    const material = dim.material as THREE.ShaderMaterial;
    material.uniforms.uAlpha!.value = director.dim;
    dim.visible = director.dim > 0.004;
  });

  return (
    <>
      <primitive object={director.root} />
      <primitive object={dim} />
    </>
  );
}
