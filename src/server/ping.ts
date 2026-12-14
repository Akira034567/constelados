/** Presença e prazos das partidas (duelo e cooperativo). */
import type { Ctx } from "./context";
import { conferirPrazosCoop } from "./coop";
import { comMudanca, conferirPrazos, ehDuelo } from "./duelo";
import { lerPartida, mudarPartida, participante, resumoPartida } from "./partida";
import { conflito, type Obj } from "./util";

/** O `ping` só grava a presença se a última tem mais que isto (menos escrita). */
const PING_GRAVA_MS = 10_000;

/**
 * `partida.ping { partida }`: o app chama a cada ~10 s enquanto está numa partida. Marca a presença
 * de quem chama e aplica o que venceu (tempo estourado, ausência do outro, sala vazia). Devolve o
 * resumo (`status`, `seq`, `prazo`, `relogios`, `resultado`...).
 */
export async function partidaPing(ctx: Ctx, dados: Obj) {
  const inicial = await lerPartida(ctx, dados);
  const quem = participante(inicial, ctx.user.id);
  if (inicial.status === "fim") return { partida: resumoPartida(inicial) };
  const { partida } = await mudarPartida(ctx, inicial.id, async (p, escolhas) => {
    participante(p, ctx.user.id);
    if (p.status === "fim") return { semMudanca: null };
    const antes = p.relogios?.visto[quem] ?? null;
    const passo = ehDuelo(p) ? await conferirPrazos(ctx, p, escolhas, quem) : await conferirPrazosCoop(ctx, p, escolhas, quem);
    const presencaVelha = !!p.relogios && (!antes || ctx.now.getTime() - Date.parse(antes) >= PING_GRAVA_MS);
    if (passo.eventos.length === 0 && !presencaVelha) return { semMudanca: null };
    return comMudanca(passo, null);
  });
  return { partida: resumoPartida(partida) };
}

/** `duelo.reivindicar { partida }`: o outro estourou o prazo ou sumiu? Aplica. Se não, 409 com o prazo. */
export async function dueloReivindicar(ctx: Ctx, dados: Obj) {
  const { partida } = await partidaPing(ctx, dados);
  if (partida.status !== "fim") throw conflito("o outro jogador ainda está no prazo", "no_prazo", { partida });
  return { partida };
}
