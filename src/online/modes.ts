import type { Command } from "../game/core/battle";
import type { FightRef } from "../game/core/account";
import type { MirrorChallenge } from "../game/core/mirror";
import type { League } from "../game/core/rating";
import type { HeroId } from "../game/data/heroes";
import { call } from "./api";

/*
 * As rotas dos modos online (servidor: src/server/*.ts; contrato em docs/MULTIJOGADOR.md, "Rotas").
 * Os nomes dos campos são os do servidor, em português.
 */

export { leagueOf, PROVISIONAL_GAMES, type League } from "../game/core/rating";

/** Modos com rating (o Duelo ranqueado e a Arena têm tabelas separadas). */
export type RatedMode = "duelo" | "arena";

/** O rating como o servidor mostra (`ratingPublico`). */
export interface PublicRating {
  rating: number;
  rd: number;
  jogos: number;
  vitorias: number;
  derrotas: number;
  empates: number;
  liga: League;
}

export interface Season {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

export interface RankingRow extends PublicRating {
  posicao: number;
  usuario: string;
  nome: string;
  avatar: HeroId | null;
  titulo: string | null;
}

export interface Ranking {
  modo: RatedMode;
  temporada: Season;
  top: RankingRow[];
  /** Quem pede (posição nula enquanto não jogou na temporada). */
  eu: (PublicRating & { posicao: number | null }) | null;
}

export const ranking = (modo: RatedMode) => call<Ranking>("ranking", { modo });

// ------------------------------------------------------------------ partidas (duelo e cooperativo)

export type MatchMode = "duelo" | "amistoso" | "expedicao" | "raide";
export type MatchStatus = "escolha" | "jogando" | "fim";
export type MatchResult = "vitoria" | "empate" | "derrota" | "cancelada";

/** O relógio do duelo (tempos em ms, datas em ISO). */
export interface Clocks {
  vez: 0 | 1;
  /** Identifica a vez (as 2 ações do time): muda quando a vez passa. */
  ativacao: string;
  desde: string;
  reserva: [number, number];
  estouros: [number, number];
  visto: [string | null, string | null];
}

/** A partida como as rotas a devolvem (`resumoPartida`). */
export interface MatchSummary {
  id: string;
  modo: MatchMode;
  codigo: string | null;
  jogadores: string[];
  status: MatchStatus;
  seq: number;
  prazo: string | null;
  relogios: Clocks | null;
  resultado: MatchResult | null;
  /** O uuid de quem venceu (duelo), ou nulo. */
  vencedor: string | null;
  motivo: string | null;
}

/** Sala aberta ou achada: a partida, o código e o índice de quem pediu (o time, no duelo). */
export interface MatchTicket {
  partida: MatchSummary;
  codigo: string | null;
  time: 0 | 1;
  ref?: unknown;
}

/** Fila do ranqueado: a partida quando achou adversário; senão, quanto já esperou. */
export type QueueReply =
  | { partida: MatchSummary; time: 0 | 1; rating?: number }
  | { partida: null; rating: number; espera: number; janela: number };

export const joinQueue = () => call<QueueReply>("duelo.fila");
export const leaveQueue = () => call<{ ok: boolean }>("duelo.sair_fila");
export const createFriendlyRoom = () => call<MatchTicket>("duelo.sala");
export const joinFriendlyRoom = (codigo: string) => call<MatchTicket>("duelo.entrar", { codigo: codigo.trim().toUpperCase() });

/** Formação de até 4 vagas (`null` = vaga vazia), só com heróis da coleção. */
export type Formation = (HeroId | null)[];

export const pickDuelSquad = (partida: string, esquadrao: Formation) =>
  call<{ partida: MatchSummary; comecou: boolean }>("duelo.escolher", { partida, esquadrao });
export const sendDuelCommand = (partida: string, seq: number, comando: unknown) =>
  call<{ seq: number; partida: MatchSummary }>("duelo.comando", { partida, seq, comando });
export const resignDuel = (partida: string) => call<{ partida: MatchSummary }>("duelo.desistir", { partida });
/** O adversário sumiu: pede a vitória por ausência (o servidor confere os prazos). */
export const claimDuel = (partida: string) => call<{ partida: MatchSummary }>("duelo.reivindicar", { partida });
/** Presença e prazos (o servidor só confere tempo esgotado quando alguém chama). */
export const pingMatch = (partida: string) => call<{ partida: MatchSummary }>("partida.ping", { partida });

export type CoopMode = "expedicao" | "raide";

export const createCoopRoom = (modo: CoopMode, ref?: FightRef) => call<MatchTicket>("coop.sala", { modo, ref });
export const joinCoopRoom = (codigo: string) => call<MatchTicket>("coop.entrar", { codigo: codigo.trim().toUpperCase() });
export const pickCoopHeroes = (partida: string, herois: Formation) =>
  call<{ partida: MatchSummary; comecou: boolean }>("coop.escolher", { partida, herois });
export const sendCoopCommand = (partida: string, seq: number, comando: unknown) =>
  call<{ seq: number; partida: MatchSummary }>("coop.comando", { partida, seq, comando });
export const leaveCoop = (partida: string) => call<{ partida: MatchSummary }>("coop.desistir", { partida });

// ------------------------------------------------------------------ Desafio Espelhado

export interface MirrorEntry {
  semana: number;
  usuario: string;
  venceu: boolean;
  turnos: number;
  hp_pct: number;
  herois: HeroId[];
  tentativas: number;
  enviado_em: string;
  posicao: number | null;
  nome?: string;
  avatar?: HeroId | null;
}

export interface MirrorWeek {
  semana: MirrorChallenge;
  placar: MirrorEntry[];
  eu: MirrorEntry | null;
}

export const mirrorWeek = () => call<MirrorWeek>("espelhado.semana");
export const submitMirror = (esquadrao: Formation, log: Command[]) =>
  call<{ resultado: { venceu: boolean; turnos: number; hp_pct: number }; melhor: boolean; eu: MirrorEntry | null }>("espelhado.enviar", {
    esquadrao,
    log,
  });

// ------------------------------------------------------------------ Arena

export interface ArenaOpponent {
  usuario: string;
  nome: string;
  avatar: HeroId | null;
  rating: number;
  /** Soma das Magnitudes da defesa. */
  poder: number;
  herois: { heroId: HeroId; level: number; awakening: number; slot: number }[];
}

export const setArenaDefense = (esquadrao: Formation) => call<{ defesa: unknown }>("arena.defesa", { esquadrao });
export const arenaOpponents = () => call<{ rating: PublicRating; oponentes: ArenaOpponent[] }>("arena.oponentes");
export const startArena = (defensor: string, esquadrao: Formation) =>
  call<{ luta: { id: string; semente: string; prazo: string }; estado: unknown }>("arena.iniciar", { defensor, esquadrao });
export const submitArena = (luta: string, log: unknown[]) =>
  call<{ resultado: "vitoria" | "derrota" | "empate"; rating: PublicRating }>("arena.enviar", { luta, log });
