import { describe, expect, it } from "vitest";
import { ENCOUNTERS } from "../../data/encounters";
import type { HeroId } from "../../data/heroes";
import { RAID_DEPLOY, RAID_IDS, RAIDS, raidOfWeek } from "../../data/raid";
import { heroSetup } from "../party";
import { canUse, deployCells, moveOptions, skillTargets } from "../battle/battle";
import { alive, byId, cells, inBounds, key } from "../battle/grid";
import type { BattleState, Unit } from "../battle/types";
import {
  coopAdvance,
  coopCommand,
  coopResult,
  createCoop,
  createRaid,
  replayCoop,
  type CoopCommand,
  type CoopPlayer,
  type CoopState,
} from "./index";

const squad = (...ids: HeroId[]) => ids.map((heroId, i) => heroSetup({ heroId, awakening: 0, level: 30 }, i));

const expedition = (seed = "coop", encounter = "vanguarda") =>
  createCoop({ host: squad("lince", "corvo"), guest: squad("lince", "touro"), encounter: ENCOUNTERS[encounter]!, seed }).state;

const raid = (id = "gemeos-via-lactea", seed = "raide") =>
  createRaid({
    host: squad("lince", "corvo", "touro", "cisne"),
    guest: squad("aguia", "lira", "orion", "pegaso"),
    raid: id,
    seed,
  }).state;

const mine = (s: BattleState, player: CoopPlayer) => s.units.filter((u) => u.side === "hero" && alive(u) && (u.player ?? 0) === player);

const bothReady = (st: CoopState, step = false) => {
  const a = coopCommand(st, 0, { type: "ready" }, { step });
  return coopCommand(a.state, 1, { type: "ready" }, { step });
};

describe("expedição a dois", () => {
  it("anfitrião nas vagas 0–1, convidado nas 2–3; ids únicos mesmo com o mesmo herói nos dois", () => {
    const s = expedition().battle;
    const deploy = deployCells(s.w, s.h);
    const host = byId(s, "h:lince")!;
    const guest = byId(s, "p1:lince")!;
    expect(host).toMatchObject({ player: 0, x: deploy[0]!.x, y: deploy[0]!.y });
    expect(byId(s, "h:corvo")).toMatchObject({ player: 0, x: deploy[1]!.x, y: deploy[1]!.y });
    expect(guest).toMatchObject({ player: 1, x: deploy[2]!.x, y: deploy[2]!.y });
    expect(byId(s, "p1:touro")).toMatchObject({ player: 1, x: deploy[3]!.x, y: deploy[3]!.y });
    expect(host.team).toBeUndefined();
    expect(new Set(s.units.map((u) => u.id)).size).toBe(s.units.length);
  });

  it("cada jogador leva 1 ou 2 heróis", () => {
    const enc = ENCOUNTERS.vanguarda!;
    expect(() => createCoop({ host: squad("lince", "corvo", "touro"), guest: squad("lira"), encounter: enc, seed: "x" })).toThrow();
    expect(() => createCoop({ host: [], guest: squad("lira"), encounter: enc, seed: "x" })).toThrow();
    expect(createCoop({ host: squad("lince"), guest: squad("lira"), encounter: enc, seed: "x" }).state.battle.units.filter((u) => u.side === "hero")).toHaveLength(2);
  });

  it("cada um comanda só as próprias peças (nem as do outro, nem inimigos, nem o fim de turno do motor)", () => {
    const st = expedition();
    const to = [...moveOptions(st.battle, "p1:lince").values()][0]!.at(-1)!;
    const move: CoopCommand = { type: "move", unitId: "p1:lince", to };
    expect(() => coopCommand(st, 0, move)).toThrow(/não é peça do jogador 0/);
    const enemy = st.battle.units.find((u) => u.side === "enemy")!;
    expect(() => coopCommand(st, 1, { type: "move", unitId: enemy.id, to })).toThrow();
    expect(() => coopCommand(st, 0, { type: "endTurn" } as unknown as CoopCommand)).toThrow();
    const ok = coopCommand(st, 1, move);
    expect(byId(ok.state.battle, "p1:lince")).toMatchObject(to);
    expect(ok.state.log).toEqual([{ player: 1, cmd: move }]);
    // O estado de entrada não muda.
    expect(st.log).toEqual([]);
  });

  it("pronto / não pronto: a fase inimiga só roda com os dois prontos; mexer desfaz o pronto de quem mexeu", () => {
    let st = expedition();
    st = coopCommand(st, 0, { type: "ready" }).state;
    expect(st.ready).toEqual([true, false]);
    expect(st.battle.phase).toBe("player");
    st = coopCommand(st, 0, { type: "unready" }).state;
    expect(st.ready).toEqual([false, false]);
    st = coopCommand(st, 0, { type: "ready" }).state;
    const to = [...moveOptions(st.battle, "h:corvo").values()][0]!.at(-1)!;
    st = coopCommand(st, 0, { type: "move", unitId: "h:corvo", to }).state;
    expect(st.ready).toEqual([false, false]);
    st = coopCommand(st, 1, { type: "ready" }).state;
    expect(st.battle.phase).toBe("player");
    const r = coopCommand(st, 0, { type: "ready" });
    expect(r.state.ready).toEqual([false, false]);
    expect(r.state.battle.turn).toBe(2);
    expect(r.state.battle.phase).toBe("player");
    expect(r.events.some((e) => e.t === "phase" && e.phase === "player" && e.turn === 2)).toBe(true);
  });

  it("passo a passo: a fase inimiga para e cada coopAdvance dá um passo; o fim é o mesmo de rodar inteira", () => {
    const whole = bothReady(expedition());
    let st = bothReady(expedition(), true).state;
    expect(st.battle.phase).toBe("enemy");
    expect(() => coopCommand(st, 0, { type: "ready" })).toThrow(/fora do turno/);
    let steps = 0;
    while (st.battle.phase === "enemy") {
      st = coopAdvance(st).state;
      steps++;
    }
    expect(steps).toBeGreaterThan(1);
    expect(st).toEqual(whole.state);
  });

  it("coopResult: em andamento, vitória e derrota", () => {
    const st = expedition();
    expect(coopResult(st)).toEqual({ over: false, won: false, turns: 1 });
    const won: CoopState = { ...st, battle: { ...st.battle, phase: "won", turn: 4 } };
    expect(coopResult(won)).toEqual({ over: true, won: true, turns: 4 });
    const lost: CoopState = { ...st, battle: { ...st.battle, phase: "lost", turn: 7 } };
    expect(coopResult(lost)).toEqual({ over: true, won: false, turns: 7 });
    expect(() => coopCommand(won, 0, { type: "ready" })).toThrow();
  });

  it("a mesma sequência de comandos refaz o mesmo estado (e a luta anda até o fim)", () => {
    const initial = expedition("refaz", "eclipse-galactico");
    let st = initial;
    for (let round = 0; round < 20 && !coopResult(st).over; round++) {
      for (const player of [1, 0] as const) {
        for (const u of mine(st.battle, player)) st = botTurn(st, player, u);
        if (coopResult(st).over) break;
        st = coopCommand(st, player, { type: "ready" }).state;
      }
    }
    expect(st.log.some((l) => l.cmd.type === "skill")).toBe(true);
    expect(coopResult(st)).toMatchObject({ over: true });
    expect(st.battle.turn).toBeGreaterThan(4);
    expect(replayCoop(initial, st.log)).toEqual(st);
    // O log é JSON puro: vai pela rede e volta igual.
    expect(replayCoop(initial, JSON.parse(JSON.stringify(st.log)))).toEqual(st);
  });
});

describe("raide", () => {
  it("8 vagas no 10×10: anfitrião nas 0–3, convidado nas 4–7; os Gêmeos marcados; o reforço vale", () => {
    const s = raid().battle;
    expect([s.w, s.h]).toEqual([10, 10]);
    const heroes = s.units.filter((u) => u.side === "hero");
    expect(heroes).toHaveLength(8);
    heroes.forEach((u, i) => {
      expect(u.player).toBe(i < 4 ? 0 : 1);
      expect({ x: u.x, y: u.y }).toEqual(RAID_DEPLOY[i]);
    });
    const eclipses = s.units.filter((u) => u.kind === "eclipse");
    expect(eclipses).toHaveLength(2);
    expect(s.twinEclipses).toEqual(eclipses.map((u) => u.id));
    expect(s.enemyBoost).toEqual(RAIDS["gemeos-via-lactea"]!.boost);
    expect(() => createRaid({ host: squad("lince"), guest: squad("lira"), raid: "nao-existe", seed: "x" })).toThrow();
    expect(() => createRaid({ host: squad("lince", "corvo", "touro", "cisne", "aguia"), guest: squad("lira"), raid: RAID_IDS[0]!, seed: "x" })).toThrow();
  });

  it.each(RAID_IDS)("%s: inimigos no tabuleiro, fora dos destroços e das vagas; dois Eclipses", (id) => {
    const def = RAIDS[id]!;
    const s = { w: def.encounter.size!.w, h: def.encounter.size!.h, walls: def.encounter.walls } as BattleState;
    const deploy = new Set(RAID_DEPLOY.map(key));
    for (const p of RAID_DEPLOY) expect(inBounds(s, p)).toBe(true);
    const taken = new Set<string>();
    for (const e of def.encounter.enemies) {
      for (const c of cells({ ...e.at, size: e.kind === "eclipse" ? 2 : 1 })) {
        expect(inBounds(s, c)).toBe(true);
        expect(deploy.has(key(c))).toBe(false);
        expect(taken.has(key(c))).toBe(false);
        taken.add(key(c));
      }
    }
    expect(def.encounter.enemies.filter((e) => e.kind === "eclipse")).toHaveLength(2);
    expect(raid(id).battle.units.filter((u) => u.side === "enemy")).toHaveLength(def.encounter.enemies.length);
  });

  it("raidOfWeek: determinístico, roda por todos os raides e aceita semana negativa", () => {
    expect(raidOfWeek(5)).toBe(raidOfWeek(5));
    expect(new Set(RAID_IDS.map((_, w) => raidOfWeek(w).id))).toEqual(new Set(RAID_IDS));
    expect(raidOfWeek(-1).id).toBe(RAID_IDS[RAID_IDS.length - 1]);
    expect(raidOfWeek(RAID_IDS.length).id).toBe(RAID_IDS[0]);
  });

  it("Eclipses Gêmeos: o que cai sozinho volta com metade do HP no fim da rodada", () => {
    const st = raid();
    const [a, b] = st.battle.twinEclipses!;
    const fallen = withHp(st, a, 0);
    const r = bothReady(fallen);
    const back = byId(r.state.battle, a)!;
    expect(back.hp).toBe(Math.ceil(back.maxHp / 2));
    expect(r.events).toContainEqual({ t: "revive", id: a, at: { x: back.x, y: back.y }, hp: back.hp });
    expect(byId(r.state.battle, b)!.hp).toBeGreaterThan(0);
    expect(r.state.battle.phase).toBe("player");
  });

  it("Eclipses Gêmeos: caindo os dois na mesma rodada, ficam caídos", () => {
    const st = raid();
    const [a, b] = st.battle.twinEclipses!;
    const r = bothReady(withHp(withHp(st, a, 0), b, 0));
    expect(byId(r.state.battle, a)!.hp).toBe(0);
    expect(byId(r.state.battle, b)!.hp).toBe(0);
    expect(r.events.some((e) => e.t === "revive")).toBe(false);
  });

  it("fora do raide o Eclipse caído não volta (a regra é só dos Gêmeos)", () => {
    const st = createCoop({ host: squad("lince"), guest: squad("lira"), encounter: ENCOUNTERS["eclipse-galactico"]!, seed: "x" }).state;
    expect(st.battle.twinEclipses).toBeUndefined();
    const eclipse = st.battle.units.find((u) => u.kind === "eclipse")!;
    const r = bothReady(withHp(st, eclipse.id, 0));
    expect(byId(r.state.battle, eclipse.id)!.hp).toBe(0);
  });
});

function withHp(st: CoopState, id: string, hp: number): CoopState {
  const battle = structuredClone(st.battle);
  byId(battle, id)!.hp = hp;
  return { ...st, battle };
}

/** Bot simples: usa a habilidade no primeiro alvo que der; senão anda uma casa. */
function botTurn(st: CoopState, player: CoopPlayer, u: Unit): CoopState {
  const tryCmd = (cmd: CoopCommand) => {
    try {
      return coopCommand(st, player, cmd).state;
    } catch {
      return null;
    }
  };
  if (!byId(st.battle, u.id) || !alive(byId(st.battle, u.id)!)) return st;
  if (canUse(st.battle, u.id, "skill")) {
    for (const target of skillTargets(st.battle, u.id, "skill")) {
      const next = tryCmd({ type: "skill", unitId: u.id, slot: "skill", picks: [target] });
      if (next) return next;
    }
  }
  const options = [...moveOptions(st.battle, u.id).values()].map((path) => path.at(-1)!);
  // Avança para cima (onde estão os inimigos).
  const best = options.sort((p, q) => p.y - q.y || p.x - q.x)[0];
  if (best) {
    const moved = tryCmd({ type: "move", unitId: u.id, to: best });
    if (moved) {
      st = moved;
      if (canUse(st.battle, u.id, "skill")) {
        for (const target of skillTargets(st.battle, u.id, "skill")) {
          const next = tryCmd({ type: "skill", unitId: u.id, slot: "skill", picks: [target] });
          if (next) return next;
        }
      }
    }
  }
  return st;
}
