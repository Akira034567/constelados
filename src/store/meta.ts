import { create } from "zustand";
import { battleSummary, type BattleState, type BattleSummary } from "../game/core/battle";
import { finishStage, startStage as beginStage, sweepStage, type SweepOutcome } from "../game/core/campaign";
import { eliteUnlocked, finishElite, startElite as beginElite } from "../game/core/elite";
import { finishProva, startProva as beginProva } from "../game/core/event";
import { claimDaily, claimWelcome } from "../game/core/gifts";
import { buyItem } from "../game/core/shop";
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
import { CHAPTERS, STAGES } from "../game/data/campaign";
import { ELITE_STAGES, type EliteStageDef } from "../game/data/elite";
import { eventByKey, PROVA_NUMERALS, type Milestone, type ProvaDef } from "../game/data/events";
import type { HeroId } from "../game/data/heroes";
import { nebulaById } from "../game/data/nebulae";
import type { GiftReward } from "../game/data/gifts";
import type { ShopItem } from "../game/data/shop";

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

/** Compra um item da Loja de Astrolábios. */
export function buyShopItem(itemId: string): { item: ShopItem; grant: Grant | null } {
  let result: { item: ShopItem; grant: Grant | null } | null = null;
  update((save) => {
    result = buyItem(save, itemId);
  });
  return result!;
}

/** Recebe o presente de hoje do Login diário. */
export function claimDailyGift(): GiftReward {
  let reward: GiftReward | null = null;
  update((save) => {
    reward = claimDaily(save);
  });
  return reward!;
}

/** Recebe o presente de hoje das Boas-vindas; o último pede o ★6 escolhido. */
export function claimWelcomeGift(pick?: HeroId): { reward: GiftReward; day: number; grant: Grant | null } {
  let result: { reward: GiftReward; day: number; grant: Grant | null } | null = null;
  update((save) => {
    result = claimWelcome(save, new Date(), pick);
  });
  return result!;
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

/** Varre um estágio de 3 estrelas `times` vezes (até o limite do dia). */
export function sweep(index: number, times = 1): SweepOutcome {
  let outcome: SweepOutcome | null = null;
  update((save) => {
    outcome = sweepStage(save, index, times);
  });
  return outcome!;
}

/** Entra num estágio da Carta Celeste e devolve a luta para a tela carregar. */
export function startStage(index: number): BattleState {
  let battle: BattleState | null = null;
  update((save) => {
    battle = beginStage(save, index);
  });
  return battle!;
}

/** Entra num estágio Elite e devolve a luta para a tela carregar. */
export function startElite(index: number): BattleState {
  let battle: BattleState | null = null;
  update((save) => {
    battle = beginElite(save, index);
  });
  return battle!;
}

/** Entra numa Prova do Evento de agora e devolve a luta para a tela carregar. */
export function startProva(index: number): BattleState {
  let battle: BattleState | null = null;
  update((save) => {
    battle = beginProva(save, index);
  });
  return battle!;
}

/** De onde vem a luta: Carta Celeste, Nebulosa, Elite ou Prova do Evento. */
export type BattleMode = "stage" | "nebula" | "elite" | "event";

/** Uma luta para entrar (o "Próximo" e o "Lutar de novo" do resultado). */
export type FightRef =
  | { mode: "stage"; index: number }
  | { mode: "nebula"; id: string }
  | { mode: "elite"; index: number }
  | { mode: "event"; prova: number };

/** Entra na luta indicada. */
export function startFight(ref: FightRef): BattleState {
  switch (ref.mode) {
    case "stage":
      return startStage(ref.index);
    case "nebula":
      return startNebula(ref.id);
    case "elite":
      return startElite(ref.index);
    case "event":
      return startProva(ref.prova);
  }
}

/** "Elite I-3". */
export const eliteCode = (stage: EliteStageDef) => `Elite ${CHAPTERS[stage.chapter - 1]!.numeral}-${stage.number}`;
/** "Prova II". */
export const provaCode = (prova: ProvaDef) => `Prova ${PROVA_NUMERALS[prova.index]}`;

/**
 * Guarda a luta em andamento: fechar o app no meio do combate não perde nada. Só é chamada depois
 * de uma jogada, então também marca a luta como jogada.
 */
export function persistBattle(battle: BattleState): void {
  update((save) => {
    const current = save.nebula ?? save.stage ?? save.challenge;
    if (!current) return;
    current.battle = battle;
    current.played = true;
  });
}

/** Saiu da luta sem ter feito nada: ela não fica salva (ver `dropUnplayedBattle`). */
export function dropUnplayed(): void {
  const { nebula, stage, challenge } = useMeta.getState().save;
  if ((nebula && !nebula.played) || (stage && !stage.played) || (challenge && !challenge.played)) update(dropUnplayedBattle);
}

/** O que a tela de resultado mostra, venha a luta de onde vier. */
export interface BattleReport {
  mode: BattleMode;
  /** "Estágio 1-3 · Arcturus", "Elite I-2 · Mira", "Prova 2 · Betelgeuse" (nada nas Nebulosas). */
  title: string | null;
  won: boolean;
  /** Estrelas desta luta (0 nas Nebulosas e na derrota). */
  stars: number;
  /** Estrelas acesas pela primeira vez nesta luta. */
  newStars: number[];
  /** O que cada estrela pedia e se esta luta cumpriu (nada nas Nebulosas). */
  rules: { label: string; met: boolean }[] | null;
  goalMet: boolean;
  fragments: number;
  dust: number;
  elixirs: number;
  astrolabes: number;
  /** Marcos do Evento que esta luta alcançou ("200 Fragmentos"). */
  milestones: string[];
  xp: XpGain[];
  bossCleared: boolean;
  /** O que esta vitória abriu pela primeira vez ("Estágio 1-2 · Canopus", uma Nebulosa). */
  unlocked: string | null;
  /** A mesma luta, para "Lutar de novo". */
  again: FightRef | null;
  /** A próxima luta que dá para jogar (o botão "Próximo"). */
  next: (FightRef & { label: string }) | null;
  /** Quem fez o quê na luta (dano, cura, quem caiu primeiro). Nulo em luta salva antes do placar. */
  summary: BattleSummary | null;
}

/** De qual modo é a luta guardada. */
export const battleMode = (save: SaveData): BattleMode => (save.nebula ? "nebula" : save.challenge ? save.challenge.kind : "stage");

/** A luta em andamento, de onde vier. */
export const ongoingBattle = (save: SaveData): BattleState | null => save.nebula?.battle ?? save.stage?.battle ?? save.challenge?.battle ?? null;

/** O código curto da luta guardada ("1-3", "Elite I-2", "Prova 2", "M42"), para a barra de cima. */
export function battleCode(save: SaveData): string | null {
  if (save.stage) return STAGES[save.stage.stageIndex]?.code ?? null;
  if (save.nebula) return nebulaById(save.nebula.nebulaId)?.catalog ?? null;
  const challenge = save.challenge;
  if (challenge?.kind === "elite") {
    const stage = ELITE_STAGES[challenge.index];
    return stage ? eliteCode(stage) : null;
  }
  if (challenge?.kind === "event") return `Prova ${PROVA_NUMERALS[challenge.prova] ?? challenge.prova + 1}`;
  return null;
}

/** O nome da luta guardada ("Estágio 1-3 · Arcturus", "Elite I-2 · Mira"), para "Luta em andamento". */
export function battleName(save: SaveData): string | null {
  if (save.stage) {
    const stage = STAGES[save.stage.stageIndex];
    return stage ? `Estágio ${stage.code} · ${stage.name}` : null;
  }
  if (save.nebula) return nebulaById(save.nebula.nebulaId)?.name ?? null;
  const challenge = save.challenge;
  if (challenge?.kind === "elite") {
    const stage = ELITE_STAGES[challenge.index];
    return stage ? `${eliteCode(stage)} · ${stage.name}` : null;
  }
  if (challenge?.kind === "event") {
    const prova = eventByKey(challenge.eventKey)?.provas[challenge.prova];
    return prova ? `${provaCode(prova)} · ${prova.name}` : `Prova ${PROVA_NUMERALS[challenge.prova] ?? challenge.prova + 1}`;
  }
  return null;
}

const milestoneLabel = (m: Milestone) =>
  m.fragments ? `${m.fragments} Fragmentos` : m.astrolabes ? `${m.astrolabes} Astrolábios` : `${m.spark ?? 0} de Faísca`;

export function finishBattle(battle: BattleState): BattleReport {
  let report: BattleReport | null = null;
  const heroesUp = battle.units.filter((u) => u.side === "hero").every((u) => u.hp > 0);
  const base = { fragments: 0, dust: 0, elixirs: 0, astrolabes: 0, milestones: [], bossCleared: false, unlocked: null, again: null, next: null, rules: null, stars: 0, newStars: [], summary: battleSummary(battle) };
  update((save) => {
    if (save.nebula) {
      const nebulaId = save.nebula.nebulaId;
      const result = finishNebula(save, battle);
      if (result.won) save.stats.battlesWon++;
      report = {
        ...base,
        mode: "nebula",
        title: null,
        won: result.won,
        goalMet: result.goalMet,
        dust: result.dust,
        elixirs: result.elixirs,
        xp: result.xp,
        unlocked: result.unlocked?.name ?? null,
        again: { mode: "nebula", id: nebulaId },
      };
      return;
    }
    const goalMet = battle.phase === "won" && battle.turn <= battle.turnGoal;
    if (save.challenge?.kind === "elite") {
      const result = finishElite(save, battle);
      const { stage, won } = result;
      const following = ELITE_STAGES[stage.index + 1];
      report = {
        ...base,
        mode: "elite",
        title: `${eliteCode(stage)} · ${stage.name}`,
        won,
        stars: result.stars,
        newStars: result.newStars,
        rules: ["Vencer", "Nenhum herói caiu", `Até ${stage.turnGoal} turnos`].map((label, i) => ({ label, met: won && [true, heroesUp, goalMet][i]! })),
        goalMet,
        dust: result.dust,
        astrolabes: result.astrolabes,
        xp: result.xp,
        bossCleared: won && stage.boss,
        unlocked: result.unlocked ? `${eliteCode(result.unlocked)} · ${result.unlocked.name}` : null,
        again: { mode: "elite", index: stage.index },
        next: won && following && eliteUnlocked(save, following.index) ? { mode: "elite", index: following.index, label: following.name } : null,
      };
      return;
    }
    if (save.challenge?.kind === "event") {
      const result = finishProva(save, battle);
      const { prova, won } = result;
      const following = result.event.provas[prova.index + 1];
      report = {
        ...base,
        mode: "event",
        title: `${provaCode(prova)} · ${prova.name}`,
        won,
        stars: result.stars,
        newStars: result.newStars,
        rules: ["Vencer", `Até ${prova.turnGoal} turnos`, `Magnitude até ${prova.magnitudeCap}`].map((label, i) => ({
          label,
          met: won && [true, result.goalMet, result.magnitudeMet][i]!,
        })),
        goalMet,
        fragments: result.fragments,
        elixirs: result.elixirs,
        astrolabes: result.astrolabes,
        milestones: result.milestones.map(milestoneLabel),
        xp: result.xp,
        unlocked: result.unlocked ? `${provaCode(result.unlocked)} · ${result.unlocked.name}` : null,
        again: { mode: "event", prova: prova.index },
        next: won && following ? { mode: "event", prova: following.index, label: `${provaCode(following)} · ${following.name}` } : null,
      };
      return;
    }
    const result = finishStage(save, battle);
    const next = result.stage.index + 1;
    const nextStage = next < STAGES.length && next <= save.campaign.cleared ? STAGES[next]! : null;
    report = {
      ...base,
      mode: "stage",
      title: `Estágio ${result.stage.code} · ${result.stage.name}`,
      won: result.won,
      stars: result.stars,
      newStars: result.newStars,
      rules: ["Vencer", "Nenhum herói caiu", `Até ${result.stage.turnGoal} turnos`].map((label, i) => ({ label, met: result.won && [true, heroesUp, goalMet][i]! })),
      goalMet,
      fragments: result.fragments,
      elixirs: result.elixirs,
      xp: result.xp,
      bossCleared: result.won && result.stage.boss,
      unlocked: result.unlocked ? `Estágio ${result.unlocked.code} · ${result.unlocked.name}` : null,
      again: { mode: "stage", index: result.stage.index },
      next: result.won && nextStage ? { mode: "stage", index: nextStage.index, label: `${nextStage.code} · ${nextStage.name}` } : null,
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
    save.challenge = null;
  });
}

export function importSave(code: string): void {
  const imported = importCode(code);
  update((save) => Object.assign(save, imported));
}

export function resetSave(): void {
  update((save) => Object.assign(save, createDefaultSave(undefined)));
}
