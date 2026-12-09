import { describe, expect, it } from "vitest";
import { heroStats } from "../data/heroes";
import { createRun, enterBattle, finishBattle, nextNodes, REWARDS, visitSanctuary } from "./run";

const squad = [
  { heroId: "lince" as const, awakening: 0 },
  { heroId: "orion" as const, awakening: 2 },
];

describe("mapa da expedição", () => {
  it("tem 5 camadas e termina no Eclipse", () => {
    const run = createRun(squad, "mapa");
    expect(new Set(run.nodes.map((n) => n.layer))).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(run.nodes.find((n) => n.layer === 4)!.encounterId).toBe("eclipse");
    expect(run.nodes.find((n) => n.layer === 3)!.kind).toBe("sanctuary");
  });

  it("toda rota tem 5 nós e todo nó leva adiante", () => {
    const run = createRun(squad, "rotas");
    for (const node of run.nodes) {
      if (node.layer < 4) expect(node.next.length).toBeGreaterThan(0);
      for (const id of node.next) expect(run.nodes.find((n) => n.id === id)!.layer).toBe(node.layer + 1);
    }
  });

  it("a mesma semente gera o mesmo mapa", () => {
    expect(createRun(squad, "igual").nodes).toEqual(createRun(squad, "igual").nodes);
  });

  it("o esquadrão entra com os Despertares aplicados", () => {
    const run = createRun(squad, "status");
    expect(run.party[1]!.maxHp).toBe(heroStats("orion", 2).hp);
    // O nível vai até a batalha, onde liga os poderes especiais.
    const fight = enterBattle(run, "n0").battle!;
    expect(fight.units.find((u) => u.id === "h:orion")!.awakening).toBe(2);
  });
});

describe("fluxo da expedição", () => {
  it("só oferece a primeira camada no começo", () => {
    const run = createRun(squad, "inicio");
    expect(nextNodes(run).map((n) => n.id)).toEqual(["n0"]);
  });

  it("vitória concede Fragmentos, guarda o HP e avança", () => {
    let run = enterBattle(createRun(squad, "vitoria"), "n0");
    const battle = structuredClone(run.battle!);
    battle.phase = "won";
    battle.turn = 2;
    battle.units.find((u) => u.id === "h:lince")!.hp = 5;
    const outcome = finishBattle(run, battle, false);
    run = outcome.run;
    expect(outcome.reward).toBe(REWARDS.combat + REWARDS.combatGoal);
    expect(run.party[0]!.hp).toBe(5);
    expect(run.at).toBe("n0");
    expect(nextNodes(run).map((n) => n.layer)).toEqual([1, 1]);
  });

  it("derrota encerra a expedição", () => {
    const run = enterBattle(createRun(squad, "derrota"), "n0");
    const battle = structuredClone(run.battle!);
    battle.phase = "lost";
    const outcome = finishBattle(run, battle, false);
    expect(outcome.run.status).toBe("lost");
    expect(outcome.reward).toBe(0);
  });

  it("o Santuário cura metade e levanta os caídos com 30%", () => {
    let run = createRun(squad, "santuario");
    run = { ...run, at: "n2a", party: [{ ...run.party[0]!, hp: 0 }, { ...run.party[1]!, hp: 2 }] };
    run = visitSanctuary(run, "n3");
    expect(run.party[0]!.hp).toBe(Math.ceil(run.party[0]!.maxHp * 0.3));
    expect(run.party[1]!.hp).toBe(Math.min(run.party[1]!.maxHp, 2 + Math.ceil(run.party[1]!.maxHp * 0.5)));
  });

  it("caídos ficam fora da luta seguinte", () => {
    let run = createRun(squad, "caidos");
    run = { ...run, party: [{ ...run.party[0]!, hp: 0 }, run.party[1]!] };
    run = enterBattle(run, "n0");
    expect(run.battle!.units.filter((u) => u.side === "hero").map((u) => u.kind)).toEqual(["orion"]);
  });

  it("vencer o Eclipse fecha a expedição com o bônus da primeira vez", () => {
    let run = createRun(squad, "chefe");
    run = { ...run, at: "n3" };
    run = enterBattle(run, "n4");
    const battle = structuredClone(run.battle!);
    battle.phase = "won";
    battle.turn = 20;
    const outcome = finishBattle(run, battle, true);
    expect(outcome.run.status).toBe("won");
    expect(outcome.reward).toBe(REWARDS.boss + REWARDS.firstBossClear);
    expect(outcome.bossCleared).toBe(true);
  });
});
