import type { EnemyBoost } from "../core/battle/types";
import type { Pos } from "../core/types";
import { ENCOUNTERS, type EncounterDef } from "./encounters";

/**
 * Raide: dois jogadores, 8 heróis, no tabuleiro 10×10 dos capítulos IX e X, contra os Eclipses
 * Gêmeos (só caem juntos: o que cair sozinho volta com metade do HP no fim da rodada). Reforço acima
 * do chefe do capítulo X: são 8 heróis do outro lado.
 */
export interface RaidDef {
  id: string;
  name: string;
  /** O tabuleiro e os inimigos; os dois primeiros Eclipses da lista são os Gêmeos. */
  encounter: EncounterDef;
  /** Nível dos inimigos. */
  level: number;
  boost: EnemyBoost;
}

/** As 8 vagas do raide: um bloco de 4 de cada lado da fileira de trás (anfitrião 0–3, convidado 4–7). */
export const RAID_DEPLOY: Pos[] = [
  { x: 1, y: 9 },
  { x: 2, y: 9 },
  { x: 1, y: 8 },
  { x: 2, y: 8 },
  { x: 7, y: 9 },
  { x: 8, y: 9 },
  { x: 7, y: 8 },
  { x: 8, y: 8 },
];

/** Reforço do raide: acima do chefe do capítulo X (nível 75, HP ×2, +3, armadura 1, escudo 3). */
const RAID_BOOST: EnemyBoost = { hp: 2.5, atk: 3, armor: 1, shield: 3 };
const RAID_LEVEL = 76;

const galactico = ENCOUNTERS["eclipse-galactico"]!;
const atrator = ENCOUNTERS["eclipse-atrator"]!;

export const RAIDS: Record<string, RaidDef> = {
  "gemeos-via-lactea": {
    id: "gemeos-via-lactea",
    name: "Os Gêmeos da Via Láctea",
    // O chefe do capítulo IX: os dois Eclipses de lá já são um par.
    encounter: { ...galactico, id: "raide-gemeos-via-lactea", name: "Os Gêmeos da Via Láctea", turnGoal: 14 },
    level: RAID_LEVEL,
    boost: RAID_BOOST,
  },
  "gemeos-grande-atrator": {
    id: "gemeos-grande-atrator",
    name: "Os Gêmeos do Grande Atrator",
    // O chefe do capítulo X sem o Eclipse do meio: sobram os dois das pontas.
    encounter: {
      ...atrator,
      id: "raide-gemeos-grande-atrator",
      name: "Os Gêmeos do Grande Atrator",
      turnGoal: 16,
      enemies: atrator.enemies.filter((e) => !(e.kind === "eclipse" && e.at.x === 4 && e.at.y === 0)),
    },
    level: RAID_LEVEL,
    boost: RAID_BOOST,
  },
};

export const RAID_IDS = Object.keys(RAIDS);

/** O raide da semana `week` (um número que o servidor escolhe, por exemplo semanas desde uma data fixa). */
export const raidOfWeek = (week: number): RaidDef => RAIDS[RAID_IDS[((Math.floor(week) % RAID_IDS.length) + RAID_IDS.length) % RAID_IDS.length]!]!;
