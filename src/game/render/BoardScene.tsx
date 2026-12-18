import { Html } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
  threatens,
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
import { twinOf } from "../data/twins";
import {
  cancelAim,
  dragPointer,
  endAim,
  hurryEnemy,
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
import { ARROW, INTENT_ICON, intentQueue, owlForecast, threatAt, threatOn, unitStatuses, type IntentInfo } from "../../ui/battleInfo";
import { UltStars } from "../../ui/bits";
import { haptic } from "../../ui/feedback";
import {
  BOARD_H,
  BOARD_MARGIN,
  BOARD_W,
  BOARD_WALLS,
  boardTextureFor,
  dangerNumberTexture,
  dangerTileTexture,
  dashedRingTexture,
  dotTexture,
  setBoardSize,
  softRingTexture,
  tileTexture,
} from "./boardArt";
import { battleNow, battleRate, realTimeOf } from "../../store/battleClock";
import { boardBridge, isOverHud } from "./boardBridge";
import { clamp, edgePush, isZoomed, maxZoom, panRange, resetBoardView, useBoardView, ZOOM_EPS } from "./boardView";
import { EnemyFigure } from "./EnemyFigure";
import { AxisPin, FieldMarkers } from "./FieldMarkers";
import { Figurine } from "./Figurine";
import { SerpentBody } from "./SerpentBody";
import { useReducedMotion } from "./quality";
import { GEO, glow, toon } from "./toon";
import { BattleVfx } from "./vfx/BattleVfx";
import { ULT_LEAP_MS, ULT_WINDUP_MS, kickAmount, leapLift, vfxBridge } from "./vfx/bridge";
import { controls, isHostile, isMine } from "./viewer";

// O tamanho do tabuleiro (BOARD_W × BOARD_H) muda com a luta: as contas abaixo leem na hora.
/** Centro da casa no mundo. Unidades 2×2 ficam no centro da pegada. */
export const toWorld = (x: number, y: number, size = 1) =>
  new THREE.Vector3(x + (size - 1) / 2 - (BOARD_W - 1) / 2, 0, y + (size - 1) / 2 - (BOARD_H - 1) / 2);
const toCell = (p: THREE.Vector3): Pos => ({ x: Math.round(p.x + (BOARD_W - 1) / 2), y: Math.round(p.z + (BOARD_H - 1) / 2) });
/** Ponto do mundo em casas, sem arredondar (a mira usa a posição exata do dedo). */
const toBoard = (p: { x: number; z: number }) => ({ x: p.x + (BOARD_W - 1) / 2, y: p.z + (BOARD_H - 1) / 2 });
const inBoard = (p: Pos) => p.x >= 0 && p.y >= 0 && p.x < BOARD_W && p.y < BOARD_H;


// ------------------------------------------------------------------ câmera

const ELEVATION = THREE.MathUtils.degToRad(57);
const LOOK = new THREE.Vector3(0, 0, 0.3);
/** Pontos que precisam caber na tela: os cantos da carta e o alto das peças da fileira de trás. */
function framePoints(W: number, H: number): THREE.Vector3[] {
  return [
    new THREE.Vector3(-(W / 2 + BOARD_MARGIN), 0, -(H / 2 + BOARD_MARGIN)),
    new THREE.Vector3(W / 2 + BOARD_MARGIN, 0, -(H / 2 + BOARD_MARGIN)),
    new THREE.Vector3(-(W / 2 + BOARD_MARGIN), 0, H / 2 + BOARD_MARGIN),
    new THREE.Vector3(W / 2 + BOARD_MARGIN, 0, H / 2 + BOARD_MARGIN),
    new THREE.Vector3(-(W / 2 - 0.5), 1.95, -(H / 2 - 0.5)),
    new THREE.Vector3(W / 2 - 0.5, 1.95, -(H / 2 - 0.5)),
  ];
}

/**
 * Enquadra o tabuleiro no vão livre entre a barra de cima e o HUD de baixo (`boardBridge.insets`):
 * acha a distância em que tudo cabe e desloca o centro da imagem para o meio do vão.
 */
function frameBoard(cam: THREE.PerspectiveCamera, width: number, height: number, insets: { top: number; bottom: number }) {
  cam.fov = 40;
  cam.clearViewOffset();
  cam.aspect = width / height;
  const free = Math.max(120, height - insets.top - insets.bottom);
  const v = new THREE.Vector3();
  let distance = 10;
  let bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  const points = framePoints(BOARD_W, BOARD_H);
  for (let i = 0; i < 4; i++) {
    cam.position.set(0, Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance).add(LOOK);
    cam.lookAt(LOOK);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const p of points) {
      v.copy(p).project(cam);
      const x = ((v.x + 1) / 2) * width;
      const y = ((1 - v.y) / 2) * height;
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
    const scale = Math.max((bounds.maxX - bounds.minX) / (width - 12), (bounds.maxY - bounds.minY) / (free - 8));
    distance *= scale;
  }
  // O centro do que foi projetado vai para o meio do vão livre.
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const target = insets.top + free / 2;
  cam.setViewOffset(width, height, 0, centerY - target, width, height);
  cam.updateProjectionMatrix();
  return cam.position.clone();
}

/** O enquadramento sem zoom, para as contas da vista (pinça, arrasto) e para a câmera. */
const framing: { base: THREE.Vector3; camera: THREE.PerspectiveCamera | null; dom: HTMLElement | null } = {
  base: new THREE.Vector3(),
  camera: null,
  dom: null,
};
const viewLook = new THREE.Vector3();

/** Põe a câmera na vista pedida: mais perto do centro com o zoom, e o centro deslocado no chão. */
function placeCamera(cam: THREE.PerspectiveCamera, zoom: number, panX: number, panZ: number) {
  viewLook.set(LOOK.x + panX, LOOK.y, LOOK.z + panZ);
  cam.position.copy(framing.base).sub(LOOK).divideScalar(zoom).add(viewLook);
  cam.lookAt(viewLook);
  cam.updateMatrixWorld();
  return viewLook;
}

const probe = new THREE.PerspectiveCamera();
const probeRay = new THREE.Raycaster();
const probeNdc = new THREE.Vector2();
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.01);

/** O ponto do chão sob um ponto da tela, com a vista dada (sem o tremor da câmera de verdade). */
function groundUnder(clientX: number, clientY: number, zoom: number, panX: number, panZ: number): THREE.Vector3 | null {
  const { camera, dom } = framing;
  if (!camera || !dom) return null;
  probe.copy(camera, false);
  placeCamera(probe, zoom, panX, panZ);
  const rect = dom.getBoundingClientRect();
  probeNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  probeRay.setFromCamera(probeNdc, probe);
  return probeRay.ray.intersectPlane(GROUND, new THREE.Vector3());
}

/** Folga além da borda da carta até onde a vista pode ir (em casas). */
const PAN_SLACK = 0.4;

/**
 * Até onde a vista anda com este zoom: mede no chão o vão livre da tela (entre a barra e o HUD) com a
 * vista centrada, e não deixa a janela sair do tabuleiro.
 */
function panLimits(zoom: number): { x: [number, number]; z: [number, number] } | null {
  const dom = framing.dom;
  if (!dom) return null;
  const rect = dom.getBoundingClientRect();
  const top = rect.top + boardBridge.insets.top;
  const bottom = Math.max(top + 40, rect.bottom - boardBridge.insets.bottom);
  const cx = (rect.left + rect.right) / 2;
  const cy = (top + bottom) / 2;
  const left = groundUnder(rect.left + 6, cy, zoom, 0, 0);
  const right = groundUnder(rect.right - 6, cy, zoom, 0, 0);
  const far = groundUnder(cx, top, zoom, 0, 0);
  const near = groundUnder(cx, bottom, zoom, 0, 0);
  if (!left || !right || !far || !near) return null;
  return {
    x: panRange(left.x, right.x, BOARD_W / 2 + BOARD_MARGIN + PAN_SLACK),
    z: panRange(far.z, near.z, BOARD_H / 2 + BOARD_MARGIN + PAN_SLACK),
  };
}

/** Pede uma vista: o zoom fica entre 1 e o máximo do tabuleiro, e o deslocamento dentro dos limites. */
function setView(zoom: number, panX: number, panZ: number) {
  const z = Math.min(maxZoom(BOARD_W), Math.max(1, zoom));
  const limits = z <= 1 + 1e-3 ? null : panLimits(z);
  useBoardView.setState(
    limits ? { zoom: z, panX: clamp(panX, limits.x), panZ: clamp(panZ, limits.z), ease: false } : { zoom: z, panX: 0, panZ: 0, ease: false },
  );
}

/**
 * Leva a vista para que o ponto do chão `anchor` fique sob o ponto da tela (o dedo), com o zoom dado:
 * é a pinça (aproxima em volta dos dedos) e o arrasto da vista com um dedo.
 */
function viewKeeping(anchor: THREE.Vector3, clientX: number, clientY: number, zoom: number) {
  const view = useBoardView.getState();
  const z = Math.min(maxZoom(BOARD_W), Math.max(1, zoom));
  const under = groundUnder(clientX, clientY, z, view.panX, view.panZ);
  if (!under) return setView(z, view.panX, view.panZ);
  setView(z, view.panX + anchor.x - under.x, view.panZ + anchor.z - under.z);
}

// ------------------------------------------------------------------ câmera dirigida

/** O deslocamento que põe estas casas no meio do vão livre da tela, com o zoom dado (dentro dos limites). */
function panToCenter(cells: Pos[], zoom: number): { panX: number; panZ: number } | null {
  const dom = framing.dom;
  const limits = panLimits(zoom);
  if (!dom || !limits || cells.length === 0) return null;
  const rect = dom.getBoundingClientRect();
  const top = rect.top + boardBridge.insets.top;
  const bottom = Math.max(top + 40, rect.bottom - boardBridge.insets.bottom);
  // O chão sob o meio do vão com a vista centrada: deslocar a vista desloca esse ponto igual.
  const center = groundUnder((rect.left + rect.right) / 2, (top + bottom) / 2, zoom, 0, 0);
  if (!center) return null;
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const mid = toWorld((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
  return { panX: clamp(mid.x - center.x, limits.x), panZ: clamp(mid.z - center.z, limits.z) };
}

type ViewPose = { zoom: number; panX: number; panZ: number };
const samePose = (a: ViewPose, b: ViewPose | null) =>
  !!b && Math.abs(a.zoom - b.zoom) < 1e-4 && Math.abs(a.panX - b.panX) < 1e-4 && Math.abs(a.panZ - b.panZ) < 1e-4;

/**
 * A câmera da vez do Eclipse. Com zoom, a vista desliza até quem ataca (e as casas que ele acerta)
 * e, no fim da vez, volta para onde o jogador tinha deixado. Se o jogador mexe na vista no meio
 * (pinça, arrasto, o botão de voltar ao campo inteiro), a câmera solta: a vista fica com ele.
 */
const director: { saved: ViewPose | null; wrote: ViewPose | null; yielded: boolean } = { saved: null, wrote: null, yielded: false };

function directTo(pose: ViewPose) {
  director.wrote = pose;
  useBoardView.setState({ ...pose, ease: true });
}

function follow(cells: Pos[] | null): boolean {
  if (!cells) {
    if (director.saved && !director.yielded) directTo(director.saved);
    director.saved = director.wrote = null;
    director.yielded = false;
    return false;
  }
  if (director.yielded) return false;
  const view = useBoardView.getState();
  if (!director.saved) {
    if (!isZoomed(view)) return false;
    director.saved = { zoom: view.zoom, panX: view.panX, panZ: view.panZ };
  }
  const pan = panToCenter(cells, view.zoom);
  if (!pan) return false;
  const moved = Math.hypot(pan.panX - view.panX, pan.panZ - view.panZ) > 0.25;
  directTo({ zoom: view.zoom, ...pan });
  return moved;
}

/** Toque no chip da intenção, com zoom: a vista vai até o inimigo e o que ele acerta, e fica lá. */
function focus(cells: Pos[]) {
  const view = useBoardView.getState();
  if (!isZoomed(view)) return;
  const pan = panToCenter(cells, view.zoom);
  if (pan) useBoardView.setState({ zoom: view.zoom, ...pan, ease: true });
}

/**
 * O close da ultimate: a câmera chega perto de quem a usa durante a preparação e começa a voltar um
 * pouco antes do golpe sair, para os alvos entrarem no quadro.
 */
const ULT_CLOSE = { rise: 220, hold: ULT_WINDUP_MS - 320, fall: 560, zoom: 1.3, pull: 0.72 };

const smoothstep = (t: number) => t * t * (3 - 2 * t);
/** De 0 a 1 e de volta: sobe em `rise`, fica `hold` e desce em `fall`. */
function envelope(t: number, rise: number, hold: number, fall: number): number {
  if (t <= 0 || t >= rise + hold + fall) return 0;
  if (t < rise) return smoothstep(t / rise);
  if (t < rise + hold) return 1;
  return 1 - smoothstep((t - rise - hold) / fall);
}

/** O close de agora (o mais forte, se houver dois): a ultimate e o golpe final. */
function cinemaCue(now: number): { x: number; z: number; w: number; zoom: number; pull: number } | null {
  const { fx, state } = useBattle.getState();
  if (!state) return null;
  let best: { x: number; z: number; w: number; zoom: number; pull: number } | null = null;
  for (const f of fx) {
    if (f.event.t !== "ult" && f.event.t !== "supernova") continue;
    const w = envelope(now - f.at, ULT_CLOSE.rise, ULT_CLOSE.hold, ULT_CLOSE.fall);
    const u = w > 0 ? byId(state, f.event.id) : undefined;
    if (!u || (best && best.w >= w)) continue;
    // Onde a peça está desenhada agora (o estado já tem a casa do pouso do Salto Real): a câmera
    // enquadra o herói carregando e o acompanha no salto.
    const p = vfxBridge.units.get(u.id) ?? toWorld(u.x, u.y, u.size);
    best = { x: p.x, z: p.z, w, zoom: ULT_CLOSE.zoom, pull: ULT_CLOSE.pull };
  }
  for (const c of boardBridge.cues) {
    const w = envelope(now - c.at, c.rise, c.hold, c.fall);
    if (w <= 0 || (best && best.w >= w)) continue;
    const p = toWorld(c.x, c.y, c.size);
    best = { x: p.x, z: p.z, w, zoom: c.zoom, pull: c.pull };
  }
  return best;
}

function BattleCamera() {
  const { camera, size, gl } = useThree();
  const reduced = useReducedMotion();
  const framed = useRef("");
  const shown = useRef({ zoom: 1, panX: 0, panZ: 0 });

  // A câmera dirigida: a vez do Eclipse e o chip da intenção. Qualquer mudança na vista que não foi
  // dela (o jogador mexeu) solta a câmera até a vez acabar.
  useEffect(() => {
    boardBridge.follow = follow;
    boardBridge.focus = focus;
    const unsubscribe = useBoardView.subscribe((v) => {
      if (director.saved && !director.yielded && !samePose(v, director.wrote)) director.yielded = true;
    });
    return () => {
      unsubscribe();
      if (boardBridge.follow === follow) delete boardBridge.follow;
      if (boardBridge.focus === focus) delete boardBridge.focus;
      director.saved = director.wrote = null;
      director.yielded = false;
    };
  }, []);

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    framing.camera = cam;
    framing.dom = gl.domElement;
    return () => {
      framing.camera = null;
      framing.dom = null;
      // A câmera é a mesma das outras telas: tira o deslocamento ao sair da batalha.
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
    };
  }, [camera, gl]);

  useFrame(({ clock }, delta) => {
    const cam = camera as THREE.PerspectiveCamera;
    const { insets } = boardBridge;
    const id = `${size.width}x${size.height}:${Math.round(insets.top)}:${Math.round(insets.bottom)}:${BOARD_W}x${BOARD_H}`;
    if (framed.current !== id) {
      framed.current = id;
      framing.base.copy(frameBoard(cam, size.width, size.height, insets));
    }
    // A vista do jogador: na pinça e no arrasto, colada no dedo; ao voltar ao campo inteiro, deslizando.
    const view = useBoardView.getState();
    const s = shown.current;
    if (view.ease) {
      const k = 1 - Math.exp(-10 * delta);
      s.zoom += (view.zoom - s.zoom) * k;
      s.panX += (view.panX - s.panX) * k;
      s.panZ += (view.panZ - s.panZ) * k;
    } else {
      s.zoom = view.zoom;
      s.panX = view.panX;
      s.panZ = view.panZ;
    }
    const now = battleNow();
    // Os closes passageiros (ultimate, golpe final) vão por cima da vista, sem mexer nela.
    let { zoom, panX, panZ } = s;
    const cue = reduced ? null : cinemaCue(now);
    if (cue) {
      zoom *= 1 + (cue.zoom - 1) * cue.w;
      panX += (cue.x - (LOOK.x + panX)) * cue.pull * cue.w;
      panZ += (cue.z - (LOOK.z + panZ)) * cue.pull * cue.w;
    }
    // O soco do impacto da ultimate: aproxima num estalo e volta (decai no diretor dos efeitos).
    if (!reduced) zoom *= 1 + vfxBridge.punch;
    const look = placeCamera(cam, zoom, panX, panZ);
    const shake = useBattle
      .getState()
      .fx.filter((f) => f.event.t === "damage" && now >= f.at && now - f.at < 180)
      .reduce((acc, f) => acc + (f.event.t === "damage" ? f.event.amount : 0), 0);
    const t = clock.elapsedTime;
    const sway = reduced ? 0 : 0.05 / s.zoom;
    // Tremor: o dano do momento e os impulsos dos efeitos (golpes pesados, ultimates).
    const jolt = (reduced ? 0 : Math.min(shake, 6) * 0.012 + vfxBridge.shake * 0.07) / s.zoom;
    camera.position.x += Math.sin(t * 0.3) * sway + (Math.random() - 0.5) * jolt;
    camera.position.y += (Math.random() - 0.5) * jolt;
    camera.lookAt(look);
  });
  return null;
}

/**
 * Pinça com dois dedos (aproxima e afasta em volta deles, e arrasta a vista junto) e roda do mouse.
 * Os dedos são contados antes de o tabuleiro ver o toque: com dois na tela, o gesto de um dedo que
 * tinha começado (arrastar herói, mirar, segurar) é desfeito e o segundo dedo não vira toque numa casa.
 */
function ViewControls() {
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;

  useEffect(() => {
    const el = connected ?? gl.domElement;
    const fingers = new Map<number, { x: number; y: number }>();
    let pinch: { anchor: THREE.Vector3 | null; zoom: number; span: number } | null = null;
    /** Depois de uma pinça, os dedos que sobraram não tocam no tabuleiro até saírem todos. */
    let locked = false;

    const pair = () => {
      const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    const startPinch = () => {
      const { mx, my, span } = pair();
      const view = useBoardView.getState();
      pinch = { anchor: groundUnder(mx, my, view.zoom, view.panX, view.panZ), zoom: view.zoom, span };
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size < 2) return;
      e.stopPropagation();
      if (!pinch) {
        boardInput.cancel?.();
        locked = true;
      }
      startPinch();
    };
    const move = (e: PointerEvent) => {
      const finger = fingers.get(e.pointerId);
      if (!finger) return;
      finger.x = e.clientX;
      finger.y = e.clientY;
      if (locked) e.stopPropagation();
      if (!pinch || fingers.size < 2) return;
      const { mx, my, span } = pair();
      const zoom = pinch.zoom * (span / pinch.span);
      if (pinch.anchor) viewKeeping(pinch.anchor, mx, my, zoom);
      else setView(zoom, useBoardView.getState().panX, useBoardView.getState().panZ);
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      if (pinch) {
        if (fingers.size >= 2) startPinch();
        else {
          pinch = null;
          // Quase no campo inteiro: termina de afastar, centrado.
          if (useBoardView.getState().zoom < 1 + ZOOM_EPS * 2) resetBoardView(true);
        }
      }
      if (fingers.size === 0) locked = false;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const view = useBoardView.getState();
      const anchor = groundUnder(e.clientX, e.clientY, view.zoom, view.panX, view.panZ);
      // Pinça no touchpad chega como roda com Ctrl, em passos menores.
      const zoom = view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      if (anchor) viewKeeping(anchor, e.clientX, e.clientY, zoom);
      else setView(zoom, view.panX, view.panZ);
      if (useBoardView.getState().zoom <= 1 + 1e-3) resetBoardView(false);
    };

    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
      el.removeEventListener("wheel", wheel);
    };
  }, [connected, gl]);
  return null;
}

/** O gesto de um dedo em curso no tabuleiro, para a pinça poder desfazê-lo. */
const boardInput: { cancel?: () => void } = {};

// ------------------------------------------------------------------ tabuleiro

const SLAB = new THREE.MeshStandardMaterial({ color: "#0b0f24", metalness: 0.55, roughness: 0.42 });
const surfaces = new Map<string, THREE.MeshBasicMaterial>();
/** A carta do tabuleiro em cena (uma por tamanho e desenho de destroços). */
function surfaceFor(w: number, h: number, walls: Pos[]): THREE.MeshBasicMaterial {
  const id = `${w}x${h}:${walls.map((p) => `${p.x},${p.y}`).join(";")}`;
  let material = surfaces.get(id);
  if (!material) {
    material = new THREE.MeshBasicMaterial({ map: boardTextureFor(w, h, walls), toneMapped: false });
    surfaces.set(id, material);
  }
  return material;
}
const UNDERGLOW = (() => {
  if (typeof document === "undefined") return new THREE.MeshBasicMaterial();
  const el = document.createElement("canvas");
  el.width = el.height = 128;
  const g = el.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(120,110,255,0.55)");
  grad.addColorStop(0.5, "rgba(80,70,200,0.18)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
})();

/** A carta celeste flutuando: laje de pedra escura, a carta por cima e um halo por baixo. */
function BoardSurface({ w, h, walls }: { w: number; h: number; walls: Pos[] }) {
  const bw = w + BOARD_MARGIN * 2;
  const bh = h + BOARD_MARGIN * 2;
  return (
    <group>
      <mesh geometry={GEO.plane} material={UNDERGLOW} position={[0, -0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[bw * 1.9, bh * 1.7, 1]} />
      <mesh geometry={GEO.box} material={SLAB} position={[0, -0.16, 0]} scale={[bw + 0.04, 0.3, bh + 0.04]} />
      <mesh geometry={GEO.box} material={glow("#edc56b", 1.05)} position={[0, -0.012, 0]} scale={[bw + 0.07, 0.022, bh + 0.07]} />
      <mesh geometry={GEO.plane} material={surfaceFor(w, h, walls)} position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[bw, bh, 1]} />
      {walls.map((p) => (
        <Rubble key={`${p.x},${p.y}`} at={p} />
      ))}
    </group>
  );
}

const RUBBLE_ROCK = toon("#4a4560");
const RUBBLE_DARK = toon("#2b2840");
const RUBBLE_VEIN = glow("#b48cff", 1.6);

/**
 * Destroço: um amontoado de pedra do céu partido, com um veio de luz violeta. Cada casa tem o seu
 * desenho (girado e arrumado pela posição), para o campo não parecer carimbado.
 */
function Rubble({ at }: { at: Pos }) {
  const p = toWorld(at.x, at.y);
  const seed = (at.x * 73 + at.y * 151) % 360;
  const turn = THREE.MathUtils.degToRad(seed);
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, turn, 0]}>
      <mesh geometry={GEO.ball} material={RUBBLE_ROCK} position={[0.02, 0.24, 0]} scale={[0.33, 0.27, 0.3]} rotation={[0.3, 0.5, 0.1]} />
      <mesh geometry={GEO.ball} material={RUBBLE_DARK} position={[-0.21, 0.13, 0.16]} scale={[0.19, 0.15, 0.18]} rotation={[0.8, 0.2, 0.4]} />
      <mesh geometry={GEO.ball} material={RUBBLE_DARK} position={[0.24, 0.11, -0.13]} scale={[0.17, 0.13, 0.16]} rotation={[0.1, 1.1, 0.6]} />
      <mesh geometry={GEO.orb} material={RUBBLE_ROCK} position={[0.06, 0.52, -0.04]} scale={[0.1, 0.2, 0.1]} rotation={[0.2, 0.4, 0.25]} />
      <mesh geometry={GEO.box} material={RUBBLE_VEIN} position={[0.03, 0.3, 0.27]} scale={[0.03, 0.2, 0.012]} rotation={[0, 0, 0.5]} />
    </group>
  );
}

type Tone = "move" | "hover" | "target" | "pick" | "danger" | "dangerFocus";

const tileMaterial = (color: string, opacity: number, order = 2) => {
  const m = new THREE.MeshBasicMaterial({ map: tileTexture, color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  m.userData.order = order;
  return m;
};
const TONE: Record<Tone, THREE.MeshBasicMaterial> = {
  move: tileMaterial("#6ad5ff", 0.62),
  hover: tileMaterial("#d4f6ff", 1, 3),
  target: tileMaterial("#edc56b", 0.78),
  pick: tileMaterial("#fff3c4", 1, 3),
  danger: new THREE.MeshBasicMaterial({ map: dangerTileTexture, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
  dangerFocus: new THREE.MeshBasicMaterial({ map: dangerTileTexture, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, color: "#ffe0e6" }),
};

function Overlay({ cell, tone, lift = 0 }: { cell: Pos; tone: Tone; lift?: number }) {
  const p = toWorld(cell.x, cell.y);
  const material = TONE[tone];
  const order = tone === "danger" || tone === "dangerFocus" ? 1 : ((material.userData.order as number) ?? 2);
  return <mesh geometry={GEO.plane} material={material} renderOrder={order} position={[p.x, 0.006 + lift, p.z]} rotation={[-Math.PI / 2, 0, 0]} scale={0.94} />;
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
  const focusEnemy = selected && isHostile(selected) ? selected.id : null;
  const queue = intentQueue(state);

  for (const info of queue) {
    // O escudo da Anã Branca não é perigo: não listra casa nenhuma.
    if (info.done || info.intent.kind === "shield") continue;
    const focus = info.unit.id === focusEnemy || info.current;
    for (const cell of intentCells(state, info.intent)) overlays.push({ cell, tone: focus ? "dangerFocus" : "danger", lift: focus ? 0.003 : 0 });
  }
  if (selected && controls(selected) && state.phase === "player") {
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
  }
  const dragPath = dragId && hovered ? moveOptions(state, dragId).get(key(hovered)) : undefined;
  if (dragPath) overlays.push({ cell: hovered!, tone: "hover", lift: 0.014 });

  return (
    <group>
      {overlays.map((o, i) => (
        <Overlay key={i} cell={o.cell} tone={o.tone} lift={o.lift} />
      ))}
      {dragPath && <MovePath path={dragPath} danger={threatAt(state, hovered!)} />}
      {state.phase === "player" && (controls(selected) || dragId) && <DangerNumbers state={state} />}
      <IntentTelegraphs queue={queue} focus={focusEnemy} />
      <PreviewTrails />
      <AimIndicator />
    </group>
  );
}

/**
 * O dano somado de cada casa listrada, deitado no canto da casa (de frente para a câmera): com um
 * herói escolhido ou sendo arrastado, o jogador vê quanto custa parar ali sem abrir nada.
 */
function DangerNumbers({ state }: { state: BattleState }) {
  const sums = new Map<string, { cell: Pos; amount: number }>();
  for (const intent of state.intents) {
    const attacker = byId(state, intent.unitId);
    if (!attacker || attacker.hp <= 0 || !threatens(intent.kind)) continue;
    const amount = intentDamage(state, attacker);
    if (amount <= 0) continue;
    for (const cell of intentCells(state, intent)) {
      if (!inBoard(cell)) continue;
      const row = sums.get(key(cell));
      if (row) row.amount += amount;
      else sums.set(key(cell), { cell, amount });
    }
  }
  return (
    <group>
      {[...sums.values()].map(({ cell, amount }) => {
        const p = toWorld(cell.x, cell.y);
        return (
          <mesh key={key(cell)} position={[p.x + 0.2, 0.03, p.z + 0.27]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
            <planeGeometry args={[0.52, 0.325]} />
            <meshBasicMaterial map={dangerNumberTexture(amount)} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
}

// ------------------------------------------------------------------ caminho do movimento

const DOT = new THREE.MeshBasicMaterial({ map: dotTexture, color: "#9fe7ff", transparent: true, depthWrite: false, toneMapped: false });

/** Pontinhos casa a casa até onde a peça vai, e o aviso se a casa de chegada leva ataque. */
function MovePath({ path, danger }: { path: Pos[]; danger: number }) {
  const end = path[path.length - 1]!;
  const tip = toWorld(end.x, end.y);
  const dots: THREE.Vector3[] = [];
  for (let k = 1; k < path.length; k++) {
    const a = toWorld(path[k - 1]!.x, path[k - 1]!.y);
    const b = toWorld(path[k]!.x, path[k]!.y);
    for (const t of [0.5, 1]) if (!(k === path.length - 1 && t === 1)) dots.push(a.clone().lerp(b, t));
  }
  return (
    <group>
      {dots.map((p, i) => (
        <mesh key={i} geometry={GEO.plane} material={DOT} renderOrder={6} position={[p.x, 0.03, p.z]} rotation={[-Math.PI / 2, 0, 0]} scale={0.2} />
      ))}
      <Html position={[tip.x, 0.15, tip.z + 0.36]} center zIndexRange={[25, 20]} style={{ pointerEvents: "none" }}>
        <span
          className={`block rounded-full px-2 py-[1px] text-[10px] font-extrabold whitespace-nowrap shadow-lg ${danger > 0 ? "bg-danger text-white" : "bg-ink-950/85 text-cyan ring-1 ring-cyan/40"}`}
        >
          {danger > 0 ? `perigo −${danger}` : `${path.length - 1} ${path.length - 1 === 1 ? "passo" : "passos"}`}
        </span>
      </Html>
    </group>
  );
}

// ------------------------------------------------------------------ mira e prévia

const TRAIL_Y = 0.07;
const overlayCache = new Map<string, THREE.MeshBasicMaterial>();
/** Brilho desenhado por cima das peças: a mira não pode sumir atrás de uma miniatura. */
function overlay(color: string, intensity = 1.7, depthTest = false): THREE.MeshBasicMaterial {
  const id = `${color}:${intensity}:${depthTest}`;
  let material = overlayCache.get(id);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
      depthTest,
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
function Segment({ from, to, material, width = 0.06 }: { from: THREE.Vector3; to: THREE.Vector3; material: THREE.Material; width?: number }) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return null;
  return (
    <mesh
      geometry={GEO.box}
      material={material}
      renderOrder={20}
      position={[(from.x + to.x) / 2, from.y, (from.z + to.z) / 2]}
      rotation={[0, Math.atan2(dx, dz), 0]}
      scale={[width, 0.015, length]}
    />
  );
}

/** Ponta de seta em `at`, apontando no ângulo dado (0 = para baixo na tela). */
function Tip({ at, angle, material, size = 0.2 }: { at: THREE.Vector3; angle: number; material: THREE.Material; size?: number }) {
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, angle, 0]}>
      <mesh geometry={GEO.cone} material={material} renderOrder={21} rotation={[Math.PI / 2, 0, 0]} scale={[size * 0.6, size, size * 0.25]} />
    </group>
  );
}

function Arrow({ from, to, color, width, size, intensity = 1.7, depthTest = false }: { from: THREE.Vector3; to: THREE.Vector3; color: string; width?: number; size?: number; intensity?: number; depthTest?: boolean }) {
  const angle = Math.atan2(to.x - from.x, to.z - from.z);
  const tipSize = size ?? 0.2;
  // A haste para antes da ponta, para a ponta ficar nítida.
  const shaftEnd = to.clone().sub(new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(tipSize * 0.5));
  return (
    <>
      <Segment from={from} to={shaftEnd} material={overlay(color, intensity * 0.94, depthTest)} width={width} />
      <Tip at={to} angle={angle} material={overlay(color, intensity * 1.1, depthTest)} size={tipSize} />
    </>
  );
}

const AIM_OK = "#edc56b";
const AIM_NONE = "#ff4f7a";
const THREAT = "#ff5f78";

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
  } else end = new THREE.Vector3(aim.point.x - (BOARD_W - 1) / 2, TRAIL_Y, aim.point.y - (BOARD_H - 1) / 2);
  const start = from.clone().lerp(end, Math.min(0.45, 0.32 / Math.max(0.01, from.distanceTo(end))));
  return (
    <group>
      <Arrow from={start} to={end} color={color} width={0.09} size={0.26} />
      {aim.target && (
        <mesh geometry={GEO.torus} material={overlay(color, 1.8)} renderOrder={20} position={[end.x, TRAIL_Y, end.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.4, 0.4, 0.4]} />
      )}
      {!aim.target && (
        <Html position={[end.x, 0.5, end.z]} center zIndexRange={[30, 20]} style={{ pointerEvents: "none" }}>
          <span className="block rounded-full bg-danger/95 px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap text-white shadow-lg">sem alvo</span>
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
        for (let k = 1; k < e.path.length; k++)
          parts.push(<Segment key={`${i}m${k}`} from={world(e.path[k - 1]!)} to={world(e.path[k]!)} material={overlay("#6ad5ff", 1.6)} width={0.07} />);
        break;
      case "beam":
        parts.push(<Segment key={`${i}b`} from={world(e.from)} to={world(e.to)} material={overlay(e.style === "dark" ? "#ff4fd8" : "#fff3c4", 1.6)} width={0.05} />);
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
        parts.push(<Tip key={`${i}r1`} at={c.clone().add(new THREE.Vector3(0, 0, -1.25))} angle={cw ? Math.PI / 2 : -Math.PI / 2} material={overlay("#ffd86b", 1.9)} size={0.3} />);
        if (e.turns === 2) parts.push(<Tip key={`${i}r2`} at={c.clone().add(new THREE.Vector3(0, 0, 1.25))} angle={-Math.PI / 2} material={overlay("#ffd86b", 1.9)} size={0.3} />);
        break;
      }
    }
  });
  return <group>{parts}</group>;
}

/**
 * De onde sai e para onde vai cada ataque inimigo: seta do golpe até a casa, linha do laser até a
 * borda, pontas para dentro na atração, setas para baixo na Umbra. As casas listradas dizem onde cai;
 * as setas dizem de quem é.
 */
function IntentTelegraphs({ queue, focus }: { queue: IntentInfo[]; focus: string | null }) {
  const parts: React.ReactNode[] = [];
  for (const info of queue) {
    if (info.done) continue;
    const { unit, intent } = info;
    const strong = info.unit.id === focus || info.current;
    const intensity = strong ? 2 : 1.35;
    const center = toWorld(unit.x, unit.y, unit.size).setY(0.09);
    const d = DIR_VEC[intent.dir];
    const along = new THREE.Vector3(d.x, 0, d.y);
    const id = unit.id;
    if (intent.kind === "strike" || intent.kind === "bash" || intent.kind === "flare") {
      parts.push(<Arrow key={id} from={center.clone().addScaledVector(along, 0.34)} to={center.clone().addScaledVector(along, 0.92)} color={THREAT} width={0.08} size={0.24} intensity={intensity} depthTest />);
    } else if (intent.kind === "charge" || intent.kind === "lob") {
      // Investida: seta grossa até a peça que vai levar o encontrão. Queda: seta por cima até a casa
      // do impacto, com pontas para fora mostrando para onde os vizinhos vão.
      const cells = intentCells(useBattle.getState().state!, intent);
      const last = cells[cells.length - 1];
      if (last) {
        const end = toWorld(last.x, last.y).setY(0.09);
        parts.push(<Arrow key={id} from={center.clone().addScaledVector(along, 0.34)} to={end.clone().addScaledVector(along, -0.28)} color={THREAT} width={0.08} size={0.24} intensity={intensity} depthTest />);
        if (intent.kind === "lob") {
          for (const dir of [0, 1, 2, 3] as Dir[]) {
            const v = DIR_VEC[dir];
            const at = end.clone().add(new THREE.Vector3(v.x * 0.62, 0, v.y * 0.62));
            if (!inBoard({ x: last.x + v.x, y: last.y + v.y })) continue;
            parts.push(<Tip key={`${id}${dir}`} at={at} angle={Math.atan2(v.x, v.y)} material={overlay(THREAT, intensity, true)} size={0.16} />);
          }
        }
      }
    } else if (intent.kind === "twin" || intent.kind === "wide") {
      // Um feixe por braço (Pulsar: para a frente e para trás) ou por faixa (Quasar: três lado a lado).
      const cells = intentCells(useBattle.getState().state!, intent);
      const groups = new Map<string, Pos[]>();
      for (const c of cells) {
        const g = intent.kind === "twin" ? `${Math.sign(c.x - unit.x)},${Math.sign(c.y - unit.y)}` : String(intent.dir % 2 === 0 ? c.x : c.y);
        groups.set(g, [...(groups.get(g) ?? []), c]);
      }
      for (const [g, lane] of groups) {
        const first = lane[0]!;
        const last = lane[lane.length - 1]!;
        const v = intent.kind === "twin" ? DIR_VEC[dirTo(unit, first) ?? intent.dir] : d;
        const way = new THREE.Vector3(v.x, 0, v.y);
        const start = toWorld(first.x, first.y).setY(0.09).addScaledVector(way, -0.14);
        const end = toWorld(last.x, last.y).setY(0.09).addScaledVector(way, 0.32);
        parts.push(<Arrow key={`${id}${g}`} from={start} to={end} color={THREAT} width={0.05} size={0.22} intensity={intensity} depthTest />);
      }
    } else if (intent.kind === "repel") {
      // Pontas para fora no fim de cada braço: o contrário da atração.
      const cells = intentCells(useBattle.getState().state!, intent);
      for (const dir of [0, 1, 2, 3] as Dir[]) {
        const v = DIR_VEC[dir];
        const arm = cells.filter((c) => Math.sign(c.x - unit.x) === v.x && Math.sign(c.y - unit.y) === v.y);
        const far = arm[arm.length - 1];
        if (!far) continue;
        const at = toWorld(far.x, far.y).setY(0.09);
        parts.push(<Tip key={`${id}${dir}`} at={at} angle={Math.atan2(v.x, v.y)} material={overlay(THREAT, intensity, true)} size={0.24} />);
      }
    } else if (intent.kind === "beam") {
      const cells = intentCells(useBattle.getState().state!, intent);
      const last = cells[cells.length - 1];
      if (last) {
        const end = toWorld(last.x, last.y).setY(0.09).addScaledVector(along, 0.32);
        parts.push(<Arrow key={id} from={center.clone().addScaledVector(along, 0.36)} to={end} color={THREAT} width={0.05} size={0.22} intensity={intensity} depthTest />);
      }
    } else if (intent.kind === "pull") {
      const cells = intentCells(useBattle.getState().state!, intent);
      for (const dir of [0, 1, 2, 3] as Dir[]) {
        const v = DIR_VEC[dir];
        const arm = cells.filter((c) => Math.sign(c.x - unit.x) === v.x && Math.sign(c.y - unit.y) === v.y);
        const far = arm.reduce<Pos | null>((best, c) => (!best || Math.abs(c.x - unit.x) + Math.abs(c.y - unit.y) > Math.abs(best.x - unit.x) + Math.abs(best.y - unit.y) ? c : best), null);
        if (!far) continue;
        const at = toWorld(far.x, far.y).setY(0.09);
        parts.push(<Tip key={`${id}${dir}`} at={at} angle={Math.atan2(-v.x, -v.y)} material={overlay(THREAT, intensity, true)} size={0.24} />);
      }
    } else if (intent.kind === "umbra") {
      for (let x = unit.x; x < unit.x + unit.size; x++) {
        const at = toWorld(x, unit.y + unit.size).setY(0.09);
        parts.push(<Tip key={`${id}${x}`} at={at} angle={0} material={overlay(THREAT, intensity, true)} size={0.28} />);
      }
    }
  }
  return <group>{parts}</group>;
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

const RING_SELECT = new THREE.MeshBasicMaterial({ map: dashedRingTexture, color: new THREE.Color("#edc56b").multiplyScalar(1.6), transparent: true, depthWrite: false, toneMapped: false });
const RING_SELECT_ENEMY = new THREE.MeshBasicMaterial({ map: dashedRingTexture, color: new THREE.Color("#ff6b86").multiplyScalar(1.5), transparent: true, depthWrite: false, toneMapped: false });
const RING_READY = new THREE.MeshBasicMaterial({ map: softRingTexture, color: new THREE.Color("#f2d58a").multiplyScalar(1.3), transparent: true, depthWrite: false, toneMapped: false });

/**
 * O chão sob a peça: anel tracejado girando na selecionada; halo dourado respirando nos heróis que
 * ainda podem agir neste turno (quem já agiu fica sem halo).
 */
function FloorRing({ unit }: { unit: Unit }) {
  const ring = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const reduced = useReducedMotion();
  useFrame(({ clock }) => {
    const { state, selectedId } = useBattle.getState();
    const live = state?.units.find((u) => u.id === unit.id);
    const selected = selectedId === unit.id && !!live && live.hp > 0;
    const ready = !!live && controls(live) && live.hp > 0 && !live.acted && state?.phase === "player";
    const t = clock.elapsedTime;
    if (ring.current) {
      ring.current.visible = selected;
      ring.current.rotation.z = reduced ? 0 : t * 0.6;
    }
    if (halo.current) {
      halo.current.visible = ready && !selected;
      (halo.current.material as THREE.MeshBasicMaterial).opacity = reduced ? 0.7 : 0.5 + 0.3 * Math.sin(t * 2.6);
    }
  });
  const s = unit.size === 2 ? 2.1 : 1.02;
  return (
    <group position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh ref={ring} geometry={GEO.plane} material={isMine(unit) ? RING_SELECT : RING_SELECT_ENEMY} renderOrder={5} scale={s} visible={false} />
      {isMine(unit) && <mesh ref={halo} geometry={GEO.plane} material={RING_READY.clone()} renderOrder={4} scale={s * 0.98} visible={false} />}
    </group>
  );
}

function UnitPiece({ unit }: { unit: Unit }) {
  const group = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  const reduced = useReducedMotion();
  const visual = useRef<THREE.Vector3 | null>(null);
  const yaw = useRef<number | null>(null);
  const dragCache = useRef<{ key: string; dir: Dir | null }>({ key: "", dir: null });
  const isHero = unit.side === "hero";
  // Eixo do Céu (Ursa Menor): ninguém sai do lugar nesta rodada.
  const pinned = useBattle((s) => (s.state?.fields ?? []).some((f) => f.kind === "eixo"));
  // A coroa do Eclipse fica sempre de frente para a câmera.
  const turns = unit.kind !== "eclipse";

  // Os efeitos acertam a peça onde ela está desenhada (no meio do pulo, da investida, do empurrão).
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    vfxBridge.units.set(unit.id, g.position);
    return () => {
      if (vfxBridge.units.get(unit.id) === g.position) vfxBridge.units.delete(unit.id);
    };
  }, [unit.id]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const now = battleNow();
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
    // Salto da ultimate (Leão, Escorpião): voa em arco até a casa nova; os efeitos riscam o mesmo arco.
    const leap = positional.find(
      (f) =>
        f.event.t === "teleport" &&
        now >= f.at &&
        now < f.at + ULT_LEAP_MS &&
        fx.some((g) => g.event.t === "ult" && g.event.id === unit.id && g.at <= f.at && f.at - g.at < 2000),
    );
    if (leap && leap.event.t === "teleport") {
      const t = (now - leap.at) / ULT_LEAP_MS;
      const a = toWorld(leap.event.from.x, leap.event.from.y, live.size);
      const b = toWorld(leap.event.to.x, leap.event.to.y, live.size);
      const dist = a.distanceTo(b);
      target = a.lerp(b, t);
      hop = leapLift(t, dist);
    }

    if (!visual.current) visual.current = target.clone();
    // Arrastada: fica no chão, na altura de sempre, e acompanha o dedo de onde foi pega.
    if (dragId === unit.id) {
      target = new THREE.Vector3(dragPointer.x, 0, dragPointer.z);
      hop = 0;
    }
    const k = moving || leap || dragId === unit.id ? 1 : 1 - Math.pow(0.0001, delta);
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
    // Golpe da ultimate: a peça é jogada para trás, tomba um pouco e volta com mola.
    const kick = reduced ? undefined : vfxBridge.kicks.get(unit.id);
    const recoil = kick ? kickAmount(kick, now) * kick.power : 0;
    if (kick) {
      offsetX += kick.dx * recoil;
      offsetZ += kick.dz * recoil;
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
    if (turn.current) {
      // Tomba para longe do golpe (no mundo, depois de virar: ordem XZY).
      turn.current.rotation.order = "XZY";
      turn.current.rotation.x = kick ? kick.dz * recoil * 0.7 : 0;
      turn.current.rotation.z = kick ? -kick.dx * recoil * 0.7 : 0;
    }

    g.position.set(visual.current.x + offsetX + shake, hop, visual.current.z + offsetZ);
    const scale = (1 - dying) * born;
    g.scale.set(scale * (hit ? 1.08 : 1), scale * (hit ? 0.9 : 1), scale * (hit ? 1.08 : 1));
    g.visible = scale > 0.01;
  });

  return (
    <group ref={group}>
      <FloorRing unit={unit} />
      {pinned && <AxisPin size={unit.size} />}
      <group ref={turn}>
        {isHero ? (
          <Figurine
            heroId={unit.kind as HeroId}
            detail="board"
            // Os Gêmeos: cada peça mostra só o seu irmão.
            twin={twinOf(unit)}
          />
        ) : unit.side === "neutral" ? (
          <StoneBlock />
        ) : (
          <EnemyFigure kind={unit.kind as EnemyKind} phase={unit.phase} />
        )}
      </group>
      <UnitLabel unit={unit} />
    </group>
  );
}

/** Bloco de pedra do Escultor: não é herói nem inimigo, só ocupa a casa e para raios. */
function StoneBlock() {
  return (
    <mesh geometry={GEO.box} material={toon("#8d8a9e")} position={[0, 0.32, 0]} scale={[0.72, 0.64, 0.72]} />
  );
}

/** Efeitos presos a casas (Tela, Fonte, Breu, Névoa), enquanto durarem. */
function Fields() {
  const fields = useBattle((s) => s.state?.fields);
  return <FieldMarkers fields={fields} world={toWorld} />;
}

/**
 * Corpo do Dragão (a regra quebrada: uma peça em 3 casas). A cabeça é a peça normal; as outras partes
 * seguem o rastro dela no estado e aparecem aqui como escamas no chão.
 */
function SerpentBodies() {
  const units = useBattle((s) => s.state?.units);
  const dragons = (units ?? []).filter((u) => u.hp > 0 && u.body?.length);
  return (
    <>
      {dragons.map((u) => (
        <SerpentBody key={u.id} head={{ x: u.x, y: u.y }} body={u.body!} world={toWorld} />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ plaquinha de vida

/**
 * Barra de vida fina, com um risquinho a cada 5 de HP. `ghost` (prévia) pisca o pedaço que a ação vai
 * tirar; `heal` mostra em verde o que ela vai devolver.
 */
function HpBar({ hp, max, predicted, tone }: { hp: number; max: number; predicted: number; tone: "hero" | "enemy" }) {
  const pct = Math.max(0, hp / max);
  const after = Math.max(0, Math.min(1, predicted / max));
  const low = pct <= 0.34;
  const fill = tone === "enemy" ? "linear-gradient(180deg,#ff8aa0,#e8435f)" : low ? "linear-gradient(180deg,#ffb48a,#ff6b6b)" : "linear-gradient(180deg,#8ff5d6,#3fcfa6)";
  const step = max > 40 ? 10 : 5;
  const ticks = [];
  for (let v = step; v < max; v += step) ticks.push(v / max);
  return (
    <div className="relative h-[6px] w-[46px] overflow-hidden rounded-[3px] bg-[#05060f] ring-1 ring-black/60">
      <div className="absolute inset-y-0 left-0" style={{ width: `${(predicted < hp ? after : pct) * 100}%`, background: fill }} />
      {predicted < hp && <div className="absolute inset-y-0 animate-pulse bg-white" style={{ left: `${after * 100}%`, width: `${(pct - after) * 100}%` }} />}
      {predicted > hp && <div className="absolute inset-y-0 animate-pulse bg-heal/70" style={{ left: `${pct * 100}%`, width: `${(after - pct) * 100}%` }} />}
      {ticks.map((t) => (
        <span key={t} className="absolute inset-y-0 w-px bg-black/55" style={{ left: `${t * 100}%` }} />
      ))}
    </div>
  );
}

/** Selo do ataque inimigo acima da peça: ordem, tipo e dano. */
function IntentBadge({ info, focus }: { info: IntentInfo; focus: boolean }) {
  const Icon = INTENT_ICON[info.intent.kind];
  return (
    <span
      className={`flex items-center gap-[3px] rounded-full py-[1px] pr-1.5 pl-[2px] text-[10px] leading-none font-extrabold whitespace-nowrap text-white shadow-lg transition-transform ${
        info.current ? "scale-125 bg-danger" : focus ? "scale-110 bg-danger" : "bg-[#3a0f1f]/90 ring-1 ring-danger/70"
      }`}
    >
      <span className="grid size-[14px] place-items-center rounded-full bg-white text-[9px] text-[#3a0f1f]">{info.order}</span>
      <Icon size={10} strokeWidth={2.6} className="text-[#ffb3c1]" />
      {threatens(info.intent.kind) && info.damage}
    </span>
  );
}

/** Sabedoria (Coruja): o que o inimigo marcado vai fazer na próxima rodada. */
function ForecastBadge({ kind, dir }: { kind: IntentInfo["intent"]["kind"]; dir: Dir }) {
  const Icon = INTENT_ICON[kind];
  return (
    <span className="flex items-center gap-[2px] rounded-full bg-[#1d1433]/90 px-1.5 py-[1px] text-[9px] leading-none font-extrabold whitespace-nowrap text-[#e2c6ff] ring-1 ring-[#e2c6ff]/50">
      próx. <Icon size={9} strokeWidth={2.6} />
      {ARROW[dir]}
    </span>
  );
}

/** HP, escudo, estados, ataque telegrafado e as estrelas da ultimate, presos acima da peça. */
function UnitLabel({ unit }: { unit: Unit }) {
  const state = useBattle((s) => s.state);
  const focus = useBattle((s) => s.selectedId === unit.id);
  const preview = useBattle((s) => s.preview);
  const live = state?.units.find((u) => u.id === unit.id) ?? unit;
  const playerTurn = state?.phase === "player";
  const threat = state && playerTurn ? threatOn(state, unit.id) : 0;
  const info = state && unit.side === "enemy" ? intentQueue(state).find((i) => i.unit.id === unit.id && !i.done) : undefined;
  const forecast = state && playerTurn ? owlForecast(state, live) : null;
  const isHero = live.side === "hero";
  // No Duelo, o herói do rival tem a marca de inimigo (vida em vermelho).
  const ally = isMine(live);
  const acted = isHero && playerTurn && live.acted;
  const height = live.size === 2 ? 2.05 : isHero ? 1.62 : 1.32;
  // Quem já agiu fica mais apagado; por cima de um efeito tocando, some quase de todo.
  const fade = useLabelFade(unit.id, height, acted ? 0.6 : 1);
  if (live.hp <= 0) return null;
  const statuses = unitStatuses(live).filter((st) => st.key !== "poison");
  const predicted = preview?.state.units.find((u) => u.id === unit.id);
  const predictedHp = predicted ? predicted.hp : live.hp;
  return (
    <Html position={[0, height, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
      <div ref={fade} className="flex flex-col items-center gap-[3px]" style={{ width: 92 }}>
        {info && <IntentBadge info={info} focus={focus} />}
        {forecast && <ForecastBadge kind={forecast.kind} dir={forecast.dir} />}
        {predictedHp !== live.hp ? (
          <span
            className={`rounded-full px-1.5 text-[10px] leading-4 font-extrabold shadow ${
              predictedHp <= 0 ? "bg-white text-ink-950" : predictedHp > live.hp ? "bg-heal text-ink-950" : "bg-gold text-ink-950"
            }`}
          >
            {predictedHp <= 0 ? "✕ derrota" : predictedHp > live.hp ? `+${predictedHp - live.hp}` : `−${live.hp - predictedHp}`}
          </span>
        ) : (
          threat > 0 && ally && <span className="rounded-full bg-danger px-1.5 text-[10px] leading-4 font-extrabold text-white shadow">−{threat}</span>
        )}
        <div className="flex items-center gap-1 rounded-full bg-ink-950/80 py-[2px] pr-1.5 pl-1 shadow-[0_2px_8px_rgba(0,0,0,0.5)] ring-1 ring-white/10">
          {acted ? (
            <Check size={10} strokeWidth={3.2} className="text-dim" />
          ) : (
            <span className={`min-w-[12px] text-right text-[10px] leading-none font-extrabold tabular-nums ${ally ? "text-star" : "text-[#ffc2cd]"}`}>{live.hp}</span>
          )}
          <HpBar hp={live.hp} max={live.maxHp} predicted={predictedHp} tone={ally ? "hero" : "enemy"} />
          {live.shield > 0 && <span className="text-[9px] leading-none font-extrabold text-cyan">◆{live.shield}</span>}
          {live.poison > 0 && <span className="text-[9px] leading-none font-extrabold text-[#9cf26b]">☠{live.poison}</span>}
          {statuses.map((st) => (
            <span key={st.key} title={st.label} className="text-[9px] leading-none font-extrabold text-[#e2c6ff]">
              {st.icon}
              {st.turns ?? ""}
            </span>
          ))}
        </div>
        {isHero && live.ultCost > 0 && <UltStars charge={live.ult} cost={live.ultCost} size={8} className="-mt-[1px]" />}
      </div>
    </Html>
  );
}

const labelAt = new THREE.Vector2();
const zoneAt = new THREE.Vector2();
const zoneEdge = new THREE.Vector2();
const camRight = new THREE.Vector3();
const projected = new THREE.Vector3();

/** Ponto do mundo em pixels da tela (o mesmo cálculo que o `Html` usa para pôr a plaquinha). */
function toScreen(out: THREE.Vector2, x: number, y: number, z: number, camera: THREE.Camera, size: { width: number; height: number }) {
  projected.set(x, y, z).project(camera);
  return out.set(((projected.x + 1) / 2) * size.width, ((1 - projected.y) / 2) * size.height);
}

/**
 * As plaquinhas de vida são HTML por cima da cena: sem isto, a de uma peça tapa o golpe que cai na peça
 * de trás. Enquanto um efeito toca embaixo dela (`vfxBridge.hot`), ela esmaece e volta logo depois; na
 * ultimate, que escurece a tela, todas esmaecem. `base`: a opacidade de sempre.
 */
function useLabelFade(id: string, height: number, base: number) {
  const ref = useRef<HTMLDivElement>(null);
  const memo = useRef({ opacity: base, written: "", w: 92, h: 30, measured: -Infinity });
  useFrame(({ camera, size }, delta) => {
    const el = ref.current;
    if (!el) return;
    const m = memo.current;
    const now = performance.now();
    let goal = base * Math.max(0.15, 1 - vfxBridge.dim * 1.9);
    const anchor = vfxBridge.units.get(id);
    if (anchor && vfxBridge.hot.length > 0) {
      if (now - m.measured > 500) {
        m.w = el.offsetWidth;
        m.h = el.offsetHeight;
        m.measured = now;
      }
      toScreen(labelAt, anchor.x, anchor.y + height, anchor.z, camera, size);
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      for (const zone of vfxBridge.hot) {
        if (zone.owner === id) continue;
        toScreen(zoneAt, zone.x, zone.y, zone.z, camera, size);
        toScreen(zoneEdge, zone.x + camRight.x * zone.r, zone.y + camRight.y * zone.r, zone.z + camRight.z * zone.r, camera, size);
        const r = zoneAt.distanceTo(zoneEdge);
        const dx = Math.max(0, Math.abs(zoneAt.x - labelAt.x) - m.w / 2);
        const dy = Math.max(0, Math.abs(zoneAt.y - labelAt.y) - m.h / 2);
        if (dx * dx + dy * dy < r * r) {
          goal = Math.min(goal, 0.12);
          break;
        }
      }
    }
    // Some rápido quando o golpe vem; volta com calma.
    m.opacity += (goal - m.opacity) * (1 - Math.exp(-delta * (goal < m.opacity ? 22 : 6)));
    if (Math.abs(goal - m.opacity) < 0.01) m.opacity = goal;
    const text = m.opacity >= 0.995 ? "" : m.opacity.toFixed(2);
    if (text !== m.written) {
      el.style.opacity = text;
      m.written = text;
    }
  });
  return ref;
}

// ------------------------------------------------------------------ efeitos

/** Números de dano e cura que sobem e somem. */
function FloatingNumbers() {
  const fx = useBattle((s) => s.fx);
  const state = useBattle((s) => s.state);
  const now = battleNow();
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
        if (!text) return null;
        // Dano da ultimate: número maior, dourado, que bate na tela antes de subir.
        const ult = e.t === "damage" && e.amount > 0 && ultDamage(fx, item);
        return (
          <Html key={item.seq} position={[p.x, 1.1 + lift, p.z]} center zIndexRange={[30, 20]} style={{ pointerEvents: "none" }}>
            <FloatText at={item.at} text={text} color={color} big={big} ult={ult} />
          </Html>
        );
      })}
    </>
  );
}

/**
 * O dano é do golpe de uma ultimate? Volta na linha do tempo até a `ult` de quem bateu, sem passar
 * pela ação de outra peça nem pela virada de turno.
 */
function ultDamage(fx: FxItem[], item: FxItem): boolean {
  let by: string | null = null;
  for (let i = fx.indexOf(item) - 1; i >= 0; i--) {
    const f = fx[i]!;
    if (item.at - f.at > ULT_WINDUP_MS + 1800) return false;
    const ev = f.event;
    if (ev.t === "ult") return by === null || ev.id === by;
    if (ev.t === "phase") return false;
    if (ev.t === "attack" || ev.t === "move") {
      if (by !== null && ev.id !== by) return false;
      by = ev.id;
    }
  }
  return false;
}

// A ultimate não tem letreiro aqui: o nome dela entra no cut-in (`UltCutIn`).
const FLOATING = new Set<BattleEvent["t"]>(["damage", "heal", "buff", "refund", "awaken", "stun", "supernova", "collapse", "status", "immune", "revive", "form"]);

const STATUS_FLOAT: Record<Extract<BattleEvent, { t: "status" }>["status"], string> = {
  rooted: "preso",
  marked: "marcado",
  // O "tonto" já sai do evento `stun`.
  stunned: "",
  weak: "−1 dano",
  cleanse: "limpo",
};

function floatLabel(e: BattleEvent, kind: string): { text: string; color: string; big?: boolean; lift?: number } {
  switch (e.t) {
    case "damage":
      return { text: e.amount > 0 ? `−${e.amount}` : e.blocked > 0 ? "bloqueado" : "0", color: "#ffffff", big: e.amount >= 4 };
    case "heal":
      return { text: `+${e.amount}`, color: "#63e6c3" };
    case "buff":
      return { text: e.label, color: "#edc56b" };
    case "awaken":
      // O nome da estrela que acendeu o poder, acima dos números.
      return { text: `✦ ${awakeningLabel(kind as HeroId, e.level)}`, color: "#ffe7a3", lift: 0.35 };
    case "stun":
      return { text: "tonto", color: "#c4b5fd" };
    case "supernova":
      return { text: "SUPERNOVA!", color: "#ffb36b", big: true, lift: 0.35 };
    case "collapse":
      return { text: "COLAPSO!", color: "#ff7a5c", big: true, lift: 0.35 };
    case "status":
      return { text: STATUS_FLOAT[e.status], color: "#e2c6ff" };
    case "immune":
      return { text: e.label, color: "#c9d6ff" };
    case "revive":
      return { text: "DE VOLTA!", color: "#63e6c3", big: true, lift: 0.35 };
    case "form":
      return { text: e.form === "peixe" ? "Peixe" : "Cabra", color: "#edc56b" };
    default:
      return { text: "AÇÃO DE NOVO!", color: "#edc56b" };
  }
}

function FloatText({ at, text, color, big, ult = false }: { at: number; text: string; color: string; big: boolean; ult?: boolean }) {
  // A hora é fixada na entrada: redesenhar no meio da espera recalcularia o atraso a partir de agora,
  // mas o navegador segue contando do começo da animação (o número saía adiantado). `realTimeOf`
  // já conta a pausa do impacto da ultimate.
  const [{ rate, delay }] = useState(() => ({ rate: battleRate(), delay: Math.max(0, realTimeOf(at) - performance.now()) }));
  return (
    <span
      className="block font-extrabold whitespace-nowrap"
      style={{
        color: ult ? "#fff3c8" : color,
        fontSize: ult ? 36 : big ? 27 : 20,
        letterSpacing: "0.02em",
        WebkitTextStroke: ult ? "5px #1a0f05" : "4px #0a0d22",
        paintOrder: "stroke fill",
        textShadow: ult ? "0 0 16px rgba(255,200,110,0.85), 0 3px 10px rgba(0,0,0,0.6)" : "0 3px 10px rgba(0,0,0,0.55)",
        opacity: 0,
        animation: `${ult ? "float-slam" : "float-up"} ${Math.round((ult ? 1150 : 1000) / rate)}ms ease-out ${delay}ms forwards`,
      }}
    >
      {text}
    </span>
  );
}

// ------------------------------------------------------------------ entrada (toque e arrasto)

/** Faixa da borda do vão livre (px) em que a vista aproximada anda sozinha atrás do dedo. */
const EDGE_BAND = 56;
/** Rapidez dessa andada, em casas por segundo, com o dedo colado na borda. */
const EDGE_SPEED = 7;

/**
 * A peça arrastada fica onde foi pega e acompanha o dedo: `grab` é a distância (no chão) do ponto
 * tocado ao centro da peça, guardada no toque. A casa sob a peça fica marcada como destino.
 */
function dragTo(heroId: string, x: number, z: number, grab: { x: number; z: number }) {
  dragPointer.x = x + grab.x;
  dragPointer.z = z + grab.z;
  const hovered = toCell(new THREE.Vector3(dragPointer.x, 0, dragPointer.z));
  setDrag(heroId, inBoard(hovered) ? hovered : null);
}

function InputPlane() {
  const gesture = useRef<{
    x: number;
    y: number;
    /** Onde o dedo está agora (para a vista andar sozinha com ele parado na borda). */
    lastX: number;
    lastY: number;
    cell: Pos;
    heroId: string | null;
    /** Do ponto tocado ao centro do herói (no chão): a peça não pula para o dedo. */
    grab: { x: number; z: number };
    dragging: boolean;
    /** Uma habilidade estava armada: arrastar mira em vez de mover. */
    aimable: boolean;
    aiming: boolean;
    /** Com zoom, arrastar o campo (fora de um herói) move a vista: o ponto do chão que fica sob o dedo. */
    panAnchor: THREE.Vector3 | null;
    longPress: ReturnType<typeof setTimeout> | null;
    cancelled: boolean;
  } | null>(null);

  // A pinça desfaz o gesto de um dedo que tinha começado.
  useEffect(() => {
    boardInput.cancel = () => {
      const g = gesture.current;
      gesture.current = null;
      if (!g) return;
      if (g.longPress) clearTimeout(g.longPress);
      if (g.aiming) cancelAim();
      if (g.dragging) setDrag(null);
    };
    return () => {
      delete boardInput.cancel;
    };
  }, []);

  // Com zoom, arrastando herói ou mirando com o dedo na borda, a vista anda para aquele lado.
  useFrame((_, delta) => {
    const g = gesture.current;
    if (!g || !(g.dragging || g.aiming)) return;
    const view = useBoardView.getState();
    const dom = framing.dom;
    if (!isZoomed(view) || !dom) return;
    const rect = dom.getBoundingClientRect();
    const { insets } = boardBridge;
    // Só conta a borda para onde o dedo foi: um herói que já começa perto dela não puxa a vista.
    const towards = (push: number, moved: number) => (Math.sign(push) === Math.sign(moved) ? push : 0);
    const dx = towards(edgePush(g.lastX, rect.left, rect.right, EDGE_BAND), g.lastX - g.x);
    const dz = towards(edgePush(g.lastY, rect.top + insets.top, rect.bottom - insets.bottom, EDGE_BAND), g.lastY - g.y);
    if (!dx && !dz) return;
    const step = (EDGE_SPEED * Math.min(delta, 0.05)) / view.zoom;
    setView(view.zoom, view.panX + dx * step, view.panZ + dz * step);
    const now = useBoardView.getState();
    const p = groundUnder(g.lastX, g.lastY, now.zoom, now.panX, now.panZ);
    if (!p) return;
    if (g.dragging && g.heroId) dragTo(g.heroId, p.x, p.z, g.grab);
    else if (g.aiming) updateAim(toBoard(p));
  });

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const { state, mode, busy } = useBattle.getState();
    if (!state) return;
    // Vez do Eclipse: tocar no campo apressa o ataque em curso.
    if (state.phase === "enemy") hurryEnemy();
    const cell = toCell(e.point);
    const unit = inBoard(cell) ? unitAt(state, cell) : undefined;
    const canDrag = !busy && mode === "idle" && state.phase === "player" && !!unit && controls(unit) && moveOptions(state, unit.id).size > 1;
    const aimable = !busy && state.phase === "player" && (mode === "target" || mode === "confirm");
    (e.target as unknown as Element | null)?.setPointerCapture?.(e.pointerId);
    gesture.current = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      cell,
      heroId: canDrag ? unit!.id : null,
      grab: unit ? { x: toWorld(unit.x, unit.y, unit.size).x - e.point.x, z: toWorld(unit.x, unit.y, unit.size).z - e.point.z } : { x: 0, z: 0 },
      dragging: false,
      aimable,
      aiming: false,
      panAnchor: null,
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
    g.lastX = e.clientX;
    g.lastY = e.clientY;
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
    // Com zoom, arrastar o campo (sem herói para levar) move a vista.
    if (g.panAnchor) {
      viewKeeping(g.panAnchor, e.clientX, e.clientY, useBoardView.getState().zoom);
      return;
    }
    if (!g.heroId && !g.cancelled && distance > 12 && isZoomed(useBoardView.getState())) {
      const view = useBoardView.getState();
      g.panAnchor = groundUnder(g.x, g.y, view.zoom, view.panX, view.panZ);
      if (g.longPress) clearTimeout(g.longPress);
      g.longPress = null;
      if (g.panAnchor) viewKeeping(g.panAnchor, e.clientX, e.clientY, view.zoom);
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
      dragTo(g.heroId, e.point.x, e.point.z, g.grab);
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
    if (g.cancelled || g.panAnchor) return;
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
  const w = useBattle((s) => s.state?.w ?? 5);
  const h = useBattle((s) => s.state?.h ?? 6);
  const walls = useBattle((s) => s.state?.walls);
  const wallKey = walls?.map((p) => `${p.x},${p.y}`).join(";") ?? "";
  const board = useMemo(() => ({ w, h, walls: walls ?? [] }), [w, h, wallKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Antes de as peças se desenharem: toda conta de casa → mundo (aqui e nos efeitos) usa este tamanho.
  if (BOARD_W !== board.w || BOARD_H !== board.h || BOARD_WALLS !== board.walls) setBoardSize(board.w, board.h, board.walls);
  const ids = units?.map((u) => u.id).join(",");
  // As peças são montadas por id: a mesma peça anima entre os estados. Num tabuleiro de outro
  // tamanho elas montam de novo (as mesmas ids estariam em outro lugar do mundo).
  const pieces = useMemo(() => units?.map((u) => <UnitPiece key={u.id} unit={u} />) ?? [], [ids, board]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cada luta começa com o campo inteiro à vista, e a vista não vai junto para outra luta.
  useEffect(() => {
    resetBoardView(false);
    return () => resetBoardView(false);
  }, [board]);

  return (
    <group key={`${board.w}x${board.h}`}>
      <BattleCamera />
      <ViewControls />
      <BoardSurface w={board.w} h={board.h} walls={board.walls} />
      <Highlights />
      {pieces}
      <Fields />
      <SerpentBodies />
      <BattleVfx />
      <FloatingNumbers />
      <InputPlane />
      <TestBridge />
    </group>
  );
}

