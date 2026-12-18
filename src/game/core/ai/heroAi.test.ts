import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "../../data/arenas";
import { HERO_IDS, type HeroId } from "../../data/heroes";
import { DUEL_ROUNDS } from "../../data/pvp";
import { Rng } from "../rng";
import { skillLogic, skillTargets, type HeroSetup } from "../battle/battle";
import { byId, teamOf } from "../battle/grid";
import type { BattleState, SkillSlot, Unit } from "../battle/types";
import { activatable, createDuel, duelCommand, duelView, replayDuel } from "../pvp/duel";
import { setupOf } from "../pvp/testkit";
import type { DuelCommand, DuelSetup, DuelState, DuelTeam } from "../pvp/types";
import { heroAiActivation, heroAiCommand } from "./heroAi";

/** Lutas inteiras com a IA: folga para máquina carregada (cada uma leva ~0,1–1 s). */
const SLOW = 60_000;

const setup = (teams: [HeroSetup[], HeroSetup[]], extra: Partial<DuelSetup> = {}): DuelSetup => ({ teams, arena: "campo-aberto", seed: "ia", first: 0, ...extra });
const squad = (...ids: HeroId[]) => ids.map((id, i) => setupOf(id, 0, i));

/** Muda peças do duelo (posição, vida...) para montar uma situação. */
function edit(d: DuelState, changes: Record<string, Partial<Unit>>): DuelState {
  const battle: BattleState = { ...d.battle, units: d.battle.units.map((u) => (changes[u.id] ? { ...u, ...changes[u.id] } : u)) };
  return { ...d, battle };
}

/** Joga o duelo inteiro com a IA dos dois lados, ativação por ativação. */
function playAi(s: DuelSetup): DuelState {
  let d = createDuel(s).state;
  for (let guard = 0; d.winner === null; guard++) {
    if (guard > 400) throw new Error("o duelo não termina");
    const steps = heroAiActivation(d, d.turn);
    d = steps[steps.length - 1]!.state;
  }
  return d;
}

/** O robô ao acaso de `duel.test.ts`: ativa qualquer um, age com qualquer alvo, anda para perto. */
function playRandom(d: DuelState, team: DuelTeam, rng: Rng): DuelState {
  if (!d.active) {
    const options = activatable(d, team);
    return duelCommand(d, team, options.length ? { type: "activate", unitId: rng.pick(options) } : { type: "pass" }).state;
  }
  const id = d.active;
  const view = duelView(d, team);
  for (const slot of ["ult", "skill"] as SkillSlot[]) {
    const u = byId(view, id);
    const steps = u ? (skillLogic(u, slot)?.steps ?? 0) : 0;
    const picks = [];
    for (let i = 0; i < steps; i++) {
      const options = skillTargets(view, id, slot, picks);
      if (options.length === 0) break;
      picks.push(rng.pick(options));
    }
    if (steps > 0 && picks.length === steps) {
      const next = duelCommand(d, team, { type: "skill", unitId: id, slot, picks }).state;
      return next.winner === null && next.active === id ? duelCommand(next, team, { type: "finish" }).state : next;
    }
  }
  return duelCommand(d, team, { type: "finish" }).state;
}

describe("IA de herói: comandos", () => {
  it("é determinística e não muta a entrada; sem herói ativo, ativa; sem quem ativar, passa", () => {
    const d = createDuel(setup([squad("lince", "corvo", "flecha"), squad("escorpiao", "lebre")])).state;
    const before = structuredClone(d);
    const cmd = heroAiCommand(d, 0);
    expect(cmd.type).toBe("activate");
    expect(heroAiCommand(d, 0)).toEqual(cmd);
    expect(d).toEqual(before);
    expect(() => heroAiCommand(d, 1)).toThrow();
    // Sem herói que possa ativar (aqui, todos já usados nesta vez), a IA encerra a vez.
    const spent = { ...d, used: ["h:lince", "h:corvo", "h:flecha"] };
    expect(heroAiCommand(spent, 0)).toEqual({ type: "pass" });
  });

  it("com herói ativo do time 1, cada comando sai na vista dele e o duelo aceita, até concluir", () => {
    let d = createDuel(setup([squad("lince", "corvo"), squad("flecha", "escorpiao", "lebre")], { first: 1 })).state;
    d = duelCommand(d, 1, heroAiCommand(d, 1)).state;
    expect(d.active).not.toBeNull();
    for (let guard = 0; d.active && d.turn === 1; guard++) {
      expect(guard).toBeLessThan(10);
      const cmd = heroAiCommand(d, 1);
      d = duelCommand(d, 1, cmd).state;
    }
    expect(d.turn).toBe(0);
  });

  it("a ativação inteira: ativa, age e conclui; os comandos do time 1 vêm na vista dele e o duelo os aceita", () => {
    let d = createDuel(setup([squad("lince", "corvo"), squad("flecha", "escorpiao")], { first: 1 })).state;
    const steps = heroAiActivation(d, 1);
    expect(steps[0]!.cmd.type).toBe("activate");
    expect(["finish", "pass"]).toContain(steps.at(-1)!.cmd.type);
    // Refazer os mesmos comandos pelo duelo dá o mesmo estado (os comandos estão na vista do time 1).
    for (const s of steps) d = duelCommand(d, 1, s.cmd).state;
    expect(d).toEqual(steps.at(-1)!.state);
    expect(d.turn).toBe(0);
  });

  it("derruba quem dá para derrubar, com quem consegue (a ordem de ativação busca o abate)", () => {
    // O Flecha (tiro em linha) alcança o Escorpião ferido; o Lince, colado em ninguém, não.
    let d = createDuel(setup([squad("lince", "flecha"), squad("escorpiao", "lebre")])).state;
    const flecha = byId(d.battle, "h:flecha")!;
    d = edit(d, { "t1:escorpiao": { x: flecha.x, y: flecha.y - 4, hp: 1 } });
    const steps = heroAiActivation(d, 0);
    expect(steps[0]!.cmd).toEqual({ type: "activate", unitId: "h:flecha" });
    const end = steps.at(-1)!.state;
    expect(byId(end.battle, "t1:escorpiao")!.hp).toBeLessThanOrEqual(0);
  });

  it("usa a ultimate quando ela vale (pronta e decisiva)", () => {
    let d = createDuel(setup([squad("orion"), squad("lince", "lebre")])).state;
    const orion = byId(d.battle, "h:orion")!;
    d = edit(d, { "h:orion": { ult: orion.ultCost }, "t1:lince": { hp: 2 }, "t1:lebre": { hp: 2 } });
    const steps = heroAiActivation(d, 0);
    const skill = steps.find((s) => s.cmd.type === "skill")?.cmd as Extract<DuelCommand, { type: "skill" }> | undefined;
    expect(skill?.slot).toBe("ult");
  });

  it("da rodada 6 em diante, sai da casa tomada pelo Eclipse quando não tem nada melhor", () => {
    let d = createDuel(setup([[{ ...setupOf("lince"), hp: 60, maxHp: 60 }], [{ ...setupOf("lince"), hp: 60, maxHp: 60 }]])).state;
    while (d.round < 6) d = duelCommand(d, d.turn, { type: "pass" }).state;
    d = edit(d, { "h:lince": { x: 0, y: 7 }, "t1:lince": { x: 5, y: 0 } });
    const steps = heroAiActivation(d, 0);
    const lince = byId(steps.at(-1)!.state.battle, "h:lince")!;
    const ring = Math.min(lince.x, 5 - lince.x, lince.y, 7 - lince.y);
    expect(ring).toBeGreaterThanOrEqual(1);
  });
});

describe("IA de herói: duelos inteiros", () => {
  function randomSquads(seed: string): [HeroSetup[], HeroSetup[]] {
    const rng = Rng.fromSeed(seed);
    const pick = () => {
      const pool = [...HERO_IDS];
      return Array.from({ length: 4 }, (_, slot) => setupOf(pool.splice(rng.int(pool.length), 1)[0]!, 3, slot));
    };
    return [pick(), pick()];
  }

  it.each(ARENA_IDS.map((arena, i) => [arena, `ia-${i}`]))("IA x IA termina na arena %s, e o registro refaz o duelo", (arena, seed) => {
    const s = setup(randomSquads(seed), { arena, seed, first: (seed.length % 2) as DuelTeam });
    const d = playAi(s);
    expect(d.winner).not.toBeNull();
    expect(d.round).toBeLessThanOrEqual(DUEL_ROUNDS);
    expect(replayDuel(s, d.log)).toEqual(d);
  }, SLOW);

  it("joga direito: ganha do robô ao acaso com os mesmos heróis", () => {
    let wins = 0;
    const games = 6;
    for (let g = 0; g < games; g++) {
      const [a] = randomSquads(`contra-robô-${g}`);
      const ai = (g % 2) as DuelTeam;
      // O mesmo esquadrão dos dois lados: só muda quem joga.
      const s = setup([a, a.map((h) => ({ ...h }))], { seed: `contra-robô-${g}`, first: ((g >> 1) % 2) as DuelTeam, arena: ARENA_IDS[g % ARENA_IDS.length]! });
      const rng = Rng.fromSeed(`robô-${g}`);
      let d = createDuel(s).state;
      for (let guard = 0; d.winner === null && guard < 2000; guard++) {
        if (d.turn === ai) d = heroAiActivation(d, ai).at(-1)!.state;
        else d = playRandom(d, d.turn, rng);
      }
      if (d.winner === ai) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(games - 1);
  }, SLOW);

  it("não depende do lado: as peças do time 1 nunca recebem comando do time 0", () => {
    const s = setup(randomSquads("lados"), { arena: "pilares", seed: "lados", first: 1 });
    const d = playAi(s);
    for (const { team, cmd } of d.log) {
      if (!("unitId" in cmd)) continue;
      const piece = byId(d.battle, cmd.unitId)!;
      expect(teamOf(piece)).toBe(team);
    }
  }, SLOW);
});
