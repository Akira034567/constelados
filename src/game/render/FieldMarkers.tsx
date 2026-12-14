import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { Field } from "../core/battle";
import type { Pos } from "../core/types";
import { useReducedMotion } from "./quality";
import { glow, toon } from "./toon";

/**
 * Marcadores dos efeitos presos a casas do tabuleiro, enquanto durarem: a Tela do Pintor (uma tela
 * pintada no chão), a Fonte do Pégaso (Hipocrene, uma nascente), o Breu do Saco de Carvão (uma coluna
 * de escuridão que para os tiros) e a Névoa das Nuvens de Magalhães (2×2 de neblina). O Eixo do Céu
 * da Ursa Menor não tem casa: cada peça ganha um prego de luz (`AxisPin`), desenhado pela própria peça.
 */

type World = (x: number, y: number) => THREE.Vector3;

const FLOOR_ORDER = 0.5;

// ------------------------------------------------------------------ texturas

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = size;
  el.height = size;
  return [el, el.getContext("2d")!];
}

function texture(el: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(el);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Sorteio fixo: a tela sai sempre igual. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tela do Pintor: tecido claro com respingos e pinceladas nas cores da paleta dele. */
const PAINT = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256);
  const rand = seeded(7);
  g.fillStyle = "#f2e8d5";
  g.fillRect(0, 0, 256, 256);
  // Trama do tecido.
  g.strokeStyle = "rgba(120,96,70,0.08)";
  g.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 256);
    g.moveTo(0, i);
    g.lineTo(256, i);
    g.stroke();
  }
  const colors = ["#ff4fbf", "#4fd4ff", "#ffd04f", "#8f5cff", "#ff8a4f"];
  // Pinceladas largas.
  g.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = colors[i % colors.length]!;
    g.globalAlpha = 0.85;
    g.lineWidth = 16 + rand() * 14;
    g.beginPath();
    const x = 30 + rand() * 196;
    const y = 30 + rand() * 196;
    g.moveTo(x, y);
    g.bezierCurveTo(x + (rand() - 0.5) * 160, y + (rand() - 0.5) * 160, x + (rand() - 0.5) * 160, y + (rand() - 0.5) * 160, 30 + rand() * 196, 30 + rand() * 196);
    g.stroke();
  }
  // Respingos: uma gota grande com gotinhas em volta.
  for (let i = 0; i < 7; i++) {
    g.fillStyle = colors[(i + 2) % colors.length]!;
    g.globalAlpha = 0.95;
    const cx = 28 + rand() * 200;
    const cy = 28 + rand() * 200;
    const r = 12 + rand() * 16;
    g.beginPath();
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const rr = r * (0.75 + rand() * 0.45);
      if (k === 0) g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      else g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.fill();
    for (let k = 0; k < 6; k++) {
      const a = rand() * Math.PI * 2;
      const d = r * (1.3 + rand() * 1.1);
      g.beginPath();
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2 + rand() * 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  return texture(el);
})();

/** Fumaça macia (névoa e breu): branco no meio, some na borda. */
const PUFF = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.7)");
  grad.addColorStop(0.75, "rgba(255,255,255,0.2)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return texture(el);
})();

/** Chão do Breu: um buraco escuro com redemoinho violeta. */
const VOID = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 126);
  grad.addColorStop(0, "rgba(4,2,10,1)");
  grad.addColorStop(0.6, "rgba(8,4,20,0.95)");
  grad.addColorStop(0.85, "rgba(30,14,60,0.6)");
  grad.addColorStop(1, "rgba(30,14,60,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5);
    g.strokeStyle = "rgba(138,112,255,0.55)";
    g.lineWidth = 4;
    g.beginPath();
    for (let k = 0; k <= 30; k++) {
      const t = k / 30;
      const a = t * 2.6;
      const r = 18 + t * 92;
      if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
  }
  return texture(el);
})();

/**
 * Degradê de baixo para cima (v = 0 embaixo), em cinza: o `alphaMap` lê o canal verde, não o alfa. A
 * coluna do Breu e o fio do Eixo somem no alto.
 */
const FADE_UP = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(64);
  const grad = g.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.5, "#b0b0b0");
  grad.addColorStop(1, "#000000");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return texture(el, false);
})();

/** Água da Fonte: azul brilhante com ondinhas concêntricas. */
const WATER = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "#e6fbff");
  grad.addColorStop(0.3, "#7fe6ff");
  grad.addColorStop(0.8, "#2b9fd8");
  grad.addColorStop(1, "#1a6fa8");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.45)";
  for (const r of [40, 70, 98]) {
    g.lineWidth = 3;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  return texture(el);
})();

/** Névoa no chão: um quadrado de cantos bem arredondados e borda macia. */
const FOG_FLOOR = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256);
  g.filter = "blur(18px)";
  g.fillStyle = "rgba(255,255,255,0.9)";
  g.beginPath();
  g.roundRect(34, 34, 188, 188, 60);
  g.fill();
  return texture(el);
})();

// ------------------------------------------------------------------ materiais e geometrias

const floor = (map: THREE.Texture | null, color: string, opacity: number, toneMapped = true) =>
  new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, toneMapped });

const PLANE = new THREE.PlaneGeometry(1, 1);
const CIRCLE = new THREE.CircleGeometry(1, 32);

const TELA_CANVAS = new THREE.MeshBasicMaterial({ map: PAINT, color: "#ffffff" });
const TELA_FRAME = new THREE.BoxGeometry(1, 1, 1);

const FONTE_RIM = new THREE.TorusGeometry(0.44, 0.045, 6, 32);
const FONTE_WATER = new THREE.MeshBasicMaterial({ map: WATER, toneMapped: false, color: new THREE.Color("#ffffff").multiplyScalar(1.15) });
const FONTE_RIPPLE = new THREE.RingGeometry(0.9, 1, 32);
/** Brilho de água por fora da borda: com uma peça em cima, é o que mostra a fonte. */
const FONTE_GLOW = new THREE.RingGeometry(0.47, 0.52, 40);
const DROP = new THREE.OctahedronGeometry(0.04, 0);

const BREU_FLOOR = floor(VOID, "#ffffff", 0.95);
const BREU_RIM = new THREE.RingGeometry(0.43, 0.47, 40);
const BREU_COLUMN = new THREE.CylinderGeometry(0.4, 0.47, 1.2, 24, 1, true);
const BREU_CURTAIN = new THREE.MeshBasicMaterial({ color: "#07040f", alphaMap: FADE_UP, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });

const AXIS_RING = new THREE.RingGeometry(0.4, 0.44, 40);
const AXIS_TICK = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.05, 0);
  s.lineTo(0.05, 0);
  s.lineTo(0, -0.13);
  s.closePath();
  return new THREE.ShapeGeometry(s);
})();
const AXIS_BEAM = new THREE.CylinderGeometry(0.016, 0.016, 2.4, 6, 1, true);

// ------------------------------------------------------------------ peças

/** Cresce ao aparecer (as que ficam paradas usam só isto como animação). */
function useGrowIn(reduced: boolean) {
  const group = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    born.current ??= clock.elapsedTime;
    const t = reduced ? 1 : Math.min(1, (clock.elapsedTime - born.current) / 0.35);
    const k = 1 - (1 - t) * (1 - t);
    g.scale.setScalar(0.4 + 0.6 * k);
  });
  return group;
}

/** Tela do Pintor: uma tela pintada, com moldura dourada, deitada na casa. Espera um inimigo pisar. */
function TelaMarker({ at }: { at: THREE.Vector3 }) {
  const reduced = useReducedMotion();
  const group = useGrowIn(reduced);
  const shine = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!shine.current) return;
    (shine.current.material as THREE.MeshBasicMaterial).opacity = reduced ? 0.25 : 0.18 + 0.14 * Math.sin(clock.elapsedTime * 2.2);
  });
  const shineMaterial = useMemo(() => floor(null, "#ffe7a8", 0.25, false), []);
  const side = 0.72;
  const bar = 0.06;
  const h = 0.045;
  return (
    <group ref={group} position={[at.x, 0, at.z]}>
      <mesh geometry={PLANE} material={TELA_CANVAS} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={side} />
      {[
        [0, -(side + bar) / 2, side + bar * 2, bar],
        [0, (side + bar) / 2, side + bar * 2, bar],
        [-(side + bar) / 2, 0, bar, side],
        [(side + bar) / 2, 0, bar, side],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} geometry={TELA_FRAME} material={toon("#e0b45e")} position={[x!, h / 2 + 0.004, z!]} scale={[w!, h, d!]} castShadow />
      ))}
      {/* Brilho de tinta fresca respirando em volta. */}
      <mesh ref={shine} geometry={PLANE} material={shineMaterial} renderOrder={FLOOR_ORDER} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={side + 0.3} />
    </group>
  );
}

/** Fonte do Pégaso (Hipocrene): uma nascente de borda de pedra, com ondas e gotas subindo. */
function FonteMarker({ at }: { at: THREE.Vector3 }) {
  const reduced = useReducedMotion();
  const group = useGrowIn(reduced);
  const ripples = useRef<(THREE.Mesh | null)[]>([]);
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const rippleMaterials = useMemo(() => [0, 1].map(() => floor(null, "#bff4ff", 0.6, false)), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    ripples.current.forEach((m, i) => {
      if (!m) return;
      const k = reduced ? 0.6 : (t * 0.5 + i * 0.5) % 1;
      m.scale.setScalar(0.12 + 0.36 * k);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k * k);
    });
    drops.current.forEach((m, i) => {
      if (!m) return;
      // Gotas saltando da borda para fora: aparecem mesmo com uma peça em cima da fonte.
      const k = reduced ? 0.3 + (i % 3) * 0.2 : (t * 0.7 + i / 5) % 1;
      const a = i * 1.257 + 0.4;
      const r = 0.36 + 0.16 * k;
      m.position.set(Math.cos(a) * r, 0.06 + 0.5 * k - 0.5 * k * k, Math.sin(a) * r);
      m.scale.setScalar(1 - 0.5 * k);
      m.visible = k < 0.95;
    });
  });
  return (
    <group ref={group} position={[at.x, 0, at.z]}>
      <mesh geometry={FONTE_RIM} material={toon("#aeb8d8")} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow />
      <mesh geometry={FONTE_GLOW} material={glow("#5fdcff", 1.6)} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={CIRCLE} material={FONTE_WATER} position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={0.42} />
      {rippleMaterials.map((m, i) => (
        <mesh key={i} ref={(el) => void (ripples.current[i] = el)} geometry={FONTE_RIPPLE} material={m} renderOrder={FLOOR_ORDER + 1} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} ref={(el) => void (drops.current[i] = el)} geometry={DROP} material={glow("#9ff0ff", 1.8)} />
      ))}
    </group>
  );
}

/**
 * Breu do Saco de Carvão: um poço escuro no chão e uma coluna de fumaça preta subindo dele, com borda
 * e fiapos violeta (preto puro sumiria no tabuleiro escuro).
 */
function BreuMarker({ at }: { at: THREE.Vector3 }) {
  const reduced = useReducedMotion();
  const group = useGrowIn(reduced);
  const swirl = useRef<THREE.Mesh>(null);
  const motes = useRef<THREE.Group>(null);
  const puffs = useRef<(THREE.Sprite | null)[]>([]);
  const wisps = useRef<(THREE.Sprite | null)[]>([]);
  const materials = useMemo(
    () => ({
      puffs: [0, 1, 2, 3, 4, 5].map(() => new THREE.SpriteMaterial({ map: PUFF, color: "#1a0d36", transparent: true, opacity: 0.9, depthWrite: false })),
      wisps: [0, 1, 2].map(
        () => new THREE.SpriteMaterial({ map: PUFF, color: new THREE.Color("#7a5cff").multiplyScalar(1.2), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      ),
    }),
    [],
  );
  useFrame(({ clock }) => {
    const t = reduced ? 0 : clock.elapsedTime;
    if (swirl.current) swirl.current.rotation.z = -t * 0.8;
    if (motes.current) motes.current.rotation.y = t * 1.1;
    puffs.current.forEach((s, i) => {
      if (!s) return;
      const a = t * 0.5 + (i / 6) * Math.PI * 2;
      const k = (t * 0.22 + i / 6) % 1;
      s.position.set(Math.cos(a) * 0.22, 0.2 + 0.85 * k, Math.sin(a) * 0.22);
      s.scale.setScalar(0.5 + 0.35 * k);
      (s.material as THREE.SpriteMaterial).opacity = reduced ? 0.7 : 0.95 * Math.sin(Math.PI * k);
    });
    wisps.current.forEach((s, i) => {
      if (!s) return;
      const a = -t * 0.9 + (i / 3) * Math.PI * 2;
      const k = (t * 0.3 + i / 3) % 1;
      s.position.set(Math.cos(a) * 0.36, 0.15 + 0.9 * k, Math.sin(a) * 0.36);
      s.scale.set(0.22, 0.42, 1);
      (s.material as THREE.SpriteMaterial).opacity = reduced ? 0.3 : 0.45 * Math.sin(Math.PI * k);
    });
  });
  return (
    <group ref={group} position={[at.x, 0, at.z]}>
      <mesh ref={swirl} geometry={PLANE} material={BREU_FLOOR} renderOrder={FLOOR_ORDER} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={0.98} />
      <mesh geometry={BREU_RIM} material={glow("#8a70ff", 1.5)} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={BREU_COLUMN} material={BREU_CURTAIN} position={[0, 0.6, 0]} renderOrder={6} />
      {materials.puffs.map((m, i) => (
        <sprite key={i} ref={(el) => void (puffs.current[i] = el)} material={m} renderOrder={7} />
      ))}
      {materials.wisps.map((m, i) => (
        <sprite key={`w${i}`} ref={(el) => void (wisps.current[i] = el)} material={m} renderOrder={8} />
      ))}
      <group ref={motes}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} geometry={DROP} material={glow("#8a70ff", 1.3)} position={[Math.cos(i * 1.26) * 0.42, 0.2 + i * 0.17, Math.sin(i * 1.26) * 0.42]} scale={0.6} />
        ))}
      </group>
    </group>
  );
}

/** Névoa das Nuvens de Magalhães: neblina lilás rente ao chão sobre as 4 casas, com tufos à deriva. */
function NevoaMarker({ cells, world }: { cells: Pos[]; world: World }) {
  const reduced = useReducedMotion();
  const group = useGrowIn(reduced);
  const puffs = useRef<(THREE.Sprite | null)[]>([]);
  const points = useMemo(() => cells.map((c) => world(c.x, c.y)), [cells, world]);
  const center = useMemo(() => points.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(Math.max(1, points.length)), [points]);
  const span = useMemo(() => {
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    return { x: Math.max(...xs) - Math.min(...xs) + 1, z: Math.max(...zs) - Math.min(...zs) + 1 };
  }, [points]);
  const layout = useMemo(() => {
    const rand = seeded(cells.length * 31 + Math.round(center.x * 10) + Math.round(center.z * 100));
    return Array.from({ length: 14 }, () => ({ x: (rand() - 0.5) * (span.x - 0.3), z: (rand() - 0.5) * (span.z - 0.3), y: 0.1 + rand() * 0.25, size: 0.45 + rand() * 0.35, phase: rand() * Math.PI * 2 }));
  }, [cells.length, center, span]);
  const floorMaterial = useMemo(() => floor(FOG_FLOOR, "#b9a2ff", 0.55, false), []);
  const puffMaterials = useMemo(
    () => layout.map(() => new THREE.SpriteMaterial({ map: PUFF, color: "#cbb8ff", transparent: true, opacity: 0.28, depthWrite: false })),
    [layout],
  );
  useFrame(({ clock }) => {
    const t = reduced ? 0 : clock.elapsedTime;
    puffs.current.forEach((s, i) => {
      const p = layout[i];
      if (!s || !p) return;
      s.position.set(p.x + Math.sin(t * 0.35 + p.phase) * 0.12, p.y + Math.sin(t * 0.6 + p.phase) * 0.04, p.z + Math.cos(t * 0.3 + p.phase) * 0.12);
      (s.material as THREE.SpriteMaterial).opacity = 0.22 + 0.08 * Math.sin(t * 0.8 + p.phase);
    });
  });
  return (
    <group ref={group} position={[center.x, 0, center.z]}>
      <mesh geometry={PLANE} material={floorMaterial} renderOrder={FLOOR_ORDER} position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[span.x + 0.1, span.z + 0.1, 1]} />
      {layout.map((p, i) => (
        <sprite key={i} ref={(el) => void (puffs.current[i] = el)} material={puffMaterials[i]} renderOrder={7} scale={[p.size, p.size * 0.7, 1]} />
      ))}
    </group>
  );
}

/**
 * O Eclipse avança (morte súbita do Duelo): as casas tomadas escurecem em vermelho e pulsam. Quem
 * terminar a rodada nelas leva dano.
 */
function EclipseMarker({ cells, world }: { cells: Pos[]; world: World }) {
  const reduced = useReducedMotion();
  const material = useMemo(() => floor(VOID, "#ff3d6e", 0.5, false), []);
  const points = useMemo(() => cells.map((c) => world(c.x, c.y)), [cells, world]);
  useFrame(({ clock }) => {
    material.opacity = reduced ? 0.5 : 0.42 + 0.14 * Math.sin(clock.elapsedTime * 2.2);
  });
  return (
    <group>
      {points.map((p, i) => (
        <mesh key={i} geometry={PLANE} material={material} renderOrder={FLOOR_ORDER} position={[p.x, 0.007, p.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.96, 0.96, 1]} />
      ))}
    </group>
  );
}

/** Os efeitos de casa no tabuleiro. O Eixo do Céu fica de fora: ele aparece em cada peça (`AxisPin`). */
export function FieldMarkers({ fields, world }: { fields: Field[] | undefined; world: World }) {
  return (
    <group>
      {(fields ?? []).map((f) => {
        const id = `${f.kind}:${f.owner}:${f.cells.map((c) => `${c.x},${c.y}`).join("|")}`;
        const first = f.cells[0];
        if (!first) return null;
        const at = world(first.x, first.y);
        switch (f.kind) {
          case "tela":
            return <TelaMarker key={id} at={at} />;
          case "fonte":
            return <FonteMarker key={id} at={at} />;
          case "breu":
            return <BreuMarker key={id} at={at} />;
          case "nevoa":
            return <NevoaMarker key={id} cells={f.cells} world={world} />;
          case "eclipse":
            return <EclipseMarker key={id} cells={f.cells} world={world} />;
          default:
            return null;
        }
      })}
    </group>
  );
}

/**
 * Eixo do Céu (Ursa Menor): a peça fica cravada no lugar. Um anel com quatro pontas apontando para
 * dentro gira devagar no chão, e um fio de luz sobe dela para o céu.
 */
export function AxisPin({ size = 1 }: { size?: number }) {
  const reduced = useReducedMotion();
  const ring = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Mesh>(null);
  const materials = useMemo(
    () => ({
      ring: new THREE.MeshBasicMaterial({ color: new THREE.Color("#c3b0ff").multiplyScalar(1.5), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      beam: new THREE.MeshBasicMaterial({ color: new THREE.Color("#d8ccff").multiplyScalar(1.4), alphaMap: FADE_UP, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }),
    }),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) ring.current.rotation.z = reduced ? 0 : t * 0.35;
    if (beam.current) (beam.current.material as THREE.MeshBasicMaterial).opacity = reduced ? 0.5 : 0.4 + 0.15 * Math.sin(t * 3);
  });
  const s = size === 2 ? 2.05 : 1;
  return (
    <group>
      <group ref={ring} position={[0, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={s}>
        <mesh geometry={AXIS_RING} material={materials.ring} renderOrder={3} />
        {[0, 1, 2, 3].map((i) => {
          const a = (i / 4) * Math.PI * 2;
          return (
            <mesh
              key={i}
              geometry={AXIS_TICK}
              material={materials.ring}
              renderOrder={3}
              position={[Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0]}
              rotation={[0, 0, -a]}
            />
          );
        })}
      </group>
      <mesh ref={beam} geometry={AXIS_BEAM} material={materials.beam} position={[0, 1.2, 0]} renderOrder={8} />
    </group>
  );
}
