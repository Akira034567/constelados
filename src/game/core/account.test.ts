import { describe, expect, it } from "vitest";
import { advanceEnemyPhase, applyCommand, heroes, moveOptions, skillTargets, type BattleState } from "./battle";
import { applyAction, importSave, joinSecret, NeedsServerError, newAccountSave, splitSecret, type AccountAction } from "./account";
import { seedState } from "./rng";
import { createDefaultSave, type SaveData } from "./save";

const NOW = new Date("2026-12-14T15:00:00Z");
const server = { now: NOW, authority: true } as const;
const client = { now: NOW, authority: false } as const;

/** Robô simples: anda o máximo e usa o primeiro alvo; termina a luta. */
function playOut(initial: BattleState, maxTurns = 30): BattleState {
  let s = initial;
  while ((s.phase === "player" || s.phase === "enemy") && s.turn <= maxTurns) {
    if (s.phase === "enemy") {
      s = advanceEnemyPhase(s).state;
      continue;
    }
    for (const h of heroes(s)) {
      const moves = [...moveOptions(s, h.id).values()];
      const step = moves[moves.length - 1];
      if (step && step.length > 1) s = applyCommand(s, { type: "move", unitId: h.id, to: step[step.length - 1]! }).state;
      if (s.phase !== "player") break;
      const target = skillTargets(s, h.id, "skill")[0];
      if (target) {
        try {
          s = applyCommand(s, { type: "skill", unitId: h.id, slot: "skill", picks: [target] }).state;
        } catch {
          // habilidade de dois passos: o robô não usa
        }
      }
      if (s.phase !== "player") break;
    }
    if (s.phase === "player") s = applyCommand(s, { type: "endTurn" }).state;
  }
  return s;
}

/** Conta do servidor e a cópia do app (sem o segredo do gacha). */
function pair(): { srv: SaveData; app: SaveData } {
  const srv = newAccountSave("conta-1", NOW, "segredo");
  return { srv, app: splitSecret(srv).save };
}

describe("ações de conta", () => {
  it("o app não invoca nem recomeça a conta sozinho", () => {
    const { app } = pair();
    expect(() => applyAction(app, { t: "pull", slot: "featured", count: 1 }, client)).toThrow(NeedsServerError);
    expect(() => applyAction(app, { t: "reset" }, client)).toThrow(NeedsServerError);
  });

  it("o sorteio do gacha da conta online não sai da semente pública", () => {
    const save = newAccountSave("conta-1", NOW, "segredo");
    expect(save.gacha.rng).not.toEqual(createDefaultSave("conta-1", NOW).gacha.rng);
    expect(save.gacha.rng).not.toEqual(seedState("conta-1:gacha"));
    const { save: visible, secret } = splitSecret(save);
    expect(visible.gacha.rng).toEqual([0, 0, 0, 0]);
    expect(joinSecret(visible, secret)).toEqual(save);
  });

  it("a previsão do app e o servidor chegam ao mesmo save, luta refeita pelo registro", () => {
    const { srv, app } = pair();
    const steps: AccountAction[] = [
      { t: "settings", patch: { sound: false } },
      { t: "levelUp", heroId: "lince", target: 3 },
      { t: "startFight", ref: { mode: "stage", index: 0 } },
    ];
    for (const a of steps) {
      applyAction(srv, a, server);
      applyAction(app, a, client);
    }
    const initial = app.stage!.battle;
    const final = playOut(initial);
    expect(final.phase).toBe("won");
    const finish: AccountAction = { t: "finishFight", log: final.log!, final };
    const onApp = applyAction(app, finish, client);
    const onServer = applyAction(srv, { t: "finishFight", log: final.log! }, server);
    expect(onServer.result).toEqual(onApp.result);
    expect(splitSecret(srv).save).toEqual(app);
    expect(srv.campaign.cleared).toBe(1);
  });

  it("vitória forjada não paga: o servidor refaz a luta e ela não terminou", () => {
    const { srv } = pair();
    applyAction(srv, { t: "startFight", ref: { mode: "stage", index: 0 } }, server);
    const fragments = srv.fragments;
    expect(() => applyAction(srv, { t: "finishFight", log: [] }, server)).toThrow(/não terminou/);
    expect(() => applyAction(srv, { t: "finishFight", log: [{ type: "move", unitId: "h:lince", to: { x: 9, y: 9 } }] }, server)).toThrow();
    expect(srv.fragments).toBe(fragments);
    expect(srv.stage).not.toBeNull();
  });

  it("o servidor ignora a luta final que o app manda", () => {
    const { srv, app } = pair();
    applyAction(srv, { t: "startFight", ref: { mode: "stage", index: 0 } }, server);
    applyAction(app, { t: "startFight", ref: { mode: "stage", index: 0 } }, client);
    const fake = structuredClone(app.stage!.battle);
    fake.phase = "won";
    expect(() => applyAction(srv, { t: "finishFight", log: [], final: fake }, server)).toThrow(/não terminou/);
  });

  it("configuração só grava as chaves conhecidas", () => {
    const { srv } = pair();
    applyAction(srv, { t: "settings", patch: { quality: "ultra", sound: false, hack: 1 } as never }, server);
    expect(srv.settings.quality).toBe("medium");
    expect(srv.settings.sound).toBe(false);
    expect("hack" in srv.settings).toBe(false);
  });

  it("importar tira a luta em andamento e ressorteia o gacha", () => {
    const local = createDefaultSave("aparelho", NOW);
    applyAction(local, { t: "startFight", ref: { mode: "stage", index: 0 } }, { now: NOW, authority: false, local: true });
    const imported = importSave(JSON.parse(JSON.stringify(local)), NOW, "outro-segredo");
    expect(imported.stage).toBeNull();
    expect(imported.gacha.rng).not.toEqual(local.gacha.rng);
    expect(imported.seed).toBe("aparelho");
  });
});
