import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type * as THREE from "three";
import { useBattle } from "../../../store/battle";
import { battleBaseRate, battleNow, battleRate } from "../../../store/battleClock";
import { useMeta } from "../../../store/meta";
import { useReducedMotion } from "../quality";
import { VfxDirector } from "./director";
import { dimMesh, flashMesh } from "./meshes";

/** Os efeitos da luta: o diretor lê a linha do tempo a cada quadro e desenha o que está acontecendo. */
export function BattleVfx() {
  const camera = useThree((s) => s.camera);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const quality = useMeta((s) => s.save.settings.quality);
  const reduced = useReducedMotion();
  const director = useMemo(() => new VfxDirector(() => cameraRef.current), []);
  const dim = useMemo(() => dimMesh(), []);
  const glare = useMemo(() => flashMesh(), []);

  useEffect(() => director.configure(quality === "low" ? 0.5 : 1, reduced), [director, quality, reduced]);
  useEffect(
    () => () => {
      director.dispose();
      for (const mesh of [dim, glare]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    },
    [director, dim, glare],
  );

  useFrame((_, delta) => {
    const { fx, state } = useBattle.getState();
    // No relógio da batalha: na vez do Eclipse em 2× ou 3×, os efeitos correm junto.
    // O clarão de tela anda sem a pausa do impacto (`flashDt`): pisca e some enquanto a cena congela.
    director.frame(fx, state, battleNow(), Math.min(delta, 0.05) * battleRate(), Math.min(delta, 0.05) * battleBaseRate());
    const material = dim.material as THREE.ShaderMaterial;
    material.uniforms.uAlpha!.value = director.dim;
    dim.visible = director.dim > 0.004;
    // O clarão do golpe da ultimate: a tela inteira acende na cor dele por um instante.
    const flash = glare.material as THREE.ShaderMaterial;
    flash.uniforms.uAlpha!.value = director.glare;
    (flash.uniforms.uTint!.value as THREE.Color).copy(director.glareColor);
    glare.visible = director.glare > 0.004;
  });

  return (
    <>
      <primitive object={director.root} />
      <primitive object={dim} />
      <primitive object={glare} />
    </>
  );
}
