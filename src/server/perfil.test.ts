import { describe, expect, it } from "vitest";
import { calcularResultado, ratingAtual, temporadaAtual } from "./temporada";
import { montar, novoUsuario } from "./testkit";

describe("perfil", () => {
  it("nome único sem diferença de maiúscula, avatar e vitrine só de heróis da conta", async () => {
    const t = montar();
    const a = novoUsuario();
    const b = novoUsuario();
    await t.ok(a, "conta.abrir");
    await t.ok(b, "conta.abrir");
    const r = await t.ok(a, "perfil.salvar", { nome: "  Órion   Caçador ", avatar: "lince", titulo: "Pioneiro", vitrine: ["corvo", "lince"] });
    expect(r.perfil).toMatchObject({ nome: "Órion Caçador", avatar: "lince", titulo: "Pioneiro", vitrine: ["corvo", "lince"] });

    const dup = await t.chamar(b, "perfil.salvar", { nome: "órion caçador" });
    expect(dup.status).toBe(409);
    expect((dup.body as { codigo: string }).codigo).toBe("nome_em_uso");
    expect((await t.chamar(b, "perfil.salvar", { nome: "ab" })).status).toBe(400);
    expect((await t.chamar(b, "perfil.salvar", { nome: "<script>" })).status).toBe(400);
    // Herói que a conta não tem.
    expect((await t.chamar(b, "perfil.salvar", { avatar: "orion" })).status).toBe(400);
    expect((await t.chamar(b, "perfil.salvar", { vitrine: ["lince", "lince"] })).status).toBe(400);
    expect((await t.chamar(b, "perfil.salvar", { avatar: "naoexiste" })).status).toBe(400);
  });

  it("perfil.ver: público, com rating da temporada (1500, provisório) e a coleção", async () => {
    const t = montar();
    const a = novoUsuario();
    const b = novoUsuario();
    await t.ok(a, "conta.abrir");
    await t.ok(b, "conta.abrir");
    await t.ok(a, "perfil.salvar", { nome: "Vega" });
    const visto = await t.ok(b, "perfil.ver", { nome: "vega" });
    expect(visto.perfil.nome).toBe("Vega");
    expect(visto.perfil.importado_em).toBeUndefined();
    expect(visto.ratings.duelo).toMatchObject({ rating: 1500, jogos: 0, liga: { id: "gigante", provisional: true } });
    expect(visto.colecao.herois).toBe(3);
    const eu = await t.ok(a, "perfil.ver");
    expect(eu.perfil.id).toBe(a.id);
    expect((await t.chamar(a, "perfil.ver", { nome: "ninguém" })).status).toBe(404);
  });
});

describe("temporadas e ranking", () => {
  it("cria a temporada seguinte sozinha, e o rating da anterior anda metade do caminho até 1500", async () => {
    const t = montar();
    const u = novoUsuario();
    const v = novoUsuario();
    const t1 = await temporadaAtual(t.store, t.now);
    expect(t1.id).toBe(1);
    const [ru] = await calcularResultado(t.store, t1, "duelo", u.id, v.id, 1, t.now);
    await t.store.gravarRating({ ...ru, rating: 1900, rd: 60 });

    const depois = new Date(Date.parse(t1.fim) + 3 * 86_400_000);
    const t2 = await temporadaAtual(t.store, depois);
    expect(t2).toMatchObject({ id: 2, nome: "Temporada 2", inicio: t1.fim });
    const carry = await ratingAtual(t.store, u.id, "duelo", t2);
    expect(carry.rating).toBe(1700);
    expect(carry.rd).toBe(150);
    expect(carry.jogos).toBe(0);
  });

  it("ranking: os primeiros com nome, e a posição de quem pede", async () => {
    const t = montar();
    const [a, b, c] = [novoUsuario(), novoUsuario(), novoUsuario()];
    for (const u of [a, b, c]) await t.ok(u, "conta.abrir");
    await t.ok(a, "perfil.salvar", { nome: "Altair" });
    const temporada = await temporadaAtual(t.store, t.now);
    const [ra, rb] = await calcularResultado(t.store, temporada, "duelo", a.id, b.id, 1, t.now);
    await t.store.gravarRating(ra);
    await t.store.gravarRating(rb);

    const r = await t.ok(b, "ranking", { modo: "duelo" });
    expect(r.temporada.id).toBe(1);
    expect(r.top.map((l: { nome: string }) => l.nome)[0]).toBe("Altair");
    expect(r.top[0]).toMatchObject({ posicao: 1, vitorias: 1, jogos: 1 });
    expect(r.eu.posicao).toBe(2);
    // Quem não jogou não tem posição.
    expect((await t.ok(c, "ranking", { modo: "duelo" })).eu.posicao).toBeNull();
    expect((await t.chamar(c, "ranking", { modo: "xadrez" })).status).toBe(400);
  });
});
