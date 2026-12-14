import { afterEach, describe, expect, it, vi } from "vitest";
import { battleNow, battleRate, battleWait, realTimeOf, setBattleRate } from "./battleClock";

describe("relógio da batalha", () => {
  afterEach(() => {
    setBattleRate(1);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("corre no ritmo pedido sem pular na troca", () => {
    let real = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => real);
    setBattleRate(1);
    const t0 = battleNow();
    real += 100;
    expect(battleNow() - t0).toBeCloseTo(100);
    setBattleRate(3);
    const t1 = battleNow();
    expect(t1 - t0).toBeCloseTo(100); // trocar o ritmo não pula
    real += 100;
    expect(battleNow() - t1).toBeCloseTo(300);
    expect(battleRate()).toBe(3);
  });

  it("converte a hora da batalha em hora da página no ritmo de agora", () => {
    let real = 5000;
    vi.spyOn(performance, "now").mockImplementation(() => real);
    setBattleRate(2);
    const at = battleNow() + 400;
    expect(realTimeOf(at) - real).toBeCloseTo(200);
  });

  it("a espera acompanha a troca de ritmo no meio", async () => {
    vi.useFakeTimers();
    let real = 0;
    vi.spyOn(performance, "now").mockImplementation(() => real);
    setBattleRate(1);
    let done = false;
    void battleWait(1000).then(() => (done = true));
    real += 200;
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    setBattleRate(4); // faltam 800 do relógio = 200 da página
    real += 210;
    await vi.advanceTimersByTimeAsync(210);
    expect(done).toBe(true);
  });
});
