import type { Engines } from "./engines";
import type { Store } from "./store";
import type { User } from "./types";
import { proibido } from "./util";

/** O que toda rota recebe. `now` é o relógio que vale (o do servidor). */
export interface Ctx {
  store: Store;
  user: User;
  now: Date;
  engines: Engines;
}

/** Ranqueado e Arena: só conta vinculada (o token do convidado traz `is_anonymous`). */
export function exigirVinculada(ctx: Ctx, oQue: string): void {
  if (ctx.user.anonimo) throw proibido(`${oQue} é só para conta vinculada (e-mail ou Google)`, "convidado");
}
