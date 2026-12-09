import { ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CLIPS, Environment, Hero, Pedestal } from "./Atelie3D";
import { HERO_RECIPES } from "./heroes3d";
import { buildHero, modelUrl, retarget, type HeroRecipe } from "./hero3d";
import { bakeStatic, subdivideTo, triangleCount } from "./subdivide";

/**
 * Teste de "personagem pesado": a Cassiopeia de hoje (animada) ao lado dela mesma congelada numa
 * pose, sem esqueleto, como seria um modelo esculpido de fora já com a roupa. A versão congelada
 * pode ser subdividida para ver o custo de orçamentos maiores. Mostra os triângulos e os quadros por
 * segundo de cada lado.
 */

/** Orçamentos da versão congelada (0 = do jeito que está, só sem esqueleto). */
const BUDGETS = [
  { max: 0, label: "Como está" },
  { max: 400_000, label: "~400 mil" },
  { max: 800_000, label: "~800 mil" },
];

/** Nome legível das peças que mais pesam. */
const PART_NAMES: Record<string, string> = {
  hair: "cabelo",
  overskirt: "saia de cima",
  "overskirt:lining": "forro da saia",
  Superhero_Female: "corpo",
  underskirt: "saia de baixo",
};

export interface Built {
  tris: number;
  ms: number;
  /** As peças mais pesadas, antes de subdividir. */
  parts: [string, number][];
}

/** A Cassiopeia congelada na pose e, se pedido, subdividida. */
function StaticHero({ recipe, count, max, onBuilt }: { recipe: HeroRecipe; count: number; max: number; onBuilt: (built: Built) => void }) {
  const gltfs = useGLTF(recipe.parts.map(modelUrl)) as unknown as GLTF[];
  const anims = useGLTF(modelUrl("anims.glb")) as unknown as GLTF;
  const files = Object.values(recipe.textures ?? {});
  const loaded = useLoader(THREE.TextureLoader, files.map(modelUrl));
  const built = useMemo(() => {
    const t0 = performance.now();
    const textures = Object.fromEntries(files.map((f, i) => [f, (loaded as THREE.Texture[])[i]!]));
    const hero = buildHero(recipe, gltfs, textures);
    const mixer = new THREE.AnimationMixer(hero.rig);
    const source = anims.animations.find((a) => a.name === "Idle_Loop");
    if (source) mixer.clipAction(retarget(source)).play();
    mixer.update(0.4);
    hero.update(0.4, "pose");
    const frozen = bakeStatic(hero.root);
    const sums = new Map<string, number>();
    frozen.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const name = PART_NAMES[o.name] ?? "adereços e o resto";
      sums.set(name, (sums.get(name) ?? 0) + triangleCount(o));
    });
    const parts = [...sums.entries()].sort((a, b) => b[1] - a[1]);
    if (max > 0) subdivideTo(frozen, max * 0.85, max);
    return { frozen, built: { tris: triangleCount(frozen), ms: performance.now() - t0, parts } };
  }, [recipe, gltfs, loaded, max]);
  useEffect(() => onBuilt(built.built), [built]);
  return <Copies object={built.frozen} n={count} />;
}

/** As cópias em cena (a mesma malha, cada uma desenhada de novo pela GPU). */
function Copies({ object, n }: { object: THREE.Object3D; n: number }) {
  const clones = useMemo(() => Array.from({ length: n }, (_, i) => (i === 0 ? object : object.clone())), [object, n]);
  return (
    <>
      {clones.map((c, i) => (
        <group key={i} position={[offset(i, n), 0, 0]}>
          <primitive object={c} />
        </group>
      ))}
    </>
  );
}

const offset = (i: number, n: number) => (i - (n - 1) / 2) * 0.85;

/** Quadros por segundo e triângulos desenhados, escritos direto no rótulo (sem re-render). */
function Stats({ label }: { label: RefObject<HTMLSpanElement | null> }) {
  const scene = useThree((s) => s.scene);
  const acc = useRef({ frames: 0, time: 0 });
  useFrame((_, dt) => {
    acc.current.frames++;
    acc.current.time += dt;
    if (acc.current.time < 0.5) return;
    const fps = acc.current.frames / acc.current.time;
    acc.current = { frames: 0, time: 0 };
    if (label.current) label.current.textContent = `${fps.toFixed(0)} FPS · ${triangleCount(scene).toLocaleString("pt-BR")} triângulos em cena`;
  });
  return null;
}

/** Arame por cima de tudo, para ver a densidade da malha. */
function Wire({ on }: { on: boolean }) {
  const scene = useThree((s) => s.scene);
  useFrame(() => {
    scene.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) if ("wireframe" in m && m.wireframe !== on) m.wireframe = on;
    });
  });
  return null;
}

function Scene({ children, count, wire, face, label }: { children: ReactNode; count: number; wire: boolean; face: boolean; label: RefObject<HTMLSpanElement | null> }) {
  const target: [number, number, number] = face ? [0, 1.64, 0] : [0, 0.95, 0];
  const distance = face ? 0.6 : count > 1 ? 5.6 : 4.4;
  return (
    <Canvas camera={{ position: [0, target[1] + 0.2, distance], fov: 30 }} gl={{ alpha: true, antialias: true }} dpr={[1, 2]}>
      <Environment />
      <hemisphereLight args={["#e6dcff", "#3a2a66", 0.9]} />
      <directionalLight position={[-1.5, 3, 3.5]} intensity={2.3} color="#fff4ea" />
      <directionalLight position={[2.5, 2.5, -3]} intensity={2} color="#b9a2ff" />
      <directionalLight position={[2.5, 1, 2.5]} intensity={0.7} color="#ffe2f0" />
      <Suspense fallback={null}>{children}</Suspense>
      {count === 1 && <Pedestal />}
      <ContactShadows position={[0, 0.006, 0]} opacity={0.5} scale={4} blur={2.2} far={1.6} color="#1e0f45" />
      <OrbitControls makeDefault enablePan={false} target={target} minDistance={0.4} maxDistance={9} />
      <Stats label={label} />
      <Wire on={wire} />
      <EffectComposer>
        <Bloom mipmapBlur luminanceThreshold={1.2} luminanceSmoothing={0.25} intensity={0.7} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </Canvas>
  );
}

export function HighPoly() {
  const params = new URLSearchParams(location.search);
  const [count, setCount] = useState(Number(params.get("n")) === 4 ? 4 : 1);
  const [wire, setWire] = useState(params.get("wire") === "1");
  const [face, setFace] = useState(params.get("f") === "face");
  const [budget, setBudget] = useState(BUDGETS.find((b) => b.max === Number(params.get("max"))) ?? BUDGETS[0]!);
  const [built, setBuilt] = useState<Built | null>(null);
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const recipe = HERO_RECIPES.cassiopeia;
  const clip = CLIPS[0]!;
  const key = `${count}-${face}`;

  return (
    <main className="atelie">
      <header className="atelie-head">
        <h1>Teste de malha pesada · Cassiopeia</h1>
        <p>
          À esquerda, a Cassiopeia como está no jogo hoje: animada, com roupa e cabelo gerados em código. À direita, ela mesma congelada na pose,
          sem esqueleto e sem animação, como um modelo esculpido de fora com a roupa já no corpo. Os botões de orçamento subdividem a versão
          congelada para ver o custo de malhas maiores (a subdivisão só arredonda as formas; um modelo esculpido usaria esses triângulos em
          detalhe de verdade). Use “4 em cena” para ver o custo de uma batalha.
        </p>
        {built && (
          <p className="hp-stats">
            Onde estão os triângulos hoje:{" "}
            {built.parts.map(([name, tris]) => `${name} ${Math.round(tris / 1000)} mil`).join(" · ")}
          </p>
        )}
        <div className="controls3d">
          <button type="button" className={count === 1 ? "on" : ""} onClick={() => setCount(1)}>
            1 personagem
          </button>
          <button type="button" className={count === 4 ? "on" : ""} onClick={() => setCount(4)}>
            4 em cena
          </button>
          <span className="sep" />
          <button type="button" className={!face ? "on" : ""} onClick={() => setFace(false)}>
            Corpo inteiro
          </button>
          <button type="button" className={face ? "on" : ""} onClick={() => setFace(true)}>
            Rosto
          </button>
          <span className="sep" />
          {BUDGETS.map((b) => (
            <button key={b.max} type="button" className={budget.max === b.max ? "on" : ""} onClick={() => setBudget(b)}>
              {b.label}
            </button>
          ))}
          <span className="sep" />
          <button type="button" className={wire ? "on" : ""} onClick={() => setWire(!wire)}>
            Ver a malha (arame)
          </button>
        </div>
      </header>
      <div className="atelie-grid two">
        <section className="col">
          <h2>Hoje · animada</h2>
          <p className="hp-stats">
            <span ref={left}>medindo…</span>
          </p>
          <div className="stage3d stage3d-figurine">
            <Scene key={key} count={count} wire={wire} face={face} label={left}>
              {Array.from({ length: count }, (_, i) => (
                <group key={i} position={[offset(i, count), 0, 0]}>
                  <Hero recipe={recipe} clip={clip} still />
                </group>
              ))}
            </Scene>
          </div>
        </section>
        <section className="col">
          <h2>Pesada · estática</h2>
          <p className="hp-stats">
            <span ref={right}>montando…</span>
            {built && (
              <small>
                {" "}
                · {built.tris.toLocaleString("pt-BR")} por personagem · montada em {(built.ms / 1000).toFixed(1)} s
              </small>
            )}
          </p>
          <div className="stage3d stage3d-figurine">
            <Scene key={`${key}-${budget.max}`} count={count} wire={wire} face={face} label={right}>
              <StaticHero recipe={recipe} count={count} max={budget.max} onBuilt={setBuilt} />
            </Scene>
          </div>
        </section>
      </div>
    </main>
  );
}
