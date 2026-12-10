import { describe, expect, it } from "vitest";
import { enemyStats, type EnemyKind } from "../data/enemies";
import { NEBULAE } from "../data/nebulae";
import { battleXp } from "../data/progression";
import { DEPLOY } from "./battle";
import { finishNebula, nebulaDust, nebulaElixirs, nebulaUnlocked, startNebula } from "./nebula";
import { startStage } from "./campaign";
import { createDefaultSave } from "./save";

const [lagoa, caranguejo] = NEBULAE;

describe("Nebulosas", () => {
  it("só a primeira começa aberta", () => {
    const save = createDefaultSave("abertas");
    expect(NEBULAE.map((n) => nebulaUnlocked(save, n.id))).toEqual([true, false, false, false, false]);
    expect(() => startNebula(save, caranguejo!.id)).toThrow();
  });

  it("entra com HP cheio, inimigos no nível da nebulosa e cada herói na casa da sua vaga", () => {
    const save = createDefaultSave("entrar");
    save.squad = [null, "corvo", null, "lince"];
    save.progress.nebulaCleared = 1;
    const battle = startNebula(save, caranguejo!.id);
    expect(save.nebula?.nebulaId).toBe("caranguejo");
    expect(save.nebulaCount).toBe(1);
    const heroes = battle.units.filter((u) => u.side === "hero");
    expect(heroes.map((u) => u.kind)).toEqual(["corvo", "lince"]);
    expect(heroes.map((u) => ({ x: u.x, y: u.y }))).toEqual([DEPLOY[1], DEPLOY[3]]);
    for (const e of battle.units.filter((u) => u.side === "enemy")) {
      expect(e.level).toBe(10);
      expect(e.maxHp).toBe(enemyStats(e.kind as EnemyKind, 10).hp);
    }
    // Uma luta por vez.
    expect(() => startNebula(save, lagoa!.id)).toThrow();
  });

  it("vitória na meta: Poeira com bônus, experiência e a próxima aberta (só na primeira vez)", () => {
    const save = createDefaultSave("vencer");
    const battle = structuredClone(startNebula(save, lagoa!.id));
    battle.phase = "won";
    battle.turn = 1;
    const outcome = finishNebula(save, battle);
    expect(outcome.dust).toBe(nebulaDust(lagoa!, true));
    expect(outcome.dust).toBe(9);
    expect(save.dust).toBe(9);
    expect(outcome.elixirs).toBe(nebulaElixirs(lagoa!, true));
    expect(save.elixirs).toBe(createDefaultSave("x").elixirs + outcome.elixirs);
    expect(outcome.xp.map((g) => g.heroId)).toEqual(["lince", "flecha", "corvo"]);
    expect(outcome.xp[0]!.amount).toBe(battleXp(1));
    expect(outcome.unlocked?.id).toBe("caranguejo");
    expect(save.progress.nebulaCleared).toBe(1);
    expect(save.nebula).toBeNull();

    const again = structuredClone(startNebula(save, lagoa!.id));
    again.phase = "won";
    again.turn = 99;
    const second = finishNebula(save, again);
    expect(second.dust).toBe(lagoa!.dust);
    expect(second.unlocked).toBeNull();
    expect(save.progress.nebulaCleared).toBe(1);
  });

  it("derrota não rende nada, mas libera a nebulosa", () => {
    const save = createDefaultSave("perder");
    const battle = structuredClone(startNebula(save, lagoa!.id));
    battle.phase = "lost";
    expect(finishNebula(save, battle)).toMatchObject({ won: false, dust: 0, xp: [], unlocked: null });
    expect(save.dust).toBe(0);
    expect(save.roster.lince!.level).toBe(1);
    expect(save.nebula).toBeNull();
  });

  it("não começa com uma luta da Carta Celeste em andamento", () => {
    const save = createDefaultSave("ocupado");
    startStage(save, 0);
    expect(() => startNebula(save, lagoa!.id)).toThrow();
  });

  it("a mesma conta sorteia a mesma luta", () => {
    const a = createDefaultSave("replay");
    const b = createDefaultSave("replay");
    expect(startNebula(a, lagoa!.id)).toEqual(startNebula(b, lagoa!.id));
  });
});
