import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Rarity } from "../core/types";
import { HERO_RECIPES } from "../../art3d/heroes3d";
import { HEROES, type HeroId } from "../data/heroes";
import type { Twin } from "../data/twins";
import { ConstellationHalo } from "./ConstellationHalo";
import { acquireHero, releaseHero, type HeroInstance } from "./heroModels";
import { STATIC_HEROES, TWIN_MODELS, type HeroDetail } from "./staticHeroes";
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

/** Onde fica um irmão dos Gêmeos sozinho: o deslocamento que leva o quadril dele ao centro e o giro. */
export interface TwinPlace {
  offset: THREE.Vector3;
  facing: number;
  /** Mostra o outro irmão de novo (o herói montado volta ao conjunto e pode servir ao par depois). */
  restore(): void;
}

/**
 * Deixa só um irmão dos Gêmeos à vista: esconde a peça do outro no modelo e diz como pôr o modelo para o
 * quadril do irmão ficar no meio da casa, de frente (veja `TWIN_MODELS`). O deslocamento é no espaço do
 * herói montado, antes da escala da miniatura.
 */
export function isolateTwin(root: THREE.Object3D, twin: Twin): TwinPlace {
  const hidden: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.name in TWIN_MODELS && o.name !== twin && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  // O arquivo entra escalado e assentado no chão (`buildStatic`): o pivô vai junto.
  const body = root.children[0]!;
  body.updateMatrix();
  const { pivot, facing } = TWIN_MODELS[twin];
  const at = new THREE.Vector3(pivot[0], 0, pivot[1]).applyMatrix4(body.matrix);
  return {
    offset: new THREE.Vector3(-at.x, 0, -at.z),
    facing,
    restore: () => {
      for (const o of hidden) o.visible = true;
    },
  };
}

/** O herói 3D, emprestado do conjunto de heróis montados enquanto está na cena. */
function HeroBody({ heroId, detail, twin }: { heroId: HeroId; detail: HeroDetail; twin?: Twin }) {
  const [instance, setInstance] = useState<HeroInstance | null>(null);
  const [place, setPlace] = useState<TwinPlace | null>(null);
  useEffect(() => {
    if (!instance || !twin) return;
    const got = isolateTwin(instance.hero.root, twin);
    setPlace(got);
    return () => {
      got.restore();
      setPlace(null);
    };
  }, [instance, twin]);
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

  // Um irmão só: até saber onde ele fica, nada de mostrar o par inteiro por um quadro.
  if (!instance || (twin && !place)) return <Forming color={HEROES[heroId].palette.accent} />;
  if (!place) return <primitive object={instance.hero.root} dispose={null} scale={SCALE} />;
  return (
    <group rotation={[0, place.facing, 0]}>
      <group position={[place.offset.x * SCALE, 0, place.offset.z * SCALE]}>
        <primitive object={instance.hero.root} dispose={null} scale={SCALE} />
      </group>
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
  /** Só um dos irmãos (os Gêmeos no tabuleiro: um irmão por peça). */
  twin?: Twin;
}

/** Miniatura do herói: o herói 3D de pé no pedestal da cor da raridade. */
export function Figurine({ heroId, halo = false, pedestal = true, detail = "close", twin }: FigurineProps) {
  const def = HEROES[heroId];
  return (
    <group>
      {pedestal && <Pedestal rarity={def.rarity} />}
      <group position={[0, pedestal ? PEDESTAL_TOP : 0, 0]}>
        <HeroBody heroId={heroId} detail={detail} twin={twin} />
      </group>
      {halo && <ConstellationHalo constellationId={heroId} size={1.5} position={[0, 1.05, -0.55]} />}
    </group>
  );
}
