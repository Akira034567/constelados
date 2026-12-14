import type { Dir, Pos } from "../types";
import type { BattleEvent, BattleState, Command, Unit } from "./types";

/**
 * O referencial do duelo. O motor resolve tudo no referencial absoluto (o time 0 embaixo); o time 1
 * joga numa vista girada 180° (`flipped`), em que o time dele também fica embaixo. Girar duas vezes
 * devolve o mesmo estado, campo por campo.
 */

type Board = Pick<BattleState, "w" | "h">;

/** A direção vista do outro lado do tabuleiro (meia-volta). */
export const flipDir = (d: Dir): Dir => ((d + 2) % 4) as Dir;

/**
 * Uma casa vista do outro lado. `size`: a âncora de uma peça 2×2 é a casa de cima à esquerda, que
 * depois do giro vira a de baixo à direita; a âncora nova é a de cima à esquerda outra vez.
 */
export const flipPos = (b: Board, p: Pos, size = 1): Pos => ({ x: b.w - size - p.x, y: b.h - size - p.y });

function flipUnit(b: Board, u: Unit): Unit {
  const out: Unit = { ...u, ...flipPos(b, u, u.size) };
  if (u.body) out.body = u.body.map((p) => flipPos(b, p));
  if (u.facing !== undefined) out.facing = flipDir(u.facing);
  return out;
}

/** Um comando do jogador visto do outro lado (as casas mudam; ids, não). */
export function flipCommand(b: Board, cmd: Command): Command {
  if (cmd.type === "move") return { ...cmd, to: flipPos(b, cmd.to) };
  if (cmd.type === "skill") return { ...cmd, picks: cmd.picks.map((p) => flipPos(b, p)) };
  return { ...cmd };
}

/**
 * O estado girado 180°: peças, corpo do Dragão, para onde olham, intenções, efeitos de casa,
 * destroços e os comandos já registrados. `flipped` alterna (e some quando volta ao absoluto).
 */
export function flipBattle(s: BattleState): BattleState {
  const out = structuredClone(s);
  out.units = s.units.map((u) => structuredClone(flipUnit(s, u)));
  out.intents = s.intents.map((i) => ({ ...i, dir: flipDir(i.dir) }));
  if (s.fields) out.fields = s.fields.map((f) => ({ ...structuredClone(f), cells: f.cells.map((c) => flipPos(s, c)) }));
  if (s.walls) out.walls = s.walls.map((p) => flipPos(s, p));
  if (s.log) out.log = s.log.map((c) => flipCommand(s, c));
  if (s.flipped) delete out.flipped;
  else out.flipped = true;
  return out;
}

/**
 * Eventos vistos do outro lado. `s`: o estado em que os eventos terminaram (de onde sai o tamanho de
 * cada peça, para as âncoras 2×2; peças caídas continuam no estado).
 */
export function flipEvents(s: BattleState, events: BattleEvent[]): BattleEvent[] {
  const size = (id: string) => s.units.find((u) => u.id === id)?.size ?? 1;
  const at = (p: Pos, id?: string) => flipPos(s, p, id ? size(id) : 1);
  return events.map((e): BattleEvent => {
    switch (e.t) {
      case "move":
        return { ...e, path: e.path.map((p) => at(p, e.id)) };
      case "attack":
        return { ...e, to: at(e.to) };
      case "beam":
        return { ...e, from: at(e.from), to: at(e.to) };
      case "push":
      case "teleport":
        return { ...e, from: at(e.from, e.id), to: at(e.to, e.id) };
      case "bump":
        return { ...e, dir: flipDir(e.dir) };
      case "rotate":
        return { ...e, center: at(e.center) };
      case "revive":
        return { ...e, at: at(e.at, e.id) };
      case "summon":
        return { ...e, at: at(e.at, e.id) };
      case "field":
        return { ...e, cells: e.cells.map((c) => at(c)) };
      default:
        return { ...e };
    }
  });
}
