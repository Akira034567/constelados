import type { Pos } from "../types";
import { applyCommand, canTransform, moveOptions, skillLogic, skillTargets } from "../battle/battle";
import { flipCommand } from "../battle/frame";
import { alive, byId, dirTo, dirToward, followBody, unitAt } from "../battle/grid";
import type { BattleState, Command, SkillSlot, Unit } from "../battle/types";
import { activatable, duelCommand } from "../pvp/duel";
import type { DuelCommand, DuelState, DuelStep, DuelTeam, EngineCommand } from "../pvp/types";
import { evalContext, evaluate, leadIdOf, type EvalCtx } from "./evaluate";

/*
 * IA de herói do duelo: pilota a defesa na Arena e joga a simulação de equilíbrio.
 *
 * Uma jogada à frente. Sem herói ativo, planeja a melhor ativação de cada herói que pode ativar e
 * ativa o de melhor resultado (quem pode derrubar alguém sai primeiro). A jogada de um herói é ficar
 * ou andar até uma casa e daí, talvez, usar a habilidade ou a ultimate com uma escolha de alvos (o
 * Capricórnio também considera trocar de forma antes); a nota é a de `evaluate` no estado que resulta.
 *
 * Para caber no orçamento (a Arena é refeita no servidor, com ~2 s de CPU para a luta inteira), nem
 * toda jogada é simulada de verdade:
 * 1. cada casa alcançável vira um estado "virtual" (o herói posto lá, sem clonar a luta) e ganha nota;
 * 2. o efeito de cada escolha de alvos (a diferença de nota que ela faz) é simulado UMA vez, com
 *    `applyCommand`, na primeira casa em que aparece (as casas mais promissoras primeiro, com teto);
 * 3. nota prévia de cada jogada = nota da casa + efeito; só as melhores prévias são simuladas de
 *    verdade (andar com `applyCommand` e agir em cima), e a escolha sai dessas notas exatas.
 *
 * Determinística: o mesmo estado dá o mesmo comando. Não usa `Math.random` nem relógio, e não avança
 * o sorteio da luta; o desempate entre jogadas de nota igual vem de um hash do estado do sorteio, da
 * rodada e da ordem da jogada. Os comandos saem nas casas da VISTA do time (como o app manda).
 */

/** Quanto a busca simula. O padrão é o da Arena (cabe no servidor); a simulação pode pedir mais. */
export interface AiBudget {
  /** Escolhas de alvos por habilidade em cada casa (as de 2 e 3 escolhas abrem demais). */
  sequences: number;
  sequencesMulti: number;
  /** Efeitos de habilidade simulados por busca (cada escolha de alvos distinta, uma vez). */
  effects: number;
  /** Jogadas com habilidade simuladas de verdade por busca, e jogadas só de andar. */
  topSkill: number;
  topMove: number;
}

export const AI_BUDGET: AiBudget = { sequences: 12, sequencesMulti: 16, effects: 24, topSkill: 6, topMove: 2 };

/** O duelo sem o que só pesa nas cópias da simulação (o registro e a cópia para desfazer). */
function light(d: DuelState): DuelState {
  return { ...d, log: [], undo: null };
}

/** A luta sem o registro e a contagem do resumo (não mudam a regra; só pesam no `structuredClone`). */
function bare(s: BattleState): BattleState {
  const out = { ...s };
  delete out.log;
  delete out.tally;
  return out;
}

/** Hash de 32 bits (para o desempate). */
function mix(h: number, n: number): number {
  h = Math.imul(h ^ (n | 0), 0x9e3779b1);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Desempate determinístico da jogada `i`: menor que qualquer diferença real de nota. */
function tieBreaker(d: DuelState): (i: number) => number {
  let seed = mix(0x2545f491, d.round);
  for (const n of d.battle.rng) seed = mix(seed, n);
  seed = mix(seed, d.used.length + 8 * d.turn);
  return (i) => (mix(seed, i) / 4294967296) * 1e-6;
}

/** Tenta um comando do motor; inválido (o motor recusa) devolve null. */
function tryApply(s: BattleState, cmd: Command): BattleState | null {
  try {
    return applyCommand(s, cmd).state;
  } catch {
    return null;
  }
}

/** Os alvos de uma habilidade, com as peças primeiro (alvo em casa vazia é salto, área ou invocação). */
function ordered(s: BattleState, options: Pos[]): Pos[] {
  const busy = options.filter((p) => unitAt(s, p));
  return busy.length === options.length ? options : [...busy, ...options.filter((p) => !unitAt(s, p))];
}

/** Sequências de escolhas válidas de uma habilidade (com teto, na ordem: peças primeiro). */
function pickSequences(s: BattleState, unitId: string, slot: SkillSlot, budget: AiBudget): Pos[][] {
  const u = byId(s, unitId);
  const logic = u && skillLogic(u, slot);
  if (!logic || logic.steps <= 0) return [];
  const first = skillTargets(s, unitId, slot, []);
  if (first.length === 0) return [];
  if (logic.steps === 1) return ordered(s, first).slice(0, budget.sequences).map((p) => [p]);
  const branch = Math.max(2, Math.floor(Math.pow(budget.sequencesMulti, 1 / logic.steps)));
  const out: Pos[][] = [];
  const walk = (picks: Pos[]) => {
    if (out.length >= budget.sequencesMulti) return;
    if (picks.length === logic.steps) {
      out.push(picks);
      return;
    }
    const options = picks.length === 0 ? first : skillTargets(s, unitId, slot, picks);
    for (const p of ordered(s, options).slice(0, branch)) walk([...picks, p]);
  };
  walk([]);
  return out;
}

/**
 * O herói `id` posto no fim do caminho, sem clonar a luta (as outras peças são as mesmas): é a casa
 * para a nota prévia. A simulação de verdade (armadilhas, passivas do andar) fica para as finalistas.
 * Sem a provocação, para não pagar a simulação da regra dela em cada casa (as finalistas a respeitam).
 */
function placed(root: BattleState, id: string, path: Pos[]): BattleState | null {
  const u = byId(root, id);
  const to = path[path.length - 1];
  if (!u || !to) return null;
  const prev = path[path.length - 2] ?? u;
  const moved: Unit = {
    ...u,
    x: to.x,
    y: to.y,
    mp: u.mp - (path.length - 1),
    walked: (u.walked ?? 0) + path.length - 1,
    movedTurn: root.turn,
    facing: dirTo(prev, to) ?? dirToward(prev, to),
  };
  if (u.body?.length) {
    const laid = followBody(root, u, path);
    if (!laid) return null;
    moved.body = laid.slice(1);
  }
  return { ...root, units: root.units.map((o) => (o.id === id ? moved : o)) };
}

/** A mesma luta sem a provocação das peças `ids` (para listar alvos sem simular a regra dela). */
function untaunted(s: BattleState, ids: string[]): BattleState {
  if (!s.units.some((u) => ids.includes(u.id) && u.taunted)) return s;
  return {
    ...s,
    units: s.units.map((u) => {
      if (!ids.includes(u.id) || !u.taunted) return u;
      const out = { ...u };
      delete out.taunted;
      return out;
    }),
  };
}

/** Uma jogada: comandos do motor (absolutos) e a nota do estado em que ela termina. */
interface Plan {
  score: number;
  cmds: EngineCommand[];
}

interface Spot {
  /** O andar até aqui (null: ficar). */
  move: EngineCommand | null;
  virtual: BattleState;
  score: number;
}

interface Candidate {
  spot: Spot;
  skill: EngineCommand & { type: "skill" };
  key: string;
  prior: number;
}

/**
 * A melhor jogada do herói ativo (peças `pieces`) a partir de `root`: concluir já, agir daqui, ou
 * andar com uma das peças e então (talvez) agir com qualquer uma delas.
 */
function search(root: BattleState, pieces: string[], ctx: EvalCtx, tie: (i: number) => number, allowTransform: boolean, budget: AiBudget): Plan {
  let n = 0;
  let best: Plan = { score: evaluate(root, ctx) + tie(n++), cmds: [] };
  const offer = (score: number, cmds: EngineCommand[]) => {
    const total = score + tie(n++);
    if (total > best.score) best = { score: total, cmds };
  };

  // 1. As casas: ficar, e cada casa alcançável por uma das peças.
  const spots: Spot[] = [{ move: null, virtual: root, score: best.score }];
  for (const id of pieces) {
    for (const path of moveOptions(root, id).values()) {
      if (path.length < 2) continue;
      const virtual = placed(root, id, path);
      if (!virtual) continue;
      spots.push({ move: { type: "move", unitId: id, to: path[path.length - 1]! }, virtual, score: evaluate(virtual, ctx) });
    }
  }

  // 2. As jogadas com habilidade, de cada casa, e o efeito de cada escolha de alvos (uma vez).
  const candidates: Candidate[] = [];
  for (const spot of spots) {
    const listing = untaunted(spot.virtual, pieces);
    for (const id of pieces) {
      const u = byId(spot.virtual, id);
      if (!u || !alive(u) || u.acted) continue;
      for (const slot of ["skill", "ult"] as SkillSlot[]) {
        if (slot === "ult" && (u.ultCost === 0 || u.ult < u.ultCost)) continue;
        for (const picks of pickSequences(listing, id, slot, budget)) {
          // Alvo em peça: a casa absoluta; em casa vazia: relativa a quem age (salto, área).
          const key = `${id}|${slot}|${picks.map((p) => (unitAt(spot.virtual, p) ? `${p.x},${p.y}` : `~${p.x - u.x},${p.y - u.y}`)).join(";")}`;
          candidates.push({ spot, skill: { type: "skill", unitId: id, slot, picks }, key, prior: spot.score });
        }
      }
    }
  }
  const effects = new Map<string, number>();
  // As casas mais promissoras primeiro, e ficar antes de andar (lá o estado é o de verdade).
  const byPromise = candidates
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Number(b.c.spot.move === null) - Number(a.c.spot.move === null) || b.c.spot.score - a.c.spot.score || a.i - b.i);
  let sims = 0;
  for (const { c } of byPromise) {
    if (effects.has(c.key)) continue;
    if (sims >= budget.effects) break;
    sims++;
    const after = tryApply(c.spot.virtual, c.skill);
    effects.set(c.key, after ? evaluate(after, ctx) - c.spot.score : -Infinity);
    // Ficar e agir: o estado virtual é o de verdade, a nota já é exata.
    if (after && c.spot.move === null) offer(evaluate(after, ctx), [c.skill]);
  }
  for (const c of candidates) c.prior = c.spot.score + (effects.get(c.key) ?? 0);

  // 3. As finalistas, simuladas de verdade: andar (uma vez por casa) e agir.
  const real = new Map<Spot, BattleState | null>();
  const arrive = (spot: Spot): BattleState | null => {
    if (!spot.move) return root;
    if (!real.has(spot)) real.set(spot, tryApply(root, spot.move));
    return real.get(spot)!;
  };
  const finalists = candidates
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.spot.move !== null && Number.isFinite(c.prior))
    .sort((a, b) => b.c.prior - a.c.prior || a.i - b.i);
  let done = 0;
  for (const { c } of finalists) {
    if (done >= budget.topSkill) break;
    const moved = arrive(c.spot);
    if (!moved) continue;
    const after = tryApply(moved, c.skill);
    if (!after) continue;
    done++;
    offer(evaluate(after, ctx), [c.spot.move!, c.skill]);
  }
  const walks = spots
    .map((spot, i) => ({ spot, i }))
    .filter(({ spot }) => spot.move !== null)
    .sort((a, b) => b.spot.score - a.spot.score || a.i - b.i)
    .slice(0, budget.topMove);
  for (const { spot } of walks) {
    const moved = arrive(spot);
    if (moved) offer(evaluate(moved, ctx), [spot.move!]);
  }

  // Capricórnio: trocar de forma antes (uma vez por ativação, antes de andar e agir).
  const lead = byId(root, pieces[0]!);
  if (allowTransform && lead && lead.kind === "capricornio" && !lead.acted && lead.mp >= lead.move && canTransform(root, lead.id)) {
    const transform: EngineCommand = { type: "transform", unitId: lead.id };
    const turned = tryApply(root, transform);
    if (turned) {
      const after = search(turned, pieces, ctx, (i) => tie(10_000 + i), false, budget);
      if (after.score > best.score) best = { score: after.score, cmds: [transform, ...after.cmds] };
    }
  }
  return best;
}

/**
 * O Capricórnio ativo ainda pode trocar de forma pela IA: uma vez por ativação, antes de andar e de
 * agir. Lido do estado (a forma e a casa de agora contra as do começo da ativação, `undo`), não do
 * registro: quem chama pode mandar o duelo sem o `log`.
 */
function mayTransform(d: DuelState): boolean {
  if (!d.active || !d.undo) return false;
  const now = byId(d.battle, d.active);
  const before = byId(d.undo, d.active);
  if (!now || !before || now.kind !== "capricornio") return false;
  return (now.form ?? "cabra") === (before.form ?? "cabra") && now.x === before.x && now.y === before.y;
}

/** As peças vivas do herói ativo (os Gêmeos são duas), a principal primeiro. */
function activePieces(s: BattleState, active: string): string[] {
  return s.units.filter((u) => u.side === "hero" && alive(u) && leadIdOf(u) === active).map((u) => u.id);
}

/** A melhor jogada do herói ativo do duelo (comandos absolutos). */
function planActive(d: DuelState, team: DuelTeam, allowTransform: boolean, budget: AiBudget): Plan {
  const root = bare(d.battle);
  const pieces = activePieces(root, d.active!);
  const ctx = evalContext(d, team);
  if (pieces.length === 0) return { score: evaluate(root, ctx), cmds: [] };
  return search(root, pieces, ctx, tieBreaker(d), allowTransform, budget);
}

/**
 * A luta como fica ao ativar `unitId`, sem passar pelo duelo (que clonaria tudo): a peça ativa
 * marcada e o atordoado perdendo a ação, como faz `activate` em `pvp/duel.ts`. Se um dia divergir, o
 * plano feito aqui falha no motor e a IA planeja de novo a partir do estado de verdade.
 */
function previewActivation(d: DuelState, unitId: string): { root: BattleState; lead: string } {
  const piece = byId(d.battle, unitId)!;
  const lead = leadIdOf(piece);
  const stunned = byId(d.battle, lead)?.stunned === 2;
  const root = bare(d.battle);
  root.pvp = { active: lead };
  if (stunned) root.units = root.units.map((u) => (leadIdOf(u) === lead && u.side === "hero" ? { ...u, acted: true, stunned: 1 } : u));
  return { root, lead };
}

/** Um comando do motor (absoluto) nas casas da vista do time. */
function toViewCommand(d: DuelState, team: DuelTeam, cmd: EngineCommand): DuelCommand {
  return team === 1 ? (flipCommand(d.battle, cmd) as EngineCommand) : cmd;
}

/** Quem ativar e a jogada dele: o herói cuja melhor ativação deixa a luta melhor. */
function chooseActivation(d: DuelState, team: DuelTeam, budget: AiBudget): { unitId: string; plan: Plan } | null {
  const options = activatable(d, team);
  if (options.length === 0) return null;
  const tie = tieBreaker(d);
  let chosen: { unitId: string; plan: Plan } | null = null;
  let top = -Infinity;
  options.forEach((id, i) => {
    const { root, lead } = previewActivation(d, id);
    const pieces = activePieces(root, lead);
    const ctx = evalContext(d, team, lead);
    const capricorn = byId(root, lead)?.kind === "capricornio";
    const plan = pieces.length === 0 ? { score: evaluate(root, ctx), cmds: [] } : search(root, pieces, ctx, tie, capricorn, budget);
    const score = plan.score + tie(100_000 + i);
    if (score > top) {
      top = score;
      chosen = { unitId: id, plan };
    }
  });
  return chosen;
}

/**
 * O próximo comando do time `team` no duelo `d` (que tem de estar na vez dele e sem fim): `activate`
 * de quem ativar; depois `move`/`skill`/`transform` do herói ativo, nas casas da VISTA do time (como
 * o app manda); `finish` quando não há nada melhor a fazer; `pass` quando não há quem ativar.
 *
 * Com herói ativo, planeja de novo a partir do estado de agora. Para jogar uma ativação inteira de uma
 * vez (como a Arena e a simulação), `heroAiActivation`, que planeja uma vez só (mais barato).
 */
export function heroAiCommand(d: DuelState, team: DuelTeam, budget: AiBudget = AI_BUDGET): DuelCommand {
  if (d.winner !== null) throw new Error("o duelo já acabou");
  if (d.turn !== team) throw new Error(`não é a vez do time ${team}`);
  if (d.active) {
    const plan = planActive(light(d), team, mayTransform(d), budget);
    return plan.cmds[0] ? toViewCommand(d, team, plan.cmds[0]) : { type: "finish" };
  }
  const choice = chooseActivation(d, team, budget);
  return choice ? { type: "activate", unitId: choice.unitId } : { type: "pass" };
}

/** Um passo da IA: o comando que ela mandou (nas casas da vista do time) e o que ele fez. */
export interface AiStep extends DuelStep {
  cmd: DuelCommand;
}

/** O herói ativo ainda tem o que fazer: agir (não agiu) ou andar (sobrou movimento). */
function canStillPlay(d: DuelState): boolean {
  if (!d.active) return false;
  return d.battle.units.some((u) => u.side === "hero" && alive(u) && leadIdOf(u) === d.active && (!u.acted || u.mp > 0));
}

/**
 * Joga uma vez do time: uma ativação inteira (`activate`, os comandos do herói, `finish`) ou um
 * `pass`; com herói já ativo, termina a ativação dele. Devolve cada passo, na ordem, com o estado e
 * os eventos (absolutos). Para quando a ativação acaba (o time pode ter a vez de novo, se o outro não
 * tem mais ativação: aí é outra chamada) ou quando o duelo acaba.
 */
export function heroAiActivation(d: DuelState, team: DuelTeam, budget: AiBudget = AI_BUDGET): AiStep[] {
  if (d.winner !== null) throw new Error("o duelo já acabou");
  if (d.turn !== team) throw new Error(`não é a vez do time ${team}`);
  const steps: AiStep[] = [];
  let state = d;
  const send = (cmd: DuelCommand): boolean => {
    let step: DuelStep;
    try {
      step = duelCommand(state, team, cmd);
    } catch {
      return false;
    }
    steps.push({ ...step, cmd });
    state = step.state;
    return true;
  };
  const ongoing = () => state.winner === null && state.turn === team && state.active !== null;

  let plan: Plan | null = null;
  if (!state.active) {
    const choice = chooseActivation(state, team, budget);
    if (!choice) {
      send({ type: "pass" });
      return steps;
    }
    send({ type: "activate", unitId: choice.unitId });
    plan = choice.plan;
  }
  // O plano feito na escolha; depois dele (ou se o motor recusou um passo), planeja de novo enquanto
  // o herói ainda puder agir ou andar.
  for (let guard = 0; guard < 16 && ongoing(); guard++) {
    if (!plan) {
      if (!canStillPlay(state)) break;
      plan = planActive(light(state), team, mayTransform(state), budget);
      if (plan.cmds.length === 0) break;
    }
    let ok = true;
    for (const cmd of plan.cmds) {
      if (!ongoing()) break;
      if (!send(toViewCommand(state, team, cmd))) {
        ok = false;
        break;
      }
    }
    // Planeja de novo só se o motor recusou um passo, ou se depois de agir sobrou movimento (Galope do
    // Sagitário...) ou a ação voltou (Caçada do Órion). Só andar já considerou todas as casas.
    const replan = !ok || (plan.cmds.some((c) => c.type === "skill") && canStillPlay(state));
    plan = null;
    if (!replan) break;
  }
  if (ongoing()) send({ type: "finish" });
  if (steps.length === 0) throw new Error("a IA não tem o que jogar");
  return steps;
}
