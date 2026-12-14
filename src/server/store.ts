/**
 * Armazenamento das rotas. A lógica (src/server) só fala com esta interface: a função `api` usa a de
 * Postgres (`pgStore.ts`), os testes a de memória (`memoryStore.ts`).
 *
 * Concorrência: escrita de conta e de partida confere a `rev` lida (`update ... where rev = $esperada`)
 * e devolve `false` no conflito; quem chamou recarrega e tenta de novo. `tx` agrupa escritas que têm
 * de valer juntas (o fim de um duelo e os dois ratings, por exemplo).
 */
import type {
  ArenaDefesa,
  ArenaLuta,
  Comando,
  Conta,
  Escolha,
  EspelhadoEntrada,
  EspelhadoSemana,
  ModoRating,
  Partida,
  Perfil,
  RatingRow,
  Temporada,
} from "./types";

/** Comando a gravar junto com a partida (o `seq` já vem certo). */
export type NovoComando = Omit<Comando, "partida" | "criado_em">;

export type NovaPartida = Omit<Partida, "id" | "rev" | "criada_em"> & { criada_em?: string };

export interface Db {
  config(chave: string): Promise<unknown>;

  conta(id: string): Promise<Conta | null>;
  /** `false`: já existe. */
  criarConta(conta: Conta): Promise<boolean>;
  /** Grava e soma 1 na `rev`. `false`: a `rev` mudou desde a leitura. */
  gravarConta(id: string, revEsperada: number, dados: Pick<Conta, "save" | "segredo" | "ultimo_lote">, agora: string): Promise<boolean>;

  perfil(id: string): Promise<Perfil | null>;
  perfis(ids: readonly string[]): Promise<Perfil[]>;
  perfilPorNome(nome: string): Promise<Perfil | null>;
  /** `false`: o nome já é de outro. */
  criarPerfil(perfil: Perfil): Promise<boolean>;
  /** `false`: o nome já é de outro. */
  atualizarPerfil(id: string, dados: Partial<Omit<Perfil, "id" | "criado_em">>): Promise<boolean>;

  temporadaEm(agora: string): Promise<Temporada | null>;
  ultimaTemporada(): Promise<Temporada | null>;
  /** Não faz nada se o id já existe. */
  criarTemporada(temporada: Temporada): Promise<void>;

  rating(usuario: string, temporada: number, modo: ModoRating): Promise<RatingRow | null>;
  gravarRating(rating: RatingRow): Promise<void>;
  /** Os primeiros da temporada, do maior rating para o menor (quem já jogou). */
  ranking(temporada: number, modo: ModoRating, limite: number): Promise<RatingRow[]>;
  /** Quantos têm rating maior que `rating` (a posição é isto + 1). */
  acimaDe(temporada: number, modo: ModoRating, rating: number): Promise<number>;

  /** Pareamento atômico (ver supabase/migrations/*_fila.sql). Devolve a partida, ou nulo se espera. */
  parearFila(usuario: string, modo: "duelo", rating: number, temporada: number, agora: string): Promise<string | null>;
  sairFila(usuario: string): Promise<void>;
  naFila(usuario: string): Promise<{ entrou_em: string } | null>;

  partida(id: string): Promise<Partida | null>;
  /** A sala aberta (status diferente de `fim`) com este código. */
  partidaPorCodigo(codigo: string): Promise<Partida | null>;
  /** A partida não encerrada do jogador, se houver. */
  partidaAbertaDe(usuario: string): Promise<Partida | null>;
  /** `null`: o código já está em uso numa sala aberta. */
  criarPartida(partida: NovaPartida, comandos: readonly NovoComando[]): Promise<Partida | null>;
  /** Grava a partida (rev + 1) e os comandos novos, juntos. `false`: a `rev` mudou. */
  gravarPartida(partida: Partida, revEsperada: number, comandos: readonly NovoComando[]): Promise<boolean>;
  comandos(partida: string, desdeSeq: number): Promise<Comando[]>;
  escolhas(partida: string): Promise<Escolha[]>;
  gravarEscolha(escolha: Escolha): Promise<void>;
  /** O jogador já venceu um Raide desta semana (fora a partida `exceto`). */
  raideVencido(usuario: string, semana: number, exceto: string): Promise<boolean>;

  espelhadoSemana(semana: number): Promise<EspelhadoSemana | null>;
  /** Não faz nada se a semana já existe. */
  criarEspelhadoSemana(semana: EspelhadoSemana): Promise<void>;
  espelhadoEntrada(semana: number, usuario: string): Promise<EspelhadoEntrada | null>;
  gravarEspelhadoEntrada(entrada: EspelhadoEntrada): Promise<void>;
  /** Placar da semana: só vitórias, menos turnos, mais HP. Sem o `log`. */
  espelhadoPlacar(semana: number, limite: number): Promise<Omit<EspelhadoEntrada, "log">[]>;
  /** Quantas vitórias da semana estão à frente desta. */
  espelhadoAFrente(semana: number, entrada: Pick<EspelhadoEntrada, "turnos" | "hp_pct" | "enviado_em">): Promise<number>;

  arenaDefesa(usuario: string): Promise<ArenaDefesa | null>;
  gravarArenaDefesa(defesa: ArenaDefesa): Promise<void>;
  /** Defesas de outros jogadores com o rating da Arena na temporada (1500 para quem nunca jogou), mais perto de `rating` primeiro. */
  arenaCandidatos(temporada: number, rating: number, exceto: string, limite: number): Promise<{ defesa: ArenaDefesa; rating: number }[]>;
  arenaLuta(id: string): Promise<ArenaLuta | null>;
  arenaLutasAbertas(atacante: string): Promise<ArenaLuta[]>;
  criarArenaLuta(luta: Omit<ArenaLuta, "id">): Promise<ArenaLuta>;
  /** Fecha a luta se ela ainda está aberta. `false`: já estava fechada. */
  fecharArenaLuta(luta: ArenaLuta): Promise<boolean>;
}

export interface Store extends Db {
  /** Roda `fn` numa transação: tudo ou nada. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}
