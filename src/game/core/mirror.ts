/**
 * Desafio Espelhado: o mesmo encontro e a mesma semente na semana para todos (a semana vira na
 * segunda, 0h de Brasília). Puro: o app monta a luta que vai jogar com estas funções, e o servidor
 * monta a mesma para conferir o `log` (`src/server/espelhado.ts`). Placar: vitória obrigatória,
 * depois menos turnos, depois mais HP em %.
 */
import { createBattle, type BattleState, type HeroSetup } from "./battle";
import { Rng } from "./rng";
import { STAGES } from "../data/campaign";
import { ENCOUNTERS } from "../data/encounters";

/** O desafio de uma semana (a linha `espelhado_semanas` do servidor). */
export interface MirrorChallenge {
  semana: number;
  /** Índice do estágio de onde vem o encontro (e o reforço dos inimigos). */
  estagio: number;
  encontro: string;
  semente: string;
  nivel: number;
  meta_turnos: number;
  inicio: string;
  fim: string;
}

const WEEK_MS = 7 * 86_400_000;
/** Semana 0: segunda, 14/12/2026, 0h de Brasília (03:00 UTC). */
export const MIRROR_EPOCH = Date.UTC(2026, 11, 14, 3);
/** De onde sai o encontro da semana: os estágios dos capítulos II a V. */
const POOL = STAGES.filter((s) => s.chapter >= 2 && s.chapter <= 5);
export const PLACAR_LIMITE = 50;

export const mirrorWeek = (now: Date) => Math.floor((now.getTime() - MIRROR_EPOCH) / WEEK_MS);

/** O desafio da semana, só do número dela. */
export function mirrorChallenge(semana: number): MirrorChallenge {
  const stage = Rng.fromSeed(`espelhado:${semana}`).pick(POOL);
  const inicio = MIRROR_EPOCH + semana * WEEK_MS;
  return {
    semana,
    estagio: stage.index,
    encontro: stage.encounterId,
    semente: `espelhado:${semana}:${stage.code}`,
    nivel: stage.level,
    meta_turnos: stage.turnGoal,
    inicio: new Date(inicio).toISOString(),
    fim: new Date(inicio + WEEK_MS).toISOString(),
  };
}

export function createMirrorBattle(semana: MirrorChallenge, heroes: HeroSetup[]): BattleState {
  const encounter = ENCOUNTERS[semana.encontro];
  const stage = STAGES[semana.estagio];
  if (!encounter || !stage) throw new Error(`desafio da semana ${semana.semana} sem encontro`);
  return createBattle({
    heroes,
    encounter: { ...encounter, turnGoal: semana.meta_turnos },
    seed: semana.semente,
    enemyLevel: semana.nivel,
    enemyBoost: stage.boost,
  }).state;
}

export interface MirrorScore {
  venceu: boolean;
  turnos: number;
  /** HP somado dos heróis no fim, em % do máximo (uma casa decimal). */
  hp_pct: number;
}

export function mirrorScore(battle: BattleState): MirrorScore {
  const heroes = battle.units.filter((u) => u.side === "hero");
  const max = heroes.reduce((s, u) => s + u.maxHp, 0);
  const hp = heroes.reduce((s, u) => s + Math.max(0, u.hp), 0);
  return { venceu: battle.phase === "won", turnos: battle.turn, hp_pct: max > 0 ? Math.round((1000 * hp) / max) / 10 : 0 };
}

/** `a` é melhor que `b` no placar. */
export function melhorQue(a: MirrorScore, b: MirrorScore): boolean {
  if (a.venceu !== b.venceu) return a.venceu;
  if (a.turnos !== b.turnos) return a.turnos < b.turnos;
  return a.hp_pct > b.hp_pct;
}
