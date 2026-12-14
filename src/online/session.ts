import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { create } from "zustand";
import { loadSave, sanitizeSave, SAVE_KEY, type SaveData } from "../game/core/save";
import type { HeroId } from "../game/data/heroes";
import { attachRemote, detachRemote, useMeta } from "../store/meta";
import { ApiError, call } from "./api";
import { supabase } from "./client";
import { onlineConfigured } from "./config";
import { AccountSync, cachedSave, type AccountReply, type SyncState } from "./sync";

/** Perfil público do jogador (tabela `perfis`). */
export interface Profile {
  id: string;
  nome: string;
  avatar: HeroId | null;
  titulo: string | null;
  vitrine: HeroId[];
  importado_em: string | null;
}

export interface OnlineUser {
  id: string;
  /** Convidado: conta anônima, ainda sem e-mail nem Google. */
  anonymous: boolean;
  email: string | null;
}

interface OnlineStore {
  /** `off`: modo local. `starting`: entrando. `on`: conta online aberta. */
  phase: "off" | "starting" | "on";
  user: OnlineUser | null;
  profile: Profile | null;
  sync: SyncState;
  error: string | null;
}

export const useOnline = create<OnlineStore>(() => ({ phase: "off", user: null, profile: null, sync: { kind: "ok" }, error: null }));

const set = useOnline.setState;
/** Marca no aparelho de que o jogo abre na conta online (o id do usuário). */
const MARKER = "constelados.online";

let sync: AccountSync | null = null;
let listening = false;

const userOf = (session: Session): OnlineUser => ({
  id: session.user.id,
  anonymous: !!session.user.is_anonymous,
  email: session.user.email ?? null,
});

function marker(): string | null {
  try {
    return localStorage.getItem(MARKER);
  } catch {
    return null;
  }
}

function setMarker(id: string | null): void {
  try {
    if (id) localStorage.setItem(MARKER, id);
    else localStorage.removeItem(MARKER);
  } catch {
    // sem armazenamento: a próxima abertura começa no local
  }
}

/** O save local do aparelho (o que se importa ao abrir a conta). */
function deviceSave(): SaveData | null {
  try {
    if (!localStorage.getItem(SAVE_KEY)) return null;
    return loadSave(localStorage).save;
  } catch {
    return null;
  }
}

/** Há progresso local que valha oferecer para subir (passou do começo). */
export function deviceHasProgress(): boolean {
  const save = deviceSave();
  return !!save && (save.campaign.cleared > 0 || save.stats.pulls > 0);
}

async function listen(sb: SupabaseClient): Promise<void> {
  if (listening) return;
  listening = true;
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") closeAccount();
    else if (session && useOnline.getState().user) set({ user: userOf(session) });
  });
}

/**
 * Abertura do jogo: se o aparelho estava numa conta online, volta para ela já com o save guardado e
 * confere com o servidor em seguida. Sem servidor configurado, não faz nada.
 */
export async function resumeOnline(): Promise<void> {
  const id = marker();
  if (!onlineConfigured || !id) return;
  const cached = cachedSave(id);
  if (cached) {
    try {
      attachSync(id, 0, sanitizeSave(cached));
    } catch {
      // cache estragado: espera o servidor
    }
  }
  set({ phase: "starting", error: null });
  try {
    const sb = await supabase();
    await listen(sb);
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      setMarker(null);
      closeAccount();
      return;
    }
    await openAccount(data.session, false);
  } catch (error) {
    // Sem conexão: joga com o save guardado, e a fila sobe quando voltar.
    set({ phase: cached ? "on" : "off", error: messageOf(error) });
  }
}

/** Entra como convidado (conta anônima). `importLocal`: sobe o progresso deste aparelho. */
export async function playAsGuest(importLocal: boolean): Promise<void> {
  await enter(async (sb) => {
    const { data, error } = await sb.auth.signInAnonymously();
    if (error || !data.session) throw error ?? new Error("não deu para entrar como convidado");
    return data.session;
  }, importLocal);
}

/**
 * Conta por e-mail, sem senha: o servidor manda um código de 6 dígitos e quem o digita prova que o
 * e-mail é seu. `entrar` serve para conta nova e para a que já existe (um botão só); `vincular`
 * transforma o convidado em conta vinculada, no mesmo id. Ver docs/MULTIJOGADOR.md, "Contas".
 */
export type EmailPurpose = "entrar" | "vincular";

/** Pede o código. Sai sem erro quando o e-mail foi enviado. */
export async function sendEmailCode(email: string, purpose: EmailPurpose): Promise<void> {
  const sb = await supabase();
  const { error } =
    purpose === "vincular"
      ? await sb.auth.updateUser({ email })
      : await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw new Error(translate(error.message));
}

/**
 * Confere o código. `entrar` abre a conta (e sobe o progresso do aparelho se `importLocal` e a conta
 * for nova); `vincular` troca a sessão do convidado pela da conta vinculada, que é a mesma conta.
 */
export async function confirmEmailCode(email: string, code: string, purpose: EmailPurpose, importLocal = false): Promise<void> {
  const token = code.replace(/\D/g, "");
  if (purpose === "entrar") {
    await enter(async (sb) => {
      const { data, error } = await sb.auth.verifyOtp({ email, token, type: "email" });
      if (error || !data.session) throw error ?? new Error("código errado ou vencido");
      return data.session;
    }, importLocal);
    return;
  }
  const sb = await supabase();
  const { data, error } = await sb.auth.verifyOtp({ email, token, type: "email_change" });
  if (error) throw new Error(translate(error.message));
  // A sessão nova traz o token sem `is_anonymous`: é o que libera ranqueado e Arena no servidor.
  const session = data.session ?? (await sb.auth.getSession()).data.session;
  if (session) set({ user: userOf(session) });
}

/** Entra (ou vincula, se for convidado) com Google: sai para o Google e volta para o jogo. */
export async function continueWithGoogle(): Promise<void> {
  const sb = await supabase();
  const redirectTo = `${location.origin}${location.pathname}`;
  const user = useOnline.getState().user;
  if (user?.anonymous) {
    const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo } });
    if (error) throw new Error(translate(error.message));
    return;
  }
  setMarker("pendente");
  const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  if (error) throw new Error(translate(error.message));
}

/** Sai da conta online: o jogo volta ao save local do aparelho. */
export async function signOut(): Promise<void> {
  const sb = await supabase();
  await sync?.drain();
  setMarker(null);
  closeAccount();
  await sb.auth.signOut();
}

/** Edita o próprio perfil (nome, avatar, título, vitrine). */
export async function saveProfile(patch: Partial<Pick<Profile, "nome" | "avatar" | "titulo" | "vitrine">>): Promise<void> {
  const { perfil } = await call<{ perfil: Profile }>("perfil.salvar", patch);
  set({ profile: perfil });
}

/** Espera a fila da conta subir (antes de uma partida online, que usa o save do servidor). */
export async function flushAccount(): Promise<void> {
  await sync?.drain();
}

/** O servidor mexeu no save (recompensa do cooperativo): sobe a fila e busca o save de novo. */
export async function reloadAccount(): Promise<void> {
  await sync?.drain();
  await sync?.reload();
}

/** Quem está jogando neste aparelho (o uuid da conta online), ou nulo. */
export const myUserId = (): string | null => useOnline.getState().user?.id ?? null;

async function enter(signIn: (sb: SupabaseClient) => Promise<Session>, importLocal: boolean): Promise<void> {
  set({ phase: "starting", error: null });
  try {
    const sb = await supabase();
    await listen(sb);
    const session = await signIn(sb);
    await openAccount(session, importLocal);
  } catch (error) {
    set({ phase: useOnline.getState().user ? "on" : "off", error: messageOf(error) });
    throw error;
  }
}

async function openAccount(session: Session, importLocal: boolean): Promise<void> {
  const user = userOf(session);
  const local = importLocal ? deviceSave() : null;
  const reply = await call<AccountReply & { perfil: Profile }>("conta.abrir", local ? { importar: local } : {}).catch((error: unknown) => {
    // Entrar pelo código numa conta que já tem progresso: o do aparelho fica no aparelho, e a conta
    // abre como está (o servidor só importa na primeira abertura).
    if (local && error instanceof ApiError && error.code === "importacao_tardia") return call<AccountReply & { perfil: Profile }>("conta.abrir", {});
    throw error;
  });
  setMarker(user.id);
  attachSync(user.id, reply.rev, reply.save);
  set({ phase: "on", user, profile: reply.perfil, error: null });
}

function attachSync(userId: string, rev: number, save: SaveData): void {
  if (sync && sync.userId !== userId) sync.stop();
  if (!sync || sync.userId !== userId) sync = new AccountSync(userId, rev, (state) => set({ sync: state }));
  attachRemote(sync, save);
  if (rev > 0) void sync.reload();
}

function closeAccount(): void {
  sync?.stop();
  sync = null;
  if (useMeta.getState().mode === "online") detachRemote();
  set({ phase: "off", user: null, profile: null, sync: { kind: "ok" } });
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return translate(error.message);
  return "algo deu errado";
}

/** As mensagens mais comuns do Supabase, em português. */
export function translate(message: string): string {
  if (/token has expired or is invalid|otp.*(expired|invalid)|invalid.*otp/i.test(message)) return "código errado ou vencido: confira, ou peça outro";
  if (/already (been )?registered|already exists/i.test(message)) return "esse e-mail já tem conta: saia do convidado e entre com ele";
  const wait = /only request this after (\d+) seconds?/i.exec(message);
  if (wait) return `espere ${wait[1]} s para pedir outro código`;
  if (/rate limit/i.test(message)) return "muitos e-mails agora: tente de novo daqui a pouco";
  if (/unable to validate email|invalid format|email address .* is invalid/i.test(message)) return "esse e-mail não parece válido";
  if (/signups not allowed|signup.*disabled/i.test(message)) return "o servidor não está aceitando contas novas agora";
  if (/anonymous sign-ins are disabled/i.test(message)) return "o servidor não aceita convidados agora";
  if (/failed to fetch|network/i.test(message)) return "sem conexão";
  return message;
}
