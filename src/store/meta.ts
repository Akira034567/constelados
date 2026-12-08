import { create } from "zustand";
import type { BattleState } from "../game/core/battle";
import { performPulls, setSquad as applySquad, claimSparkHero, type Grant, type RevealedPull } from "../game/core/collection";
import { createRun, enterBattle, finishBattle as resolveBattle, visitSanctuary, type BattleOutcome } from "../game/core/run";
import { createDefaultSave, importCode, loadSave, SAVE_KEY, writeSave, type SaveData, type SaveStorage, type Settings } from "../game/core/save";
import { CURRENT_BANNER } from "../game/data/banners";
import type { HeroId } from "../game/data/heroes";

function browserStorage(): SaveStorage | null {
  try {
    const probe = "constelados.probe";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Parâmetros de URL para testes: `?reset=1` apaga o save, `?seed=x` fixa a semente de uma conta
 * nova. Saem da barra de endereço logo em seguida, para um recarregar não apagar de novo.
 */
function boot(): SaveData {
  const storage = browserStorage();
  const params = new URLSearchParams(location.search);
  if (params.get("reset") === "1") storage?.removeItem(SAVE_KEY);
  const seed = params.get("seed") ?? undefined;
  const { save } = loadSave(storage, { seed });
  if (params.has("reset") || params.has("seed")) {
    params.delete("reset");
    params.delete("seed");
    const query = params.toString();
    history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
  }
  writeSave(storage, save);
  return save;
}

const storage = typeof window === "undefined" ? null : browserStorage();

interface MetaStore {
  save: SaveData;
  /** Muta uma cópia, grava e publica. Toda escrita passa por aqui. */
  update(mutate: (draft: SaveData) => void): void;
}

export const useMeta = create<MetaStore>((set, get) => ({
  save: typeof window === "undefined" ? createDefaultSave() : boot(),
  update(mutate) {
    const draft = structuredClone(get().save);
    mutate(draft);
    draft.updatedAt = new Date().toISOString();
    writeSave(storage, draft);
    set({ save: draft });
  },
}));

const update = (mutate: (draft: SaveData) => void) => useMeta.getState().update(mutate);

// ------------------------------------------------------------------ ações

export function pull(count: number): RevealedPull[] {
  let results: RevealedPull[] = [];
  update((save) => {
    results = performPulls(save, CURRENT_BANNER, count);
  });
  return results;
}

export function claimSpark(heroId: HeroId): Grant {
  let grant: Grant | null = null;
  update((save) => {
    grant = claimSparkHero(save, CURRENT_BANNER, heroId);
  });
  return grant!;
}

export function setSquad(squad: HeroId[]): void {
  update((save) => applySquad(save, squad));
}

export function updateSettings(patch: Partial<Settings>): void {
  update((save) => Object.assign(save.settings, patch));
}

export function startRun(): void {
  update((save) => {
    const squad = save.squad.map((heroId) => ({ heroId, awakening: save.roster[heroId]?.awakening ?? 0 }));
    save.run = createRun(squad, `${save.seed}:r${save.runCount}`);
    save.runCount++;
  });
}

/** Entra num nó: Santuário resolve na hora; luta monta a batalha. Devolve o tipo do nó. */
export function enterNode(nodeId: string): "battle" | "sanctuary" {
  let kind: "battle" | "sanctuary" = "battle";
  update((save) => {
    if (!save.run) throw new Error("sem expedição");
    const node = save.run.nodes.find((n) => n.id === nodeId);
    if (node?.kind === "sanctuary") {
      kind = "sanctuary";
      save.run = visitSanctuary(save.run, nodeId);
    } else {
      save.run = enterBattle(save.run, nodeId);
    }
  });
  return kind;
}

/** Guarda a luta em andamento: fechar o app no meio do combate não perde nada. */
export function persistBattle(battle: BattleState): void {
  update((save) => {
    if (save.run?.battle) save.run.battle = battle;
  });
}

export function finishBattle(battle: BattleState): BattleOutcome {
  let outcome: BattleOutcome | null = null;
  update((save) => {
    if (!save.run) throw new Error("sem expedição");
    const result = resolveBattle(save.run, battle, !save.stats.bossCleared);
    outcome = result;
    save.run = result.run;
    save.fragments += result.reward;
    if (result.won) save.stats.battlesWon++;
    if (result.bossCleared) save.stats.bossCleared = true;
    if (result.run.status === "won") save.stats.runsWon++;
    if (result.run.status === "lost") save.stats.runsLost++;
  });
  return outcome!;
}

export function abandonRun(): void {
  update((save) => {
    if (save.run && save.run.status === "active") save.stats.runsLost++;
    save.run = null;
  });
}

export function closeRun(): void {
  update((save) => {
    save.run = null;
  });
}

export function importSave(code: string): void {
  const imported = importCode(code);
  update((save) => Object.assign(save, imported));
}

export function resetSave(): void {
  update((save) => Object.assign(save, createDefaultSave(undefined)));
}
