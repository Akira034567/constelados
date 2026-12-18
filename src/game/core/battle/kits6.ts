import { DIRS, type Dir, type Pos } from "../types";
import { addShield, aw, damage, freeAround, heal, moveAlong, proc, push, setHp, shiftAll, swap, teleport, type Ctx } from "./effects";
import { intentDamage } from "./enemyAi";
import { add, alive, alliesOf, byId, cells, foesOf, followBody, inBounds, isAdjacent, isAlly, isFoe, key, line, manhattan, opposite, reachable, same, unitAt, unitsOn } from "./grid";
import { lasso } from "./kits5";
import {
  adjacentEnemyCells,
  alliesWithin,
  allyAt,
  attackFx,
  cellsWithin,
  distance,
  enemyAt,
  freeCell,
  here,
  levelBonus,
  melee,
  perpendicular,
  pickDir,
  selfCast,
  shotLine,
  stuck,
  type Kit,
  type SkillLogic,
} from "./skillkit";
import { hasFlag, isMarked, isStunned, LOSE_ACTION_FLAG, mark, root, setFlag, stun, weaken } from "./status";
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
  for (const e of foesOf(ctx.s, u).filter((o) => isAdjacent(o, u))) damage(ctx, e, amount, { source: u });
}

// ------------------------------------------------------------------ Áries

/** Colisões causadas pelo Áries doem +1 com Botein (1º Despertar). */
const ram = (u: Unit) => (aw(u, 1) ? 1 : 0);

/**
 * Marrada: o alvo voa em linha até bater; a colisão dói 1 + 1 por casa voada. Mesarthim (2º
 * Despertar): 1 de escudo no Áries. Bharani (3º): voou 2 casas ou mais, fica atordoado. Efeito
 * Dominó (6º): o inimigo em que ele bate voa também, na mesma direção, e assim por diante.
 */
const aries = melee({
  after(ctx, u, target, d) {
    if (aw(u, 2)) {
      proc(ctx, u, 2);
      addShield(ctx, u, 1);
    }
    const flown = new Set<Unit>();
    let flier: Unit | undefined = target;
    while (flier && !flown.has(flier)) {
      flown.add(flier);
      const r = push(ctx, flier, d, { fly: true, bonus: ram(u), source: u });
      if (aw(u, 1) && r.hit) proc(ctx, u, 1);
      if (aw(u, 3) && r.moved >= 2 && alive(flier)) {
        proc(ctx, u, 3);
        stun(ctx, flier);
      }
      const next = r.blocker;
      flier = aw(u, 6) && next && isFoe(next, u) && alive(next) ? next : undefined;
      if (flier && !flown.has(flier)) proc(ctx, u, 6);
    }
  },
});

/**
 * Carga do Carneiro: avança em linha até a borda e arremessa para os lados os inimigos do caminho; o
 * arremessado voa até bater, e a colisão dói o ataque do Áries + 1 por casa voada (Hamal, 5º: 1 de
 * escudo por inimigo).
 */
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
      if (other && isFoe(other, u) && !thrown.has(other)) {
        thrown.add(other);
        push(ctx, other, sideways(ctx.s, other, d), { fly: true, bonus: ram(u), impact: u.atk, source: u });
        other = unitAt(ctx.s, p);
      }
      if (other) break;
      path.push(p);
    }
    moveAlong(ctx, u, path);
    if (!aw(u, 5) || thrown.size === 0) return;
    proc(ctx, u, 5);
    addShield(ctx, u, thrown.size);
  },
};

// ------------------------------------------------------------------ Touro

/**
 * Chifrada: empurra 1 (até imóveis); se bater, atordoa. Secunda Hyadum (1º Despertar): empurra 2.
 * Tianguan (3º): inimigo marcado fica atordoado mesmo sem bater. Aldebaran (6º): cada golpe que o
 * Touro levou desde a última Chifrada soma +1 a ela (até +3; a conta fica em `stacks`).
 */
const touro = melee({
  bonus: (_s, u) => (aw(u, 6) ? (u.stacks ?? 0) : 0),
  after(ctx, u, target, d) {
    if (aw(u, 6) && (u.stacks ?? 0) > 0) {
      proc(ctx, u, 6);
      u.stacks = 0;
    }
    const marked = isMarked(target);
    const r = push(ctx, target, d, { force: true, steps: aw(u, 1) ? 2 : 1, source: u });
    if (aw(u, 1) && r.moved >= 2) proc(ctx, u, 1);
    if (!alive(target)) return;
    if (r.hit) stun(ctx, target);
    else if (aw(u, 3) && marked) {
      proc(ctx, u, 3);
      stun(ctx, target);
    }
  },
});

/** Estouro da Manada: corre até a borda atravessando inimigos, que levam o dobro do ataque e vão para os lados (Chamukuy, 5º: e ficam atordoados). */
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
      if (other && !isFoe(other, u)) break;
      if (other && !trampled.has(other)) {
        trampled.add(other);
        damage(ctx, other, 2 * u.atk, { source: u });
        if (alive(other)) {
          const [a, b] = perpendicular(d);
          const side = freeCell(s, add(p, a)) ? a : freeCell(s, add(p, b)) ? b : a;
          push(ctx, other, side, { force: true, source: u });
        }
        if (aw(u, 5) && alive(other)) {
          proc(ctx, u, 5);
          stun(ctx, other);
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
 * do outro (sem inimigo colado nele, toca-se no próprio irmão para passar). Wasat (2º Despertar): se
 * os dois golpearem o mesmo inimigo, ele fica atordoado.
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
      const target = enemyAt(ctx.s, p, u);
      if (!target || !alive(who)) return;
      attackFx(ctx, who, p, "melee");
      damage(ctx, target, who.atk, { source: who });
    };
    const a = enemyAt(ctx.s, first!, u);
    const b = twin ? enemyAt(ctx.s, second!, u) : undefined;
    strike(u, first!);
    if (twin) strike(twin, second!);
    if (aw(u, 2) && a && a === b && alive(a)) {
      proc(ctx, u, 2);
      stun(ctx, a);
    }
  },
};

/**
 * Imortal Dividido: os irmãos trocam de lugar e cada um golpeia todos os inimigos colados com o dobro
 * do ataque. Alhena (5º Despertar): +1 em cada golpe, e os atingidos ficam marcados.
 */
const gemeosUlt = selfCast(
  "gold",
  (ctx, u) => {
    const twin = brother(ctx.s, u);
    if (!twin) return;
    swap(ctx, u, twin);
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const who of [u, twin]) {
      const near = foesOf(ctx.s, u).filter((o) => isAdjacent(o, who));
      strikeAround(ctx, who, 2 * who.atk + (aw(u, 5) ? 1 : 0));
      if (aw(u, 5)) for (const e of near) if (alive(e)) mark(ctx, e, who);
    }
  },
  (s, u) => {
    const twin = brother(s, u);
    return !!twin && !stuck(u) && !stuck(twin);
  },
);

// ------------------------------------------------------------------ Câncer

/**
 * Pinças: dois inimigos colados ao mesmo tempo (com um só colado, toca-se no Câncer para passar).
 * Acubens (2º Despertar): sem um segundo inimigo, as duas pinças pegam o mesmo. Zubanah (3º): os
 * atingidos ficam presos.
 */
const cancer: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "melee",
  targets(s, u, picks) {
    if (picks.length === 0) return adjacentEnemyCells(s, u);
    const first = enemyAt(s, picks[0]!, u);
    const others = adjacentEnemyCells(s, u).filter((p) => enemyAt(s, p, u) !== first);
    return others.length > 0 ? others : [here(u)];
  },
  resolve(ctx, u, picks) {
    const targets = [...new Set(picks.map((p) => enemyAt(ctx.s, p, u)).filter((e): e is Unit => !!e))];
    for (const p of picks) if (enemyAt(ctx.s, p, u)) attackFx(ctx, u, p, "melee");
    const both = aw(u, 2) && targets.length === 1;
    if (both) proc(ctx, u, 2);
    for (const e of targets) {
      damage(ctx, e, u.atk, { source: u });
      if (both) damage(ctx, e, u.atk, { source: u });
    }
    const held = aw(u, 3) ? targets.filter(alive) : [];
    if (held.length > 0) proc(ctx, u, 3);
    for (const e of held) root(ctx, e);
  },
};

/** Maré Alta: vira para o lado escolhido, puxa para colados todos os inimigos em linha à frente e os belisca com o ataque +2 (Tarf, 5º: e ficam presos). */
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
    const pulled: Unit[] = [];
    for (let i = 0; i < ray.length; i++) {
      const e = unitAt(s, ray[i]!);
      if (!e || seen.has(e)) continue;
      seen.add(e);
      if (!isFoe(e, u)) continue;
      let gap = 0;
      for (let j = i - 1; j >= 0 && !unitAt(s, ray[j]!); j--) gap++;
      if (gap > 0) push(ctx, e, opposite(d), { steps: gap, source: u });
      pulled.push(e);
    }
    for (const e of pulled) damage(ctx, e, u.atk + 2, { source: u });
    const held = aw(u, 5) ? pulled.filter(alive) : [];
    if (held.length > 0) proc(ctx, u, 5);
    for (const e of held) root(ctx, e);
  },
};

// ------------------------------------------------------------------ Leão

/**
 * Rugido: os inimigos colados no Leão causam −1 de dano nesta rodada. Adhafera (1º Despertar): até 2
 * casas. Algieba (3º): o Leão ganha 2 de escudo. Regulus (6º): em vez de enfraquecer, atordoa.
 */
function roar(ctx: Ctx, u: Unit): void {
  ctx.events.push({ t: "buff", id: u.id, label: "Rugido" });
  const near = foesOf(ctx.s, u).filter((o) => (aw(u, 1) ? distance(o, here(u)) <= 2 : isAdjacent(o, u)));
  if (near.some((o) => !isAdjacent(o, u))) proc(ctx, u, 1);
  if (aw(u, 6) && near.length > 0) proc(ctx, u, 6);
  for (const e of near) {
    if (aw(u, 6)) stun(ctx, e);
    else weaken(ctx, e);
  }
  if (!aw(u, 3)) return;
  proc(ctx, u, 3);
  addShield(ctx, u, 2);
}

/** Garra: se abater, ruge. Chertan (2º Despertar): +1 contra enfraquecidos e atordoados. */
const leao = melee({
  bonus: (_s, u, t) => (aw(u, 2) && ((t.weak ?? 0) > 0 || isStunned(t)) ? 1 : 0),
  before(ctx, u, t) {
    if (aw(u, 2) && ((t.weak ?? 0) > 0 || isStunned(t))) proc(ctx, u, 2);
  },
  after(ctx, u, target) {
    if (!alive(target)) roar(ctx, u);
  },
});

/** Salto Real: salta até 4 casas por cima das unidades e golpeia com o dobro do ataque todos os inimigos colados (Rasalas, 5º: +1, e ruge se abater). */
const leaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => (stuck(u) ? [] : cellsWithin(s, u, 4).filter((p) => !unitAt(s, p))),
  resolve(ctx, u, [pick]) {
    teleport(ctx, u, pick!);
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    const near = foesOf(ctx.s, u).filter((o) => isAdjacent(o, u));
    strikeAround(ctx, u, 2 * u.atk + (aw(u, 5) ? 1 : 0));
    if (!aw(u, 5) || !near.some((e) => !alive(e))) return;
    proc(ctx, u, 5);
    roar(ctx, u);
  },
};

// ------------------------------------------------------------------ Virgem

/** Heróis caídos do time de `u` (uma casa por herói; os Gêmeos voltam juntos). */
const fallen = (s: BattleState, u: Unit) => s.units.filter((h) => h.side === "hero" && isAlly(h, u) && !alive(h) && !h.id.endsWith(":polux"));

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

/** Ergue um caído; Pólux volta colado em Castor (dividem a barra de HP) ou, sem espaço, os irmãos se separam. */
function raiseWithTwin(ctx: Ctx, u: Unit, h: Unit, at: Pos, hp: number): void {
  raise(ctx, h, at, hp);
  const twin = h.twin ? byId(ctx.s, h.twin) : undefined;
  if (!twin) return;
  const place = freeAround(ctx.s, h, here(u))[0];
  if (place) raise(ctx, twin, place, hp);
  else {
    h.twin = undefined;
    twin.twin = undefined;
  }
}

/** Covas onde a Semente (Spica, 6º Despertar) ergue alguém: a casa onde caiu, livre, a até 3 casas. */
const graves = (s: BattleState, u: Unit) => (aw(u, 6) ? fallen(s, u).filter((h) => freeCell(s, here(h)) && manhattan(here(h), here(u)) <= 3) : []);

/**
 * Espiga: cura 3 um aliado a até 3 e dá 1 de escudo (a Colheita enche 1 de carga, em `heal`).
 * Zavijava (1º Despertar): a até 4. Heze (2º): 2 de escudo. Spica (6º): também ergue um caído a até
 * 3, na casa onde caiu, com 3 de HP.
 */
const virgem: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => [...alliesWithin(s, u, aw(u, 1) ? 4 : 3).map(here), ...graves(s, u).map(here)],
  resolve(ctx, u, [pick]) {
    attackFx(ctx, u, pick!, "magic");
    const grave = graves(ctx.s, u).find((h) => same(h, pick!));
    if (grave) {
      proc(ctx, u, 6);
      raiseWithTwin(ctx, u, grave, pick!, 3);
      return;
    }
    const ally = allyAt(ctx.s, pick!, u);
    if (!ally) return;
    if (manhattan(pick!, here(u)) > 3) proc(ctx, u, 1);
    heal(ctx, ally, 3, { source: u });
    if (aw(u, 2)) proc(ctx, u, 2);
    addShield(ctx, ally, aw(u, 2) ? 2 : 1);
  },
};

/** Primavera: revive um aliado caído com metade do HP (Minelauva, 5º: inteiro) numa casa livre ao lado dela. */
const virgemUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets(s, u, picks) {
    const spots = DIRS.map((d) => add(u, d)).filter((p) => freeCell(s, p));
    if (spots.length === 0) return [];
    if (picks.length === 0) return [...new Map(fallen(s, u).map((h) => [key(h), here(h)])).values()];
    return spots;
  },
  resolve(ctx, u, [grave, spot]) {
    const h = fallen(ctx.s, u).find((f) => same(f, grave!));
    if (!h) return;
    if (aw(u, 5)) proc(ctx, u, 5);
    raiseWithTwin(ctx, u, h, spot!, aw(u, 5) ? h.maxHp : Math.ceil(h.maxHp / 2));
  },
};

// ------------------------------------------------------------------ Libra

/**
 * Prato da Balança: um aliado a até 3 ganha escudo igual ao dano da intenção de um inimigo. Brachium
 * (1º Despertar): a até 4. Zubenelhakrabi (2º): +1 de escudo. Zubenelgenubi (3º): o inimigo pesado
 * fica enfraquecido. Equilíbrio (6º): o inimigo leva o mesmo valor em dano. No duelo não há
 * intenção: pesa-se qualquer herói adversário de pé, pelo ataque dele (`intentDamage`).
 */
const libra: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets(s, u, picks) {
    if (!s.pvp && s.intents.length === 0) return [];
    if (picks.length === 0) return alliesWithin(s, u, aw(u, 1) ? 4 : 3).map(here);
    if (s.pvp) return foesOf(s, u).filter((e) => e.side === "hero").map(here);
    return s.intents.map((i) => byId(s, i.unitId)).filter((e): e is Unit => !!e && alive(e)).map(here);
  },
  resolve(ctx, u, [first, second]) {
    const ally = allyAt(ctx.s, first!, u);
    const foe = enemyAt(ctx.s, second!, u);
    if (!ally || !foe) return;
    attackFx(ctx, u, first!, "magic");
    if (manhattan(first!, here(u)) > 3) proc(ctx, u, 1);
    const weight = intentDamage(ctx.s, foe) + (aw(u, 2) ? 1 : 0);
    if (aw(u, 2)) proc(ctx, u, 2);
    addShield(ctx, ally, weight);
    if (aw(u, 6) && weight > 0) {
      proc(ctx, u, 6);
      attackFx(ctx, u, second!, "magic");
      damage(ctx, foe, weight, { source: u, via: "pure" });
    }
    if (aw(u, 3) && alive(foe)) {
      proc(ctx, u, 3);
      weaken(ctx, foe);
    }
  },
};

/** Unidades que a balança pesa (os blocos do Escultor não têm HP de verdade). */
const weighable = (s: BattleState) => s.units.filter((o) => alive(o) && o.side !== "neutral");

/** Juízo: troca a porcentagem de HP de duas unidades quaisquer. Zubeneschamali (5º): inimigo que fica com 25% ou menos cai. */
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
    if (!aw(u, 5)) return;
    for (const o of [a, b]) {
      if (!isFoe(o, u) || !alive(o) || o.hp > Math.floor(o.maxHp * 0.25)) continue;
      proc(ctx, u, 5);
      damage(ctx, o, o.hp, { source: u, pierce: true });
    }
  },
};

// ------------------------------------------------------------------ Sagitário

/**
 * Seta Curva: em arco, por cima de quem estiver no meio, numa casa a 2–4 em linha. Alnasl (1º
 * Despertar): até 5. Albaldah (2º): marca. Ascella (3º): +1. Kaus Australis (6º): uma vez por turno,
 * a seta num inimigo já marcado não gasta a ação.
 */
const arc = (u: Unit) => (aw(u, 1) ? [2, 3, 4, 5] : [2, 3, 4]);
const sagitario: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "shot",
  targets: (s, u) => DIRS.flatMap((d) => arc(u).map((k) => add(u, d, k))).filter((p) => inBounds(s, p) && enemyAt(s, p, u)),
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    const marked = isMarked(target);
    attackFx(ctx, u, pick!, "shot");
    if (manhattan(pick!, here(u)) > 4) proc(ctx, u, 1);
    if (aw(u, 3)) proc(ctx, u, 3);
    damage(ctx, target, u.atk + (aw(u, 3) ? 1 : 0), { source: u, via: "ranged" });
    if (aw(u, 2) && alive(target)) {
      proc(ctx, u, 2);
      mark(ctx, target, u);
    }
    const tag = `cacador@${ctx.s.turn}`;
    if (!aw(u, 6) || !marked || hasFlag(u, tag)) return;
    u.flags = [...(u.flags ?? []).filter((f) => !f.startsWith("cacador@")), tag];
    proc(ctx, u, 6);
    u.acted = false;
    ctx.events.push({ t: "refund", id: u.id });
  },
};

/** Centro da Galáxia: o ataque do Sagitário (Nunki, 5º: +1) em todos os inimigos da linha e da coluna da casa escolhida. */
const inCross = (s: BattleState, u: Unit, p: Pos) => foesOf(s, u).filter((e) => cells(e).some((c) => c.x === p.x || c.y === p.y));
const sagitarioUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets(s, u) {
    const out: Pos[] = [];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (inBounds(s, { x, y }) && inCross(s, u, { x, y }).length > 0) out.push({ x, y });
    return out;
  },
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of inCross(ctx.s, u, pick!)) damage(ctx, e, u.atk + (aw(u, 5) ? 1 : 0), { source: u, via: "ranged" });
  },
};

// ------------------------------------------------------------------ Capricórnio

/**
 * Coice (Cabra): golpeia um inimigo colado com o ataque e o empurra 2 casas (Prima Giedi, 1º Despertar:
 * a colisão dói +1). O golpe entrou com o fim do fogo amigo: antes o Coice só empurrava, e o valor dele
 * vinha de jogar o inimigo na mira de outro.
 */
const coice: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: adjacentEnemyCells,
  resolve(ctx, u, [pick]) {
    const target = enemyAt(ctx.s, pick!, u);
    if (!target) return;
    attackFx(ctx, u, pick!, "melee");
    damage(ctx, target, u.atk, { source: u });
    if (!alive(target)) return;
    const r = push(ctx, target, pickDir(u, pick!), { steps: 2, bonus: aw(u, 1) ? 1 : 0, source: u });
    if (aw(u, 1) && r.hit) proc(ctx, u, 1);
  },
};

/** Redemoinho (Peixe): puxa para colado um inimigo a até 3 em linha (Wei, 2º Despertar: 4, e marca). */
const redemoinho = lasso((u) => (aw(u, 2) ? 4 : 3), {
  after(ctx, u, target) {
    if (!aw(u, 2) || !alive(target)) return;
    proc(ctx, u, 2);
    mark(ctx, target, u);
  },
});

/** Duas Naturezas: a habilidade segue a forma do momento. */
const byForm = (u: Unit) => (u.form === "peixe" ? redemoinho : coice);
const capricornio: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "melee",
  targets: (s, u, picks) => byForm(u).targets(s, u, picks),
  resolve: (ctx, u, picks) => byForm(u).resolve(ctx, u, picks),
};

/**
 * Solstício: o Sol dá meia-volta, todas as intenções inimigas giram 180° e quem tinha intenção leva
 * metade do ataque do Capricórnio, arredondada para cima (Yen, 5º: e os aliados ganham 2 de escudo).
 * No duelo não há intenção: os heróis adversários dão meia-volta e levam a mesma metade.
 */
export const solsticeBurn = (u: Unit) => Math.ceil(u.atk / 2);
const capricornioUlt = selfCast(
  "gold",
  (ctx, u) => {
    const turned: Unit[] = [];
    for (const intent of ctx.s.intents) {
      intent.dir = opposite(intent.dir);
      const e = byId(ctx.s, intent.unitId);
      if (e) e.facing = intent.dir;
      if (e && !turned.includes(e)) turned.push(e);
      ctx.events.push({ t: "intent", id: intent.unitId });
    }
    if (ctx.s.pvp) {
      for (const e of foesOf(ctx.s, u)) {
        if (e.facing === undefined) continue;
        e.facing = opposite(e.facing);
        ctx.events.push({ t: "buff", id: e.id, label: "Solstício" });
        if (!turned.includes(e)) turned.push(e);
      }
    }
    for (const e of turned) damage(ctx, e, solsticeBurn(u), { source: u, via: "beam" });
    if (!aw(u, 5)) return;
    proc(ctx, u, 5);
    for (const h of alliesOf(ctx.s, u)) addShield(ctx, h, 2);
  },
  (s) => !!s.pvp || s.intents.length > 0,
);

// ------------------------------------------------------------------ Aquário

/**
 * Correnteza: desloca 1 casa com volta pela borda. Sadalsuud (6º Despertar): inimigo que dá a volta
 * leva 3.
 */
function flow(ctx: Ctx, u: Unit, units: Unit[], d: Dir): void {
  const before = new Map(units.map((o) => [o, here(o)]));
  shiftAll(ctx, units, d, { wrap: true, source: u });
  if (!aw(u, 6)) return;
  const wrapped = units.filter((o) => isFoe(o, u) && alive(o) && manhattan(before.get(o)!, here(o)) > 1);
  if (wrapped.length > 0) proc(ctx, u, 6);
  for (const e of wrapped) damage(ctx, e, 3, { source: u, via: "pure" });
}

/**
 * Jorro: jato em linha até a borda; dano nos inimigos e todo mundo atingido anda 1, com volta. Albali
 * (1º Despertar): os inimigos ficam enfraquecidos. Ancha (2º): os aliados curam 2. Sadaltager (3º): +1.
 */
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
    if (aw(u, 3) && hit.some((o) => isFoe(o, u))) proc(ctx, u, 3);
    for (const o of hit) {
      if (isFoe(o, u)) {
        damage(ctx, o, u.atk + (aw(u, 3) ? 1 : 0), { source: u, via: "ranged" });
        if (aw(u, 1) && alive(o)) {
          proc(ctx, u, 1);
          weaken(ctx, o);
        }
      } else if (isAlly(o, u) && aw(u, 2)) {
        proc(ctx, u, 2);
        heal(ctx, o, 2, { source: u });
      }
    }
    flow(ctx, u, hit, d);
  },
};

/** Dilúvio: todas as unidades do tabuleiro andam 1 casa na direção escolhida, com volta pela borda, e os inimigos levam o ataque do Aquário (Sadalmelik, 5º: +2). */
const aquarioUlt: SkillLogic = {
  steps: 1,
  aim: "dir",
  style: "gold",
  targets: dirCells,
  resolve(ctx, u, [pick]) {
    ctx.events.push({ t: "attack", id: u.id, to: pick!, style: "gold" });
    flow(ctx, u, ctx.s.units.filter(alive), pickDir(u, pick!));
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const e of foesOf(ctx.s, u)) damage(ctx, e, u.atk + (aw(u, 5) ? 2 : 0), { source: u, via: "ranged" });
  },
};

// ------------------------------------------------------------------ Peixes

/** Desfaz o Cordão de uma unidade (dos dois lados). */
function cut(s: BattleState, a: Unit): void {
  const b = a.cord ? byId(s, a.cord) : undefined;
  a.cord = undefined;
  if (b && b.cord === a.id) b.cord = undefined;
}

/** Cordões de pé do time de `u` (um por par). */
const cords = (s: BattleState, u: Unit) => s.units.filter((h) => alive(h) && isAlly(h, u) && h.cord && h.id < h.cord).length;

/** Rodada em que o Cordão da unidade foi feito (só a Peixes amarra, uma vez por turno). */
const cordAge = (h: Unit) => Number(h.flags?.find((f) => f.startsWith("nó@"))?.slice(3) ?? 0);

/**
 * Abre espaço para um Cordão novo entre `a` e `b`: desfaz o que existir (só há um por vez). Com o Nó
 * de Alrescha (6º Despertar) ficam até dois: o novo só desfaz o de `a` e `b` e, se ainda sobrarem
 * dois, o mais antigo.
 */
function untie(s: BattleState, u: Unit, a: Unit, b: Unit): void {
  if (!aw(u, 6)) {
    for (const h of s.units) if (h.cord && isAlly(h, u)) h.cord = undefined;
    return;
  }
  cut(s, a);
  cut(s, b);
  const pairs = s.units.filter((h) => isAlly(h, u) && h.cord && h.id < h.cord);
  if (pairs.length >= 2) cut(s, pairs.sort((x, y) => cordAge(x) - cordAge(y))[0]!);
}
function tie(ctx: Ctx, a: Unit, b: Unit): void {
  a.cord = b.id;
  b.cord = a.id;
  for (const h of [a, b]) h.flags = [...(h.flags ?? []).filter((f) => !f.startsWith("nó@")), `nó@${ctx.s.turn}`];
  ctx.events.push({ t: "buff", id: a.id, label: "Cordão" });
  ctx.events.push({ t: "buff", id: b.id, label: "Cordão" });
}

/** Dois aliados distintos (Castor e Pólux contam como um). */
function pairTargets(options: Unit[], s: BattleState, u: Unit, picks: Pos[]): Pos[] {
  if (picks.length === 0) return options.map(here);
  const first = allyAt(s, picks[0]!, u);
  return options.filter((o) => o !== first && o.id !== first?.twin).map(here);
}

/** Cordão: liga dois aliados a até 3 casas dela (Kuton, 1º Despertar: 4) e cura 2 cada um (Torcular, 2º: 3). */
const peixes: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "magic",
  targets: (s, u, picks) => pairTargets(alliesWithin(s, u, aw(u, 1) ? 4 : 3), s, u, picks),
  resolve(ctx, u, [first, second]) {
    const a = allyAt(ctx.s, first!, u);
    const b = allyAt(ctx.s, second!, u);
    if (!a || !b) return;
    attackFx(ctx, u, first!, "magic");
    attackFx(ctx, u, second!, "magic");
    if ([first!, second!].some((p) => manhattan(p, here(u)) > 3)) proc(ctx, u, 1);
    untie(ctx.s, u, a, b);
    if (aw(u, 2)) proc(ctx, u, 2);
    heal(ctx, a, aw(u, 2) ? 3 : 2, { source: u });
    heal(ctx, b, aw(u, 2) ? 3 : 2, { source: u });
    tie(ctx, a, b);
    if (cords(ctx.s, u) >= 2) proc(ctx, u, 6);
  },
};

/** Maré Viva: cura 4 (+1 a cada 10 níveis) todos os aliados e refaz o Cordão entre os dois que ela escolher (Alpherg, 5º: +1 e 1 de escudo). */
const peixesUlt: SkillLogic = {
  steps: 2,
  aim: "cell",
  style: "gold",
  targets: (s, u, picks) => pairTargets(alliesOf(s, u).filter((h) => h !== u), s, u, picks),
  resolve(ctx, u, [first, second]) {
    const a = allyAt(ctx.s, first!, u);
    const b = allyAt(ctx.s, second!, u);
    if (!a || !b) return;
    ctx.events.push({ t: "attack", id: u.id, to: here(u), style: "gold" });
    untie(ctx.s, u, a, b);
    if (aw(u, 5)) proc(ctx, u, 5);
    for (const h of alliesOf(ctx.s, u)) {
      if (h === u) continue;
      heal(ctx, h, (aw(u, 5) ? 5 : 4) + levelBonus(u), { source: u });
      if (aw(u, 5)) addShield(ctx, h, 1);
    }
    tie(ctx, a, b);
    if (cords(ctx.s, u) >= 2) proc(ctx, u, 6);
  },
};

// ------------------------------------------------------------------ Cruzeiro do Sul

/**
 * Cruz de Luz: 2 de escudo nele e nos aliados das quatro casas em cruz. Ginan (1º Despertar): até 2
 * casas em cruz. Imai (2º): 3 de escudo. Luz do Sul (6º): quem leva esse escudo causa +1 enquanto ele
 * durar (marca `cruz`, lida em `attackBonus`).
 */
const cruzeiro = selfCast("magic", (ctx, u) => {
  const reach = aw(u, 1) ? 2 : 1;
  const allies = DIRS.flatMap((d) => line(ctx.s, here(u), d, reach))
    .map((p) => allyAt(ctx.s, p, u))
    .filter((a): a is Unit => !!a);
  if (aw(u, 1) && DIRS.some((d) => line(ctx.s, here(u), d, 2).slice(1).some((p) => allyAt(ctx.s, p, u)))) proc(ctx, u, 1);
  if (aw(u, 2)) proc(ctx, u, 2);
  if (aw(u, 6)) proc(ctx, u, 6);
  for (const who of [u, ...new Set(allies)]) {
    addShield(ctx, who, aw(u, 2) ? 3 : 2);
    if (aw(u, 6)) setFlag(who, "cruz");
  }
});

/**
 * Cruzeiro: cancela todas as intenções inimigas desta rodada (Acrux, 5º: e os aliados ganham 2 de
 * escudo). No duelo, os heróis adversários perdem a ação na próxima vez do time deles (ainda podem
 * andar): a vez que vem depois desta, em que eles teriam respondido.
 */
const cruzeiroUlt = selfCast(
  "gold",
  (ctx, u) => {
    for (const intent of ctx.s.intents) ctx.events.push({ t: "stun", id: intent.unitId });
    ctx.s.intents = [];
    if (ctx.s.pvp) {
      for (const e of foesOf(ctx.s, u)) {
        if (e.side !== "hero" || hasFlag(e, LOSE_ACTION_FLAG)) continue;
        setFlag(e, LOSE_ACTION_FLAG);
        ctx.events.push({ t: "stun", id: e.id });
      }
    }
    if (!aw(u, 5)) return;
    proc(ctx, u, 5);
    for (const h of alliesOf(ctx.s, u)) addShield(ctx, h, 2);
  },
  (s) => !!s.pvp || s.intents.length > 0,
);

// ------------------------------------------------------------------ Dragão

/**
 * Thuban faz o corpo crescer até este tamanho (7 casas com a cabeça; Aldhibah, 5º Despertar: 9); dali
 * em diante ele só anda.
 */
const maxBody = (u: Unit) => (aw(u, 5) ? 8 : 6);

/** Até quantas partes coladas contam no aperto. */
const MAX_COIL = 4;

/** Quanto o aperto multiplica o ataque contra um inimigo colado em `n` partes: uma vez por parte, até 4. */
const coilFactor = (n: number) => Math.min(n, MAX_COIL);

/** Um jeito de o Dragão andar: o caminho da cabeça e as casas no fim (cabeça primeiro). */
interface Slither {
  head: Pos[];
  parts: Pos[];
}

/** Partes do Dragão (casas `parts`) coladas num inimigo. */
const coils = (parts: Pos[], e: Unit) => parts.filter((part) => cells(e).some((c) => manhattan(c, part) === 1)).length;

/** Quanto um aperto rende: a soma do multiplicador de cada inimigo colado (`coilFactor`). */
const squeezeValue = (s: BattleState, u: Unit, parts: Pos[]) => foesOf(s, u).reduce((sum, e) => sum + coilFactor(coils(parts, e)), 0);

/** Para cada casa aonde a cabeça chega, o jeito que aperta mais (no empate, o mais curto). */
function bestRoutes(s: BattleState, u: Unit, options: Slither[]): Map<string, Slither & { value: number }> {
  const best = new Map<string, Slither & { value: number }>();
  for (const option of options) {
    const k = key(option.head[option.head.length - 1]!);
    const value = squeezeValue(s, u, option.parts);
    const old = best.get(k);
    if (!old || value > old.value || (value === old.value && option.head.length < old.head.length)) best.set(k, { ...option, value });
  }
  return best;
}

/**
 * Aperto: todo inimigo colado no Dragão leva o ataque vezes as partes coladas nele (até 4: na curva, o
 * dobro; abraçado por 3 ou 4 partes, o triplo ou o quádruplo); com 2 ou mais, fica preso. Rastaban (3º
 * Despertar): com 2 ou mais, também fica atordoado. Eltanin (6º): +1 por parte colada. `bonus`: dano a
 * mais em cada inimigo apertado.
 */
function squeeze(ctx: Ctx, u: Unit, style: "magic" | "gold", bonus = 0): void {
  const parts = cells(u);
  const coiled = foesOf(ctx.s, u)
    .filter(alive)
    .map((e) => ({ e, n: coils(parts, e) }))
    .filter(({ n }) => n > 0);
  if (aw(u, 6) && coiled.length > 0) proc(ctx, u, 6);
  for (const { e, n } of coiled) {
    if (!alive(e)) continue;
    attackFx(ctx, u, here(e), style);
    if (n >= 2) {
      root(ctx, e);
      if (aw(u, 3)) {
        proc(ctx, u, 3);
        stun(ctx, e);
      }
    }
    const rings = aw(u, 6) ? Math.min(n, MAX_COIL) : 0;
    damage(ctx, e, u.atk * coilFactor(n) + rings + bonus, { source: u });
  }
}

/**
 * Enrosco: o Dragão sacode o corpo sem sair do lugar e aperta (`squeeze`). Onde ele se enrosca, quem
 * escolhe é o andar (ele anda como qualquer herói e o corpo vai atrás; ver `followBody`). Mira a própria cabeça.
 */
const dragao: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "magic",
  targets: (s, u) => (squeezeValue(s, u, cells(u)) > 0 ? [{ x: u.x, y: u.y }] : []),
  resolve(ctx, u) {
    squeeze(ctx, u, "magic");
  },
};

/** Thuban cresce: a cabeça avança 2 casas livres (1, se não houver a segunda) e a cauda fica onde está. */
function growRoutes(s: BattleState, u: Unit): Pos[][] {
  const open = (p: Pos) => inBounds(s, p) && !unitAt(s, p);
  const out: Pos[][] = [];
  for (const a of DIRS.map((d) => add(u, d)).filter(open)) {
    const further = DIRS.map((d) => add(a, d)).filter(open);
    if (further.length === 0) out.push([here(u), a]);
    for (const b of further) out.push([here(u), a, b]);
  }
  return out;
}

/** O Dragão ainda tem espaço para crescer. */
const canGrow = (u: Unit) => (u.body?.length ?? 0) < maxBody(u);

/**
 * Os jeitos do Thuban: crescendo (a cauda fica e cada passo vira corpo), ou, já do tamanho máximo, andando
 * 1 ou 2 casas como no andar (o corpo vai atrás).
 */
function thubanOptions(s: BattleState, u: Unit): Slither[] {
  if (stuck(u)) return [];
  if (canGrow(u)) return growRoutes(s, u).map((head) => ({ head, parts: [head[head.length - 1]!, ...head.slice(0, -1).reverse(), ...(u.body ?? [])] }));
  return [...reachable(s, u, 2).values()]
    .filter((head) => head.length > 1)
    .flatMap((head) => {
      const parts = followBody(s, u, head);
      return parts ? [{ head, parts }] : [];
    });
}

/**
 * Thuban (a regra quebrada: toda peça cabe numa casa): a cabeça avança 2 casas e a cauda fica, então o
 * Dragão cresce 2 casas até o fim da luta (até 7; Aldhibah, 5º Despertar: até 9, e o aperto fere +1).
 * Depois aperta como no Enrosco.
 */
const dragaoUlt: SkillLogic = {
  steps: 1,
  aim: "cell",
  style: "gold",
  targets: (s, u) => [...bestRoutes(s, u, thubanOptions(s, u)).values()].map(({ head }) => head[head.length - 1]!),
  resolve(ctx, u, [pick]) {
    const grow = canGrow(u);
    const best = bestRoutes(ctx.s, u, thubanOptions(ctx.s, u)).get(key(pick!));
    if (!best) return;
    moveAlong(ctx, u, best.head, { carried: true, grow });
    if (grow) {
      u.body = u.body!.slice(0, maxBody(u));
      ctx.events.push({ t: "buff", id: u.id, label: "Cresceu" });
    }
    if (aw(u, 5)) proc(ctx, u, 5);
    squeeze(ctx, u, "gold", aw(u, 5) ? 1 : 0);
  },
};

export const KITS6 = {
  aries: { skill: aries, ult: ariesUlt },
  touro: { skill: touro, ult: touroUlt },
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
