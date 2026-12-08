import type { Pos } from "../core/types";
import type { EnemyKind } from "./enemies";

export interface EncounterDef {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  /** Meta de turnos: vencer dentro dela rende Fragmentos extras. */
  turnGoal: number;
  enemies: { kind: EnemyKind; at: Pos }[];
}

export const ENCOUNTERS: Record<string, EncounterDef> = {
  vanguarda: {
    id: "vanguarda",
    name: "Vanguarda do Eclipse",
    tier: 1,
    turnGoal: 4,
    enemies: [
      { kind: "fragmento", at: { x: 1, y: 1 } },
      { kind: "fragmento", at: { x: 3, y: 1 } },
      { kind: "lente", at: { x: 2, y: 0 } },
    ],
  },
  emboscada: {
    id: "emboscada",
    name: "Emboscada",
    tier: 1,
    turnGoal: 4,
    enemies: [
      { kind: "fragmento", at: { x: 0, y: 1 } },
      { kind: "fragmento", at: { x: 2, y: 2 } },
      { kind: "fragmento", at: { x: 4, y: 1 } },
    ],
  },
  "lentes-gemeas": {
    id: "lentes-gemeas",
    name: "Lentes Gêmeas",
    tier: 2,
    turnGoal: 5,
    enemies: [
      { kind: "fragmento", at: { x: 2, y: 1 } },
      { kind: "lente", at: { x: 0, y: 0 } },
      { kind: "lente", at: { x: 4, y: 0 } },
    ],
  },
  horizonte: {
    id: "horizonte",
    name: "Horizonte de Eventos",
    tier: 2,
    turnGoal: 5,
    enemies: [
      { kind: "fragmento", at: { x: 1, y: 2 } },
      { kind: "fragmento", at: { x: 3, y: 2 } },
      { kind: "buraco", at: { x: 2, y: 0 } },
      { kind: "lente", at: { x: 4, y: 0 } },
    ],
  },
  gravidade: {
    id: "gravidade",
    name: "Poço de Gravidade",
    tier: 2,
    turnGoal: 5,
    enemies: [
      { kind: "buraco", at: { x: 1, y: 1 } },
      { kind: "fragmento", at: { x: 3, y: 1 } },
      { kind: "fragmento", at: { x: 4, y: 2 } },
      { kind: "lente", at: { x: 0, y: 0 } },
    ],
  },
  eclipse: {
    id: "eclipse",
    name: "O Eclipse",
    tier: 3,
    turnGoal: 7,
    enemies: [
      { kind: "eclipse", at: { x: 1, y: 0 } },
      { kind: "fragmento", at: { x: 4, y: 1 } },
      { kind: "lente", at: { x: 0, y: 2 } },
    ],
  },
};

export const ENCOUNTERS_BY_TIER = (tier: 1 | 2 | 3) => Object.values(ENCOUNTERS).filter((encounter) => encounter.tier === tier);
