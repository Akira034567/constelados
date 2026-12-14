import { create } from "zustand";
import { battleSummary, type BattleState, type BattleSummary } from "../game/core/battle";
import {
  applyAction,
  SERVER_ONLY,
  type AccountAction,
  type ActionResults,
  type FightOutcome,
  type FightRef,
} from "../game/core/account";
import type { SweepOutcome } from "../game/core/campaign";
import { eliteUnlocked } from "../game/core/elite";
import type { BannerSlot, Grant, RevealedPull } from "../game/core/collection";
import type { ElixirUse } from "../game/core/progression";
import type { XpGain } from "../game/core/progression";
import {
  createDefaultSave,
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

export type { FightRef } from "../game/core/account";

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

/**
 * A conta online, vista daqui: a sincronização (`src/online/sync.ts`) se registra ao entrar. Sem ela, o
 * jogo é o local de sempre e o próprio aparelho decide tudo.
 */
export interface RemoteAccount {
  /** Põe a ação na fila de saída (já aplicada aqui como previsão). */
  enqueue(action: AccountAction): void;
  /** Ação que só o servidor decide (invocar, recomeçar a conta): sobe a fila e espera o resultado. */
  ask<A extends AccountAction>(action: A): Promise<ActionResults[A["t"]]>;
  /** Grava o save desta conta no aparelho (cache para abrir rápido). */
  cache(save: SaveData): void;
}

let remote: RemoteAccount | null = null;

interface MetaStore {
  save: SaveData;
  /** `local`: save só no aparelho. `online`: o servidor é o dono e o aparelho prevê. */
  mode: "local" | "online";
  /** Muta uma cópia, grava e publica. Toda escrita passa por aqui. */
  update(mutate: (draft: SaveData) => void): void;
}

export const useMeta = create<MetaStore>((set, get) => ({
  save: typeof window === "undefined" ? createDefaultSave() : boot(),
  mode: "local",
  update(mutate) {
    const draft = structuredClone(get().save);
    mutate(draft);
    draft.updatedAt = new Date().toISOString();
    if (remote) remote.cache(draft);
    else writeSave(storage, draft);
    set({ save: draft });
  },
}));

const update = (mutate: (draft: SaveData) => void) =>
  useMeta.getState().update(mutate);

/**
 * Aplica uma ação de conta: no modo local, o aparelho decide; online, a ação vale aqui como previsão e
 * sobe para o servidor, que confere e manda o save que vale.
 */
function act<A extends AccountAction>(action: A): ActionResults[A["t"]] {
  let out: ActionResults[A["t"]] | undefined;
  const now = new Date();
  update((save) => {
    out = applyAction(save, action, remote ? { now, authority: false } : { now, authority: false, local: true });
  });
  remote?.enqueue(action);
  return out as ActionResults[A["t"]];
}

/** Entrou numa conta online: o save dela passa a ser o do jogo (o local fica guardado, intocado). */
export function attachRemote(account: RemoteAccount, save: SaveData): void {
  remote = account;
  useMeta.setState({ save, mode: "online" });
}

/** Saiu da conta online: volta o save local do aparelho. */
export function detachRemote(): void {
  remote = null;
  const { save } = loadSave(storage);
  useMeta.setState({ save, mode: "local" });
}

/**
 * O save que o servidor mandou passa a valer. A luta em andamento do aparelho fica por cima quando é
 * a mesma luta (o servidor guarda a inicial; o aparelho, a jogada até aqui).
 */
export function applyServerSave(server: SaveData): void {
  const local = useMeta.getState().save;
  const merged = structuredClone(server);
  for (const k of ["stage", "nebula", "challenge"] as const) {
    const mine = local[k];
    const theirs = merged[k];
    if (mine && theirs && sameFight(k, local, merged)) (merged as Record<typeof k, typeof mine>)[k] = { ...theirs, battle: mine.battle, played: mine.played } as never;
  }
  remote?.cache(merged);
  useMeta.setState({ save: merged });
}

/** A mesma luta dos dois lados: mesmo lugar e mesmo contador (a semente sai dele). */
function sameFight(k: "stage" | "nebula" | "challenge", a: SaveData, b: SaveData): boolean {
  if (k === "stage") return a.stageCount === b.stageCount && a.stage?.stageIndex === b.stage?.stageIndex;
  if (k === "nebula") return a.nebulaCount === b.nebulaCount && a.nebula?.nebulaId === b.nebula?.nebulaId;
  return a.challengeCount === b.challengeCount && a.challenge?.kind === b.challenge?.kind;
}

// ------------------------------------------------------------------ ações

/**
 * Puxa no banner da vaga (destaque da rotação ou Estreia) como ele está agora. Só no modo local: online,
 * o sorteio é do servidor (`pullRemote`).
 */
export function pull(count: number, slot: BannerSlot): { banner: BannerDef; results: RevealedPull[] } {
  if (remote) throw new Error("online, a invocação é do servidor");
  return act({ t: "pull", slot, count });
}

/** Online: pede a invocação ao servidor e espera o resultado (o save que volta já traz os heróis). */
export function pullRemote(count: number, slot: BannerSlot): Promise<{ banner: BannerDef; results: RevealedPull[] }> {
  if (!remote) return Promise.resolve(pull(count, slot));
  return remote.ask({ t: "pull", slot, count });
}

/** Está numa conta online (a invocação espera o servidor). */
export const isOnline = () => remote !== null;

/** Troca a Faísca do banner em destaque pelo ★6 dele. */
export function claimSpark(): Grant {
  return act({ t: "claimSpark" });
}

/** A conta escolhe a Estreia (ou troca, enquanto não puxou nela). */
export function chooseStarter(bannerId: HeroId): void {
  act({ t: "chooseStarter", bannerId });
}

/** Troca a formação do time da vez. Vale a partir da próxima luta. */
export function setSquad(squad: Squad): void {
  act({ t: "setSquad", squad });
}

/** Monta o time `team` (0 a TEAM_COUNT − 1) e, se ele tiver alguém, o escolhe para a próxima luta. */
export function setTeam(team: number, squad: Squad): void {
  act({ t: "setTeam", team, squad });
}

/** Ascensão Estelar de um herói. */
export function ascendHero(heroId: HeroId): number {
  return act({ t: "ascend", heroId });
}

/** Gasta Elixires até o nível `target` (ou até onde eles pagam). */
export function levelUpHero(heroId: HeroId, target: number): ElixirUse {
  return act({ t: "levelUp", heroId, target });
}

/** Compra um item da Loja de Astrolábios. */
export function buyShopItem(itemId: string): { item: ShopItem; grant: Grant | null } {
  return act({ t: "buy", itemId });
}

/** Presente do dia. */
export function claimDailyGift(): GiftReward {
  return act({ t: "claimDaily" });
}

/** Boas-vindas do dia (no 7º, o ★6 escolhido). */
export function claimWelcomeGift(pick?: HeroId): { reward: GiftReward; day: number; grant: Grant | null } {
  return act({ t: "claimWelcome", pick });
}

export function updateSettings(patch: Partial<Settings>): void {
  act({ t: "settings", patch });
}

export function completeTutorial(step: keyof TutorialFlags): void {
  if (useMeta.getState().save.tutorial[step]) return;
  act({ t: "tutorial", step });
}

export function skipTutorial(): void {
  act({ t: "skipTutorial" });
}

export function replayTutorial(): void {
  act({ t: "replayTutorial" });
}

export function dismissTip(id: string): void {
  if (useMeta.getState().save.flags.tips.includes(id)) return;
  act({ t: "tip", id });
}

/** Varredura de um estágio de 3 estrelas. */
export function sweep(index: number, times = 1): SweepOutcome {
  return act({ t: "sweep", index, times });
}

export function startStage(index: number): BattleState {
  return startFight({ mode: "stage", index });
}

export function startElite(index: number): BattleState {
  return startFight({ mode: "elite", index });
}

export function startProva(index: number): BattleState {
  return startFight({ mode: "event", prova: index });
}

/** De onde vem a luta: Carta Celeste, Nebulosa, Elite ou Prova do Evento. */
export type BattleMode = "stage" | "nebula" | "elite" | "event";

/** Entra na luta indicada. */
export function startFight(ref: FightRef): BattleState {
  return act({ t: "startFight", ref });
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
  if ((nebula && !nebula.played) || (stage && !stage.played) || (challenge && !challenge.played)) act({ t: "dropUnplayed" });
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
  // A luta que vale é a refeita no servidor (online, ele confere pelo registro e manda o save certo).
  const outcome: FightOutcome = act({ t: "finishFight", log: battle.log ?? [], final: battle });
  const save = useMeta.getState().save;
  (() => {
    if (outcome.mode === "nebula") {
      const { nebulaId, result } = outcome;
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
    if (outcome.mode === "elite") {
      const result = outcome.result;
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
    if (outcome.mode === "event") {
      const result = outcome.result;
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
    const result = outcome.result;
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
  })();
  return report!;
}

/** Entra numa Nebulosa e devolve a luta para a tela carregar. */
export function startNebula(nebulaId: string): BattleState {
  return startFight({ mode: "nebula", id: nebulaId });
}

/** Sai da luta em andamento (de qualquer modo), sem prêmio. */
export function abandonBattle(): void {
  act({ t: "abandonFight" });
}

/** Troca o save pelo de um código de exportação. Só no modo local (a conta online é do servidor). */
export function importSave(code: string): void {
  if (remote) throw new Error("conta online não importa código");
  const imported = importCode(code);
  update((save) => Object.assign(save, imported));
}

/** Recomeça do zero. Online, quem recomeça é o servidor (o save novo volta na resposta). */
export async function resetSave(): Promise<void> {
  if (remote) {
    await remote.ask({ t: "reset" });
    return;
  }
  update((save) => Object.assign(save, createDefaultSave(undefined)));
}

/** Ações que o app online não aplica sozinho (ver `SERVER_ONLY`). */
export const serverOnly = (action: AccountAction) => SERVER_ONLY.has(action.t);
