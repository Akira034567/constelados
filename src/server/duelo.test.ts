import { describe, expect, it } from "vitest";
import { AUSENCIA_MS, RESERVA_MS } from "./duelo";
import { montar, novoUsuario, toyDuel, type ToyDuel } from "./testkit";
import type { User } from "./types";

type T = ReturnType<typeof montar>;

async function abrirContas(t: T, ...users: User[]) {
  for (const u of users) await t.ok(u, "conta.abrir");
}

/** Sala amistosa com os dois dentro e os dois escolhidos: o duelo começa. */
async function dueloAmistoso(t: T) {
  const a = novoUsuario(true);
  const b = novoUsuario(true);
  await abrirContas(t, a, b);
  const { partida, codigo } = await t.ok(a, "duelo.sala");
  await t.ok(b, "duelo.entrar", { codigo: codigo.toLowerCase() });
  await t.ok(a, "duelo.escolher", { partida: partida.id, esquadrao: ["lince", "corvo", null, null] });
  const r = await t.ok(b, "duelo.escolher", { partida: partida.id, esquadrao: ["flecha", null, null, null] });
  expect(r.comecou).toBe(true);
  return { a, b, id: partida.id as string };
}

const estado = (t: T, id: string) => t.store.data.partidas.get(id)!.estado as ToyDuel;
const quemJoga = (t: T, id: string, a: User, b: User) => (estado(t, id).vez === 0 ? [a, b] : [b, a]) as [User, User];
const seqDe = (t: T, id: string) => t.store.data.partidas.get(id)!.seq;
const canal = (t: T, id: string) => t.store.data.comandos.filter((c) => c.partida === id).map((c) => c.comando as { t?: string });

describe("duelo amistoso por sala", () => {
  it("sala, código, escolha secreta e início pelo canal", async () => {
    const t = montar({ duel: toyDuel });
    const { a, id } = await dueloAmistoso(t);
    const p = t.store.data.partidas.get(id)!;
    expect(p.status).toBe("jogando");
    expect(p.relogios).toMatchObject({ reserva: [RESERVA_MS, RESERVA_MS], estouros: [0, 0] });
    expect(p.telemetria?.esquadroes).toEqual([["lince", "corvo"], ["flecha"]]);
    const eventos = canal(t, id).map((c) => c.t);
    expect(eventos).toEqual(["sala", "entrou", "escolheu", "escolheu", "inicio"]);
    // O `escolheu` não revela nada; o `inicio` traz o estado do motor.
    expect(Object.keys(canal(t, id)[2]!)).toEqual(["t", "jogador"]);
    expect((canal(t, id)[4] as { estado: ToyDuel }).estado.teams).toEqual([["lince", "corvo"], ["flecha"]]);
    // Não dá para abrir outra partida enquanto esta não acaba.
    expect((await t.chamar(a, "duelo.sala")).status).toBe(409);
  });

  it("escolha: só heróis da conta, e a sala recusa estranho, cheia e o próprio dono", async () => {
    const t = montar({ duel: toyDuel });
    const [a, b, c] = [novoUsuario(true), novoUsuario(true), novoUsuario(true)];
    await abrirContas(t, a, b, c);
    const { partida, codigo } = await t.ok(a, "duelo.sala");
    expect((await t.chamar(a, "duelo.entrar", { codigo })).status).toBe(409);
    expect((await t.chamar(a, "duelo.escolher", { partida: partida.id, esquadrao: ["orion", null, null, null] })).status).toBe(400);
    await t.ok(b, "duelo.entrar", { codigo });
    expect((await t.chamar(c, "duelo.entrar", { codigo })).status).toBe(409);
    expect((await t.chamar(c, "duelo.escolher", { partida: partida.id, esquadrao: ["lince"] })).status).toBe(403);
  });

  it("comando: confere seq e vez, aplica no motor e grava no canal; o fim não mexe em rating", async () => {
    const t = montar({ duel: toyDuel });
    const { a, b, id } = await dueloAmistoso(t);
    const [vez, outro] = quemJoga(t, id, a, b);
    const seq = seqDe(t, id);
    expect((await t.chamar(outro, "duelo.comando", { partida: id, seq: seq + 1, comando: { t: "hit" } })).status).toBe(409);
    const fora = await t.chamar(vez, "duelo.comando", { partida: id, seq: seq + 5, comando: { t: "hit" } });
    expect(fora.status).toBe(409);
    expect(fora.body).toMatchObject({ codigo: "fora_de_ordem", seq });
    expect((await t.chamar(vez, "duelo.comando", { partida: id, seq: seq + 1, comando: { t: "voar" } })).status).toBe(400);

    let atual = vez;
    let proximo = outro;
    for (let i = 0; i < 5; i++) {
      // Quem começou bate 3 vezes; o outro só passa.
      const r = await t.ok(atual, "duelo.comando", { partida: id, seq: seqDe(t, id) + 1, comando: { t: atual === vez ? "hit" : "pass" } });
      expect(r.seq).toBe(seqDe(t, id) - (r.partida.status === "fim" ? 1 : 0));
      [atual, proximo] = [proximo, atual];
    }
    const p = t.store.data.partidas.get(id)!;
    expect(p).toMatchObject({ status: "fim", resultado: "vitoria", vencedor: vez.id, motivo: "abates" });
    expect(p.telemetria?.vencedor).toBe(p.jogadores.indexOf(vez.id));
    expect(canal(t, id).at(-1)).toMatchObject({ t: "fim", resultado: "vitoria" });
    expect(t.store.data.ratings.size).toBe(0);
  });

  it("relógio: 40 s por vez + reserva; estourou encerra a vez, três seguidos é derrota", async () => {
    const t = montar({ duel: toyDuel });
    const { a, b, id } = await dueloAmistoso(t);
    const [vez, outro] = quemJoga(t, id, a, b);
    // Usa 45 s numa vez: 5 s saem da reserva.
    t.avancar(45_000);
    await t.ok(vez, "duelo.comando", { partida: id, seq: seqDe(t, id) + 1, comando: { t: "pass" } });
    const ivez = t.store.data.partidas.get(id)!.jogadores.indexOf(vez.id);
    expect(t.store.data.partidas.get(id)!.relogios!.reserva[ivez]).toBe(RESERVA_MS - 5_000);

    // O outro está presente (o app dele chama o ping a cada 10 s) mas não joga: estoura, a vez passa,
    // quem joga direito passa logo, e de novo. Sem reserva, os estouros seguintes vêm aos 40 s.
    for (let i = 0; i < 3 && t.store.data.partidas.get(id)!.status !== "fim"; i++) {
      const tempos = canal(t, id).filter((c) => c.t === "tempo").length;
      while (canal(t, id).filter((c) => c.t === "tempo").length === tempos) {
        t.avancar(10_000);
        await t.ok(outro, "partida.ping", { partida: id });
      }
      const p = t.store.data.partidas.get(id)!;
      if (p.status === "fim") break;
      await t.ok(vez, "duelo.comando", { partida: id, seq: p.seq + 1, comando: { t: "pass" } });
    }
    const p = t.store.data.partidas.get(id)!;
    expect(canal(t, id).filter((c) => c.t === "tempo")).toHaveLength(3);
    expect(p).toMatchObject({ status: "fim", resultado: "vitoria", vencedor: vez.id, motivo: "tempo" });
  });

  it("ausência: 60 s sem chamada na vez é derrota (o outro reivindica)", async () => {
    const t = montar({ duel: toyDuel });
    const { a, b, id } = await dueloAmistoso(t);
    const [vez, outro] = quemJoga(t, id, a, b);
    t.avancar(AUSENCIA_MS - 1_000);
    const cedo = await t.chamar(outro, "duelo.reivindicar", { partida: id });
    expect(cedo.status).toBe(409);
    t.avancar(2_000);
    const r = await t.ok(outro, "duelo.reivindicar", { partida: id });
    expect(r.partida).toMatchObject({ status: "fim", resultado: "vitoria", vencedor: outro.id, motivo: "ausencia" });
    expect((await t.chamar(vez, "duelo.comando", { partida: id, seq: seqDe(t, id) + 1, comando: { t: "hit" } })).status).toBe(409);
  });

  it("desistir: o outro vence; sala sem convidado só fecha", async () => {
    const t = montar({ duel: toyDuel });
    const { a, b, id } = await dueloAmistoso(t);
    const r = await t.ok(a, "duelo.desistir", { partida: id });
    expect(r.partida).toMatchObject({ status: "fim", vencedor: b.id, motivo: "desistencia" });
    const { partida } = await t.ok(a, "duelo.sala");
    expect((await t.ok(a, "duelo.desistir", { partida: partida.id })).partida).toMatchObject({ resultado: "cancelada" });
  });

  it("sala vencida sem convidado e escolha vencida com um só são encerradas na próxima chamada", async () => {
    const t = montar({ duel: toyDuel });
    const [a, b] = [novoUsuario(true), novoUsuario(true)];
    await abrirContas(t, a, b);
    const { partida, codigo } = await t.ok(a, "duelo.sala");
    await t.ok(b, "duelo.entrar", { codigo });
    await t.ok(a, "duelo.escolher", { partida: partida.id, esquadrao: ["lince"] });
    t.avancar(91_000);
    const r = await t.ok(a, "partida.ping", { partida: partida.id });
    expect(r.partida).toMatchObject({ status: "fim", resultado: "vitoria", vencedor: a.id, motivo: "escolha" });
  });

  it("sem motor de duelo: a sala abre e o canal anda, a escolha e a fila respondem 501", async () => {
    const t = montar();
    const [a, b] = [novoUsuario(), novoUsuario()];
    await abrirContas(t, a, b);
    const { partida, codigo } = await t.ok(a, "duelo.sala");
    await t.ok(b, "duelo.entrar", { codigo });
    const r = await t.chamar(a, "duelo.escolher", { partida: partida.id, esquadrao: ["lince"] });
    expect(r.status).toBe(501);
    expect((r.body as { codigo: string }).codigo).toBe("motor_ausente");
    expect((await t.chamar(a, "duelo.fila")).status).toBe(501);
    expect((await t.ok(b, "duelo.desistir", { partida: partida.id })).partida).toMatchObject({ status: "fim", vencedor: a.id });
  });
});

describe("duelo ranqueado pela fila", () => {
  it("convidado fica de fora; dois vinculados perto no rating são pareados, e o fim mexe no rating", async () => {
    const t = montar({ duel: toyDuel });
    const convidado = novoUsuario(true);
    const [a, b] = [novoUsuario(), novoUsuario()];
    await abrirContas(t, convidado, a, b);
    const recusa = await t.chamar(convidado, "duelo.fila");
    expect(recusa.status).toBe(403);
    expect((recusa.body as { codigo: string }).codigo).toBe("convidado");

    const espera = await t.ok(a, "duelo.fila");
    expect(espera).toMatchObject({ partida: null, rating: 1500, janela: 100 });
    const pareado = await t.ok(b, "duelo.fila");
    expect(pareado.partida).toBeTruthy();
    // Quem esperava descobre na próxima chamada (ou pelo tempo real).
    expect(pareado.time).toBe(pareado.partida.jogadores.indexOf(b.id));
    expect((await t.ok(a, "duelo.fila")).partida.id).toBe(pareado.partida.id);
    const id = pareado.partida.id as string;
    expect(canal(t, id)[0]).toMatchObject({ t: "pareado" });

    await t.ok(a, "duelo.escolher", { partida: id, esquadrao: ["lince", "corvo", "flecha", null] });
    await t.ok(b, "duelo.escolher", { partida: id, esquadrao: ["lince", null, null, null] });
    const [vez, outro] = quemJoga(t, id, a, b);
    let atual = vez;
    for (let i = 0; i < 5; i++) {
      await t.ok(atual, "duelo.comando", { partida: id, seq: seqDe(t, id) + 1, comando: { t: atual === vez ? "hit" : "pass" } });
      atual = atual === vez ? outro : vez;
    }
    const fim = canal(t, id).at(-1) as { t: string; ratings: { rating: number }[] };
    expect(fim.t).toBe("fim");
    const venc = await t.ok(vez, "ranking", { modo: "duelo" });
    expect(venc.eu).toMatchObject({ posicao: 1, jogos: 1, vitorias: 1 });
    expect(venc.eu.rating).toBeGreaterThan(1500);
    const perd = await t.ok(outro, "ranking", { modo: "duelo" });
    expect(perd.eu).toMatchObject({ posicao: 2, derrotas: 1 });
    expect(fim.ratings.map((r) => r.rating).sort()).toEqual([venc.eu.rating, perd.eu.rating].sort());
  });

  it("a janela de rating alarga com a espera", async () => {
    const t = montar({ duel: toyDuel });
    const [a, b] = [novoUsuario(), novoUsuario()];
    await abrirContas(t, a, b);
    await t.store.gravarRating({ usuario: a.id, temporada: 1, modo: "duelo", rating: 1800, rd: 80, volatilidade: 0.06, jogos: 20, vitorias: 15, derrotas: 5, empates: 0, atualizado_em: t.now.toISOString() });
    expect((await t.ok(a, "duelo.fila")).partida).toBeNull();
    expect((await t.ok(b, "duelo.fila")).partida).toBeNull();
    // 300 pontos: só depois de ~40 s de espera de alguém.
    t.avancar(15_000);
    await t.ok(a, "duelo.fila");
    expect((await t.ok(b, "duelo.fila")).partida).toBeNull();
    t.avancar(15_000);
    await t.ok(a, "duelo.fila");
    t.avancar(15_000);
    expect((await t.ok(b, "duelo.fila")).partida).toBeTruthy();
  });

  it("quem some da fila não é pareado; sair da fila tira", async () => {
    const t = montar({ duel: toyDuel });
    const [a, b, c] = [novoUsuario(), novoUsuario(), novoUsuario()];
    await abrirContas(t, a, b, c);
    await t.ok(a, "duelo.fila");
    t.avancar(25_000);
    expect((await t.ok(b, "duelo.fila")).partida).toBeNull();
    await t.ok(b, "duelo.sair_fila");
    expect((await t.ok(c, "duelo.fila")).partida).toBeNull();
  });
});
