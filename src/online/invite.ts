import { create } from "zustand";

/**
 * Convite por link para uma sala privada: quem abre o link cai no jogo e entra na sala sozinho, sem
 * digitar o código. O link é a página do jogo com o código: `?duelo=K7P2QX` (duelo amistoso) ou
 * `?junto=K7P2QX` (cooperativo: Expedição a dois e Raide). Ver docs/MULTIJOGADOR.md.
 */
export type InviteKind = "duel" | "coop";

export interface Invite {
  kind: InviteKind;
  code: string;
}

const PARAM: Record<InviteKind, string> = { duel: "duelo", coop: "junto" };
/** O código da sala: letras e números (o servidor sorteia 6; a entrada à mão aceita de 4 a 8). */
const CODE = /^[A-Z0-9]{4,8}$/;
/** O convite guardado na aba: sobrevive à ida e volta do login com o Google. */
const KEY = "constelados:convite";
/** A sala espera o segundo jogador por 10 minutos (SALA_MS no servidor): depois disso o convite não vale. */
const MAX_AGE_MS = 10 * 60_000;

/** O link do convite: a página do jogo (sem outros parâmetros) com o código da sala. */
export function inviteLink(invite: Invite, page: string): string {
  const url = new URL(page);
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/index\.html$/, "");
  url.searchParams.set(PARAM[invite.kind], invite.code);
  return url.toString();
}

/** O texto que vai junto do link (com o código, para quem preferir digitar). */
export function inviteText(invite: Invite): string {
  const call = invite.kind === "duel" ? "Vem duelar comigo no Constelados!" : "Vem jogar Constelados comigo!";
  return `${call} Toque no link para entrar na sala (código ${invite.code}):`;
}

/** O texto do convite inteiro: a mensagem e o link (o que se compartilha e o que a ponte do iPhone copia). */
export function inviteMessage(invite: Invite, page: string): string {
  return `${inviteText(invite)} ${inviteLink(invite, page)}`;
}

/** O convite dentro de um texto colado (a mensagem do convite, ou só o link), ou nulo. */
export function inviteFromText(text: string): Invite | null {
  for (const match of text.matchAll(/https?:\/\/\S+/g)) {
    try {
      const invite = parseInvite(new URL(match[0]).search);
      if (invite) return invite;
    } catch {
      // pedaço que parece link mas não é
    }
  }
  return null;
}

/**
 * O iPhone (e o iPad) nunca abre um link no app da tela inicial: abre no Safari, que guarda os dados
 * separado do app. A ponte é a área de transferência: no Safari, o convite oferece copiar; no app, o
 * botão Convite cola e entra. `browser`: iOS no navegador; `app`: iOS pelo ícone da tela inicial.
 */
export function iosBridge(): "browser" | "app" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  // O iPad se apresenta como Mac: o que o denuncia é o toque.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios) return null;
  return document.documentElement.classList.contains("is-standalone") ? "app" : "browser";
}

/** O convite de uma barra de endereço, ou nulo. */
export function parseInvite(search: string): Invite | null {
  const params = new URLSearchParams(search);
  for (const kind of ["duel", "coop"] as const) {
    const code = params.get(PARAM[kind])?.trim().toUpperCase();
    if (code && CODE.test(code)) return { kind, code };
  }
  return null;
}

/** A barra de endereço sem o convite (`?` incluído quando sobra algum parâmetro). */
export function withoutInvite(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(PARAM.duel);
  params.delete(PARAM.coop);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/**
 * O convite com que o jogo abriu. Sai da barra de endereço na hora, para recarregar a página não
 * entrar de novo, e fica guardado na aba até dar certo, o jogador desistir ou a sala vencer.
 */
function takeInvite(): Invite | null {
  const fromUrl = parseInvite(location.search);
  if (fromUrl) {
    history.replaceState(null, "", `${location.pathname}${withoutInvite(location.search)}${location.hash}`);
    remember(fromUrl);
    return fromUrl;
  }
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Invite & { at: number }>;
    const fresh = typeof stored.at === "number" && Date.now() - stored.at < MAX_AGE_MS;
    const kind = stored.kind === "duel" || stored.kind === "coop" ? stored.kind : null;
    const code = typeof stored.code === "string" && CODE.test(stored.code) ? stored.code : null;
    if (fresh && kind && code) return { kind, code };
    sessionStorage.removeItem(KEY);
  } catch {
    // guardado estragado: fica sem convite
  }
  return null;
}

function remember(invite: Invite): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...invite, at: Date.now() }));
  } catch {
    // sem armazenamento: o convite vale só nesta abertura
  }
}

export const useInvite = create<{ invite: Invite | null }>(() => ({
  invite: typeof window === "undefined" ? null : takeInvite(),
}));

/**
 * O botão Convite do app no iPhone: lê a área de transferência (o iOS pede para o jogador tocar em
 * "Colar") e, achando um convite, segue como se o jogo tivesse aberto pelo link. Devolve se achou.
 */
export async function pasteInvite(): Promise<boolean> {
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    return false;
  }
  const invite = inviteFromText(text);
  if (!invite) return false;
  remember(invite);
  useInvite.setState({ invite });
  return true;
}

/** O convite deu certo, foi recusado ou o jogador desistiu: some da aba. */
export function dropInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada guardado
  }
  useInvite.setState({ invite: null });
}
