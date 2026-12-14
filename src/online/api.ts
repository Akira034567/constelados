import { supabase } from "./client";

/** Erro que o servidor devolveu (`status` 4xx: a ação não vale; 0: sem conexão). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** O servidor recusou (não adianta tentar de novo). */
  get refused(): boolean {
    return this.status >= 400 && this.status < 500;
  }
  /** O `codigo` da recusa (`fora_de_ordem`, `ja_em_partida`...). */
  get code(): string | undefined {
    const codigo = (this.detail as { codigo?: unknown } | undefined)?.codigo;
    return typeof codigo === "string" ? codigo : undefined;
  }
}

/** Prazo de uma chamada: sem ele, um pedido que a rede perdeu trava a fila da partida para sempre. */
const CALL_TIMEOUT_MS = 15_000;

/** Chama uma rota da função `api` do servidor (ver docs/MULTIJOGADOR.md, "Rotas"). */
export async function call<T>(rota: string, dados: Record<string, unknown> = {}): Promise<T> {
  const sb = await supabase();
  const { data, error } = await sb.functions.invoke("api", { body: { rota, ...dados }, timeout: CALL_TIMEOUT_MS });
  if (!error) return data as T;
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) {
    let body: { erro?: string } & Record<string, unknown> = {};
    try {
      body = await context.clone().json();
    } catch {
      // resposta sem corpo JSON
    }
    throw new ApiError(body.erro ?? error.message, context.status, body);
  }
  throw new ApiError(error.message || "sem conexão", 0);
}
