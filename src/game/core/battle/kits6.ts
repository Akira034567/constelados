import { DIRS, type Dir, type Pos } from "../types";
import { addShield, damage, freeAround, heal, moveAlong, push, setHp, shiftAll, swap, teleport, type Ctx } from "./effects";
import { intentDamage } from "./enemyAi";
import { add, alive, byId, cells, enemies, heroes, inBounds, isAdjacent, key, line, manhattan, opposite, same, unitAt, unitsOn } from "./grid";
import { lasso } from "./kits5";
import {
  adjacentEnemyCells,
  alliesWithin,
  allyAt,
  attackFx,
  cellsWithin,
  dirOf,
  enemyAt,
  freeCell,
  healOne,
  here,
  melee,
  perpendicular,
  pickDir,
  selfCast,
  shotLine,
  stuck,
  type Kit,
  type SkillLogic,
} from "./skillkit";
import { root, stun, weaken } from "./status";
import type { BattleState, Unit } from "./types";

/** ★6 Nova: cada um quebra uma regra do jogo (ver "As regras quebradas" no ELENCO). */

const dirCells = (s: BattleState, u: Unit) => DIRS.map((d) => add(u, d)).filter((p) => inBounds(s, p));

/** Casas livres seguidas a partir da unidade numa direção (até onde ela voaria). */
function room(s: BattleState, u: Unit, d: Dir): number {
  let n = 0;
  for (let p = add(u, d); inBounds(s, p) && !unitAt(s, p); p = add(p, d)) n++;
  return n;
}

/** O lado (a 90° de `d`) com mais espaço livre para jogar a unidade. */
function sideways(s: BattleState, u: Unit, d: Dir): Dir {
  const [a, b] = perpendicular(d);
  return room(s, u, b) > room(s, u, a) ? b : a;
}

/** Fere todos os inimigos colados na unidade (cada golpe do próprio herói). */
function strikeAround(ctx: Ctx, u: Unit, amount = u.atk): void {
  for (const e of enemies(ctx.s).filter((o) => isAdjacent(o, u))) damage(ctx, e, amount, { source: u });
}

// ------------------------------------------------------------------ Áries

/** Carga do Carneiro: avança em linha até a borda e arremessa para os lados os inimigos do caminho. */
const ariesUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : dirCells(s, u)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const path = [here(u)];
    const thrown = new Set<Unit>();
    for (const p of line(ctx.s, here(u), d)) {
      let other = unitAt(ctx.s, p);
      if (other?.side === "enemy" && !thrown.has(other)) {
        thrown.add(other);
        push(ctx, other, sideways(ctx.s, other, d), { fly: true, source: u });
        other = unitAt(ctx.s, p);
      }
      if (other) break;
      path.push(p);
    }
    moveAlong(ctx, u, path);
  },
};

// ------------------------------------------------------------------ Touro

/** Estouro da Manada: corre até a borda atravessando inimigos, que levam dano e vão para os lados. */
const touroUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : dirCells(s, u)),
  resolve(ctx, u, [pick]) {
    const s = ctx.s;
    const d = pickDir(u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const path = [here(u)];
    const trampled = new Set<Unit>();
    let stop = 0;
    for (const p of line(s, here(u), d)) {
      const other = unitAt(s, p);
      if (other && other.side !== "enemy") break;
      if (other && !trampled.has(other)) {
        trampled.add(other);
        damage(ctx, other, u.atk, { source: u });
        if (alive(other)) {
          const [a, b] = perpendicular(d);
          const side = freeCell(s, add(p, a)) ? a : freeCell(s, add(p, b)) ? b : a;
          push(ctx, other, side, { force: true, source: u });
        }
      }
      path.push(p);
      // Só para numa casa que ficou livre.
      if (!unitAt(s, p)) stop = path.length;
    }
    if (stop > 1) moveAlong(ctx, u, path.slice(0, stop));
  },
};

// ------------------------------------------------------------------ Gêmeos

/** O outro irmão, se estiver de pé. */
const brother = (s: BattleState, u: Unit) => {
  const twin = u.twin ? byId(s, u.twin) : undefined;
  return twin && alive(twin) ? twin : undefined;
};

/**
 * Dupla: cada irmão golpeia uma casa colada nele. A primeira escolha é do irmão que age; a segunda,
 * do outro (sem inimigo colado nele, toca-se no próprio irmão para passar).
 */
const gemeos: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "melee",
  targets(s, u, picks) {
    if (picks.length === 0) return adjacentEnemyCells(s, u);
    const twin = brother(s, u);
    if (!twin) return [here(u)];
    const options = adjacentEnemyCells(s, twin);
    return options.length > 0 ? options : [here(twin)];
  },
  resolve(ctx, u, [first, second]) {
    const twin = brother(ctx.s, u);
    const strike = (who: Unit, p: Pos) => {
      const target = enemyAt(ctx.s, p);
      if (!target || !alive(who)) return;
      attackFx(ctx, who, p, "melee");
      damage(ctx, target, who.atk, { source: who });
    };
    strike(u, first!);
    if (twin) strike(twin, second!);
  },
};

/** Imortal Dividido: os irmãos trocam de lugar e cada um golpeia todos os inimigos colados. */
const gemeosUlt = selfCast(
  "gold",
  (ctx, u) => {
    const twin = brother(ctx.s, u);
    if (!twin) return;
    swap(ctx, u, twin);
    strikeAround(ctx, u);
    strikeAround(ctx, twin);
  },
  (s, u) => {
    const twin = brother(s, u);
    return !!twin && !stuck(u) && !stuck(twin);
  },
);

// ------------------------------------------------------------------ Câncer

/** Pinças: dois inimigos colados ao mesmo tempo (com um só colado, toca-se no Câncer para passar). */
const cancer: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "melee",
  targets(s, u, picks) {
    if (picks.length === 0) return adjacentEnemyCells(s, u);
    const first = enemyAt(s, picks[0]!);
    const others = adjacentEnemyCells(s, u).filter((p) => enemyAt(s, p) !== first);
    return others.length > 0 ? others : [here(u)];
  },
  resolve(ctx, u, picks) {
    const targets = [...new Set(picks.map((p) => enemyAt(ctx.s, p)).filter((e): e is Unit => !!e))];
    for (const p of picks) if (enemyAt(ctx.s, p)) attackFx(ctx, u, p, "melee");
    for (const e of targets) damage(ctx, e, u.atk, { source: u });
  },
};

/** Maré Alta: vira para o lado escolhido e puxa para colados todos os inimigos em linha à frente. */
const cancerUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    const s = ctx.s;
    const d = pickDir(u, pick!);
    u.facing = d;
    const ray = line(s, here(u), d);
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "gold" });
    // Do mais perto ao mais longe: cada um vem até encostar no que já está na frente (sem colisão).
    const seen = new Set<Unit>();
    for (let i = 0; i < ray.length; i++) {
      const e = unitAt(s, ray[i]!);
      if (!e || seen.has(e)) continue;
      seen.add(e);
      if (e.side !== "enemy") continue;
      let gap = 0;
      for (let j = i - 1; j >= 0 && !unitAt(s, ray[j]!); j--) gap++;
      if (gap > 0) push(ctx, e, opposite(d), { steps: gap, source: u });
    }
  },
};

// ------------------------------------------------------------------ Leão

/** Garra: se abater, ruge e os inimigos colados no Leão causam −1 de dano nesta rodada. */
const leao = melee({
  after(ctx, u, target) {
    if (alive(target)) return;
    ctx.events.push({ t: "buff", id: u.id, label: "Rugido" });
    for (const e of enemies(ctx.s).filter((o) => isAdjacent(o, u))) weaken(ctx, e);
  },
});

/** Salto Real: salta até 4 casas por cima das unidades e golpeia todos os inimigos colados. */
const leaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : cellsWithin(s, u, 4).filter((p) => !unitAt(s, p))),
  resolve(ctx, u, [pick]) {
    teleport(ctx, u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    strikeAround(ctx, u);
  },
};

// ------------------------------------------------------------------ Virgem

/** Espiga: cura 3 um aliado a até 3 e dá 1 de escudo (a Colheita enche 1 de carga, em `heal`). */
const virgem = healOne({ range: 3, amount: 3, after: (ctx, _u, ally) => addShield(ctx, ally, 1) });

/** Heróis caídos (uma casa por herói; os Gêmeos voltam juntos). */
const fallen = (s: BattleState) => s.units.filter((h) => h.side === "hero" && !alive(h) && !h.id.endsWith(":polux"));

/** Põe um herói caído de pé numa casa, limpo de estados, sem ação neste turno. */
function raise(ctx: Ctx, h: Unit, at: Pos, hp: number): void {
  Object.assign(h, { x: at.x, y: at.y, hp, shield: 0, poison: 0, rooted: 0, marked: 0, stunned: 0, weak: 0, acted: true, mp: 0, ult: 0 });
  if (h.body?.length) {
    // O Dragão volta em fila, se couber; senão, enrolado numa casa só.
    const d = DIRS.find((k) => freeCell(ctx.s, add(at, k)) && freeCell(ctx.s, add(at, k, 2)));
    h.body = d === undefined ? [] : [add(at, d), add(at, d, 2)];
  }
  ctx.events.push({ t: "revive", id: h.id, at, hp });
}

/** Primavera: revive um aliado caído com metade do HP numa casa livre ao lado dela. */
const virgemUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    const spots = DIRS.map((d) => add(u, d)).filter((p) => freeCell(s, p));
    if (spots.length === 0) return [];
    if (picks.length === 0) return [...new Map(fallen(s).map((h) => [key(h), here(h)])).values()];
    return spots;
  },
  resolve(ctx, u, [grave, spot]) {
    const s = ctx.s;
    const h = fallen(s).find((f) => same(f, grave!));
    if (!h) return;
    const hp = Math.ceil(h.maxHp / 2);
    raise(ctx, h, spot!, hp);
    // Pólux volta colado em Castor (dividem a barra de HP).
    const twin = h.twin ? byId(s, h.twin) : undefined;
    if (twin) {
      const place = freeAround(s, h, here(u))[0];
      if (place) raise(ctx, twin, place, hp);
      else {
        h.twin = undefined;
        twin.twin = undefined;
      }
    }
  },
};

// ------------------------------------------------------------------ Libra

/** Prato da Balança: um aliado a até 3 ganha escudo igual ao dano da intenção de um inimigo. */
const libra: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets(s, u, picks) {
    if (s.intents.length === 0) return [];
    if (picks.length === 0) return alliesWithin(s, u, 3).map(here);
    return s.intents.map((i) => byId(s, i.unitId)).filter((e): e is Unit => !!e && alive(e)).map(here);
  },
  resolve(ctx, u, [first, second]) {
    const ally = allyAt(ctx.s, first!);
    const foe = enemyAt(ctx.s, second!);
    if (!ally || !foe) return;
    attackFx(ctx, u, first!, "magic");
    addShield(ctx, ally, intentDamage(ctx.s, foe));
  },
};

/** Unidades que a balança pesa (os blocos do Escultor não têm HP de verdade). */
const weighable = (s: BattleState) => s.units.filter((o) => alive(o) && o.side !== "neutral");

/** Juízo: troca a porcentagem de HP de duas unidades quaisquer. */
const libraUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, _u, picks) {
    if (picks.length === 0) return weighable(s).map(here);
    const first = unitAt(s, picks[0]!);
    return weighable(s)
      .filter((o) => o !== first && o.id !== first?.twin)
      .map(here);
  },
  resolve(ctx, u, [first, second]) {
    const a = unitAt(ctx.s, first!);
    const b = unitAt(ctx.s, second!);
    if (!a || !b) return;
    ctx.events.push({ t: "attack", id: u.id, to: first!, style: "gold" });
    ctx.events.push({ t: "attack", id: u.id, to: second!, style: "gold" });
    const pa = a.hp / a.maxHp;
    const pb = b.hp / b.maxHp;
    setHp(ctx, a, Math.round(pb * a.maxHp));
    setHp(ctx, b, Math.round(pa * b.maxHp));
  },
};

// ------------------------------------------------------------------ Sagitário

/** Seta Curva: em arco, por cima de quem estiver no meio, numa casa a 2–4 em linha. */
const sagitario: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => DIRS.flatMap((d) => [2, 3, 4].map((k) => add(u, d, k))).filter((p) => inBounds(s, p) && enemyAt(s, p)),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    attackFx(ctx, u, pick!, "shot");
    damage(ctx, target, u.atk, { source: u, via: "ranged" });
  },
};

/** Centro da Galáxia: 2 de dano em todos os inimigos da linha e da coluna da casa escolhida. */
const inCross = (s: BattleState, p: Pos) => enemies(s).filter((e) => cells(e).some((c) => c.x === p.x || c.y === p.y));
const sagitarioUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets(s) {
    const out: Pos[] = [];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (inCross(s, { x, y }).length > 0) out.push({ x, y });
    return out;
  },
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    for (const e of inCross(ctx.s, pick!)) damage(ctx, e, 2, { source: u, via: "ranged" });
  },
};

// ------------------------------------------------------------------ Capricórnio

/** Coice (Cabra): empurra 2 casas um inimigo colado. */
const coice: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: adjacentEnemyCells,
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!);
    if (!target) return;
    attackFx(ctx, u, pick!, "melee");
    push(ctx, target, pickDir(u, pick!), { steps: 2, source: u });
  },
};

/** Redemoinho (Peixe): puxa para colado um inimigo a até 3 em linha. */
const redemoinho = lasso(3);

/** Duas Naturezas: a habilidade segue a forma do momento. */
const byForm = (u: Unit) => (u.form === "peixe" ? redemoinho : coice);
const capricornio: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u, picks) => byForm(u).targets(s, u, picks),
  resolve: (ctx, u, picks) => byForm(u).resolve(ctx, u, picks),
};

/** Solstício: o Sol dá meia-volta e todas as intenções inimigas giram 180°. */
const capricornioUlt = selfCast(
  "gold",
  (ctx) => {
    for (const intent of ctx.s.intents) {
      intent.dir = opposite(intent.dir);
      const e = byId(ctx.s, intent.unitId);
      if (e) e.facing = intent.dir;
      ctx.events.push({ t: "intent", id: intent.unitId });
    }
  },
  (s) => s.intents.length > 0,
);

// ------------------------------------------------------------------ Aquário

/** Jorro: jato em linha até a borda; dano nos inimigos e todo mundo atingido anda 1, com volta. */
const aquario: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "beam",
  targets: (s, u) => DIRS.filter((d) => unitsOn(s, shotLine(s, here(u), d)).length > 0).map((d) => add(u, d)),
  resolve(ctx, u, [pick]) {
    const d = pickDir(u, pick!);
    const ray = shotLine(ctx.s, here(u), d);
    ctx.events.push({ t: "beam", from: here(u), to: ray[ray.length - 1]!, style: "beam" });
    const hit = unitsOn(ctx.s, ray);
    for (const e of hit) if (e.side === "enemy") damage(ctx, e, u.atk, { source: u, via: "ranged" });
    shiftAll(ctx, hit, d, { wrap: true, source: u });
  },
};

/** Dilúvio: todas as unidades do tabuleiro andam 1 casa na direção escolhida, com volta pela borda. */
const aquarioUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    shiftAll(ctx, ctx.s.units.filter(alive), pickDir(u, pick!), { wrap: true, source: u });
  },
};

// ------------------------------------------------------------------ Peixes

/** Desfaz o Cordão que existir (só há um por vez). */
function untie(s: BattleState): void {
  for (const h of s.units) if (h.cord) h.cord = undefined;
}
function tie(ctx: Ctx, a: Unit, b: Unit): void {
  a.cord = b.id;
  b.cord = a.id;
  ctx.events.push({ t: "buff", id: a.id, label: "Cordão" });
  ctx.events.push({ t: "buff", id: b.id, label: "Cordão" });
}

/** Dois aliados distintos (Castor e Pólux contam como um). */
function pairTargets(options: Unit[], s: BattleState, picks: Pos[]): Pos[] {
  if (picks.length === 0) return options.map(here);
  const first = allyAt(s, picks[0]!);
  return options.filter((o) => o !== first && o.id !== first?.twin).map(here);
}

/** Cordão: liga dois aliados a até 3 casas dela e cura 2 cada um. */
const peixes: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets: (s, u, picks) => pairTargets(alliesWithin(s, u, 3), s, picks),
  resolve(ctx, u, [first, second]) {
    const a = allyAt(ctx.s, first!);
    const b = allyAt(ctx.s, second!);
    if (!a || !b) return;
    attackFx(ctx, u, first!, "magic");
    attackFx(ctx, u, second!, "magic");
    untie(ctx.s);
    heal(ctx, a, 2, { source: u });
    heal(ctx, b, 2, { source: u });
    tie(ctx, a, b);
  },
};

/** Maré Viva: cura 4 todos os aliados e refaz o Cordão entre os dois que ela escolher. */
const peixesUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets: (s, u, picks) => pairTargets(heroes(s).filter((h) => h !== u), s, picks),
  resolve(ctx, u, [first, second]) {
    const a = allyAt(ctx.s, first!);
    const b = allyAt(ctx.s, second!);
    if (!a || !b) return;
    ctx.events.push({ t: "attack", id: u.id, to: here(u), style: "gold" });
    untie(ctx.s);
    for (const h of heroes(ctx.s)) if (h !== u) heal(ctx, h, 4, { source: u });
    tie(ctx, a, b);
  },
};

// ------------------------------------------------------------------ Cruzeiro do Sul

/** Cruz de Luz: 2 de escudo nele e nos aliados das quatro casas em cruz. */
const cruzeiro = selfCast("magic", (ctx, u) => {
  addShield(ctx, u, 2);
  for (const p of dirCells(ctx.s, u)) {
    const ally = allyAt(ctx.s, p);
    if (ally) addShield(ctx, ally, 2);
  }
});

/** Cruzeiro: cancela todas as intenções inimigas desta rodada. */
const cruzeiroUlt = selfCast(
  "gold",
  (ctx) => {
    for (const intent of ctx.s.intents) ctx.events.push({ t: "stun", id: intent.unitId });
    ctx.s.intents = [];
  },
  (s) => s.intents.length > 0,
);

// ------------------------------------------------------------------ Dragão

/** Caminhos da cabeça por casas livres, até `max` passos (o corpo bloqueia). */
function headPaths(s: BattleState, u: Unit, max: number): Map<string, Pos[]> {
  const paths = new Map<string, Pos[]>([[key(u), [here(u)]]]);
  let frontier = [here(u)];
  for (let step = 0; step < max; step++) {
    const next: Pos[] = [];
    for (const p of frontier) {
      for (const d of DIRS) {
        const n = add(p, d);
        if (!inBounds(s, n) || unitAt(s, n) || paths.has(key(n))) continue;
        paths.set(key(n), [...paths.get(key(p))!, n]);
        next.push(n);
      }
    }
    frontier = next;
  }
  paths.delete(key(u));
  return paths;
}

/** Partes do Dragão coladas num inimigo. */
const coils = (dragon: Unit, e: Unit) => cells(dragon).filter((part) => cells(e).some((c) => manhattan(c, part) === 1)).length;

/**
 * Enrosco: a cabeça contorna um inimigo (até 3 passos, o corpo segue o rastro). Inimigo com 2 ou
 * mais partes do corpo coladas fica preso e leva dano.
 */
const dragao: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets(s, u) {
    if (stuck(u)) return [];
    return [...headPaths(s, u, 3).values()].map((path) => path[path.length - 1]!).filter((p) => enemies(s).some((e) => cells(e).some((c) => manhattan(c, p) === 1)));
  },
  resolve(ctx, u, [pick]) {
    const path = headPaths(ctx.s, u, 3).get(key(pick!));
    if (!path) return;
    moveAlong(ctx, u, path, { carried: true });
    for (const e of enemies(ctx.s)) {
      if (coils(u, e) < 2) continue;
      attackFx(ctx, u, here(e), "magic");
      root(ctx, e);
      damage(ctx, e, u.atk, { source: u });
    }
  },
};

/** Thuban: a cauda vira cabeça e cospe fogo em linha a partir dela. */
const dragaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets(s, u) {
    const body = u.body ?? [];
    if (body.length < 2) return [];
    const tail = body[body.length - 1]!;
    return DIRS.map((d) => add(tail, d)).filter((p) => inBounds(s, p) && !cells(u).some((c) => same(c, p)));
  },
  resolve(ctx, u, [pick]) {
    const s = ctx.s;
    const body = u.body!;
    const head = here(u);
    const tail = body[body.length - 1]!;
    u.body = [...body.slice(0, -1).reverse(), head];
    u.x = tail.x;
    u.y = tail.y;
    ctx.events.push({ t: "teleport", id: u.id, from: head, to: tail });
    const ray = shotLine(s, tail, dirOf(tail, pick!));
    ctx.events.push({ t: "beam", from: tail, to: ray[ray.length - 1] ?? pick!, style: "gold" });
    for (const e of unitsOn(s, ray).filter((o) => o.side === "enemy")) damage(ctx, e, u.atk, { source: u, via: "ranged" });
  },
};

export const KITS6 = {
  // Marrada: o alvo voa em linha até bater; a colisão dói 1 + 1 por casa voada.
  aries: { skill: melee({ after: (ctx, u, target, d) => void push(ctx, target, d, { fly: true, source: u }) }), ult: ariesUlt },
  // Chifrada: empurra 1 (até imóveis); se bater, atordoa.
  touro: {
    skill: melee({
      after(ctx, u, target, d) {
        if (push(ctx, target, d, { force: true, source: u }).hit && alive(target)) stun(ctx, target);
      },
    }),
    ult: touroUlt,
  },
  gemeos: { skill: gemeos, ult: gemeosUlt },
  cancer: { skill: cancer, ult: cancerUlt },
  leao: { skill: leao, ult: leaoUlt },
  virgem: { skill: virgem, ult: virgemUlt },
  libra: { skill: libra, ult: libraUlt },
  sagitario: { skill: sagitario, ult: sagitarioUlt },
  capricornio: { skill: capricornio, ult: capricornioUlt },
  aquario: { skill: aquario, ult: aquarioUlt },
  peixes: { skill: peixes, ult: peixesUlt },
  cruzeiro_do_sul: { skill: cruzeiro, ult: cruzeiroUlt },
  dragao: { skill: dragao, ult: dragaoUlt },
} satisfies Record<string, Kit>;
