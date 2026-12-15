import { ArrowDownToLine, ChevronsRight, Columns3, Crosshair, Expand, Flame, Magnet, MoveVertical, Rocket, ShieldPlus, Sun, Swords, Zap, type LucideIcon } from "lucide-react";
import {
  BEAMED,
  cells,
  DWARF_SHIELD,
  forecastIntent,
  intentCells,
  intentDamage,
  quasarCharging,
  scaledDamage,
  threatens,
  type BattleState,
  type Intent,
  type Unit,
} from "../game/core/battle";
import type { HeroId } from "../game/data/heroes";

/**
 * O que a interface da batalha precisa saber para explicar o tabuleiro: em que ordem os inimigos
 * atacam, quem cada ataque vai atingir e um resumo curto de cada habilidade.
 */

export const INTENT_ICON: Record<Intent["kind"], LucideIcon> = {
  strike: Swords,
  beam: Zap,
  pull: Magnet,
  umbra: ArrowDownToLine,
  corona: Sun,
  charge: Rocket,
  lob: Crosshair,
  twin: MoveVertical,
  shield: ShieldPlus,
  repel: Expand,
  flare: Flame,
  bash: ChevronsRight,
  wide: Columns3,
};

export const INTENT_LABEL: Record<Intent["kind"], string> = {
  strike: "Golpe",
  beam: "Laser",
  pull: "Atração",
  umbra: "Umbra",
  corona: "Corona",
  charge: "Investida",
  lob: "Queda",
  twin: "Feixe duplo",
  shield: "Escudo",
  repel: "Repulsão",
  flare: "Leque",
  bash: "Encontrão",
  wide: "Raio largo",
};

/** Intenções que miram uma direção (a frase mostra a seta). */
const POINTED = new Set<Intent["kind"]>(["strike", "beam", "charge", "lob", "twin", "flare", "bash", "wide"]);

export const ARROW = ["↑", "→", "↓", "←"] as const;

/** Um estado na peça: o ícone curto da plaquinha e a explicação da ficha. */
export interface StatusInfo {
  key: "poison" | "rooted" | "marked" | "stunned" | "weak" | "hidden" | "anchored" | "cord" | "charging";
  icon: string;
  label: string;
  /** Rodadas que faltam, quando o estado conta rodadas. */
  turns?: number;
  desc: string;
}

/** Os estados da unidade, na ordem em que aparecem na plaquinha e na ficha. */
export function unitStatuses(u: Unit): StatusInfo[] {
  const out: StatusInfo[] = [];
  if (u.poison > 0) out.push({ key: "poison", icon: "☠", label: "Veneno", turns: u.poison, desc: "Leva 2 de dano no fim de cada rodada." });
  if ((u.rooted ?? 0) > 0) out.push({ key: "rooted", icon: "⊗", label: "Preso", turns: u.rooted, desc: "Não anda e não pode ser deslocado." });
  if ((u.marked ?? 0) > 0) out.push({ key: "marked", icon: "◎", label: "Marcado", turns: u.marked, desc: "Leva +1 de dano de qualquer fonte." });
  if ((u.stunned ?? 0) > 0) out.push({ key: "stunned", icon: "✶", label: "Atordoado", desc: "Perde o próximo ataque." });
  if ((u.weak ?? 0) > 0) out.push({ key: "weak", icon: "↓", label: "Intimidado", turns: u.weak, desc: "Causa −1 de dano nesta rodada." });
  if (u.hidden) out.push({ key: "hidden", icon: "◌", label: "Camuflado", desc: "Nenhum inimigo pode mirá-lo nesta rodada." });
  if (u.anchored) out.push({ key: "anchored", icon: "⊥", label: "Fixo", desc: "Não pode ser deslocado até o próximo turno." });
  if (u.cord) out.push({ key: "cord", icon: "∞", label: "Cordão", desc: "Divide dano, cura e escudo com o aliado ligado." });
  if (u.side === "enemy" && quasarCharging(u)) out.push({ key: "charging", icon: "◔", label: "Carregando", desc: "Não ataca nesta rodada; dispara o Raio Largo na próxima." });
  return out;
}

/** Sabedoria (Coruja): a intenção da próxima rodada do inimigo que ela marcou, ou `null`. */
export function owlForecast(s: BattleState, u: Unit): Intent | null {
  if (u.side !== "enemy" || u.hp <= 0 || !((u.marked ?? 0) > 0) || !u.markedBy) return null;
  const owl = s.units.find((o) => o.id === u.markedBy);
  if (!owl || owl.hp <= 0 || owl.side !== "hero" || owl.kind !== "coruja") return null;
  return forecastIntent(s, u.id);
}

export interface IntentInfo {
  intent: Intent;
  unit: Unit;
  /** 1, 2, 3…: a ordem em que os ataques acontecem no fim do turno. */
  order: number;
  damage: number;
  /** Heróis que estão hoje nas casas atingidas. */
  heroesHit: Unit[];
  /** Inimigos que o próprio ataque acerta (o laser não poupa ninguém). */
  enemiesHit: Unit[];
  /** Heróis colados na casa da Queda do Meteoro: vão ser jogados 1 casa para fora. */
  scattered: Unit[];
  /** Já aconteceu nesta fase inimiga. */
  done: boolean;
  /** É o ataque acontecendo agora. */
  current: boolean;
}

/** As intenções vivas, na ordem em que vão acontecer. */
export function intentQueue(state: BattleState): IntentInfo[] {
  const out: IntentInfo[] = [];
  const enemyPhase = state.phase === "enemy";
  state.intents.forEach((intent, index) => {
    const unit = state.units.find((u) => u.id === intent.unitId);
    if (!unit || unit.hp <= 0) return;
    const cells = intentCells(state, intent);
    const at = (u: Unit) => cells.some((c) => c.x >= u.x && c.x < u.x + u.size && c.y >= u.y && c.y < u.y + u.size);
    const living = state.units.filter((u) => u.hp > 0 && u.id !== unit.id);
    out.push({
      intent,
      unit,
      order: out.length + 1,
      damage: intentDamage(state, unit),
      heroesHit: threatens(intent.kind) ? living.filter((u) => u.side === "hero" && at(u)) : [],
      // Inimigos na área: os que o ataque fere por tabela, ou os aliados que a Anã Branca protege.
      enemiesHit: threatens(intent.kind) || intent.kind === "shield" ? living.filter((u) => u.side === "enemy" && at(u)) : [],
      scattered:
        intent.kind === "lob" && cells[0]
          ? living.filter((u) => u.side === "hero" && Math.abs(u.x - cells[0]!.x) + Math.abs(u.y - cells[0]!.y) === 1)
          : [],
      done: enemyPhase && index < state.enemyCursor - 1,
      current: enemyPhase && index === state.enemyCursor - 1,
    });
  });
  return out;
}

/** Quanto de dano as intenções atuais vão causar nesta unidade (o corpo do Dragão conta, com as Escamas). */
export function threatOn(state: BattleState, id: string): number {
  const unit = state.units.find((u) => u.id === id);
  if (!unit || unit.hp <= 0) return 0;
  const own = cells(unit);
  let total = 0;
  for (const intent of state.intents) {
    const attacker = state.units.find((u) => u.id === intent.unitId);
    if (!attacker || attacker.hp <= 0 || !threatens(intent.kind)) continue;
    const area = intentCells(state, intent);
    if (!own.some((o) => area.some((c) => c.x === o.x && c.y === o.y))) continue;
    total += scaledDamage(unit, intentDamage(state, attacker), area, BEAMED.has(intent.kind));
  }
  return total;
}

/** Dano que um ataque inimigo faria numa casa (para avisar antes de mover para lá). */
export function threatAt(state: BattleState, cell: { x: number; y: number }): number {
  let total = 0;
  for (const intent of state.intents) {
    const attacker = state.units.find((u) => u.id === intent.unitId);
    if (!attacker || attacker.hp <= 0 || !threatens(intent.kind)) continue;
    if (intentCells(state, intent).some((c) => c.x === cell.x && c.y === cell.y)) total += intentDamage(state, attacker);
  }
  return total;
}

/** Frase do ataque: "Golpe ↓ · 4 de dano no Lince". */
export function intentSentence(info: IntentInfo, names: (u: Unit) => string): string {
  const kind = info.intent.kind;
  const dir = POINTED.has(kind) ? ` ${ARROW[info.intent.dir]}` : "";
  const label = `${INTENT_LABEL[kind]}${dir}`;
  if (kind === "pull") return `${label}: puxa em cruz e fere quem terminar colado`;
  if (kind === "repel") return `${label}: empurra em cruz; quem bater leva ${info.damage + 1}`;
  if (kind === "shield") {
    const allies = info.enemiesHit.map(names);
    return allies.length === 0 ? `${label}: nenhum aliado colado` : `${label} · +${DWARF_SHIELD} no ${allies.join(" e no ")}`;
  }
  const who = info.heroesHit.map(names);
  const target = who.length === 0 ? "sem herói na mira" : `no ${who.join(" e no ")}`;
  const scattered = info.scattered.map(names);
  const extra =
    kind === "charge" || kind === "bash"
      ? who.length
        ? " e empurra"
        : ""
      : kind === "lob" && scattered.length
        ? `; joga o ${scattered.join(" e o ")} para fora`
        : "";
  return `${label} · ${info.damage} de dano ${target}${extra}`;
}

/**
 * Resumo da habilidade em etiquetas curtas (o texto completo fica na ficha). `dmg` é o ataque atual
 * da unidade, para a etiqueta mostrar o número de verdade.
 */
export function skillTags(heroId: HeroId, slot: "skill" | "ult", unit: Unit): string[] {
  const atk = unit.atk;
  // Curas fixas das ults crescem +1 a cada 10 níveis; o 5º Despertar mexe no número de várias ults.
  const lv = Math.floor((unit.level ?? 1) / 10);
  const a5 = (unit.awakening ?? 0) >= 5;
  // Puxões e empurrões ferem com metade do ataque (Diphda e Muphrid: inteiro; Aldebaran: +2).
  const half = Math.ceil(atk / 2);
  const a2 = (unit.awakening ?? 0) >= 2;
  const a3 = (unit.awakening ?? 0) >= 3;
  const tags: Record<HeroId, { skill: string[]; ult?: string[] }> = {
    lince: { skill: ["avança 2", `${atk} dano`, "empurra"] },
    flecha: { skill: ["linha · 4 casas", `${atk} dano`] },
    corvo: { skill: ["corpo a corpo", `${atk} dano`, "+2 se isolado"] },
    lira: { skill: [`cura ${4 + Math.floor((unit.level ?? 1) / 10)}`, "até 3 casas"] },
    cisne: { skill: ["empurra os vizinhos", `${atk} dano`, "colisão +1"] },
    escorpiao: { skill: ["corpo a corpo", `${atk} dano`, "veneno"], ult: ["salta", `${2 * atk} dano`, `executa ≤${a5 ? 40 : 30}%`] },
    cassiopeia: { skill: ["troca 2 unidades", "até 3 casas"], ult: ["gira 3×3", "vira a mira", `${atk} em quem gira`] },
    orion: { skill: ["raio · 5 casas", `${atk} dano`, "perfura"], ult: ["3 tiros", `${atk} dano cada`] },
    // ★3
    escudo: { skill: ["+3 escudo"] },
    lebre: { skill: ["corpo a corpo", `${atk} dano`, "recua 1"] },
    mosca: { skill: ["corpo a corpo", `${atk} dano`, "marca"] },
    pomba: { skill: ["cura 3", "até 2 casas"] },
    raposa: { skill: ["troca com vizinho"] },
    taca: { skill: ["cura 2 vizinho", "cura 2 em si"] },
    triangulo: { skill: ["linha · 3 casas", `${atk} dano`, "empurra"] },
    // ★4
    altar: { skill: ["−2 HP em si", "cura 4", "até 3 casas"] },
    anta_do_norte: { skill: ["empurra os inimigos colados"] },
    ave_do_paraiso: { skill: ["cura 2", "aliados colados"] },
    buril: { skill: ["corpo a corpo", `${atk} dano`, "marca"] },
    bussola: { skill: ["vira um inimigo", "até 3 casas", "vira a mira", "marca"] },
    cabeleira_de_berenice: { skill: ["cura 3", "até 2 casas"] },
    caes_de_caca: { skill: ["corpo a corpo", `${atk} dano`, "+1 em dupla"] },
    camaleao: { skill: ["puxa 2", "linha · 3 casas"] },
    cao_menor: { skill: ["+2 escudo", "provoca colados"] },
    cavalo_menor: { skill: ["corpo a corpo", `${atk} dano`, "empurra"] },
    cerbero: { skill: ["3 casas da frente", `${atk} dano`] },
    cocheiro: { skill: ["anda 3 em linha", `${atk} dano`] },
    compasso: { skill: ["gira um colado", "horário"] },
    coroa_austral: { skill: ["+1 escudo", "em si e nos colados"] },
    coroa_boreal: { skill: ["+3 escudo", "até 3 casas", "+1 dano"] },
    coruja: { skill: ["linha · 4 casas", `${atk} dano`, "marca"] },
    dourado: { skill: ["linha", `${atk} dano`, "ricocheteia"] },
    eridano: { skill: ["leva 2 casas", "até 3 casas"] },
    escultor: { skill: ["bloco de pedra", "3 HP"] },
    esquadro: { skill: ["empurra de lado", "atordoa se bater"] },
    fornalha: { skill: ["até 3 casas", `${2 + ((unit.walked ?? 0) === 0 ? 1 : 0)} dano`, "1 nos vizinhos"] },
    gato: { skill: ["corpo a corpo", `${atk} dano`, "+2 se andou 3"] },
    girafa: { skill: ["linha · 3 casas", `${atk} dano`, "por cima"] },
    golfinho: { skill: ["troca com aliado", "cura 2"] },
    grou: { skill: ["troca com colado", "cura 2 os dois"] },
    hidra_macho: { skill: ["corpo a corpo", `${atk} dano`, "marca"] },
    indio: { skill: ["linha", `${atk} dano`, "+2 se andou"] },
    lagarto: { skill: ["+2 escudo", "empurra colado"] },
    leao_menor: { skill: ["corpo a corpo", `${atk} dano`, "+1 em marcado"] },
    lobo: { skill: ["corpo a corpo", `${atk} dano`, "+1 por aliado"] },
    maquina_pneumatica: { skill: ["puxa para uma casa", "até 3 casas"] },
    mesa: { skill: ["+3 escudo", "fixo"] },
    microscopio: { skill: ["marca", "até 4 casas"] },
    nuvens_de_magalhaes: { skill: ["névoa 2×2", "raios só 2 casas"] },
    oitante: { skill: ["aliado anda 2", "até 3 casas"] },
    pavao: { skill: ["+2 escudo", "provoca até 2"] },
    peixe_austral: { skill: ["linha", `${atk} dano`, "empurra"] },
    peixe_voador: { skill: ["salta 1", `${atk} dano`] },
    pintor: { skill: ["tela até 3 casas", "prende", "2 dano"] },
    popa: { skill: ["linha · 4 casas", `${atk} dano`, "puxa 1"] },
    quadrante_mural: { skill: ["3 alvos", "até 4 casas", "1 dano"] },
    quilha: { skill: ["+2 escudo", "empurra colado"] },
    relogio: { skill: ["ataca por último", "−1 dano"] },
    reticulo: { skill: ["até 3 casas", `${atk} dano`, "fora de linha"] },
    saco_de_carvao: { skill: ["breu até 3 casas", "para tiros"] },
    serpente: { skill: ["corpo a corpo", `${atk} dano`, "veneno"] },
    sextante: { skill: ["alinhado a aliado", `${atk} dano`] },
    telescopio: { skill: ["linha · 3+ casas", `${atk} dano`] },
    triangulo_austral: { skill: ["+1 escudo", "em si e em 2"] },
    tucano: { skill: ["até 2 em linha", `${atk} dano`] },
    unicornio: { skill: ["cura 3 colado", "tira veneno"] },
    veado: { skill: ["salta 2", `${atk} dano`] },
    vela: { skill: ["sopra aliado 2", "até 3 casas"] },
    // ★5
    aguia: { skill: ["qualquer um em linha", `${atk} dano`, "por cima"], ult: ["agarra e larga", `até ${a5 ? 4 : 3} casas`, `${2 * atk + (a5 ? 2 : 0)} de queda`] },
    andromeda: { skill: ["puxa até 4", `${half} no inimigo`, "prende"], ult: [`puxa quem está a ${a5 ? "2 ou 3" : 2}`, `${Math.ceil(atk / 2)} nos inimigos puxados`] },
    argo_navis: { skill: ["troca com aliado", "até 4 casas", "+2 escudo"], ult: ["anda 3 com os colados", "empurra", `colisão ${atk}`] },
    baleia: { skill: ["puxa até 3", "linha", `${a2 ? atk : half} dano`], ult: ["empurra a fileira 2", `colisão ${atk + 1}`] },
    boieiro: { skill: ["puxa até 2", `${a2 ? atk : half} dano`, "provoca"], ult: ["empurra todos os inimigos 1", `colisão ${atk}`] },
    cao_maior: { skill: ["corpo a corpo", `${atk} dano`, "+2 se já ferido"], ult: ["atordoa até 2", "empurra 1", `colisão ${atk}`] },
    cefeu: { skill: ["linha · 4 casas (5 em Sombra)", `${atk} dano`, "+1 por casa"], ult: ["empurra 2", "linha e coluna", `colisão ${atk}`] },
    centauro: { skill: ["2 casas em linha", `${atk} dano`], ult: ["frente e diagonais", `${atk} dano`, "empurra 2", `colisão ${atk}`] },
    ema: { skill: ["2 casas à frente", `${atk} dano`], ult: ["colados", `${atk} dano`, "atordoa", "empurra"] },
    fenix: { skill: ["linha", `${atk} dano`, "1 nos vizinhos"], ult: [`atravessa ${a5 ? 5 : 4}`, `${atk + (a5 ? 1 : 0)} dano cada`, "troca com o último"] },
    hercules: { skill: ["corpo a corpo", `${atk} dano`, "empurra 2"], ult: ["arremessa colado", "até 3 casas", "atordoa", `${2 * atk} dano`] },
    hidra: { skill: ["corpo a corpo", `${atk} dano`, "prende"], ult: ["prende 3×3", `${atk} dano`] },
    homem_velho: { skill: ["empurra para qualquer lado", "até 2 casas", `${half + (a3 ? 2 : 0)} dano`], ult: ["espelha uma fileira", `${atk + (a5 ? 2 : 0)} em quem troca`] },
    ofiuco: { skill: ["cura 3", "até 3 casas", "limpa"], ult: ["linha", `cura ${3 + lv + (a5 ? 1 : 0)} aliados`, "envenena inimigos"] },
    pegaso: { skill: ["fonte até 2 casas", "cura 3"], ult: ["2×2", `cura ${4 + lv}`, "empurra para fora", `colisão ${atk}`] },
    perseu: { skill: ["corpo a corpo", `${atk} dano`, "×2 em atordoado/preso"], ult: ["linha", "petrifica", `${atk} dano`] },
    pleiades: { skill: ["cura 2", "aliados até 2"], ult: [`traz ${a5 ? 4 : 3} aliados`, `cura ${3 + lv + (a5 ? 1 : 0)}`] },
    ursa_maior: { skill: ["corpo a corpo", `${atk} dano`, "empurra", "+2 escudo"], ult: ["anda 3", "empurra a fila", `${atk} dano`, `colisão ${atk}`] },
    ursa_menor: { skill: ["cura 3", "até 3 casas", "fixo"], ult: ["ninguém se desloca", "1 rodada", `cura ${3 + lv} todos`] },
    // ★6
    aries: { skill: ["corpo a corpo", `${atk} dano`, "arremessa até bater"], ult: ["avança até a borda", "joga para os lados", `colisão ${atk}+`] },
    touro: { skill: ["corpo a corpo", `${atk} dano`, "empurra até imóvel", "atordoa se bater"], ult: ["corre até a borda", `${2 * atk} dano`, "joga para os lados"] },
    gemeos: { skill: ["os dois golpeiam", `${atk} dano cada`], ult: ["trocam de lugar", `${2 * atk + (a5 ? 1 : 0)} nos colados`] },
    cancer: { skill: ["dois colados", `${atk} dano cada`], ult: ["vira", "puxa a linha da frente", `${atk + 2} dano`] },
    leao: { skill: ["corpo a corpo", `${atk} dano`, "ruge se abater"], ult: ["salta até 4", `${2 * atk + (a5 ? 1 : 0)} nos colados`] },
    virgem: { skill: ["cura 3", "+1 escudo", "até 3 casas"], ult: ["revive um caído", "metade do HP"] },
    libra: { skill: ["escudo = dano de um inimigo", "até 3 casas"], ult: ["troca a % de HP", "de duas unidades"] },
    sagitario: { skill: ["arco · 2 a 4 casas", `${atk} dano`, "anda depois"], ult: ["linha e coluna", `${atk + (a5 ? 1 : 0)} dano`] },
    capricornio: {
      skill: unit.form === "peixe" ? ["puxa até 3", "linha"] : ["colado", `${atk} dano`, "empurra 2"],
      ult: ["intenções giram 180°", `${Math.ceil(atk / 2)} em quem ia atacar`],
    },
    aquario: { skill: ["jato até a borda", `${atk} dano`, "empurra com volta"], ult: ["todos andam 1", "volta pela borda", `${atk + (a5 ? 2 : 0)} em cada inimigo`] },
    peixes: { skill: ["liga dois aliados", "cura 2 cada"], ult: [`cura ${4 + lv + (a5 ? 1 : 0)} todos`, "refaz o Cordão"] },
    cruzeiro_do_sul: { skill: ["+2 escudo", "em si e em cruz"], ult: ["cancela as intenções"] },
    dragao: { skill: ["avança até 3", `${atk} em quem encosta`, "na curva: ×2 e prende"], ult: ["cresce 2 casas", "até o fim da luta", "aperta quem encosta"] },
  };
  const entry = tags[heroId];
  return (slot === "ult" ? entry.ult : entry.skill) ?? [];
}
