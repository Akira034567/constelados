import { create } from "zustand";
import { pullCost, starterLeft, starterOpen, type BannerSlot, type RevealedPull } from "../game/core/collection";
import type { Rarity } from "../game/core/types";
import { CONSTELLATIONS } from "../game/data/constellations";
import { HEROES, type HeroId } from "../game/data/heroes";
import * as synth from "../ui/audio";
import { haptic, sfx } from "../ui/feedback";
import { isOnline, pull, pullRemote, useMeta } from "./meta";

/**
 * A cinemática do Observatório. O sorteio acontece no toque do botão (e já fica salvo); daqui em
 * diante é só a encenação, em fases:
 *
 *   aim     → o jogador arrasta para cima e o telescópio sobe, apontando para o céu;
 *   shoot   → o presságio: estrelas cadentes na cor da maior raridade (com os segredos de cada uma);
 *   reveal  → para cada herói da fila: a constelação se desenha, vira um feixe de luz, o herói
 *             desce dentro dele e pousa; depois, a carta com o nome;
 *   summary → o resultado de todas as puxadas.
 *
 * A linha do tempo de cada fase sai de funções puras (`omenTimeline`, `revealTimeline`), lidas pela
 * cena 3D, pela interface e pelo som — os três ficam sempre em sincronia, e pular é só mover o
 * relógio. O som é agendado num barramento próprio; pular corta o barramento.
 */

export type SummonPhase = "idle" | "aim" | "shoot" | "reveal" | "summary";

interface SummonStore {
  phase: SummonPhase;
  /** A vaga que o Observatório mostra: o destaque da rotação ou a Estreia. */
  slot: BannerSlot;
  /** O banner da última invocação (o resumo mostra o nome). */
  bannerName: string;
  results: RevealedPull[];
  /** Índices dos resultados que ganham a revelação completa. */
  queue: number[];
  cursor: number;
  /** 0 → 1 enquanto o telescópio sobe. */
  aim: number;
  phaseStartedAt: number;
  /** A estrela cadente da ★5 começa azul e vira ouro no meio do voo. */
  fakeOut: boolean;
  /** Online: o resultado ainda está vindo do servidor (o telescópio já sobe). */
  pending: boolean;
  /** Soltou o telescópio antes do resultado chegar: dispara assim que chegar. */
  launchQueued: boolean;
}

export const useSummon = create<SummonStore>(() => ({
  phase: "idle",
  slot: starterOpen(useMeta.getState().save) ? "starter" : "featured",
  bannerName: "",
  results: [],
  queue: [],
  cursor: 0,
  aim: 0,
  phaseStartedAt: 0,
  fakeOut: false,
  pending: false,
  launchQueued: false,
}));

const set = useSummon.setState;
const get = useSummon.getState;

export function maxRarity(results: RevealedPull[]): Rarity {
  return results.reduce<Rarity>((best, r) => (r.rarity > best ? r.rarity : best), 3);
}

const reducedMotion = () => useMeta.getState().save.settings.reducedMotion;

// ------------------------------------------------------------------ linhas do tempo (segundos)

export interface OmenTimeline {
  /** Quando as estrelas cadentes partem e quanto voam. */
  fly: number;
  flight: number;
  /** ★6: o céu apaga até aqui (silêncio) e só depois as estrelas vêm. */
  blackout: number;
  /** ★5 com troca: quando a estrela azul vira ouro. */
  turn: number;
  /** O clarão em que as estrelas se encontram. */
  burst: number;
  /** Fim do presságio: começa a primeira revelação. */
  end: number;
}

export function omenTimeline(rarity: Rarity, reduced = reducedMotion()): OmenTimeline {
  if (reduced) return { fly: 0, flight: 0.5, blackout: 0, turn: 0.2, burst: 0.55, end: 0.8 };
  switch (rarity) {
    case 6:
      return { fly: 1.25, flight: 0.85, blackout: 1.15, turn: 0, burst: 2.15, end: 3.6 };
    case 5:
      return { fly: 0.15, flight: 1.05, blackout: 0, turn: 0.72, burst: 1.3, end: 2.75 };
    case 4:
      return { fly: 0.25, flight: 1, blackout: 0, turn: 0, burst: 1.3, end: 2.35 };
    default:
      return { fly: 0.2, flight: 0.95, blackout: 0, turn: 0, burst: 1.2, end: 2 };
  }
}

export interface RevealTimeline {
  /** Segredo da constelação (Órion, Escorpião), antes de ela se desenhar. */
  egg: [number, number];
  stars: [number, number];
  lines: [number, number];
  /** A estrela mais famosa pisca com o nome. */
  flare: number;
  /** A constelação vira um ponto e o feixe de luz desce. */
  collapse: [number, number];
  /** O herói desce dentro do feixe. */
  descend: [number, number];
  land: number;
  /** A carta com o nome aparece. */
  card: number;
}

/** Heróis com um segredo próprio na revelação (só ★5+). */
const EGG: Partial<Record<HeroId, number>> = { orion: 1.05, escorpiao: 1.1 };

export function revealTimeline(heroId: HeroId, rarity: Rarity, reduced = reducedMotion()): RevealTimeline {
  if (reduced) return { egg: [0, 0], stars: [0.05, 0.3], lines: [0.3, 0.5], flare: 0.5, collapse: [0.6, 0.7], descend: [0.7, 1], land: 1, card: 1.1 };
  const big = rarity >= 5;
  const egg = big ? (EGG[heroId] ?? 0) : 0;
  const s0 = 0.35 + egg;
  const starTime = Math.min(1.25, 0.45 + CONSTELLATIONS[heroId]!.stars.length * 0.05);
  const s1 = s0 + starTime;
  const l1 = s1 + (big ? 0.8 : 0.6);
  const flare = l1 + 0.05;
  const c0 = flare + (big ? 0.75 : 0.45);
  const c1 = c0 + 0.45;
  const d1 = c1 + (big ? 1.25 : 1);
  return { egg: [0.3, 0.3 + egg], stars: [s0, s1], lines: [s1, l1], flare, collapse: [c0, c1], descend: [c1, d1], land: d1, card: d1 + 0.3 };
}

/** O brilho principal de cada constelação: a mais brilhante com nome, ou a escolhida aqui. */
const SIGNATURE: Partial<Record<string, string>> = { orion: "Betelgeuse", escorpiao: "Antares", cassiopeia: "Shedar" };

export function signatureStar(heroId: HeroId): number {
  const { stars } = CONSTELLATIONS[heroId]!;
  const wanted = SIGNATURE[heroId];
  const named = wanted ? stars.findIndex((s) => s.name === wanted) : -1;
  return named >= 0 ? named : Math.max(0, stars.findIndex((s) => s.name));
}

/** Momento (s) em que a estrela `i` acende na revelação. */
export function starMoment(tl: RevealTimeline, i: number, count: number): number {
  return tl.stars[0] + ((tl.stars[1] - tl.stars[0]) * i) / Math.max(1, count);
}

// ------------------------------------------------------------------ relógio e agenda

/** Só no dev: relógio parado num instante, para ajustar a cena quadro a quadro. */
let frozenAt: number | null = null;

/** Segundos desde o começo da fase atual. */
export const phaseTime = () => frozenAt ?? (performance.now() - get().phaseStartedAt) / 1000;

let audioBus: synth.Bus = { node: null, stop() {} };
let timers: ReturnType<typeof setTimeout>[] = [];

/** Corta o som agendado e os timers da fase que acabou. */
function clearSchedule(): void {
  audioBus.stop();
  audioBus = synth.bus();
  timers.forEach(clearTimeout);
  timers = [];
}

function later(seconds: number, fn: () => void): void {
  timers.push(setTimeout(fn, Math.max(0, seconds * 1000)));
}

/** Acorde de cada raridade (MIDI), do mais simples ao mais cheio. */
const CHORD: Record<Rarity, number[]> = {
  3: [60, 67, 76],
  4: [57, 64, 69, 72, 76],
  5: [62, 69, 74, 78, 81],
  6: [52, 59, 64, 68, 71, 75, 78],
};
/** Tônica da pentatônica das estrelas, por raridade. */
const ROOT: Record<Rarity, number> = { 3: 76, 4: 74, 5: 79, 6: 81 };

// ------------------------------------------------------------------ ações

/** Soma simples dos ids: decide a troca de cor da ★5 igual toda vez para o mesmo resultado. */
function fakeOutFor(results: RevealedPull[]): boolean {
  if (maxRarity(results) !== 5) return false;
  let h = 7;
  for (const r of results) for (const c of r.heroId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 2 === 0;
}

/**
 * Puxa já no toque do botão: o resultado é gravado antes da animação, então fechar o app no meio
 * não refaz o sorteio. A animação só conta o que já aconteceu.
 */
export function startSummon(count: number): boolean {
  if (get().pending) return false;
  // A Estreia acabou (ou nunca abriu nesta conta): a vaga volta para o destaque.
  if (get().slot === "starter" && !starterOpen(useMeta.getState().save)) set({ slot: "featured" });
  if (isOnline()) return startRemoteSummon(count);
  let results: RevealedPull[];
  let bannerName: string;
  try {
    ({ results, banner: { name: bannerName } } = pull(count, get().slot));
  } catch {
    failSummon();
    return false;
  }
  synth.unlockSynth();
  clearSchedule();
  set({ phase: "aim", ...revealPlan(results, count), bannerName, aim: 0, phaseStartedAt: performance.now(), pending: false, launchQueued: false });
  return true;
}

/** Na 1x, revela sempre. Na 10x, só ★5+ e novos ganham o show completo, do menor para o maior. */
function revealPlan(results: RevealedPull[], count: number) {
  const queue = results
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => count === 1 || r.rarity >= 5 || r.kind === "new")
    .sort((a, b) => a.r.rarity - b.r.rarity)
    .map(({ i }) => i);
  return { results, queue, cursor: 0, fakeOut: fakeOutFor(results) };
}

function failSummon(): void {
  sfx("error");
  haptic("hit");
}

/**
 * Online, o sorteio é do servidor: o telescópio já sobe enquanto o resultado vem (a resposta chega bem
 * antes do arrasto acabar). Soltar antes dela só dispara quando ela chega. Falhou: volta ao Observatório.
 */
function startRemoteSummon(count: number): boolean {
  const save = useMeta.getState().save;
  if (save.fragments < pullCost(count) || (get().slot === "starter" && count > starterLeft(save))) {
    failSummon();
    return false;
  }
  synth.unlockSynth();
  clearSchedule();
  set({ phase: "aim", results: [], queue: [], cursor: 0, bannerName: "", aim: 0, phaseStartedAt: performance.now(), fakeOut: false, pending: true, launchQueued: false });
  pullRemote(count, get().slot).then(
    ({ results, banner }) => {
      if (!get().pending) return;
      set({ ...revealPlan(results, count), bannerName: banner.name, pending: false });
      if (get().launchQueued) launch();
    },
    () => {
      set({ phase: "idle", pending: false, launchQueued: false, results: [], queue: [] });
      failSummon();
    },
  );
  return true;
}

/** Troca a vaga mostrada no Observatório. */
export function setSlot(slot: BannerSlot): void {
  set({ slot });
}

/** Dentes do telescópio: um clique a cada sexto do arrasto. */
const NOTCHES = 6;

export function setAim(aim: number): void {
  const next = Math.max(0, Math.min(1, aim));
  const before = Math.floor(get().aim * NOTCHES);
  const after = Math.floor(next * NOTCHES);
  if (after > before && after < NOTCHES) {
    synth.tick(after, { bus: audioBus });
    haptic("tap");
  }
  set({ aim: next });
}

export function launch(): void {
  if (get().phase !== "aim") return;
  if (get().pending) {
    set({ launchQueued: true, aim: 1 });
    return;
  }
  const { results, fakeOut } = get();
  const rarity = maxRarity(results);
  const reduced = reducedMotion();
  const tl = omenTimeline(rarity, reduced);
  clearSchedule();
  set({ phase: "shoot", aim: 1, phaseStartedAt: performance.now() });
  scheduleOmen(rarity, tl, fakeOut, reduced);
  later(tl.end, () => {
    if (get().phase === "shoot") beginReveal(0);
  });
}

function scheduleOmen(rarity: Rarity, tl: OmenTimeline, fakeOut: boolean, reduced: boolean): void {
  const b = audioBus;
  haptic("select");
  if (reduced) {
    synth.bell(synth.midi(ROOT[rarity]), { at: tl.burst, bus: b });
    later(tl.burst, () => haptic(rarity));
    return;
  }
  if (rarity === 6) {
    // O céu apaga: um ronco que morre e um silêncio de verdade. Depois, a supernova.
    synth.rumble({ duration: 1.1, gain: 0.22, bus: b });
    synth.riser({ at: tl.blackout - 0.05, duration: tl.burst - tl.blackout + 0.05, gain: 0.16, bus: b });
    synth.boom({ at: tl.burst, gain: 0.6, bus: b });
    synth.pad(CHORD[6], { at: tl.burst, gain: 0.07, attack: 0.25, hold: 1.4, release: 2.2, bright: 4200, bus: b });
    synth.arpeggio([88, 91, 95, 100, 103, 107], { at: tl.burst + 0.1, step: 0.07, gain: 0.12, bus: b });
    synth.sparkle({ at: tl.burst + 0.4, count: 14, spread: 1.2, root: 96, bus: b });
    later(tl.blackout, () => haptic("tap"));
    later(tl.burst, () => haptic(6));
    return;
  }
  synth.whoosh({ at: tl.fly, duration: tl.flight + 0.2, gain: 0.14, from: 500, to: 3200, bus: b });
  if (rarity === 5) {
    if (fakeOut) {
      // Começa como uma ★3 qualquer... e vira ouro.
      synth.bell(synth.midi(76), { at: tl.fly + 0.1, gain: 0.12, bus: b });
      synth.arpeggio([79, 83, 86, 91], { at: tl.turn, step: 0.05, gain: 0.14, bus: b });
      later(tl.turn, () => haptic("select"));
    }
    synth.sparkle({ at: tl.fly + 0.5, count: 12, spread: 0.9, root: 91, bus: b });
    synth.arpeggio([67, 71, 74, 79, 83, 86], { at: tl.burst - 0.05, step: 0.085, gain: 0.17, bus: b });
    synth.pad(CHORD[5], { at: tl.burst, gain: 0.05, attack: 0.3, hold: 0.8, release: 1.6, bus: b });
    later(tl.burst, () => haptic(5));
    return;
  }
  if (rarity === 4) {
    // Harpa de três notas enquanto a aurora se abre.
    synth.arpeggio([69, 73, 76], { at: 0.35, step: 0.2, gain: 0.2, voice: "harp", bus: b });
    synth.bell(synth.midi(81), { at: tl.burst, gain: 0.18, bus: b });
    synth.pad(CHORD[4], { at: tl.burst - 0.2, gain: 0.035, attack: 0.4, hold: 0.4, release: 1.2, bus: b });
    later(tl.burst, () => haptic(4));
    return;
  }
  synth.bell(synth.midi(84), { at: tl.burst, gain: 0.2, bus: b });
  later(tl.burst, () => haptic(3));
}

function beginReveal(cursor: number): void {
  const { queue, results } = get();
  clearSchedule();
  if (cursor >= queue.length) {
    set({ phase: "summary", phaseStartedAt: performance.now() });
    return;
  }
  set({ phase: "reveal", cursor, phaseStartedAt: performance.now() });
  const result = results[queue[cursor]!]!;
  scheduleReveal(result.heroId, result.rarity, 0);
}

/** Agenda o som da revelação a partir do segundo `from` (pular para a carta usa `from = card`). */
function scheduleReveal(heroId: HeroId, rarity: Rarity, from: number): void {
  const b = audioBus;
  const reduced = reducedMotion();
  const tl = revealTimeline(heroId, rarity, reduced);
  const at = (t: number) => t - from;
  const ahead = (t: number) => t >= from;

  if (!reduced) {
    // Segredos: as Três Marias acendem em fila; o coração de Antares bate.
    if (ahead(tl.egg[0]) && tl.egg[1] > tl.egg[0]) {
      if (heroId === "orion") [0, 0.22, 0.44].forEach((d, i) => synth.bell(synth.midi(84 + i * 3), { at: at(tl.egg[0] + 0.1 + d), gain: 0.18, bus: b }));
      if (heroId === "escorpiao") {
        synth.heartbeat({ at: at(tl.egg[0] + 0.05), bus: b });
        synth.heartbeat({ at: at(tl.egg[0] + 0.6), bus: b });
        later(at(tl.egg[0] + 0.05), () => haptic("hit"));
        later(at(tl.egg[0] + 0.6), () => haptic("hit"));
      }
    }
    // Uma nota da pentatônica por estrela, subindo.
    const count = CONSTELLATIONS[heroId]!.stars.length;
    for (let i = 0; i < count; i++) {
      const t = starMoment(tl, i, count);
      if (ahead(t)) synth.bell(synth.midi(synth.pentatonic(ROOT[rarity] - 12, i)), { at: at(t), gain: 0.09, decay: 1.4, bus: b });
    }
    if (ahead(tl.lines[0])) {
      synth.whoosh({ at: at(tl.lines[0]), duration: tl.lines[1] - tl.lines[0] + 0.2, gain: 0.05, from: 2000, to: 7000, bus: b });
      if (heroId === "cassiopeia") synth.arpeggio([69, 72, 76, 81, 84], { at: at(tl.lines[0]), step: 0.1, gain: 0.16, voice: "harp", bus: b });
    }
    if (ahead(tl.flare)) {
      synth.bell(synth.midi(ROOT[rarity] + 12), { at: at(tl.flare), gain: 0.16, bus: b });
      synth.sparkle({ at: at(tl.flare), count: 5, spread: 0.3, bus: b });
    }
    if (ahead(tl.collapse[0])) synth.riser({ at: at(tl.collapse[0]), duration: tl.collapse[1] - tl.collapse[0] + 0.25, gain: 0.1, bus: b });
    if (ahead(tl.descend[0])) synth.pad(CHORD[rarity], { at: at(tl.descend[0]), gain: rarity >= 5 ? 0.06 : 0.04, attack: tl.descend[1] - tl.descend[0], hold: 0.6, release: 2, bus: b });
  }
  // Pouso: pancada, brilho e vibração na medida da raridade. Sempre toca, mesmo pulando.
  synth.boom({ at: Math.max(0, at(tl.land)), gain: 0.25 + (rarity - 3) * 0.1, bus: b });
  synth.sparkle({ at: Math.max(0, at(tl.land)) + 0.05, count: 4 + rarity, spread: 0.5, root: 91, bus: b });
  later(Math.max(0, at(tl.land)), () => haptic(rarity));
  // A carta: um "ping" por estrela de raridade, subindo.
  for (let i = 0; i < rarity; i++) synth.bell(synth.midi(synth.pentatonic(ROOT[rarity], i + 2)), { at: Math.max(0, at(tl.card)) + 0.12 + i * 0.09, gain: 0.1, decay: 1, bus: b });
}

/**
 * Toque durante a cinemática. No presságio, vai direto para a revelação. Na revelação, se o herói
 * ainda não pousou, pula para a carta; com a carta na tela, segue para o próximo.
 */
export function advanceReveal(): void {
  const { phase, cursor, queue, results } = get();
  if (phase === "shoot") return beginReveal(0);
  if (phase !== "reveal") return;
  const result = results[queue[cursor]!]!;
  const tl = revealTimeline(result.heroId, result.rarity);
  if (phaseTime() < tl.card) {
    clearSchedule();
    set({ phaseStartedAt: performance.now() - tl.land * 1000 });
    scheduleReveal(result.heroId, result.rarity, tl.land);
    return;
  }
  beginReveal(cursor + 1);
}

export function skipSummon(): void {
  clearSchedule();
  set({ phase: "summary", phaseStartedAt: performance.now() });
}

export function closeSummon(): void {
  clearSchedule();
  set({ phase: "idle", results: [], queue: [], cursor: 0, aim: 0, fakeOut: false });
}

// ------------------------------------------------------------------ dev

/**
 * Só no dev: encena um resultado escolhido e congela o relógio em qualquer instante. Os screenshots
 * da cinemática usam isto para ver cada raridade e cada segredo sem depender da sorte.
 */
if (import.meta.env.DEV && typeof window !== "undefined") {
  const w = window as unknown as { __constelados?: Record<string, unknown> };
  w.__constelados = {
    ...w.__constelados,
    summon: {
      useSummon,
      launch,
      advanceReveal,
      skipSummon,
      closeSummon,
      setAim,
      stage(heroIds: HeroId[], opts: { fakeOut?: boolean; kind?: RevealedPull["kind"] } = {}) {
        clearSchedule();
        frozenAt = null;
        const results: RevealedPull[] = heroIds.map((heroId) => ({
          heroId,
          rarity: HEROES[heroId].rarity,
          kind: opts.kind ?? "new",
          awakening: opts.kind === "awaken" ? 2 : 0,
          dust: opts.kind === "dust" ? 40 : 0,
        }));
        const queue = results
          .map((r, i) => ({ r, i }))
          .filter(({ r }) => results.length === 1 || r.rarity >= 5 || r.kind === "new")
          .sort((a, b) => a.r.rarity - b.r.rarity)
          .map(({ i }) => i);
        set({ phase: "aim", results, queue, cursor: 0, aim: 0, phaseStartedAt: performance.now(), fakeOut: opts.fakeOut ?? fakeOutFor(results) });
      },
      freeze(phase: SummonPhase, t: number, cursor = 0) {
        clearSchedule();
        frozenAt = t;
        set({ phase, cursor, aim: phase === "aim" ? get().aim : 1, phaseStartedAt: performance.now() - t * 1000 });
      },
      unfreeze() {
        frozenAt = null;
      },
    },
  };
}
