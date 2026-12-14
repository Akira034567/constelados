import { DIRS, type Dir, type Pos } from "../types";
import { addShield, applyPoison, damage, heal, makeBlock, moveAlong, push, swap, teleport, type Ctx } from "./effects";
import { add, alive, alliesOf, byId, cells, dirTo, foesOf, inBounds, isAdjacent, isFoe, line, manhattan, neighbors, opposite, same, swapPlan, unitAt } from "./grid";
import {
  adjacentEnemyCells,
  allyAt,
  alliesWithin,
  attackFx,
  cellsWithin,
  distance,
  dirOf,
  enemyAt,
  enemiesWithin,
  firstInLine,
  freeCell,
  healBonus,
  healOne,
  here,
  melee,
  perpendicular,
  pickDir,
  selfCast,
  shot,
  shotLine,
  squareFits,
  squareFrom,
  stuck,
  taunt,
  type Kit,
  type SkillLogic,
} from "./skillkit";
import { addField, canDisplace, cleanse, isMarked, isRooted, mark, setFlag, stun, weaken } from "./status";
import type { BattleState, Unit } from "./types";

/** ★4 Gigante: habilidade + passiva condicional (as passivas ficam em `passives.ts`). */

const notMoved = (u: Unit) => ((u.walked ?? 0) === 0 ? 1 : 0);
const adjacentAllies = (s: BattleState, u: Unit) => alliesOf(s, u).filter((h) => h !== u && isAdjacent(h, u));
const adjacentEnemies = (s: BattleState, u: Unit) => foesOf(s, u).filter((e) => isAdjacent(e, u));

/** Casa de cada direção logo depois da pegada da unidade (para escolher um sentido). */
function sideCells(s: BattleState, u: Unit): { d: Dir; p: Pos }[] {
  const own = cells(u);
  const out: { d: Dir; p: Pos }[] = [];
  for (const d of DIRS) {
    const edge = own.find((c) => !own.some((o) => same(o, add(c, d))));
    const p = edge && add(edge, d);
    if (p && inBounds(s, p)) out.push({ d, p });
  }
  return out;
}

/** Duas escolhas: uma unidade e um sentido (uma casa colada nela). */
function unitThenDir(opts: {
  style: SkillLogic["style"];
  units: (s: BattleState, u: Unit) => Unit[];
  dirs?: (s: BattleState, u: Unit, target: Unit) => Dir[];
  resolve: (ctx: Ctx, u: Unit, target: Unit, d: Dir) => void;
}): SkillLogic {
  const options = (s: BattleState, u: Unit, target: Unit) => {
    const allowed = opts.dirs?.(s, u, target);
    return sideCells(s, target).filter((e) => !allowed || allowed.includes(e.d));
  };
  return {
    steps: 2,
    aim: "cell",
    style: opts.style,
    targets(s, u, picks) {
      if (picks.length === 0) return opts.units(s, u).filter((t) => options(s, u, t).length > 0).map(here);
      const target = unitAt(s, picks[0]!);
      return target ? options(s, u, target).map((e) => e.p) : [];
    },
    resolve(ctx, u, [first, second]) {
      const target = unitAt(ctx.s, first!);
      if (!target) return;
      const entry = options(ctx.s, u, target).find((e) => same(e.p, second!));
      if (!entry) return;
      attackFx(ctx, u, first!, opts.style);
      opts.resolve(ctx, u, target, entry.d);
    },
  };
}

/** Ganha escudo e empurra 1 casa um inimigo colado (Rabo de Pedra, Casco). */
const shieldBash = (amount: number): SkillLogic =>
  melee({
    after(ctx, u, target, d) {
      addShield(ctx, u, amount);
      push(ctx, target, d, { source: u });
    },
  });

/** Troca de lugar com um aliado e cura (Resgate, Dança). */
function rescue(range: number, after: (ctx: Ctx, u: Unit, ally: Unit) => void): SkillLogic {
  return {
    steps: 1,
    aim: "cell",
    style: "magic",
    targets: (s, u) => (stuck(u) ? [] : alliesWithin(s, u, range).filter((a) => canDisplace(s, a, { swap: true }) && !!swapPlan(s, u, a)).map(here)),
    resolve(ctx, u, [pick]) {
      const ally = allyAt(ctx.s, pick!, u);
      if (!ally) return;
      attackFx(ctx, u, pick!, "magic");
      swap(ctx, u, ally);
      after(ctx, u, ally);
    },
  };
}

// ------------------------------------------------------------------ habilidades com regra própria

/** Oferenda (Altar): perde 2 de HP e cura 4 um aliado a até 3 casas. */
const altar: SkillLogic = {
  ...healOne({ range: 3, amount: 4 }),
  targets: (s, u) => (u.hp > 2 ? alliesWithin(s, u, 3).map(here) : []),
  resolve(ctx, u, [pick]) {
    const ally = allyAt(ctx.s, pick!, u);
    if (!ally) return;
    attackFx(ctx, u, pick!, "magic");
    damage(ctx, u, 2, { via: "pure" });
    heal(ctx, ally, 4 + healBonus(u), { source: u });
  },
};

/** Empurra 1 casa, para longe, todos os inimigos colados. */
function pushAdjacent(ctx: Ctx, u: Unit): void {
  const around = DIRS.map((d) => ({ d, e: enemyAt(ctx.s, add(u, d), u) })).filter((x): x is { d: Dir; e: Unit } => !!x.e);
  for (const { d, e } of around) push(ctx, e, d, { source: u });
}

/** Rumo (Bússola): vira um inimigo a até 3 casas; a intenção vira junto. */
const bussola = unitThenDir({
  style: "magic",
  units: (s, u) => enemiesWithin(s, u, 3),
  resolve(ctx, u, target, d) {
    target.facing = d;
    const intent = ctx.s.intents.find((i) => i.unitId === target.id);
    if (intent) intent.dir = d;
    // Agulha: se acertar outro inimigo, +1. No duelo não há intenção a desviar: só a vira.
    if (!ctx.s.pvp) setFlag(target, "agulha");
    ctx.events.push({ t: "taunt", id: target.id, by: u.id });
  },
});

/** Língua (Camaleão): puxa 2 casas um inimigo a até 3 casas em linha. */
const camaleao: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "magic",
  targets: (s, u) =>
    DIRS.map((d) => firstInLine(s, u, d, 3))
      .filter((hit) => hit && isFoe(hit.unit, u) && manhattan(hit.at, here(u)) >= 2)
      .map((hit) => hit!.at),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const d = pickDir(u, pick!);
    attackFx(ctx, u, pick!, "magic", true);
    for (let i = 0; i < 2 && !isAdjacent(target, u); i++) if (push(ctx, target, opposite(d), { source: u }).moved === 0) break;
  },
};

/** Três Cabeças (Cérbero): a casa da frente e as duas dos lados. */
const cerbero: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u) =>
    DIRS.filter((d) => [d, ...perpendicular(d)].some((k) => enemyAt(s, add(u, k), u)))
      .map((d) => add(u, d))
      .filter((p) => inBounds(s, p)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    attackFx(ctx, u, pick!, "melee");
    const hit = [d, ...perpendicular(d)].map((k) => enemyAt(ctx.s, add(u, k), u)).filter((e): e is Unit => !!e);
    for (const e of [...new Set(hit)]) damage(ctx, e, u.atk, { source: u });
  },
};

/** Biga (Cocheiro): anda até 3 casas em linha e golpeia o inimigo ao lado de onde parar. */
function chariotStops(s: BattleState, u: Unit): Pos[][] {
  const out: Pos[][] = [[here(u)]];
  if (stuck(u)) return out;
  for (const d of DIRS) {
    const path = [here(u)];
    for (const p of line(s, here(u), d, 3)) {
      if (unitAt(s, p)) break;
      path.push(p);
      out.push([...path]);
    }
  }
  return out;
}
const enemiesNextTo = (s: BattleState, u: Unit, p: Pos, except?: Unit) =>
  DIRS.map((d) => add(p, d)).filter((c) => {
    const e = enemyAt(s, c, u);
    return !!e && e !== except;
  });
const cocheiro: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "melee",
  targets(s, u, picks) {
    if (picks.length === 0) return chariotStops(s, u).map((path) => path[path.length - 1]!).filter((p) => enemiesNextTo(s, u, p).length > 0);
    return enemiesNextTo(s, u, picks[0]!);
  },
  resolve(ctx, u, [stop, pick]) {
    const path = chariotStops(ctx.s, u).find((p) => same(p[p.length - 1]!, stop!));
    if (path && path.length > 1) moveAlong(ctx, u, path);
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "melee");
    damage(ctx, target, u.atk, { source: u });
  },
};

/** As 8 casas em volta, no sentido horário (y cresce para baixo). */
const RING: Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
];

/** Volta (Compasso): gira um inimigo colado para a próxima casa ao redor, no sentido horário. */
const compasso: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "magic",
  targets: (s, u) => adjacentEnemyCells(s, u).filter((p) => canDisplace(s, enemyAt(s, p, u)!, { swap: true })),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "magic");
    const i = RING.findIndex((r) => r.x === pick!.x - u.x && r.y === pick!.y - u.y);
    const next = RING[(i + 1) % RING.length]!;
    const to = { x: u.x + next.x, y: u.y + next.y };
    const blocker = inBounds(ctx.s, to) ? unitAt(ctx.s, to) : undefined;
    if (!inBounds(ctx.s, to) || blocker) {
      // Bate: colisão para os dois, como num empurrão.
      ctx.events.push({ t: "bump", id: target.id, dir: dirOf(pick!, to) });
      damage(ctx, target, 1, { source: u, via: "collision" });
      if (blocker) damage(ctx, blocker, 1, { source: u, via: "collision" });
      return;
    }
    const from = here(target);
    target.x = to.x;
    target.y = to.y;
    ctx.events.push({ t: "push", id: target.id, from, to });
  },
};

/** Escama Reluzente (Dourado): tiro em linha que ricocheteia na borda uma vez (vira 90°). */
function glintPaths(s: BattleState, u: Unit): Pos[][] {
  const out: Pos[][] = [];
  for (const d of DIRS) {
    const ray = shotLine(s, here(u), d);
    const blockedAt = ray.findIndex((p) => unitAt(s, p));
    if (blockedAt >= 0) {
      out.push(ray.slice(0, blockedAt + 1));
      continue;
    }
    const corner = ray[ray.length - 1];
    if (!corner || inBounds(s, add(corner, d))) continue;
    // Chegou à borda sem acertar ninguém: ricocheteia para os dois lados.
    for (const k of perpendicular(d)) {
      const bounce = shotLine(s, corner, k);
      const hitAt = bounce.findIndex((p) => unitAt(s, p));
      if (hitAt >= 0) out.push([...ray, ...bounce.slice(0, hitAt + 1)]);
    }
  }
  return out.filter((path) => enemyAt(s, path[path.length - 1]!, u));
}
const dourado: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => glintPaths(s, u).map((p) => p[p.length - 1]!),
  resolve(ctx, u, [pick]) {
    const path = glintPaths(ctx.s, u).find((p) => same(p[p.length - 1]!, pick!));
    const target = enemyAt(ctx.s, pick!, u);
    if (!path || !target) return;
    ctx.events.push({ t: "attack", id: u.id, to: path[0]!, style: "shot" });
    const corner = path.find((p, i) => i > 0 && dirTo(path[i - 1]!, p) !== dirTo(here(u), path[0]!)) ?? pick!;
    ctx.events.push({ t: "beam", from: here(u), to: corner, style: "shot" });
    if (!same(corner, pick!)) ctx.events.push({ t: "beam", from: corner, to: pick!, style: "shot" });
    damage(ctx, target, u.atk, { source: u, via: "ranged" });
  },
};

/** Correnteza (Erídano): leva 2 casas uma unidade a até 3 casas. */
const eridano = unitThenDir({
  style: "magic",
  units: (s, u) => s.units.filter((o) => alive(o) && o !== u && distance(o, here(u)) <= 3 && canDisplace(s, o)),
  resolve(ctx, u, target, d) {
    // Achernar: inimigo empurrado contra a borda leva +1.
    push(ctx, target, d, { source: u, steps: 2, edgeBonus: isFoe(target, u) ? 1 : 0 });
  },
});

/** Molde (Escultor): ergue um bloco de pedra numa casa vazia colada. */
const escultor: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) => DIRS.map((d) => add(u, d)).filter((p) => freeCell(s, p)),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "gold");
    const block = makeBlock(ctx.s, pick!, u);
    ctx.s.units.push(block);
    ctx.events.push({ t: "summon", id: block.id, at: pick! });
  },
};

/** Ângulo Reto (Esquadro): empurra um inimigo colado 1 casa para o lado (a 90° do golpe). */
const esquadro = unitThenDir({
  style: "melee",
  units: (s, u) => adjacentEnemies(s, u),
  dirs: (_s, u, target) => perpendicular(dirOf(here(u), here(target))),
  resolve(ctx, u, target, d) {
    // Nível: quem bate fica atordoado.
    if (push(ctx, target, d, { source: u }).hit) stun(ctx, target);
  },
});

/** Brasa (Fornalha): 2 no alvo e 1 nos vizinhos. Calor: sem andar, +1. */
const fornalha: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => enemiesWithin(s, u, 3).flatMap((e) => cells(e).filter((c) => manhattan(c, here(u)) <= 3)),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot", true);
    damage(ctx, target, 2 + notMoved(u), { source: u, via: "ranged" });
    for (const e of foesOf(ctx.s, u)) if (e !== target && cells(e).some((c) => manhattan(c, pick!) === 1)) damage(ctx, e, 1, { source: u, via: "ranged" });
  },
};

/** Vista do Alto (Girafa): qualquer inimigo em linha a até 3 casas, mesmo atrás de outras unidades. */
const girafa: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => DIRS.flatMap((d) => shotLine(s, here(u), d, 3).filter((p) => enemyAt(s, p, u))),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot", true);
    damage(ctx, target, u.atk + notMoved(u), { source: u, via: "ranged" });
  },
};

/** Vácuo (Máquina Pneumática): as unidades vizinhas de uma casa vazia são puxadas para lá. */
const maquina: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => cellsWithin(s, u, 3).filter((p) => !unitAt(s, p) && DIRS.some((d) => inBounds(s, add(p, d)) && unitAt(s, add(p, d)))),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "magic");
    const pulled = DIRS.map((d) => ({ d, unit: inBounds(ctx.s, add(pick!, d)) ? unitAt(ctx.s, add(pick!, d)) : undefined })).filter(
      (x): x is { d: Dir; unit: Unit } => !!x.unit,
    );
    // Pressão: inimigo puxado que bate leva +1.
    for (const { d, unit } of pulled) push(ctx, unit, opposite(d), { source: u, bonus: isFoe(unit, u) ? 1 : 0 });
  },
};

/** Névoa (Nuvens de Magalhães): área 2×2 a até 3 casas (Satélites: 4). */
const nuvensRange = (s: BattleState, u: Unit) => (alliesOf(s, u).some((h) => h.kind === "tucano" || h.kind === "dourado") ? 4 : 3);
const nuvens: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => cellsWithin(s, u, nuvensRange(s, u)).filter((p) => squareFits(s, u, p)),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "magic");
    addField(ctx, { kind: "nevoa", cells: squareFrom(u, pick!), owner: u.id, turns: 1 });
  },
};

/** Navegação (Oitante): um aliado a até 3 casas anda 2 casas na direção escolhida, de graça. */
const oitante = unitThenDir({
  style: "magic",
  units: (s, u) => alliesWithin(s, u, 3).filter((a) => !isRooted(a) && canDisplace(s, a) && !a.body?.length),
  dirs: (s, _u, ally) => DIRS.filter((d) => freeCell(s, add(ally, d))),
  resolve(ctx, _u, ally, d) {
    const path = [here(ally)];
    for (const p of line(ctx.s, here(ally), d, 2)) {
      if (unitAt(ctx.s, p)) break;
      path.push(p);
    }
    moveAlong(ctx, ally, path, { carried: true });
  },
});

/** Bolha (Peixe Austral): tiro que empurra. Fomalhaut (com Aquário): atravessa o primeiro alvo. */
const peixeAustral: SkillLogic = {
  ...shot({ range: Infinity }),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const d = pickDir(u, pick!);
    const ray = shotLine(ctx.s, here(u), d);
    const pierce = alliesOf(ctx.s, u).some((h) => h.kind === "aquario");
    const behind = pierce ? ray.slice(ray.findIndex((p) => same(p, pick!)) + 1).map((p) => unitAt(ctx.s, p)).find((o) => o && o !== target) : undefined;
    const hit = [target, ...(behind && isFoe(behind, u) ? [behind] : [])];
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "shot" });
    ctx.events.push({ t: "beam", from: here(u), to: here(hit[hit.length - 1]!), style: "shot" });
    for (const e of hit) damage(ctx, e, u.atk, { source: u, via: "ranged" });
    // O de trás primeiro, para a fila andar junta.
    for (const e of [...hit].reverse()) push(ctx, e, d, { source: u });
  },
};

/** Voo Raso (Peixe Voador): salta por cima de uma unidade em linha e golpeia o que estiver logo depois. */
const peixeVoador: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u) => (stuck(u) ? [] : DIRS.filter((d) => unitAt(s, add(u, d)) && freeCell(s, add(u, d, 2))).map((d) => add(u, d, 2))),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    teleport(ctx, u, pick!);
    u.facing = d;
    const after = add(pick!, d);
    const target = inBounds(ctx.s, after) ? enemyAt(ctx.s, after, u) : undefined;
    if (!target) return;
    attackFx(ctx, u, after, "melee");
    damage(ctx, target, u.atk, { source: u });
  },
};

/** Tela (Pintor): pinta uma casa vazia a até 3 casas. Paleta: a tela também causa 2. */
const pintor: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => cellsWithin(s, u, 3).filter((p) => !unitAt(s, p)),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "magic");
    addField(ctx, { kind: "tela", cells: [pick!], owner: u.id, turns: 99, power: 2 });
  },
};

/** Arpão (Popa): acerta o primeiro inimigo em linha (até 4 casas) e o puxa 1 casa. */
const popa = shot({
  range: 4,
  after(ctx, u, target, d) {
    if (alive(target) && !isAdjacent(target, u)) push(ctx, target, opposite(d), { source: u });
  },
});

/** Quadrântidas (Quadrante Mural): 1 de dano em até 3 casas a até 4. Parede: na borda, +1. */
const onEdge = (s: BattleState, u: Unit) => u.x === 0 || u.y === 0 || u.x === s.w - 1 || u.y === s.h - 1;
const quadrante: SkillLogic = {
  steps: 3,
  aim: "cell",
  style: "gold",
  targets: (s, u) => enemiesWithin(s, u, 4).flatMap((e) => cells(e).filter((c) => manhattan(c, here(u)) <= 4)),
  resolve(ctx, u, picks) {
    const amount = 1 + (onEdge(ctx.s, u) ? 1 : 0);
    const done = new Set<Unit>();
    for (const pick of picks) {
      const target = enemyAt(ctx.s, pick, u);
      if (!target || done.has(target)) continue;
      done.add(target);
      ctx.events.push({ t: "beam", from: here(u), to: pick, style: "gold" });
      damage(ctx, target, amount, { source: u, via: "ranged" });
    }
  },
};

/**
 * Atraso (Relógio): um inimigo a até 3 casas ataca por último. Pêndulo: causa −1. No duelo, o herói
 * adversário só pode ativar por último no time dele nesta rodada (marca `atraso@<rodada>`).
 */
const relogio: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => enemiesWithin(s, u, 3).filter((e) => !!s.pvp || s.intents.some((i) => i.unitId === e.id)).flatMap(cells),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "magic");
    const intent = ctx.s.intents.find((i) => i.unitId === target.id);
    if (intent) ctx.s.intents = [...ctx.s.intents.filter((i) => i !== intent), intent];
    if (ctx.s.pvp) for (const piece of [target, target.twin ? byId(ctx.s, target.twin) : undefined]) if (piece) setFlag(piece, `atraso@${ctx.s.turn}`);
    weaken(ctx, target);
  },
};

/** Mira Fina (Retículo): qualquer inimigo a até 3 casas, mesmo fora de linha. Retícula: +1 em marcado. */
const reticulo: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => enemiesWithin(s, u, 3).flatMap((e) => cells(e).filter((c) => manhattan(c, here(u)) <= 3)),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot", true);
    damage(ctx, target, u.atk + (isMarked(target) ? 1 : 0), { source: u, via: "ranged" });
  },
};

/** Breu (Saco de Carvão): apaga uma casa a até 3; raios e tiros param nela por 1 rodada. */
const saco: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "dark",
  targets: (s, u) => cellsWithin(s, u, 3).filter((p) => !same(p, here(u))),
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "dark");
    addField(ctx, { kind: "breu", cells: [pick!], owner: u.id, turns: 1 });
  },
};

/** Triangulação (Sextante): inimigo na mesma linha ou coluna de um aliado. Olho Nu: sem andar, +1. */
const sextante: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) =>
    foesOf(s, u)
      .flatMap(cells)
      .filter((c) => alliesOf(s, u).some((h) => h !== u && (h.x === c.x || h.y === c.y))),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot", true);
    damage(ctx, target, u.atk + notMoved(u), { source: u, via: "ranged" });
  },
};

/** Vértice (Triângulo Austral): 1 de escudo nele e em dois aliados a até 3 casas. */
const trianguloAustral: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    const options = alliesWithin(s, u, 3, true).map(here);
    if (picks.length === 0) return options;
    const rest = options.filter((p) => !same(p, picks[0]!));
    return rest.length > 0 ? rest : [picks[0]!];
  },
  resolve(ctx, u, picks) {
    attackFx(ctx, u, here(u), "gold");
    const chosen = new Set<Unit>([u]);
    for (const p of picks) {
      const ally = allyAt(ctx.s, p, u);
      if (ally) chosen.add(ally);
    }
    for (const ally of chosen) addShield(ctx, ally, 1);
  },
};

/** Bico Grande (Tucano): golpeia uma casa a até 2 casas em linha. */
const tucano: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "melee",
  targets: (s, u) => DIRS.flatMap((d) => [add(u, d), add(u, d, 2)]).filter((p) => inBounds(s, p) && enemyAt(s, p, u)),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "melee");
    damage(ctx, target, u.atk, { source: u });
  },
};

/** Chifre Puro (Unicórnio): cura 3 um aliado colado e tira o veneno; inimigos colados levam 1. */
const unicornio: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "magic",
  targets: (s, u) => neighbors(s, u).filter((p) => allyAt(s, p, u)),
  resolve(ctx, u, [pick]) {
    const ally = allyAt(ctx.s, pick!, u);
    if (!ally) return;
    attackFx(ctx, u, pick!, "magic");
    heal(ctx, ally, 3 + healBonus(u), { source: u });
    cleanse(ctx, ally, ["poison"]);
    for (const e of adjacentEnemies(ctx.s, u)) damage(ctx, e, 1, { source: u });
    // Pureza: ao curar, ganha 1 de escudo.
    addShield(ctx, u, 1);
  },
};

/** Salto (Veado): pula até 2 casas por cima das unidades e golpeia um inimigo colado onde cair. */
const veado: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "melee",
  targets(s, u, picks) {
    if (picks.length === 0) {
      if (stuck(u)) return [];
      return cellsWithin(s, u, 2).filter((p) => !same(p, here(u)) && !unitAt(s, p) && enemiesNextTo(s, u, p).length > 0);
    }
    return enemiesNextTo(s, u, picks[0]!);
  },
  resolve(ctx, u, [landing, pick]) {
    teleport(ctx, u, landing!);
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "melee");
    damage(ctx, target, u.atk, { source: u });
  },
};

/** Vento em Popa (Vela): empurra um aliado a até 3 casas 2 casas na direção que ela sopra. */
const vela: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => alliesWithin(s, u, 3).filter((a) => dirTo(here(u), here(a)) !== null && canDisplace(s, a)).map(here),
  resolve(ctx, u, [pick]) {
    const ally = allyAt(ctx.s, pick!, u);
    if (!ally) return;
    attackFx(ctx, u, pick!, "magic");
    push(ctx, ally, pickDir(u, pick!), { source: u, steps: 2 });
  },
};

export const KITS4 = {
  altar: { skill: altar },
  // Pisada Firme: empurra 1 casa todos os inimigos colados.
  anta_do_norte: { skill: selfCast("melee", pushAdjacent, (s, u) => adjacentEnemies(s, u).length > 0) },
  // Canto: cura 2 todos os aliados colados.
  ave_do_paraiso: {
    skill: selfCast(
      "magic",
      (ctx, u) => {
        for (const a of adjacentAllies(ctx.s, u)) heal(ctx, a, 2 + healBonus(u), { source: u });
      },
      (s, u) => adjacentAllies(s, u).length > 0,
    ),
  },
  // Entalhe: golpe que marca.
  buril: { skill: melee({ after: (ctx, u, target) => mark(ctx, target, u) }) },
  bussola: { skill: bussola },
  // Mecha: cura 3 um aliado a até 2 casas.
  cabeleira_de_berenice: { skill: healOne({ range: 2, amount: 3 }) },
  // Matilha: +1 se outro aliado também estiver colado no alvo.
  caes_de_caca: { skill: melee({ bonus: (s, u, target) => (alliesOf(s, u).some((h) => h !== u && isAdjacent(h, target)) ? 1 : 0) }) },
  camaleao: { skill: camaleao },
  // Cão de Guarda: 2 de escudo; inimigos colados passam a mirá-lo.
  cao_menor: {
    skill: selfCast("gold", (ctx, u) => {
      addShield(ctx, u, 2);
      taunt(ctx, u, adjacentEnemies(ctx.s, u));
    }),
  },
  // Coice: empurra 1; se o alvo bater, o Potro ganha +1 de movimento.
  cavalo_menor: {
    skill: melee({
      after(ctx, u, target, d) {
        if (push(ctx, target, d, { source: u }).hit) {
          u.mp += 1;
          ctx.events.push({ t: "buff", id: u.id, label: "+1 mov" });
        }
      },
    }),
  },
  cerbero: { skill: cerbero },
  cocheiro: { skill: cocheiro },
  compasso: { skill: compasso },
  // Grinalda: 1 de escudo nela e em cada aliado colado.
  coroa_austral: {
    skill: selfCast("gold", (ctx, u) => {
      for (const a of [u, ...adjacentAllies(ctx.s, u)]) addShield(ctx, a, 1);
    }),
  },
  // Coroação: 3 de escudo num aliado a até 3. Gemma: com esse escudo, +1 de dano.
  coroa_boreal: {
    skill: {
      ...healOne({ range: 3, amount: 0 }),
      style: "gold",
      resolve(ctx, u, [pick]) {
        const ally = allyAt(ctx.s, pick!, u);
        if (!ally) return;
        attackFx(ctx, u, pick!, "gold");
        addShield(ctx, ally, 3);
        setFlag(ally, "gemma");
      },
    } satisfies SkillLogic,
  },
  // Olhos na Noite: tiro até 4 que marca (a Sabedoria mostra a próxima intenção dele).
  coruja: { skill: shot({ range: 4, after: (ctx, u, target) => mark(ctx, target, u) }) },
  dourado: { skill: dourado },
  eridano: { skill: eridano },
  escultor: { skill: escultor },
  esquadro: { skill: esquadro },
  fornalha: { skill: fornalha },
  // Arranhão: +2 se andou 3 casas ou mais antes.
  gato: { skill: melee({ bonus: (_s, u) => ((u.walked ?? 0) >= 3 ? 2 : 0) }) },
  girafa: { skill: girafa },
  // Resgate: troca com um aliado a até 3 e cura 2 nele. Brincadeira: depois, +1 de movimento.
  golfinho: {
    skill: rescue(3, (ctx, u, ally) => {
      heal(ctx, ally, 2 + healBonus(u), { source: u });
      u.mp += 1;
      ctx.events.push({ t: "buff", id: u.id, label: "+1 mov" });
    }),
  },
  // Dança: troca com um aliado colado, e os dois curam 2.
  grou: {
    skill: rescue(1, (ctx, u, ally) => {
      heal(ctx, ally, 2 + healBonus(u), { source: u });
      heal(ctx, u, 2 + healBonus(u), { source: u });
    }),
  },
  // Picada: marca. Frio do Sul: +1 contra marcados.
  hidra_macho: { skill: melee({ bonus: (_s, _u, t) => (isMarked(t) ? 1 : 0), after: (ctx, u, target) => mark(ctx, target, u) }) },
  // Rastreio: +2 se o alvo andou nesta rodada.
  indio: { skill: shot({ range: Infinity, bonus: (s, _u, t) => (t.movedTurn === s.turn ? 2 : 0) }) },
  lagarto: { skill: shieldBash(2) },
  // Patinha: +1 se o alvo estiver marcado.
  leao_menor: { skill: melee({ bonus: (_s, _u, t) => (isMarked(t) ? 1 : 0) }) },
  // Caça em Bando: +1 por outro aliado colado no mesmo inimigo.
  lobo: { skill: melee({ bonus: (s, u, t) => alliesOf(s, u).filter((h) => h !== u && isAdjacent(h, t)).length }) },
  maquina_pneumatica: { skill: maquina },
  // Rochedo: 3 de escudo e não pode ser deslocado até o próximo turno.
  mesa: {
    skill: selfCast("gold", (ctx, u) => {
      addShield(ctx, u, 3);
      u.anchored = true;
    }),
  },
  // Ampliar: marca um inimigo a até 4 casas.
  microscopio: {
    skill: {
      steps: 1,
      aim: "cell",
      style: "magic",
      targets: (s, u) => enemiesWithin(s, u, 4).flatMap((e) => cells(e).filter((c) => manhattan(c, here(u)) <= 4)),
      resolve(ctx, u, [pick]) {
        const target = enemyAt(ctx.s, pick!, u);
        if (!target) return;
        attackFx(ctx, u, pick!, "magic");
        mark(ctx, target, u);
      },
    } satisfies SkillLogic,
  },
  nuvens_de_magalhaes: { skill: nuvens },
  oitante: { skill: oitante },
  // Leque: 2 de escudo; inimigos a até 2 casas passam a mirá-lo.
  pavao: {
    skill: selfCast("gold", (ctx, u) => {
      addShield(ctx, u, 2);
      taunt(ctx, u, enemiesWithin(ctx.s, u, 2));
    }),
  },
  peixe_austral: { skill: peixeAustral },
  peixe_voador: { skill: peixeVoador },
  pintor: { skill: pintor },
  popa: { skill: popa },
  quadrante_mural: { skill: quadrante },
  quilha: { skill: shieldBash(2) },
  relogio: { skill: relogio },
  reticulo: { skill: reticulo },
  saco_de_carvao: { skill: saco },
  // Bote: envenena por 1 rodada.
  serpente: { skill: melee({ after: (ctx, u, target) => applyPoison(ctx, target, 1, u) }) },
  sextante: { skill: sextante },
  // Longo Alcance: primeiro inimigo a 3 casas ou mais. Foco: +1 por rodada seguida sem andar (até +2).
  telescopio: { skill: shot({ range: Infinity, from: 3, bonus: (_s, u) => (notMoved(u) ? Math.min(2, (u.stacks ?? 0) + 1) : 0) }) },
  triangulo_austral: { skill: trianguloAustral },
  tucano: { skill: tucano },
  unicornio: { skill: unicornio },
  veado: { skill: veado },
  vela: { skill: vela },
} satisfies Record<string, Kit>;
