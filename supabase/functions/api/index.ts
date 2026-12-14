// Função `api` do Constelados (Deno, Supabase Edge Functions). Fina de propósito: CORS, quem é o
// usuário (pelo token), a conexão com o Postgres e a chamada ao motor empacotado. Toda a lógica das
// rotas está em src/server (testada no vitest) e chega aqui por `npm run motor`, que gera
// ../_shared/motor.js. Ver docs/MULTIJOGADOR.md, "Servidor".
//
// Banco: direto pelo `SUPABASE_DB_URL` (papel postgres, dono das tabelas, fora do RLS) com o
// postgres.js, e não pelo supabase-js com a chave de serviço: as rotas precisam de transação entre
// tabelas (fim do duelo e os dois ratings, recompensa dos dois jogadores) e de `update ... where rev`,
// e o PostgREST não faz transação. `prepare: false` deixa a conexão passar pelo pooler em modo
// transação, se o `SUPABASE_DB_URL` apontar para ele.
import postgres from "npm:postgres@3.4.7";
import { createServer, MOTOR_BUILD } from "../_shared/motor.js";

/** Onde o app roda: o GitHub Pages e, em desenvolvimento, qualquer porta de localhost. */
const ORIGEM_PAGES = "https://akira034567.github.io";
const ORIGEM_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** Maior corpo aceito (o save importado e o `log` de uma luta longa cabem com folga). */
const CORPO_MAX = 2_000_000;

function cabecalhos(origem: string | null): Record<string, string> {
  const permitida = origem && (origem === ORIGEM_PAGES || ORIGEM_LOCAL.test(origem)) ? origem : ORIGEM_PAGES;
  return {
    "Access-Control-Allow-Origin": permitida,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
    "Content-Type": "application/json; charset=utf-8",
  };
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const CHAVE_API = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DB_URL = Deno.env.get("SUPABASE_DB_URL") ?? "";

// deno-lint-ignore no-explicit-any
type PgLike = any;

/** O `Sql` mínimo que o motor espera, sobre o postgres.js (dentro de transação, `begin` vira savepoint). */
function adaptar(sql: PgLike) {
  return {
    query: (text: string, params: unknown[] = []) => sql.unsafe(text, params),
    begin: <T>(fn: (s: ReturnType<typeof adaptar>) => Promise<T>): Promise<T> =>
      typeof sql.begin === "function" ? sql.begin((tx: PgLike) => fn(adaptar(tx))) : sql.savepoint((tx: PgLike) => fn(adaptar(tx))),
  };
}

const pg = postgres(DB_URL, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10 });
const api = createServer(adaptar(pg), {
  onError: (err: unknown, rota: string) => console.error(`[api] erro em ${rota}:`, err),
});
console.log(`[api] motor ${MOTOR_BUILD}`);

/** O usuário do token (o Auth confere a assinatura e diz se é convidado). `null`: sem sessão válida. */
async function usuarioDoToken(req: Request): Promise<{ id: string; anonimo: boolean } | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: CHAVE_API, authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user && typeof user.id === "string" ? { id: user.id, anonimo: user.is_anonymous === true } : null;
}

Deno.serve(async (req) => {
  const headers = cabecalhos(req.headers.get("origin"));
  const responder = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return responder(405, { erro: "use POST", codigo: "metodo" });

  const texto = await req.text();
  if (texto.length > CORPO_MAX) return responder(413, { erro: "corpo grande demais", codigo: "corpo_grande" });
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder(400, { erro: "corpo não é JSON", codigo: "invalido" });
  }

  try {
    const usuario = await usuarioDoToken(req);
    const { status, body } = await api(usuario, corpo);
    return responder(status, body);
  } catch (err) {
    console.error("[api] erro fora das rotas:", err);
    return responder(500, { erro: "erro interno do servidor", codigo: "interno" });
  }
});
