import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Rarity } from "../core/types";
import { HERO_RECIPES } from "../../art3d/heroes3d";
import { HEROES, type HeroId } from "../data/heroes";
import { ConstellationHalo } from "./ConstellationHalo";
import { acquireHero, releaseHero, type HeroInstance } from "./heroModels";
import { STATIC_HEROES, type HeroDetail } from "./staticHeroes";
import { GEO, glow } from "./toon";

/** Cor do filete aceso no pedestal, pela raridade. */
const RIM: Record<Rarity, string> = { 3: "#c9d4ea", 4: "#a993ff", 5: "#f2c96c", 6: "#ffffff" };
/** Escala do herói (1,70 m de corpo) na miniatura: um pouco mais de uma casa de altura. */
const SCALE = 0.7;
const PEDESTAL_TOP = 0.1;

/** Altura dos olhos do herói na miniatura (sobre o pedestal), em unidades da miniatura. */
export const figurineEyeY = (heroId: HeroId) => PEDESTAL_TOP + heroEyeY(heroId) * SCALE;

/** Altura dos olhos do herói (m), sem pedestal nem escala. */
export const heroEyeY = (heroId: HeroId) => STATIC_HEROES[heroId]?.eyeY ?? HERO_RECIPES[heroId]?.eyeY ?? 1.656;

/** Pedra escura polida (reflete o ambiente de estúdio): o herói é a cor, o pedestal é o palco. */
const STONE = new THREE.MeshStandardMaterial({ color: "#161b36", metalness: 0.55, roughness: 0.38 });
const STONE_EDGE = new THREE.MeshStandardMaterial({ color: "#2a3260", metalness: 0.7, roughness: 0.3 });
const BODY = new THREE.CylinderGeometry(0.4, 0.43, 0.08, 6);
const LIP = new THREE.CylinderGeometry(0.43, 0.43, 0.02, 6);
/** Filete de luz embutido no topo, um pouco para dentro da borda. */
const INLAY = new THREE.RingGeometry(0.33, 0.355, 6);

function Pedestal({ rarity }: { rarity: Rarity }) {
  const holo = useMemo(() => (rarity === 6 ? glow("#ffffff", 1.8).clone() : null), [rarity]);
  useFrame(({ clock }) => {
    // ★6: o filete gira pelo arco-íris, como a moldura holográfica das cartas.
    holo?.color.setHSL((clock.elapsedTime * 0.12) % 1, 0.8, 0.7).multiplyScalar(1.8);
  });
  const rim = holo ?? glow(RIM[rarity], rarity >= 5 ? 1.7 : 1.25);
  return (
    <group>
      <mesh geometry={BODY} material={STONE} position={[0, 0.04, 0]} />
      <mesh geometry={LIP} material={STONE_EDGE} position={[0, 0.085, 0]} />
      <mesh geometry={INLAY} material={rim} position={[0, 0.097, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]} />
    </group>
  );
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

/** Metade do modelo que fica visível: `left` é o lado −x do modelo, `right` o lado +x. */
export type FigurineHalf = "left" | "right";

/**
 * Corta o modelo ao meio (plano no centro dele) e o recentra na casa. Serve aos Gêmeos: o modelo
 * traz os dois irmãos lado a lado, e no tabuleiro cada irmão é uma peça. Troca os materiais por
 * cópias com o plano de corte, para não cortar as outras instâncias que dividem o mesmo arquivo.
 */
function useHalf(instance: HeroInstance | null, half: FigurineHalf | undefined): number {
  const gl = useThree((s) => s.gl);
  const plane = useMemo(() => new THREE.Plane(), []);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    if (!instance || !half) return;
    gl.localClippingEnabled = true;
    const root = instance.hero.root;
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    const cut = (m: THREE.Material) => {
      const c = m.clone();
      c.clippingPlanes = [plane];
      c.clipShadows = true;
      return c;
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.computeBoundingBox();
      box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(toRoot.clone().multiply(mesh.matrixWorld)));
      swapped.push([mesh, mesh.material]);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cut) : cut(mesh.material);
    });
    // O irmão que fica está a um quarto da largura do centro: puxa-o de volta para o meio da casa.
    const quarter = (box.max.x - box.min.x) / 4;
    setShift((half === "left" ? quarter : -quarter) * SCALE);
    return () => {
      for (const [mesh, original] of swapped) {
        const current = mesh.material;
        for (const m of Array.isArray(current) ? current : [current]) m.dispose();
        mesh.material = original;
      }
      setShift(0);
    };
  }, [instance, half, gl, plane]);
  useFrame(() => {
    if (!instance || !half) return;
    // O plano é do mundo: acompanha a peça que anda e gira.
    const root = instance.hero.root;
    const normal = new THREE.Vector3(half === "left" ? -1 : 1, 0, 0).transformDirection(root.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3().setFromMatrixPosition(root.matrixWorld));
  });
  return shift;
}

/** O herói 3D, emprestado do conjunto de heróis montados enquanto está na cena. */
function HeroBody({ heroId, detail, half }: { heroId: HeroId; detail: HeroDetail; half?: FigurineHalf }) {
  const [instance, setInstance] = useState<HeroInstance | null>(null);
  const shift = useHalf(instance, half);
  useEffect(() => {
    let alive = true;
    let held: HeroInstance | null = null;
    acquireHero(heroId, detail).then(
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
  }, [heroId, detail]);

  useFrame(({ clock }, delta) => {
    if (!instance) return;
    instance.mixer.update(Math.min(delta, 0.05));
    instance.hero.update(clock.elapsedTime, "pose");
  });

  if (!instance) return <Forming color={HEROES[heroId].palette.accent} />;
  return (
    <group position={[shift, 0, 0]}>
      <primitive object={instance.hero.root} dispose={null} scale={SCALE} />
    </group>
  );
}

interface FigurineProps {
  heroId: HeroId;
  /** Halo da constelação atrás da miniatura. */
  halo?: boolean;
  pedestal?: boolean;
  /** `board` onde a peça aparece pequena (tabuleiro, início): a versão leve do modelo. */
  detail?: HeroDetail;
  /** Só uma metade do modelo (os Gêmeos no tabuleiro: um irmão por peça). */
  half?: FigurineHalf;
}

/** Miniatura do herói: o herói 3D de pé no pedestal da cor da raridade. */
export function Figurine({ heroId, halo = false, pedestal = true, detail = "close", half }: FigurineProps) {
  const def = HEROES[heroId];
  return (
    <group>
      {pedestal && <Pedestal rarity={def.rarity} />}
      <group position={[0, pedestal ? PEDESTAL_TOP : 0, 0]}>
        <HeroBody heroId={heroId} detail={detail} half={half} />
      </group>
      {halo && <ConstellationHalo constellationId={heroId} size={1.5} position={[0, 1.05, -0.55]} />}
    </group>
  );
}
