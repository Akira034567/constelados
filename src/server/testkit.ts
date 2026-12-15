/**
 * Kit dos testes do servidor: a API sobre o armazenamento de memória, um relógio que o teste avança,
 * usuários e motores de brinquedo (duelo, cooperativo, Arena) que seguem a interface de `engines.ts`.
 */
import { advanceEnemyPhase, applyCommand, byId, enemies, skillTargets, heroes, type BattleState, type Command } from "../game/core/battle";
import { approach } from "../game/core/battle/testkit";
import { createApi, type ApiResponse } from "./api";
import type { ArenaEngine, CoopEngine, DuelEngine, Engines } from "./engines";
import { MemoryStore } from "./memoryStore";
import type { User } from "./types";

export const T0 = new Date("2026-12-15T15:00:00.000Z");

let n = 0;
export const novoUsuario = (anonimo = false): User => ({ id: `10000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`, anonimo });

export function montar(engines?: Partial<Engines>) {
  const store = new MemoryStore();
  let now = new Date(T0);
  const erros: unknown[] = [];
  const api = createApi({
    store,
    engines: { duel: null, coop: null, arena: null, ...engines },
    clock: () => new Date(now),
    onError: (err) => erros.push(err),
  });
  const chamar = async (user: User | null, rota: string, dados: Record<string, unknown> = {}): Promise<ApiResponse> => api(user, { rota, ...dados });
  /** Chama e exige 200; devolve o corpo. */
  const ok = async <T = Record<string, any>>(user: User, rota: string, dados: Record<string, unknown> = {}): Promise<T> => {
    const res = await chamar(user, rota, dados);
    if (res.status !== 200) throw new Error(`${rota} deu ${res.status}: ${JSON.stringify(res.body)} ${erros.map(String).join(" | ")}`);
    return res.body as T;
  };
  return {
    store,
    chamar,
    ok,
    erros,
    get now() {
      return now;
    },
    avancar(ms: number) {
      now = new Date(now.getTime() + ms);
    },
    definir(d: Date) {
      now = new Date(d);
    },
  };
}

const vidaInimiga = (s: BattleState) => enemies(s).reduce((soma, e) => soma + e.hp, 0);

/** A primeira mira da habilidade que fere algum inimigo (ou encerra a luta); sem nenhuma, `null`. */
function golpeQueFere(s: BattleState, unitId: string): { comando: Command; next: BattleState } | null {
  for (const alvo of skillTargets(s, unitId, "skill")) {
    const comando: Command = { type: "skill", unitId, slot: "skill", picks: [alvo] };
    let next: BattleState;
    try {
      next = applyCommand(s, comando).state;
    } catch {
      continue; // habilidade de dois passos: o robô não usa
    }
    if (vidaInimiga(next) < vidaInimiga(s) || next.phase !== "player") return { comando, next };
  }
  return null;
}

const golpe = (s: BattleState, unitId: string): BattleState | null => golpeQueFere(s, unitId)?.next ?? null;

/**
 * Os comandos do robô para um herói, sem aplicá-los, para quem joga pelas rotas (a Expedição a dois):
 * o golpe que fere; senão, andar até o inimigo mais perto e o golpe de lá, se houver.
 */
export function comandosDoRobo(s: BattleState, unitId: string): Command[] {
  const perto = golpeQueFere(s, unitId);
  if (perto) return [perto.comando];
  const andou = approach(s, unitId);
  const antes = byId(s, unitId)!;
  const depois = byId(andou, unitId)!;
  const comandos: Command[] = depois.x === antes.x && depois.y === antes.y ? [] : [{ type: "move", unitId, to: { x: depois.x, y: depois.y } }];
  const dali = golpeQueFere(andou, unitId);
  if (dali) comandos.push(dali.comando);
  return comandos;
}

/**
 * Joga uma luta de PvE inteira com um robô simples: bate se a habilidade fere alguém; senão anda até o
 * inimigo mais perto e tenta de novo. Sem fogo amigo, os Eclipsados não se derrubam: o robô que
 * batia no primeiro alvo, mesmo sem ferir, não acabava mais o estágio 1.
 */
export function jogarAteOFim(initial: BattleState, maxTurns = 30): BattleState {
  let s = initial;
  while ((s.phase === "player" || s.phase === "enemy") && s.turn <= maxTurns) {
    if (s.phase === "enemy") {
      s = advanceEnemyPhase(s).state;
      continue;
    }
    for (const h of heroes(s)) {
      const perto = golpe(s, h.id);
      if (perto) s = perto;
      else {
        const andou = approach(s, h.id);
        s = golpe(andou, h.id) ?? andou;
      }
      if (s.phase !== "player") break;
    }
    if (s.phase === "player") s = applyCommand(s, { type: "endTurn" }).state;
  }
  return s;
}

// ------------------------------------------------------------------ duelo de brinquedo

/** Cada time tem 3 de vida; `hit` tira 1 do outro e passa a vez; `move` não encerra a ativação. */
export interface ToyDuel {
  hp: [number, number];
  vez: 0 | 1;
  n: number;
  first: 0 | 1;
  teams: string[][];
  seed: string;
}

export const toyDuel: DuelEngine = {
  create: ({ seed, teams, first }) => ({ hp: [3, 3], vez: first, n: 0, first, teams: teams.map((t) => t.map((h) => h.heroId)), seed }) satisfies ToyDuel,
  command(state, team, cmd) {
    const s = structuredClone(state as ToyDuel);
    if (s.vez !== team) throw new Error("fora da vez");
    const t = (cmd as { t?: string }).t;
    if (t === "move") return s;
    if (t === "hit") s.hp[1 - team]!--;
    else if (t !== "pass") throw new Error(`comando desconhecido: ${t}`);
    s.vez = (1 - team) as 0 | 1;
    s.n++;
    return s;
  },
  turn(state) {
    const s = state as ToyDuel;
    return s.hp[0] <= 0 || s.hp[1] <= 0 ? null : { team: s.vez, ativacao: String(s.n) };
  },
  outcome(state) {
    const s = state as ToyDuel;
    if (s.hp[0] <= 0) return { over: true, winner: 1, reason: "abates" };
    if (s.hp[1] <= 0) return { over: true, winner: 0, reason: "abates" };
    return { over: false };
  },
  timeout(state, team) {
    const s = structuredClone(state as ToyDuel);
    s.vez = (1 - team) as 0 | 1;
    s.n++;
    return s;
  },
};

// ------------------------------------------------------------------ cooperativo de brinquedo

export interface ToyCoop {
  boss: number;
  lost: boolean;
  players: string[][];
}

export const toyCoop: CoopEngine = {
  create: ({ players }) => ({ boss: 2, lost: false, players: players.map((p) => p.map((h) => `${h.heroId}@${h.slot}`)) }) satisfies ToyCoop,
  command(state, _player, cmd) {
    const s = structuredClone(state as ToyCoop);
    const t = (cmd as { t?: string }).t;
    if (t === "hit") s.boss--;
    else if (t === "lose") s.lost = true;
    else throw new Error(`comando desconhecido: ${t}`);
    return s;
  },
  outcome(state) {
    const s = state as ToyCoop;
    if (s.boss <= 0) return { over: true, won: true };
    if (s.lost) return { over: true, won: false };
    return { over: false };
  },
};

// ------------------------------------------------------------------ Arena de brinquedo

/** O último comando do log decide: `win`, `lose` ou `draw`; outro qualquer não vale. */
export const toyArena: ArenaEngine = {
  create: ({ seed, attack, defense }) => ({ seed, attack: attack.length, defense: defense.length }),
  replay(initial, log) {
    for (const c of log) if (!["win", "lose", "draw", "move"].includes((c as { t?: string }).t ?? "")) throw new Error("comando inválido");
    const last = (log[log.length - 1] as { t?: string } | undefined)?.t;
    return { ...(initial as object), result: last === "win" ? "vitoria" : last === "lose" ? "derrota" : last === "draw" ? "empate" : null };
  },
  result: (final) => (final as { result: "vitoria" | "derrota" | "empate" | null }).result,
};
