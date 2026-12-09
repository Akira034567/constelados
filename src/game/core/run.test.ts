import { describe, expect, it } from "vitest";
import { enemyStats, type EnemyKind } from "../data/enemies";
import { heroStats } from "../data/heroes";
import { battleXp } from "../data/progression";
import { DEPLOY } from "./battle";
import { createRun, enterBattle, finishBattle, nextNodes, REWARDS, syncParty, visitSanctuary } from "./run";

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

  it("caído não puxa os colegas: cada um entra na casa da sua vaga", () => {
    let run = createRun(
      [
        { heroId: "lince", awakening: 0, slot: 0 },
        { heroId: "flecha", awakening: 0, slot: 1 },
        { heroId: "corvo", awakening: 0, slot: 3 },
      ],
      "vagas",
    );
    run = { ...run, party: run.party.map((m) => (m.heroId === "lince" ? { ...m, hp: 0 } : m)) };
    const heroes = enterBattle(run, "n0").battle!.units.filter((u) => u.side === "hero");
    expect(heroes.map((u) => [u.kind, u.x, u.y])).toEqual([
      ["flecha", DEPLOY[1]!.x, DEPLOY[1]!.y],
      ["corvo", DEPLOY[3]!.x, DEPLOY[3]!.y],
    ]);
  });
});

describe("Céus e níveis na expedição", () => {
  it("o Céu fixa o nível dos inimigos de todas as lutas", () => {
    const run = createRun(squad, "ceu", 3);
    expect(run).toMatchObject({ sky: 3, enemyLevel: 20 });
    const foes = enterBattle(run, "n0").battle!.units.filter((u) => u.side === "enemy");
    for (const e of foes) {
      expect(e.level).toBe(20);
      expect(e.maxHp).toBe(enemyStats(e.kind as EnemyKind, 20).hp);
    }
  });

  it("o herói entra com nível, Ascensão (escudo) e vaga", () => {
    const run = createRun([{ heroId: "flecha", awakening: 0, level: 20, ascension: 1, slot: 2 }], "nivel");
    expect(run.party[0]).toMatchObject({ level: 20, ascension: 1, shield: 1, slot: 2, maxHp: heroStats("flecha", 0, 20, 1).hp });
    const unit = enterBattle(run, "n0").battle!.units.find((u) => u.id === "h:flecha")!;
    expect(unit).toMatchObject({ level: 20, shield: 1, x: DEPLOY[2]!.x, y: DEPLOY[2]!.y });
  });

  it("vitória dá experiência a quem lutou e Fragmentos multiplicados pelo Céu", () => {
    const run = enterBattle(createRun(squad, "premio", 2), "n0");
    const battle = structuredClone(run.battle!);
    battle.phase = "won";
    battle.turn = 99;
    const outcome = finishBattle(run, battle, false);
    expect(outcome.reward).toBe(Math.round((REWARDS.combat * 1.25) / 5) * 5);
    expect(outcome.xp).toBe(battleXp(10));
    expect(outcome.fighters).toEqual(["lince", "orion"]);
  });

  it("subir de nível no meio da expedição aumenta o HP máximo e o atual; caído segue caído", () => {
    let run = createRun(squad, "sync");
    run = { ...run, party: [{ ...run.party[0]!, hp: 5 }, { ...run.party[1]!, hp: 0 }] };
    const synced = syncParty(run, [
      { heroId: "lince", awakening: 0, level: 10, slot: 1 },
      { heroId: "orion", awakening: 2, level: 10, slot: 0 },
    ]);
    const lince = synced.party[0]!;
    const gained = heroStats("lince", 0, 10).hp - heroStats("lince", 0).hp;
    expect(lince).toMatchObject({ level: 10, maxHp: heroStats("lince", 0, 10).hp, hp: 5 + gained, slot: 1 });
    expect(synced.party[1]).toMatchObject({ level: 10, hp: 0, slot: 0 });
  });
});
