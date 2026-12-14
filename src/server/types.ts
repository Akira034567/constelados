/**
 * Linhas das tabelas do servidor (supabase/migrations), como a lógica das rotas as vê. Datas em ISO
 * 8601 (texto): a implementação de Postgres converte.
 */
import type { AccountSecret } from "../game/core/account";
import type { SaveData } from "../game/core/save";

/** Quem chama a rota (do token do Supabase). */
export interface User {
  id: string;
  /** Convidado (login anônimo): fora do ranqueado e da Arena. */
  anonimo: boolean;
}

export interface Perfil {
  id: string;
  nome: string;
  avatar: string | null;
  titulo: string | null;
  vitrine: string[];
  importado_em: string | null;
  criado_em: string;
}

/** O último lote de ações aplicado (para repetir a resposta de um lote reenviado). */
export interface UltimoLote {
  /** A `rev` que o app mandou com o lote. */
  rev_cliente: number;
  hash: string;
  /** A `rev` que o lote gerou. */
  rev: number;
  resultados: unknown[];
}

export interface Conta {
  id: string;
  /** Sem o segredo (`gacha.rng` zerado). */
  save: SaveData;
  segredo: AccountSecret;
  rev: number;
  ultimo_lote: UltimoLote | null;
  atualizado_em: string;
}

export interface Temporada {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

export type ModoRating = "duelo" | "arena";

export interface RatingRow {
  usuario: string;
  temporada: number;
  modo: ModoRating;
  rating: number;
  rd: number;
  volatilidade: number;
  jogos: number;
  vitorias: number;
  derrotas: number;
  empates: number;
  atualizado_em: string;
}

export type ModoPartida = "duelo" | "amistoso" | "expedicao" | "raide";
export type StatusPartida = "escolha" | "jogando" | "fim";
export type ResultadoPartida = "vitoria" | "empate" | "derrota" | "cancelada";

/** Relógio do duelo (ver docs/MULTIJOGADOR.md, "Relógio"). Tempos em ms, datas em ISO. */
export interface Relogios {
  /** Time da vez. */
  vez: 0 | 1;
  /** Chave da ativação em curso (muda a cada ativação, mesmo que o time se repita). */
  ativacao: string;
  /** Quando a ativação em curso começou. */
  desde: string;
  /** Reserva que sobra de cada time. */
  reserva: [number, number];
  /** Estouros seguidos de cada time. */
  estouros: [number, number];
  /** Última chamada de cada jogador nesta partida (presença). */
  visto: [string | null, string | null];
}

export interface Partida {
  id: string;
  modo: ModoPartida;
  codigo: string | null;
  jogadores: string[];
  status: StatusPartida;
  estado: unknown | null;
  rev: number;
  seq: number;
  prazo: string | null;
  relogios: Relogios | null;
  vencedor: string | null;
  resultado: ResultadoPartida | null;
  motivo: string | null;
  ref: unknown | null;
  telemetria: Telemetria | null;
  criada_em: string;
  encerrada_em: string | null;
  temporada: number | null;
}

export interface Telemetria {
  esquadroes: string[][];
  primeiro: 0 | 1 | null;
  vencedor: 0 | 1 | null;
}

/** Linha do canal da partida. `jogador` nulo: evento do servidor. */
export interface Comando {
  partida: string;
  seq: number;
  jogador: number | null;
  comando: unknown;
  criado_em: string;
}

export interface Escolha {
  partida: string;
  jogador: 0 | 1;
  usuario: string;
  escolha: unknown;
  criado_em: string;
}

export interface EspelhadoSemana {
  semana: number;
  estagio: number;
  encontro: string;
  semente: string;
  nivel: number;
  meta_turnos: number;
  inicio: string;
  fim: string;
}

export interface EspelhadoEntrada {
  semana: number;
  usuario: string;
  venceu: boolean;
  turnos: number;
  hp_pct: number;
  herois: string[];
  log: unknown;
  tentativas: number;
  enviado_em: string;
}

export interface ArenaDefesa {
  usuario: string;
  herois: unknown;
  poder: number;
  atualizado_em: string;
}

export interface ArenaLuta {
  id: string;
  atacante: string;
  defensor: string;
  semente: string;
  status: "aberta" | "fim";
  resultado: "vitoria" | "derrota" | "empate" | null;
  log: unknown | null;
  ataque: unknown;
  defesa: unknown;
  temporada: number | null;
  criada_em: string;
  encerrada_em: string | null;
}
