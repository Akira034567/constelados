/**
 * Ações de conta: toda mudança do save passa por aqui, como uma ação serializável. A mesma função pura
 * roda no app (previsão imediata) e no servidor (a que vale, com o relógio dele). Só o servidor (ou o
 * modo local, sem conta) sorteia invocações, e só o servidor refaz a luta pelo registro de comandos
 * antes de pagar. Ver docs/MULTIJOGADOR.md, "Contas".
 */
import { replayBattle, type BattleState, type Command } from "./battle";
import { finishStage, startStage, sweepStage, type StageOutcome, type SweepOutcome } from "./campaign";
import {
  chooseStarter,
  claimSparkHero,
  performPulls,
  setSquad,
  setTeam,
  type BannerSlot,
  type Grant,
  type RevealedPull,
} from "./collection";
import { finishElite, startElite, type EliteOutcome } from "./elite";
import { finishProva, startProva, type ProvaOutcome } from "./event";
import { claimDaily, claimWelcome } from "./gifts";
import { finishNebula, nebulaDust, nebulaElixirs, startNebula, type NebulaOutcome } from "./nebula";
import { ascend, feedElixirs, grantXp, type ElixirUse, type XpGain } from "./progression";
import { seedState, type RngState } from "./rng";
import { createDefaultSave, dropUnplayedBattle, sanitizeSave, type SaveData, type Settings, type Squad, type TutorialFlags } from "./save";
import { buyItem } from "./shop";
import type { BannerDef } from "../data/banners";
import { replayReward, STAGES } from "../data/campaign";
import { nebulaById } from "../data/nebulae";
import { battleXp } from "../data/progression";
import type { GiftReward } from "../data/gifts";
import type { HeroId } from "../data/heroes";
import type { ShopItem } from "../data/shop";

/** Que luta começar. */
export type FightRef =
  | { mode: "stage"; index: number }
  | { mode: "nebula"; id: string }
  | { mode: "elite"; index: number }
  | { mode: "event"; prova: number };

export type AccountAction =
  | { t: "pull"; slot: BannerSlot; count: number }
  | { t: "claimSpark" }
  | { t: "chooseStarter"; bannerId: HeroId }
  | { t: "setSquad"; squad: Squad }
  /** Monta um dos times e, se ele tiver alguém, o escolhe para a próxima luta. */
  | { t: "setTeam"; team: number; squad: Squad }
  | { t: "ascend"; heroId: HeroId }
  | { t: "levelUp"; heroId: HeroId; target: number }
  | { t: "buy"; itemId: string }
  | { t: "claimDaily" }
  | { t: "claimWelcome"; pick?: HeroId }
  | { t: "settings"; patch: Partial<Settings> }
  | { t: "tutorial"; step: keyof TutorialFlags }
  | { t: "skipTutorial" }
  | { t: "replayTutorial" }
  | { t: "tip"; id: string }
  | { t: "sweep"; index: number; times: number }
  | { t: "startFight"; ref: FightRef }
  /**
   * Fim da luta em andamento. `log`: os comandos do jogador desde o começo (o servidor refaz a luta
   * com eles). `final`: a luta como terminou no aparelho; só o app usa, e ela não sobe.
   */
  | { t: "finishFight"; log: Command[]; final?: BattleState }
  | { t: "abandonFight" }
  /** Desiste de uma luta em que ainda não se fez nada (o contador volta: entrar de novo dá a mesma luta). */
  | { t: "dropUnplayed" }
  | { t: "reset" };

export type ActionType = AccountAction["t"];

export interface ActionContext {
  now: Date;
  /** O servidor: sorteia invocações, refaz a luta antes de pagar e cria a conta nova. */
  authority: boolean;
  /** Modo local (sem conta): o aparelho é a própria autoridade do save, mas não refaz lutas. */
  local?: boolean;
}

/** O que o servidor guarda e o app nunca vê: o estado do sorteio do gacha. */
export interface AccountSecret {
  gachaRng: RngState;
}

export type FightOutcome =
  | { mode: "stage"; battle: BattleState; result: StageOutcome }
  | { mode: "nebula"; battle: BattleState; nebulaId: string; result: NebulaOutcome }
  | { mode: "elite"; battle: BattleState; result: EliteOutcome }
  | { mode: "event"; battle: BattleState; result: ProvaOutcome };

export interface ActionResults {
  pull: { banner: BannerDef; results: RevealedPull[] };
  claimSpark: Grant;
  chooseStarter: void;
  setSquad: void;
  setTeam: void;
  ascend: number;
  levelUp: ElixirUse;
  buy: { item: ShopItem; grant: Grant | null };
  claimDaily: GiftReward;
  claimWelcome: { reward: GiftReward; day: number; grant: Grant | null };
  settings: void;
  tutorial: void;
  skipTutorial: void;
  replayTutorial: void;
  tip: void;
  sweep: SweepOutcome;
  startFight: BattleState;
  finishFight: FightOutcome;
  abandonFight: void;
  dropUnplayed: boolean;
  reset: void;
}

/** Ação que precisa do servidor (o app não tem como prever o resultado). */
export class NeedsServerError extends Error {
  constructor(what: string) {
    super(`${what} precisa do servidor`);
    this.name = "NeedsServerError";
  }
}

/** Ações que o app online não aplica sozinho: espera a resposta do servidor. */
export const SERVER_ONLY: ReadonlySet<ActionType> = new Set<ActionType>(["pull", "reset"]);

/**
 * Aplica a ação ao save (muta) e devolve o resultado. Lança erro quando a ação não vale (estágio
 * fechado, Fragmentos que faltam, luta forjada...): o servidor recusa a ação, e o app descarta.
 */
export function applyAction<A extends AccountAction>(save: SaveData, action: A, ctx: ActionContext): ActionResults[A["t"]] {
  return run(save, action, ctx) as ActionResults[A["t"]];
}

function run(save: SaveData, action: AccountAction, ctx: ActionContext): ActionResults[ActionType] {
  const { now } = ctx;
  const decides = ctx.authority || !!ctx.local;
  switch (action.t) {
    case "pull":
      if (!decides) throw new NeedsServerError("invocar");
      return performPulls(save, action.slot, action.count, now);
    case "claimSpark":
      return claimSparkHero(save, now);
    case "chooseStarter":
      return chooseStarter(save, action.bannerId);
    case "setSquad":
      return setSquad(save, action.squad);
    case "setTeam":
      return setTeam(save, action.team, action.squad);
    case "ascend":
      return ascend(save, action.heroId);
    case "levelUp":
      return feedElixirs(save, action.heroId, action.target);
    case "buy":
      return buyItem(save, action.itemId, now);
    case "claimDaily":
      return claimDaily(save, now);
    case "claimWelcome":
      return claimWelcome(save, now, action.pick);
    case "settings":
      Object.assign(save.settings, pickSettings(action.patch));
      return;
    case "tutorial":
      save.tutorial[action.step] = true;
      return;
    case "skipTutorial":
      save.tutorial = { intro: true, battle: true, level: true };
      return;
    case "replayTutorial":
      save.tutorial = { intro: false, battle: false, level: false };
      save.flags.tips = [];
      return;
    case "tip":
      if (!save.flags.tips.includes(action.id)) save.flags.tips = [...save.flags.tips, String(action.id).slice(0, 64)];
      return;
    case "sweep":
      return sweepStage(save, action.index, action.times, now);
    case "startFight":
      return startFight(save, action.ref, now);
    case "finishFight":
      return finishFight(save, action, ctx);
    case "abandonFight":
      save.nebula = null;
      save.stage = null;
      save.challenge = null;
      return;
    case "dropUnplayed":
      return dropUnplayedBattle(save);
    case "reset": {
      if (!decides) throw new NeedsServerError("recomeçar a conta");
      const fresh = ctx.authority ? newAccountSave(randomToken(), now) : createDefaultSave(undefined, now);
      for (const k of Object.keys(save) as (keyof SaveData)[]) delete save[k];
      Object.assign(save, fresh);
      return;
    }
  }
}

/** Só as chaves conhecidas, com o tipo certo (o servidor não grava o que vier). */
function pickSettings(patch: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (patch.quality === "low" || patch.quality === "medium" || patch.quality === "high") out.quality = patch.quality;
  if (typeof patch.reducedMotion === "boolean") out.reducedMotion = patch.reducedMotion;
  if (typeof patch.sound === "boolean") out.sound = patch.sound;
  if (typeof patch.haptics === "boolean") out.haptics = patch.haptics;
  if (patch.battleSpeed === 1 || patch.battleSpeed === 2 || patch.battleSpeed === 3) out.battleSpeed = patch.battleSpeed;
  return out;
}

export function startFight(save: SaveData, ref: FightRef, now: Date): BattleState {
  switch (ref.mode) {
    case "stage":
      return startStage(save, ref.index);
    case "nebula":
      return startNebula(save, ref.id);
    case "elite":
      return startElite(save, ref.index);
    case "event":
      return startProva(save, ref.prova, now);
  }
}

/** A luta em andamento, de qualquer modo. */
export const currentFight = (save: SaveData): BattleState | null =>
  save.nebula?.battle ?? save.stage?.battle ?? save.challenge?.battle ?? null;

const ended = (b: BattleState) => b.phase === "won" || b.phase === "lost";

function finishFight(save: SaveData, action: Extract<AccountAction, { t: "finishFight" }>, ctx: ActionContext): FightOutcome {
  const current = currentFight(save);
  if (!current) throw new Error("nenhuma luta em andamento");
  // No servidor a luta guardada é a inicial (o aparelho joga sozinho): o que vale é refazê-la.
  const battle = ctx.authority ? replayBattle(current, action.log ?? []) : (action.final ?? current);
  if (!ended(battle)) throw new Error("a luta ainda não terminou");
  if (save.nebula) {
    const nebulaId = save.nebula.nebulaId;
    const result = finishNebula(save, battle);
    if (result.won) save.stats.battlesWon++;
    return { mode: "nebula", battle, nebulaId, result };
  }
  if (save.challenge?.kind === "elite") return { mode: "elite", battle, result: finishElite(save, battle) };
  if (save.challenge?.kind === "event") return { mode: "event", battle, result: finishProva(save, battle) };
  return { mode: "stage", battle, result: finishStage(save, battle) };
}

// ------------------------------------------------------------------ conta no servidor

/** Texto aleatório de criptografia (semente de conta e do gacha). */
export function randomToken(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Save de conta nova no servidor. O sorteio do gacha nasce de um segredo próprio, não da semente do
 * save (que o app conhece): sem isso, dava para prever as invocações a partir do save.
 */
export function newAccountSave(seed: string, now: Date, gachaSeed = randomToken()): SaveData {
  const save = createDefaultSave(seed, now);
  save.gacha.rng = seedState(`gacha:${gachaSeed}`);
  return save;
}

/** Sobe um save do aparelho (uma vez por conta): sanitiza, tira luta em andamento e ressorteia o gacha. */
export function importSave(raw: unknown, now: Date, gachaSeed = randomToken()): SaveData {
  const save = sanitizeSave(raw, now);
  save.stage = null;
  save.nebula = null;
  save.challenge = null;
  save.gacha.rng = seedState(`gacha:${gachaSeed}`);
  return save;
}

const ZERO_RNG: RngState = [0, 0, 0, 0];

/** O save que o app recebe (sem o sorteio do gacha) e o segredo que fica no servidor. */
export function splitSecret(save: SaveData): { save: SaveData; secret: AccountSecret } {
  const copy = structuredClone(save);
  const secret: AccountSecret = { gachaRng: [...copy.gacha.rng] as RngState };
  copy.gacha.rng = [...ZERO_RNG] as RngState;
  return { save: copy, secret };
}

export function joinSecret(save: SaveData, secret: AccountSecret): SaveData {
  const copy = structuredClone(save);
  copy.gacha.rng = [...secret.gachaRng] as RngState;
  return copy;
}

// ------------------------------------------------------------------ cooperativo

/** Bônus de Elixires da Expedição a dois sobre a recompensa de repetição. */
export const COOP_ELIXIR_BONUS = 0.5;

/** Raide do Eclipse: o que a primeira vitória da semana paga a cada jogador. */
export const RAID_REWARD = { dust: 120, astrolabes: 40 } as const;

export interface CoopReward {
  fragments: number;
  elixirs: number;
  dust: number;
  astrolabes: number;
  xp: XpGain[];
}

/**
 * Recompensa de um jogador no cooperativo (o servidor paga a cada um, no save dele). Expedição: a de
 * repetição do estágio ou a da Nebulosa, com +50% de Elixires, e experiência para os heróis que ele
 * levou; não mexe no progresso. Raide: só a primeira vitória da semana paga (o servidor sabe qual é).
 */
export function coopReward(
  save: SaveData,
  mode: "expedicao" | "raide",
  ref: FightRef | null,
  won: boolean,
  _now: Date,
  opts: { heroIds?: HeroId[]; firstOfWeek?: boolean } = {},
): CoopReward {
  const reward: CoopReward = { fragments: 0, elixirs: 0, dust: 0, astrolabes: 0, xp: [] };
  if (!won) return reward;
  const fighters = (opts.heroIds ?? []).filter((id) => save.roster[id]);
  if (mode === "raide") {
    if (!opts.firstOfWeek) return reward;
    reward.dust = RAID_REWARD.dust;
    reward.astrolabes = RAID_REWARD.astrolabes;
  } else if (ref?.mode === "stage") {
    const stage = STAGES[ref.index];
    if (!stage) throw new Error(`estágio ${ref.index} não existe`);
    const base = replayReward(stage);
    reward.fragments = base.fragments;
    reward.elixirs = Math.round(base.elixirs * (1 + COOP_ELIXIR_BONUS));
    reward.xp = grantXp(save, fighters, battleXp(stage.level, stage.boss));
  } else if (ref?.mode === "nebula") {
    const nebula = nebulaById(ref.id);
    if (!nebula) throw new Error(`nebulosa ${ref.id} não existe`);
    reward.dust = nebulaDust(nebula, false);
    reward.elixirs = Math.round(nebulaElixirs(nebula, false) * (1 + COOP_ELIXIR_BONUS));
    reward.xp = grantXp(save, fighters, battleXp(nebula.level));
  } else {
    throw new Error("a Expedição a dois é de estágio ou de Nebulosa");
  }
  save.fragments += reward.fragments;
  save.elixirs += reward.elixirs;
  save.dust += reward.dust;
  save.astrolabes += reward.astrolabes;
  if (won) save.stats.battlesWon++;
  return reward;
}
