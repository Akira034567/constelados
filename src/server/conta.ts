/**
 * `conta.abrir` e `conta.acoes`: o servidor é o dono do save (ver docs/MULTIJOGADOR.md, "Contas").
 */
import { applyAction, importSave, joinSecret, newAccountSave, randomToken, splitSecret, type AccountAction } from "../game/core/account";
import type { SaveData } from "../game/core/save";
import type { Ctx } from "./context";
import { garantirPerfil } from "./perfil";
import type { Conta, Perfil } from "./types";
import { ApiError, conflito, hash53, inteiro, isObj, lista, naoAchou, proibido, type Obj } from "./util";

/** Ações por lote e comandos por luta (proteção contra corpo gigante). */
export const MAX_ACOES = 100;
export const MAX_LOG = 5000;
/** Tentativas quando outro escritor muda a conta entre a leitura e a escrita. */
const TENTATIVAS = 5;

const ACOES: ReadonlySet<string> = new Set<AccountAction["t"]>([
  "pull",
  "claimSpark",
  "chooseStarter",
  "setSquad",
  "setTeam",
  "ascend",
  "levelUp",
  "buy",
  "claimDaily",
  "claimWelcome",
  "settings",
  "tutorial",
  "skipTutorial",
  "replayTutorial",
  "tip",
  "sweep",
  "startFight",
  "finishFight",
  "abandonFight",
  "dropUnplayed",
  "reset",
]);

export interface ContaResposta {
  save: SaveData;
  rev: number;
  perfil?: Perfil;
  resultados?: unknown[];
  convidado?: boolean;
  /** O lote já tinha sido aplicado (a resposta anterior se perdeu): nada foi aplicado de novo. */
  repetido?: boolean;
}

/** Confere a forma da ação (o significado é `applyAction` quem confere). */
function validarAcao(raw: unknown, i: number): AccountAction {
  if (!isObj(raw) || typeof raw.t !== "string" || !ACOES.has(raw.t)) throw new ApiError(400, "acao_invalida", `ação ${i + 1}: tipo desconhecido`, { indice: i });
  const acao = { ...raw } as Obj;
  if (acao.t === "finishFight") {
    // A luta final do aparelho não sobe: o servidor refaz a dele.
    delete acao.final;
    if (!Array.isArray(acao.log) || acao.log.length > MAX_LOG) throw new ApiError(400, "acao_invalida", `ação ${i + 1}: log inválido`, { indice: i });
  }
  if (acao.t === "settings" && !isObj(acao.patch)) throw new ApiError(400, "acao_invalida", `ação ${i + 1}: ajustes inválidos`, { indice: i });
  return acao as AccountAction;
}

const novaConta = (id: string, save: SaveData, now: Date): Conta => {
  const { save: pub, secret } = splitSecret(save);
  return { id, save: pub, segredo: secret, rev: 1, ultimo_lote: null, atualizado_em: now.toISOString() };
};

/**
 * Abre a conta: cria se não existe (save novo com semente do servidor, ou o importado do aparelho) e
 * devolve o save sem o segredo. `importar` só vale uma vez, enquanto a conta não tem nenhuma ação
 * aplicada, e só com `config.permitir_importacao`.
 */
export async function contaAbrir(ctx: Ctx, dados: Obj): Promise<ContaResposta> {
  const { store, user, now } = ctx;
  const importar = dados.importar;
  let conta = await store.conta(user.id);
  let perfil = await store.perfil(user.id);

  if (importar !== undefined && importar !== null && !perfil?.importado_em) {
    if (conta && conta.rev > 1) throw conflito("a conta online já tem progresso: o save do aparelho só sobe na primeira abertura", "importacao_tardia");
    if ((await store.config("permitir_importacao")) !== true) throw proibido("a importação do aparelho está fechada", "importacao_fechada");
    if (!isObj(importar)) throw new ApiError(400, "importacao_invalida", "save do aparelho inválido");
    const importado = novaConta(user.id, importSave(importar, now), now);
    if (!conta) {
      if (!(await store.criarConta(importado))) throw conflito("a conta foi aberta ao mesmo tempo; tente de novo", "concorrencia");
    } else if (!(await store.gravarConta(user.id, conta.rev, importado, now.toISOString()))) {
      throw conflito("a conta mudou ao mesmo tempo; tente de novo", "concorrencia");
    }
    conta = await store.conta(user.id);
    perfil = await garantirPerfil(ctx, conta!.save);
    await store.atualizarPerfil(user.id, { importado_em: now.toISOString() });
    perfil = await store.perfil(user.id);
  } else if (!conta) {
    // Duas aberturas ao mesmo tempo: a segunda perde a corrida e lê a da primeira.
    await store.criarConta(novaConta(user.id, newAccountSave(randomToken(), now), now));
    conta = await store.conta(user.id);
  }
  if (!conta) throw new Error("conta sumiu depois de criada");
  perfil = perfil ?? (await garantirPerfil(ctx, conta.save));
  return { save: conta.save, rev: conta.rev, perfil, convidado: user.anonimo };
}

/**
 * Aplica as ações em ordem, com o relógio do servidor, sobre o save do servidor. O lote é atômico: se
 * uma ação é recusada, nada vale (400 com `indice`), e o app recarrega pelo `conta.abrir`. `rev` é a
 * que o app tinha ao montar o lote: o mesmo lote com a mesma `rev` (a resposta se perdeu) devolve a
 * mesma resposta em vez de aplicar duas vezes.
 */
export async function contaAcoes(ctx: Ctx, dados: Obj): Promise<ContaResposta> {
  const { store, user, now } = ctx;
  const revCliente = inteiro(dados.rev, "rev", 0);
  const acoes = lista(dados.acoes, "acoes", MAX_ACOES).map(validarAcao);
  const hash = hash53(JSON.stringify(acoes));

  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    const conta = await store.conta(user.id);
    if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
    const lote = conta.ultimo_lote;
    if (lote && lote.rev_cliente === revCliente && lote.hash === hash && lote.rev === conta.rev) {
      return { save: conta.save, rev: conta.rev, resultados: lote.resultados, repetido: true };
    }
    if (acoes.length === 0) return { save: conta.save, rev: conta.rev, resultados: [] };

    const save = joinSecret(conta.save, conta.segredo);
    const resultados: unknown[] = [];
    acoes.forEach((acao, i) => {
      try {
        resultados.push(applyAction(save, acao, { now, authority: true }) ?? null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new ApiError(400, "acao_recusada", `ação ${i + 1} (${acao.t}) recusada: ${msg}`, { indice: i });
      }
    });
    save.updatedAt = now.toISOString();
    const { save: pub, secret } = splitSecret(save);
    const rev = conta.rev + 1;
    const ok = await store.gravarConta(user.id, conta.rev, { save: pub, segredo: secret, ultimo_lote: { rev_cliente: revCliente, hash, rev, resultados } }, now.toISOString());
    if (ok) return { save: pub, rev, resultados };
  }
  throw conflito("a conta mudou ao mesmo tempo várias vezes; tente de novo", "concorrencia");
}

/**
 * Muda o save de uma conta fora de `conta.acoes` (recompensa do cooperativo), com a mesma regra de
 * concorrência. `mudar` recebe o save SEM o segredo.
 */
export async function mudarConta<T>(ctx: Pick<Ctx, "store" | "now">, id: string, mudar: (save: SaveData) => T): Promise<T> {
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    const conta = await ctx.store.conta(id);
    if (!conta) throw naoAchou("conta não encontrada", "sem_conta");
    const save = structuredClone(conta.save);
    const out = mudar(save);
    save.updatedAt = ctx.now.toISOString();
    if (await ctx.store.gravarConta(id, conta.rev, { save, segredo: conta.segredo, ultimo_lote: conta.ultimo_lote }, ctx.now.toISOString())) return out;
  }
  throw conflito("a conta mudou ao mesmo tempo várias vezes; tente de novo", "concorrencia");
}
