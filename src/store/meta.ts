import { create } from "zustand";
import type { BattleState } from "../game/core/battle";
import { performPulls, setSquad as applySquad, claimSparkHero, type Grant, type RevealedPull } from "../game/core/collection";
import { finishNebula, startNebula as beginNebula } from "../game/core/nebula";
import { ascend, grantXp, type XpGain } from "../game/core/progression";
import { createRun, enterBattle, finishBattle as resolveBattle, syncParty, visitSanctuary, type RunHero } from "../game/core/run";
import {
  createDefaultSave,
  importCode,
  loadSave,
  SAVE_KEY,
  squadMembers,
  writeSave,
  type SaveData,
  type SaveStorage,
  type Settings,
  type Squad,
} from "../game/core/save";
import { CURRENT_BANNER } from "../game/data/banners";
import type { HeroId } from "../game/data/heroes";
import { SKIES } from "../game/data/skies";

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

/** A formação com o que cada herói tem na coleção: base de toda luta. */
function formation(save: SaveData): RunHero[] {
  return squadMembers(save.squad).flatMap(({ heroId, slot }) => {
    const owned = save.roster[heroId];
    return owned ? [{ heroId, slot, awakening: owned.awakening, level: owned.level, ascension: owned.ascension }] : [];
  });
}

/** Leva para a expedição em andamento os níveis, Ascensões e vagas atuais. */
function refreshRun(save: SaveData): void {
  if (save.run && save.run.status === "active") save.run = syncParty(save.run, formation(save));
}

/**
 * Troca a formação. Durante a expedição os membros ficam travados (a tela só deixa trocar as
 * posições) e a nova ordem vale a partir da próxima luta.
 */
export function setSquad(squad: Squad): void {
  update((save) => {
    applySquad(save, squad);
    refreshRun(save);
  });
}

/** Ascensão Estelar de um herói. */
export function ascendHero(heroId: HeroId): number {
  let level = 0;
  update((save) => {
    level = ascend(save, heroId);
    refreshRun(save);
  });
  return level;
}

export function updateSettings(patch: Partial<Settings>): void {
  update((save) => Object.assign(save.settings, patch));
}

/** Céus que o jogador já pode escolher: o I e um além do maior vencido. */
export const unlockedSkies = (save: SaveData) => Math.min(SKIES.length, save.progress.skyCleared + 1);

export function startRun(sky = 1): void {
  update((save) => {
    const tier = Math.min(Math.max(1, sky), unlockedSkies(save));
    save.run = createRun(formation(save), `${save.seed}:r${save.runCount}`, tier);
    save.runCount++;
  });
}

/** Entra num nó: Santuário resolve na hora; luta monta a batalha. Devolve o tipo do nó. */
export function enterNode(nodeId: string): "battle" | "sanctuary" {
  let kind: "battle" | "sanctuary" = "battle";
  update((save) => {
    if (!save.run) throw new Error("sem expedição");
    if (save.nebula) throw new Error("há uma luta de nebulosa em andamento");
    refreshRun(save);
    const node = save.run!.nodes.find((n) => n.id === nodeId);
    if (node?.kind === "sanctuary") {
      kind = "sanctuary";
      save.run = visitSanctuary(save.run!, nodeId);
    } else {
      save.run = enterBattle(save.run!, nodeId);
    }
  });
  return kind;
}

/** Guarda a luta em andamento: fechar o app no meio do combate não perde nada. */
export function persistBattle(battle: BattleState): void {
  update((save) => {
    if (save.nebula) save.nebula.battle = battle;
    else if (save.run?.battle) save.run.battle = battle;
  });
}

/** O que a tela de resultado mostra, venha a luta da Expedição ou de uma Nebulosa. */
export interface BattleReport {
  mode: "run" | "nebula";
  won: boolean;
  goalMet: boolean;
  fragments: number;
  dust: number;
  xp: XpGain[];
  bossCleared: boolean;
  /** O que esta vitória abriu pela primeira vez ("Céu II · Lua Nova", uma Nebulosa). */
  unlocked: string | null;
}

/** A luta que está carregada é de Nebulosa (senão é da Expedição). */
export const battleMode = (save: SaveData): "run" | "nebula" => (save.nebula ? "nebula" : "run");

export function finishBattle(battle: BattleState): BattleReport {
  let report: BattleReport | null = null;
  update((save) => {
    if (save.nebula) {
      const result = finishNebula(save, battle);
      if (result.won) save.stats.battlesWon++;
      refreshRun(save);
      report = {
        mode: "nebula",
        won: result.won,
        goalMet: result.goalMet,
        fragments: 0,
        dust: result.dust,
        xp: result.xp,
        bossCleared: false,
        unlocked: result.unlocked?.name ?? null,
      };
      return;
    }
    if (!save.run) throw new Error("sem expedição");
    const sky = save.run.sky;
    const firstClear = sky > save.progress.skyCleared;
    const result = resolveBattle(save.run, battle, firstClear);
    save.run = result.run;
    save.fragments += result.reward;
    const xp = grantXp(save, result.fighters, result.xp);
    refreshRun(save);
    let unlocked: string | null = null;
    if (result.won) save.stats.battlesWon++;
    if (result.bossCleared) {
      save.stats.bossCleared = true;
      if (firstClear) {
        save.progress.skyCleared = sky;
        const next = SKIES[sky];
        if (next) unlocked = `Céu ${next.numeral} · ${next.name}`;
      }
    }
    if (result.run.status === "won") save.stats.runsWon++;
    if (result.run.status === "lost") save.stats.runsLost++;
    report = { mode: "run", won: result.won, goalMet: result.goalMet, fragments: result.reward, dust: 0, xp, bossCleared: result.bossCleared, unlocked };
  });
  return report!;
}

/** Entra numa Nebulosa e devolve a luta para a tela carregar. */
export function startNebula(nebulaId: string): BattleState {
  let battle: BattleState | null = null;
  update((save) => {
    battle = beginNebula(save, nebulaId);
  });
  return battle!;
}

/** Desiste da luta da Nebulosa em andamento (não custa nada, também não rende nada). */
export function abandonNebula(): void {
  update((save) => {
    save.nebula = null;
  });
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
