import { describe, expect, it } from "vitest";
import type { SaveData } from "../game/core/save";
import { createMirrorBattle, melhorQue, mirrorChallenge, mirrorHeroes, mirrorWeek } from "./espelhado";
import { jogarAteOFim, montar, novoUsuario } from "./testkit";

describe("Desafio Espelhado: a semana", () => {
  it("vira na segunda, 0h de Brasília", () => {
    expect(mirrorWeek(new Date("2026-12-14T03:00:00Z"))).toBe(0);
    expect(mirrorWeek(new Date("2026-12-21T02:59:59Z"))).toBe(0);
    expect(mirrorWeek(new Date("2026-12-21T03:00:00Z"))).toBe(1);
  });

  it("o desafio sai só do número da semana (o mesmo para todos)", () => {
    expect(mirrorChallenge(5)).toEqual(mirrorChallenge(5));
    const semanas = new Set(Array.from({ length: 12 }, (_, i) => mirrorChallenge(i).encontro));
    expect(semanas.size).toBeGreaterThan(1);
    expect(mirrorChallenge(1).inicio).toBe("2026-12-21T03:00:00.000Z");
  });

  it("placar: vitória antes de tudo, depois menos turnos, depois mais HP", () => {
    expect(melhorQue({ venceu: true, turnos: 9, hp_pct: 1 }, { venceu: false, turnos: 1, hp_pct: 100 })).toBe(true);
    expect(melhorQue({ venceu: true, turnos: 4, hp_pct: 10 }, { venceu: true, turnos: 5, hp_pct: 90 })).toBe(true);
    expect(melhorQue({ venceu: true, turnos: 4, hp_pct: 50 }, { venceu: true, turnos: 4, hp_pct: 60 })).toBe(false);
  });
});

describe("Desafio Espelhado: as rotas", () => {
  /** Uma conta com os heróis evoluídos o bastante para vencer o desafio desta semana com o robô. */
  async function contaForte(t: ReturnType<typeof montar>) {
    const u = novoUsuario(true);
    await t.ok(u, "conta.abrir");
    const conta = t.store.data.contas.get(u.id)!;
    for (const h of Object.values(conta.save.roster)) Object.assign(h!, { level: 40, ascension: 3, awakening: 6 });
    return { u, save: conta.save as SaveData };
  }

  it("o servidor monta a luta com os heróis da conta, refaz pelo log e guarda a melhor tentativa", async () => {
    const t = montar();
    const { u, save } = await contaForte(t);
    const { semana, placar } = await t.ok(u, "espelhado.semana");
    expect(semana.semana).toBe(mirrorWeek(t.now));
    expect(placar).toEqual([]);

    const esquadrao = save.squad;
    const final = jogarAteOFim(createMirrorBattle(semana, mirrorHeroes(save, esquadrao)), 40);
    expect(["won", "lost"]).toContain(final.phase);
    const r = await t.ok(u, "espelhado.enviar", { esquadrao, log: final.log });
    expect(r.resultado.venceu).toBe(final.phase === "won");
    expect(r.resultado.turnos).toBe(final.turn);
    expect(r.melhor).toBe(true);

    // Uma tentativa pior não substitui (mas conta como tentativa).
    const pior = await t.ok(u, "espelhado.enviar", { esquadrao, log: final.log });
    expect(pior.melhor).toBe(false);
    expect(pior.eu.tentativas).toBe(2);

    const depois = await t.ok(u, "espelhado.semana");
    if (final.phase === "won") {
      expect(depois.placar).toHaveLength(1);
      expect(depois.placar[0]).toMatchObject({ posicao: 1, usuario: u.id });
      expect(depois.placar[0].log).toBeUndefined();
      expect(depois.eu.posicao).toBe(1);
    } else {
      expect(depois.placar).toHaveLength(0);
    }
  });

  it("recusa log que não fecha a luta, comando que não vale e herói que a conta não tem", async () => {
    const t = montar();
    const { u, save } = await contaForte(t);
    const { semana } = await t.ok(u, "espelhado.semana");
    const final = jogarAteOFim(createMirrorBattle(semana, mirrorHeroes(save, save.squad)), 40);
    expect((await t.chamar(u, "espelhado.enviar", { esquadrao: save.squad, log: final.log!.slice(0, 2) })).status).toBe(400);
    expect((await t.chamar(u, "espelhado.enviar", { esquadrao: save.squad, log: [{ type: "move", unitId: "h:lince", to: { x: 50, y: 50 } }] })).status).toBe(400);
    expect((await t.chamar(u, "espelhado.enviar", { esquadrao: ["orion", null, null, null], log: final.log })).status).toBe(400);
    // Herói evoluído de outro jeito do que lutou: a luta não confere.
    t.store.data.contas.get(u.id)!.save.roster.lince!.level = 1;
    expect((await t.chamar(u, "espelhado.enviar", { esquadrao: save.squad, log: final.log })).status).toBe(400);
  });
});
