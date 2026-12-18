import { DUEL_ROUNDS, ECLIPSE_START } from "../../data/pvp";
import { DIRS, type Pos } from "../types";
import { skillTargets } from "../battle/battle";
import { add, alive, cells, inBounds, manhattan, teamOf, unitAt } from "../battle/grid";
import { hasFlag, LOSE_ACTION_FLAG } from "../battle/status";
import type { BattleState, Unit } from "../battle/types";
import { eclipseAt } from "../pvp/duel";
import type { DuelState, DuelTeam } from "../pvp/types";

/*
 * Nota de um estado da luta para um time (quanto maior, melhor para ele). É o que a IA de herói usa
 * para comparar as jogadas de uma ativação: ela simula cada uma com `applyCommand` (prévia exata) e
 * fica com a de nota maior. Tudo puro e determinístico; os únicos caches são de funções puras.
 *
 * A nota soma, para cada herói de pé (positivo no time, negativo no adversário):
 * - vida + escudo e um bônus por estar de pé (derrubar vale muito mais que ferir);
 * - estados (veneno pelas rodadas que faltam, atordoado, marcado, enfraquecido, preso, provocado,
 *   camuflado) e a carga da ultimate (vale menos perto do fim, quando não dá mais para usar);
 * - o Eclipse: quem termina a rodada numa casa tomada leva o dano (quem ainda vai ativar pode sair);
 * - posição: a ameaça que cada herói sofre dos adversários que o alcançam na próxima ativação deles
 *   (zona = casas alcançáveis andando + o alcance da habilidade, sondado por herói) e a que ele faz.
 */

/** Pesos da nota. Num lugar só, para o ajuste. */
export const AI_WEIGHTS = {
  /** Todos os adversários no chão (ou todos os nossos). */
  win: 1000,
  /** Estar de pé: base + por ponto de ataque (derrubar quem bate forte vale mais). */
  aliveBase: 8,
  aliveAtk: 2,
  shield: 0.8,
  /** Por ponto de carga da ultimate, e o extra de tê-la pronta. */
  charge: 0.6,
  ultReady: 1,
  /** Por rodada de veneno que ainda vai doer. */
  poison: 1.6,
  /** Atordoado (perde a próxima ação): base + o ataque perdido. */
  stunned: 2,
  marked: 0.8,
  weak: 0.8,
  rooted: 0.4,
  taunted: 0.6,
  hidden: 1,
  /** Fração do dano do Eclipse que conta para quem ainda pode sair da casa. */
  eclipseFree: 0.3,
  /** Casa que o Eclipse toma na rodada seguinte (vai ter de sair). */
  eclipseNext: 0.15,
  /** Ameaça sofrida (por ponto de dano de quem alcança) e feita. */
  threat: 0.3,
  offense: 0.15,
  /** Por casa de distância do adversário mais perto, para quem não alcança ninguém. */
  approach: 0.12,
  /** Nas duas últimas rodadas, a diferença de HP médio em % (o desempate da rodada 12). */
  percent: 25,
  /**
   * O que a nota não mede direto, num valor aproximado para o time de quem criou: um efeito de casa
   * (Breu, Névoa, Fonte, Tela, Eixo; mais com `power`), uma peça invocada (o bloco do Escultor) e
   * cada acúmulo (`stacks`: Trabalhos do Hércules, Cabeças da Hidra, Foco do Telescópio).
   */
  field: 1,
  summon: 1,
  stack: 0.3,
};

/** O que a nota precisa saber do duelo além da luta. */
export interface EvalCtx {
  team: DuelTeam;
  round: number;
  /** Heróis (peça principal) que não andam mais antes do fim da rodada (o Eclipse fere no fim dela). */
  locked: Set<string>;
  /**
   * Heróis (peça principal) que agem antes da próxima vez do time: os que ele ainda ativa nesta vez e
   * todos os do outro time (que joga em seguida).
   */
  toAct: Set<string>;
  /** Casas tomadas pelo Eclipse agora (máscara y·w + x) e o dano no fim da rodada. */
  eclipse: Uint8Array;
  eclipsePower: number;
  /** Casas que o Eclipse toma a mais na rodada seguinte (máscara; vazia se nenhuma). */
  eclipseNext: Uint8Array | null;
  /** O tabuleiro (tamanho e destroços), que entra na chave das zonas de ameaça. */
  board: string;
}

/** A peça principal de um herói (o Castor, para o Pólux). */
export const leadIdOf = (u: Unit): string => (u.twin && u.id.endsWith(":polux") ? u.twin : u.id);

/**
 * O contexto da nota para o time `team` no duelo `d`. `active`: o herói em ativação (por padrão, o
 * do duelo); a IA passa o candidato quando prevê uma ativação sem fazê-la.
 */
export function evalContext(d: DuelState, team: DuelTeam, active: string | null = d.active): EvalCtx {
  const s = d.battle;
  const mover = d.turn;
  // Ações que sobram ao time da vez depois do herói ativo (o candidato ainda não gastou a dele).
  const after = active && active !== d.active ? d.actions - 1 : d.actions;
  // Quem joga em segundo fecha a rodada: depois da vez dele, o Eclipse fere sem ninguém andar.
  const closesRound = mover !== d.first;
  const locked = new Set<string>();
  const toAct = new Set<string>();
  for (const u of s.units) {
    if (u.side !== "hero" || !alive(u) || leadIdOf(u) !== u.id) continue;
    if (teamOf(u) === mover) {
      const done = d.used.includes(u.id) || u.id === active;
      if (done || after <= 0) locked.add(u.id);
      else toAct.add(u.id);
    } else {
      toAct.add(u.id);
      if (closesRound) locked.add(u.id);
    }
  }
  const field = (s.fields ?? []).find((f) => f.kind === "eclipse");
  const eclipse = new Uint8Array(s.w * s.h);
  for (const c of field?.cells ?? []) eclipse[c.y * s.w + c.x] = 1;
  let eclipseNext: Uint8Array | null = null;
  if (d.round + 1 >= ECLIPSE_START && d.round < DUEL_ROUNDS) {
    eclipseNext = new Uint8Array(s.w * s.h);
    for (const c of eclipseAt(s, d.round + 1).cells) if (!eclipse[c.y * s.w + c.x]) eclipseNext[c.y * s.w + c.x] = 1;
  }
  const board = `${s.w}x${s.h}:${(s.walls ?? []).map((p) => `${p.x},${p.y}`).join(";")}`;
  return { team, round: d.round, locked, toAct, eclipse, eclipsePower: field?.power ?? 0, eclipseNext, board };
}

// ------------------------------------------------------------------ alcance (sondado)

/** Casas relativas (dx, dy) de onde a habilidade de um herói alcança um adversário, sem andar. */
const OFFSETS = new Map<string, { skill: Pos[]; ult: Pos[] }>();
const PROBE = 15;
const PROBE_C = 7;

function probeUnit(id: string, kind: string, x: number, y: number, team: 0 | 1, awakening: number): Unit {
  return {
    id,
    side: "hero",
    kind,
    x,
    y,
    size: 1,
    hp: 30,
    maxHp: 30,
    atk: 3,
    move: 3,
    armor: 0,
    shield: 0,
    mp: 0,
    acted: false,
    ult: 9,
    ultCost: 1,
    poison: 0,
    immovable: false,
    phase: 1,
    cycle: 0,
    awakening,
    level: 1,
    facing: team === 1 ? 2 : 0,
    team,
  };
}

/**
 * Sonda o alcance da habilidade (e da ultimate) de um tipo de herói: num tabuleiro vazio, o herói no
 * meio e um adversário em cada casa à volta; alcança se o adversário é alvo, ou se a mira cai numa
 * casa vazia colada nele (saltos, áreas). Aproximado de propósito (ignora quem fica no caminho), e
 * calculado uma vez por tipo e Despertar.
 */
export function attackOffsets(kind: string, awakening: number): { skill: Pos[]; ult: Pos[] } {
  const k = `${kind}:${awakening}`;
  const hit = OFFSETS.get(k);
  if (hit) return hit;
  const out = { skill: [] as Pos[], ult: [] as Pos[] };
  for (let dy = -PROBE_C; dy <= PROBE_C; dy++)
    for (let dx = -PROBE_C; dx <= PROBE_C; dx++) {
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist === 0 || dist > PROBE_C) continue;
      const me = probeUnit("sonda:a", kind, PROBE_C, PROBE_C, 0, awakening);
      const foe = probeUnit("sonda:b", "lince", PROBE_C + dx, PROBE_C + dy, 1, 0);
      const s: BattleState = {
        w: PROBE,
        h: PROBE,
        turn: 1,
        turnGoal: DUEL_ROUNDS,
        phase: "player",
        units: [me, foe],
        intents: [],
        rng: [1, 2, 3, 4],
        nextId: 1,
        huntUsed: false,
        enemyCursor: 0,
        pvp: { active: me.id },
      };
      for (const slot of ["skill", "ult"] as const) {
        let targets: Pos[] = [];
        try {
          targets = skillTargets(s, me.id, slot);
        } catch {
          targets = [];
        }
        const reaches = targets.some((t) => (t.x === foe.x && t.y === foe.y) || (manhattan(t, foe) === 1 && !(t.x === me.x && t.y === me.y) && !unitAt(s, t)));
        if (reaches) out[slot].push({ x: dx, y: dy });
      }
    }
  // Sem nada sondado (habilidade que pede outra condição): vale o golpe colado.
  if (out.skill.length === 0) out.skill = DIRS.map((d) => add({ x: 0, y: 0 }, d));
  OFFSETS.set(k, out);
  return out;
}

/**
 * Zonas já calculadas. Uma zona só depende do tabuleiro, do tipo do herói, da casa, do movimento e da
 * ultimate pronta: é função pura, e o cache vale entre decisões (com teto, para não crescer sem fim).
 */
const ZONES = new Map<string, Uint8Array>();
const ZONES_MAX = 20_000;

/** Casas que o herói alcança na próxima ativação (andar + habilidade), como máscara do tabuleiro. */
function zoneOf(s: BattleState, u: Unit, ctx: EvalCtx): Uint8Array {
  const ready = u.ultCost > 0 && u.ult >= u.ultCost;
  const move = (u.rooted ?? 0) > 0 ? 0 : u.move;
  const k = `${ctx.board}|${u.kind}:${u.awakening ?? 0}:${u.x},${u.y}:${move}:${ready ? 1 : 0}`;
  const hit = ZONES.get(k);
  if (hit) return hit;
  if (ZONES.size >= ZONES_MAX) ZONES.clear();
  const zone = new Uint8Array(s.w * s.h);
  const off = attackOffsets(u.kind, u.awakening ?? 0);
  const offsets = ready ? [...off.skill, ...off.ult] : off.skill;
  // Andar, ignorando as outras peças (aproximação: a ameaça não depende de quem está no caminho).
  const seen = new Uint8Array(s.w * s.h);
  const start = { x: u.x, y: u.y };
  let frontier = [start];
  seen[start.y * s.w + start.x] = 1;
  const reach: Pos[] = [start];
  for (let step = 0; step < move; step++) {
    const next: Pos[] = [];
    for (const p of frontier)
      for (const dir of DIRS) {
        const n = add(p, dir);
        if (!inBounds(s, n) || seen[n.y * s.w + n.x]) continue;
        seen[n.y * s.w + n.x] = 1;
        next.push(n);
        reach.push(n);
      }
    frontier = next;
  }
  for (const p of reach)
    for (const o of offsets) {
      const c = { x: p.x + o.x, y: p.y + o.y };
      if (c.x >= 0 && c.y >= 0 && c.x < s.w && c.y < s.h) zone[c.y * s.w + c.x] = 1;
    }
  ZONES.set(k, zone);
  return zone;
}

// ------------------------------------------------------------------ nota

/** Dano que o herói tira numa ação (o ataque, com o veneno e o Enfraquecido). */
const punch = (u: Unit) => Math.max(1, u.atk - (u.poison > 0 ? 1 : 0) - ((u.weak ?? 0) > 0 ? 1 : 0));

/** Um herói de pé na nota: a peça principal, as casas das peças (índices) e a zona (preguiçosa). */
interface Hero {
  u: Unit;
  own: boolean;
  pieces: Unit[];
  at: number[];
  zone: Uint8Array | null;
}

/** A zona de um herói: a união das zonas das peças. */
function heroZone(s: BattleState, h: Hero, ctx: EvalCtx): Uint8Array {
  if (h.zone) return h.zone;
  if (h.pieces.length === 1) return (h.zone = zoneOf(s, h.pieces[0]!, ctx));
  const out = new Uint8Array(s.w * s.h);
  for (const p of h.pieces) {
    const z = zoneOf(s, p, ctx);
    for (let i = 0; i < z.length; i++) if (z[i]) out[i] = 1;
  }
  return (h.zone = out);
}

const touches = (zone: Uint8Array, at: number[]) => at.some((c) => zone[c] === 1);

/** Menor distância (Manhattan) entre as casas de dois heróis. */
function gap(a: Hero, b: Hero, w: number): number {
  let best = Infinity;
  for (const i of a.at)
    for (const j of b.at) {
      const d = Math.abs((i % w) - (j % w)) + Math.abs(Math.floor(i / w) - Math.floor(j / w));
      if (d < best) best = d;
    }
  return best;
}

/** A nota do estado `s` (absoluto) para o time `ctx.team`. */
export function evaluate(s: BattleState, ctx: EvalCtx): number {
  const W = AI_WEIGHTS;
  const w = s.w;
  // Os heróis de pé, com as peças (os Gêmeos são duas).
  const byLead = new Map<string, Hero>();
  for (const u of s.units) {
    if (u.side !== "hero" || !alive(u)) continue;
    const id = leadIdOf(u);
    let h = byLead.get(id);
    if (!h) {
      const lead = id === u.id ? u : (s.units.find((o) => o.id === id) ?? u);
      h = { u: lead, own: teamOf(lead) === ctx.team, pieces: [], at: [], zone: null };
      byLead.set(id, h);
    }
    h.pieces.push(u);
    for (const c of cells(u)) h.at.push(c.y * w + c.x);
  }
  const living = [...byLead.values()].filter((h) => alive(h.u));
  const roundsLeft = Math.max(0, DUEL_ROUNDS - ctx.round);
  const chargeFactor = ctx.round >= DUEL_ROUNDS ? 0.2 : Math.min(1, (roundsLeft + 1) / 4);
  let score = 0;
  let mine = 0;
  let theirs = 0;
  let pctMine = 0;
  let pctTheirs = 0;

  for (const h of living) {
    const u = h.u;
    if (h.own) {
      mine++;
      pctMine += Math.max(0, u.hp) / u.maxHp;
    } else {
      theirs++;
      pctTheirs += Math.max(0, u.hp) / u.maxHp;
    }
    const base = W.aliveBase + W.aliveAtk * u.atk;
    let v = base + u.hp + W.shield * Math.min(u.shield, 10);
    // Estados (ruins para o dono, salvo a camuflagem).
    if (u.poison > 0) v -= W.poison * Math.min(u.poison, roundsLeft + 1);
    // Atordoado, ou sem a ação da próxima vez (Cruzeiro do Sul).
    const idle = u.stunned === 2 || hasFlag(u, LOSE_ACTION_FLAG);
    if (idle) v -= W.stunned + u.atk;
    if ((u.marked ?? 0) > 0) v -= W.marked;
    if ((u.weak ?? 0) > 0) v -= W.weak;
    if ((u.rooted ?? 0) > 0) v -= W.rooted;
    if (u.taunted) v -= W.taunted;
    if (u.hidden) v += W.hidden;
    if (u.stacks) v += W.stack * u.stacks;
    if (u.ultCost > 0) v += (W.charge * Math.min(u.ult, u.ultCost) + (u.ult >= u.ultCost ? W.ultReady : 0)) * chargeFactor;
    // O Eclipse no fim da rodada.
    if (ctx.eclipsePower > 0 && touches(ctx.eclipse, h.at)) {
      const locked = ctx.locked.has(u.id);
      v -= locked ? ctx.eclipsePower : ctx.eclipsePower * W.eclipseFree;
      if (locked && ctx.eclipsePower >= u.hp + u.shield) v -= base;
    }
    if (ctx.eclipseNext && touches(ctx.eclipseNext, h.at)) v -= W.eclipseNext * (ctx.eclipsePower + 1);
    score += h.own ? v : -v;
  }

  // Efeitos de casa e peças invocadas, para o time de quem os criou.
  const ownerSign = (id: string | undefined): number => {
    const o = id ? s.units.find((x) => x.id === id) : undefined;
    if (!o || o.side !== "hero") return 0;
    return teamOf(o) === ctx.team ? 1 : -1;
  };
  for (const f of s.fields ?? []) if (f.kind !== "eclipse" && f.turns > 0) score += ownerSign(f.owner) * W.field * (1 + (f.power ?? 0) / 3);
  for (const u of s.units) if (u.side === "neutral" && alive(u)) score += ownerSign(u.owner) * W.summon;

  if (theirs === 0 && mine > 0) return score + W.win;
  if (mine === 0 && theirs > 0) return score - W.win;
  if (mine === 0 && theirs === 0) return score;

  // Posição: quem alcança quem na próxima ativação.
  for (const target of living) {
    let incoming = 0;
    let nearest = Infinity;
    let reaches = false;
    for (const from of living) {
      if (from.own === target.own) continue;
      if (target.own) {
        nearest = Math.min(nearest, gap(target, from, w));
        if (!reaches && touches(heroZone(s, target, ctx), from.at)) reaches = true;
      }
      if (from.u.stunned === 2 || hasFlag(from.u, LOSE_ACTION_FLAG) || !touches(heroZone(s, from, ctx), target.at)) continue;
      const ready = from.u.ultCost > 0 && from.u.ult >= from.u.ultCost ? 1.5 : 1;
      incoming += punch(from.u) * ready * (ctx.toAct.has(from.u.id) ? 1 : 0.6);
    }
    // Ameaça sofrida pelos nossos, feita nos deles.
    score += target.own ? -W.threat * incoming : W.offense * incoming;
    // Quem não alcança ninguém deve chegar perto.
    if (target.own && !reaches && Number.isFinite(nearest)) score -= W.approach * nearest;
  }

  // Fim chegando: vale o desempate por HP médio em %.
  if (ctx.round >= DUEL_ROUNDS - 1) score += W.percent * (pctMine / mine - pctTheirs / theirs);
  return score;
}
