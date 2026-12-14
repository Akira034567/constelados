import { create } from "zustand";
import type { HeroId } from "../game/data/heroes";

export type Screen =
  | "home"
  | "observatory"
  | "collection"
  | "hero"
  | "expedition"
  | "nebulae"
  | "event"
  | "shop"
  | "battle"
  /** Hub online: Duelo, Desafio Espelhado, Arena, cooperativo e ranking. */
  | "arena"
  /** Partida online (Duelo, Desafio Espelhado, Arena, cooperativo). */
  | "match";

/**
 * Telas da barra inferior (as outras são "dentro" de alguma delas). O Esquadrão saiu da barra: a
 * formação se escolhe no menu de antes de cada luta.
 */
export const TAB_SCREENS: Screen[] = ["home", "collection", "observatory", "expedition"];

interface NavStore {
  screen: Screen;
  heroId: HeroId | null;
  history: { screen: Screen; heroId: HeroId | null }[];
  go(screen: Screen, opts?: { heroId?: HeroId; replace?: boolean }): void;
  back(): void;
}

export const useNav = create<NavStore>((set, get) => ({
  screen: "home",
  heroId: null,
  history: [],
  go(screen, opts = {}) {
    const { screen: current, heroId, history } = get();
    if (screen === current && (opts.heroId ?? null) === heroId) return;
    // Trocar de aba zera a pilha; entrar numa tela interna empilha.
    const nextHistory = TAB_SCREENS.includes(screen) ? [] : opts.replace ? history : [...history, { screen: current, heroId }];
    set({ screen, heroId: opts.heroId ?? null, history: nextHistory });
  },
  back() {
    const { history } = get();
    const previous = history[history.length - 1];
    if (!previous) return set({ screen: "home", heroId: null });
    set({ screen: previous.screen, heroId: previous.heroId, history: history.slice(0, -1) });
  },
}));
