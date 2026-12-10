import { create } from "zustand";
import type { BattleState } from "../game/core/battle";
import { finishStage, startStage as beginStage } from "../game/core/campaign";
import {
  chooseStarter as applyStarter,
  claimSparkHero,
  performPulls,
  setSquad as applySquad,
  type BannerSlot,
  type Grant,
  type RevealedPull,
} from "../game/core/collection";
import { finishNebula, startNebula as beginNebula } from "../game/core/nebula";
import {
  ascend,
  feedElixirs,
  type ElixirUse,
  type XpGain,
} from "../game/core/progression";
import {
  createDefaultSave,
  dropUnplayedBattle,
  importCode,
  loadSave,
  SAVE_KEY,
  writeSave,
  type SaveData,
  type SaveStorage,
  type Settings,
  type Squad,
  type TutorialFlags,
} from "../game/core/save";
import type { BannerDef } from "../game/data/banners";
import { STAGES } from "../game/data/campaign";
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
    history.replaceState(
      null,
      "",
      `${location.pathname}${query ? `?${query}` : ""}${location.hash}`,
    );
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

const update = (mutate: (draft: SaveData) => void) =>
  useMeta.getState().update(mutate);

// ------------------------------------------------------------------ ações

/** Puxa no banner da vaga (destaque da rotação ou Estreia) como ele está agora. */
export function pull(count: number, slot: BannerSlot): { banner: BannerDef; results: RevealedPull[] } {
  let outcome: { banner: BannerDef; results: RevealedPull[] } | null = null;
  update((save) => {
    outcome = performPulls(save, slot, count);
  });
  return outcome!;
}

/** Troca a Faísca do banner em destaque pelo ★6 dele. */
export function claimSpark(): Grant {
  let grant: Grant | null = null;
  update((save) => {
    grant = claimSparkHero(save);
  });
  return grant!;
}

/** A conta escolhe a Estreia (ou troca, enquanto não puxou nela). */
export function chooseStarter(bannerId: HeroId): void {
  update((save) => applyStarter(save, bannerId));
}

/** Troca a formação. Vale a partir da próxima luta. */
export function setSquad(squad: Squad): void {
  update((save) => applySquad(save, squad));
}

/** Ascensão Estelar de um herói. */
export function ascendHero(heroId: HeroId): number {
  let level = 0;
  update((save) => {
    level = ascend(save, heroId);
  });
  return level;
}

/** Gasta Elixires para levar o herói ao nível `target`. */
export function levelUpHero(heroId: HeroId, target: number): ElixirUse {
  let use: ElixirUse | null = null;
  update((save) => {
    use = feedElixirs(save, heroId, target);
  });
  return use!;
}

export function updateSettings(patch: Partial<Settings>): void {
  update((save) => Object.assign(save.settings, patch));
}

// ------------------------------------------------------------------ tutorial e dicas

export function completeTutorial(step: keyof TutorialFlags): void {
  if (useMeta.getState().save.tutorial[step]) return;
  update((save) => {
    save.tutorial[step] = true;
  });
}

/** Pula o tutorial inteiro (a abertura oferece). */
export function skipTutorial(): void {
  update((save) => {
    save.tutorial = { intro: true, battle: true, level: true };
  });
}

/** Ajustes → "Rever o tutorial": tudo volta como numa conta nova. */
export function replayTutorial(): void {
  update((save) => {
    save.tutorial = { intro: false, battle: false, level: false };
    save.flags.tips = [];
  });
}

export function dismissTip(id: string): void {
  if (useMeta.getState().save.flags.tips.includes(id)) return;
  update((save) => {
    save.flags.tips = [...save.flags.tips, id];
  });
}

// ------------------------------------------------------------------ lutas

/** Entra num estágio da Carta Celeste e devolve a luta para a tela carregar. */
export function startStage(index: number): BattleState {
  let battle: BattleState | null = null;
  update((save) => {
    battle = beginStage(save, index);
  });
  return battle!;
}

/**
 * Guarda a luta em andamento: fechar o app no meio do combate não perde nada. Só é chamada depois
 * de uma jogada, então também marca a luta como jogada.
 */
export function persistBattle(battle: BattleState): void {
  update((save) => {
    const current = save.nebula ?? save.stage;
    if (!current) return;
    current.battle = battle;
    current.played = true;
  });
}

/** Saiu da luta sem ter feito nada: ela não fica salva (ver `dropUnplayedBattle`). */
export function dropUnplayed(): void {
  const { nebula, stage } = useMeta.getState().save;
  if ((nebula && !nebula.played) || (stage && !stage.played)) update(dropUnplayedBattle);
}

/** O que a tela de resultado mostra, venha a luta da Carta Celeste ou de uma Nebulosa. */
export interface BattleReport {
  mode: "stage" | "nebula";
  /** A Nebulosa jogada (para "Lutar de novo"). */
  nebulaId: string | null;
  won: boolean;
  /** Estrelas desta luta (só nos estágios; 0 na derrota). */
  stars: number;
  /** Estrelas acesas pela primeira vez nesta luta. */
  newStars: number[];
  goalMet: boolean;
  fragments: number;
  dust: number;
  elixirs: number;
  xp: XpGain[];
  bossCleared: boolean;
  /** O que esta vitória abriu pela primeira vez ("Estágio 1-2 · Canopus", uma Nebulosa). */
  unlocked: string | null;
  /** Estágio jogado e o próximo que dá para jogar (para o botão "Próximo"). */
  stageIndex: number | null;
  nextStage: number | null;
}

/** A luta que está carregada é de Nebulosa (senão é de estágio). */
export const battleMode = (save: SaveData): "stage" | "nebula" =>
  save.nebula ? "nebula" : "stage";

/** A luta em andamento, de onde vier. */
export const ongoingBattle = (save: SaveData): BattleState | null =>
  save.nebula?.battle ?? save.stage?.battle ?? null;

export function finishBattle(battle: BattleState): BattleReport {
  let report: BattleReport | null = null;
  update((save) => {
    if (save.nebula) {
      const nebulaId = save.nebula.nebulaId;
      const result = finishNebula(save, battle);
      if (result.won) save.stats.battlesWon++;
      report = {
        mode: "nebula",
        nebulaId,
        won: result.won,
        stars: 0,
        newStars: [],
        goalMet: result.goalMet,
        fragments: 0,
        dust: result.dust,
        elixirs: result.elixirs,
        xp: result.xp,
        bossCleared: false,
        unlocked: result.unlocked?.name ?? null,
        stageIndex: null,
        nextStage: null,
      };
      return;
    }
    const result = finishStage(save, battle);
    const next = result.stage.index + 1;
    report = {
      mode: "stage",
      nebulaId: null,
      won: result.won,
      stars: result.stars,
      newStars: result.newStars,
      goalMet: result.won && battle.turn <= battle.turnGoal,
      fragments: result.fragments,
      dust: 0,
      elixirs: result.elixirs,
      xp: result.xp,
      bossCleared: result.won && result.stage.boss,
      unlocked: result.unlocked
        ? `Estágio ${result.unlocked.code} · ${result.unlocked.name}`
        : null,
      stageIndex: result.stage.index,
      nextStage:
        next < STAGES.length && next <= save.campaign.cleared ? next : null,
    };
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

/** Desiste da luta em andamento (não custa nada, também não rende nada). */
export function abandonBattle(): void {
  update((save) => {
    save.nebula = null;
    save.stage = null;
  });
}

export function importSave(code: string): void {
  const imported = importCode(code);
  update((save) => Object.assign(save, imported));
}

export function resetSave(): void {
  update((save) => Object.assign(save, createDefaultSave(undefined)));
}
