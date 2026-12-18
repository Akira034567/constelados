import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "../../data/arenas";
import { DUEL_OPENER_CHARGE, DUEL_ROUNDS } from "../../data/pvp";
import { HERO_IDS, type HeroId } from "../../data/heroes";
import { Rng } from "../rng";
import type { HeroSetup } from "../battle/battle";
import { moveOptions } from "../battle/battle";
import { byId, teamOf } from "../battle/grid";
import { heroAiActivation } from "../ai";
import { ARENA_ATTACK, ARENA_DEFENSE, arenaBoardOf, arenaCommand, arenaResult, attackerLog, createArena, replayArena, type ArenaSetup, type ArenaState } from "./arena";
import { setupOf } from "./testkit";
import { duelCommand } from "./duel";
import type { DuelCommand } from "./types";

/** Lutas inteiras com a IA: folga para máquina carregada (cada uma leva ~0,1–1 s). */
const SLOW = 60_000;

const squad = (...ids: HeroId[]) => ids.map((id, i) => setupOf(id, 0, i));
const arena = (attack: HeroSetup[], defense: HeroSetup[], seed = "arena"): ArenaSetup => ({ seed, attack, defense });

/** O atacante jogado pela própria IA: a ativação que ela planeja, mandada comando a comando. */
function playAttacker(setup: ArenaSetup, from?: { state: ArenaState; sent: DuelCommand[] }): { initial: ArenaState; final: ArenaState; sent: DuelCommand[] } {
  const initial = createArena(setup).state;
  let state = from?.state ?? initial;
  const sent: DuelCommand[] = [...(from?.sent ?? [])];
  for (let guard = 0; state.winner === null; guard++) {
    if (guard > 400) throw new Error("a luta não termina");
    for (const { cmd } of heroAiActivation(state, ARENA_ATTACK)) {
      if (state.winner !== null) break;
      state = arenaCommand(state, cmd).state;
      sent.push(cmd);
    }
  }
  return { initial, final: state, sent };
}

function randomSquads(seed: string): [HeroSetup[], HeroSetup[]] {
  const rng = Rng.fromSeed(seed);
  const pool = rng.shuffle([...HERO_IDS]);
  const pick = (from: number) => pool.slice(from, from + 4).map((id, slot) => setupOf(id, rng.pick([0, 3, 6]), slot));
  return [pick(0), pick(4)];
}

describe("Arena: montagem e vez", () => {
  it("o atacante é o time 0, abre com 1 ação e com a carga a mais de quem abre; o tabuleiro sai da semente", () => {
    const r = createArena(arena(squad("lince", "escorpiao"), squad("corvo", "escorpiao"), "semente-x"));
    expect(r.state).toMatchObject({ first: ARENA_ATTACK, turn: ARENA_ATTACK, round: 1, actions: 1, winner: null });
    expect(r.state.arena).toBe(arenaBoardOf("semente-x"));
    expect(ARENA_IDS).toContain(r.state.arena);
    expect(r.aiSteps).toEqual([]);
    expect(byId(r.state.battle, "h:escorpiao")!.ult).toBe(DUEL_OPENER_CHARGE);
    expect(byId(r.state.battle, "t1:escorpiao")!.ult).toBe(0);
  });

  it("depois do comando que passa a vez, a IA joga a defesa até devolver: todos os eventos em ordem e cada passo dela", () => {
    let state = createArena(arena(squad("lince", "corvo"), squad("flecha", "lebre"))).state;
    state = arenaCommand(state, { type: "activate", unitId: "h:lince" }).state;
    const r = arenaCommand(state, { type: "finish" });
    expect(r.state.turn).toBe(ARENA_ATTACK);
    expect(r.state.active).toBeNull();
    expect(r.aiSteps.length).toBeGreaterThanOrEqual(2);
    expect(r.aiSteps[0]!.cmd.type).toBe("activate");
    // Os eventos são os do comando seguidos dos de cada passo da IA, na ordem.
    const own = r.events.slice(0, r.events.length - r.aiSteps.flatMap((s) => s.events).length);
    expect([...own, ...r.aiSteps.flatMap((s) => s.events)]).toEqual(r.events);
    expect(own.some((e) => e.t === "finish")).toBe(true);
    // Cada passo da IA é da defesa e o último estado é o final.
    for (const s of r.aiSteps) if ("unitId" in s.cmd) expect(teamOf(byId(s.state.battle, s.cmd.unitId)!)).toBe(ARENA_DEFENSE);
    expect(r.aiSteps.at(-1)!.state).toEqual(r.state);
    // O registro tem tudo: o do atacante e o da defesa.
    expect(r.state.log.map((e) => e.team)).toEqual([0, 0, ...r.aiSteps.map(() => 1)]);
    expect(attackerLog(r.state)).toEqual([{ type: "activate", unitId: "h:lince" }, { type: "finish" }]);
  });

  it("recusa comando que não vale: fora da forma, `timeout`, alvo inválido, peça da defesa, depois do fim", () => {
    const state = createArena(arena(squad("orion", "lince"), squad("corvo"))).state;
    const on = arenaCommand(state, { type: "activate", unitId: "h:orion" }).state;
    const bad: unknown[] = [
      { type: "timeout" },
      { type: "endTurn" },
      { type: "foo", unitId: "h:orion" },
      { type: "skill", unitId: "h:orion", slot: "foo", picks: [{ x: 0, y: 0 }] },
      { type: "skill", unitId: "h:orion", slot: "ult", picks: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] },
      { type: "move", unitId: "h:orion", to: { x: "1", y: 2 } },
      { type: "move", unitId: "h:orion", to: { x: 0, y: 0 } },
      { type: "activate", unitId: "t1:corvo" },
      null,
      "finish",
    ];
    for (const cmd of bad) expect(() => arenaCommand(on, cmd as DuelCommand), JSON.stringify(cmd)).toThrow();
    expect(() => arenaCommand(state, { type: "activate", unitId: "t1:corvo" })).toThrow();
    const lost = arenaCommand(state, { type: "resign" }).state;
    expect(arenaResult(lost)).toBe("derrota");
    expect(() => arenaCommand(lost, { type: "pass" })).toThrow();
    expect(() => replayArena(state, [{ type: "resign" }, { type: "pass" }])).toThrow();
  });
});

describe("Arena: luta inteira e réplica", () => {
  it("a réplica com os comandos do atacante dá o mesmo estado; o resultado é do ponto de vista dele", () => {
    const [a, d] = randomSquads("réplica");
    const setup = arena(a, d, "réplica");
    const { initial, final, sent } = playAttacker(setup);
    expect(final.winner).not.toBeNull();
    expect(attackerLog(final)).toEqual(sent);
    expect(replayArena(initial, sent)).toEqual(final);
    let pure = initial;
    for (const { team, cmd } of final.log) pure = duelCommand(pure, team, cmd).state;
    expect(pure).toEqual(final);
    // O servidor monta o inicial de novo, com a mesma semente: dá o mesmo.
    expect(createArena(setup).state).toEqual(initial);
    expect(arenaResult(final)).toBe(final.winner === "draw" ? "empate" : final.winner === 0 ? "vitoria" : "derrota");
    // Determinística: jogar de novo dá a mesma luta.
    expect(playAttacker(setup).final).toEqual(final);
    // Log que para no meio: a luta não acabou.
    expect(arenaResult(replayArena(initial, sent.slice(0, 3)))).toBeNull();
  }, SLOW);

  it("os registros (do duelo, da luta e do desfazer) saem iguais aos do duelo jogado direto", () => {
    const setup = arena(squad("lince", "corvo", "flecha"), squad("escorpiao", "lebre", "orion"), "fita");
    const sent: DuelCommand[] = [];
    let state = createArena(setup).state;
    const send = (cmd: DuelCommand) => {
      state = arenaCommand(state, cmd).state;
      sent.push(cmd);
    };
    // Anda, desfaz, anda de novo e conclui; a IA responde; segue até o fim.
    send({ type: "activate", unitId: "h:corvo" });
    const paths = [...moveOptions(state.battle, "h:corvo").values()].filter((p) => p.length > 1);
    send({ type: "move", unitId: "h:corvo", to: paths[0]!.at(-1)! });
    expect(state.undo?.log).toBeUndefined();
    expect(state.battle.log).toHaveLength(1);
    send({ type: "undo" });
    expect(state.battle.log).toBeUndefined();
    send({ type: "move", unitId: "h:corvo", to: paths.at(-1)!.at(-1)! });
    send({ type: "finish" });
    const { initial, final } = playAttacker(setup, { state, sent: [...sent] });
    // O duelo puro, com todos os comandos (dos dois times), chega ao mesmo estado, registros inclusive.
    let pure = initial;
    for (const { team, cmd } of final.log) pure = duelCommand(pure, team, cmd).state;
    expect(pure).toEqual(final);
    expect(replayArena(initial, attackerLog(final))).toEqual(final);
    expect(attackerLog(final).slice(0, 5)).toEqual(sent);
  }, SLOW);

  it.each(ARENA_IDS.map((board, i) => [board, `ia-x-ia-${i}`]))("IA x IA termina (%s)", (_board, seed) => {
    const [a, d] = randomSquads(seed);
    const { final } = playAttacker(arena(a, d, seed));
    expect(final.winner).not.toBeNull();
    expect(final.round).toBeLessThanOrEqual(DUEL_ROUNDS);
  }, SLOW);

  it("refazer a luta inteira custa bem menos de 1 s", () => {
    // Esquadrões de ★5/★6 com Despertares: as lutas mais caras para a IA.
    const pool = HERO_IDS.filter((id) => ["dragao", "gemeos", "orion", "cassiopeia", "escorpiao", "capricornio", "leao", "touro"].includes(id));
    const setup = arena(
      pool.slice(0, 4).map((id, slot) => setupOf(id, 6, slot)),
      pool.slice(4, 8).map((id, slot) => setupOf(id, 6, slot)),
      "custo",
    );
    const { initial, final, sent } = playAttacker(setup);
    const t0 = performance.now();
    const again = replayArena(initial, sent);
    const ms = performance.now() - t0;
    expect(again).toEqual(final);
    console.info(`[arena] réplica de ${sent.length} comandos do atacante, ${final.log.length} no total, rodada ${final.round}: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  }, SLOW);
});
