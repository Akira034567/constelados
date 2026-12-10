/**
 * Nebulosas: o lugar de farmar. Nuvens de gás e poeira onde as estrelas nascem. Cada uma é uma luta
 * avulsa e repetível (sem mapa, HP cheio) que rende Poeira Estelar, para a Ascensão, e Elixires.
 * Vencer uma abre a seguinte.
 */
export interface NebulaDef {
  id: string;
  name: string;
  /** Designação de catálogo real (Messier, Barnard, NGC). */
  catalog: string;
  /** Nível dos inimigos. */
  level: number;
  /** Poeira Estelar por vitória (+50% dentro da meta de turnos). */
  dust: number;
  /** Elixires Estelares por vitória (+50% dentro da meta de turnos). */
  elixirs: number;
  /** Lutas possíveis: cada entrada sorteia uma. */
  encounters: string[];
  lore: string;
}

export const NEBULAE: NebulaDef[] = [
  {
    id: "lagoa",
    name: "Nebulosa da Lagoa",
    catalog: "M8",
    level: 1,
    dust: 6,
    elixirs: 2,
    encounters: ["vanguarda", "emboscada", "cauda", "brasa"],
    lore: "Uma lagoa de gás rosado em Sagitário. Até a olho nu ela aparece, como uma mancha de luz.",
  },
  {
    id: "caranguejo",
    name: "Nebulosa do Caranguejo",
    catalog: "M1",
    level: 10,
    dust: 10,
    elixirs: 4,
    encounters: ["vanguarda", "lentes-gemeas", "emboscada", "farol"],
    lore: "O que sobrou de uma estrela que explodiu em 1054. No coração, um pulsar ainda gira 30 vezes por segundo.",
  },
  {
    id: "aguia",
    name: "Nebulosa da Águia",
    catalog: "M16",
    level: 20,
    dust: 16,
    elixirs: 6,
    encounters: ["lentes-gemeas", "horizonte", "cinturao", "chuva"],
    lore: "Abriga os Pilares da Criação, colunas de poeira onde estrelas novas estão nascendo agora mesmo.",
  },
  {
    id: "cabeca-de-cavalo",
    name: "Cabeça de Cavalo",
    catalog: "B33",
    level: 30,
    dust: 24,
    elixirs: 8,
    encounters: ["horizonte", "gravidade", "sombras", "escolta"],
    lore: "Uma nuvem escura recortada contra o brilho vermelho atrás dela, logo abaixo do cinturão do Órion.",
  },
  {
    id: "carina",
    name: "Nebulosa de Carina",
    catalog: "NGC 3372",
    level: 40,
    dust: 32,
    elixirs: 10,
    encounters: ["gravidade", "horizonte", "lentes-gemeas", "berco"],
    lore: "Quatro vezes maior que a de Órion e só visível do hemisfério sul. Ali mora Eta Carinae, prestes a explodir.",
  },
];

export const NEBULA_GOAL_BONUS = 0.5;

export const nebulaById = (id: string) => NEBULAE.find((n) => n.id === id);
export const nebulaIndex = (id: string) => NEBULAE.findIndex((n) => n.id === id);
