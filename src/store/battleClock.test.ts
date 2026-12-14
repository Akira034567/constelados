import { afterEach, describe, expect, it, vi } from "vitest";
import { battleNow, battleRate, battleWait, clearSlow, realTimeOf, setBattleRate, slowWindow } from "./battleClock";

describe("relógio da batalha", () => {
  afterEach(() => {
    clearSlow();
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

  it("a janela lenta anda devagar só entre as duas horas, sem pular, e a hora da página já sabe dela", () => {
    let real = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => real);
    setBattleRate(1);
    const t0 = battleNow();
    slowWindow(t0 + 100, t0 + 200, 0.25);
    // Antes da janela: ritmo normal.
    real += 100;
    expect(battleNow() - t0).toBeCloseTo(100);
    // Dentro: 100 da batalha levam 400 da página.
    expect(realTimeOf(t0 + 200) - real).toBeCloseTo(400);
    real += 200;
    expect(battleNow() - t0).toBeCloseTo(150);
    expect(battleRate()).toBe(0.25);
    real += 200;
    expect(battleNow() - t0).toBeCloseTo(200);
    // Depois: ritmo normal de novo.
    real += 100;
    expect(battleNow() - t0).toBeCloseTo(300);
    expect(battleRate()).toBe(1);
  });

  it("trocar o ritmo no meio da janela lenta não pula nem desfaz a janela", () => {
    let real = 0;
    vi.spyOn(performance, "now").mockImplementation(() => real);
    setBattleRate(1);
    const t0 = battleNow();
    slowWindow(t0, t0 + 100, 0.5);
    real += 100; // 50 da batalha
    const mid = battleNow();
    expect(mid - t0).toBeCloseTo(50);
    setBattleRate(3);
    expect(battleNow()).toBeCloseTo(mid);
    real += 100; // mais 50: fim da janela
    expect(battleNow() - t0).toBeCloseTo(100);
    real += 100; // e agora 3×
    expect(battleNow() - t0).toBeCloseTo(400);
  });
});
