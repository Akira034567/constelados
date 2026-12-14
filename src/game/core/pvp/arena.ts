import { ARENA_IDS } from "../../data/arenas";
import { Rng } from "../rng";
import type { HeroSetup } from "../battle/battle";
import type { BattleState } from "../battle/types";
import { heroAiActivation, type AiStep } from "../ai";
import { createDuel, duelCommand } from "./duel";
import type { DuelCommand, DuelEvent, DuelState, DuelStep, DuelTeam } from "./types";

/*
 * Arena: PvP assíncrono contra a defesa de outro jogador, pilotada pela IA de herói (`core/ai`).
 *
 * É um duelo comum (`duel.ts`) em que o atacante, o jogador, é o time 0 (embaixo, e a vista dele é o
 * referencial absoluto) e a defesa é o time 1, jogada pela IA. O tabuleiro sai da semente.
 *
 * Quem abre: o ATACANTE, sempre (`first: 0`). É quem escolheu a luta e quem está com o aparelho na
 * mão; abrir com a IA obrigaria o app a esperar a defesa antes do primeiro toque. Como em todo duelo,
 * quem joga em segundo (a defesa) começa com +1 de carga na ultimate. A simulação de equilíbrio mede
 * quanto vale abrir (`npm run simular`).
 *
 * Tudo puro e determinístico: o servidor refaz a luta com a mesma semente, os mesmos lados e os
 * comandos do atacante (`replayArena`), e a IA joga a defesa igualzinho entre eles.
 */

export const ARENA_ATTACK: DuelTeam = 0;
export const ARENA_DEFENSE: DuelTeam = 1;

export interface ArenaSetup {
  seed: string;
  /** O esquadrão do atacante (1 a 4 heróis, com a vaga em `slot`). */
  attack: HeroSetup[];
  /** A defesa registrada do outro jogador, como estava. */
  defense: HeroSetup[];
}

/** O estado da Arena é o do duelo (o atacante é o time 0). */
export type ArenaState = DuelState;

/** Do ponto de vista do atacante. */
export type ArenaResult = "vitoria" | "derrota" | "empate";

/**
 * O que um comando do atacante fez: o estado final (já na vez dele de novo, ou no fim), TODOS os
 * eventos na ordem (os do comando e os da defesa, absolutos = a vista do atacante) e, para animar um
 * a um, cada passo da IA com o comando que ela mandou (na vista dela), o estado e os eventos do passo.
 */
export interface ArenaStep extends DuelStep {
  aiSteps: AiStep[];
}

/** O tabuleiro da luta sai da semente (as arenas são simétricas: nenhuma favorece um lado). */
export const arenaBoardOf = (seed: string): string => Rng.fromSeed(`${seed}:arena`).pick(ARENA_IDS);

/** Comandos que o atacante pode mandar (o relógio não existe na Arena: sem `timeout`). */
const ALLOWED = new Set<DuelCommand["type"]>(["activate", "undo", "finish", "pass", "resign", "move", "skill", "transform"]);

const isPos = (p: unknown): boolean => {
  const q = p as { x?: unknown; y?: unknown } | null;
  return !!q && typeof q === "object" && Number.isInteger(q.x) && Number.isInteger(q.y);
};

/**
 * Confere a forma do comando antes do motor (o `log` vem do aparelho): tipo conhecido, ids em texto,
 * casas inteiras, habilidade ou ultimate. O motor confere o resto (a vez, a peça, o alvo).
 */
function checkCommand(cmd: unknown): DuelCommand {
  const c = cmd as { type?: unknown; unitId?: unknown; to?: unknown; slot?: unknown; picks?: unknown } | null;
  if (!c || typeof c !== "object" || typeof c.type !== "string" || !ALLOWED.has(c.type as DuelCommand["type"])) throw new Error("comando inválido na Arena");
  const needsUnit = c.type === "activate" || c.type === "move" || c.type === "skill" || c.type === "transform";
  if (needsUnit && typeof c.unitId !== "string") throw new Error("comando sem peça");
  if (c.type === "move" && !isPos(c.to)) throw new Error("movimento sem casa");
  if (c.type === "skill") {
    if (c.slot !== "skill" && c.slot !== "ult") throw new Error("habilidade inválida");
    if (!Array.isArray(c.picks) || c.picks.length > 8 || !c.picks.every(isPos)) throw new Error("alvos inválidos");
  }
  return c as DuelCommand;
}

// ------------------------------------------------------------------ registros fora das cópias

/*
 * Cada comando do duelo clona o estado inteiro, e os registros crescem com a luta: o do duelo
 * (`DuelState.log`) e o dos comandos do motor (`battle.log`, mais a cópia dele em `undo`). O motor só
 * ANEXA nesses registros (nunca os lê), então a Arena joga com eles vazios e os guarda à parte, numa
 * fita, devolvendo o estado com eles no fim: o mesmo estado, campo por campo, do duelo jogado direto
 * (o teste confere contra `duelCommand` puro). É o que deixa a réplica no servidor barata.
 */
interface Tape {
  duel: DuelState["log"];
  battle: NonNullable<BattleState["log"]>;
  /** Tamanho do registro da luta no começo da ativação (o `undo` volta a ele). */
  start: number;
}

const tapeOf = (d: DuelState): Tape => ({
  duel: [...d.log],
  battle: [...(d.battle.log ?? [])],
  start: d.undo ? (d.undo.log?.length ?? 0) : (d.battle.log?.length ?? 0),
});

/** O duelo com os registros vazios (o que vai para o motor). */
function bare(d: DuelState): DuelState {
  return { ...d, log: [], battle: { ...d.battle, log: [] }, undo: d.undo ? { ...d.undo, log: [] } : null };
}

/**
 * Anota na fita o que um comando acrescentou. `out` descende de um estado com os registros vazios;
 * `seen`: quanto dos registros de `out` já foi anotado (passos encadeados de uma ativação da IA).
 */
function record(tape: Tape, cmd: DuelCommand, out: DuelState, seen = { duel: 0, battle: 0 }): void {
  tape.duel.push(...out.log.slice(seen.duel));
  if (cmd.type === "activate") tape.start = tape.battle.length;
  if (cmd.type === "undo") tape.battle.length = tape.start;
  const battle = out.battle.log ?? [];
  // Desfazer volta o registro da luta ao do começo da ativação (vazio, aqui).
  tape.battle.push(...battle.slice(cmd.type === "undo" ? 0 : seen.battle));
  seen.duel = out.log.length;
  seen.battle = battle.length;
}

/** O estado com os registros da fita (o motor deixa `battle.log` ausente enquanto vazio). */
function dressed(core: DuelState, tape: Tape): DuelState {
  const withLog = (b: BattleState, n: number): BattleState => {
    const out = { ...b };
    if (n > 0) out.log = tape.battle.slice(0, n);
    else delete out.log;
    return out;
  };
  return { ...core, log: [...tape.duel], battle: withLog(core.battle, tape.battle.length), undo: core.undo ? withLog(core.undo, tape.start) : null };
}

// ------------------------------------------------------------------ jogo

/** A defesa joga enquanto a vez for dela (uma ativação por vez), anotando cada passo na fita. */
function playDefense(core: DuelState, tape: Tape, events: DuelEvent[], aiSteps: AiStep[]): DuelState {
  let state = core;
  for (let guard = 0; state.winner === null && state.turn === ARENA_DEFENSE; guard++) {
    if (guard > 64) throw new Error("a defesa não termina a vez");
    // Os passos de uma ativação se encadeiam a partir de `state` (registros vazios).
    const seen = { duel: 0, battle: 0 };
    for (const step of heroAiActivation(state, ARENA_DEFENSE)) {
      record(tape, step.cmd, step.state, seen);
      events.push(...step.events);
      aiSteps.push({ ...step, state: dressed(step.state, tape) });
      state = bare(step.state);
    }
  }
  return state;
}

/** Um comando do atacante e a resposta da defesa, sobre o duelo sem registros (a fita os guarda). */
function advance(core: DuelState, tape: Tape, cmd: unknown): { core: DuelState; events: DuelEvent[]; aiSteps: AiStep[] } {
  const checked = checkCommand(cmd);
  const first = duelCommand(core, ARENA_ATTACK, checked);
  record(tape, checked, first.state);
  const events: DuelEvent[] = [...first.events];
  const aiSteps: AiStep[] = [];
  const state = playDefense(bare(first.state), tape, events, aiSteps);
  return { core: state, events, aiSteps };
}

/**
 * Abre a luta: o duelo montado (o atacante abre). Se um dia a defesa abrir, a IA já joga aqui até a
 * vez do atacante, e os passos dela vêm em `aiSteps`.
 */
export function createArena(setup: ArenaSetup): ArenaStep {
  const start = createDuel({ teams: [setup.attack, setup.defense], arena: arenaBoardOf(setup.seed), seed: setup.seed, first: ARENA_ATTACK });
  const tape = tapeOf(start.state);
  const events: DuelEvent[] = [...start.events];
  const aiSteps: AiStep[] = [];
  const core = playDefense(bare(start.state), tape, events, aiSteps);
  return { state: dressed(core, tape), events, aiSteps };
}

/**
 * Aplica um comando do atacante (nas casas dele, que são as absolutas) e, quando a vez passa à defesa,
 * a IA joga até devolver a vez ou o duelo acabar. Lança se o comando não vale (fora da vez, peça
 * errada, alvo inválido, `timeout`...). Não muta a entrada.
 */
export function arenaCommand(state: ArenaState, cmd: DuelCommand): ArenaStep {
  if (state.winner !== null) throw new Error("a luta já acabou");
  const tape = tapeOf(state);
  const r = advance(bare(state), tape, cmd);
  return { state: dressed(r.core, tape), events: r.events, aiSteps: r.aiSteps };
}

/**
 * Refaz a luta a partir do estado inicial (`createArena`) com os comandos do atacante, só eles: a IA
 * joga a defesa entre eles. Lança no primeiro comando que não vale (o servidor recusa a luta).
 */
export function replayArena(initial: ArenaState, log: readonly unknown[]): ArenaState {
  const tape = tapeOf(initial);
  let core = bare(initial);
  for (const cmd of log) {
    if (core.winner !== null) throw new Error("comando depois do fim da luta");
    core = advance(core, tape, cmd).core;
  }
  return dressed(core, tape);
}

/** O resultado para o atacante; `null` enquanto a luta não acabou. */
export function arenaResult(state: ArenaState): ArenaResult | null {
  if (state.winner === null) return null;
  if (state.winner === "draw") return "empate";
  return state.winner === ARENA_ATTACK ? "vitoria" : "derrota";
}

/** Os comandos do atacante no registro da luta (o que o app manda em `arena.enviar`). */
export const attackerLog = (state: ArenaState): DuelCommand[] => state.log.filter((e) => e.team === ARENA_ATTACK).map((e) => e.cmd);
