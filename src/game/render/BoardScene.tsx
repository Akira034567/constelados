import { Html } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  byId,
  dirTo,
  dirToward,
  facingOf,
  intentCells,
  intentDamage,
  key,
  moveOptions,
  same,
  skillLogic,
  skillTargets,
  unitAt,
  type BattleEvent,
  type BattleState,
  type Unit,
} from "../core/battle";
import type { Dir, Pos } from "../core/types";
import { DIR_VEC } from "../core/types";
import { awakeningLabel } from "../data/awakenings";
import type { EnemyKind } from "../data/enemies";
import type { HeroId } from "../data/heroes";
import {
  cancelAim,
  dragPointer,
  endAim,
  inspect,
  moveSelected,
  select,
  setDrag,
  startAim,
  tapCell,
  updateAim,
  useBattle,
  type FxItem,
} from "../../store/battle";
import { haptic } from "../../ui/feedback";
import { boardBridge, isOverHud } from "./boardBridge";
import { EnemyFigure } from "./EnemyFigure";
import { Figurine } from "./Figurine";
import { useReducedMotion } from "./quality";
import { dangerTexture, GEO, glow, toon } from "./toon";

const W = 5;
const H = 6;
/** Centro da casa no mundo. Unidades 2×2 ficam no centro da pegada. */
export const toWorld = (x: number, y: number, size = 1) => new THREE.Vector3(x + (size - 1) / 2 - (W - 1) / 2, 0, y + (size - 1) / 2 - (H - 1) / 2);
const toCell = (p: THREE.Vector3): Pos => ({ x: Math.round(p.x + (W - 1) / 2), y: Math.round(p.z + (H - 1) / 2) });
/** Ponto do mundo em casas, sem arredondar (a mira usa a posição exata do dedo). */
const toBoard = (p: { x: number; z: number }) => ({ x: p.x + (W - 1) / 2, y: p.z + (H - 1) / 2 });
const inBoard = (p: Pos) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;

/** Quanto a peça arrastada sobe na tela em relação ao dedo (em casas). */
const LIFT = 0.95;

// ------------------------------------------------------------------ câmera

function BattleCamera() {
  const { camera, size } = useThree();
  const reduced = useReducedMotion();
  const base = useRef(new THREE.Vector3());
  const target = useMemo(() => new THREE.Vector3(0, 0, 0.75), []);

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = 42;
    const aspect = size.width / size.height;
    const vTan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // Cabe a largura do tabuleiro (5 casas + margem) no campo de visão horizontal...
    const widthFit = 3.25 / (vTan * aspect);
    // ...e, em tela mais baixa, a profundidade projetada (com as peças) em ~56% da altura, que o
    // resto é da barra de cima e da bandeja de baixo.
    const heightFit = 6.8 / (2 * 0.56 * vTan);
    const distance = Math.max(9, widthFit, heightFit);
    const elevation = THREE.MathUtils.degToRad(58);
    base.current.set(0, Math.sin(elevation) * distance, Math.cos(elevation) * distance).add(target);
    cam.position.copy(base.current);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
  }, [camera, size, target]);

  useFrame(({ clock }) => {
    const now = performance.now();
    const shake = useBattle
      .getState()
      .fx.filter((f) => f.event.t === "damage" && now >= f.at && now - f.at < 180)
      .reduce((acc, f) => acc + (f.event.t === "damage" ? f.event.amount : 0), 0);
    const t = clock.elapsedTime;
    const sway = reduced ? 0 : 0.06;
    camera.position.set(
      base.current.x + Math.sin(t * 0.3) * sway + (reduced ? 0 : (Math.random() - 0.5) * Math.min(shake, 6) * 0.012),
      base.current.y + (reduced ? 0 : (Math.random() - 0.5) * Math.min(shake, 6) * 0.012),
      base.current.z,
    );
    camera.lookAt(target);
  });
  return null;
}

// ------------------------------------------------------------------ tabuleiro

function Tiles() {
  const tiles = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = toWorld(x, y);
      tiles.push(<mesh key={`${x},${y}`} geometry={GEO.tile} material={toon((x + y) % 2 ? "#1b2452" : "#222c62")} position={[p.x, -0.08, p.z]} />);
    }
  }
  return (
    <group>
      {tiles}
      {/* Laje da carta celeste e o aro brilhante. */}
      <mesh geometry={GEO.box} material={toon("#0f1538")} position={[0, -0.32, 0]} scale={[W + 0.5, 0.3, H + 0.5]} />
      <mesh geometry={GEO.box} material={glow("#6d7cff", 1.2)} position={[0, -0.17, 0]} scale={[W + 0.56, 0.02, H + 0.56]} />
    </group>
  );
}

type Tone = "move" | "hover" | "target" | "pick" | "danger" | "dangerFocus" | "select";

const TONE: Record<Exclude<Tone, "danger" | "dangerFocus">, THREE.Material> = {
  move: new THREE.MeshBasicMaterial({ color: "#67e8f9", transparent: true, opacity: 0.28, depthWrite: false }),
  hover: new THREE.MeshBasicMaterial({ color: "#a5f3fc", transparent: true, opacity: 0.6, depthWrite: false }),
  target: new THREE.MeshBasicMaterial({ color: "#f5c04a", transparent: true, opacity: 0.36, depthWrite: false }),
  pick: new THREE.MeshBasicMaterial({ color: "#fff3c4", transparent: true, opacity: 0.75, depthWrite: false }),
  select: new THREE.MeshBasicMaterial({ color: "#f5c04a", transparent: true, opacity: 0.5, depthWrite: false }),
};
const DANGER = new THREE.MeshBasicMaterial({ map: dangerTexture, transparent: true, opacity: 0.85, depthWrite: false });
const DANGER_FOCUS = new THREE.MeshBasicMaterial({ map: dangerTexture, transparent: true, opacity: 1, depthWrite: false, color: "#ffd0d8" });

function Overlay({ cell, tone, lift = 0 }: { cell: Pos; tone: Tone; lift?: number }) {
  const p = toWorld(cell.x, cell.y);
  const material = tone === "danger" ? DANGER : tone === "dangerFocus" ? DANGER_FOCUS : TONE[tone];
  return <mesh geometry={GEO.plane} material={material} position={[p.x, 0.005 + lift, p.z]} rotation={[-Math.PI / 2, 0, 0]} scale={0.9} />;
}

function Highlights() {
  const state = useBattle((s) => s.state);
  const selectedId = useBattle((s) => s.selectedId);
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const hovered = useBattle((s) => s.hovered);
  const dragId = useBattle((s) => s.dragId);
  const aimTarget = useBattle((s) => s.aim?.target ?? null);
  if (!state) return null;

  const overlays: { cell: Pos; tone: Tone; lift: number }[] = [];
  const selected = selectedId ? state.units.find((u) => u.id === selectedId) : undefined;
  const focusEnemy = selected?.side === "enemy" ? selected.id : null;

  for (const intent of state.intents) {
    const focus = intent.unitId === focusEnemy;
    for (const cell of intentCells(state, intent)) overlays.push({ cell, tone: focus ? "dangerFocus" : "danger", lift: focus ? 0.004 : 0 });
  }
  if (selected?.side === "hero" && state.phase === "player") {
    if (mode === "idle") {
      for (const path of moveOptions(state, selected.id).values()) {
        const tip = path[path.length - 1]!;
        if (!same(tip, selected)) overlays.push({ cell: tip, tone: "move", lift: 0.008 });
      }
    } else {
      const base = mode === "confirm" ? picks.slice(0, -1) : picks;
      for (const cell of skillTargets(state, selected.id, slot, base)) overlays.push({ cell, tone: "target", lift: 0.008 });
      for (const cell of picks) overlays.push({ cell, tone: "pick", lift: 0.012 });
      if (aimTarget) overlays.push({ cell: aimTarget, tone: "pick", lift: 0.012 });
    }
    overlays.push({ cell: selected, tone: "select", lift: 0.01 });
  }
  if (dragId && hovered && moveOptions(state, dragId).has(key(hovered))) overlays.push({ cell: hovered, tone: "hover", lift: 0.014 });

  return (
    <group>
      {overlays.map((o, i) => (
        <Overlay key={i} cell={o.cell} tone={o.tone} lift={o.lift} />
      ))}
      <IntentArrows state={state} />
      <PreviewTrails />
      <AimIndicator />
    </group>
  );
}

// ------------------------------------------------------------------ mira e prévia

const TRAIL_Y = 0.07;
const overlayCache = new Map<string, THREE.MeshBasicMaterial>();
/** Brilho desenhado por cima das peças: a mira não pode sumir atrás de uma miniatura. */
function overlay(color: string, intensity = 1.7): THREE.MeshBasicMaterial {
  const id = `${color}:${intensity}`;
  let material = overlayCache.get(id);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.92,
    });
    overlayCache.set(id, material);
  }
  return material;
}
const world = (p: Pos) => toWorld(p.x, p.y).setY(TRAIL_Y);

/** Faixa reta deitada no tabuleiro entre dois pontos. */
function Segment({ from, to, color, width = 0.06 }: { from: THREE.Vector3; to: THREE.Vector3; color: string; width?: number }) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return null;
  return (
    <mesh
      geometry={GEO.box}
      material={overlay(color, 1.6)}
      renderOrder={20}
      position={[(from.x + to.x) / 2, TRAIL_Y, (from.z + to.z) / 2]}
      rotation={[0, Math.atan2(dx, dz), 0]}
      scale={[width, 0.015, length]}
    />
  );
}

/** Ponta de seta em `at`, apontando no ângulo dado (0 = para baixo na tela). */
function Tip({ at, angle, color, size = 0.2 }: { at: THREE.Vector3; angle: number; color: string; size?: number }) {
  return (
    <group position={[at.x, TRAIL_Y, at.z]} rotation={[0, angle, 0]}>
      <mesh geometry={GEO.cone} material={overlay(color, 1.9)} renderOrder={21} rotation={[Math.PI / 2, 0, 0]} scale={[size * 0.6, size, size * 0.25]} />
    </group>
  );
}

function Arrow({ from, to, color, width, size }: { from: THREE.Vector3; to: THREE.Vector3; color: string; width?: number; size?: number }) {
  const angle = Math.atan2(to.x - from.x, to.z - from.z);
  const tipSize = size ?? 0.2;
  // A haste para antes da ponta, para a ponta ficar nítida.
  const shaftEnd = to.clone().sub(new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(tipSize * 0.5));
  return (
    <>
      <Segment from={from} to={shaftEnd} color={color} width={width} />
      <Tip at={to} angle={angle} color={color} size={tipSize} />
    </>
  );
}

const AIM_OK = "#f5c04a";
const AIM_NONE = "#ff4f7a";

/** A seta que sai do herói enquanto o jogador arrasta a mira. */
function AimIndicator() {
  const aim = useBattle((s) => s.aim);
  const state = useBattle((s) => s.state);
  const selectedId = useBattle((s) => s.selectedId);
  const slot = useBattle((s) => s.slot);
  const unit = state && selectedId ? byId(state, selectedId) : undefined;
  if (!aim || !unit) return null;
  const byDir = skillLogic(unit, slot)?.aim === "dir";
  const from = world(aim.from);
  const color = aim.target ? AIM_OK : AIM_NONE;

  if (byDir && aim.dir === null) {
    // Na zona morta: soltar aqui desiste do tiro.
    return (
      <mesh geometry={GEO.torus} material={overlay("#9aa7ff", 1.2)} renderOrder={20} position={[from.x, TRAIL_Y, from.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.46, 0.46, 0.3]} />
    );
  }
  let end: THREE.Vector3;
  if (aim.target) end = world(aim.target);
  else if (byDir) {
    const d = DIR_VEC[aim.dir!];
    end = from.clone().add(new THREE.Vector3(d.x * 1.15, 0, d.y * 1.15));
  } else end = new THREE.Vector3(aim.point.x - (W - 1) / 2, TRAIL_Y, aim.point.y - (H - 1) / 2);
  const start = from.clone().lerp(end, Math.min(0.45, 0.32 / Math.max(0.01, from.distanceTo(end))));
  return (
    <group>
      <Arrow from={start} to={end} color={color} width={0.09} size={0.26} />
      {aim.target && (
        <mesh geometry={GEO.torus} material={overlay(color, 1.8)} renderOrder={20} position={[end.x, TRAIL_Y, end.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.4, 0.4, 0.4]} />
      )}
      {!aim.target && (
        <Html position={[end.x, 0.5, end.z]} center zIndexRange={[30, 20]} style={{ pointerEvents: "none" }}>
          <span className="block rounded-full bg-danger/90 px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap text-white shadow-lg">sem alvo</span>
        </Html>
      )}
    </group>
  );
}

/** O que a prévia vai fazer: rastro da investida, feixes, empurrões, colisões e giros. */
function PreviewTrails() {
  const preview = useBattle((s) => s.preview);
  if (!preview) return null;
  const parts: React.ReactNode[] = [];
  preview.events.forEach((e, i) => {
    switch (e.t) {
      case "move":
        for (let k = 1; k < e.path.length; k++) parts.push(<Segment key={`${i}m${k}`} from={world(e.path[k - 1]!)} to={world(e.path[k]!)} color="#67e8f9" width={0.07} />);
        break;
      case "beam":
        parts.push(<Segment key={`${i}b`} from={world(e.from)} to={world(e.to)} color={e.style === "dark" ? "#ff4fd8" : "#fff3c4"} width={0.05} />);
        break;
      case "push":
        parts.push(<Arrow key={`${i}p`} from={world(e.from)} to={world(e.to)} color="#fff3c4" width={0.07} />);
        break;
      case "teleport":
        parts.push(<Arrow key={`${i}t`} from={world(e.from)} to={world(e.to)} color="#c4b5fd" width={0.05} size={0.18} />);
        break;
      case "bump": {
        // Colisão: seta curta vermelha batendo na direção do empurrão.
        const u = preview.state.units.find((unit) => unit.id === e.id);
        if (!u) break;
        const d = DIR_VEC[e.dir];
        const at = world(u);
        parts.push(<Arrow key={`${i}x`} from={at} to={at.clone().add(new THREE.Vector3(d.x * 0.55, 0, d.y * 0.55))} color={AIM_NONE} width={0.08} />);
        break;
      }
      case "rotate": {
        const c = world(e.center);
        parts.push(
          <mesh key={`${i}r`} geometry={GEO.torus} material={overlay("#ffd86b", 1.4)} renderOrder={20} position={[c.x, TRAIL_Y, c.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.25, 1.25, 0.5]} />,
        );
        // Setas tangentes no topo (e embaixo, na meia-volta) mostrando o sentido.
        const cw = e.turns !== 3;
        parts.push(<Tip key={`${i}r1`} at={c.clone().add(new THREE.Vector3(0, 0, -1.25))} angle={cw ? Math.PI / 2 : -Math.PI / 2} color="#ffd86b" size={0.3} />);
        if (e.turns === 2) parts.push(<Tip key={`${i}r2`} at={c.clone().add(new THREE.Vector3(0, 0, 1.25))} angle={-Math.PI / 2} color="#ffd86b" size={0.3} />);
        break;
      }
    }
  });
  return <group>{parts}</group>;
}

/** Seta da direção do ataque de cada inimigo (golpe e laser). */
function IntentArrows({ state }: { state: BattleState }) {
  return (
    <>
      {state.intents.map((intent) => {
        const u = state.units.find((unit) => unit.id === intent.unitId);
        if (!u || u.hp <= 0 || (intent.kind !== "strike" && intent.kind !== "beam")) return null;
        const p = toWorld(u.x, u.y, u.size);
        const d = DIR_VEC[intent.dir];
        const angle = Math.atan2(d.x, d.y);
        return (
          <group key={intent.unitId} position={[p.x + d.x * 0.44, 0.08, p.z + d.y * 0.44]} rotation={[0, angle, 0]}>
            <mesh geometry={GEO.cone} material={glow("#ff4f7a", 1.8)} rotation={[Math.PI / 2, 0, 0]} scale={[0.1, 0.2, 0.05]} />
          </group>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ unidades

function positionalEvents(fx: FxItem[], id: string) {
  return fx.filter((f) => "id" in f.event && f.event.id === id && (f.event.t === "move" || f.event.t === "push" || f.event.t === "teleport"));
}

function eventFrom(event: BattleEvent): Pos | null {
  if (event.t === "move") return event.path[0] ?? null;
  if (event.t === "push" || event.t === "teleport") return event.from;
  return null;
}

/** Ângulo (em torno de Y) que vira a frente do modelo (+z) para a direção do tabuleiro. */
const yawOf = (d: Dir) => Math.atan2(DIR_VEC[d].x, DIR_VEC[d].y);

/** Direção de uma casa para outra; `null` se for a mesma casa. */
function dirBetween(from: Pos, to: Pos): Dir | null {
  if (same(from, to)) return null;
  return dirTo(from, to) ?? dirToward(from, to);
}

/**
 * Para onde a peça olha agora. Fora de animações é a direção salva no estado (último passo ou última
 * mira); enquanto o jogador arrasta a peça ou a mira, ela já olha para onde vai. `null`: mantém.
 */
function liveFacing(live: Unit, now: number, positional: FxItem[], dragCache: { key: string; dir: Dir | null }): Dir | null {
  const { fx, dragId, hovered, state, selectedId, aim, mode, picks } = useBattle.getState();
  if (live.hp <= 0) return null;
  // Andar ou ser empurrado ainda no futuro: segura a frente de antes até a vez do evento.
  if (positional.some((f) => f.at > now)) return null;
  const moving = positional.find((f) => f.event.t === "move" && now >= f.at && now < f.at + 110 * (f.event.path.length - 1));
  if (moving && moving.event.t === "move") {
    const path = moving.event.path;
    const i = Math.min(path.length - 2, Math.floor((now - moving.at) / 110));
    return dirBetween(path[i]!, path[i + 1]!);
  }
  const here = { x: live.x, y: live.y };
  // Golpe em andamento: vira para quem está acertando (o Órion vira para cada um dos três tiros).
  const lunge = fx.find((f) => f.event.t === "attack" && f.event.id === live.id && now >= f.at && now < f.at + 220);
  if (lunge && lunge.event.t === "attack") {
    const towards = dirBetween(here, lunge.event.to);
    if (towards !== null) return towards;
  }
  // Arrastando a peça: olha para o último passo do caminho até a casa sob o dedo.
  if (dragId === live.id) {
    if (!hovered || !state) return null;
    const k = key(hovered);
    if (dragCache.key !== k) {
      const path = moveOptions(state, live.id).get(k);
      dragCache.key = k;
      dragCache.dir = path && path.length > 1 ? dirBetween(path[path.length - 2]!, path[path.length - 1]!) : null;
    }
    return dragCache.dir;
  }
  if (selectedId === live.id) {
    // Mirando por arrasto: o alvo encaixado, a direção apontada ou o rumo do dedo.
    if (aim) {
      if (aim.target) return dirBetween(here, aim.target);
      if (aim.dir !== null) return aim.dir;
      return Math.hypot(aim.point.x - here.x, aim.point.y - here.y) > 0.5 ? dirToward(here, aim.point) : null;
    }
    // Alvo já escolhido (aguardando confirmar ou o próximo passo): olha para a última escolha.
    const last = (mode === "target" || mode === "confirm") && picks[picks.length - 1];
    if (last) {
      const towards = dirBetween(here, last);
      if (towards !== null) return towards;
    }
  }
  return facingOf(live);
}

function UnitPiece({ unit }: { unit: Unit }) {
  const group = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  const flash = useRef<THREE.Group>(null);
  const reduced = useReducedMotion();
  const visual = useRef<THREE.Vector3 | null>(null);
  const yaw = useRef<number | null>(null);
  const dragCache = useRef<{ key: string; dir: Dir | null }>({ key: "", dir: null });
  const isHero = unit.side === "hero";
  // A coroa do Eclipse fica sempre de frente para a câmera.
  const turns = unit.kind !== "eclipse";

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const now = performance.now();
    const { fx, dragId, state } = useBattle.getState();
    const live = state?.units.find((u) => u.id === unit.id) ?? unit;
    let target = toWorld(live.x, live.y, live.size);
    let hop = 0;

    // Evento de posição ainda no futuro: segura a peça onde estava até a vez dele.
    const positional = positionalEvents(fx, unit.id);
    const pending = positional.find((f) => f.at > now);
    if (pending) {
      const from = eventFrom(pending.event);
      if (from) target = toWorld(from.x, from.y, live.size);
    }
    // Movimento em andamento: anda casa a casa pelo caminho, com um pulinho de peça de tabuleiro.
    const moving = positional.find((f) => f.event.t === "move" && now >= f.at && now < f.at + 110 * (f.event.path.length - 1));
    if (moving && moving.event.t === "move") {
      const path = moving.event.path;
      const progress = (now - moving.at) / 110;
      const i = Math.min(path.length - 2, Math.floor(progress));
      const local = progress - i;
      const a = toWorld(path[i]!.x, path[i]!.y);
      const b = toWorld(path[i + 1]!.x, path[i + 1]!.y);
      target = a.lerp(b, local);
      hop = Math.sin(local * Math.PI) * 0.22;
    }

    if (!visual.current) visual.current = target.clone();
    if (dragId === unit.id) {
      target = new THREE.Vector3(dragPointer.x, 0, dragPointer.z - LIFT);
      hop = 0.5;
    }
    const k = moving || dragId === unit.id ? 1 : 1 - Math.pow(0.0001, delta);
    visual.current.lerp(target, k);

    // Investida: avança um pouco na direção do alvo e volta.
    const lunge = fx.find((f) => f.event.t === "attack" && f.event.id === unit.id && now >= f.at && now < f.at + 220);
    let offsetX = 0;
    let offsetZ = 0;
    if (lunge && lunge.event.t === "attack") {
      const to = toWorld(lunge.event.to.x, lunge.event.to.y);
      const dir = to.sub(visual.current);
      if (dir.lengthSq() > 0.01) dir.normalize();
      const s = Math.sin(((now - lunge.at) / 220) * Math.PI) * 0.28;
      offsetX = dir.x * s;
      offsetZ = dir.z * s;
    }
    // Dano: tremida e esmagadinha.
    const hit = fx.find((f) => f.event.t === "damage" && f.event.id === unit.id && now >= f.at && now < f.at + 260);
    const shake = hit && !reduced ? Math.sin((now - hit.at) * 0.09) * 0.06 : 0;
    // Morte: some encolhendo depois do golpe.
    const death = fx.find((f) => f.event.t === "death" && f.event.id === unit.id);
    const dying = live.hp <= 0 ? Math.min(1, death ? Math.max(0, (now - death.at) / 450) : 1) : 0;
    const spawn = fx.find((f) => f.event.t === "spawn" && f.event.id === unit.id);
    const born = spawn ? THREE.MathUtils.clamp((now - spawn.at) / 300, 0, 1) : 1;

    // Vira pelo caminho mais curto; no começo já nasce virada, sem animar.
    if (turns && turn.current) {
      const facing = liveFacing(live, now, positional, dragCache.current);
      const goal = facing === null ? (yaw.current ?? yawOf(facingOf(live))) : yawOf(facing);
      if (yaw.current === null || reduced) yaw.current = goal;
      else {
        const diff = Math.atan2(Math.sin(goal - yaw.current), Math.cos(goal - yaw.current));
        yaw.current += diff * (1 - Math.pow(0.00002, delta));
      }
      turn.current.rotation.y = yaw.current;
    }

    g.position.set(visual.current.x + offsetX + shake, hop, visual.current.z + offsetZ);
    const scale = (1 - dying) * born;
    g.scale.set(scale * (hit ? 1.08 : 1), scale * (hit ? 0.9 : 1), scale * (hit ? 1.08 : 1));
    g.visible = scale > 0.01;
    if (flash.current) flash.current.visible = !!hit;
  });

  return (
    <group ref={group}>
      <group ref={turn}>
        {isHero ? <Figurine heroId={unit.kind as HeroId} /> : <EnemyFigure kind={unit.kind as EnemyKind} phase={unit.phase} />}
      </group>
      <group ref={flash} visible={false}>
        <mesh geometry={GEO.ring} material={glow("#ffffff", 2)} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={unit.size * 1.2} />
      </group>
      <UnitLabel unit={unit} />
    </group>
  );
}

/** HP, escudo, veneno e carga da ultimate, presos acima da peça. */
function UnitLabel({ unit }: { unit: Unit }) {
  const live = useBattle((s) => s.state?.units.find((u) => u.id === unit.id)) ?? unit;
  const threat = useBattle((s) => (s.state ? threatOn(s.state, unit.id) : 0));
  const preview = useBattle((s) => s.preview);
  if (live.hp <= 0) return null;
  const predicted = preview?.state.units.find((u) => u.id === unit.id);
  const predictedHp = predicted ? predicted.hp : live.hp;
  const isHero = live.side === "hero";
  const pct = live.hp / live.maxHp;
  const ghost = predictedHp < live.hp ? predictedHp / live.maxHp : pct;
  return (
    <Html position={[0, live.size === 2 ? 2.05 : isHero ? 1.72 : 1.45, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
      <div className="flex flex-col items-center gap-0.5" style={{ width: 64 }}>
        {threat > 0 && isHero && <span className="rounded-full bg-danger px-1.5 text-[10px] leading-4 font-bold text-white shadow">−{threat}</span>}
        {predictedHp < live.hp && (
          <span className={`rounded-full px-1.5 text-[10px] leading-4 font-bold ${predictedHp <= 0 ? "bg-white text-ink-950" : "bg-gold text-ink-950"}`}>
            {predictedHp <= 0 ? "✕ derrota" : `−${live.hp - predictedHp}`}
          </span>
        )}
        <div className="relative h-[7px] w-12 overflow-hidden rounded-full bg-ink-950/90 ring-1 ring-black/40">
          <div className="absolute inset-y-0 left-0 bg-gold" style={{ width: `${pct * 100}%` }} />
          <div className="absolute inset-y-0 left-0" style={{ width: `${ghost * 100}%`, background: isHero ? "#5eead4" : "#ff4f7a" }} />
        </div>
        <div className="flex items-center gap-1 text-[9px] leading-none font-bold text-white [text-shadow:0_1px_2px_#000]">
          <span>{live.hp}</span>
          {live.shield > 0 && <span className="text-cyan">◆{live.shield}</span>}
          {live.poison > 0 && <span className="text-[#9cf26b]">☠{live.poison}</span>}
          {live.ultCost > 0 && <span className={live.ult >= live.ultCost ? "text-gold" : "text-dim"}>★{live.ult}/{live.ultCost}</span>}
        </div>
      </div>
    </Html>
  );
}

/** Quanto de dano as intenções atuais vão causar nesta unidade. */
function threatOn(state: BattleState, id: string): number {
  const unit = state.units.find((u) => u.id === id);
  if (!unit || unit.hp <= 0) return 0;
  let total = 0;
  for (const intent of state.intents) {
    const attacker = state.units.find((u) => u.id === intent.unitId);
    if (!attacker || attacker.hp <= 0) continue;
    const cells = intent.kind === "pull" ? [] : intentCells(state, intent);
    if (cells.some((c) => c.x === unit.x && c.y === unit.y)) total += intentDamage(state, attacker);
  }
  return total;
}

// ------------------------------------------------------------------ efeitos

function Beams() {
  const group = useRef<THREE.Group>(null);
  const pool = useMemo(
    () =>
      Array.from({ length: 6 }, () => {
        const mesh = new THREE.Mesh(GEO.line, glow("#fff3c4", 2.4));
        mesh.visible = false;
        return mesh;
      }),
    [],
  );
  useEffect(() => {
    const g = group.current;
    pool.forEach((m) => g?.add(m));
    return () => pool.forEach((m) => g?.remove(m));
  }, [pool]);

  useFrame(() => {
    const now = performance.now();
    const beams = useBattle.getState().fx.filter((f) => f.event.t === "beam" && now >= f.at && now < f.at + 320);
    pool.forEach((mesh, i) => {
      const item = beams[i];
      if (!item || item.event.t !== "beam") {
        mesh.visible = false;
        return;
      }
      const from = toWorld(item.event.from.x, item.event.from.y).setY(0.55);
      const to = toWorld(item.event.to.x, item.event.to.y).setY(0.55);
      const life = 1 - (now - item.at) / 320;
      mesh.visible = true;
      mesh.material = glow(item.event.style === "dark" ? "#ff4fd8" : item.event.style === "shot" ? "#a5f3fc" : "#fff3c4", 2.6);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.scale.set(0.05 * life + 0.01, from.distanceTo(to) + 0.4, 0.05 * life + 0.01);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    });
  });
  return <group ref={group} />;
}

/** Anéis que se abrem: Supernova (grande, laranja), poder de Despertar (dourado) e atordoado (lilás). */
const BURST: Partial<Record<BattleEvent["t"], { color: string; size: number; life: number }>> = {
  supernova: { color: "#ffb36b", size: 2.4, life: 700 },
  awaken: { color: "#ffe7a3", size: 0.9, life: 520 },
  stun: { color: "#c4b5fd", size: 0.7, life: 480 },
};

function Bursts() {
  const group = useRef<THREE.Group>(null);
  const pool = useMemo(
    () =>
      Array.from({ length: 6 }, () => {
        const mesh = new THREE.Mesh(GEO.torus, glow("#ffe7a3", 2));
        mesh.rotation.x = -Math.PI / 2;
        mesh.visible = false;
        return mesh;
      }),
    [],
  );
  useEffect(() => {
    const g = group.current;
    pool.forEach((m) => g?.add(m));
    return () => pool.forEach((m) => g?.remove(m));
  }, [pool]);

  useFrame(() => {
    const now = performance.now();
    const { fx, state } = useBattle.getState();
    const live = fx.filter((f) => {
      const spec = BURST[f.event.t];
      return spec && now >= f.at && now < f.at + spec.life;
    });
    pool.forEach((mesh, i) => {
      const item = live[i];
      const spec = item && BURST[item.event.t];
      const unit = item && "id" in item.event ? state?.units.find((u) => u.id === (item.event as { id: string }).id) : undefined;
      if (!item || !spec || !unit) {
        mesh.visible = false;
        return;
      }
      const t = (now - item.at) / spec.life;
      const p = toWorld(unit.x, unit.y, unit.size);
      const r = 0.25 + spec.size * (1 - (1 - t) ** 3);
      mesh.visible = true;
      // Intensidade em degraus: `glow` guarda um material por valor, então nada de valor contínuo.
      mesh.material = glow(spec.color, Math.round((2.4 * (1 - t) + 0.4) * 4) / 4);
      mesh.position.set(p.x, 0.12 + t * 0.2, p.z);
      mesh.scale.set(r, r, 1 - t * 0.7);
    });
  });
  return <group ref={group} />;
}

/** Números de dano e cura que sobem e somem. */
function FloatingNumbers() {
  const fx = useBattle((s) => s.fx);
  const state = useBattle((s) => s.state);
  const now = performance.now();
  const items = fx.filter((f) => FLOATING.has(f.event.t) && f.at > now - 1200);
  return (
    <>
      {items.map((item) => {
        const e = item.event;
        if (!("id" in e)) return null;
        const u = state?.units.find((unit) => unit.id === e.id);
        if (!u) return null;
        const p = toWorld(u.x, u.y, u.size);
        const { text, color, big = false, lift = 0 } = floatLabel(e, u.kind);
        return (
          <Html key={item.seq} position={[p.x, 1.2 + lift, p.z]} center zIndexRange={[30, 20]} style={{ pointerEvents: "none" }}>
            <FloatText at={item.at} text={text} color={color} big={big} />
          </Html>
        );
      })}
    </>
  );
}

const FLOATING = new Set<BattleEvent["t"]>(["damage", "heal", "buff", "refund", "awaken", "stun", "supernova"]);

function floatLabel(e: BattleEvent, kind: string): { text: string; color: string; big?: boolean; lift?: number } {
  switch (e.t) {
    case "damage":
      return { text: e.amount > 0 ? `−${e.amount}` : e.blocked > 0 ? "bloqueado" : "0", color: "#ffffff", big: e.amount >= 4 };
    case "heal":
      return { text: `+${e.amount}`, color: "#5eead4" };
    case "buff":
      return { text: e.label, color: "#f5c04a" };
    case "awaken":
      // O nome da estrela que acendeu o poder, acima dos números.
      return { text: `✦ ${awakeningLabel(kind as HeroId, e.level)}`, color: "#ffe7a3", lift: 0.35 };
    case "stun":
      return { text: "tonto", color: "#c4b5fd" };
    case "supernova":
      return { text: "SUPERNOVA!", color: "#ffb36b", big: true, lift: 0.35 };
    default:
      return { text: "AÇÃO!", color: "#f5c04a" };
  }
}

function FloatText({ at, text, color, big }: { at: number; text: string; color: string; big: boolean }) {
  const delay = Math.max(0, at - performance.now());
  return (
    <span
      className="block font-extrabold whitespace-nowrap [text-shadow:0_2px_0_#0a0e26,0_0_10px_rgba(0,0,0,0.6)]"
      style={{
        color,
        fontSize: big ? 26 : 19,
        opacity: 0,
        animation: `float-up 1000ms ease-out ${delay}ms forwards`,
      }}
    >
      {text}
    </span>
  );
}

// ------------------------------------------------------------------ entrada (toque e arrasto)

function InputPlane() {
  const gesture = useRef<{
    x: number;
    y: number;
    cell: Pos;
    heroId: string | null;
    dragging: boolean;
    /** Uma habilidade estava armada: arrastar mira em vez de mover. */
    aimable: boolean;
    aiming: boolean;
    longPress: ReturnType<typeof setTimeout> | null;
    cancelled: boolean;
  } | null>(null);

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const { state, mode, busy } = useBattle.getState();
    if (!state) return;
    const cell = toCell(e.point);
    const unit = inBoard(cell) ? unitAt(state, cell) : undefined;
    const canDrag = !busy && mode === "idle" && state.phase === "player" && unit?.side === "hero" && moveOptions(state, unit.id).size > 1;
    const aimable = !busy && state.phase === "player" && (mode === "target" || mode === "confirm");
    (e.target as unknown as Element | null)?.setPointerCapture?.(e.pointerId);
    gesture.current = {
      x: e.clientX,
      y: e.clientY,
      cell,
      heroId: canDrag ? unit!.id : null,
      dragging: false,
      aimable,
      aiming: false,
      cancelled: false,
      longPress: unit
        ? setTimeout(() => {
            if (!gesture.current || gesture.current.dragging || gesture.current.aiming) return;
            gesture.current.cancelled = true;
            haptic("select");
            inspect(unit.id);
          }, 480)
        : null,
    };
  };

  const move = (e: ThreeEvent<PointerEvent>) => {
    const g = gesture.current;
    if (!g) return;
    const distance = Math.hypot(e.clientX - g.x, e.clientY - g.y);
    // Mira: com a habilidade armada, arrastar de qualquer lugar aponta a partir do herói.
    if (g.aimable) {
      if (!g.aiming && distance > 12) {
        if (g.longPress) clearTimeout(g.longPress);
        g.longPress = null;
        if (g.cancelled) {
          g.cancelled = false;
          inspect(null);
        }
        g.aiming = startAim();
      }
      if (g.aiming) updateAim(toBoard(e.point));
      return;
    }
    if (g.cancelled && !(g.heroId && distance > 12)) return;
    if (!g.dragging && g.heroId && distance > 12) {
      // Num aparelho engasgado o toque longo pode disparar antes do primeiro movimento chegar:
      // se o dedo andou, era arrasto. Fecha a ficha e segue.
      if (g.cancelled) {
        g.cancelled = false;
        inspect(null);
      }
      g.dragging = true;
      if (g.longPress) clearTimeout(g.longPress);
      select(g.heroId);
      haptic("select");
    }
    if (g.dragging && g.heroId) {
      dragPointer.x = e.point.x;
      dragPointer.z = e.point.z;
      const hovered = toCell(new THREE.Vector3(e.point.x, 0, e.point.z - LIFT));
      setDrag(g.heroId, inBoard(hovered) ? hovered : null);
    } else if (distance > 12 && g.longPress) {
      clearTimeout(g.longPress);
      g.longPress = null;
    }
  };

  const up = (e: ThreeEvent<PointerEvent>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.longPress) clearTimeout(g.longPress);
    if (g.aiming) {
      if (e.type === "pointercancel" || isOverHud(e.clientX, e.clientY)) cancelAim();
      else endAim();
      return;
    }
    if (g.cancelled) return;
    if (g.dragging) {
      const { hovered } = useBattle.getState();
      setDrag(null);
      if (hovered) moveSelected(hovered);
      return;
    }
    if (inBoard(g.cell)) tapCell(g.cell);
    else select(null);
  };

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <planeGeometry args={[30, 30]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

/** Expõe para os testes onde cada casa aparece na tela (com a câmera e o tamanho atuais). */
function TestBridge() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const bridge = (window.__constelados ??= {});
    bridge.cellToScreen = (x, y) => {
      const v = toWorld(x, y).setY(0.1).project(camera);
      const rect = gl.domElement.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    };
    // Tela → casas: raio da câmera até o plano do tabuleiro (para arrastar a mira a partir do HUD).
    const raycaster = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.01);
    const hit = new THREE.Vector3();
    boardBridge.screenToBoard = (clientX, clientY) => {
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(ground, hit) ? toBoard(hit) : null;
    };
    return () => {
      delete bridge.cellToScreen;
      delete boardBridge.screenToBoard;
    };
  }, [camera, gl]);
  return null;
}

// ------------------------------------------------------------------ cena

export function BoardScene() {
  const units = useBattle((s) => s.state?.units);
  const ids = units?.map((u) => u.id).join(",");
  // As peças são montadas por id: a mesma peça anima entre os estados.
  const pieces = useMemo(() => units?.map((u) => <UnitPiece key={u.id} unit={u} />) ?? [], [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <group>
      <BattleCamera />
      <Tiles />
      <Highlights />
      {pieces}
      <Beams />
      <Bursts />
      <FloatingNumbers />
      <InputPlane />
      <TestBridge />
    </group>
  );
}
