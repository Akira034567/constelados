/** `perfil.salvar` e `perfil.ver`: nome único, avatar e vitrine só de heróis que a conta tem. */
import { squadIds, type SaveData } from "../game/core/save";
import type { Ctx } from "./context";
import { ratingAtual, ratingPublico, temporadaAtual, type RatingPublico } from "./temporada";
import type { Perfil } from "./types";
import { conflito, invalido, isHeroId, lista, naoAchou, texto, type Obj } from "./util";

const NOME_MIN = 3;
const NOME_MAX = 20;
/** Letras (com acento), números, espaço, ponto, hífen e sublinhado. */
const NOME_OK = /^[\p{L}\p{N} ._-]+$/u;
const TITULO_MAX = 32;
const VITRINE_MAX = 4;

function limparNome(raw: unknown): string {
  const nome = texto(raw, "nome", 100).trim().replace(/\s+/g, " ");
  if (nome.length < NOME_MIN || nome.length > NOME_MAX) throw invalido(`o nome tem de ter de ${NOME_MIN} a ${NOME_MAX} letras`, "nome_invalido");
  if (!NOME_OK.test(nome)) throw invalido("o nome só aceita letras, números, espaço, ponto, hífen e sublinhado", "nome_invalido");
  return nome;
}

/** Cria o perfil da conta, se ainda não há, com um nome livre ("Viajante 4821"). */
export async function garantirPerfil(ctx: Pick<Ctx, "store" | "user" | "now">, save: SaveData): Promise<Perfil> {
  const { store, user, now } = ctx;
  const existente = await store.perfil(user.id);
  if (existente) return existente;
  for (let i = 0; i < 20; i++) {
    const digitos = i < 10 ? 4 : 6;
    const n = Math.floor(Math.random() * 10 ** digitos)
      .toString()
      .padStart(digitos, "0");
    const perfil: Perfil = {
      id: user.id,
      nome: `Viajante ${n}`,
      avatar: squadIds(save.squad)[0] ?? null,
      titulo: null,
      vitrine: [],
      importado_em: null,
      criado_em: now.toISOString(),
    };
    if (await store.criarPerfil(perfil)) return perfil;
    // Pode ser a corrida com outra abertura da mesma conta.
    const outro = await store.perfil(user.id);
    if (outro) return outro;
  }
  throw new Error("não achei um nome livre para o perfil");
}

/** Edita o próprio perfil. Campos ausentes ficam como estão; `null` limpa avatar e título. */
export async function perfilSalvar(ctx: Ctx, dados: Obj): Promise<{ perfil: Perfil }> {
  const { store, user } = ctx;
  const conta = await store.conta(user.id);
  if (!conta) throw naoAchou("a conta ainda não foi aberta (conta.abrir)", "sem_conta");
  const tem = (id: unknown) => isHeroId(id) && !!conta.save.roster[id];
  const patch: Partial<Perfil> = {};

  if (dados.nome !== undefined) patch.nome = limparNome(dados.nome);
  if (dados.avatar !== undefined) {
    if (dados.avatar !== null && !tem(dados.avatar)) throw invalido("o avatar tem de ser um herói da sua coleção", "avatar_invalido");
    patch.avatar = dados.avatar as string | null;
  }
  if (dados.titulo !== undefined) {
    if (dados.titulo === null || dados.titulo === "") patch.titulo = null;
    else patch.titulo = texto(dados.titulo, "titulo", TITULO_MAX).trim();
  }
  if (dados.vitrine !== undefined) {
    const vitrine = lista(dados.vitrine, "vitrine", VITRINE_MAX);
    if (!vitrine.every(tem)) throw invalido("a vitrine só aceita heróis da sua coleção", "vitrine_invalida");
    if (new Set(vitrine).size !== vitrine.length) throw invalido("herói repetido na vitrine", "vitrine_invalida");
    patch.vitrine = vitrine as string[];
  }

  await garantirPerfil(ctx, conta.save);
  if (!(await store.atualizarPerfil(user.id, patch))) throw conflito("esse nome já é de outro jogador", "nome_em_uso");
  return { perfil: (await store.perfil(user.id))! };
}

export interface PerfilPublico {
  perfil: Omit<Perfil, "importado_em">;
  temporada: { id: number; nome: string; fim: string };
  ratings: { duelo: RatingPublico; arena: RatingPublico };
  colecao: { herois: number; estagios: number; lutasVencidas: number } | null;
}

/** Perfil público com estatísticas. Sem `usuario` nem `nome`, o próprio. */
export async function perfilVer(ctx: Ctx, dados: Obj): Promise<PerfilPublico> {
  const { store, user, now } = ctx;
  let perfil: Perfil | null;
  if (typeof dados.usuario === "string") perfil = await store.perfil(dados.usuario);
  else if (typeof dados.nome === "string") perfil = await store.perfilPorNome(dados.nome.trim());
  else perfil = await store.perfil(user.id);
  if (!perfil) throw naoAchou("perfil não encontrado");

  const temporada = await temporadaAtual(store, now);
  const [duelo, arena, conta] = await Promise.all([
    ratingAtual(store, perfil.id, "duelo", temporada),
    ratingAtual(store, perfil.id, "arena", temporada),
    store.conta(perfil.id),
  ]);
  const { importado_em: _importado, ...publico } = perfil;
  return {
    perfil: publico,
    temporada: { id: temporada.id, nome: temporada.nome, fim: temporada.fim },
    ratings: { duelo: ratingPublico(duelo), arena: ratingPublico(arena) },
    colecao: conta
      ? {
          herois: Object.keys(conta.save.roster).length,
          estagios: conta.save.campaign.cleared,
          lutasVencidas: conta.save.stats.battlesWon,
        }
      : null,
  };
}
