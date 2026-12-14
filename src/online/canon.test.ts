import { describe, expect, it } from "vitest";
import { canonJson, sameCommand } from "./canon";

describe("comando do canal", () => {
  it("reconhece o próprio comando como o jsonb o devolve (chaves em outra ordem, em qualquer profundidade)", () => {
    const sent = { type: "skill", unitId: "h:lince", slot: "skill", picks: [{ x: 1, y: 2 }] };
    const echoed = JSON.parse('{"slot": "skill", "type": "skill", "picks": [{"y": 2, "x": 1}], "unitId": "h:lince"}');
    expect(JSON.stringify(sent)).not.toBe(JSON.stringify(echoed));
    expect(sameCommand(sent, echoed)).toBe(true);
    expect(sameCommand({ type: "move", unitId: "h:corvo", to: { x: 3, y: 0 } }, { to: { y: 0, x: 3 }, type: "move", unitId: "h:corvo" })).toBe(true);
  });

  it("comando diferente continua diferente (valor, ordem das escolhas, peça)", () => {
    expect(sameCommand({ type: "move", unitId: "h:corvo", to: { x: 3, y: 0 } }, { type: "move", unitId: "h:corvo", to: { x: 0, y: 3 } })).toBe(false);
    expect(sameCommand({ type: "skill", unitId: "h:a", slot: "skill", picks: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }, { type: "skill", unitId: "h:a", slot: "skill", picks: [{ x: 2, y: 2 }, { x: 1, y: 1 }] })).toBe(false);
    expect(sameCommand({ type: "activate", unitId: "h:a" }, { type: "activate", unitId: "h:b" })).toBe(false);
    expect(canonJson({ b: 1, a: [3, { d: 1, c: 2 }] })).toBe('{"a":[3,{"c":2,"d":1}],"b":1}');
  });
});
