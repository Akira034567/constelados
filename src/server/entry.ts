/**
 * Entrada do pacote do motor para a função `api` (Deno): `npm run motor` empacota este arquivo em
 * supabase/functions/_shared/motor.js. Tudo aqui é TypeScript puro, sem navegador nem Node.
 */
import { createApi, type ApiHandler } from "./api";
import { bindEngines } from "./bindings";
import { createPgStore, type Sql } from "./pgStore";

export { createApi, ROTAS, type ApiHandler, type ApiResponse } from "./api";
export { createPgStore, type Sql } from "./pgStore";
export { bindEngines } from "./bindings";

/** A API sobre o Postgres, com os motores que já existem ligados. */
export function createServer(sql: Sql, opts: { onError?: (err: unknown, rota: string) => void } = {}): ApiHandler {
  return createApi({ store: createPgStore(sql), engines: bindEngines(), onError: opts.onError });
}

declare const __MOTOR_BUILD__: string | undefined;
/** Para o log da função: quando o pacote foi gerado (`dev` fora do pacote). */
export const MOTOR_BUILD = typeof __MOTOR_BUILD__ === "string" ? __MOTOR_BUILD__ : "dev";
