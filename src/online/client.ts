import type { SupabaseClient } from "@supabase/supabase-js";
import { onlineConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

let client: Promise<SupabaseClient> | null = null;

/**
 * O cliente do Supabase, carregado só quando o jogo vai para o online (o modo local não baixa a
 * biblioteca). A sessão fica guardada no aparelho e se renova sozinha.
 */
export function supabase(): Promise<SupabaseClient> {
  if (!onlineConfigured) return Promise.reject(new Error("servidor não configurado"));
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "constelados.auth" },
      realtime: { params: { eventsPerSecond: 20 } },
    }),
  );
  return client;
}
