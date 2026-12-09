import { ENCOUNTERS, ENCOUNTERS_BY_TIER, type EncounterDef } from "../data/encounters";
import { heroStats, type HeroId } from "../data/heroes";
import { battleXp } from "../data/progression";
import { skyByTier } from "../data/skies";
import { createBattle, type BattleState } from "./battle";
import { Rng, seedState, type RngState } from "./rng";

export type NodeKind = "combat" | "sanctuary" | "boss";

export interface RunNode {
  id: string;
  layer: number;
  /** Posição horizontal no mapa, em [0, 1]. */
  lane: number;
  kind: NodeKind;
  encounterId?: string;
  next: string[];
}

export interface PartyMember {
  heroId: HeroId;
  hp: number;
  maxHp: number;
  atk: number;
  move: number;
  /** Despertares (ligam os poderes especiais em batalha). */
  awakening: number;
  level: number;
  ascension: number;
  /** Escudo inicial de cada luta (Ascensão). */
  shield: number;
  /** Vaga da formação: a casa onde entra em toda luta, mesmo que um colega tenha caído. */
  slot: number;
}

/** Como o herói está na coleção, mais a vaga dele na formação. */
export interface RunHero {
  heroId: HeroId;
  awakening: number;
  level?: number;
  ascension?: number;
  slot?: number;
}

export interface RunState {
  seed: string;
  rng: RngState;
  nodes: RunNode[];
  /** Último nó concluído; `null` antes do primeiro. */
  at: string | null;
  visited: string[];
  party: PartyMember[];
  battle: BattleState | null;
  battleNode: string | null;
  earned: number;
  goalsMet: number;
  status: "active" | "won" | "lost";
  /** Céu (dificuldade) da expedição, 1–5. */
  sky: number;
  /** Nível de todos os inimigos da expedição. */
  enemyLevel: number;
}

export const REWARDS = {
  combat: 60,
  boss: 300,
  /** Bônus por vencer dentro da meta de turnos. */
  combatGoal: 40,
  bossGoal: 100,
  /** Primeira vez que o Eclipse cai. */
  firstBossClear: 500,
};

export const SANCTUARY_HEAL = 0.5;
export const SANCTUARY_REVIVE = 0.3;

/** Membro da expedição com a vida cheia. */
export function partyMember(hero: RunHero, i = 0): PartyMember {
  const level = hero.level ?? 1;
  const ascension = hero.ascension ?? 0;
  const stats = heroStats(hero.heroId, hero.awakening, level, ascension);
  return {
    heroId: hero.heroId,
    hp: stats.hp,
    maxHp: stats.hp,
    atk: stats.atk,
    move: stats.move,
    shield: stats.shield,
    awakening: hero.awakening,
    level,
    ascension,
    slot: hero.slot ?? i,
  };
}

export function createRun(squad: RunHero[], seed: string, sky = 1): RunState {
  if (squad.length === 0) throw new Error("expedição sem esquadrão");
  const rng = Rng.fromSeed(`${seed}:mapa`);
  const nodes = generateMap(rng);
  const def = skyByTier(sky);
  return {
    seed,
    rng: rng.state,
    nodes,
    at: null,
    visited: [],
    party: squad.map(partyMember),
    battle: null,
    battleNode: null,
    earned: 0,
    goalsMet: 0,
    status: "active",
    sky: def.tier,
    enemyLevel: def.enemyLevel,
  };
}

/**
 * Leva para a expedição o que mudou fora dela: níveis ganhos, Ascensões, Despertares e a vaga de
 * cada um na formação. O HP sobe junto com o máximo (quem caiu continua caído).
 */
export function syncParty(run: RunState, heroes: RunHero[]): RunState {
  const party = run.party.map((m) => {
    const hero = heroes.find((h) => h.heroId === m.heroId);
    if (!hero) return m;
    const fresh = partyMember({ ...hero, slot: hero.slot ?? m.slot });
    const gained = fresh.maxHp - m.maxHp;
    return { ...fresh, hp: m.hp > 0 ? Math.max(1, Math.min(fresh.maxHp, m.hp + gained)) : 0 };
  });
  return { ...run, party };
}

/**
 * Cinco camadas: Combate → 2 Combates → 2 Combates → Santuário → Chefe. Cada nó da camada 1 leva
 * ao da mesma raia na camada 2, e um atalho cruzado sorteado dá a escolha de rota.
 */
function generateMap(rng: Rng): RunNode[] {
  const tier1 = rng.shuffle(ENCOUNTERS_BY_TIER(1));
  const tier2 = rng.shuffle(ENCOUNTERS_BY_TIER(2));
  const pick = (list: EncounterDef[], i: number) => list[i % list.length]!.id;
  const cross = rng.next() < 0.5;
  return [
    { id: "n0", layer: 0, lane: 0.5, kind: "combat", encounterId: pick(tier1, 0), next: ["n1a", "n1b"] },
    { id: "n1a", layer: 1, lane: 0.25, kind: "combat", encounterId: pick(tier1, 1), next: cross ? ["n2a", "n2b"] : ["n2a"] },
    { id: "n1b", layer: 1, lane: 0.75, kind: "combat", encounterId: pick(tier2, 0), next: cross ? ["n2b"] : ["n2a", "n2b"] },
    { id: "n2a", layer: 2, lane: 0.25, kind: "combat", encounterId: pick(tier2, 1), next: ["n3"] },
    { id: "n2b", layer: 2, lane: 0.75, kind: "combat", encounterId: pick(tier2, 2), next: ["n3"] },
    { id: "n3", layer: 3, lane: 0.5, kind: "sanctuary", next: ["n4"] },
    { id: "n4", layer: 4, lane: 0.5, kind: "boss", encounterId: "eclipse", next: [] },
  ];
}

export const nodeById = (run: RunState, id: string) => run.nodes.find((n) => n.id === id);

/** Nós que o jogador pode escolher agora. */
export function nextNodes(run: RunState): RunNode[] {
  if (run.status !== "active" || run.battle) return [];
  if (run.at === null) return run.nodes.filter((n) => n.layer === 0);
  const current = nodeById(run, run.at);
  return current ? current.next.map((id) => nodeById(run, id)!).filter(Boolean) : [];
}

export const aliveParty = (run: RunState) => run.party.filter((m) => m.hp > 0);

/** Entra num nó de luta: monta a batalha com quem ainda está de pé. */
export function enterBattle(run: RunState, nodeId: string): RunState {
  const node = nextNodes(run).find((n) => n.id === nodeId);
  if (!node || !node.encounterId) throw new Error(`nó ${nodeId} indisponível`);
  const fighters = aliveParty(run);
  const { state } = createBattle({
    heroes: fighters.map((m) => ({
      heroId: m.heroId,
      hp: m.hp,
      maxHp: m.maxHp,
      atk: m.atk,
      move: m.move,
      awakening: m.awakening,
      level: m.level,
      shield: m.shield,
      slot: m.slot,
    })),
    encounter: ENCOUNTERS[node.encounterId]!,
    seed: seedState(`${run.seed}:${nodeId}`),
    enemyLevel: run.enemyLevel,
  });
  return { ...run, battle: state, battleNode: nodeId };
}

export interface BattleOutcome {
  run: RunState;
  won: boolean;
  goalMet: boolean;
  reward: number;
  bossCleared: boolean;
  /** Experiência de cada herói que entrou na luta (0 na derrota). */
  xp: number;
  fighters: HeroId[];
}

/** Arredonda para múltiplos de 5, para os prêmios multiplicados ficarem redondos. */
const round5 = (n: number) => Math.round(n / 5) * 5;

/** `firstBossClear`: é a primeira vez que o jogador vence o Eclipse deste Céu. */
export function finishBattle(run: RunState, battle: BattleState, firstBossClear: boolean): BattleOutcome {
  const node = run.battleNode ? nodeById(run, run.battleNode) : undefined;
  if (!node) throw new Error("nenhuma luta em andamento");
  const won = battle.phase === "won";
  const goalMet = won && battle.turn <= battle.turnGoal;
  const isBoss = node.kind === "boss";

  const party = run.party.map((m) => {
    const unit = battle.units.find((u) => u.id === `h:${m.heroId}`);
    return unit ? { ...m, hp: unit.hp } : m;
  });
  const multiplier = skyByTier(run.sky ?? 1).reward;
  let reward = 0;
  if (won) {
    reward += round5((isBoss ? REWARDS.boss : REWARDS.combat) * multiplier);
    if (goalMet) reward += round5((isBoss ? REWARDS.bossGoal : REWARDS.combatGoal) * multiplier);
    if (isBoss && firstBossClear) reward += REWARDS.firstBossClear;
  }
  const fighters = battle.units.filter((u) => u.side === "hero").map((u) => u.kind as HeroId);
  return {
    run: {
      ...run,
      party,
      battle: null,
      battleNode: null,
      at: won ? node.id : run.at,
      visited: won ? [...run.visited, node.id] : run.visited,
      earned: run.earned + reward,
      goalsMet: run.goalsMet + (goalMet ? 1 : 0),
      status: !won ? "lost" : isBoss ? "won" : "active",
    },
    won,
    goalMet,
    reward,
    bossCleared: won && isBoss,
    xp: won ? battleXp(run.enemyLevel ?? 1, isBoss) : 0,
    fighters,
  };
}

/** Santuário: cura metade do HP máximo de quem está de pé e levanta os caídos com 30%. */
export function visitSanctuary(run: RunState, nodeId: string): RunState {
  const node = nextNodes(run).find((n) => n.id === nodeId);
  if (!node || node.kind !== "sanctuary") throw new Error(`santuário ${nodeId} indisponível`);
  const party = run.party.map((m) => {
    if (m.hp <= 0) return { ...m, hp: Math.max(1, Math.ceil(m.maxHp * SANCTUARY_REVIVE)) };
    return { ...m, hp: Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * SANCTUARY_HEAL)) };
  });
  return { ...run, party, at: node.id, visited: [...run.visited, node.id] };
}
