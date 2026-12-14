import { isFoe, teamOf } from "./grid";
import type { BattleEvent, BattleState, Unit } from "./types";

/** O que uma peça fez na luta, para o resumo do fim. */
export interface UnitTally {
  /** Dano que ela tirou de peças do outro lado. */
  dealt: number;
  /** Dano que ela levou (depois do escudo). */
  taken: number;
  /** Cura que ela deu (ou recebeu sem autor, como a regeneração). */
  healed: number;
  /** Peças do outro lado que caíram no golpe dela. */
  kills: number;
}

export interface BattleTally {
  units: Record<string, UnitTally>;
  /** O primeiro herói a cair: quem, em que turno e por qual inimigo (`by`: o tipo; nulo sem autor). */
  firstFall?: { id: string; kind: string; turn: number; by: string | null };
}

const blank = (): UnitTally => ({ dealt: 0, taken: 0, healed: 0, kills: 0 });

/**
 * Soma os eventos de um passo da luta na conta de cada peça. `actor`: quem agiu (o herói da
 * habilidade, o inimigo da vez); `null` nos passos sem autor (fim de turno, veneno). Um golpe
 * ("attack") no meio passa a contar para quem golpeou (o Pólux dos Gêmeos, por exemplo), e uma
 * virada de fase zera o autor (o que vem depois são efeitos de turno).
 */
export function recordTally(s: BattleState, events: BattleEvent[], actor: string | null): void {
  const tally = (s.tally ??= { units: {} });
  const row = (id: string) => (tally.units[id] ??= blank());
  const unit = (id: string | null) => (id ? s.units.find((u) => u.id === id) : undefined);
  // Do mesmo lado (no duelo, os dois lados são heróis: vale o time).
  const sameSide = (a: Unit, b: Unit | undefined) => !!b && teamOf(a) === teamOf(b);
  let current = actor;
  for (const e of events) {
    switch (e.t) {
      case "attack":
        if (unit(e.id)) current = e.id;
        break;
      case "phase":
        current = null;
        break;
      case "damage": {
        if (e.amount <= 0) break;
        row(e.id).taken += e.amount;
        const by = unit(current);
        if (by && by.id !== e.id && !sameSide(by, unit(e.id))) row(by.id).dealt += e.amount;
        break;
      }
      case "heal": {
        if (e.amount <= 0) break;
        const by = unit(current);
        row(by && sameSide(by, unit(e.id)) ? by.id : e.id).healed += e.amount;
        break;
      }
      case "death": {
        const dead = unit(e.id);
        const by = unit(current);
        if (by && dead && !sameSide(by, dead)) row(by.id).kills++;
        if (dead?.side === "hero" && !tally.firstFall)
          tally.firstFall = { id: dead.id, kind: dead.kind, turn: s.turn, by: by && isFoe(by, dead) ? by.kind : null };
        break;
      }
    }
  }
}
