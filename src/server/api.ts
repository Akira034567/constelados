/**
 * O roteador da função `api`: `POST { rota, ...dados }` com o token do usuário. Resposta 200 com o
 * corpo da rota; erro com `{ erro, codigo, ...extra }` e status 4xx (501 quando o motor daquele modo
 * ainda não está ligado). Ver docs/MULTIJOGADOR.md, "Rotas da função api".
 */
import { arenaDefesa, arenaEnviar, arenaIniciar, arenaOponentes } from "./arena";
import { contaAbrir, contaAcoes } from "./conta";
import type { Ctx } from "./context";
import { coopComando, coopDesistir, coopEntrar, coopEscolher, coopSala } from "./coop";
import { dueloComando, dueloDesistir, dueloEntrar, dueloEscolher, dueloFila, dueloSairFila, dueloSala } from "./duelo";
import { NO_ENGINES, type Engines } from "./engines";
import { espelhadoEnviar, espelhadoSemana } from "./espelhado";
import { perfilSalvar, perfilVer } from "./perfil";
import { dueloReivindicar, partidaPing } from "./ping";
import { ranking } from "./ranking";
import type { Store } from "./store";
import type { User } from "./types";
import { ApiError, isObj, type Obj } from "./util";

type Rota = (ctx: Ctx, dados: Obj) => Promise<unknown>;

export const ROTAS: Record<string, Rota> = {
  "conta.abrir": contaAbrir,
  "conta.acoes": contaAcoes,
  "perfil.salvar": perfilSalvar,
  "perfil.ver": perfilVer,
  "duelo.fila": dueloFila,
  "duelo.sair_fila": dueloSairFila,
  "duelo.sala": dueloSala,
  "duelo.entrar": dueloEntrar,
  "duelo.escolher": dueloEscolher,
  "duelo.comando": dueloComando,
  "duelo.reivindicar": dueloReivindicar,
  "duelo.desistir": dueloDesistir,
  "partida.ping": partidaPing,
  "coop.sala": coopSala,
  "coop.entrar": coopEntrar,
  "coop.escolher": coopEscolher,
  "coop.comando": coopComando,
  "coop.desistir": coopDesistir,
  "espelhado.semana": espelhadoSemana,
  "espelhado.enviar": espelhadoEnviar,
  "arena.defesa": arenaDefesa,
  "arena.oponentes": arenaOponentes,
  "arena.iniciar": arenaIniciar,
  "arena.enviar": arenaEnviar,
  ranking,
};

export interface ApiOptions {
  store: Store;
  engines?: Engines;
  /** O relógio que vale (o do servidor). Os testes passam um fixo. */
  clock?: () => Date;
  /** Para erro inesperado (500): o servidor registra; o app só recebe "erro interno". */
  onError?: (err: unknown, rota: string) => void;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

export type ApiHandler = (user: User | null, body: unknown) => Promise<ApiResponse>;

export function createApi(opts: ApiOptions): ApiHandler {
  const engines = opts.engines ?? NO_ENGINES;
  const clock = opts.clock ?? (() => new Date());
  return async (user, body) => {
    if (!user) return { status: 401, body: { erro: "entre na conta para usar o servidor", codigo: "sem_token" } };
    if (!isObj(body) || typeof body.rota !== "string") return { status: 400, body: { erro: "corpo: { rota, ...dados }", codigo: "invalido" } };
    const { rota, ...dados } = body;
    const fn = Object.prototype.hasOwnProperty.call(ROTAS, rota) ? ROTAS[rota as string] : undefined;
    if (!fn) return { status: 404, body: { erro: `rota desconhecida: ${String(rota)}`, codigo: "rota_desconhecida" } };
    try {
      const out = await fn({ store: opts.store, user, now: clock(), engines }, dados);
      return { status: 200, body: out ?? {} };
    } catch (err) {
      if (err instanceof ApiError) return { status: err.status, body: { erro: err.message, codigo: err.codigo, ...err.extra } };
      opts.onError?.(err, String(rota));
      return { status: 500, body: { erro: "erro interno do servidor", codigo: "interno" } };
    }
  };
}
