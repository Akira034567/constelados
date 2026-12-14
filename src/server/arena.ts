/**
 * Arena: PvP assíncrono contra a defesa de outro jogador, pilotada pela IA (só conta vinculada). O
 * atacante abre a luta (o servidor sorteia a semente e guarda os dois lados como estão), joga no
 * aparelho e manda o `log`; o servidor refaz com o motor e a IA e atualiza o rating da Arena dos dois.
 * Luta aberta há mais de 30 minutos conta como derrota do atacante.
 */
import { randomToken } from "../game/core/account";
import type { HeroSetup } from "../game/core/battle";
import type { Score } from "../game/core/rating/glicko2";
import { exigirVinculada, type Ctx } from "./context";
import { MAX_LOG } from "./conta";
import type { ArenaEngine, ArenaResult } from "./engines";
import { heroisDaFormacao, poderDe } from "./herois";
import { calcularResultado, ratingAtual, ratingPublico, temporadaAtual } from "./temporada";
import type { ArenaLuta, RatingRow } from "./types";
import { ApiError, conflito, invalido, lista, naoAchou, texto, type Obj } from "./util";

export const ARENA_PRAZO_MS = 30 * 60_000;
export const ARENA_OPONENTES = 3;

export function motorArena(ctx: Ctx): ArenaEngine {
  if (!ctx.engines.arena) throw new ApiError(501, "motor_ausente", "a Arena ainda não está ligada neste servidor");
  return ctx.engines.arena;
}

interface Lado {
  herois: HeroSetup[];
  esquadrao: unknown[];
}

const SCORE: Record<ArenaResult, Score> = { vitoria: 1, derrota: 0, empate: 0.5 };

/** Fecha a luta com o resultado e grava os dois ratings, juntos. `null`: outra chamada já fechou. */
async function fecharLuta(ctx: Ctx, luta: ArenaLuta, resultado: ArenaResult, log: unknown[] | null): Promise<[RatingRow, RatingRow] | null> {
  const temporada = await temporadaAtual(ctx.store, ctx.now);
  const ratings = await calcularResultado(ctx.store, temporada, "arena", luta.atacante, luta.defensor, SCORE[resultado], ctx.now);
  const ok = await ctx.store.tx(async (db) => {
    if (!(await db.fecharArenaLuta({ ...luta, status: "fim", resultado, log, encerrada_em: ctx.now.toISOString() }))) return false;
    await db.gravarRating(ratings[0]);
    await db.gravarRating(ratings[1]);
    return true;
  });
  return ok ? ratings : null;
}

const vencida = (ctx: Ctx, luta: ArenaLuta) => Date.parse(luta.criada_em) + ARENA_PRAZO_MS < ctx.now.getTime();

/** As lutas abertas do atacante que passaram do prazo viram derrota. */
async function fecharVencidas(ctx: Ctx): Promise<void> {
  for (const luta of await ctx.store.arenaLutasAbertas(ctx.user.id)) if (vencida(ctx, luta)) await fecharLuta(ctx, luta, "derrota", null);
}

/** `arena.defesa { esquadrao }`: registra a defesa (os heróis como estão agora, na formação dada). */
export async function arenaDefesa(ctx: Ctx, dados: Obj) {
  exigirVinculada(ctx, "A Arena");
  const conta = await ctx.store.conta(ctx.user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const esquadrao = lista(dados.esquadrao, "esquadrao", 4);
  const herois = heroisDaFormacao(conta.save, esquadrao);
  const defesa = { usuario: ctx.user.id, herois: { herois, esquadrao } satisfies Lado, poder: poderDe(herois), atualizado_em: ctx.now.toISOString() };
  await ctx.store.gravarArenaDefesa(defesa);
  return { defesa };
}

/** `arena.oponentes`: 3 defesas de outros jogadores com rating perto do seu. */
export async function arenaOponentes(ctx: Ctx, _dados: Obj) {
  exigirVinculada(ctx, "A Arena");
  await fecharVencidas(ctx);
  const temporada = await temporadaAtual(ctx.store, ctx.now);
  const meu = await ratingAtual(ctx.store, ctx.user.id, "arena", temporada);
  const candidatos = await ctx.store.arenaCandidatos(temporada.id, meu.rating, ctx.user.id, ARENA_OPONENTES);
  const perfis = new Map((await ctx.store.perfis(candidatos.map((c) => c.defesa.usuario))).map((p) => [p.id, p]));
  return {
    rating: ratingPublico(meu),
    oponentes: candidatos.map(({ defesa, rating }) => {
      const p = perfis.get(defesa.usuario);
      return {
        usuario: defesa.usuario,
        nome: p?.nome ?? "?",
        avatar: p?.avatar ?? null,
        rating: Math.round(rating),
        poder: defesa.poder,
        herois: (defesa.herois as Lado).herois.map((h) => ({ heroId: h.heroId, level: h.level, awakening: h.awakening, slot: h.slot })),
      };
    }),
  };
}

/**
 * `arena.iniciar { defensor, esquadrao }`: abre a luta com semente do servidor e devolve os dois lados
 * e o estado inicial (o app joga com eles). Uma luta aberta por vez: abrir outra perde a anterior.
 */
export async function arenaIniciar(ctx: Ctx, dados: Obj) {
  exigirVinculada(ctx, "A Arena");
  const engine = motorArena(ctx);
  const defensor = texto(dados.defensor, "defensor", 64);
  if (defensor === ctx.user.id) throw invalido("não dá para atacar a própria defesa");
  const esquadrao = lista(dados.esquadrao, "esquadrao", 4);
  const conta = await ctx.store.conta(ctx.user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const ataque = heroisDaFormacao(conta.save, esquadrao);
  const defesa = await ctx.store.arenaDefesa(defensor);
  if (!defesa) throw naoAchou("esse jogador não tem defesa na Arena", "sem_defesa");

  for (const aberta of await ctx.store.arenaLutasAbertas(ctx.user.id)) await fecharLuta(ctx, aberta, "derrota", null);
  const temporada = await temporadaAtual(ctx.store, ctx.now);
  const semente = randomToken();
  const ladoDefesa = defesa.herois as Lado;
  const estado = engine.create({ seed: semente, attack: ataque, defense: ladoDefesa.herois });
  const luta = await ctx.store.criarArenaLuta({
    atacante: ctx.user.id,
    defensor,
    semente,
    status: "aberta",
    resultado: null,
    log: null,
    ataque: { herois: ataque, esquadrao } satisfies Lado,
    defesa: ladoDefesa,
    temporada: temporada.id,
    criada_em: ctx.now.toISOString(),
    encerrada_em: null,
  });
  return {
    luta: { id: luta.id, semente, ataque: luta.ataque, defesa: luta.defesa, prazo: new Date(ctx.now.getTime() + ARENA_PRAZO_MS).toISOString() },
    estado,
  };
}

/** `arena.enviar { luta, log }`: o servidor refaz a luta e atualiza os ratings. */
export async function arenaEnviar(ctx: Ctx, dados: Obj) {
  exigirVinculada(ctx, "A Arena");
  const engine = motorArena(ctx);
  const id = texto(dados.luta, "luta", 64);
  const log = lista(dados.log, "log", MAX_LOG);
  const luta = await ctx.store.arenaLuta(id);
  if (!luta || luta.atacante !== ctx.user.id) throw naoAchou("luta não encontrada");
  if (luta.status !== "aberta") throw conflito("essa luta já acabou", "luta_fechada", { resultado: luta.resultado });
  if (vencida(ctx, luta)) {
    await fecharLuta(ctx, luta, "derrota", null);
    throw conflito("o prazo da luta venceu: contou como derrota", "prazo_vencido");
  }

  let resultado: ArenaResult | null;
  try {
    const inicial = engine.create({ seed: luta.semente, attack: (luta.ataque as Lado).herois, defense: (luta.defesa as Lado).herois });
    resultado = engine.result(engine.replay(inicial, log));
  } catch (err) {
    throw new ApiError(400, "luta_invalida", `a luta não confere: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!resultado) throw invalido("a luta ainda não terminou", "luta_inacabada");
  const ratings = await fecharLuta(ctx, luta, resultado, log);
  if (!ratings) throw conflito("essa luta já acabou", "luta_fechada");
  return { resultado, rating: ratingPublico(ratings[0]) };
}
