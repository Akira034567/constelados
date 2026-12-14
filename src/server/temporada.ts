/**
 * Temporadas e ratings (Glicko-2). A temporada vigente sai da data; as seguintes são criadas sozinhas,
 * encostadas na anterior. O rating de quem ainda não jogou na temporada vem da anterior pela regra da
 * virada (`seasonCarry`), sem gravar nada até a primeira partida.
 */
import { DEFAULT_RATING, DEFAULT_RD, DEFAULT_VOLATILITY, idle, rateMatch, type Rating, type Score } from "../game/core/rating/glicko2";
import { leagueOf, SEASON_WEEKS, seasonCarry, type League } from "../game/core/rating/leagues";
import type { Db } from "./store";
import type { ModoRating, RatingRow, Temporada } from "./types";

const WEEK_MS = 7 * 86_400_000;
const SEASON_MS = SEASON_WEEKS * WEEK_MS;

export async function temporadaAtual(db: Db, now: Date): Promise<Temporada> {
  const agora = now.toISOString();
  const atual = await db.temporadaEm(agora);
  if (atual) return atual;
  const ultima = await db.ultimaTemporada();
  if (!ultima) throw new Error("nenhuma temporada cadastrada");
  // Cria as que faltam até cobrir agora (normalmente uma só).
  let prev = ultima;
  for (let i = 0; i < 1000 && Date.parse(prev.fim) <= now.getTime(); i++) {
    const inicio = prev.fim;
    const next: Temporada = {
      id: prev.id + 1,
      nome: `Temporada ${prev.id + 1}`,
      inicio,
      fim: new Date(Date.parse(inicio) + SEASON_MS).toISOString(),
    };
    await db.criarTemporada(next);
    prev = next;
  }
  const criada = await db.temporadaEm(agora);
  if (!criada) throw new Error("não achei a temporada de agora");
  return criada;
}

const toRating = (r: Pick<RatingRow, "rating" | "rd" | "volatilidade">): Rating => ({ rating: r.rating, rd: r.rd, volatility: r.volatilidade });

/** O rating do jogador na temporada (como está, ou o que ele teria ao jogar a primeira). */
export async function ratingAtual(db: Db, usuario: string, modo: ModoRating, temporada: Temporada): Promise<RatingRow> {
  const row = await db.rating(usuario, temporada.id, modo);
  if (row) return row;
  const anterior = await db.rating(usuario, temporada.id - 1, modo);
  const base: Rating = anterior ? seasonCarry(toRating(anterior)) : { rating: DEFAULT_RATING, rd: DEFAULT_RD, volatility: DEFAULT_VOLATILITY };
  return {
    usuario,
    temporada: temporada.id,
    modo,
    rating: base.rating,
    rd: base.rd,
    volatilidade: base.volatility,
    jogos: 0,
    vitorias: 0,
    derrotas: 0,
    empates: 0,
    atualizado_em: temporada.inicio,
  };
}

/** Uma semana inteira sem jogar é um período de inatividade (o desvio cresce). */
function comInatividade(row: RatingRow, now: Date): Rating {
  const semanas = row.jogos > 0 ? Math.floor((now.getTime() - Date.parse(row.atualizado_em)) / WEEK_MS) : 0;
  return idle(toRating(row), semanas);
}

/**
 * Os ratings novos depois de uma partida entre `a` e `b` (`scoreA`: 1 vitória de `a`, 0 derrota, 0,5
 * empate), sem gravar: quem chama grava os dois (`gravarRating`) na mesma transação do fim.
 */
export async function calcularResultado(
  db: Db,
  temporada: Temporada,
  modo: ModoRating,
  a: string,
  b: string,
  scoreA: Score,
  now: Date,
): Promise<[RatingRow, RatingRow]> {
  const ra = await ratingAtual(db, a, modo, temporada);
  const rb = await ratingAtual(db, b, modo, temporada);
  const [na, nb] = rateMatch(comInatividade(ra, now), comInatividade(rb, now), scoreA);
  const agora = now.toISOString();
  const conta = (row: RatingRow, novo: Rating, score: Score): RatingRow => ({
    ...row,
    rating: novo.rating,
    rd: novo.rd,
    volatilidade: novo.volatility,
    jogos: row.jogos + 1,
    vitorias: row.vitorias + (score === 1 ? 1 : 0),
    derrotas: row.derrotas + (score === 0 ? 1 : 0),
    empates: row.empates + (score === 0.5 ? 1 : 0),
    atualizado_em: agora,
  });
  return [conta(ra, na, scoreA), conta(rb, nb, scoreA === 1 ? 0 : scoreA === 0 ? 1 : 0.5)];
}

/** Placar de uma partida do ponto de vista do time 0 (vencedor 0, 1 ou empate). */
export const scoreDoTime0 = (vencedor: 0 | 1 | null): Score => (vencedor === null ? 0.5 : vencedor === 0 ? 1 : 0);

/** O rating como o app mostra. */
export interface RatingPublico {
  rating: number;
  rd: number;
  jogos: number;
  vitorias: number;
  derrotas: number;
  empates: number;
  liga: League;
}

export const ratingPublico = (r: RatingRow): RatingPublico => ({
  rating: Math.round(r.rating),
  rd: Math.round(r.rd),
  jogos: r.jogos,
  vitorias: r.vitorias,
  derrotas: r.derrotas,
  empates: r.empates,
  liga: leagueOf(r.rating, r.jogos),
});
