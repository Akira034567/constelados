/**
 * Cooperativo: Expedição a dois (estágio ou Nebulosa que o anfitrião já venceu; 2 + 2 heróis) e Raide
 * do Eclipse (semanal; 4 + 4). Ver docs/MULTIJOGADOR.md, "Cooperativo".
 *
 * Os dois agem ao mesmo tempo na fase do jogador, então o servidor só põe os comandos em fila (`seq`
 * é o que ele der) e confere cada um no motor; o "Pronto" é um comando do motor. Sem relógio por vez:
 * 5 minutos sem nenhum comando encerram a partida (derrota, sem recompensa). No fim com vitória, cada
 * jogador recebe a recompensa no próprio save, na mesma transação que fecha a partida.
 */
import { coopReward, randomToken, type CoopReward, type FightRef } from "../game/core/account";
import type { HeroSetup } from "../game/core/battle";
import type { SaveData } from "../game/core/save";
import { STAGES } from "../game/data/campaign";
import { nebulaIndex } from "../game/data/nebulae";
import type { Ctx } from "./context";
import { comMudanca, type Passo } from "./duelo";
import type { CoopEngine } from "./engines";
import { mirrorWeek } from "./espelhado";
import { heroisDaFormacao } from "./herois";
import { abrirSala, entrarSala, fecharPartida, mudarPartida, participante, resumoPartida, RetryError, type Evento } from "./partida";
import type { Conta, Escolha, Partida } from "./types";
import { ApiError, conflito, inteiro, invalido, isObj, lista, naoAchou, texto, type Obj } from "./util";

export const COOP_INATIVIDADE_MS = 5 * 60_000;
const ehCoop = (p: Partida) => p.modo === "expedicao" || p.modo === "raide";

export function motorCoop(ctx: Ctx): CoopEngine {
  if (!ctx.engines.coop) throw new ApiError(501, "motor_ausente", "o cooperativo ainda não está ligado neste servidor");
  return ctx.engines.coop;
}

const inatividade = (ctx: Ctx) => new Date(ctx.now.getTime() + COOP_INATIVIDADE_MS).toISOString();

/** Fecha o cooperativo. Na vitória, paga cada jogador no próprio save (mesma transação). */
async function encerrarCoop(ctx: Ctx, passo: Passo, escolhas: Escolha[], fim: { resultado: "vitoria" | "derrota" | "cancelada"; motivo: string }): Promise<Passo> {
  const p = passo.partida;
  const won = fim.resultado === "vitoria";
  const pagos: { conta: Conta; save: SaveData }[] = [];
  const recompensas: (CoopReward | null)[] = [];
  if (won) {
    for (const [i, uid] of p.jogadores.entries()) {
      const conta = await ctx.store.conta(uid);
      if (!conta) {
        recompensas.push(null);
        continue;
      }
      const save = structuredClone(conta.save);
      const herois = ((escolhas.find((e) => e.jogador === i)?.escolha as { herois?: HeroSetup[] } | undefined)?.herois ?? []).map((h) => h.heroId);
      const semana = (p.ref as { semana?: number } | null)?.semana ?? -1;
      const primeira = p.modo === "raide" ? !(await ctx.store.raideVencido(uid, semana, p.id)) : false;
      const ref = p.modo === "expedicao" ? (p.ref as FightRef) : null;
      recompensas.push(coopReward(save, p.modo as "expedicao" | "raide", ref, true, ctx.now, { heroIds: herois, firstOfWeek: primeira }));
      save.updatedAt = ctx.now.toISOString();
      pagos.push({ conta, save });
    }
  }
  const { partida, evento } = fecharPartida(p, ctx.now, { resultado: fim.resultado, vencedor: null, motivo: fim.motivo, extra: won ? { recompensas } : undefined });
  return {
    partida,
    eventos: [...passo.eventos, evento],
    depois: pagos.length
      ? async (db) => {
          for (const { conta, save } of pagos) {
            const ok = await db.gravarConta(conta.id, conta.rev, { save, segredo: conta.segredo, ultimo_lote: conta.ultimo_lote }, ctx.now.toISOString());
            // A conta mudou entre a leitura e agora: recomeça tudo (a partida volta junto).
            if (!ok) throw new RetryError();
          }
        }
      : undefined,
  };
}

/** Prazos do cooperativo: sala/escolha vencida cancela; 5 minutos sem comando é derrota. */
export async function conferirPrazosCoop(ctx: Ctx, p: Partida, escolhas: Escolha[], _quem: 0 | 1 | null): Promise<Passo> {
  const passo: Passo = { partida: p, eventos: [] };
  if (!p.prazo || Date.parse(p.prazo) > ctx.now.getTime() || p.status === "fim") return passo;
  if (p.status === "escolha") return encerrarCoop(ctx, passo, escolhas, { resultado: "cancelada", motivo: p.jogadores.length < 2 ? "sala_vazia" : "escolha" });
  return encerrarCoop(ctx, passo, escolhas, { resultado: "derrota", motivo: "inatividade" });
}

/** Confere se o anfitrião já venceu a luta da Expedição. */
function refDaExpedicao(save: SaveData, raw: unknown): FightRef {
  if (!isObj(raw)) throw invalido("ref: o estágio ou a Nebulosa da Expedição");
  if (raw.mode === "stage") {
    const index = inteiro(raw.index, "ref.index", 0, STAGES.length - 1);
    if (index >= save.campaign.cleared) throw invalido("a Expedição a dois é num estágio que você já venceu", "luta_fechada");
    return { mode: "stage", index };
  }
  if (raw.mode === "nebula") {
    const id = texto(raw.id, "ref.id", 64);
    const i = nebulaIndex(id);
    if (i < 0 || i >= save.progress.nebulaCleared) throw invalido("a Expedição a dois é numa Nebulosa que você já venceu", "luta_fechada");
    return { mode: "nebula", id };
  }
  throw invalido("ref: { mode: 'stage', index } ou { mode: 'nebula', id }");
}

/**
 * `{ modo: 'expedicao', ref }` ou `{ modo: 'raide' }`: abre a sala e devolve o código. Como no duelo,
 * só a escolha precisa do motor.
 */
export async function coopSala(ctx: Ctx, dados: Obj) {
  const conta = await ctx.store.conta(ctx.user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  let ref: unknown;
  if (dados.modo === "expedicao") ref = refDaExpedicao(conta.save, dados.ref);
  else if (dados.modo === "raide") ref = { semana: mirrorWeek(ctx.now) };
  else throw invalido("modo: expedicao ou raide");
  const partida = await abrirSala(ctx, dados.modo, ref);
  return { partida: resumoPartida(partida), codigo: partida.codigo, time: 0 as const, ref };
}

export async function coopEntrar(ctx: Ctx, dados: Obj) {
  const partida = await entrarSala(ctx, dados, ["expedicao", "raide"]);
  return { partida: resumoPartida(partida), codigo: partida.codigo, time: 1 as const, ref: partida.ref };
}

/**
 * Escolha: `herois` em ordem de vaga. Expedição: até 2 (o anfitrião ocupa as vagas 1 e 2, o convidado
 * as 3 e 4). Raide: até 4 cada um. Quando os dois escolhem, o motor monta a luta e o `inicio` sai.
 */
export async function coopEscolher(ctx: Ctx, dados: Obj) {
  const engine = motorCoop(ctx);
  const { store, user, now } = ctx;
  const id = texto(dados.partida, "partida", 64);
  const lista_ = lista(dados.herois, "herois", 4);
  const conta = await store.conta(user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");

  const { partida, resposta } = await mudarPartida(ctx, id, async (p, escolhas) => {
    const jogador = participante(p, user.id);
    if (!ehCoop(p)) throw invalido("esta partida não é cooperativa");
    if (p.status !== "escolha") throw conflito("a escolha já acabou", "fora_da_escolha", { status: p.status });
    const passo = await conferirPrazosCoop(ctx, p, escolhas, jogador);
    if (passo.partida.status === "fim") return comMudanca(passo, { escolhido: false, comecou: false });

    const herois =
      p.modo === "expedicao" ? heroisDaFormacao(conta.save, lista_, { vagas: 2, primeiraVaga: jogador === 0 ? 0 : 2 }) : heroisDaFormacao(conta.save, lista_, { vagas: 4 });
    const agora = now.toISOString();
    const minha: Escolha = { partida: p.id, jogador, usuario: user.id, escolha: { herois }, criado_em: agora };
    const eventos: Evento[] = [{ jogador: null, comando: { t: "escolheu", jogador } }];
    const outra = escolhas.find((e) => e.jogador !== jogador);
    if (!outra || p.jogadores.length < 2) return { partida: p, eventos, escolha: minha, resposta: { escolhido: true, comecou: false } };

    const deOutro = (outra.escolha as { herois: HeroSetup[] }).herois;
    const players: [HeroSetup[], HeroSetup[]] = jogador === 0 ? [herois, deOutro] : [deOutro, herois];
    const estado = engine.create({ mode: p.modo as "expedicao" | "raide", seed: randomToken(), ref: p.ref, players });
    const iniciada: Partida = {
      ...p,
      status: "jogando",
      estado,
      prazo: inatividade(ctx),
      telemetria: { esquadroes: players.map((t) => t.map((h) => h.heroId)), primeiro: null, vencedor: null },
    };
    eventos.push({ jogador: null, comando: { t: "inicio", estado, esquadroes: players } });
    return { partida: iniciada, eventos, escolha: minha, resposta: { escolhido: true, comecou: true } };
  });
  if (!resposta.escolhido) throw conflito("o prazo da escolha venceu", "prazo_vencido", { partida: resumoPartida(partida) });
  return { partida: resumoPartida(partida), comecou: resposta.comecou };
}

/**
 * Comando de um dos dois. Os dois agem ao mesmo tempo: o servidor aceita na ordem em que chegam
 * (o `seq` que o app manda é informativo; a resposta traz o que o comando ganhou) e o app aplica tudo
 * na ordem do canal.
 */
export async function coopComando(ctx: Ctx, dados: Obj) {
  const engine = motorCoop(ctx);
  const id = texto(dados.partida, "partida", 64);
  if (!isObj(dados.comando)) throw invalido("comando: esperava um objeto");
  const cmd = dados.comando;

  const { partida, resposta } = await mudarPartida(ctx, id, async (p, escolhas) => {
    const jogador = participante(p, ctx.user.id);
    if (!ehCoop(p)) throw invalido("esta partida não é cooperativa");
    if (p.status !== "jogando") throw conflito("a partida não está em jogo", "fora_de_jogo", { status: p.status, seq: p.seq });
    const passo = await conferirPrazosCoop(ctx, p, escolhas, jogador);
    if (passo.eventos.length > 0) return comMudanca(passo, { seq: null as number | null });
    let estado: unknown;
    try {
      estado = engine.command(p.estado, jogador, cmd);
    } catch (err) {
      throw new ApiError(400, "comando_invalido", `comando recusado: ${err instanceof Error ? err.message : String(err)}`);
    }
    p.estado = estado;
    p.prazo = inatividade(ctx);
    const jogado: Passo = { partida: p, eventos: [{ jogador, comando: cmd }] };
    const out = engine.outcome(estado);
    const seq = p.seq + 1;
    if (out.over) return comMudanca(await encerrarCoop(ctx, jogado, escolhas, { resultado: out.won ? "vitoria" : "derrota", motivo: out.won ? "vitoria" : "derrota" }), { seq });
    return comMudanca(jogado, { seq });
  });
  if (resposta.seq === null) throw conflito("a partida acabou por inatividade", "prazo_vencido", { partida: resumoPartida(partida) });
  return { seq: resposta.seq, partida: resumoPartida(partida) };
}

/** Sai do cooperativo: a partida acaba em derrota para os dois (sala sem convidado só fecha). */
export async function coopDesistir(ctx: Ctx, dados: Obj) {
  const id = texto(dados.partida, "partida", 64);
  const { partida } = await mudarPartida(ctx, id, async (p, escolhas) => {
    participante(p, ctx.user.id);
    if (!ehCoop(p)) throw invalido("esta partida não é cooperativa");
    if (p.status === "fim") return { semMudanca: null };
    const passo: Passo = { partida: p, eventos: [] };
    const fim = p.jogadores.length < 2 ? { resultado: "cancelada" as const, motivo: "sala_fechada" } : { resultado: "derrota" as const, motivo: "desistencia" };
    return comMudanca(await encerrarCoop(ctx, passo, escolhas, fim), null);
  });
  return { partida: resumoPartida(partida) };
}
