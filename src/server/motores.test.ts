/**
 * As rotas com os motores de verdade (`bindings.ts`): um duelo e uma Expedição a dois inteiros, e a
 * prova de que o app, refazendo o `inicio` com os comandos do canal, chega ao mesmo estado do servidor.
 */
import { describe, expect, it } from "vitest";
import { moveOptions, skillTargets } from "../game/core/battle";
import { coopCommand, type CoopState } from "../game/core/coop";
import { activatable, duelCommand, type DuelState } from "../game/core/pvp";
import { ARENA_IDS } from "../game/data/arenas";
import { bindEngines } from "./bindings";
import { montar, novoUsuario } from "./testkit";
import type { Comando, User } from "./types";

type T = ReturnType<typeof montar>;

const canal = (t: T, id: string): Comando[] => t.store.data.comandos.filter((c) => c.partida === id).sort((x, y) => x.seq - y.seq);
const inicio = (t: T, id: string) => canal(t, id).find((c) => (c.comando as { t?: string }).t === "inicio")!.comando as { estado: unknown };

async function sala(t: T, modo: "duelo" | "coop", dados: Record<string, unknown> = {}) {
  const [a, b] = [novoUsuario(true), novoUsuario(true)];
  for (const u of [a, b]) await t.ok(u, "conta.abrir");
  if (modo === "coop") t.store.data.contas.get(a.id)!.save.campaign.cleared = 1;
  const { partida, codigo } = await t.ok(a, `${modo}.sala`, dados);
  await t.ok(b, `${modo}.entrar`, { codigo });
  return { a, b, id: partida.id as string };
}

describe("motores de verdade nas rotas", () => {
  it("duelo amistoso até o fim: o canal refaz o duelo no aparelho", async () => {
    const t = montar(bindEngines());
    const { a, b, id } = await sala(t, "duelo");
    await t.ok(a, "duelo.escolher", { partida: id, esquadrao: ["lince", "corvo", null, null] });
    await t.ok(b, "duelo.escolher", { partida: id, esquadrao: ["flecha", "lince", null, null] });
    const p0 = t.store.data.partidas.get(id)!;
    expect(p0.status).toBe("jogando");
    expect(ARENA_IDS).toContain((p0.estado as DuelState).arena);

    // O estouro de tempo é só do servidor.
    const vez0 = (p0.estado as DuelState).turn;
    const quem0 = vez0 === 0 ? a : b;
    expect((await t.chamar(quem0, "duelo.comando", { partida: id, seq: p0.seq + 1, comando: { type: "timeout" } })).status).toBe(400);

    for (let guard = 0; guard < 400; guard++) {
      const p = t.store.data.partidas.get(id)!;
      if (p.status === "fim") break;
      const d = p.estado as DuelState;
      const user: User = p.jogadores[d.turn] === a.id ? a : b;
      const heroi = activatable(d, d.turn)[0];
      const comandos = heroi ? [{ type: "activate", unitId: heroi }, { type: "finish" }] : [{ type: "pass" }];
      for (const comando of comandos) {
        const seq = t.store.data.partidas.get(id)!.seq + 1;
        await t.ok(user, "duelo.comando", { partida: id, seq, comando });
      }
    }
    const fim = t.store.data.partidas.get(id)!;
    expect(fim.status).toBe("fim");
    expect(["vitoria", "empate"]).toContain(fim.resultado);

    // O aparelho: `inicio` + comandos dos jogadores (e `tempo`, se houver) dão o mesmo duelo.
    let d = inicio(t, id).estado as DuelState;
    for (const c of canal(t, id)) {
      const cmd = c.comando as { t?: string; time?: 0 | 1 };
      if (c.jogador !== null) d = duelCommand(d, c.jogador as 0 | 1, c.comando as never).state;
      else if (cmd.t === "tempo") d = duelCommand(d, cmd.time!, { type: "timeout" }).state;
    }
    expect(d.battle).toEqual((fim.estado as DuelState).battle);
    expect(d.winner).toBe((fim.estado as DuelState).winner);
  });

  it("Expedição a dois até o fim: cada um só nas próprias peças, e o canal refaz a luta", async () => {
    const t = montar(bindEngines());
    const { a, b, id } = await sala(t, "coop", { modo: "expedicao", ref: { mode: "stage", index: 0 } });
    await t.ok(a, "coop.escolher", { partida: id, herois: ["lince", "corvo"] });
    await t.ok(b, "coop.escolher", { partida: id, herois: ["flecha"] });
    const p0 = t.store.data.partidas.get(id)!;
    expect(p0.status).toBe("jogando");
    const pecas = (p0.estado as CoopState).battle.units.filter((u) => u.side === "hero").map((u) => [u.kind, u.player]);
    expect(pecas).toEqual([
      ["lince", 0],
      ["corvo", 0],
      ["flecha", 1],
    ]);

    // Peça do outro jogador: recusado.
    const doOutro = (p0.estado as CoopState).battle.units.find((u) => u.side === "hero" && u.player === 1)!;
    expect((await t.chamar(a, "coop.comando", { partida: id, seq: 0, comando: { type: "move", unitId: doOutro.id, to: { x: 0, y: 0 } } })).status).toBe(400);

    const users = [a, b];
    for (let guard = 0; guard < 60; guard++) {
      if (t.store.data.partidas.get(id)!.status === "fim") break;
      for (const jogador of [0, 1] as const) {
        const minhas = () => (t.store.data.partidas.get(id)!.estado as CoopState).battle.units.filter((u) => u.side === "hero" && u.player === jogador && u.hp > 0);
        for (const h of minhas()) {
          const s = () => (t.store.data.partidas.get(id)!.estado as CoopState).battle;
          if (t.store.data.partidas.get(id)!.status === "fim" || s().phase !== "player") break;
          const passos = [...moveOptions(s(), h.id).values()];
          const ultimo = passos[passos.length - 1];
          if (ultimo && ultimo.length > 1) await t.chamar(users[jogador]!, "coop.comando", { partida: id, seq: 0, comando: { type: "move", unitId: h.id, to: ultimo[ultimo.length - 1] } });
          if (t.store.data.partidas.get(id)!.status === "fim") break;
          const alvo = skillTargets(s(), h.id, "skill")[0];
          if (alvo) await t.chamar(users[jogador]!, "coop.comando", { partida: id, seq: 0, comando: { type: "skill", unitId: h.id, slot: "skill", picks: [alvo] } });
        }
      }
      for (const jogador of [0, 1] as const) {
        if (t.store.data.partidas.get(id)!.status === "fim") break;
        await t.ok(users[jogador]!, "coop.comando", { partida: id, seq: 0, comando: { type: "ready" } });
      }
    }
    const fim = t.store.data.partidas.get(id)!;
    expect(fim.status).toBe("fim");
    expect(["vitoria", "derrota"]).toContain(fim.resultado);

    let s = inicio(t, id).estado as CoopState;
    for (const c of canal(t, id)) if (c.jogador !== null) s = coopCommand(s, c.jogador as 0 | 1, c.comando as never).state;
    expect(s.battle).toEqual((fim.estado as CoopState).battle);
  });

  it("Raide: o motor monta 4 + 4 contra o raide da semana", async () => {
    const t = montar(bindEngines());
    const [a, b] = [novoUsuario(), novoUsuario()];
    for (const u of [a, b]) await t.ok(u, "conta.abrir");
    const { partida, codigo } = await t.ok(a, "coop.sala", { modo: "raide" });
    await t.ok(b, "coop.entrar", { codigo });
    await t.ok(a, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo", "flecha"] });
    const r = await t.ok(b, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo", "flecha"] });
    expect(r.comecou).toBe(true);
    const estado = t.store.data.partidas.get(partida.id)!.estado as CoopState;
    expect(estado.mode).toBe("raid");
    expect(estado.battle.units.filter((u) => u.side === "hero").map((u) => u.player)).toEqual([0, 0, 0, 1, 1, 1]);
  });
});
