import { describe, expect, it } from "vitest";
import { ARENA_IDS } from "../../data/arenas";
import { DUEL_ACTIONS, DUEL_FIRST_ACTIONS, DUEL_OPENER_CHARGE, DUEL_ROUNDS, ECLIPSE_START } from "../../data/pvp";
import { HERO_IDS, type HeroId } from "../../data/heroes";
import { Rng } from "../rng";
import type { Pos } from "../types";
import { applyCommand, moveOptions, skillLogic, skillTargets, type HeroSetup } from "../battle/battle";
import { flipBattle } from "../battle/frame";
import { byId, cells, manhattan, teamOf } from "../battle/grid";
import type { BattleState, SkillSlot } from "../battle/types";
import { LOSE_ACTION_FLAG } from "../battle/status";
import { actionsLeft, activatable, createDuel, duelCommand, duelView, eclipseAt, replayDuel, viewEvents } from "./duel";
import { setupOf } from "./testkit";
import type { DuelCommand, DuelSetup, DuelState, DuelTeam, EngineCommand } from "./types";

const setup = (teams: [HeroSetup[], HeroSetup[]], extra: Partial<DuelSetup> = {}): DuelSetup => ({
  teams,
  arena: "campo-aberto",
  seed: "duelo",
  first: 0,
  ...extra,
});
const squad = (...ids: HeroId[]) => ids.map((id, i) => setupOf(id, 0, i));
const run = (d: DuelState, ...cmds: [DuelTeam, DuelCommand][]) => cmds.reduce((s, [team, cmd]) => duelCommand(s, team, cmd).state, d);
/** Herói de vida grande: aguenta o Eclipse até a rodada final. */
const sturdy = (id: HeroId, hp: number): HeroSetup => ({ ...setupOf(id), hp, maxHp: hp });

describe("montagem", () => {
  it("time 0 embaixo com `h:`, time 1 em cima com `t1:`, na mesma formação girada; só quem abre ganha carga a mais", () => {
    const d = createDuel(setup([squad("lince", "escorpiao"), squad("lince", "escorpiao")])).state;
    const s = d.battle;
    expect(byId(s, "h:lince")).toMatchObject({ x: 1, y: 7, team: 0 });
    expect(byId(s, "t1:lince")).toMatchObject({ x: 4, y: 0, team: 1 });
    expect(byId(s, "h:escorpiao")!.ult).toBe(DUEL_OPENER_CHARGE);
    expect(byId(s, "t1:escorpiao")!.ult).toBe(0);
    expect(s.pvp).toEqual({ active: null });
    expect(d).toMatchObject({ round: 1, turn: 0, actions: 1, used: [], active: null, winner: null });
    // JSON puro.
    expect(JSON.parse(JSON.stringify(d))).toEqual(d);
  });

  it("os Gêmeos e o Dragão do time 1 entram para o lado dele (o Pólux e o corpo ficam na metade de cima)", () => {
    const d = createDuel(setup([squad("gemeos", "dragao"), squad("gemeos", "dragao")])).state.battle;
    const polux = byId(d, "t1:gemeos:polux")!;
    const dragon = byId(d, "t1:dragao")!;
    expect(polux.y).toBeLessThan(4);
    expect(cells(dragon).every((c) => c.y < 4)).toBe(true);
    // Girado, o time 1 fica exatamente como o time 0.
    const view = flipBattle(d);
    const mine = (s: BattleState, team: number) =>
      s.units.filter((u) => teamOf(u) === team).map((u) => ({ kind: u.kind, cells: cells(u), facing: u.facing }));
    expect(mine(view, 1)).toEqual(mine(d, 0));
  });

  it("recusa arena desconhecida, time vazio e herói repetido", () => {
    expect(() => createDuel(setup([squad("lince"), squad("lince")], { arena: "lua" }))).toThrow();
    expect(() => createDuel(setup([[], squad("lince")]))).toThrow();
    expect(() => createDuel(setup([squad("lince", "lince"), squad("lince")]))).toThrow();
  });
});

describe("vez e ativações", () => {
  const step = (d: DuelState, team: DuelTeam, id: string) => {
    expect(d.turn).toBe(team);
    return run(d, [team, { type: "activate", unitId: id }], [team, { type: "finish" }]);
  };

  it("quem abre joga 1 ação; depois, 2 para cada um; na mesma vez um herói ativa uma vez só, na seguinte de novo", () => {
    let d = createDuel(setup([squad("lince", "corvo", "lebre"), squad("lince", "corvo", "lebre")], { first: 1 })).state;
    expect(actionsLeft(d, 1)).toBe(1);
    expect(actionsLeft(d, 0)).toBe(0);
    d = step(d, 1, "t1:lince");
    // Rodada 1: o segundo joga 2.
    expect(d).toMatchObject({ round: 1, turn: 0, actions: 2, used: [] });
    d = step(d, 0, "h:lince");
    expect(d).toMatchObject({ turn: 0, actions: 1, used: ["h:lince"] });
    expect(activatable(d, 0)).toEqual(["h:corvo", "h:lebre"]);
    expect(() => duelCommand(d, 0, { type: "activate", unitId: "h:lince" })).toThrow();
    d = step(d, 0, "h:corvo");
    // Rodada 2: quem abriu joga 2, e pode repetir quem usou na vez passada.
    expect(d).toMatchObject({ round: 2, turn: 1, actions: 2 });
    d = step(d, 1, "t1:lince");
    d = step(d, 1, "t1:corvo");
    expect(d).toMatchObject({ round: 2, turn: 0, actions: 2 });
    d = step(d, 0, "h:lince");
    d = step(d, 0, "h:corvo");
    expect(d).toMatchObject({ round: 3, turn: 1 });
    // A vez nova chega com quantas ações tem.
    const turn = duelCommand(run(d, [1, { type: "activate", unitId: "t1:lebre" }]), 1, { type: "pass" }).events.find((e) => e.t === "turn");
    expect(turn).toEqual({ t: "turn", team: 0, actions: 2 });
  });

  it("herói caído não tira ação de ninguém; com 1 de pé, sobra 1", () => {
    let d = createDuel(setup([squad("lince"), squad("corvo", "lebre")])).state;
    d = step(d, 0, "h:lince");
    d = step(d, 1, "t1:corvo");
    d = step(d, 1, "t1:lebre");
    expect(d).toMatchObject({ round: 2, turn: 0, actions: 2 });
    expect(actionsLeft(d, 0)).toBe(1);
    // A ativação do único herói encerra a vez.
    d = step(d, 0, "h:lince");
    expect(d).toMatchObject({ turn: 1, actions: 2 });
  });

  it("recusa fora da vez, peça que não é a ativa, herói já ativado e comando sem ativação", () => {
    const d = createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state;
    expect(() => duelCommand(d, 1, { type: "activate", unitId: "t1:lince" })).toThrow();
    expect(() => duelCommand(d, 0, { type: "activate", unitId: "t1:lince" })).toThrow();
    expect(() => duelCommand(d, 0, { type: "move", unitId: "h:lince", to: { x: 1, y: 6 } })).toThrow();
    expect(() => duelCommand(d, 0, { type: "finish" })).toThrow();
    const on = run(d, [0, { type: "activate", unitId: "h:lince" }]);
    expect(() => duelCommand(on, 0, { type: "move", unitId: "h:corvo", to: { x: 4, y: 5 } })).toThrow();
    expect(() => duelCommand(on, 0, { type: "activate", unitId: "h:corvo" })).toThrow();
    const done = run(on, [0, { type: "finish" }], [1, { type: "activate", unitId: "t1:lince" }], [1, { type: "finish" }]);
    expect(() => duelCommand(done, 0, { type: "activate", unitId: "h:lince" })).toThrow();
    // O estado recusado não muda.
    expect(createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state).toEqual(d);
  });

  it("recusa comando forjado: habilidade fora de skill/ult (seria a ultimate sem carga) e tipo desconhecido (seria fim de turno)", () => {
    const d = createDuel(setup([squad("orion", "corvo"), squad("lince", "corvo")])).state;
    const on = run(d, [0, { type: "activate", unitId: "h:orion" }]);
    const u = byId(on.battle, "h:orion")!;
    expect(u.ultCost).toBeGreaterThan(0);
    expect(u.ult).toBeLessThan(u.ultCost);
    const logic = skillLogic(u, "ult")!;
    const picks = logic.targets(on.battle, u, []).slice(0, logic.steps);
    const forged = { type: "skill", unitId: "h:orion", slot: "foo", picks } as unknown as DuelCommand;
    expect(() => duelCommand(on, 0, forged)).toThrow(/habilidade inválida/);
    expect(() => applyCommand(on.battle, { type: "skill", unitId: "h:orion", slot: "foo" as SkillSlot, picks })).toThrow(/habilidade inválida/);
    expect(() => duelCommand(on, 0, { type: "dance", unitId: "h:orion" } as unknown as DuelCommand)).toThrow(/comando desconhecido/);
    expect(on.battle.phase).toBe("player");
  });

  it("encerrar a vez abre mão das ações que sobram; com herói ativo, conclui e encerra", () => {
    let d = createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state;
    d = run(d, [0, { type: "pass" }]);
    expect(d).toMatchObject({ round: 1, turn: 1, actions: 2 });
    const r = duelCommand(run(d, [1, { type: "activate", unitId: "t1:lince" }]), 1, { type: "pass" });
    expect(r.events.map((e) => e.t)).toEqual(expect.arrayContaining(["finish", "pass", "round", "turn"]));
    expect(r.state).toMatchObject({ round: 2, turn: 0, actions: 2, active: null });
    // Sem ação sobrando, concluir já encerra a vez (sem o aviso de "passou").
    d = step(step(r.state, 0, "h:lince"), 0, "h:corvo");
    expect(d.turn).toBe(1);
  });

  it("Atraso (Relógio): o herói atrasado não pode ser a primeira ação da vez; no fim dela, a marca sai", () => {
    let d = createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state;
    d = run(d, [0, { type: "pass" }]);
    const late = (s: DuelState) => ({ ...s, battle: { ...s.battle, units: s.battle.units.map((u) => (u.id === "t1:lince" ? { ...u, flags: ["atraso@1"] } : u)) } });
    d = late(d);
    expect(activatable(d, 1)).toEqual(["t1:corvo"]);
    d = run(d, [1, { type: "activate", unitId: "t1:corvo" }], [1, { type: "finish" }]);
    expect(activatable(d, 1)).toEqual(["t1:lince"]);
    d = run(d, [1, { type: "pass" }]);
    expect(byId(d.battle, "t1:lince")!.flags ?? []).toEqual([]);
    // Sozinho de pé, o atrasado ativa.
    let alone = createDuel(setup([squad("lince"), squad("lince")])).state;
    alone = late(run(alone, [0, { type: "pass" }]));
    expect(activatable(alone, 1)).toEqual(["t1:lince"]);
  });

  it("Cruzeiro do Sul: quem perdeu a ação começa a vez seguinte já sem ela (ainda anda)", () => {
    let d = createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state;
    d = { ...d, battle: { ...d.battle, units: d.battle.units.map((u) => (u.id === "t1:lince" ? { ...u, flags: [LOSE_ACTION_FLAG] } : u)) } };
    d = run(d, [0, { type: "pass" }]);
    const lince = byId(d.battle, "t1:lince")!;
    expect(lince.acted).toBe(true);
    expect(lince.mp).toBeGreaterThan(0);
    expect(lince.flags ?? []).toEqual([]);
    expect(byId(d.battle, "t1:corvo")!.acted).toBe(false);
  });

  it("desfazer volta ao começo da ativação enquanto o herói não agiu; depois de agir, não", () => {
    let d = createDuel(setup([squad("corvo"), squad("lince")])).state;
    d = run(d, [0, { type: "activate", unitId: "h:corvo" }]);
    const start = d.battle;
    const moved = run(d, [0, { type: "move", unitId: "h:corvo", to: { x: 1, y: 4 } }]);
    expect(byId(moved.battle, "h:corvo")).toMatchObject({ x: 1, y: 4 });
    const back = run(moved, [0, { type: "undo" }]);
    expect(back.battle).toEqual(start);
    expect(back.active).toBe("h:corvo");
    // Sem nada para mirar daqui, o Corvo não age; força uma ação com o Lince colado no Corvo.
    let e = createDuel(setup([squad("corvo"), squad("lince")])).state;
    e = run(e, [0, { type: "activate", unitId: "h:corvo" }]);
    e.battle = { ...e.battle, units: e.battle.units.map((u) => (u.id === "t1:lince" ? { ...u, x: 1, y: 6 } : u)) };
    const acted = run(e, [0, { type: "skill", unitId: "h:corvo", slot: "skill", picks: [{ x: 1, y: 6 }] }]);
    expect(acted.undo).toBeNull();
    expect(() => duelCommand(acted, 0, { type: "undo" })).toThrow();
  });

  it("três tempos esgotados seguidos perdem; desistir vale fora da vez", () => {
    let d = createDuel(setup([squad("lince"), squad("lince")])).state;
    for (let i = 0; i < 2; i++) d = run(d, [0, { type: "timeout" }], [1, { type: "pass" }]);
    expect(d.timeouts).toEqual([2, 0]);
    expect(d).toMatchObject({ round: 3, turn: 0 });
    const lost = run(d, [0, { type: "timeout" }]);
    expect(lost).toMatchObject({ winner: 1, end: "timeout" });
    // Encerrar zera a contagem.
    const reset = run(d, [0, { type: "activate", unitId: "h:lince" }], [0, { type: "finish" }]);
    expect(reset.timeouts[0]).toBe(0);
    const resigned = duelCommand(d, 1, { type: "resign" });
    expect(resigned.state).toMatchObject({ winner: 0, end: "resign" });
    expect(resigned.events.at(-1)).toEqual({ t: "end", winner: 0, reason: "resign" });
    expect(() => duelCommand(resigned.state, 0, { type: "pass" })).toThrow();
  });
});

describe("o Eclipse avança e o fim", () => {
  it("da rodada do Eclipse em diante, a borda; a cada 2 rodadas, uma volta a mais e +1 de dano", () => {
    const b = { w: 6, h: 8 };
    const e = ECLIPSE_START;
    expect(eclipseAt(b, e - 1).cells).toHaveLength(0);
    expect(eclipseAt(b, e)).toMatchObject({ power: 2 });
    expect(eclipseAt(b, e).cells).toHaveLength(24);
    expect(eclipseAt(b, e + 1).cells).toHaveLength(24);
    expect(eclipseAt(b, e + 2)).toMatchObject({ power: 3 });
    expect(eclipseAt(b, e + 2).cells).toHaveLength(24 + 16);
    expect(eclipseAt(b, e + 4).cells).toHaveLength(48);
    // Destroço na borda não é casa tomada.
    expect(eclipseAt({ ...b, walls: [{ x: 0, y: 3 }] }, e).cells).toHaveLength(23);
  });

  const passAll = (d: DuelState) => {
    let s = d;
    for (let guard = 0; s.winner === null && guard < 200; guard++) s = run(s, [s.turn, { type: "pass" }]);
    return s;
  };

  it("sem ninguém agir, o Eclipse derruba os dois times juntos: empate", () => {
    const d = passAll(createDuel(setup([squad("lince", "corvo"), squad("lince", "corvo")])).state);
    expect(d).toMatchObject({ winner: "draw", end: "elimination" });
    expect(d.round).toBeGreaterThanOrEqual(ECLIPSE_START);
  });

  it("na rodada final sem eliminação, vence quem tem mais HP em %; igual, empate", () => {
    const tie = passAll(createDuel(setup([[sturdy("lince", 100)], [sturdy("lince", 100)]])).state);
    expect(tie).toMatchObject({ winner: "draw", end: "score", round: DUEL_ROUNDS });
    const win = passAll(createDuel(setup([[sturdy("lince", 100)], [sturdy("lince", 200)]])).state);
    expect(win).toMatchObject({ winner: 1, end: "score", round: DUEL_ROUNDS });
  });

  it("a casa tomada aparece no começo da rodada do Eclipse e fere no fim dela", () => {
    let d = createDuel(setup([[sturdy("lince", 100)], [sturdy("lince", 100)]])).state;
    while (d.round < ECLIPSE_START) d = run(d, [d.turn, { type: "pass" }]);
    expect(d.battle.fields?.find((f) => f.kind === "eclipse")).toMatchObject({ power: 2 });
    expect(byId(d.battle, "h:lince")!.hp).toBe(100);
    d = run(d, [0, { type: "pass" }], [1, { type: "pass" }]);
    expect(byId(d.battle, "h:lince")!.hp).toBe(98);
  });
});

// ------------------------------------------------------------------ robô

/** Escolhas de uma habilidade nas casas da vista (exercita o motor girado). */
function choose(view: BattleState, id: string, slot: SkillSlot, rng: Rng): Pos[] | null {
  const u = byId(view, id);
  const steps = u ? (skillLogic(u, slot)?.steps ?? 0) : 0;
  if (steps === 0) return null;
  const picks: Pos[] = [];
  for (let i = 0; i < steps; i++) {
    const options = skillTargets(view, id, slot, picks);
    if (options.length === 0) return null;
    picks.push(rng.pick(options));
  }
  return picks;
}

/** Anda até a casa mais perto do adversário mais próximo (na vista). */
function approach(view: BattleState, id: string, team: DuelTeam): EngineCommand | null {
  const u = byId(view, id)!;
  const foes = view.units.filter((o) => o.hp > 0 && o.side === "hero" && teamOf(o) !== team).flatMap(cells);
  if (foes.length === 0) return null;
  const gap = (p: Pos) => Math.min(...foes.map((c) => manhattan(c, p)));
  let best: Pos | null = null;
  for (const path of moveOptions(view, id).values()) {
    const tip = path[path.length - 1]!;
    if (gap(tip) < gap(best ?? u)) best = tip;
  }
  return best ? { type: "move", unitId: id, to: best } : null;
}

/**
 * Aplica um comando e confere a prévia: o que o motor mostra na vista do time (`applyCommand` na vista)
 * é exatamente o que o duelo faz, visto pelo mesmo time.
 */
function send(d: DuelState, team: DuelTeam, cmd: DuelCommand): DuelState {
  const next = duelCommand(d, team, cmd).state;
  const engine = cmd.type === "move" || cmd.type === "skill" || cmd.type === "transform";
  if (engine && next.winner === null && next.active === d.active) {
    const preview = applyCommand(duelView(d, team), cmd).state;
    expect(duelView(next, team)).toEqual(preview);
  }
  return next;
}

function playBot(s: DuelSetup, seed: string): DuelState {
  const rng = Rng.fromSeed(seed);
  let d = createDuel(s).state;
  for (let guard = 0; d.winner === null; guard++) {
    if (guard > 3000) throw new Error("o duelo não termina");
    const team = d.turn;
    if (!d.active) {
      const options = activatable(d, team);
      d = options.length === 0 ? send(d, team, { type: "pass" }) : send(d, team, { type: "activate", unitId: rng.pick(options) });
      continue;
    }
    const id = d.active;
    const act = (): boolean => {
      const view = duelView(d, team);
      for (const slot of ["ult", "skill"] as SkillSlot[]) {
        const picks = choose(view, id, slot, rng);
        if (picks) {
          d = send(d, team, { type: "skill", unitId: id, slot, picks });
          return true;
        }
      }
      return false;
    };
    if (!act() && d.active === id) {
      const move = approach(duelView(d, team), id, team);
      if (move) d = send(d, team, move);
      if (d.active === id) act();
    }
    if (d.active === id) d = send(d, team, { type: "finish" });
  }
  return d;
}

function randomSquads(seed: string): [HeroSetup[], HeroSetup[]] {
  const rng = Rng.fromSeed(seed);
  const pick = () => {
    const pool = [...HERO_IDS];
    return Array.from({ length: 4 }, (_, slot) => {
      const id = pool.splice(rng.int(pool.length), 1)[0]!;
      return setupOf(id, rng.pick([0, 3, 6]), slot);
    });
  };
  return [pick(), pick()];
}

describe("duelo inteiro", () => {
  it("o robô joga até o fim, com a prévia na vista sempre exata, e o registro refaz o mesmo duelo", () => {
    const s = setup([squad("lince", "gemeos", "dragao", "touro"), squad("cao_menor", "cassiopeia", "relogio", "camaleao")], { first: 1 });
    const d = playBot(s, "robô");
    expect(d.winner).not.toBeNull();
    expect(d.round).toBeLessThanOrEqual(DUEL_ROUNDS);
    expect(replayDuel(s, d.log)).toEqual(d);
    // O mesmo robô com a mesma semente dá o mesmo duelo.
    expect(playBot(s, "robô")).toEqual(d);
  });

  it.each(ARENA_IDS.flatMap((arena, i) => [0, 1].map((k) => [arena, `esquadrão-${i}-${k}`])))(
    "esquadrões ao acaso na arena %s (%s)",
    (arena, seed) => {
      const s = setup(randomSquads(seed), { arena, seed, first: (seed.length % 2) as DuelTeam });
      const d = playBot(s, seed);
      expect(d.winner).not.toBeNull();
      expect(replayDuel(s, d.log)).toEqual(d);
    },
  );
});

describe("a vez sempre alterna", () => {
  /**
   * Joga ao acaso, de propósito bagunçado: ativa, anda, age, conclui, passa no meio da vez ou deixa o
   * tempo esgotar. Devolve o duelo e os eventos de começo de vez, na ordem.
   */
  function chaos(s: DuelSetup, seed: string): { d: DuelState; turns: { team: DuelTeam; actions: number }[] } {
    const rng = Rng.fromSeed(seed);
    const start = createDuel(s);
    let d = start.state;
    const events = [...start.events];
    const step = (team: DuelTeam, cmd: DuelCommand) => {
      const r = duelCommand(d, team, cmd);
      d = r.state;
      events.push(...r.events);
    };
    for (let guard = 0; d.winner === null; guard++) {
      if (guard > 3000) throw new Error("o duelo não termina");
      const team = d.turn;
      const roll = rng.int(20);
      if (roll === 0) step(team, { type: "timeout" });
      else if (roll === 1) step(team, { type: "pass" });
      else if (!d.active) {
        const options = activatable(d, team);
        step(team, options.length === 0 ? { type: "pass" } : { type: "activate", unitId: rng.pick(options) });
      } else {
        const id = d.active;
        if (rng.int(2) === 0) {
          const move = approach(duelView(d, team), id, team);
          if (move) step(team, move);
        }
        for (const slot of ["ult", "skill"] as SkillSlot[]) {
          if (d.active !== id) break;
          const picks = choose(duelView(d, team), id, slot, rng);
          if (picks) {
            step(team, { type: "skill", unitId: id, slot, picks });
            break;
          }
        }
        if (d.active === id) step(team, { type: "finish" });
      }
    }
    const turns = events.flatMap((e) => (e.t === "turn" ? [{ team: e.team, actions: e.actions }] : []));
    return { d, turns };
  }

  it.each(Array.from({ length: 24 }, (_, i) => [`caos-${i}`]))(
    "com times de tamanhos diferentes, passes e tempo esgotado, nunca o mesmo time duas vezes seguidas (%s)",
    (seed) => {
      const rng = Rng.fromSeed(seed);
      // De 1 a 4 heróis em cada time, sorteados (Gêmeos, Dragão, Relógio e Cruzeiro entram quando saem).
      const [a, b] = randomSquads(seed);
      const s = setup([a.slice(0, 1 + rng.int(4)), b.slice(0, 1 + rng.int(4))], {
        arena: rng.pick([...ARENA_IDS]),
        seed,
        first: rng.int(2) as DuelTeam,
      });
      const { d, turns } = chaos(s, seed);
      expect(d.winner).not.toBeNull();
      expect(turns.length).toBeGreaterThan(2);
      expect(turns[0]).toEqual({ team: s.first, actions: DUEL_FIRST_ACTIONS });
      for (let i = 1; i < turns.length; i++) {
        expect(turns[i]!.team).not.toBe(turns[i - 1]!.team);
        expect(turns[i]!.actions).toBe(DUEL_ACTIONS);
      }
      // E o registro refaz o mesmo duelo.
      expect(replayDuel(s, d.log)).toEqual(d);
    },
  );
});

describe("vista", () => {
  it("girar duas vezes devolve o mesmo estado, e o time 1 se vê embaixo", () => {
    const d = createDuel(setup([squad("lince", "dragao"), squad("corvo", "gemeos")], { arena: "estilhacos" })).state;
    expect(flipBattle(flipBattle(d.battle))).toEqual(d.battle);
    const view = duelView(d, 1);
    expect(view.flipped).toBe(true);
    expect(view.units.filter((u) => teamOf(u) === 1).every((u) => u.y >= 4)).toBe(true);
    expect(duelView(d, 0)).toEqual(d.battle);
  });

  it("os eventos vêm no referencial absoluto e `viewEvents` os põe na vista do time", () => {
    let d = createDuel(setup([squad("corvo"), squad("lebre")], { first: 1 })).state;
    d = run(d, [1, { type: "activate", unitId: "t1:lebre" }]);
    // Na vista do time 1 a Lebre está embaixo; anda uma casa "para cima" da tela dele.
    const view = duelView(d, 1);
    const from = byId(view, "t1:lebre")!;
    const to = { x: from.x, y: from.y - 1 };
    const r = duelCommand(d, 1, { type: "move", unitId: "t1:lebre", to });
    const move = r.events.find((e) => e.t === "move");
    expect(move && move.t === "move" && move.path.at(-1)).toEqual({ x: 5 - to.x, y: 7 - to.y });
    const seen = viewEvents(r.state, 1, r.events).find((e) => e.t === "move");
    expect(seen && seen.t === "move" && seen.path.at(-1)).toEqual(to);
  });
});
