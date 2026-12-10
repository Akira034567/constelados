import { describe, expect, it } from "vitest";
import { CONSTELLATIONS, findStar, project, starColor, starLabel, type Constellation, type ConstellationStar } from "./constellations";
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

/** Os 100 heróis do elenco (docs/ELENCO.md), na ordem de lá. Fixos aqui para não depender de heroes.ts. */
const ELENCO = [
  "aries", "touro", "gemeos", "cancer", "leao", "virgem", "libra", "escorpiao", "sagitario", "capricornio",
  "aquario", "peixes", "orion", "cruzeiro_do_sul", "dragao", "aguia", "andromeda", "argo_navis", "baleia", "boieiro",
  "cao_maior", "cassiopeia", "cefeu", "centauro", "ema", "fenix", "hercules", "hidra", "homem_velho", "ofiuco",
  "pegaso", "perseu", "pleiades", "ursa_maior", "ursa_menor", "altar", "anta_do_norte", "ave_do_paraiso", "buril", "bussola",
  "cabeleira_de_berenice", "caes_de_caca", "camaleao", "cao_menor", "cavalo_menor", "cerbero", "cisne", "cocheiro", "compasso", "coroa_austral",
  "coroa_boreal", "coruja", "dourado", "eridano", "escultor", "esquadro", "fornalha", "gato", "girafa", "golfinho",
  "grou", "hidra_macho", "indio", "lagarto", "leao_menor", "lira", "lobo", "maquina_pneumatica", "mesa", "microscopio",
  "nuvens_de_magalhaes", "oitante", "pavao", "peixe_austral", "peixe_voador", "pintor", "popa", "quadrante_mural", "quilha", "relogio",
  "reticulo", "saco_de_carvao", "serpente", "sextante", "telescopio", "triangulo_austral", "tucano", "unicornio", "veado", "vela",
  "corvo", "escudo", "flecha", "lebre", "lince", "mosca", "pomba", "raposa", "taca", "triangulo",
] as const;

describe("as 100 constelações do elenco", () => {
  it("cada herói tem a sua, e só eles", () => {
    expect(new Set(ELENCO).size).toBe(100);
    expect(Object.keys(CONSTELLATIONS).sort()).toEqual([...ELENCO].sort());
  });

  it("tem estrelas para os Despertares e linhas para o desenho", () => {
    for (const id of ELENCO) {
      const c = CONSTELLATIONS[id]!;
      // A Flecha é pequena no céu: fica com as 4 estrelas do traçado do d3-celestial.
      expect(c.stars.length, id).toBeGreaterThanOrEqual(id === "flecha" ? 4 : 5);
      expect(c.lines.length, id).toBeGreaterThanOrEqual(3);
      // Nenhuma estrela solta: toda estrela está em alguma linha.
      const used = new Set(c.lines.flat());
      c.stars.forEach((s, i) => expect(used.has(i), `${id} ${starLabel(s)}`).toBe(true));
    }
  });

  it("segue as regras de fidelidade em todas", () => {
    for (const id of ELENCO) {
      const c = CONSTELLATIONS[id]!;
      expect(Math.max(c.width, c.height), id).toBeCloseTo(1, 3);
      const mags = c.stars.map((s) => s.mag);
      expect([...mags].sort((x, y) => x - y), id).toEqual(mags);
      for (const s of c.stars) {
        expect(s.x, id).toBeGreaterThanOrEqual(0);
        expect(s.x, id).toBeLessThanOrEqual(c.width + 1e-6);
        expect(s.y, id).toBeGreaterThanOrEqual(0);
        expect(s.y, id).toBeLessThanOrEqual(c.height + 1e-6);
        const p = project(c, s.ra, s.dec);
        expect(p.x, `${id} ${starLabel(s)}`).toBeCloseTo(s.x, 3);
        expect(p.y, `${id} ${starLabel(s)}`).toBeCloseTo(s.y, 3);
      }
      for (const [a, b] of c.lines) {
        expect(c.stars[a], `${id} linha ${a}`).toBeDefined();
        expect(c.stars[b], `${id} linha ${b}`).toBeDefined();
        const real = trueSeparation(c.stars[a]!, c.stars[b]!);
        const drawn = drawnSeparation(c, c.stars[a]!, c.stars[b]!);
        expect(Math.abs(drawn - real) / real, `${id} ${a}-${b}`).toBeLessThan(0.03);
      }
    }
  });

  it("dá nome a todo ponto sintético, com HIP negativo e único", () => {
    const synthetic = ELENCO.flatMap((id) => CONSTELLATIONS[id]!.stars.filter((s) => s.hip < 0));
    expect(synthetic.length).toBeGreaterThan(0);
    expect(new Set(synthetic.map((s) => s.hip)).size).toBe(synthetic.length);
    for (const s of synthetic) expect(s.name, `HIP ${s.hip}`).toBeTruthy();
  });

  it("traz as estrelas que dão nome às figuras novas", () => {
    for (const [id, name] of [
      ["cruzeiro_do_sul", "Acrux"],
      ["cruzeiro_do_sul", "Ginan"],
      ["cao_maior", "Sirius"],
      ["centauro", "Rigil Kentaurus"],
      ["caes_de_caca", "Cor Caroli"],
      ["baleia", "Mira"],
      ["eridano", "Achernar"],
      ["hidra", "Alphard"],
      ["quilha", "Canopus"],
      ["argo_navis", "Canopus"],
      ["pleiades", "Alcyone"],
      ["pleiades", "Pleione"],
      ["homem_velho", "Aldebaran"],
      ["homem_velho", "Alcyone"],
      ["ema", "Acrux"],
      ["ema", "Rigil Kentaurus"],
      ["anta_do_norte", "Deneb"],
      ["veado", "Regor"],
      ["gato", "Felis"],
      ["saco_de_carvao", "Mimosa"],
      ["nuvens_de_magalhaes", "Grande Nuvem"],
      ["nuvens_de_magalhaes", "Pequena Nuvem"],
    ] as const) {
      expect(findStar(CONSTELLATIONS[id]!, name), `${name} em ${id}`).toBeDefined();
    }
    expect(CONSTELLATIONS.cruzeiro_do_sul!.stars[0]!.name).toBe("Acrux");
    expect(CONSTELLATIONS.pleiades!.stars[0]!.name).toBe("Alcyone");
    // A Serpente junta a Cabeça e a Cauda, os dois lados do Ofiúco.
    expect(findStar(CONSTELLATIONS.serpente!, "Unukalhai"), "Cabeça").toBeDefined();
    expect(findStar(CONSTELLATIONS.serpente!, "Alya"), "Cauda").toBeDefined();
  });
});
