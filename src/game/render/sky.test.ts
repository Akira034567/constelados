import { describe, expect, it } from "vitest";
import { currentSky, skyAt } from "./sky";

const at = (hour: number, minute = 0) => new Date(2026, 11, 10, hour, minute);

describe("céu pelo relógio", () => {
  it("Aurora das 6h às 18h", () => {
    expect(skyAt(at(6))).toBe("aurora");
    expect(skyAt(at(12))).toBe("aurora");
    expect(skyAt(at(17, 59))).toBe("aurora");
  });

  it("Abismo das 18h às 6h", () => {
    expect(skyAt(at(18))).toBe("abismo");
    expect(skyAt(at(23, 59))).toBe("abismo");
    expect(skyAt(at(0))).toBe("abismo");
    expect(skyAt(at(5, 59))).toBe("abismo");
  });

  it("a URL fixa um céu; um nome desconhecido cai no relógio", () => {
    expect(currentSky("?ceu=abismo", at(12))).toBe("abismo");
    expect(currentSky("?ceu=aurora", at(22))).toBe("aurora");
    expect(currentSky("?ceu=rubi", at(22))).toBe("abismo");
    expect(currentSky("", at(9))).toBe("aurora");
  });
});
