import { create } from "zustand";
import {
  advanceEnemyPhase,
  aimTarget,
  applyCommand,
  byId,
  canTransform,
  intentCells,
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
  type Command,
} from "../game/core/battle";
import type { Dir, Pos } from "../game/core/types";
import { boardBridge } from "../game/render/boardBridge";
import { ULT_LEAP_MS, ULT_WINDUP_MS } from "../game/render/vfx/bridge";
import { threatOn } from "../ui/battleInfo";
import { battleSfx, haptic, sfx, stopBattleSfx } from "../ui/feedback";
import { battleNow, battleRate, battleWait, clearSlow, HURRY_RATE, realTimeOf, setBattleRate, slowWindow } from "./battleClock";
import { finishBattle, persistBattle, updateSettings, useMeta, type BattleReport } from "./meta";
import { controls, isHostile, isMine } from "../game/render/viewer";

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

/**
 * A luta online (Duelo, cooperativo, Desafio Espelhado): quem decide como cada comando vale, o que é
 * "encerrar", o desfazer e o fim. Sem driver, a luta é a do PvE, como sempre. A partida online
 * (`src/online/live.ts`) instala o driver antes de `loadBattle` e o tira ao sair.
 */
export interface BattleDriver {
  /** Aplica um comando do jogador (nas casas da vista) e devolve o passo, na vista. Lança se não vale. */
  command?(cmd: Command): StepResult;
  /** O botão de encerrar (Duelo: concluir ou passar; cooperativo: pronto). `null`: nada a fazer. */
  endTurn?(): StepResult | null;
  /** Desfaz pelo motor (o Duelo volta ao começo da ativação). Sem isto, o desfazer é local. */
  undo?(): StepResult | null;
  /** Grava a luta no save (só o PvE grava). */
  persist: boolean;
  /** A luta acabou no motor: o driver mostra o resultado (no lugar de `finishBattle`). */
  finish?(state: BattleState): void;
  /** A animação da vez do Eclipse acabou (o cooperativo aplica o que chegou nesse meio tempo). */
  settled?(): void;
}

/** O que a interface da luta mostra de diferente no online (reativo, na loja). */
export interface OnlineHud {
  /** Rótulo pequeno na barra de cima ("Duelo", "Expedição a dois"). */
  title: string;
  /** "Turno" ou "Rodada". */
  turnWord: string;
  /** O botão de encerrar: texto, se vale agora e se é a hora certa (dourado). `null`: some. */
  end: { label: string; enabled: boolean; gold: boolean } | null;
  /** A frase do painel sem ninguém na mão ("Vez do adversário"). */
  idle: string;
  /** O botão de sair da pausa. */
  leave: { label: string; run(): void };
  /** O desfazer é local (movimentos) ou não existe. */
  undo: boolean;
  /** A luta é a do PvE (Desafio Espelhado): o encerrar e o painel são os de sempre. */
  pve?: boolean;
}

interface BattleStore {
  state: BattleState | null;
  /** A luta é online: a interface troca os rótulos e o fluxo de saída. */
  online: OnlineHud | null;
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
  online: null,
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
let driver: BattleDriver | null = null;

/** Instala (ou tira) o driver da luta online e o que a interface mostra dele. */
export function setDriver(next: BattleDriver | null, hud: OnlineHud | null = null): void {
  driver = next;
  set({ online: next ? hud : null });
}

/** Atualiza o que a interface mostra da luta online (a vez mudou, o parceiro ficou pronto...). */
export function setOnlineHud(hud: OnlineHud): void {
  if (driver) set({ online: hud });
}

/** Comando do jogador: pelo driver no online, direto no motor no PvE. */
function run(state: BattleState, cmd: Command): StepResult | null {
  if (!driver?.command) return applyCommand(state, cmd);
  try {
    return driver.command(cmd);
  } catch {
    sfx("error");
    return null;
  }
}

const persist = (state: BattleState) => {
  if (!driver || driver.persist) persistBattle(state);
};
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
      // A preparação: cut-in, a constelação no céu e a energia sendo sugada até o golpe sair.
      return ULT_WINDUP_MS;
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

/**
 * A pausa do impacto (hit-stop): no primeiro golpe da ultimate o relógio quase para por um instante,
 * e o clarão, o soco da câmera e o recuo seguram junto. `span` em ms da batalha; `rate` relativo ao
 * ritmo de agora (com a luta acelerada a pausa encurta junto).
 */
const HIT_STOP = { span: 12, rate: 0.1 };

/** Marca a pausa no primeiro dano da ultimate desta leva; devolve esse golpe (ou `null`). */
function markHitStop(items: FxItem[]): FxItem | null {
  const ult = items.findIndex((i) => i.event.t === "ult");
  if (ult < 0) return null;
  const hit = items.slice(ult + 1).find((i) => i.event.t === "damage" && i.event.amount > 0);
  if (!hit) return null;
  slowWindow(hit.at, hit.at + HIT_STOP.span, battleRate() * HIT_STOP.rate);
  return hit;
}

/** O golpe final: o relógio anda devagar em volta da queda do último inimigo (ms da batalha). */
const FINALE = { before: 200, after: 320, rate: 0.35 };

/**
 * Câmera lenta e close no golpe que vence a luta: marca a janela lenta no relógio (antes de agendar
 * os sons, para eles caírem junto) e o close da câmera em quem caiu por último. Devolve a hora em
 * que a câmera terminou de voltar (o resultado só abre depois), ou 0 sem inimigo caindo.
 */
function markFinale(items: FxItem[], state: BattleState): number {
  const last = [...items].reverse().find((i) => i.event.t === "death" && isHostile(byId(state, i.event.id)));
  if (!last || last.event.t !== "death") return 0;
  const u = byId(state, last.event.id);
  if (!u) return 0;
  slowWindow(last.at - FINALE.before, last.at + FINALE.after, FINALE.rate);
  const cue = {
    at: last.at - FINALE.before,
    rise: 200,
    hold: FINALE.before + FINALE.after - 80,
    fall: 420,
    x: u.x,
    y: u.y,
    size: u.size,
    zoom: 1.4,
    pull: 0.6,
  };
  boardBridge.cues = [cue];
  return cue.at + cue.rise + cue.hold + cue.fall;
}

/**
 * Agenda os eventos na linha do tempo (no relógio da batalha) e devolve quanto tudo dura. `won`: o
 * estado de um passo que venceu a luta (o golpe final ganha câmera lenta).
 */
function pushFx(events: BattleEvent[], won: BattleState | null = null): number {
  const now = battleNow();
  let t = 0;
  const items: FxItem[] = [];
  let inUlt = false;
  for (const event of events) {
    items.push({ seq: ++seq, at: now + t, event });
    if (event.t === "ult") inUlt = true;
    // O salto da ultimate voa em arco: o golpe espera ele pousar.
    t += inUlt && event.t === "teleport" ? ULT_LEAP_MS + 20 : gap(event);
  }
  // A pausa do impacto antes do golpe final: se a ultimate vence a luta, a câmera lenta dele manda.
  const ultHit = markHitStop(items);
  // O golpe final segura o fim da luta até a câmera voltar.
  if (won) t = Math.max(t, markFinale(items, won) - now);
  const keep = get().fx.filter((item) => item.at > now - 2500);
  set({ fx: [...keep, ...items] });
  // Cada som no instante em que a animação dele começa (na hora da página, no ritmo de agora).
  battleSfx(
    items.map((i) => ({ ...i, at: realTimeOf(i.at) })),
    battleRate(),
  );
  const ult = items.find(
    (i) => i.event.t === "ult" || i.event.t === "supernova",
  );
  if (ult) haptic("heavy");
  const hit = ultHit ?? items.find((i) => i.event.t === "damage");
  if (hit) setTimeout(() => haptic(ultHit ? "heavy" : "hit"), Math.max(0, realTimeOf(hit.at) - performance.now()));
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
  const team = state.units.filter((u) => controls(u));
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
  queued = null;
  setBattleRate(1);
  clearSlow();
  boardBridge.cues = [];
  boardBridge.follow?.(null);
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
  const won = result.state.phase === "won" && !get().finished;
  const duration = pushFx(result.events, won ? result.state : null);
  set((s) => ({ state: result.state, undo: opts.keepUndo ? s.undo : [] }));
  if (result.state.phase === "player") persist(result.state);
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
  void battleWait(delay)
    .then(() => wait(700))
    .then(() => {
    if (current !== session) return;
    setBattleRate(1);
    clearSlow();
    if (driver) {
      set({ busy: false });
      driver.finish?.(state);
      return;
    }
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
  queued = null;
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
  if (!controls(byId(state, selectedId))) return false;
  if (!moveOptions(state, selectedId).has(key(to))) return false;
  const before = state;
  const result = run(state, { type: "move", unitId: selectedId, to });
  if (!result) return false;
  commit(result, { keepUndo: true });
  // No online, o desfazer é do motor (Duelo) ou não existe (cooperativo): o `before` só acende o botão.
  if (!driver || driver.undo) set((s) => ({ undo: [...s.undo, before] }));
  return true;
}

/** Duas Naturezas (Capricórnio): troca de forma sem gastar a ação; dá para desfazer como um passo. */
export function transformSelected(): void {
  const { state, selectedId, busy } = get();
  if (!state || !selectedId || busy || !controls(byId(state, selectedId)) || !canTransform(state, selectedId)) return;
  const before = state;
  set({ mode: "idle", picks: [], preview: null });
  const result = run(state, { type: "transform", unitId: selectedId });
  if (!result) return;
  commit(result, { keepUndo: true });
  if (!driver || driver.undo) set((s) => ({ undo: [...s.undo, before] }));
  sfx("select");
  haptic("select");
}

/** Escolhe o herói pronto seguinte (ou nenhum): o "voltar" de quem estava olhando um inimigo. */
export function focusReady(): void {
  const { state } = get();
  select(state ? nextReady(state) : null);
}

/**
 * Habilidade tocada durante a animação da anterior: arma assim que a animação acaba, em vez de
 * ignorar o toque (o jogador já escolheu o próximo herói e não precisa esperar para mirar).
 */
let queued: SkillSlot | null = null;

/** Quando a prévia apareceu: um segundo toque colado no primeiro não dispara sem ela ser vista. */
let previewAt = 0;
const PREVIEW_GUARD_MS = 260;

/** A prévia já está na tela tempo bastante para o toque seguinte ser uma decisão. */
export const previewSeen = (): boolean => performance.now() - previewAt >= PREVIEW_GUARD_MS;

/**
 * Pontua o resultado de uma ação para o alvo padrão: dano e abates no Eclipse, cura e escudo nos
 * heróis, e quanto do ataque inimigo deixa de cair neles (empurrar ou girar para errar conta).
 */
function score(before: BattleState, after: BattleState): number {
  let total = 0;
  for (const b of before.units) {
    if (b.hp <= 0) continue;
    const a = after.units.find((u) => u.id === b.id);
    const hp = a ? Math.max(0, a.hp) : 0;
    const mine = isMine(b);
    if (isHostile(b)) {
      total += Math.max(0, b.hp - hp) + Math.max(0, b.shield - (a?.shield ?? 0)) * 0.5;
      if (hp <= 0) total += 4;
    } else if (mine) {
      total += Math.max(0, hp - b.hp) * 0.9 - Math.max(0, b.hp - hp) * 1.5;
      total += Math.max(0, (a?.shield ?? 0) - b.shield) * 0.6;
      total += threatOn(before, b.id) - (a && hp > 0 ? threatOn(after, b.id) : 0);
      if (hp <= 0) total -= 6;
    }
  }
  return total;
}

/** O alvo que a mira escolhe sozinha: o de melhor resultado (empate: o mais perto do herói). */
function bestTarget(state: BattleState, unitId: string, slot: SkillSlot, targets: Pos[]): Pos {
  const unit = byId(state, unitId)!;
  let best = targets[0]!;
  let bestScore = -Infinity;
  let bestDistance = Infinity;
  for (const t of targets) {
    let value: number;
    try {
      value = score(state, applyCommand(state, { type: "skill", unitId, slot, picks: [t] }).state);
    } catch {
      continue;
    }
    const distance = Math.abs(t.x - unit.x) + Math.abs(t.y - unit.y);
    if (value > bestScore + 1e-6 || (Math.abs(value - bestScore) <= 1e-6 && distance < bestDistance)) {
      best = t;
      bestScore = value;
      bestDistance = distance;
    }
  }
  return best;
}

export function beginSkill(slot: SkillSlot): void {
  const { state, selectedId, busy, finished } = get();
  if (!state || !selectedId || finished) return;
  if (busy) {
    // Ainda animando a ação anterior: guarda o toque e arma quando terminar.
    if (state.phase === "player") queued = slot;
    return;
  }
  queued = null;
  if (!controls(byId(state, selectedId))) return;
  const targets = skillTargets(state, selectedId, slot);
  if (targets.length === 0) return;
  set({ mode: "target", slot, picks: [], preview: null });
  sfx("select");
  // Habilidade de um passo: a mira já abre no melhor alvo, com a prévia. Um toque a mais usa;
  // tocar noutra casa dourada troca o alvo.
  const unit = byId(state, selectedId)!;
  if (skillLogic(unit, slot)?.steps === 1) pick(bestTarget(state, selectedId, slot, targets));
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
  previewAt = performance.now();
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
  const result = run(state, {
    type: "skill",
    unitId: selectedId,
    slot,
    picks,
  });
  if (!result) return cancelSkill();
  set({ mode: "idle", picks: [], preview: null, busy: true });
  queued = null;
  const current = session;
  const duration = commit(result);
  void battleWait(duration).then(() => {
    if (current !== session || get().finished) return;
    set({ busy: false });
    // A habilidade tocada durante a animação arma agora, no herói que estiver escolhido.
    const slot = queued;
    queued = null;
    if (slot) beginSkill(slot);
  });
  // O Órion pode ter recuperado a ação; senão, a seleção passa para o próximo herói pronto.
  const after = byId(result.state, selectedId);
  if (!get().finished && (!after || after.acted))
    set({ selectedId: nextReady(result.state, selectedId) });
}

export function cancelSkill(): void {
  aimBase = null;
  queued = null;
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
  if (driver?.undo) {
    let result: StepResult | null = null;
    try {
      result = driver.undo();
    } catch {
      result = null;
    }
    set({ undo: [], mode: "idle", picks: [], preview: null });
    if (!result) return sfx("error");
    set({ state: result.state, fx: [] });
    sfx("tap");
    return;
  }
  set({
    state: previous,
    undo: undo.slice(0, -1),
    mode: "idle",
    picks: [],
    preview: null,
    fx: [],
  });
  persist(previous);
  sfx("tap");
}

export function endTurn(): void {
  const { state, busy } = get();
  if (!state || state.phase !== "player" || busy) return;
  queued = null;
  if (driver?.endTurn) {
    let result: StepResult | null = null;
    try {
      result = driver.endTurn();
    } catch {
      result = null;
    }
    if (!result) return sfx("error");
    set({ selectedId: null, mode: "idle", picks: [], preview: null, undo: [] });
    commit(result);
    if (result.state.phase === "enemy") void runEnemyPhase(session);
    else set({ selectedId: nextReady(result.state) });
    return;
  }
  set({ selectedId: null, mode: "idle", picks: [], preview: null, undo: [] });
  // Encerrar o turno já é jogar: a luta fica salva mesmo que o app feche na vez dos inimigos.
  persist(state);
  commit(applyCommand(state, { type: "endTurn" }));
  void runEnemyPhase(session);
}

/** A velocidade escolhida para a vez do Eclipse (1×, 2× ou 3×). */
const enemySpeed = (): number => useMeta.getState().save.settings.battleSpeed;

/** Quem ataca agora na vez do Eclipse: as casas da peça e as do golpe (para a câmera ir até lá). */
function actingCells(state: BattleState): Pos[] | null {
  for (let i = state.enemyCursor; i < state.intents.length; i++) {
    const intent = state.intents[i]!;
    const u = byId(state, intent.unitId);
    if (!u || u.hp <= 0) continue;
    const own: Pos[] = [];
    for (let dx = 0; dx < u.size; dx++) for (let dy = 0; dy < u.size; dy++) own.push({ x: u.x + dx, y: u.y + dy });
    return [...own, ...intentCells(state, intent)];
  }
  return null;
}

/** Quanto a câmera leva para chegar em quem ataca, antes do golpe sair (ms da batalha). */
const FOLLOW_LEAD = 240;

/**
 * A fase inimiga anda um ataque por vez, com pausa para cada um ser lido, no ritmo escolhido (o
 * relógio da batalha corre 1×, 2× ou 3×). Um toque no campo apressa o ataque em curso.
 */
async function runEnemyPhase(current: number): Promise<void> {
  set({ busy: true });
  let state = get().state;
  // Espera o aviso "Vez do Eclipse" sair da frente do tabuleiro (ele também encurta com a velocidade).
  await wait(720 / enemySpeed());
  while (state && state.phase === "enemy") {
    if (current !== session) return;
    setBattleRate(enemySpeed());
    // Com zoom, a vista vai até quem ataca (e o que ele acerta) antes do golpe sair.
    if (boardBridge.follow?.(actingCells(state))) {
      await battleWait(FOLLOW_LEAD);
      if (current !== session) return;
    }
    const result = advanceEnemyPhase(state);
    const duration = commit(result);
    state = result.state;
    await battleWait(duration + 260);
  }
  if (current !== session) return;
  boardBridge.follow?.(null);
  if (!get().finished) {
    setBattleRate(1);
    set({ busy: false, selectedId: state ? nextReady(state) : null });
  }
  driver?.settled?.();
}

/** Quanto falta, no ritmo da luta, para a fila de animações terminar (0: nada animando). */
export function fxPending(): number {
  const now = battleNow();
  return get().fx.reduce((left, item) => Math.max(left, item.at + gap(item.event) - now), 0);
}

/** A vez do Eclipse está sendo animada (o cooperativo segura o que chega até ela acabar). */
export const animatingEnemy = (): boolean => get().state?.phase === "enemy" && !get().finished;

/**
 * Um passo que veio de fora (o adversário, o parceiro, o servidor): anima e segue. A seleção e a
 * mira do jogador ficam, se ainda valem.
 */
export function applyRemote(result: StepResult): void {
  if (!get().state) return;
  const { selectedId, mode, slot, picks } = get();
  commit(result, { keepUndo: true });
  const next = result.state;
  const still = selectedId ? byId(next, selectedId) : undefined;
  if (!still || still.hp <= 0 || (controls(still) === false && isMine(still))) {
    aimBase = null;
    set({ selectedId: nextReady(next), mode: "idle", picks: [], preview: null, aim: null });
  } else if (mode === "confirm" && selectedId) {
    // A prévia era do tabuleiro de antes: refaz no de agora, ou desiste da mira.
    try {
      set({ preview: applyCommand(next, { type: "skill", unitId: selectedId, slot, picks }) });
    } catch {
      set({ mode: "idle", picks: [], preview: null });
    }
  }
  if (next.phase === "enemy" && !get().busy && !get().finished) void runEnemyPhase(session);
  else if (!get().selectedId && next.phase === "player") set({ selectedId: nextReady(next) });
}

/** Troca a luta sem animar (o app refez a partida do canal, depois de um desencontro). */
export function replaceBattle(state: BattleState): void {
  if (!get().state) return;
  aimBase = null;
  queued = null;
  set({ state, undo: [], mode: "idle", picks: [], preview: null, aim: null, selectedId: nextReady(state) });
}

/** Toque no campo durante a vez do Eclipse: o ataque em curso anda bem mais rápido. */
export function hurryEnemy(): void {
  if (get().state?.phase !== "enemy" || get().finished) return;
  if (battleRate() < HURRY_RATE) setBattleRate(HURRY_RATE);
}

/** Troca (e guarda) a velocidade da vez do Eclipse; já vale para o ataque em curso. */
export function setEnemySpeed(speed: 1 | 2 | 3): void {
  updateSettings({ battleSpeed: speed });
  if (get().state?.phase === "enemy" && !get().finished && battleRate() < HURRY_RATE) setBattleRate(speed);
}

/** A casa é alvo do passo que está sendo mirado agora? */
function isTarget(p: Pos): boolean {
  const { state, selectedId, slot, mode, picks } = get();
  if (!state || !selectedId) return false;
  return skillTargets(state, selectedId, slot, settledPicks(mode, picks)).some((o) => same(o, p));
}

/**
 * Toque numa casa: seleciona, move, mira ou confirma, conforme o modo. A ficha de uma peça só abre
 * no toque longo (ou no ⓘ do painel): um toque nunca tira o jogador da jogada.
 */
export function tapCell(p: Pos): void {
  const { state, mode, selectedId, picks, busy } = get();
  if (!state) return;
  const unit = unitAt(state, p);
  if (busy || state.phase !== "player") {
    // Ainda animando: tocar num herói já o deixa escolhido para quando a animação acabar.
    if (state.phase === "player" && !get().finished && unit && controls(unit) && unit.hp > 0 && unit.id !== selectedId) select(unit.id);
    return;
  }
  if (mode === "target" || mode === "confirm") {
    const last = picks[picks.length - 1];
    if (mode === "confirm" && last && same(last, p)) {
      if (previewSeen()) confirmSkill();
      return;
    }
    if (isTarget(p)) return pick(p);
    // Fora dos alvos: no meio de uma mira de vários passos, só avisa; senão desiste (ou troca de herói).
    if (mode === "target" && picks.length > 0) return sfx("error");
    if (unit && controls(unit) && unit.id !== selectedId) return select(unit.id);
    sfx("back");
    return cancelSkill();
  }
  // O Dragão selecionado também anda para as casas do próprio corpo (o corpo vai para trás dele).
  if (unit && unit.id === selectedId && !same(unit, p) && moveSelected(p)) return;
  if (unit && controls(unit)) return select(unit.id);
  if (selectedId && moveSelected(p)) return;
  // Inimigo ao alcance da habilidade do herói escolhido: toque arma e mostra a prévia nele; o
  // segundo toque usa. Fora do alcance, o toque mostra o inimigo no painel.
  if (isHostile(unit) && selectedId && aimAt("skill", p)) return;
  if (unit) return select(unit.id);
  select(null);
}

/** Arma `slot` do herói escolhido já mirando em `p`, se `p` for alvo de uma habilidade de um passo. */
function aimAt(slot: SkillSlot, p: Pos): boolean {
  const { state, selectedId } = get();
  if (!state || !selectedId) return false;
  const unit = byId(state, selectedId);
  if (!unit || !controls(unit) || skillLogic(unit, slot)?.steps !== 1) return false;
  if (!skillTargets(state, selectedId, slot).some((o) => same(o, p))) return false;
  set({ mode: "target", slot, picks: [], preview: null });
  pick(p);
  return true;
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
  setBattleRate(1);
  clearSlow();
  boardBridge.cues = [];
  boardBridge.follow?.(null);
  stopBattleSfx();
  aimBase = null;
  queued = null;
  set({
    state: null,
    outcome: null,
    finished: false,
    busy: false,
    fx: [],
    aim: null,
  });
}
