/**
 * Desafio Espelhado: o mesmo encontro e a mesma semente na semana para todos (a semana vira na
 * segunda, 0h de Brasília). Cada um luta com os heróis da própria conta; o app joga sozinho e manda o
 * `log`, o servidor monta a mesma luta com os heróis da conta dele e confere pelo `replayBattle`.
 * Placar: vitória obrigatória, depois menos turnos, depois mais HP em %.
 *
 * A montagem da luta e o placar são puros e moram em `src/game/core/mirror.ts`: o app usa as mesmas
 * funções para montar a luta que vai jogar.
 */
import { replayBattle, type BattleState, type Command, type HeroSetup } from "../game/core/battle";
import { createMirrorBattle, melhorQue, mirrorChallenge, mirrorScore, mirrorWeek, PLACAR_LIMITE } from "../game/core/mirror";
import { SQUAD_SIZE, type SaveData } from "../game/core/save";
import type { Ctx } from "./context";
import { MAX_LOG } from "./conta";
import { heroisDaFormacao } from "./herois";
import type { EspelhadoEntrada, EspelhadoSemana } from "./types";
import { ApiError, invalido, lista, naoAchou, type Obj } from "./util";

export { MIRROR_EPOCH, PLACAR_LIMITE, createMirrorBattle, melhorQue, mirrorChallenge, mirrorScore, mirrorWeek, type MirrorScore } from "../game/core/mirror";

/** Os heróis da conta numa formação de até 4 vagas (`null` = vaga vazia), como estão agora. */
export const mirrorHeroes = (save: SaveData, squad: readonly unknown[]): HeroSetup[] => heroisDaFormacao(save, squad);

async function semanaAtual(ctx: Ctx): Promise<EspelhadoSemana> {
  const numero = mirrorWeek(ctx.now);
  const existente = await ctx.store.espelhadoSemana(numero);
  if (existente) return existente;
  await ctx.store.criarEspelhadoSemana(mirrorChallenge(numero));
  return (await ctx.store.espelhadoSemana(numero))!;
}

type EntradaPublica = Omit<EspelhadoEntrada, "log"> & { posicao: number | null; nome?: string; avatar?: string | null };

const semLog = ({ log: _log, ...rest }: EspelhadoEntrada): Omit<EspelhadoEntrada, "log"> => rest;

async function minhaPosicao(ctx: Ctx, entrada: EspelhadoEntrada | null): Promise<EntradaPublica | null> {
  if (!entrada) return null;
  const posicao = entrada.venceu ? (await ctx.store.espelhadoAFrente(entrada.semana, entrada)) + 1 : null;
  return { ...semLog(entrada), posicao };
}

/** O desafio da semana, o placar (50 primeiros) e a entrada de quem pede. */
export async function espelhadoSemana(ctx: Ctx, _dados: Obj) {
  const semana = await semanaAtual(ctx);
  const linhas = await ctx.store.espelhadoPlacar(semana.semana, PLACAR_LIMITE);
  const perfis = new Map((await ctx.store.perfis(linhas.map((l) => l.usuario))).map((p) => [p.id, p]));
  const placar: EntradaPublica[] = linhas.map((l, i) => ({ ...l, posicao: i + 1, nome: perfis.get(l.usuario)?.nome ?? "?", avatar: perfis.get(l.usuario)?.avatar ?? null }));
  const eu = await minhaPosicao(ctx, await ctx.store.espelhadoEntrada(semana.semana, ctx.user.id));
  return { semana, placar, eu };
}

/**
 * Envia uma tentativa: `esquadrao` (a formação, até 4 vagas) e `log` (os comandos). O servidor monta a
 * luta com os heróis da conta como estão agora, refaz e pontua; fica a melhor tentativa da semana.
 */
export async function espelhadoEnviar(ctx: Ctx, dados: Obj) {
  const { store, user, now } = ctx;
  const esquadrao = lista(dados.esquadrao, "esquadrao", SQUAD_SIZE);
  const log = lista(dados.log, "log", MAX_LOG) as Command[];
  const conta = await store.conta(user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const semana = await semanaAtual(ctx);
  const heroes = mirrorHeroes(conta.save, esquadrao);

  let final: BattleState;
  try {
    final = replayBattle(createMirrorBattle(semana, heroes), log);
  } catch (err) {
    throw new ApiError(400, "luta_invalida", `a luta não confere: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (final.phase !== "won" && final.phase !== "lost") throw invalido("a luta ainda não terminou", "luta_inacabada");

  const score = mirrorScore(final);
  const anterior = await store.espelhadoEntrada(semana.semana, user.id);
  const melhor = !anterior || melhorQue(score, anterior);
  const entrada: EspelhadoEntrada = melhor
    ? {
        semana: semana.semana,
        usuario: user.id,
        ...score,
        herois: heroes.map((h) => h.heroId),
        log,
        tentativas: (anterior?.tentativas ?? 0) + 1,
        enviado_em: now.toISOString(),
      }
    : { ...anterior!, tentativas: anterior!.tentativas + 1 };
  await store.gravarEspelhadoEntrada(entrada);
  return { resultado: score, melhor, eu: await minhaPosicao(ctx, entrada) };
}
