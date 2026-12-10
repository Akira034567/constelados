import { ArrowDownToLine, Magnet, Sun, Swords, Zap, type LucideIcon } from "lucide-react";
import { intentCells, intentDamage, type BattleState, type Intent, type Unit } from "../game/core/battle";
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
};

export const INTENT_LABEL: Record<Intent["kind"], string> = {
  strike: "Golpe",
  beam: "Laser",
  pull: "Atração",
  umbra: "Umbra",
  corona: "Corona",
};

export const ARROW = ["↑", "→", "↓", "←"] as const;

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
      heroesHit: intent.kind === "pull" ? [] : living.filter((u) => u.side === "hero" && at(u)),
      enemiesHit: intent.kind === "beam" ? living.filter((u) => u.side === "enemy" && at(u)) : [],
      done: enemyPhase && index < state.enemyCursor - 1,
      current: enemyPhase && index === state.enemyCursor - 1,
    });
  });
  return out;
}

/** Quanto de dano as intenções atuais vão causar nesta unidade. */
export function threatOn(state: BattleState, id: string): number {
  const unit = state.units.find((u) => u.id === id);
  if (!unit || unit.hp <= 0) return 0;
  let total = 0;
  for (const intent of state.intents) {
    const attacker = state.units.find((u) => u.id === intent.unitId);
    if (!attacker || attacker.hp <= 0 || intent.kind === "pull") continue;
    if (intentCells(state, intent).some((c) => c.x === unit.x && c.y === unit.y)) total += intentDamage(state, attacker);
  }
  return total;
}

/** Dano que um ataque inimigo faria numa casa (para avisar antes de mover para lá). */
export function threatAt(state: BattleState, cell: { x: number; y: number }): number {
  let total = 0;
  for (const intent of state.intents) {
    const attacker = state.units.find((u) => u.id === intent.unitId);
    if (!attacker || attacker.hp <= 0 || intent.kind === "pull") continue;
    if (intentCells(state, intent).some((c) => c.x === cell.x && c.y === cell.y)) total += intentDamage(state, attacker);
  }
  return total;
}

/** Frase do ataque: "Golpe ↓ · 4 de dano no Lince". */
export function intentSentence(info: IntentInfo, names: (u: Unit) => string): string {
  const dir = info.intent.kind === "strike" || info.intent.kind === "beam" ? ` ${ARROW[info.intent.dir]}` : "";
  const label = `${INTENT_LABEL[info.intent.kind]}${dir}`;
  if (info.intent.kind === "pull") return `${label}: puxa em cruz e fere quem terminar colado`;
  const who = info.heroesHit.map(names);
  const target = who.length === 0 ? "sem herói na mira" : `no ${who.join(" e no ")}`;
  return `${label} · ${info.damage} de dano ${target}`;
}

/**
 * Resumo da habilidade em etiquetas curtas (o texto completo fica na ficha). `dmg` é o ataque atual
 * da unidade, para a etiqueta mostrar o número de verdade.
 */
export function skillTags(heroId: HeroId, slot: "skill" | "ult", unit: Unit): string[] {
  const atk = unit.atk;
  const tags: Record<HeroId, { skill: string[]; ult?: string[] }> = {
    lince: { skill: ["avança 2", `${atk} dano`, "empurra"] },
    flecha: { skill: ["linha · 4 casas", `${atk} dano`] },
    corvo: { skill: ["corpo a corpo", `${atk} dano`, "+2 se isolado"] },
    lira: { skill: [`cura ${4 + Math.floor((unit.level ?? 1) / 10)}`, "até 3 casas"] },
    cisne: { skill: ["empurra os vizinhos", `${atk} dano`, "colisão +1"] },
    escorpiao: { skill: ["corpo a corpo", `${atk} dano`, "veneno"], ult: ["salta", "4 dano", "executa ≤30%"] },
    cassiopeia: { skill: ["troca 2 unidades", "até 3 casas"], ult: ["gira 3×3", "vira a mira"] },
    orion: { skill: ["raio · 5 casas", `${atk} dano`, "perfura"], ult: ["3 tiros", `${atk} dano cada`] },
  };
  const entry = tags[heroId];
  return (slot === "ult" ? entry.ult : entry.skill) ?? [];
}
