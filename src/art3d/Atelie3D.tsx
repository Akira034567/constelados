import { ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import reference from "../atelie/ref-cassiopeia.jpg";
import { HEROES, type HeroId } from "../game/data/heroes";
import { HERO_RECIPES } from "./heroes3d";
import { buildHero, modelUrl, retarget, type HeroMode, type HeroRecipe } from "./hero3d";
import { HighPoly } from "./HighPoly";
import { pedestal } from "./props";

export const CLIPS: { id: string; label: string; mode: HeroMode }[] = [
  { id: "Idle_Loop", label: "Pose", mode: "pose" },
  { id: "Spell_Simple_Idle_Loop", label: "Feitiço", mode: "spell" },
  { id: "Idle_Talking_Loop", label: "Falando", mode: "free" },
  { id: "Walk_Formal_Loop", label: "Andar real", mode: "free" },
];

type Framing = "full" | "bust" | "face" | "back";
/** Alvo da câmera em relação à altura dos olhos (o busto e o rosto acompanham o herói). */
const FRAMING: Record<Framing, { label: string; target: (eyeY: number) => [number, number, number]; distance: number }> = {
  full: { label: "Corpo inteiro", target: (e) => [0, 0.9 + (e - 1.656) * 0.5, 0], distance: 4.9 },
  bust: { label: "Busto", target: (e) => [0, e - 0.056, 0], distance: 1.15 },
  face: { label: "Rosto", target: (e) => [0, e - 0.016, 0], distance: 0.55 },
  back: { label: "Costas", target: (e) => [0, 0.9 + (e - 1.656) * 0.5, 0], distance: -4.9 },
};

const ORDER: HeroId[] = ["cassiopeia", "lince", "flecha", "corvo", "lira", "cisne", "escorpiao", "orion"];

// ------------------------------------------------------------------ cena

export function Hero({ recipe, clip, still }: { recipe: HeroRecipe; clip: (typeof CLIPS)[number]; still: boolean }) {
  const sway = new URLSearchParams(location.search).get("sway") !== "0";
  const gltfs = useGLTF(recipe.parts.map(modelUrl)) as unknown as GLTF[];
  const anims = useGLTF(modelUrl("anims.glb")) as unknown as GLTF;
  const files = Object.values(recipe.textures ?? {});
  const loaded = useLoader(THREE.TextureLoader, files.map(modelUrl));
  const hero = useMemo(() => {
    const textures = Object.fromEntries(files.map((f, i) => [f, (loaded as THREE.Texture[])[i]!]));
    return buildHero(recipe, gltfs, textures);
  }, [recipe, gltfs, loaded]);
  const mixer = useMemo(() => new THREE.AnimationMixer(hero.rig), [hero]);

  useEffect(() => {
    const source = anims.animations.find((a) => a.name === clip.id);
    if (!source) return;
    const action = mixer.clipAction(retarget(source));
    action.reset().fadeIn(0.35).play();
    return () => {
      action.fadeOut(0.35);
    };
  }, [clip, mixer, anims]);

  useFrame(({ clock }, dt) => {
    mixer.update(Math.min(dt, 0.05));
    hero.update(clock.elapsedTime, clip.mode);
    // Um leve balanço para mostrar o volume (parado quando se olha as costas).
    hero.root.rotation.y = still || !sway ? 0 : Math.sin(clock.elapsedTime * 0.3) * 0.35;
  });
  return <primitive object={hero.root} />;
}

/** Luz de ambiente (reflexo do ouro e do veludo) gerada na hora, sem baixar nada. */
export function Environment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Enquadra a câmera (dentro do Canvas, onde os controles existem). */
function Frame({ framing, eyeY }: { framing: Framing; eyeY: number }) {
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; object: THREE.Camera; update(): void } | null;
  useEffect(() => {
    if (!controls) return;
    const params = new URLSearchParams(location.search);
    // `?yaw=` (rad) gira a câmera em volta da personagem: para conferir de três quartos. `?ty=` e
    // `?d=` trocam a altura do alvo e a distância (para olhar uma peça de perto).
    const yaw = Number(params.get("yaw") ?? 0) || 0;
    const target = FRAMING[framing].target(eyeY);
    target[1] = Number(params.get("ty") ?? target[1]) || target[1];
    const distance = Number(params.get("d") ?? FRAMING[framing].distance) || FRAMING[framing].distance;
    controls.target.set(...target);
    controls.object.position.set(target[0] + Math.sin(yaw) * distance, target[1] + Math.abs(distance) * 0.06, target[2] + Math.cos(yaw) * distance);
    controls.update();
  }, [controls, framing, eyeY]);
  return null;
}

export function Pedestal() {
  const object = useMemo(() => pedestal(), []);
  return <primitive object={object} />;
}

function Stage({ recipe, clip, framing }: { recipe: HeroRecipe; clip: (typeof CLIPS)[number]; framing: Framing }) {
  return (
    <Canvas camera={{ position: [0, 1.2, 4.4], fov: 30 }} gl={{ alpha: true, antialias: true }} dpr={[1, 2]}>
      <Environment />
      <hemisphereLight args={["#e6dcff", "#3a2a66", 0.9]} />
      <directionalLight position={[-1.5, 3, 3.5]} intensity={2.3} color="#fff4ea" />
      <directionalLight position={[2.5, 2.5, -3]} intensity={2} color="#b9a2ff" />
      <directionalLight position={[2.5, 1, 2.5]} intensity={0.7} color="#ffe2f0" />
      <Suspense fallback={null}>
        <Hero recipe={recipe} clip={clip} still={framing === "back"} />
      </Suspense>
      <Pedestal />
      <ContactShadows position={[0, 0.006, 0]} opacity={0.5} scale={2} blur={2.2} far={1.6} color="#1e0f45" />
      <OrbitControls makeDefault enablePan={false} minDistance={0.7} maxDistance={6} minPolarAngle={0.4} maxPolarAngle={1.75} />
      <Frame framing={framing} eyeY={recipe.eyeY ?? 1.656} />
      <EffectComposer>
        <Bloom mipmapBlur luminanceThreshold={1.2} luminanceSmoothing={0.25} intensity={0.7} />
        {/* O composer desliga o tone mapping do renderer: sem isto, o lavanda estoura para branco. */}
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </Canvas>
  );
}

// ------------------------------------------------------------------ página

export function Atelie3D() {
  const params = new URLSearchParams(location.search);
  const initialClip = CLIPS.find((c) => c.id === params.get("clip") || c.label === params.get("clip")) ?? CLIPS[0]!;
  const [clip, setClip] = useState(initialClip);
  const initial = params.get("f");
  const [framing, setFraming] = useState<Framing>(initial && initial in FRAMING ? (initial as Framing) : "full");
  const asked = params.get("hero");
  const [heroId, setHeroId] = useState<HeroId>(asked && asked in HERO_RECIPES ? (asked as HeroId) : "cassiopeia");
  const base = HERO_RECIPES[heroId];

  if (params.get("v") === "hi" || import.meta.env.VITE_ATELIE_VIEW === "hi") return <HighPoly />;
  if (params.get("v") === "3d") {
    // `?shape=0`: o corpo do artista sem remodelar, para comparar.
    const recipe = params.get("shape") === "0" ? { ...base, shape: undefined } : base;
    return (
      <div className="stage3d stage3d-figurine solo">
        <Stage key={heroId} recipe={recipe} clip={clip} framing={framing} />
      </div>
    );
  }

  const hero = HEROES[heroId];
  return (
    <main className="atelie">
      <header className="atelie-head">
        <h1>Ateliê · Constelados · 3D</h1>
        <p>
          Os heróis sobre o mesmo corpo de artista (Quaternius, CC0): cabelo, rosto, roupa, armas e pose são gerados em código e presos ao esqueleto,
          então animam juntos. Cada constelação aparece com o desenho real do céu. Arraste para girar e use a roda para aproximar.
        </p>
        <div className="controls3d">
          {ORDER.map((id) => (
            <button key={id} type="button" className={heroId === id ? "on" : ""} onClick={() => setHeroId(id)}>
              {HEROES[id].name}
            </button>
          ))}
        </div>
        <div className="controls3d">
          {CLIPS.map((c) => (
            <button key={c.id} type="button" className={clip.id === c.id ? "on" : ""} onClick={() => setClip(c)}>
              {c.label}
            </button>
          ))}
          <span className="sep" />
          {(Object.keys(FRAMING) as Framing[]).map((f) => (
            <button key={f} type="button" className={framing === f ? "on" : ""} onClick={() => setFraming(f)}>
              {FRAMING[f].label}
            </button>
          ))}
        </div>
      </header>
      {heroId === "cassiopeia" ? (
        <div className="atelie-grid two">
          <section className="col">
            <h2>Referência</h2>
            <div className="stage3d ref-image">
              <img src={reference} alt="Imagem de referência da Cassiopeia" />
            </div>
          </section>
          <section className="col">
            <h2>3D</h2>
            <div className="stage3d stage3d-figurine">
              <Stage key={heroId} recipe={base} clip={clip} framing={framing} />
            </div>
          </section>
        </div>
      ) : (
        <div className="atelie-grid two">
          <section className="col">
            <h2>
              {hero.name} · {hero.title}
            </h2>
            <div className="hero-sheet">
              <p className="stars">{"★".repeat(hero.rarity)}</p>
              <p>{hero.lore}</p>
              <h3>{hero.skill.name}</h3>
              <p>{hero.skill.desc}</p>
              {hero.passive && (
                <>
                  <h3>{hero.passive.name}</h3>
                  <p>{hero.passive.desc}</p>
                </>
              )}
              {hero.ult && (
                <>
                  <h3>{hero.ult.name}</h3>
                  <p>{hero.ult.desc}</p>
                </>
              )}
            </div>
          </section>
          <section className="col">
            <h2>3D</h2>
            <div className="stage3d stage3d-figurine">
              <Stage key={heroId} recipe={base} clip={clip} framing={framing} />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
