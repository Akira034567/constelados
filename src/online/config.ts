/**
 * Endereço e chave pública do projeto Supabase (variáveis do build: `VITE_SUPABASE_URL` e
 * `VITE_SUPABASE_ANON_KEY`). Sem elas, o jogo é só o local e os modos online não aparecem.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";
export const onlineConfigured = SUPABASE_URL !== "" && SUPABASE_ANON_KEY !== "";
