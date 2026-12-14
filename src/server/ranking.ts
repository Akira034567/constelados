/** `ranking`: os 100 primeiros da temporada e a posição de quem pede. */
import type { Ctx } from "./context";
import { ratingAtual, ratingPublico, temporadaAtual, type RatingPublico } from "./temporada";
import type { ModoRating, Temporada } from "./types";
import { invalido, type Obj } from "./util";

export const RANKING_LIMITE = 100;

export interface LinhaRanking extends RatingPublico {
  posicao: number;
  usuario: string;
  nome: string;
  avatar: string | null;
  titulo: string | null;
}

export interface RankingResposta {
  modo: ModoRating;
  temporada: Temporada;
  top: LinhaRanking[];
  /** Quem pede (posição nula enquanto não jogou na temporada). */
  eu: (RatingPublico & { posicao: number | null }) | null;
}

export async function ranking(ctx: Ctx, dados: Obj): Promise<RankingResposta> {
  const { store, user, now } = ctx;
  const modo = dados.modo ?? "duelo";
  if (modo !== "duelo" && modo !== "arena") throw invalido("modo do ranking: duelo ou arena");
  const temporada = await temporadaAtual(store, now);
  const linhas = await store.ranking(temporada.id, modo, RANKING_LIMITE);
  const perfis = new Map((await store.perfis(linhas.map((l) => l.usuario))).map((p) => [p.id, p]));
  const top = linhas.map((l, i) => {
    const p = perfis.get(l.usuario);
    return { posicao: i + 1, usuario: l.usuario, nome: p?.nome ?? "?", avatar: p?.avatar ?? null, titulo: p?.titulo ?? null, ...ratingPublico(l) };
  });
  const meu = await ratingAtual(store, user.id, modo, temporada);
  const posicao = meu.jogos > 0 ? (await store.acimaDe(temporada.id, modo, meu.rating)) + 1 : null;
  return { modo, temporada, top, eu: { ...ratingPublico(meu), posicao } };
}
