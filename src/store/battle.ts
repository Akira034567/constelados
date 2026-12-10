import { create } from "zustand";
import {
  advanceEnemyPhase,
  aimTarget,
  applyCommand,
  byId,
  canTransform,
  moveOptions,
  nearestTarget,
  same,
  skillLogic,
  skillTargets,
  snapDir,
  unitAt,
  key,
  type BattleEvent,
  type BattleState,
  type SkillSlot,
  type StepResult,
} from "../game/core/battle";
import type { Dir, Pos } from "../game/core/types";
import { battleSfx, haptic, sfx, stopBattleSfx } from "../ui/feedback";
import { finishBattle, persistBattle, type BattleReport } from "./meta";

export interface FxItem {
  seq: number;
  /** Quando o efeito começa (performance.now). */
  at: number;
  event: BattleEvent;
}

export type Mode = "idle" | "target" | "confirm";

/** Mira por arrasto em andamento. */
export interface Aim {
  /** Casa do herói, de onde a mira sai. */
  from: Pos;
  /** Onde está o dedo, em casas (contínuo; pode estar fora do tabuleiro). */
  point: { x: number; y: number };
  /** Direção apontada (só nas habilidades de direção; `null` na zona morta). */
  dir: Dir | null;
  /** O alvo que soltar vai escolher, ou `null` (sem alvo: soltar desiste). */
  target: Pos | null;
  /** Este é o último passo: soltar dispara. */
  final: boolean;
}

interface BattleStore {
  state: BattleState | null;
  selectedId: string | null;
  mode: Mode;
  slot: SkillSlot;
  picks: Pos[];
  preview: StepResult | null;
  undo: BattleState[];
  busy: boolean;
  fx: FxItem[];
  /** Casa sob a peça arrastada. */
  hovered: Pos | null;
  dragId: string | null;
  inspectId: string | null;
  aim: Aim | null;
  outcome: BattleReport | null;
  /** Fim de luta já tratado (evita repetir recompensas). */
  finished: boolean;
}

export const useBattle = create<BattleStore>(() => ({
  state: null,
  selectedId: null,
  mode: "idle",
  slot: "skill",
  picks: [],
  preview: null,
  undo: [],
  busy: false,
  fx: [],
  hovered: null,
  dragId: null,
  inspectId: null,
  aim: null,
  outcome: null,
  finished: false,
}));

const set = useBattle.setState;
const get = useBattle.getState;

/** Posição da peça arrastada, lida a cada quadro pelo 3D (fora do React para não re-renderizar). */
export const dragPointer = { x: 0, z: 0 };

let seq = 0;
let session = 0;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ritmo de cada tipo de evento: quanto o próximo espera para começar. */
function gap(event: BattleEvent): number {
  switch (event.t) {
    case "move":
      return 110 * Math.max(1, event.path.length - 1);
    case "attack":
      // Os golpes do Eclipse têm um respiro a mais, para dar tempo de ler o efeito (o Meteoro voa).
      return event.style === "dark" ? 240 : 170;
    case "beam":
      return 70;
    case "push":
    case "bump":
    case "teleport":
      return 140;
    case "rotate":
      return 320;
    case "ult":
    case "supernova":
      return 520;
    case "collapse":
      return 380;
    case "awaken":
      return 0;
    case "bossPhase":
    case "spawn":
      return 260;
    case "intent":
    case "phase":
      return 0;
    default:
      return 70;
  }
}

/** Agenda os eventos na linha do tempo e devolve quanto tudo dura. */
function pushFx(events: BattleEvent[]): number {
  const now = performance.now();
  let t = 0;
  const items: FxItem[] = [];
  for (const event of events) {
    items.push({ seq: ++seq, at: now + t, event });
    t += gap(event);
  }
  const keep = get().fx.filter((item) => item.at > now - 2500);
  set({ fx: [...keep, ...items] });
  // Cada som no instante em que a animação dele começa.
  battleSfx(items);
  const ult = items.find(
    (i) => i.event.t === "ult" || i.event.t === "supernova",
  );
  if (ult) haptic("heavy");
  const hit = items.find((i) => i.event.t === "damage");
  if (hit) setTimeout(() => haptic("hit"), Math.max(0, hit.at - now));
  return t;
}

/**
 * O próximo herói que ainda pode agir, na ordem da formação, a partir de `after` (para o turno já
 * abrir com alguém na mão e passar para o seguinte depois de cada ação).
 */
function nextReady(
  state: BattleState,
  after: string | null = null,
): string | null {
  if (state.phase !== "player") return null;
  const team = state.units.filter((u) => u.side === "hero");
  const start = after ? team.findIndex((u) => u.id === after) + 1 : 0;
  for (let k = 0; k < team.length; k++) {
    const u = team[(start + k) % team.length]!;
    if (u.hp > 0 && !u.acted) return u.id;
  }
  return null;
}

// ------------------------------------------------------------------ ciclo de vida

export function loadBattle(state: BattleState): void {
  session++;
  set({
    state,
    selectedId: null,
    mode: "idle",
    picks: [],
    preview: null,
    undo: [],
    busy: false,
    fx: [],
    hovered: null,
    dragId: null,
    inspectId: null,
    aim: null,
    outcome: null,
    finished: false,
  });
  if (state.phase === "enemy") void runEnemyPhase(session);
  else set({ selectedId: nextReady(state) });
}

function commit(result: StepResult, opts: { keepUndo?: boolean } = {}): number {
  const duration = pushFx(result.events);
  set((s) => ({ state: result.state, undo: opts.keepUndo ? s.undo : [] }));
  if (result.state.phase === "player") persistBattle(result.state);
  checkEnd(duration);
  return duration;
}

function checkEnd(delay: number): void {
  const { state, finished } = get();
  if (!state || finished || (state.phase !== "won" && state.phase !== "lost"))
    return;
  set({
    finished: true,
    busy: true,
    selectedId: null,
    mode: "idle",
    preview: null,
  });
  const current = session;
  void wait(delay + 700).then(() => {
    if (current !== session) return;
    const outcome = finishBattle(state);
    sfx(outcome.won ? "victory" : "defeat");
    haptic(outcome.won ? 5 : "heavy");
    set({ outcome, busy: false });
  });
}

// ------------------------------------------------------------------ ações do jogador

export function select(id: string | null): void {
  const { state } = get();
  if (id && state && !byId(state, id)) return;
  aimBase = null;
  set({
    selectedId: id,
    mode: "idle",
    picks: [],
    preview: null,
    inspectId: null,
    aim: null,
  });
  if (id) {
    sfx("select");
    haptic("select");
  }
}

export function moveSelected(to: Pos): boolean {
  const { state, selectedId, busy } = get();
  if (!state || !selectedId || busy) return false;
  if (!moveOptions(state, selectedId).has(key(to))) return false;
  const before = state;
  commit(applyCommand(state, { type: "move", unitId: selectedId, to }), {
    keepUndo: true,
  });
  set((s) => ({ undo: [...s.undo, before] }));
  return true;
}

/** Duas Naturezas (Capricórnio): troca de forma sem gastar a ação; dá para desfazer como um passo. */
export function transformSelected(): void {
  const { state, selectedId, busy } = get();
  if (!state || !selectedId || busy || !canTransform(state, selectedId)) return;
  const before = state;
  set({ mode: "idle", picks: [], preview: null });
  commit(applyCommand(state, { type: "transform", unitId: selectedId }), { keepUndo: true });
  set((s) => ({ undo: [...s.undo, before] }));
  sfx("select");
  haptic("select");
}

export function beginSkill(slot: SkillSlot): void {
  const { state, selectedId, busy } = get();
  if (!state || !selectedId || busy) return;
  const targets = skillTargets(state, selectedId, slot);
  if (targets.length === 0) return;
  set({ mode: "target", slot, picks: [], preview: null });
  sfx("select");
  // Um único alvo possível numa habilidade de um passo (as Asas do Cisne): já mostra a prévia.
  const unit = byId(state, selectedId)!;
  if (targets.length === 1 && skillLogic(unit, slot)?.steps === 1)
    pick(targets[0]!);
}

function pick(p: Pos): void {
  const { state, selectedId, slot, mode, picks } = get();
  if (!state || !selectedId) return;
  const unit = byId(state, selectedId)!;
  const steps = skillLogic(unit, slot)?.steps ?? 1;
  const base = mode === "confirm" ? picks.slice(0, -1) : picks;
  const options = skillTargets(state, selectedId, slot, base);
  if (!options.some((o) => same(o, p))) {
    sfx("error");
    return;
  }
  const next = [...base, p];
  haptic("select");
  if (next.length < steps) {
    set({ picks: next, mode: "target", preview: null });
    sfx("select");
    return;
  }
  set({
    picks: next,
    mode: "confirm",
    preview: applyCommand(state, {
      type: "skill",
      unitId: selectedId,
      slot,
      picks: next,
    }),
  });
}

export function confirmSkill(): void {
  const { state, selectedId, slot, picks, mode, busy } = get();
  if (!state || !selectedId || mode !== "confirm" || busy) return;
  const result = applyCommand(state, {
    type: "skill",
    unitId: selectedId,
    slot,
    picks,
  });
  set({ mode: "idle", picks: [], preview: null, busy: true });
  const duration = commit(result);
  void wait(duration).then(() => {
    if (!get().finished) set({ busy: false });
  });
  // O Órion pode ter recuperado a ação; senão, a seleção passa para o próximo herói pronto.
  const after = byId(result.state, selectedId);
  if (!get().finished && (!after || after.acted))
    set({ selectedId: nextReady(result.state, selectedId) });
}

export function cancelSkill(): void {
  aimBase = null;
  set({ mode: "idle", picks: [], preview: null, aim: null });
}

// ------------------------------------------------------------------ mira por arrasto

/** Como estava a mira antes do arrasto, para desistir sem perder as escolhas anteriores. */
let aimBase: { mode: Mode; picks: Pos[]; preview: StepResult | null } | null =
  null;

/** Escolhas já fechadas (sem a do passo que está sendo mirado). */
const settledPicks = (mode: Mode, picks: Pos[]) =>
  mode === "confirm" ? picks.slice(0, -1) : picks;

/** Começa a mirar arrastando. A habilidade precisa estar armada (`beginSkill`). */
export function startAim(): boolean {
  const { state, selectedId, mode, picks, preview, busy } = get();
  if (
    !state ||
    !selectedId ||
    busy ||
    (mode !== "target" && mode !== "confirm")
  )
    return false;
  const unit = byId(state, selectedId);
  if (!unit) return false;
  aimBase = { mode, picks, preview };
  const from = { x: unit.x, y: unit.y };
  set({ aim: { from, point: from, dir: null, target: null, final: false } });
  return true;
}

/** O dedo andou: encaixa a direção (ou a casa) e atualiza a prévia ao vivo. */
export function updateAim(point: { x: number; y: number }): void {
  const { state, selectedId, slot, aim } = get();
  if (!state || !selectedId || !aim || !aimBase) return;
  const unit = byId(state, selectedId)!;
  const logic = skillLogic(unit, slot);
  if (!logic) return;
  const base = settledPicks(aimBase.mode, aimBase.picks);
  const final = base.length + 1 === logic.steps;
  let dir: Dir | null = null;
  let target: Pos | null = null;
  if (logic.aim === "dir") {
    dir = snapDir(aim.from, point);
    target =
      dir === null ? null : aimTarget(state, selectedId, slot, dir, base);
  } else {
    target = nearestTarget(skillTargets(state, selectedId, slot, base), point);
  }
  const changed = !(target && aim.target
    ? same(target, aim.target)
    : target === aim.target);
  set({ aim: { ...aim, point, dir, target, final } });
  if (!changed) return;
  if (target) haptic("select");
  set({
    mode: "target",
    picks: base,
    preview:
      target && final
        ? applyCommand(state, {
            type: "skill",
            unitId: selectedId,
            slot,
            picks: [...base, target],
          })
        : null,
  });
}

/** Soltou: com alvo, fecha o passo (e dispara no último); sem alvo, volta a como estava. */
export function endAim(): void {
  const { state, selectedId, slot, aim, busy } = get();
  const before = aimBase;
  aimBase = null;
  set({ aim: null });
  if (!state || !selectedId || !aim || !before || busy) return;
  const base = settledPicks(before.mode, before.picks);
  if (!aim.target) {
    set({ mode: before.mode, picks: before.picks, preview: before.preview });
    return;
  }
  const picks = [...base, aim.target];
  if (!aim.final) {
    set({ mode: "target", picks, preview: null });
    sfx("select");
    return;
  }
  set({
    mode: "confirm",
    picks,
    preview: applyCommand(state, {
      type: "skill",
      unitId: selectedId,
      slot,
      picks,
    }),
  });
  confirmSkill();
}

export function cancelAim(): void {
  const before = aimBase;
  aimBase = null;
  if (before)
    set({ mode: before.mode, picks: before.picks, preview: before.preview });
  set({ aim: null });
}

export function undoMove(): void {
  const { undo, busy } = get();
  const previous = undo[undo.length - 1];
  if (!previous || busy) return;
  set({
    state: previous,
    undo: undo.slice(0, -1),
    mode: "idle",
    picks: [],
    preview: null,
    fx: [],
  });
  persistBattle(previous);
  sfx("tap");
}

export function endTurn(): void {
  const { state, busy } = get();
  if (!state || state.phase !== "player" || busy) return;
  set({ selectedId: null, mode: "idle", picks: [], preview: null, undo: [] });
  // Encerrar o turno já é jogar: a luta fica salva mesmo que o app feche na vez dos inimigos.
  persistBattle(state);
  commit(applyCommand(state, { type: "endTurn" }));
  void runEnemyPhase(session);
}

/** A fase inimiga anda um ataque por vez, com pausa para cada um ser lido. */
async function runEnemyPhase(current: number): Promise<void> {
  set({ busy: true });
  let state = get().state;
  // Espera o aviso "Vez do Eclipse" sair da frente do tabuleiro.
  await wait(720);
  while (state && state.phase === "enemy") {
    if (current !== session) return;
    const result = advanceEnemyPhase(state);
    const duration = commit(result);
    state = result.state;
    await wait(duration + 260);
  }
  if (current === session && !get().finished)
    set({ busy: false, selectedId: state ? nextReady(state) : null });
}

/** Toque numa casa: seleciona, move, mira ou confirma, conforme o modo. */
export function tapCell(p: Pos): void {
  const { state, mode, selectedId, picks, busy } = get();
  if (!state) return;
  const unit = unitAt(state, p);
  if (busy || state.phase !== "player") {
    if (unit) set({ inspectId: unit.id });
    return;
  }
  if (mode === "target" || mode === "confirm") {
    const last = picks[picks.length - 1];
    if (mode === "confirm" && last && same(last, p)) return confirmSkill();
    return pick(p);
  }
  // O Dragão selecionado também anda para as casas do próprio corpo (o corpo vai para trás dele).
  if (unit && unit.id === selectedId && !same(unit, p) && moveSelected(p)) return;
  if (unit && unit.side === "hero") return select(unit.id);
  if (selectedId && moveSelected(p)) return;
  if (unit) return select(unit.id);
  select(null);
}

export function inspect(id: string | null): void {
  set({ inspectId: id });
}

export function setDrag(id: string | null, hovered: Pos | null = null): void {
  const current = get();
  if (
    current.dragId === id &&
    ((hovered === null && current.hovered === null) ||
      (hovered && current.hovered && same(hovered, current.hovered)))
  )
    return;
  set({ dragId: id, hovered });
}

export function leaveBattle(): void {
  session++;
  stopBattleSfx();
  aimBase = null;
  set({
    state: null,
    outcome: null,
    finished: false,
    busy: false,
    fx: [],
    aim: null,
  });
}
