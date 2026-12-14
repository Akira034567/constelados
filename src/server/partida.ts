/**
 * O que duelo e cooperativo têm em comum: ler a partida, mudar com a regra da `rev` (conflito recarrega
 * e tenta de novo), gravar os eventos no canal (`partida_comandos`) na mesma escrita, e as salas por
 * código.
 *
 * O canal: cada linha tem `seq` (1, 2, 3...), `jogador` e `comando`. Linha com `jogador` é um comando
 * de jogo daquele jogador (o app aplica no próprio motor); linha com `jogador` nulo é evento do
 * servidor, `{ t: ... }`:
 *   - `pareado` `{ jogadores }` (fila), `sala` `{ codigo }`, `entrou` `{ jogador }`;
 *   - `escolheu` `{ jogador }` (sem revelar nada);
 *   - `inicio` `{ estado, primeiro?, esquadroes }`: o estado inicial do motor, uma vez;
 *   - `tempo` `{ time }`: a ativação do time foi passada por estouro do relógio;
 *   - `fim` `{ resultado, vencedor, motivo, ratings?, recompensas? }`.
 */
import type { Ctx } from "./context";
import type { Db, NovoComando } from "./store";
import type { Escolha, ModoPartida, Partida } from "./types";
import { ApiError, codigoSala, conflito, naoAchou, proibido, texto, type Obj } from "./util";

/** Tempo para alguém entrar numa sala aberta por código. */
export const SALA_MS = 10 * 60_000;
/** Tempo da escolha secreta (o mesmo do `parear_fila` no SQL). */
export const ESCOLHA_MS = 90_000;
const TENTATIVAS = 8;

export interface Evento {
  jogador: number | null;
  comando: unknown;
}

export interface Mudanca<R> {
  partida: Partida;
  eventos: Evento[];
  /** Escolha secreta a gravar junto. */
  escolha?: Escolha;
  /** Mais escritas na mesma transação (ratings, recompensas). Lance `RetryError` para recomeçar. */
  depois?: (db: Db) => Promise<void>;
  resposta: R;
}

/** Outro escritor passou na frente dentro da transação: recomeça do zero. */
export class RetryError extends Error {}

export async function lerPartida(ctx: Ctx, dados: Obj): Promise<Partida> {
  const id = texto(dados.partida, "partida", 64);
  const p = await ctx.store.partida(id);
  if (!p) throw naoAchou("partida não encontrada");
  return p;
}

/** O índice do jogador na partida (o time no duelo). */
export function participante(p: Partida, usuario: string): 0 | 1 {
  const i = p.jogadores.indexOf(usuario);
  if (i !== 0 && i !== 1) throw proibido("você não está nesta partida", "fora_da_partida");
  return i;
}

/**
 * Lê a partida e as escolhas, calcula a mudança e grava com a `rev` lida; no conflito, recomeça.
 * `fn` devolve `null` para não gravar nada (e então `resposta` vem de `semMudanca`).
 */
export async function mudarPartida<R>(
  ctx: Ctx,
  id: string,
  fn: (p: Partida, escolhas: Escolha[]) => Promise<Mudanca<R> | { semMudanca: R }> | Mudanca<R> | { semMudanca: R },
): Promise<{ partida: Partida; resposta: R }> {
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    const atual = await ctx.store.partida(id);
    if (!atual) throw naoAchou("partida não encontrada");
    const escolhas = await ctx.store.escolhas(id);
    const m = await fn(structuredClone(atual), escolhas);
    if ("semMudanca" in m) return { partida: atual, resposta: m.semMudanca };
    const comandos: NovoComando[] = m.eventos.map((e, i) => ({ seq: atual.seq + 1 + i, jogador: e.jogador, comando: e.comando }));
    const nova: Partida = { ...m.partida, seq: atual.seq + m.eventos.length };
    try {
      const ok = await ctx.store.tx(async (db) => {
        if (!(await db.gravarPartida(nova, atual.rev, comandos))) return false;
        if (m.escolha) await db.gravarEscolha(m.escolha);
        if (m.depois) await m.depois(db);
        return true;
      });
      if (ok) return { partida: { ...nova, rev: atual.rev + 1 }, resposta: m.resposta };
    } catch (err) {
      if (!(err instanceof RetryError)) throw err;
    }
  }
  throw conflito("a partida mudou ao mesmo tempo várias vezes; tente de novo", "concorrencia");
}

/** O que as rotas devolvem da partida (o app também lê a linha direto, pelo RLS). */
export const resumoPartida = (p: Partida) => ({
  id: p.id,
  modo: p.modo,
  codigo: p.codigo,
  jogadores: p.jogadores,
  status: p.status,
  seq: p.seq,
  prazo: p.prazo,
  relogios: p.relogios,
  resultado: p.resultado,
  vencedor: p.vencedor,
  motivo: p.motivo,
});

/** Não deixa entrar em duas partidas ao mesmo tempo. */
export async function semOutraPartida(ctx: Ctx): Promise<void> {
  const aberta = await ctx.store.partidaAbertaDe(ctx.user.id);
  if (aberta) throw conflito("você já está numa partida", "ja_em_partida", { partida: aberta.id, modo: aberta.modo });
}

/** Abre uma sala com código (amistoso ou cooperativo); o anfitrião é o jogador 0. */
export async function abrirSala(ctx: Ctx, modo: ModoPartida, ref: unknown): Promise<Partida> {
  await semOutraPartida(ctx);
  const agora = ctx.now.toISOString();
  for (let i = 0; i < 10; i++) {
    const codigo = codigoSala();
    const partida = await ctx.store.criarPartida(
      {
        modo,
        codigo,
        jogadores: [ctx.user.id],
        status: "escolha",
        estado: null,
        seq: 1,
        prazo: new Date(ctx.now.getTime() + SALA_MS).toISOString(),
        relogios: null,
        vencedor: null,
        resultado: null,
        motivo: null,
        ref: ref ?? null,
        telemetria: null,
        criada_em: agora,
        encerrada_em: null,
        temporada: null,
      },
      [{ seq: 1, jogador: null, comando: { t: "sala", codigo } }],
    );
    if (partida) return partida;
  }
  throw new Error("não achei um código de sala livre");
}

/** Entra na sala pelo código, como jogador 1. A escolha começa a contar agora. */
export async function entrarSala(ctx: Ctx, dados: Obj, modos: readonly ModoPartida[]): Promise<Partida> {
  const codigo = texto(dados.codigo, "codigo", 12).trim().toUpperCase();
  await semOutraPartida(ctx);
  const sala = await ctx.store.partidaPorCodigo(codigo);
  if (!sala || !modos.includes(sala.modo)) throw naoAchou("sala não encontrada", "sala_inexistente");
  const { partida } = await mudarPartida(ctx, sala.id, (p) => {
    if (p.status !== "escolha" || p.jogadores.length !== 1) throw conflito("a sala já está cheia ou acabou", "sala_cheia");
    if (p.jogadores[0] === ctx.user.id) throw conflito("a sala é sua: espere alguém entrar", "sala_propria");
    if (p.prazo && Date.parse(p.prazo) < ctx.now.getTime()) throw new ApiError(410, "sala_vencida", "a sala venceu");
    return {
      partida: { ...p, jogadores: [p.jogadores[0]!, ctx.user.id], prazo: new Date(ctx.now.getTime() + ESCOLHA_MS).toISOString() },
      eventos: [{ jogador: null, comando: { t: "entrou", jogador: 1 } }],
      resposta: null,
    };
  });
  return partida;
}

/** Encerra a partida (os campos de fim). Não grava: devolve a partida pronta e o evento. */
export function fecharPartida(
  p: Partida,
  now: Date,
  fim: { resultado: NonNullable<Partida["resultado"]>; vencedor: 0 | 1 | null; motivo: string; extra?: Record<string, unknown> },
): { partida: Partida; evento: Evento } {
  const partida: Partida = {
    ...p,
    status: "fim",
    prazo: null,
    resultado: fim.resultado,
    vencedor: fim.vencedor === null ? null : (p.jogadores[fim.vencedor] ?? null),
    motivo: fim.motivo,
    encerrada_em: now.toISOString(),
    telemetria: p.telemetria ? { ...p.telemetria, vencedor: fim.resultado === "vitoria" ? fim.vencedor : null } : null,
  };
  return { partida, evento: { jogador: null, comando: { t: "fim", resultado: fim.resultado, vencedor: fim.vencedor, motivo: fim.motivo, ...fim.extra } } };
}
