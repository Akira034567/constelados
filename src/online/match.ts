import { create } from "zustand";
import { useNav } from "../app/nav";
import { joinQueue, leaveQueue } from "./modes";

/**
 * Que partida online abrir (Duelo ou cooperativo, pelo id) e a busca do ranqueado. A tela de partida
 * (`MatchScreen`) abre o controlador (`live.ts`) com o id daqui.
 */
interface MatchStore {
  /** Na fila do ranqueado, esperando adversário. */
  searching: boolean;
  /** Há quanto tempo espera e a janela de rating que o servidor já aceita (segundos, pontos). */
  wait: { espera: number; janela: number } | null;
  /** A partida a abrir. */
  matchId: string | null;
}

export const useMatch = create<MatchStore>(() => ({ searching: false, wait: null, matchId: null }));

/** Abre a tela da partida. */
export function enterMatch(matchId: string): void {
  useMatch.setState({ matchId, searching: false, wait: null });
  useNav.getState().go("match");
}

export function clearMatch(): void {
  useMatch.setState({ matchId: null });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Entra na fila do ranqueado e pergunta de novo a cada 3 s, até achar adversário (e abrir a partida)
 * ou o jogador cancelar. Quem foi pareado entra mesmo se cancelou no meio do caminho: o outro já
 * está esperando a escolha.
 */
export async function searchDuel(): Promise<void> {
  if (useMatch.getState().searching) return;
  useMatch.setState({ searching: true, wait: null });
  try {
    for (;;) {
      const reply = await joinQueue();
      if (reply.partida) return enterMatch(reply.partida.id);
      if (!useMatch.getState().searching) return;
      useMatch.setState({ wait: { espera: reply.espera, janela: reply.janela } });
      await sleep(3000);
      if (!useMatch.getState().searching) return;
    }
  } catch (error) {
    useMatch.setState({ searching: false, wait: null });
    throw error;
  }
}

export async function cancelSearch(): Promise<void> {
  useMatch.setState({ searching: false, wait: null });
  await leaveQueue();
}
