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
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ...fromUrl, at: Date.now() }));
    } catch {
      // sem armazenamento: o convite vale só nesta abertura
    }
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

export const useInvite = create<{ invite: Invite | null }>(() => ({
  invite: typeof window === "undefined" ? null : takeInvite(),
}));

/** O convite deu certo, foi recusado ou o jogador desistiu: some da aba. */
export function dropInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada guardado
  }
  useInvite.setState({ invite: null });
}
