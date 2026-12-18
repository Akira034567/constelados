/**
 * Duelo Estelar: ranqueado pela fila (conta vinculada) e amistoso por código de sala (qualquer um).
 * Ver docs/MULTIJOGADOR.md, "Duelo" e "Relógio".
 *
 * Relógio: 40 s por vez (as 2 ações) mais uma reserva de 90 s por jogador. Estourou: a vez é
 * encerrada (evento `tempo`) e a reserva zera. Três estouros seguidos, ou 60 s sem nenhuma chamada do jogador
 * na vez dele (o app chama `partida.ping` a cada ~10 s enquanto está na partida), é derrota. Os prazos
 * são conferidos a cada chamada de qualquer um dos dois; `duelo.reivindicar` pede a conferência.
 */
import { DUEL_RESERVE_MS, DUEL_TURN_MS } from "../game/data/pvp";
import { randomToken } from "../game/core/account";
import type { HeroSetup } from "../game/core/battle";
import { exigirVinculada, type Ctx } from "./context";
import type { DuelEngine } from "./engines";
import { janelaFila } from "./fila";
import { heroisDaFormacao } from "./herois";
import {
  abrirSala,
  entrarSala,
  fecharPartida,
  mudarPartida,
  participante,
  resumoPartida,
  type Evento,
  type Mudanca,
} from "./partida";
import type { Db } from "./store";
import { calcularResultado, ratingAtual, ratingPublico, scoreDoTime0, temporadaAtual } from "./temporada";
import type { Escolha, Partida, RatingRow, Relogios } from "./types";
import { addMs, ApiError, conflito, inteiro, invalido, isObj, lista, moeda, naoAchou, texto, type Obj } from "./util";

/** O prazo de uma vez (o nome é o do campo `ativacao` dos relógios, que identifica a vez). */
export const ATIVACAO_MS = DUEL_TURN_MS;
export const RESERVA_MS = DUEL_RESERVE_MS;
export const ESTOUROS_MAX = 3;
export const AUSENCIA_MS = 60_000;
export const ehDuelo = (p: Partida) => p.modo === "duelo" || p.modo === "amistoso";

export function motorDuelo(ctx: Ctx): DuelEngine {
  if (!ctx.engines.duel) throw new ApiError(501, "motor_ausente", "o duelo ainda não está ligado neste servidor");
  return ctx.engines.duel;
}

export const prazoDaVez = (r: Relogios) => addMs(r.desde, ATIVACAO_MS + r.reserva[r.vez]);

export interface Passo {
  partida: Partida;
  eventos: Evento[];
  depois?: (db: Db) => Promise<void>;
}

/**
 * Fecha o duelo. No ranqueado (com resultado), calcula os dois ratings novos agora (vão no evento
 * `fim`) e grava na mesma transação.
 */
async function encerrar(
  ctx: Ctx,
  passo: Passo,
  fim: { resultado: "vitoria" | "empate" | "cancelada"; vencedor: 0 | 1 | null; motivo: string },
): Promise<Passo> {
  const p = passo.partida;
  let ratings: [RatingRow, RatingRow] | null = null;
  if (p.modo === "duelo" && fim.resultado !== "cancelada" && p.jogadores.length === 2) {
    const temporada = await temporadaAtual(ctx.store, ctx.now);
    ratings = await calcularResultado(ctx.store, temporada, "duelo", p.jogadores[0]!, p.jogadores[1]!, scoreDoTime0(fim.vencedor), ctx.now);
  }
  const extra = ratings ? { ratings: ratings.map(ratingPublico) } : undefined;
  const { partida, evento } = fecharPartida(p, ctx.now, { ...fim, extra });
  return {
    partida,
    eventos: [...passo.eventos, evento],
    depois: ratings
      ? async (db) => {
          await db.gravarRating(ratings![0]);
          await db.gravarRating(ratings![1]);
        }
      : undefined,
  };
}

/**
 * Confere os prazos (escolha, vez, presença) e aplica o que venceu: escolha sem os dois, ativação
 * passada, derrota por estouros ou ausência. `quem`: o jogador que está chamando (presente agora).
 */
export async function conferirPrazos(ctx: Ctx, p: Partida, escolhas: Escolha[], quem: 0 | 1 | null): Promise<Passo> {
  const t = ctx.now.getTime();
  const passo: Passo = { partida: p, eventos: [] };

  if (p.status === "escolha") {
    if (!p.prazo || Date.parse(p.prazo) > t) return passo;
    if (p.jogadores.length < 2) return encerrar(ctx, passo, { resultado: "cancelada", vencedor: null, motivo: "sala_vazia" });
    const escolheram = escolhas.map((e) => e.jogador);
    if (escolheram.length === 1) return encerrar(ctx, passo, { resultado: "vitoria", vencedor: escolheram[0]!, motivo: "escolha" });
    return encerrar(ctx, passo, { resultado: "cancelada", vencedor: null, motivo: "escolha" });
  }
  if (p.status !== "jogando" || !p.relogios) return passo;

  const engine = motorDuelo(ctx);
  const rel = p.relogios;
  if (quem !== null) rel.visto[quem] = ctx.now.toISOString();
  for (let i = 0; i < 200; i++) {
    const vez = rel.vez;
    const visto = rel.visto[vez];
    const presenca = Math.max(Date.parse(rel.desde), visto ? Date.parse(visto) : 0);
    if (t - presenca > AUSENCIA_MS) return encerrar(ctx, passo, { resultado: "vitoria", vencedor: (1 - vez) as 0 | 1, motivo: "ausencia" });
    const prazo = Date.parse(prazoDaVez(rel));
    if (t <= prazo) break;
    rel.estouros[vez]++;
    rel.reserva[vez] = 0;
    passo.eventos.push({ jogador: null, comando: { t: "tempo", time: vez } });
    if (rel.estouros[vez] >= ESTOUROS_MAX) return encerrar(ctx, passo, { resultado: "vitoria", vencedor: (1 - vez) as 0 | 1, motivo: "tempo" });
    p.estado = engine.timeout(p.estado, vez);
    const out = engine.outcome(p.estado);
    if (out.over) return encerrar(ctx, passo, { resultado: out.winner === null ? "empate" : "vitoria", vencedor: out.winner, motivo: out.reason });
    const prox = engine.turn(p.estado);
    if (!prox) break;
    rel.vez = prox.team;
    rel.ativacao = prox.ativacao;
    rel.desde = new Date(prazo).toISOString();
  }
  p.prazo = prazoDaVez(rel);
  return passo;
}

export const comMudanca = <R>(passo: Passo, resposta: R): Mudanca<R> => ({ ...passo, resposta });

// ------------------------------------------------------------------ fila e salas

/** Entra (ou continua) na fila do ranqueado. O app repete a cada ~3 s até vir a `partida`. */
export async function dueloFila(ctx: Ctx, _dados: Obj) {
  exigirVinculada(ctx, "O ranqueado");
  motorDuelo(ctx);
  const { store, user, now } = ctx;
  const aberta = await store.partidaAbertaDe(user.id);
  if (aberta) {
    if (aberta.modo === "duelo") return { partida: resumoPartida(aberta), time: aberta.jogadores.indexOf(user.id) as 0 | 1 };
    throw conflito("você já está numa partida", "ja_em_partida", { partida: aberta.id, modo: aberta.modo });
  }
  if (!(await store.conta(user.id))) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const temporada = await temporadaAtual(store, now);
  const meu = await ratingAtual(store, user.id, "duelo", temporada);
  const pareada = await store.parearFila(user.id, "duelo", meu.rating, temporada.id, now.toISOString());
  const partida = pareada ? await store.partida(pareada) : null;
  if (partida) return { partida: resumoPartida(partida), time: partida.jogadores.indexOf(user.id) as 0 | 1, rating: Math.round(meu.rating) };
  const fila = await store.naFila(user.id);
  const espera = fila ? Math.max(0, (now.getTime() - Date.parse(fila.entrou_em)) / 1000) : 0;
  return { partida: null, rating: Math.round(meu.rating), espera: Math.round(espera), janela: Math.round(janelaFila(espera)) };
}

export async function dueloSairFila(ctx: Ctx, _dados: Obj) {
  await ctx.store.sairFila(ctx.user.id);
  return { ok: true };
}

/**
 * Sala amistosa: devolve o código para o outro digitar. Abrir e entrar não precisam do motor (só a
 * escolha, que monta o duelo): o canal e o tempo real funcionam antes de o motor ser ligado.
 */
export async function dueloSala(ctx: Ctx, _dados: Obj) {
  const partida = await abrirSala(ctx, "amistoso", null);
  return { partida: resumoPartida(partida), codigo: partida.codigo, time: 0 as const };
}

export async function dueloEntrar(ctx: Ctx, dados: Obj) {
  const partida = await entrarSala(ctx, dados, ["amistoso"]);
  return { partida: resumoPartida(partida), codigo: partida.codigo, time: 1 as const };
}

// ------------------------------------------------------------------ escolha secreta

/**
 * Escolha secreta: `esquadrao` com até 4 vagas (a posição é a vaga da formação). Pode trocar até o
 * outro confirmar; quando os dois confirmam, o servidor sorteia quem começa, monta o duelo e manda o
 * `inicio` pelo canal.
 */
export async function dueloEscolher(ctx: Ctx, dados: Obj) {
  const engine = motorDuelo(ctx);
  const { store, user, now } = ctx;
  const id = texto(dados.partida, "partida", 64);
  const esquadrao = lista(dados.esquadrao, "esquadrao", 4);
  const conta = await store.conta(user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const herois = heroisDaFormacao(conta.save, esquadrao);

  const { partida, resposta } = await mudarPartida(ctx, id, async (p, escolhas) => {
    const time = participante(p, user.id);
    if (!ehDuelo(p)) throw invalido("esta partida não é um duelo");
    if (p.status !== "escolha") throw conflito("a escolha já acabou", "fora_da_escolha", { status: p.status });
    const passo = await conferirPrazos(ctx, p, escolhas, time);
    if (passo.partida.status === "fim") return comMudanca(passo, { escolhido: false, comecou: false });

    const agora = now.toISOString();
    const minha: Escolha = { partida: p.id, jogador: time, usuario: user.id, escolha: { herois, esquadrao }, criado_em: agora };
    const eventos: Evento[] = [{ jogador: null, comando: { t: "escolheu", jogador: time } }];
    const outra = escolhas.find((e) => e.jogador !== time);
    if (!outra || p.jogadores.length < 2) return { partida: p, eventos, escolha: minha, resposta: { escolhido: true, comecou: false } };

    const deOutro = (outra.escolha as { herois: HeroSetup[] }).herois;
    const teams: [HeroSetup[], HeroSetup[]] = time === 0 ? [herois, deOutro] : [deOutro, herois];
    const primeiro = moeda();
    const estado = engine.create({ seed: randomToken(), teams, first: primeiro });
    const vez = engine.turn(estado);
    if (!vez) throw new Error("o duelo começou sem ninguém na vez");
    const relogios: Relogios = {
      vez: vez.team,
      ativacao: vez.ativacao,
      desde: agora,
      reserva: [RESERVA_MS, RESERVA_MS],
      estouros: [0, 0],
      visto: [agora, agora],
    };
    const iniciada: Partida = {
      ...p,
      status: "jogando",
      estado,
      relogios,
      prazo: prazoDaVez(relogios),
      telemetria: { esquadroes: teams.map((t) => t.map((h) => h.heroId)), primeiro, vencedor: null },
    };
    eventos.push({ jogador: null, comando: { t: "inicio", estado, primeiro, esquadroes: teams } });
    return { partida: iniciada, eventos, escolha: minha, resposta: { escolhido: true, comecou: true } };
  });
  if (!resposta.escolhido) throw conflito("o prazo da escolha venceu", "prazo_vencido", { partida: resumoPartida(partida) });
  return { partida: resumoPartida(partida), comecou: resposta.comecou };
}

// ------------------------------------------------------------------ jogo

/**
 * Um comando de jogo. `seq` é o número que o comando vai ter no canal (o último que o app viu + 1):
 * fora de ordem volta 409 com o `seq` atual, e o app busca o que perdeu. Confere a vez e o prazo,
 * aplica no motor (comando que não vale: 400) e grava no canal.
 */
export async function dueloComando(ctx: Ctx, dados: Obj) {
  const engine = motorDuelo(ctx);
  const { user } = ctx;
  const id = texto(dados.partida, "partida", 64);
  const seq = inteiro(dados.seq, "seq", 1);
  if (!isObj(dados.comando)) throw invalido("comando: esperava um objeto");
  const cmd = dados.comando;

  const { partida, resposta } = await mudarPartida(ctx, id, async (p, escolhas) => {
    const time = participante(p, user.id);
    if (!ehDuelo(p)) throw invalido("esta partida não é um duelo");
    if (p.status !== "jogando") throw conflito("a partida não está em jogo", "fora_de_jogo", { status: p.status, seq: p.seq });
    if (seq !== p.seq + 1) throw conflito("comando fora de ordem", "fora_de_ordem", { seq: p.seq });
    const passo = await conferirPrazos(ctx, p, escolhas, time);
    // O tempo venceu antes do comando: grava o que venceu, e o comando não vale.
    if (passo.eventos.length > 0) return comMudanca(passo, { aplicado: false });

    const vez = engine.turn(p.estado);
    if (!vez || vez.team !== time) throw conflito("não é a sua vez", "fora_da_vez", { seq: p.seq });
    let estado: unknown;
    try {
      estado = engine.command(p.estado, time, cmd);
    } catch (err) {
      throw new ApiError(400, "comando_invalido", `comando recusado: ${err instanceof Error ? err.message : String(err)}`);
    }
    p.estado = estado;
    const rel = p.relogios!;
    const prox = engine.turn(estado);
    if (prox && prox.ativacao !== rel.ativacao) {
      // Fim da vez: o que passou dos 40 s sai da reserva, e os estouros seguidos zeram.
      const usado = ctx.now.getTime() - Date.parse(rel.desde);
      rel.reserva[rel.vez] = Math.max(0, rel.reserva[rel.vez] - Math.max(0, usado - ATIVACAO_MS));
      rel.estouros[rel.vez] = 0;
      rel.vez = prox.team;
      rel.ativacao = prox.ativacao;
      rel.desde = ctx.now.toISOString();
    }
    p.prazo = prox ? prazoDaVez(rel) : null;
    const jogado: Passo = { partida: p, eventos: [{ jogador: time, comando: cmd }] };
    const out = engine.outcome(estado);
    if (out.over) {
      return comMudanca(await encerrar(ctx, jogado, { resultado: out.winner === null ? "empate" : "vitoria", vencedor: out.winner, motivo: out.reason }), {
        aplicado: true,
      });
    }
    return comMudanca(jogado, { aplicado: true });
  });
  if (!resposta.aplicado) throw conflito("o seu tempo acabou antes do comando", "prazo_vencido", { partida: resumoPartida(partida) });
  return { seq, partida: resumoPartida(partida) };
}

/** Abandona: o outro vence (no ranqueado conta como derrota). Sala sem convidado só fecha. */
export async function dueloDesistir(ctx: Ctx, dados: Obj) {
  const id = texto(dados.partida, "partida", 64);
  const { partida } = await mudarPartida(ctx, id, async (p) => {
    const time = participante(p, ctx.user.id);
    if (!ehDuelo(p)) throw invalido("esta partida não é um duelo");
    if (p.status === "fim") return { semMudanca: null };
    const passo: Passo = { partida: p, eventos: [] };
    if (p.jogadores.length < 2) return comMudanca(await encerrar(ctx, passo, { resultado: "cancelada", vencedor: null, motivo: "sala_fechada" }), null);
    return comMudanca(await encerrar(ctx, passo, { resultado: "vitoria", vencedor: (1 - time) as 0 | 1, motivo: "desistencia" }), null);
  });
  return { partida: resumoPartida(partida) };
}
