import { describe, expect, it } from "vitest";
import { CONSTELLATIONS, findStar, project, starColor, type Constellation, type ConstellationStar } from "./constellations";
import { HERO_IDS } from "./heroes";

const RAD = Math.PI / 180;

/** Separação angular real (graus) a partir de RA/Dec. */
function trueSeparation(a: ConstellationStar, b: ConstellationStar): number {
  const c = Math.sin(a.dec * RAD) * Math.sin(b.dec * RAD) + Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.cos((a.ra - b.ra) * RAD);
  return Math.acos(Math.min(1, c)) / RAD;
}

/** Separação medida no desenho, convertida para graus. */
function drawnSeparation(c: Constellation, a: ConstellationStar, b: ConstellationStar): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * c.degPerUnit;
}

const star = (id: string, name: string) => {
  const found = findStar(CONSTELLATIONS[id]!, name);
  if (!found) throw new Error(`${name} não está em ${id}`);
  return found;
};

describe("constelações reais", () => {
  it("existe uma para cada herói, com índices válidos e proporção preservada", () => {
    for (const id of HERO_IDS) {
      const c = CONSTELLATIONS[id];
      expect(c, id).toBeDefined();
      expect(Math.max(c!.width, c!.height)).toBeCloseTo(1, 3);
      for (const [a, b] of c!.lines) {
        expect(c!.stars[a], `${id} linha ${a}`).toBeDefined();
        expect(c!.stars[b], `${id} linha ${b}`).toBeDefined();
      }
      for (const s of c!.stars) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x).toBeLessThanOrEqual(c!.width + 1e-6);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(c!.height + 1e-6);
      }
      // Ordem de brilho: a primeira é a mais brilhante.
      const mags = c!.stars.map((s) => s.mag);
      expect([...mags].sort((x, y) => x - y)).toEqual(mags);
    }
  });

  it("traz as estrelas que dão nome às figuras", () => {
    for (const [id, name] of [
      ["orion", "Betelgeuse"],
      ["orion", "Rigel"],
      ["orion", "Alnilam"],
      ["escorpiao", "Antares"],
      ["escorpiao", "Shaula"],
      ["lira", "Vega"],
      ["cisne", "Deneb"],
      ["cisne", "Albireo"],
      ["cassiopeia", "Caph"],
      ["cassiopeia", "Shedar"],
      ["corvo", "Gienah"],
    ] as const) {
      expect(findStar(CONSTELLATIONS[id]!, name), `${name} em ${id}`).toBeDefined();
    }
    expect(CONSTELLATIONS.orion!.stars[0]!.name).toBe("Rigel");
    expect(CONSTELLATIONS.escorpiao!.stars[0]!.name).toBe("Antares");
    expect(CONSTELLATIONS.cassiopeia!.stars).toHaveLength(5);
  });

  it("orienta como no céu: norte para cima, leste à esquerda", () => {
    const betelgeuse = star("orion", "Betelgeuse");
    const rigel = star("orion", "Rigel");
    expect(betelgeuse.y).toBeLessThan(rigel.y);
    expect(betelgeuse.x).toBeLessThan(rigel.x);
    // Antares fica a norte (acima) de Shaula, a ponta da cauda.
    expect(star("escorpiao", "Antares").y).toBeLessThan(star("escorpiao", "Shaula").y);
  });

  it("preserva as distâncias angulares reais", () => {
    // Betelgeuse–Rigel ≈ 18,6° no céu.
    const sep = trueSeparation(star("orion", "Betelgeuse"), star("orion", "Rigel"));
    expect(sep).toBeGreaterThan(18.3);
    expect(sep).toBeLessThan(18.9);
    // Em cada constelação, toda distância desenhada bate com a real (folga da projeção estereográfica).
    for (const id of HERO_IDS) {
      const c = CONSTELLATIONS[id]!;
      for (const [a, b] of c.lines) {
        const real = trueSeparation(c.stars[a]!, c.stars[b]!);
        const drawn = drawnSeparation(c, c.stars[a]!, c.stars[b]!);
        expect(Math.abs(drawn - real) / real, `${id} ${a}-${b}`).toBeLessThan(0.03);
      }
    }
  });

  it("projeta outros pontos do céu no mesmo desenho", () => {
    for (const id of HERO_IDS) {
      const c = CONSTELLATIONS[id]!;
      for (const s of c.stars) {
        const p = project(c, s.ra, s.dec);
        expect(p.x).toBeCloseTo(s.x, 3);
        expect(p.y).toBeCloseTo(s.y, 3);
      }
    }
  });

  it("dá a cor da estrela pelo B−V", () => {
    const rgb = (bv: number) => starColor(bv).match(/\d+/g)!.map(Number);
    const [rr, , rb] = rgb(star("orion", "Rigel").bv);
    const [br, , bb] = rgb(star("orion", "Betelgeuse").bv);
    expect(rb!).toBeGreaterThan(rr! - 10); // Rigel: azulada
    expect(br!).toBeGreaterThan(bb! + 60); // Betelgeuse: alaranjada
  });
});
