import { describe, expect, it } from "vitest";
import { startStage } from "../campaign";
import { createDefaultSave } from "../save";
import { advanceEnemyPhase, applyCommand, moveOptions, skillTargets } from "./battle";
import { heroes } from "./grid";
import { replayBattle } from "./replay";
import type { BattleState } from "./types";

/** Joga uma luta inteira com um robô simples (anda para a primeira casa e usa o primeiro alvo). */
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

describe("réplica da luta", () => {
  it("refaz a luta inteira só com a luta inicial e o registro de comandos", () => {
    const save = createDefaultSave("replay-1", new Date("2026-12-14T12:00:00Z"));
    const initial = startStage(save, 0);
    const played = playOut(initial);
    expect(played.log?.length).toBeGreaterThan(0);
    const replayed = replayBattle(initial, played.log!);
    expect(replayed).toEqual(played);
  });

  it("recusa comando que a luta não aceita", () => {
    const save = createDefaultSave("replay-2", new Date("2026-12-14T12:00:00Z"));
    const initial = startStage(save, 0);
    expect(() => replayBattle(initial, [{ type: "move", unitId: "h:lince", to: { x: 99, y: 99 } }])).toThrow();
  });

  it("recusa comando depois do fim", () => {
    const save = createDefaultSave("replay-3", new Date("2026-12-14T12:00:00Z"));
    const initial = startStage(save, 0);
    const played = playOut(initial);
    expect(["won", "lost"]).toContain(played.phase);
    expect(() => replayBattle(initial, [...played.log!, { type: "endTurn" }])).toThrow(/fim da luta/);
  });
});
