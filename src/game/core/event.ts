import { ENCOUNTERS } from "../data/encounters";
import { BLESSING, blessedIn, EVENT_MILESTONES, eventAt, eventByKey, PROVA_STAR_ASTROLABES, type EventDef, type Milestone, type ProvaDef } from "../data/events";
import { HEROES, MAGNITUDE, type HeroId } from "../data/heroes";
import { battleXp } from "../data/progression";
import { createBattle, type BattleState } from "./battle";
import { squadSetup } from "./party";
import { grantXp, type XpGain } from "./progression";
import { seedState } from "./rng";
import { battleInProgress, squadIds, type EventProgress, type SaveData } from "./save";

/** O progresso deste Evento (o de uma janela anterior não vale: começa do zero). */
export function eventProgress(save: Pick<SaveData, "event">, event: EventDef): EventProgress {
  return save.event.key === event.key ? save.event : { key: event.key, stars: [], claimed: [] };
}

/** Estrelas somadas das cinco Provas. */
export const eventStars = (progress: EventProgress) => progress.stars.reduce((sum, n) => sum + n, 0);

/** A primeira Prova começa aberta; as outras, depois de vencer a anterior. */
export const provaUnlocked = (progress: EventProgress, index: number) => index === 0 || (progress.stars[index - 1] ?? 0) > 0;

/** Magnitude da formação: ★3 = 1, ★4 = 2, ★5 = 3, ★6 = 4. */
export const squadMagnitude = (save: SaveData) => squadIds(save.squad).reduce((sum, id) => sum + MAGNITUDE[HEROES[id].rarity], 0);

/** Estrelas de uma Prova: vencer; dentro da meta de turnos; Magnitude até o teto. */
export function provaStars(battle: BattleState, prova: ProvaDef, magnitude: number): number {
  if (battle.phase !== "won") return 0;
  return 1 + (battle.turn <= battle.turnGoal ? 1 : 0) + (magnitude <= prova.magnitudeCap ? 1 : 0);
}

/**
 * Entra numa Prova do Evento de agora: a formação de HP cheio, e os heróis do banner em destaque
 * com a bênção. Muta o save e devolve a batalha.
 */
export function startProva(save: SaveData, index: number, now = new Date()): BattleState {
  const event = eventAt(now);
  const prova = event.provas[index];
  if (!prova || !provaUnlocked(eventProgress(save, event), index)) throw new Error(`prova ${index} fechada`);
  if (battleInProgress(save)) throw new Error("já há uma luta em andamento");
  const heroes = squadSetup(save).map((h) => (blessedIn(event, h.heroId) ? { ...h, atk: h.atk + BLESSING.atk, shield: (h.shield ?? 0) + BLESSING.shield } : h));
  if (heroes.length === 0) throw new Error("prova sem esquadrão");
  const { state } = createBattle({
    heroes,
    encounter: { ...ENCOUNTERS[prova.encounterId]!, turnGoal: prova.turnGoal },
    seed: seedState(`${save.seed}:p${save.challengeCount}:${event.key}:${index}`),
    enemyLevel: prova.level,
  });
  save.challenge = { kind: "event", eventKey: event.key, prova: index, magnitude: squadMagnitude(save), battle: state, played: false };
  save.challengeCount++;
  return state;
}

export interface ProvaOutcome {
  event: EventDef;
  prova: ProvaDef;
  won: boolean;
  stars: number;
  newStars: number[];
  firstClear: boolean;
  goalMet: boolean;
  magnitudeMet: boolean;
  fragments: number;
  astrolabes: number;
  elixirs: number;
  xp: XpGain[];
  /** Marcos que esta luta alcançou (já entregues). */
  milestones: Milestone[];
  /** A Prova que esta vitória abriu. */
  unlocked: ProvaDef | null;
}

/** Fim da Prova: prêmios, estrelas e os marcos do Evento alcançados. Muta o save. */
export function finishProva(save: SaveData, battle: BattleState): ProvaOutcome {
  const current = save.challenge;
  const event = current?.kind === "event" ? eventByKey(current.eventKey) : null;
  const prova = current?.kind === "event" ? event?.provas[current.prova] : undefined;
  if (!current || current.kind !== "event" || !event || !prova) throw new Error("nenhuma Prova em andamento");
  const won = battle.phase === "won";
  const stars = provaStars(battle, prova, current.magnitude);
  // A luta vale para o Evento em que começou (mesmo que o destaque tenha trocado no meio).
  const progress = eventProgress(save, event);
  const before = progress.stars[prova.index] ?? 0;
  const firstClear = won && before === 0;
  const newStars: number[] = [];
  const milestones: Milestone[] = [];
  let fragments = 0;
  let astrolabes = 0;
  let elixirs = 0;
  let xp: XpGain[] = [];
  if (won) {
    if (firstClear) {
      fragments += prova.fragments;
      astrolabes += prova.astrolabes;
    } else elixirs += prova.replayElixirs;
    for (let star = Math.max(2, before + 1); star <= stars; star++) {
      newStars.push(star);
      astrolabes += PROVA_STAR_ASTROLABES;
    }
    const stored = [...progress.stars];
    while (stored.length <= prova.index) stored.push(0);
    stored[prova.index] = Math.max(before, stars);
    const claimed = [...progress.claimed];
    const total = stored.reduce((sum, n) => sum + n, 0);
    EVENT_MILESTONES.forEach((m, i) => {
      if (total < m.stars || claimed.includes(i)) return;
      claimed.push(i);
      milestones.push(m);
      fragments += m.fragments ?? 0;
      astrolabes += m.astrolabes ?? 0;
      if (m.spark) save.gacha.spark[event.banner.id] = (save.gacha.spark[event.banner.id] ?? 0) + m.spark;
    });
    save.event = { key: event.key, stars: stored, claimed };
    save.fragments += fragments;
    save.astrolabes += astrolabes;
    save.elixirs += elixirs;
    save.stats.battlesWon++;
    const fighters = battle.units.filter((u) => u.side === "hero" && u.kind in HEROES).map((u) => u.kind as HeroId);
    xp = grantXp(save, fighters, battleXp(prova.level));
  }
  save.challenge = null;
  return {
    event,
    prova,
    won,
    stars,
    newStars,
    firstClear,
    goalMet: won && battle.turn <= battle.turnGoal,
    magnitudeMet: current.magnitude <= prova.magnitudeCap,
    fragments,
    astrolabes,
    elixirs,
    xp,
    milestones,
    unlocked: firstClear ? (event.provas[prova.index + 1] ?? null) : null,
  };
}
