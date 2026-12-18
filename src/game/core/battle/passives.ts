import { DIRS, type Pos } from "../types";
import { addShield, applyPoison, aw, damage, heal, moveAlong, proc, push, venomTurns, type Ctx, type Via } from "./effects";
import { intentCells, threatens, venomWeaken } from "./enemyAi";
import {
  add,
  alive,
  alliesOf,
  backRowOf,
  byId,
  cells,
  dirToward,
  enemies,
  face,
  foesOf,
  forwardOf,
  inBounds,
  isAdjacent,
  isAlly,
  isFoe,
  manhattan,
  opposite,
  same,
  squadOf,
  teamOf,
  unitAt,
} from "./grid";
import { cleanse, fieldsOf, hasFlag, isMarked, isRooted, mark, setFlag, STATUS_TURNS, stun, weaken } from "./status";
import type { BattleState, Unit } from "./types";

/**
 * As passivas dos heróis, reunidas por momento do jogo: antes do dano (imunidades e bônus), depois do
 * dano, na queda, no abate, no início e no fim do turno do jogador. O resto do motor só chama estes
 * ganchos; cada regra fica num lugar só.
 */

const isHero = (u: Unit | undefined, kind?: string): u is Unit => !!u && u.side === "hero" && (!kind || u.kind === kind);
/** Heróis de pé deste tipo no time de `of` (a aliança é relativa: no duelo, cada time tem os seus). */
const alliedKind = (s: BattleState, of: Unit, kind: string) => alliesOf(s, of).filter((h) => isHero(h, kind));
/** Heróis de pé deste tipo no time adversário de `of`. */
const foeKind = (s: BattleState, of: Unit, kind: string) => foesOf(s, of).filter((h) => isHero(h, kind));
/** Aliados ("ally") ou adversários ("foe") de pé colados na unidade. */
const adjacentOf = (s: BattleState, u: Unit, rel: "ally" | "foe") =>
  s.units.filter((o) => alive(o) && o !== u && (rel === "ally" ? isAlly(o, u) : isFoe(o, u)) && isAdjacent(o, u));

// ------------------------------------------------------------------ antes do dano

/** Dano que não passa. Devolve o rótulo para o texto flutuante, ou null. */
export function immunity(ctx: Ctx, target: Unit, source: Unit | undefined, via: Via): string | null {
  const s = ctx.s;
  if (target.side !== "hero") return null;
  switch (target.kind) {
    case "leao":
      // Pele de Nemeia: só golpes colados ferem o Leão (nem colisão, nem veneno, nem nada de longe).
      return via === "melee" || via === "pure" ? null : "Pele de Nemeia";
    case "cancer":
      // Carapaça (a regra quebrada): o que vem pela frente é zerado.
      if (source && source !== target && via !== "collision" && via !== "poison" && via !== "pure" && fromFront(target, source)) return "Carapaça";
      return null;
    case "aries":
      // Velocino: com escudo, colisões não ferem.
      return via === "collision" && target.shield > 0 ? "Velocino" : null;
    case "lagarto":
      // Cauda Solta: o primeiro golpe colado da luta é ignorado.
      if (via === "melee" && source && isAdjacent(source, target) && !hasFlag(target, "caudaSolta")) {
        setFlag(target, "caudaSolta");
        return "Cauda Solta";
      }
      return null;
  }
  // Toalha de Nuvens (Mesa): aliado logo atrás dela, na mesma coluna, não leva dano de raio.
  if (via === "beam" && source && source.x === target.x) {
    const step = source.y < target.y ? -1 : 1;
    const before = unitAt(s, { x: target.x, y: target.y + step });
    if (isHero(before, "mesa") && before !== target && isAlly(before, target)) return "Toalha de Nuvens";
  }
  return null;
}

/** A fonte está à frente da unidade (na direção para onde ela olha). */
export function fromFront(u: Unit, source: Unit): boolean {
  const from = nearestCell(source, u);
  return dirToward(u, from) === (u.facing ?? 2);
}

/**
 * Dano a mais que o alvo leva, de qualquer fonte: Marcado, Laço Fraterno e Correntes do Mar. Os dois
 * últimos valem contra quem é adversário dos Gêmeos e da Andrômeda.
 */
export function takenBonus(s: BattleState, target: Unit, _via: Via): number {
  let bonus = isMarked(target) ? 1 : 0;
  // Laço Fraterno (Mebsuta, 3º Despertar dos Gêmeos: +2).
  if (betweenTwins(s, target)) bonus += foeKind(s, target, "gemeos").some((g) => aw(g, 3)) ? 2 : 1;
  // Correntes do Mar (6º Despertar da Andrômeda): inimigo preso leva +1.
  if (isRooted(target) && foeKind(s, target, "andromeda").some((a) => aw(a, 6))) bonus += 1;
  return bonus;
}

/** Laço Fraterno: o alvo está em linha entre as duas peças dos Gêmeos adversários. */
export function betweenTwins(s: BattleState, target: Unit): boolean {
  const pair = foeKind(s, target, "gemeos");
  if (pair.length < 2) return false;
  const [a, b] = pair as [Unit, Unit];
  const inside = (lo: number, hi: number, v: number) => v > Math.min(lo, hi) && v < Math.max(lo, hi);
  return cells(target).some(
    (c) => (a.x === b.x && c.x === a.x && inside(a.y, b.y, c.y)) || (a.y === b.y && c.y === a.y && inside(a.x, b.x, c.x)),
  );
}

/** Bônus de ataque de herói que valem para qualquer golpe ou tiro dele. */
export function attackBonus(s: BattleState, source: Unit, target: Unit): number {
  if (source.side !== "hero" || isAlly(source, target)) return 0;
  let bonus = 0;
  // Ponteiros (Centauro): aliados na mesma linha ou coluna que ele causam +1 (Rigil Kentaurus, 6º
  // Despertar: +2). Alnair (3º): o próprio Centauro também, quando um aliado está alinhado com ele.
  const aligned = (a: Unit, b: Unit) => a !== b && (a.x === b.x || a.y === b.y);
  const pointer = alliedKind(s, source, "centauro").find((c) => aligned(c, source) || (c === source && aw(c, 3) && alliesOf(s, source).some((h) => aligned(h, c))));
  if (pointer) bonus += aw(pointer, 6) ? 2 : 1;
  // Gemma (Coroa Boreal): enquanto tiver o escudo dela.
  if (hasFlag(source, "gemma") && source.shield > 0) bonus += 1;
  // Luz do Sul (6º Despertar do Cruzeiro do Sul): enquanto tiver o escudo da Cruz de Luz.
  if (hasFlag(source, "cruz") && source.shield > 0) bonus += 1;
  // Rastro (Popa): aliado logo à frente dela (acima, na mesma coluna; no time de cima do duelo, abaixo).
  if (alliedKind(s, source, "popa").some((p) => p !== source && same(add(p, forwardOf(p)), source))) bonus += 1;
  switch (source.kind) {
    case "baleia":
      // Mira: nas rodadas pares, +1 de dano (Mira Variável, 6º Despertar: em todas).
      if (s.turn % 2 === 0 || aw(source, 6)) bonus += 1;
      break;
    case "aguia":
      // Altitude: na fileira de trás (a do próprio time), +1 de ataque.
      if (source.y === backRowOf(s, source)) bonus += 1;
      break;
    case "cefeu":
      // Cefeida: Brilho (+1 de ataque) nas rodadas ímpares.
      if (s.turn % 2 === 1) bonus += 1;
      break;
    case "saco_de_carvao":
      // Arrependimento: +1 contra o Eclipse e os Eclipsados (todo inimigo é cria do Eclipse).
      if (target.side === "enemy") bonus += 1;
      break;
  }
  return bonus;
}

/**
 * Duelo: herói enfraquecido causa −1, e envenenado causa menos pela Peçonha do Escorpião adversário
 * (como a intenção inimiga no PvE, `intentDamage`).
 */
export function pvpPenalty(s: BattleState, source: Unit): number {
  return ((source.weak ?? 0) > 0 ? 1 : 0) + (source.poison > 0 ? venomWeaken(s, source) : 0);
}

/** Armadura do momento: a base mais as passivas que dependem da posição ou da rodada. */
export function armorOf(s: BattleState, u: Unit): number {
  let armor = u.armor;
  if (u.side !== "hero") return armor;
  switch (u.kind) {
    case "anta_do_norte":
      // Couro Grosso: com 2 ou mais inimigos colados, armadura 2.
      if (adjacentOf(s, u, "foe").length >= 2) armor = Math.max(armor, 2);
      break;
    case "triangulo_austral":
      // Tripé: com 2 ou mais aliados colados, armadura 2.
      if (adjacentOf(s, u, "ally").length >= 2) armor = Math.max(armor, 2);
      break;
    case "argo_navis":
      // Tripulação: +1 por aliado colado (até 2).
      armor += Math.min(2, adjacentOf(s, u, "ally").length);
      break;
    case "baleia":
      // Mira: nas rodadas ímpares, armadura 2 (Mira Variável, 6º Despertar: em todas).
      if (s.turn % 2 === 1 || aw(u, 6)) armor = Math.max(armor, 2);
      break;
  }
  // Estrela-Guia (Canopus, 6º Despertar da Argo Navis): aliados colados nela ganham +1.
  if (alliedKind(s, u, "argo_navis").some((a) => a !== u && aw(a, 6) && isAdjacent(a, u))) armor += 1;
  return armor;
}

/** Precisão (Buril) e Lâmina de Vidro (Microscópio): contra marcados, o escudo não protege. */
export function ignoresShield(s: BattleState, target: Unit, source: Unit | undefined): boolean {
  if (!source || source.side !== "hero" || !isMarked(target)) return false;
  if (source.kind === "buril") return true;
  const marker = target.markedBy ? byId(s, target.markedBy) : undefined;
  return !!marker && marker.side === "hero" && marker.kind === "microscopio" && isAlly(marker, source);
}

// ------------------------------------------------------------------ depois do dano

export function afterDamage(ctx: Ctx, target: Unit, source: Unit | undefined, dealt: number, via: Via, gross = dealt): void {
  stingBack(ctx, target, source);
  if (target.side !== "hero" || !alive(target)) return;
  const s = ctx.s;
  if (hasFlag(target, "gemma") && target.shield === 0) setFlag(target, "gemma", false);
  if (hasFlag(target, "cruz") && target.shield === 0) setFlag(target, "cruz", false);
  switch (target.kind) {
    case "hidra":
      // Cabeças: cada golpe de 3 ou mais (Minchir, 3º Despertar: 2 ou mais) dá +1 de ataque até o fim da luta.
      if (gross >= (aw(target, 3) ? 2 : 3)) {
        if (gross < 3) proc(ctx, target, 3);
        target.atk += 1;
        target.stacks = (target.stacks ?? 0) + 1;
        ctx.events.push({ t: "buff", id: target.id, label: "+1 ataque" });
      }
      break;
    case "ursa_maior":
      // Hibernação: uma vez por luta, com 30% do HP ou menos, ganha 3 de escudo.
      if (target.hp <= Math.floor(target.maxHp * 0.3) && !hasFlag(target, "hibernou")) {
        setFlag(target, "hibernou");
        // Hibernação Funda (Merak, 3º Despertar): 6 de escudo.
        if (aw(target, 3)) proc(ctx, target, 3);
        addShield(ctx, target, aw(target, 3) ? 6 : 3);
      }
      break;
    case "touro":
      // Fúria Rubra (Aldebaran, 6º Despertar): cada golpe inimigo soma +1 à próxima Chifrada (até +3).
      if (aw(target, 6) && source && isFoe(source, target) && via !== "poison") target.stacks = Math.min(3, (target.stacks ?? 0) + 1);
      break;
    case "peixe_voador": {
      // Escape: uma vez por rodada, depois de levar dano, anda 1 casa para longe do atacante.
      const tag = `escape@${s.turn}`;
      if (!source || dealt <= 0 || hasFlag(target, tag) || via === "poison") break;
      const away = dirToward(source, target);
      const to = add(target, away);
      if (!inBounds(s, to) || unitAt(s, to) || isRooted(target)) break;
      target.flags = [...(target.flags ?? []).filter((f) => !f.startsWith("escape@")), tag];
      moveAlong(ctx, target, [{ x: target.x, y: target.y }, to]);
      break;
    }
  }
}

/**
 * Peçonha (a regra que o Escorpião ★6 quebra: só se age no próprio turno). Inimigo colado que o
 * atinge é envenenado na hora, se o Escorpião continuar de pé. Raios de longe não contam.
 */
function stingBack(ctx: Ctx, target: Unit, source: Unit | undefined): void {
  if (target.side !== "hero" || target.kind !== "escorpiao" || !alive(target)) return;
  if (!source || !isFoe(source, target) || !alive(source) || !isAdjacent(source, target)) return;
  const to = nearestCell(source, target);
  face(target, target, to);
  ctx.events.push({ t: "attack", id: target.id, to, style: "melee" });
  applyPoison(ctx, source, venomTurns(target), target);
}

/** A casa do inimigo (que pode ter 2×2) mais perto de quem o ataca. */
function nearestCell(of: Unit, from: Pos): Pos {
  return cells(of).sort((a, b) => manhattan(a, from) - manhattan(b, from))[0]!;
}

// ------------------------------------------------------------------ queda e abate

/**
 * Cinzas (Fênix): 3 de dano nos inimigos colados e 2 de cura nos aliados colados (γ Phe, 2º
 * Despertar: 4 e 3). Também na volta do Renascer (6º), em `supernova`.
 */
export function ashes(ctx: Ctx, fenix: Unit): void {
  const s = ctx.s;
  const hot = aw(fenix, 2);
  if (hot) proc(ctx, fenix, 2);
  for (const e of foesOf(s, fenix)) if (isAdjacent(e, fenix)) damage(ctx, e, hot ? 4 : 3, { source: fenix, via: "pure" });
  for (const h of alliesOf(s, fenix)) if (h !== fenix && isAdjacent(h, fenix)) heal(ctx, h, hot ? 3 : 2, { source: fenix });
}

/** Alguém caiu (herói, inimigo ou bloco). */
export function onDeath(ctx: Ctx, victim: Unit, source: Unit | undefined): void {
  const s = ctx.s;
  if (victim.side === "hero") {
    // Cinzas (Fênix): ao cair, explode.
    if (victim.kind === "fenix") ashes(ctx, victim);
    // Promessa (Cabeleira de Berenice): quando um aliado cai, as curas dela ganham +2.
    for (const c of alliedKind(s, victim, "cabeleira_de_berenice")) {
      if (c === victim || hasFlag(c, "promessa")) continue;
      setFlag(c, "promessa");
      ctx.events.push({ t: "buff", id: c.id, label: "Promessa" });
    }
  }
  // Lapidar (Escultor): bloco destruído fere 1 os inimigos vizinhos.
  if (victim.side === "neutral" && victim.kind === "bloco") {
    const owner = victim.owner ? byId(s, victim.owner) : undefined;
    for (const e of owner ? foesOf(s, owner) : enemies(s)) if (isAdjacent(e, victim)) damage(ctx, e, 1, { source: owner && alive(owner) ? owner : undefined, via: "pure" });
  }
  void source;
}

/** Abate feito por um herói: Caçada do Órion, Coração Rubro do Escorpião, Trabalhos do Hércules. */
export function onKill(ctx: Ctx, source: Unit, victim: Unit): void {
  // Caçada: o primeiro abate do Órion no turno devolve a ação dele. No duelo, uma vez por rodada, e
  // só na ativação dele.
  const hunt = `caçada@${ctx.s.turn}`;
  const pvp = ctx.s.pvp;
  const canHunt = pvp ? pvp.active === source.id && !hasFlag(source, hunt) : !ctx.s.huntUsed;
  if (source.kind === "orion" && ctx.s.phase === "player" && canHunt && alive(source)) {
    if (pvp) source.flags = [...(source.flags ?? []).filter((f) => !f.startsWith("caçada@")), hunt];
    else ctx.s.huntUsed = true;
    source.acted = false;
    ctx.events.push({ t: "refund", id: source.id });
    // Rigel (2º Despertar): volta também a andar.
    if (aw(source, 2)) {
      source.mp = Math.max(source.mp, 2);
      proc(ctx, source, 2);
      ctx.events.push({ t: "buff", id: source.id, label: "+2 mov" });
    }
  }
  // Antares (6º Despertar): o veneno salta para os vizinhos da vítima e a carga volta.
  if (source.kind === "escorpiao" && aw(source, 6)) {
    proc(ctx, source, 6);
    for (const e of foesOf(ctx.s, source)) if (isAdjacent(e, victim)) applyPoison(ctx, e, venomTurns(source), source);
    if (source.ultCost > 0 && alive(source)) {
      source.ult = Math.min(source.ultCost, source.ult + 2);
      ctx.events.push({ t: "buff", id: source.id, label: "+2 carga" });
    }
  }
  if (source.kind === "hercules" && alive(source)) {
    // Pele do Leão (Rutilicus, 2º Despertar): 2 de escudo por abate.
    if (aw(source, 2)) {
      proc(ctx, source, 2);
      addShield(ctx, source, 2);
    }
    // Trabalhos: cada abate dá +1 de ataque, até +3 (Rasalgethi, 3º Despertar: +5).
    const labors = source.stacks ?? 0;
    if (labors < (aw(source, 3) ? 5 : 3)) {
      if (labors >= 3) proc(ctx, source, 3);
      source.stacks = labors + 1;
      source.atk += 1;
      ctx.events.push({ t: "buff", id: source.id, label: "+1 ataque" });
    }
  }
}

// ------------------------------------------------------------------ esquadrão e turnos

/** Bônus que dependem de quem está no esquadrão: aplicados uma vez, ao montar a luta (cada time com o seu). */
export function applySquadBonuses(s: BattleState): void {
  for (const side of [0, 1] as const) squadBonuses(squadOf(s, side));
}

function squadBonuses(team: Unit[]): void {
  const has = (...kinds: string[]) => team.some((h) => kinds.includes(h.kind));
  for (const u of team) {
    switch (u.kind) {
      case "caes_de_caca": // Coleira
        if (has("boieiro")) u.move += 1;
        break;
      case "cavalo_menor": // Potro
        if (has("pegaso")) u.atk += 1;
        break;
      case "coroa_austral": // Louros
        if (has("sagitario")) u.armor += 1;
        break;
      case "quilha": // Canopus
        if (has("popa", "vela", "argo_navis")) u.armor += 1;
        break;
      case "leao_menor": // Filhote
        if (has("leao")) {
          u.atk += 1;
          u.move += 1;
        }
        break;
      case "dourado": // Perseguição
        if (has("peixe_voador", "peixe_austral")) u.atk += 1;
        break;
    }
  }
}

/** Movimento a mais no início do turno. */
export function moveBonus(s: BattleState, u: Unit): number {
  let bonus = 0;
  // Rumo Sul (Cruzeiro do Sul): aliados que começam o turno na mesma coluna dele (Gacrux, 3º Despertar: +2).
  const guide = alliedKind(s, u, "cruzeiro_do_sul").find((c) => c !== u && c.x === u.x);
  if (guide) bonus += aw(guide, 3) ? 2 : 1;
  const foes = foesOf(s, u);
  switch (u.kind) {
    case "cao_maior": // Faro: +1 por inimigo ferido (até +2; Mirzam, 1º Despertar: até +3)
      bonus += Math.min(aw(u, 1) ? 3 : 2, foes.filter((e) => e.hp < e.maxHp).length);
      break;
    case "ema": // Pernas Longas (Choo, 1º Despertar: +3)
      if (adjacentOf(s, u, "foe").length === 0) bonus += aw(u, 1) ? 3 : 2;
      break;
    case "gemeos": // Passo Gêmeo (Alzirr, 1º Despertar)
    case "pegaso": // Casco Ligeiro (Algenib, 3º Despertar)
      if (aw(u, u.kind === "gemeos" ? 1 : 3)) bonus += 1;
      break;
    case "dragao": // Bote Longo (Grumium, 1º Despertar)
      if (aw(u, 1)) bonus += 1;
      break;
    case "indio": // Mata Fechada
      if (adjacentOf(s, u, "ally").length === 0) bonus += 1;
      break;
    case "veado": // Arisco
      if (adjacentOf(s, u, "foe").length > 0) bonus += 1;
      break;
    case "lobo": // Faro de Sangue
      if (foes.some((e) => e.hp < e.maxHp)) bonus += 1;
      break;
    case "cao_menor": // Procyon: no primeiro turno da luta
      if (s.turn === 1) bonus += 2;
      break;
  }
  return bonus;
}

/** O inimigo vai atacar uma casa ocupada por esta unidade nesta rodada. */
export function aimsAt(s: BattleState, enemyId: string, u: Unit): boolean {
  const intent = s.intents.find((i) => i.unitId === enemyId);
  if (!intent || !threatens(intent.kind)) return false;
  const hit = intentCells(s, intent);
  return hit.some((c) => cells(u).some((p) => p.x === c.x && p.y === c.y));
}

/**
 * `e` mira `w` nesta rodada. Na expedição, pela intenção telegrafada; no duelo, não há intenção: mirou
 * quem já atingiu `w` com uma habilidade desde o começo da vez do time de `w` (`Unit.aimedBy`, que o
 * motor anota).
 */
export function aimsOn(s: BattleState, e: Unit, w: Unit): boolean {
  return s.pvp ? !!w.aimedBy?.includes(e.id) : aimsAt(s, e.id, w);
}

/**
 * Olho de Aldebaran (Touro) e Olhos de Argos (Pavão): quem os mira fica marcado. Olhar Feroz (Elnath,
 * 2º Despertar do Touro): quem mira o Touro também fica enfraquecido.
 */
export function markAimers(ctx: Ctx): void {
  for (const e of ctx.s.units) if (alive(e)) markAimer(ctx, e);
}

/** O Olho de Aldebaran e os Olhos de Argos para uma unidade só (no duelo, logo depois de ela agir). */
export function markAimer(ctx: Ctx, e: Unit): void {
  const s = ctx.s;
  const watchers = s.units.filter((w) => alive(w) && (isHero(w, "touro") || isHero(w, "pavao")) && isFoe(w, e));
  if (watchers.length === 0) return;
  if ((e.marked ?? 0) < STATUS_TURNS) {
    const by = watchers.find((w) => aimsOn(s, e, w));
    if (by) mark(ctx, e, by);
  }
  if ((e.weak ?? 0) > 0) return;
  const bull = watchers.find((w) => w.kind === "touro" && aw(w, 2) && aimsOn(s, e, w));
  if (!bull) return;
  proc(ctx, bull, 2);
  weaken(ctx, e);
}

/**
 * Começo do turno do jogador: devolve ação e movimento e dispara as passivas de início de turno. No
 * duelo, roda uma vez para cada time (`who`).
 */
export function startPlayerTurn(ctx: Ctx, who: 0 | 1 = 0): void {
  const s = ctx.s;
  const team = squadOf(s, who);
  // Fumaça Sagrada (Altar): se não andou no turno passado, os aliados colados ganham 1 de escudo.
  for (const u of team) {
    if (u.kind === "altar" && hasFlag(u, "parado")) for (const a of adjacentOf(s, u, "ally")) addShield(ctx, a, 1);
  }
  // Muda de Pele (Serpente): antes de o atordoado perder a ação.
  for (const u of team) {
    if (u.kind === "serpente" && (u.poison > 0 || (u.stunned ?? 0) > 0 || (u.rooted ?? 0) > 0)) {
      cleanse(ctx, u, ["poison", "stunned", "rooted"]);
      addShield(ctx, u, 1);
    }
  }
  for (const u of team) {
    u.acted = false;
    u.anchored = false;
    u.walked = 0;
    // Capacete de Hades (Perseu): o sumiço vale só para a rodada que os inimigos já planejaram. No
    // duelo, vale a rodada seguinte inteira: quem o desfaz é o fim dela (`hades@<rodada>`).
    if (u.kind === "perseu" && !s.pvp) u.hidden = false;
    u.mp = u.move + moveBonus(s, u);
    if (u.stunned === 2) {
      u.acted = true;
      u.stunned = 1;
    }
  }
  for (const u of team) {
    switch (u.kind) {
      case "cancer": {
        // Colmeia: aliado logo atrás do Câncer ganha 1 de escudo (Asellus Borealis, 1º Despertar: 2).
        const behind = unitAt(s, add(u, opposite(u.facing ?? 2)));
        if (isHero(behind) && behind !== u && isAlly(behind, u)) addShield(ctx, behind, aw(u, 1) ? 2 : 1);
        break;
      }
      case "boieiro": {
        // Arcturo: 1 de escudo por inimigo que o mira. Arcturus (6º Despertar): os aliados colados
        // ganham o escudo das miras que recebem.
        const guarded = aw(u, 6) ? [u, ...adjacentOf(s, u, "ally")] : [u];
        for (const h of guarded) {
          const aiming = foesOf(s, u).filter((e) => aimsOn(s, e, h)).length;
          if (aiming === 0) continue;
          if (h !== u) proc(ctx, u, 6);
          addShield(ctx, h, aiming);
        }
        break;
      }
      case "homem_velho": {
        // Verão: o aliado mais ferido ganha 1 de escudo (Alcyone, 2º Despertar: 2). Rigel (6º): todos
        // os feridos.
        const hurt = alliesOf(s, u)
          .filter((h) => h.hp < h.maxHp)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const warmed = aw(u, 6) ? hurt : hurt.slice(0, 1);
        if (warmed.length > 1) proc(ctx, u, 6);
        for (const h of warmed) addShield(ctx, h, aw(u, 2) ? 2 : 1);
        break;
      }
      case "aguia":
        // Ninho Alto (Alshain, 2º Despertar): na fileira de trás (a do próprio time), 1 de escudo.
        if (aw(u, 2) && u.y === backRowOf(s, u)) {
          proc(ctx, u, 2);
          addShield(ctx, u, 1);
        }
        break;
      case "hidra":
        // Regeneração (Zhang, 2º Despertar).
        if (aw(u, 2) && u.hp < u.maxHp) {
          proc(ctx, u, 2);
          heal(ctx, u, 2, { source: u });
        }
        break;
      case "perseu":
        // Escudo de Atena (Atik, 2º Despertar).
        if (aw(u, 2)) addShield(ctx, u, 1);
        break;
      case "grou":
        // Vigília: sem inimigo colado, 1 de escudo.
        if (adjacentOf(s, u, "foe").length === 0) addShield(ctx, u, 1);
        break;
      case "tucano":
        // Colorido: os inimigos colados ficam marcados.
        for (const e of adjacentOf(s, u, "foe")) mark(ctx, e, u);
        break;
      case "vela":
        // Pulsar: a cada 2 rodadas, empurra 1 casa os inimigos colados.
        if (s.turn % 2 === 0) {
          for (const d of DIRS) {
            const e = unitAt(s, add(u, d));
            if (e && isFoe(e, u)) push(ctx, e, d, { source: u });
          }
        }
        break;
    }
  }
}

/** Fim do turno do jogador (antes da fase inimiga). No duelo, roda uma vez para cada time (`who`). */
export function endPlayerTurn(ctx: Ctx, who: 0 | 1 = 0): void {
  const s = ctx.s;
  for (const u of squadOf(s, who)) {
    switch (u.kind) {
      case "cocheiro":
        // Cabritos: terminando colado em 2 aliados, ganha 1 de escudo.
        if (adjacentOf(s, u, "ally").length >= 2) addShield(ctx, u, 1);
        break;
      case "camaleao":
        // Camuflagem: se não agiu, nenhum inimigo o mira na próxima rodada.
        u.hidden = !u.acted;
        break;
      case "altar":
        setFlag(u, "parado", (u.walked ?? 0) === 0);
        break;
      case "telescopio":
        // Foco: conta as rodadas seguidas sem andar.
        u.stacks = (u.walked ?? 0) === 0 ? Math.min(2, (u.stacks ?? 0) + 1) : 0;
        break;
    }
  }
  // Fonte do Pégaso: aliado que termina o turno nela se cura (Matar, 2º Despertar: e ganha 1 de escudo).
  // Cada fonte cura o time do Pégaso que a criou, no fim do turno desse time.
  for (const f of fieldsOf(s, "fonte")) {
    const owner = byId(s, f.owner);
    if ((owner ? teamOf(owner) : 0) !== who) continue;
    for (const c of f.cells) {
      const ally = unitAt(s, c);
      const live = owner && alive(owner) ? owner : undefined;
      if (!isHero(ally) || (owner && !isAlly(ally, owner))) continue;
      heal(ctx, ally, f.power ?? 3, { source: live });
      if (!live || !aw(live, 2)) continue;
      proc(ctx, live, 2);
      addShield(ctx, ally, 1);
    }
  }
  // Abraço Imortal (Pollux, 6º Despertar dos Gêmeos): quem fica entre os irmãos perde o ataque.
  const twins = squadOf(s, who).filter((h) => h.kind === "gemeos");
  if (twins.length === 2 && aw(twins[0]!, 6)) {
    const caught = foesOf(s, twins[0]!).filter((e) => betweenTwins(s, e));
    if (caught.length > 0) proc(ctx, twins[0]!, 6);
    for (const e of caught) stun(ctx, e);
  }
}

/** Inimigos só miram quem pode ser mirado (Camuflagem do Camaleão, Polo Discreto do Oitante). */
export function targetable(s: BattleState, u: Unit): boolean {
  if (u.side !== "hero") return true;
  if (u.hidden) return false;
  if (u.kind === "oitante") return !alliesOf(s, u).some((h) => h !== u && h.side === "hero" && h.kind !== "oitante" && !h.hidden);
  return true;
}
