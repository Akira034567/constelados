import type { RngState } from "../rng";
import type { HeroSetup } from "../battle/battle";
import type { BattleEvent, BattleState, Command } from "../battle/types";

/** Os dois lados do duelo: 0 embaixo, 1 em cima (no referencial absoluto). */
export type DuelTeam = 0 | 1;

export interface DuelSetup {
  /** Os esquadrões (1 a 4 heróis cada; `slot` escolhe a vaga, como no PvE). */
  teams: [HeroSetup[], HeroSetup[]];
  /** Id de uma arena de `data/arenas.ts`. */
  arena: string;
  seed: RngState | string;
  /** Quem abre o duelo (e toda rodada): joga 1 ação na primeira vez; depois, 2 para cada um. */
  first: DuelTeam;
}

/** Por que o duelo acabou. */
export type DuelEnd = "elimination" | "score" | "resign" | "timeout";

/** Comandos do motor no duelo (o fim da rodada é do duelo: `endTurn` não vale). */
export type EngineCommand = Exclude<Command, { type: "endTurn" }>;

/**
 * O que um time manda. Os comandos do motor (`move`, `skill`, `transform`) vêm nas casas da VISTA do
 * time (`duelView`): para o time 1, girada 180°.
 */
export type DuelCommand =
  | EngineCommand
  /** Começa a ativação de um herói (qualquer peça dele; nos Gêmeos, Castor ou Pólux). */
  | { type: "activate"; unitId: string }
  /** Desfaz o que o herói ativo fez, enquanto ele ainda não agiu (volta ao começo da ativação). */
  | { type: "undo" }
  /** Encerra a ativação do herói ativo. Sobrando ação (e herói por ativar), a vez continua. */
  | { type: "finish" }
  /** Encerra a vez: conclui o herói ativo, se houver, e abre mão das ações que sobram. */
  | { type: "pass" }
  /** O relógio da vez acabou (quem manda é o servidor): encerra a vez, como `pass`. */
  | { type: "timeout" }
  /** Desistência: vale a qualquer momento, na vez de qualquer um. */
  | { type: "resign" };

export interface DuelState {
  /** A luta, sempre no referencial absoluto (o time 0 embaixo). `battle.turn` é a rodada. */
  battle: BattleState;
  arena: string;
  /** Rodada atual (1 a `DUEL_ROUNDS`): uma vez de cada time, `first` primeiro. */
  round: number;
  first: DuelTeam;
  /** De quem é a vez. */
  turn: DuelTeam;
  /** Ações que o time da vez ainda pode começar (a do herói ativo já foi gasta). */
  actions: number;
  /** O herói em ativação (a peça principal: o Castor, nos Gêmeos), ou null. */
  active: string | null;
  /** Heróis (peça principal) já ativados nesta vez, do time da vez: não ativam de novo até a próxima. */
  used: string[];
  /** Tempos esgotados seguidos de cada time. */
  timeouts: [number, number];
  /** A luta no começo da ativação, para `undo`; null depois que o herói agiu (ou sem ativação). */
  undo: BattleState | null;
  winner: DuelTeam | "draw" | null;
  end: DuelEnd | null;
  /** Os comandos aceitos, na ordem, como foram mandados (com o time): refazem o duelo (`replayDuel`). */
  log: { team: DuelTeam; cmd: DuelCommand }[];
}

/** Eventos do duelo: os da luta (no referencial absoluto) e os de turno. */
export type DuelEvent =
  | BattleEvent
  | { t: "activate"; team: DuelTeam; id: string }
  | { t: "finish"; team: DuelTeam; id: string }
  /** O time encerrou a vez abrindo mão de ações. */
  | { t: "pass"; team: DuelTeam }
  | { t: "timeout"; team: DuelTeam; streak: number }
  | { t: "undo"; team: DuelTeam; id: string }
  /** Vez nova: de quem é e quantas ações tem. */
  | { t: "turn"; team: DuelTeam; actions: number }
  /** Rodada nova. `eclipse`: o dano do Eclipse nas casas tomadas no fim dela (0: ainda não avançou). */
  | { t: "round"; round: number; eclipse: number }
  | { t: "end"; winner: DuelTeam | "draw"; reason: DuelEnd };

export interface DuelStep {
  state: DuelState;
  events: DuelEvent[];
}
