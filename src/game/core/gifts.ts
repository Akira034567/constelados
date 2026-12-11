import { DAILY_LOGIN, dayNumber, PICKABLE_6, WELCOME_GIFTS, type GiftReward } from "../data/gifts";
import type { HeroId } from "../data/heroes";
import { grantHero, type Grant } from "./collection";
import type { SaveData } from "./save";

/** Soma os recursos do presente no save (o ★6 à escolha é entregue à parte). */
function apply(save: SaveData, reward: GiftReward): void {
  save.fragments += reward.fragments ?? 0;
  save.elixirs += reward.elixirs ?? 0;
  save.dust += reward.dust ?? 0;
  save.astrolabes += reward.astrolabes ?? 0;
}

// ------------------------------------------------------------------ login diário

/** O presente de hoje ainda não foi recebido. */
export const dailyReady = (save: Pick<SaveData, "daily">, now = new Date()) => save.daily.lastDay < dayNumber(now);

/** Qual dia da semana de presentes vem agora (0 a 6). */
export const dailyStep = (save: Pick<SaveData, "daily">) => save.daily.count % DAILY_LOGIN.length;

/** Recebe o presente de hoje. Muta o save e devolve o que entregou. */
export function claimDaily(save: SaveData, now = new Date()): GiftReward {
  if (!dailyReady(save, now)) throw new Error("o presente de hoje já foi recebido");
  const reward = DAILY_LOGIN[dailyStep(save)]!;
  apply(save, reward);
  save.daily = { lastDay: dayNumber(now), count: save.daily.count + 1 };
  return reward;
}

// ------------------------------------------------------------------ Boas-vindas (conta nova)

/** As Boas-vindas ainda têm presente por receber. */
export const welcomeOpen = (save: Pick<SaveData, "welcome">) => save.welcome.claimed < WELCOME_GIFTS.length;

/** Há presente das Boas-vindas para hoje (um por dia). */
export const welcomeReady = (save: Pick<SaveData, "welcome">, now = new Date()) => welcomeOpen(save) && save.welcome.lastDay < dayNumber(now);

/** O próximo presente das Boas-vindas (o de hoje, ou o de amanhã se o de hoje já saiu). */
export const welcomeNext = (save: Pick<SaveData, "welcome">) => WELCOME_GIFTS[save.welcome.claimed] ?? null;

/**
 * Recebe o presente das Boas-vindas de hoje. O último pede `pick`, o ★6 escolhido: novo na coleção,
 * ou mais um Despertar se o jogador já o tiver. Muta o save.
 */
export function claimWelcome(save: SaveData, now = new Date(), pick?: HeroId): { reward: GiftReward; day: number; grant: Grant | null } {
  if (!welcomeReady(save, now)) throw new Error(welcomeOpen(save) ? "o presente de hoje já foi recebido" : "as Boas-vindas acabaram");
  const day = save.welcome.claimed + 1;
  const reward = WELCOME_GIFTS[save.welcome.claimed]!;
  let grant: Grant | null = null;
  if (reward.pick6) {
    if (!pick || !PICKABLE_6.includes(pick)) throw new Error("escolha um ★6");
    grant = grantHero(save, pick, now);
  }
  apply(save, reward);
  save.welcome = { claimed: day, lastDay: dayNumber(now) };
  return { reward, day, grant };
}
