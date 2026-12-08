import { create } from "zustand";
import type { RevealedPull } from "../game/core/collection";
import type { Rarity } from "../game/core/types";
import { haptic, sfx } from "../ui/feedback";
import { pull, useMeta } from "./meta";

export type SummonPhase = "idle" | "aim" | "shoot" | "reveal" | "summary";

interface SummonStore {
  phase: SummonPhase;
  results: RevealedPull[];
  /** Índices dos resultados que ganham a revelação completa. */
  queue: number[];
  cursor: number;
  /** 0 → 1 enquanto o telescópio gira. */
  aim: number;
  phaseStartedAt: number;
}

export const useSummon = create<SummonStore>(() => ({
  phase: "idle",
  results: [],
  queue: [],
  cursor: 0,
  aim: 0,
  phaseStartedAt: 0,
}));

const set = useSummon.setState;
const get = useSummon.getState;

export const SHOOT_MS = 2300;
export const REVEAL_MS = 2600;

export function maxRarity(results: RevealedPull[]): Rarity {
  return results.reduce<Rarity>((best, r) => (r.rarity > best ? r.rarity : best), 3);
}

/**
 * Puxa já no toque do botão: o resultado é gravado antes da animação, então fechar o app no meio
 * não refaz o sorteio. A animação só conta o que já aconteceu.
 */
export function startSummon(count: number): boolean {
  let results: RevealedPull[];
  try {
    results = pull(count);
  } catch {
    sfx("error");
    haptic("hit");
    return false;
  }
  // Na 1x, revela sempre. Na 10x, só ★5+ e novos ganham o show completo, do menor para o maior.
  const queue = results
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => count === 1 || r.rarity >= 5 || r.kind === "new")
    .sort((a, b) => a.r.rarity - b.r.rarity)
    .map(({ i }) => i);
  set({ phase: "aim", results, queue, cursor: 0, aim: 0, phaseStartedAt: performance.now() });
  return true;
}

export function setAim(aim: number): void {
  set({ aim: Math.max(0, Math.min(1, aim)) });
}

export function launch(): void {
  if (get().phase !== "aim") return;
  const reduced = useMeta.getState().save.settings.reducedMotion;
  set({ phase: "shoot", aim: 1, phaseStartedAt: performance.now() });
  sfx("whoosh");
  haptic("select");
  setTimeout(() => {
    if (get().phase !== "shoot") return;
    beginReveal(0);
  }, reduced ? 700 : SHOOT_MS);
}

function beginReveal(cursor: number): void {
  const { queue, results } = get();
  if (cursor >= queue.length) {
    set({ phase: "summary", phaseStartedAt: performance.now() });
    return;
  }
  set({ phase: "reveal", cursor, phaseStartedAt: performance.now() });
  const rarity = results[queue[cursor]!]!.rarity;
  const reduced = useMeta.getState().save.settings.reducedMotion;
  // O som e a vibração batem quando a constelação condensa na miniatura.
  setTimeout(() => {
    if (get().phase === "reveal" && get().cursor === cursor) {
      sfx(`reveal${rarity}`);
      haptic(rarity);
    }
  }, reduced ? 200 : 1650);
}

/** Toque durante a revelação: se a constelação ainda está se desenhando, pula para a carta. */
export function advanceReveal(): void {
  const { phase, cursor, phaseStartedAt } = get();
  if (phase !== "reveal") return;
  const elapsed = performance.now() - phaseStartedAt;
  if (elapsed < REVEAL_MS - 400) {
    set({ phaseStartedAt: performance.now() - REVEAL_MS + 300 });
    return;
  }
  beginReveal(cursor + 1);
}

export function skipSummon(): void {
  set({ phase: "summary", phaseStartedAt: performance.now() });
}

export function closeSummon(): void {
  set({ phase: "idle", results: [], queue: [], cursor: 0, aim: 0 });
}
