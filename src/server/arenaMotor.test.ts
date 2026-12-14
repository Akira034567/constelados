/**
 * A Arena com o motor de verdade (`bindings.ts`): o app joga a luta no aparelho a partir do `estado` de
 * `arena.iniciar` (a IA pilota a defesa entre os comandos dele), manda só os comandos do atacante, e o
 * servidor refaz a luta e chega ao mesmo resultado.
 */
import { describe, expect, it } from "vitest";
import { heroAiActivation } from "../game/core/ai";
import { arenaBoardOf, arenaCommand, arenaResult, attackerLog, type ArenaState } from "../game/core/pvp/arena";
import { arenaDoDuelo, bindEngines } from "./bindings";
import { montar, novoUsuario } from "./testkit";
import type { User } from "./types";

type T = ReturnType<typeof montar>;

async function comDefesa(t: T): Promise<{ a: User; b: User }> {
  const [a, b, c, d] = [novoUsuario(), novoUsuario(), novoUsuario(), novoUsuario()];
  for (const u of [a, b, c, d]) await t.ok(u, "conta.abrir");
  for (const u of [b, c, d]) await t.ok(u, "arena.defesa", { esquadrao: ["lince", "corvo", null, "flecha"] });
  return { a, b };
}

/** O app: joga a luta inteira no aparelho (o atacante também pela IA, aqui) e devolve o estado final. */
function jogarNoAparelho(estado: ArenaState): ArenaState {
  let s = estado;
  for (let guard = 0; s.winner === null; guard++) {
    if (guard > 400) throw new Error("a luta não termina");
    for (const { cmd } of heroAiActivation(s, 0)) {
      if (s.winner !== null) break;
      s = arenaCommand(s, cmd).state;
    }
  }
  return s;
}

describe("Arena com o motor de verdade", () => {
  // Uma luta inteira jogada pela IA dos dois lados: prazo folgado para máquina carregada.
  it("o servidor refaz a luta jogada no aparelho e fecha com o mesmo resultado", async () => {
    const t = montar(bindEngines());
    const { a, b } = await comDefesa(t);
    const { luta, estado } = await t.ok(a, "arena.iniciar", { defensor: b.id, esquadrao: ["corvo", "lince", null, "flecha"] });
    const inicio = estado as ArenaState;
    expect(inicio).toMatchObject({ turn: 0, first: 0, round: 1, winner: null });
    expect(inicio.arena).toBe(arenaDoDuelo(luta.semente));
    expect(arenaBoardOf(luta.semente)).toBe(arenaDoDuelo(luta.semente));
    expect(inicio.battle.units.filter((u) => u.team === 1).map((u) => u.kind)).toEqual(["lince", "corvo", "flecha"]);

    const fim = jogarNoAparelho(inicio);
    const esperado = arenaResult(fim)!;
    // Luta pela metade: não fecha.
    const metade = attackerLog(fim).slice(0, 4);
    const inacabada = await t.chamar(a, "arena.enviar", { luta: luta.id, log: metade });
    expect(inacabada.status).toBe(400);
    expect((inacabada.body as { codigo: string }).codigo).toBe("luta_inacabada");
    // Log forjado (a ultimate sem carga, por um `slot` inventado): recusado.
    const forjado = [{ type: "activate", unitId: "h:corvo" }, { type: "skill", unitId: "h:corvo", slot: "foo", picks: [{ x: 0, y: 0 }] }];
    const recusado = await t.chamar(a, "arena.enviar", { luta: luta.id, log: forjado });
    expect(recusado.status).toBe(400);
    expect((recusado.body as { codigo: string }).codigo).toBe("luta_invalida");

    const r = await t.ok(a, "arena.enviar", { luta: luta.id, log: attackerLog(fim) });
    expect(r.resultado).toBe(esperado);
    const fechada = t.store.data.arenaLutas.get(luta.id)!;
    expect(fechada).toMatchObject({ status: "fim", resultado: esperado });
    const placar = (await t.ok(b, "ranking", { modo: "arena" })).eu;
    expect(placar.jogos).toBe(1);
  }, 60_000);
});
