import { describe, expect, it } from "vitest";
import { COOP_ELIXIR_BONUS, RAID_REWARD } from "../game/core/account";
import { replayReward, STAGES } from "../game/data/campaign";
import { montar, novoUsuario, toyArena, toyCoop, type ToyCoop } from "./testkit";
import type { User } from "./types";

type T = ReturnType<typeof montar>;

async function abrirContas(t: T, ...users: User[]) {
  for (const u of users) await t.ok(u, "conta.abrir");
}

describe("cooperativo", () => {
  it("Expedição a dois: só em estágio vencido; 2 + 2 heróis nas vagas certas; vitória paga os dois", async () => {
    const t = montar({ coop: toyCoop });
    const [a, b] = [novoUsuario(true), novoUsuario(true)];
    await abrirContas(t, a, b);
    const fechado = await t.chamar(a, "coop.sala", { modo: "expedicao", ref: { mode: "stage", index: 0 } });
    expect(fechado.status).toBe(400);
    t.store.data.contas.get(a.id)!.save.campaign.cleared = 3;

    const { partida, codigo } = await t.ok(a, "coop.sala", { modo: "expedicao", ref: { mode: "stage", index: 2 } });
    const entrou = await t.ok(b, "coop.entrar", { codigo });
    expect(entrou.ref).toEqual({ mode: "stage", index: 2 });
    expect((await t.chamar(a, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo", "flecha"] })).status).toBe(400);
    await t.ok(a, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo"] });
    const r = await t.ok(b, "coop.escolher", { partida: partida.id, herois: ["flecha", "lince"] });
    expect(r.comecou).toBe(true);
    const estado = t.store.data.partidas.get(partida.id)!.estado as ToyCoop;
    expect(estado.players).toEqual([["lince@0", "corvo@1"], ["flecha@2", "lince@3"]]);

    const antes = [a, b].map((u) => t.store.data.contas.get(u.id)!.save.elixirs);
    // Os dois agem ao mesmo tempo: o seq que o app manda é informativo.
    const c1 = await t.ok(a, "coop.comando", { partida: partida.id, seq: 99, comando: { t: "hit" } });
    const c2 = await t.ok(b, "coop.comando", { partida: partida.id, seq: 99, comando: { t: "hit" } });
    expect(c2.seq).toBe(c1.seq + 1);
    const p = t.store.data.partidas.get(partida.id)!;
    expect(p).toMatchObject({ status: "fim", resultado: "vitoria" });
    const fim = t.store.data.comandos.filter((c) => c.partida === partida.id).at(-1)!.comando as { recompensas: { elixirs: number }[] };
    const esperado = Math.round(replayReward(STAGES[2]!).elixirs * (1 + COOP_ELIXIR_BONUS));
    expect(fim.recompensas.map((x) => x.elixirs)).toEqual([esperado, esperado]);
    const depois = [a, b].map((u) => t.store.data.contas.get(u.id)!.save.elixirs);
    expect(depois).toEqual(antes.map((e) => e + esperado));
    // O progresso não muda.
    expect(t.store.data.contas.get(b.id)!.save.campaign.cleared).toBe(0);
  });

  it("Raide: só a primeira vitória da semana paga; derrota não paga", async () => {
    const t = montar({ coop: toyCoop });
    const [a, b] = [novoUsuario(), novoUsuario()];
    await abrirContas(t, a, b);
    const jogar = async (comandos: string[]) => {
      const { partida, codigo } = await t.ok(a, "coop.sala", { modo: "raide" });
      await t.ok(b, "coop.entrar", { codigo });
      await t.ok(a, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo", "flecha"] });
      await t.ok(b, "coop.escolher", { partida: partida.id, herois: ["lince", "corvo", "flecha"] });
      for (const c of comandos) await t.ok(a, "coop.comando", { partida: partida.id, seq: 0, comando: { t: c } });
      return t.store.data.partidas.get(partida.id)!;
    };
    const dust0 = t.store.data.contas.get(a.id)!.save.dust;
    expect(await jogar(["lose"])).toMatchObject({ resultado: "derrota" });
    expect(t.store.data.contas.get(a.id)!.save.dust).toBe(dust0);
    await jogar(["hit", "hit"]);
    expect(t.store.data.contas.get(a.id)!.save.dust).toBe(dust0 + RAID_REWARD.dust);
    await jogar(["hit", "hit"]);
    expect(t.store.data.contas.get(a.id)!.save.dust).toBe(dust0 + RAID_REWARD.dust);
  });

  it("5 minutos sem comando: derrota por inatividade, sem recompensa", async () => {
    const t = montar({ coop: toyCoop });
    const [a, b] = [novoUsuario(true), novoUsuario(true)];
    await abrirContas(t, a, b);
    const { partida, codigo } = await t.ok(a, "coop.sala", { modo: "raide" });
    await t.ok(b, "coop.entrar", { codigo });
    await t.ok(a, "coop.escolher", { partida: partida.id, herois: ["lince"] });
    await t.ok(b, "coop.escolher", { partida: partida.id, herois: ["corvo"] });
    t.avancar(5 * 60_000 + 1);
    const r = await t.ok(b, "partida.ping", { partida: partida.id });
    expect(r.partida).toMatchObject({ status: "fim", resultado: "derrota", motivo: "inatividade" });
  });
});

describe("Arena", () => {
  async function comDefesas(t: T) {
    const [a, b, c, d, e] = [novoUsuario(), novoUsuario(), novoUsuario(), novoUsuario(), novoUsuario()];
    await abrirContas(t, a, b, c, d, e);
    for (const u of [b, c, d, e]) await t.ok(u, "arena.defesa", { esquadrao: ["lince", "corvo", null, "flecha"] });
    return { a, b, c, d, e };
  }

  it("só conta vinculada; 3 oponentes; a luta refeita mexe no rating dos dois", async () => {
    const t = montar({ arena: toyArena });
    const { a, b } = await comDefesas(t);
    const convidado = novoUsuario(true);
    await t.ok(convidado, "conta.abrir");
    expect((await t.chamar(convidado, "arena.oponentes")).status).toBe(403);

    const { oponentes } = await t.ok(a, "arena.oponentes");
    expect(oponentes).toHaveLength(3);
    expect(oponentes[0]).toMatchObject({ rating: 1500, poder: expect.any(Number) });
    expect(oponentes.map((o: { usuario: string }) => o.usuario)).not.toContain(a.id);

    const { luta, estado } = await t.ok(a, "arena.iniciar", { defensor: b.id, esquadrao: ["lince", null, null, null] });
    expect(estado).toMatchObject({ attack: 1, defense: 3 });
    expect((await t.chamar(a, "arena.enviar", { luta: luta.id, log: [{ t: "move" }] })).status).toBe(400);
    expect((await t.chamar(a, "arena.enviar", { luta: luta.id, log: [{ t: "trapaca" }] })).status).toBe(400);
    const r = await t.ok(a, "arena.enviar", { luta: luta.id, log: [{ t: "move" }, { t: "win" }] });
    expect(r.resultado).toBe("vitoria");
    expect(r.rating.rating).toBeGreaterThan(1500);
    expect((await t.ok(b, "ranking", { modo: "arena" })).eu.derrotas).toBe(1);
    // Não dá para mandar de novo.
    expect((await t.chamar(a, "arena.enviar", { luta: luta.id, log: [{ t: "win" }] })).status).toBe(409);
  });

  it("luta aberta além do prazo conta como derrota", async () => {
    const t = montar({ arena: toyArena });
    const { a, b } = await comDefesas(t);
    const { luta } = await t.ok(a, "arena.iniciar", { defensor: b.id, esquadrao: ["lince"] });
    t.avancar(31 * 60_000);
    const r = await t.chamar(a, "arena.enviar", { luta: luta.id, log: [{ t: "win" }] });
    expect(r.status).toBe(409);
    expect((await t.ok(a, "ranking", { modo: "arena" })).eu.derrotas).toBe(1);
  });

  it("sem motor da Arena: a defesa e os oponentes funcionam, a luta responde 501", async () => {
    const t = montar();
    const { a, b } = await comDefesas(t);
    expect((await t.ok(a, "arena.oponentes")).oponentes).toHaveLength(3);
    expect((await t.chamar(a, "arena.iniciar", { defensor: b.id, esquadrao: ["lince"] })).status).toBe(501);
  });
});
