import { describe, expect, it } from "vitest";
import { createDefaultSave, type SaveData } from "../game/core/save";
import { startStage } from "../game/core/campaign";
import { jogarAteOFim, montar, novoUsuario } from "./testkit";

describe("conta.abrir", () => {
  it("cria a conta com save novo, sem o sorteio do gacha, e um perfil com nome livre", async () => {
    const t = montar();
    const u = novoUsuario(true);
    const r = await t.ok(u, "conta.abrir");
    expect(r.rev).toBe(1);
    expect(r.convidado).toBe(true);
    expect(r.save.gacha.rng).toEqual([0, 0, 0, 0]);
    expect(r.perfil.nome).toMatch(/^Viajante \d{4}$/);
    // O segredo fica no servidor.
    const conta = t.store.data.contas.get(u.id)!;
    expect(conta.segredo.gachaRng).not.toEqual([0, 0, 0, 0]);
    // Abrir de novo devolve a mesma conta.
    const r2 = await t.ok(u, "conta.abrir");
    expect(r2.save.seed).toBe(r.save.seed);
    expect(r2.perfil.nome).toBe(r.perfil.nome);
  });

  it("sem token: 401", async () => {
    const t = montar();
    expect((await t.chamar(null, "conta.abrir")).status).toBe(401);
    expect((await t.chamar(novoUsuario(), "nada.disso")).status).toBe(404);
  });

  it("importa o save do aparelho uma vez, só na primeira abertura e com a importação aberta", async () => {
    const t = montar();
    const local = createDefaultSave("aparelho", new Date("2026-12-01T00:00:00Z"));
    local.fragments = 4321;
    local.campaign = { cleared: 3, stars: [3, 2, 1] };
    const u = novoUsuario();
    const r = await t.ok(u, "conta.abrir", { importar: local });
    expect(r.save.fragments).toBe(4321);
    expect(r.save.campaign.cleared).toBe(3);
    expect(r.save.gacha.rng).toEqual([0, 0, 0, 0]);
    expect(r.perfil.importado_em).toBe(t.now.toISOString());
    // O sorteio do gacha não é o que o aparelho conhecia.
    expect(t.store.data.contas.get(u.id)!.segredo.gachaRng).not.toEqual(local.gacha.rng);
    // Repetir (resposta perdida) não importa de novo nem dá erro.
    const again = await t.ok(u, "conta.abrir", { importar: { ...local, fragments: 99999 } });
    expect(again.save.fragments).toBe(4321);

    // Conta com progresso não importa.
    const v = novoUsuario();
    const aberta = await t.ok(v, "conta.abrir");
    await t.ok(v, "conta.acoes", { rev: aberta.rev, acoes: [{ t: "tutorial", step: "intro" }] });
    expect((await t.chamar(v, "conta.abrir", { importar: local })).status).toBe(409);

    // Importação fechada no config.
    t.store.data.config.permitir_importacao = false;
    const res = await t.chamar(novoUsuario(), "conta.abrir", { importar: local });
    expect(res.status).toBe(403);
    expect((res.body as { codigo: string }).codigo).toBe("importacao_fechada");
  });
});

describe("conta.acoes", () => {
  it("aplica em ordem com o relógio do servidor e sobe a rev", async () => {
    const t = montar();
    const u = novoUsuario();
    const { rev, save } = await t.ok(u, "conta.abrir");
    const before = (save as SaveData).roster.lince!;
    const r = await t.ok(u, "conta.acoes", {
      rev,
      acoes: [
        { t: "setSquad", squad: ["corvo", "lince", null, null] },
        { t: "levelUp", heroId: "lince", target: before.level + 2 },
        { t: "claimDaily" },
      ],
    });
    expect(r.rev).toBe(rev + 1);
    expect(r.resultados).toHaveLength(3);
    expect(r.save.squad).toEqual(["corvo", "lince", null, null]);
    expect(r.save.roster.lince.level).toBe(before.level + 2);
    expect(r.save.daily.lastDay).toBeGreaterThan(0);
    expect(r.save.updatedAt).toBe(t.now.toISOString());
  });

  it("lote atômico: uma ação recusada e nada vale", async () => {
    const t = montar();
    const u = novoUsuario();
    const { rev, save } = await t.ok(u, "conta.abrir");
    const res = await t.chamar(u, "conta.acoes", {
      rev,
      acoes: [
        { t: "setSquad", squad: ["corvo", null, null, null] },
        { t: "startFight", ref: { mode: "stage", index: 50 } }, // estágio fechado
      ],
    });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ codigo: "acao_recusada", indice: 1 });
    const depois = await t.ok(u, "conta.abrir");
    expect(depois.rev).toBe(rev);
    expect(depois.save.squad).toEqual((save as SaveData).squad);
    // Tipo desconhecido também recusa o lote.
    expect((await t.chamar(u, "conta.acoes", { rev, acoes: [{ t: "hackear" }] })).status).toBe(400);
  });

  it("o mesmo lote com a mesma rev (resposta perdida) não aplica duas vezes", async () => {
    const t = montar();
    const u = novoUsuario();
    const { rev } = await t.ok(u, "conta.abrir");
    const lote = { rev, acoes: [{ t: "pull", slot: "featured", count: 10 }] };
    const r1 = await t.ok(u, "conta.acoes", lote);
    const r2 = await t.ok(u, "conta.acoes", lote);
    expect(r2.repetido).toBe(true);
    expect(r2.rev).toBe(r1.rev);
    expect(r2.resultados).toEqual(r1.resultados);
    expect(r2.save.fragments).toBe(r1.save.fragments);
  });

  it("invoca no servidor: o resultado volta, o sorteio continua secreto", async () => {
    const t = montar();
    const u = novoUsuario();
    const { rev, save } = await t.ok(u, "conta.abrir");
    const r = await t.ok(u, "conta.acoes", { rev, acoes: [{ t: "pull", slot: "featured", count: 10 }] });
    expect(r.resultados[0].results).toHaveLength(10);
    expect(r.save.fragments).toBe((save as SaveData).fragments - 1000);
    expect(r.save.gacha.rng).toEqual([0, 0, 0, 0]);
    expect(r.save.stats.pulls).toBe(10);
  });

  it("outro escritor no meio: recarrega e aplica de novo sobre o save novo", async () => {
    const t = montar();
    const u = novoUsuario();
    const { rev } = await t.ok(u, "conta.abrir");
    let vezes = 0;
    t.store.beforeWrite = () => {
      if (vezes++ > 0) return;
      // Outro aparelho grava entre a leitura e a escrita desta chamada.
      const c = t.store.data.contas.get(u.id)!;
      t.store.data.contas.set(u.id, { ...c, rev: c.rev + 1, save: { ...c.save, dust: 77 } });
    };
    const r = await t.ok(u, "conta.acoes", { rev, acoes: [{ t: "tutorial", step: "intro" }] });
    expect(r.rev).toBe(rev + 2);
    expect(r.save.dust).toBe(77);
    expect(r.save.tutorial.intro).toBe(true);
  });

  it("luta de estágio: o servidor refaz pelo log e só então paga; vitória forjada não paga", async () => {
    const t = montar();
    const u = novoUsuario();
    const aberta = await t.ok(u, "conta.abrir");
    const iniciada = await t.ok(u, "conta.acoes", { rev: aberta.rev, acoes: [{ t: "startFight", ref: { mode: "stage", index: 0 } }] });
    // O app monta a mesma luta (mesma semente e contadores) e joga sozinho.
    const local = structuredClone(aberta.save as SaveData);
    const inicial = startStage(local, 0);
    expect(iniciada.resultados[0]).toEqual(inicial);
    const final = jogarAteOFim(inicial);
    expect(final.phase).toBe("won");

    // Forjada: diz que acabou, mas o log não chega ao fim.
    const forjada = await t.chamar(u, "conta.acoes", { rev: iniciada.rev, acoes: [{ t: "finishFight", log: final.log!.slice(0, 3), final }] });
    expect(forjada.status).toBe(400);
    // Comando que a luta não aceita.
    const torta = await t.chamar(u, "conta.acoes", { rev: iniciada.rev, acoes: [{ t: "finishFight", log: [{ type: "move", unitId: "h:lince", to: { x: 99, y: 99 } }] }] });
    expect(torta.status).toBe(400);
    expect((await t.ok(u, "conta.abrir")).save.campaign.cleared).toBe(0);

    const paga = await t.ok(u, "conta.acoes", { rev: iniciada.rev, acoes: [{ t: "finishFight", log: final.log, final }] });
    expect(paga.resultados[0].result.won).toBe(true);
    expect(paga.save.campaign.cleared).toBe(1);
    expect(paga.save.stage).toBeNull();
    expect(paga.save.fragments).toBeGreaterThan(aberta.save.fragments);
  });
});
