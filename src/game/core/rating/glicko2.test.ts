import { describe, expect, it } from "vitest";
import { idle, newRating, rate, rateMatch } from "./glicko2";
import { leagueOf, seasonCarry } from "./leagues";

describe("Glicko-2", () => {
  it("bate o exemplo do artigo do Glickman", () => {
    const out = rate({ rating: 1500, rd: 200, volatility: 0.06 }, [
      { opponent: { rating: 1400, rd: 30 }, score: 1 },
      { opponent: { rating: 1550, rd: 100 }, score: 0 },
      { opponent: { rating: 1700, rd: 300 }, score: 0 },
    ]);
    // O artigo arredonda os passos intermediários (μ' = −0,2069) e chega a 1464,06; a conta sem
    // arredondar dá 1464,0507, o valor que as implementações de referência publicam.
    expect(out.rating).toBeCloseTo(1464.06, 1);
    expect(out.rating).toBeCloseTo(1464.0507, 3);
    expect(out.rd).toBeCloseTo(151.52, 2);
    expect(out.volatility).toBeCloseTo(0.05999, 4);
    expect(out.volatility).toBeCloseTo(0.059996, 6);
  });

  it("sem jogos, só o desvio cresce", () => {
    const out = rate({ rating: 1600, rd: 100, volatility: 0.06 }, []);
    expect(out.rating).toBe(1600);
    expect(out.rd).toBeGreaterThan(100);
    expect(out.volatility).toBe(0.06);
  });

  it("partida: quem vence sobe, quem perde desce, e o empate entre iguais não mexe no rating", () => {
    const [a, b] = rateMatch(newRating(), newRating(), 1);
    expect(a.rating).toBeGreaterThan(1500);
    expect(b.rating).toBeLessThan(1500);
    expect(a.rating - 1500).toBeCloseTo(1500 - b.rating, 6);
    const [c, d] = rateMatch(newRating(), newRating(), 0.5);
    expect(c.rating).toBeCloseTo(1500, 6);
    expect(d.rating).toBeCloseTo(1500, 6);
    expect(c.rd).toBeLessThan(350);
  });

  it("inatividade aumenta o desvio sem passar do inicial", () => {
    expect(idle({ rating: 1500, rd: 60, volatility: 0.06 }, 3).rd).toBeGreaterThan(60);
    expect(idle({ rating: 1500, rd: 340, volatility: 0.5 }, 50).rd).toBe(350);
  });
});

describe("ligas e temporadas", () => {
  it("liga pelo rating, provisória até 10 partidas", () => {
    expect(leagueOf(1349, 20)).toEqual({ id: "ana", name: "Anã", provisional: false });
    expect(leagueOf(1350, 20).id).toBe("gigante");
    expect(leagueOf(1550, 20).id).toBe("supergigante");
    expect(leagueOf(1750, 20).id).toBe("nova");
    expect(leagueOf(1800, 9).provisional).toBe(true);
    expect(leagueOf(1800, 10).provisional).toBe(false);
  });

  it("virada de temporada: metade do caminho até 1500 e desvio de pelo menos 150", () => {
    expect(seasonCarry({ rating: 1900, rd: 60, volatility: 0.06 })).toEqual({ rating: 1700, rd: 150, volatility: 0.06 });
    expect(seasonCarry({ rating: 1300, rd: 200, volatility: 0.07 })).toEqual({ rating: 1400, rd: 200, volatility: 0.07 });
  });
});
