import { teamOf } from "./grid";
import type { BattleState, Unit } from "./types";

/** A linha de um herói no resumo do fim da luta (os Gêmeos numa linha só). */
export interface HeroSummary {
  /** A peça do herói (o Castor, nos Gêmeos). */
  id: string;
  kind: string;
  dealt: number;
  taken: number;
  healed: number;
  kills: number;
  /** Terminou a luta caído. */
  fell: boolean;
}

export interface BattleSummary {
  heroes: HeroSummary[];
  /** O herói que mais pesou na luta; nulo quando ninguém fez nada. */
  mvp: string | null;
  /** O primeiro herói a cair: o tipo dele, o turno e o tipo do inimigo (nulo sem autor). */
  fall: { kind: string; turn: number; by: string | null } | null;
  /** Nível médio dos inimigos menos o do time (positivo: os inimigos estão acima). */
  levelGap: number;
}

const avgLevel = (units: Unit[]) =>
  units.length ? units.reduce((sum, u) => sum + (u.level ?? 1), 0) / units.length : 0;

/** Peso de um herói na luta: dano e cura valem o mesmo, e cada abate vale um golpe a mais. */
const weight = (h: HeroSummary) => h.dealt + h.healed + h.kills * 3;

/**
 * O resumo do fim da luta, a partir do placar. Nulo para luta salva antes do placar existir. `team`:
 * no duelo, o resumo de um dos times (os heróis do outro fazem o papel dos inimigos).
 */
export function battleSummary(s: BattleState, team?: 0 | 1): BattleSummary | null {
  const tally = s.tally;
  if (!tally) return null;
  const pieces = s.units.filter((u) => u.side === "hero" && (team === undefined || teamOf(u) === team));
  const heroes: HeroSummary[] = [];
  for (const u of pieces) {
    // O Pólux soma na linha do Castor: na carta e na barra de HP, os dois são um herói só.
    const owner = u.id.endsWith(":polux") ? heroes.find((h) => h.id === u.twin) : undefined;
    const row = tally.units[u.id];
    const line = owner ?? { id: u.id, kind: u.kind, dealt: 0, taken: 0, healed: 0, kills: 0, fell: false };
    if (!owner) heroes.push(line);
    if (row) {
      line.dealt += row.dealt;
      line.taken += row.taken;
      line.healed += row.healed;
      line.kills += row.kills;
    }
    if (!owner) line.fell = u.hp <= 0;
  }
  const best = heroes.reduce<HeroSummary | null>((top, h) => {
    if (weight(h) <= 0) return top;
    if (!top || weight(h) > weight(top) || (weight(h) === weight(top) && h.taken < top.taken)) return h;
    return top;
  }, null);
  const fallen = tally.firstFall;
  const fallKind = fallen ? s.units.find((u) => u.id === fallen.id)?.kind ?? fallen.kind : null;
  const enemies =
    team === undefined
      ? s.units.filter((u) => u.side === "enemy")
      : s.units.filter((u) => u.side === "hero" && teamOf(u) !== team && !u.id.endsWith(":polux"));
  return {
    heroes,
    mvp: best?.id ?? null,
    fall: fallen && fallKind ? { kind: fallKind, turn: fallen.turn, by: fallen.by } : null,
    levelGap: Math.round((avgLevel(enemies) - avgLevel(pieces.filter((u) => !u.id.endsWith(":polux")))) * 10) / 10,
  };
}
