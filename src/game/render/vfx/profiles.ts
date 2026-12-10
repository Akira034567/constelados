import type { EnemyKind } from "../../data/enemies";
import type { HeroId } from "../../data/heroes";
import type { Cell } from "./atlas";

/**
 * A assinatura visual de cada personagem nos efeitos:
 * - `color`: a cor da energia (cortes, raios, brilhos);
 * - `accent`: a segunda cor (miolo, faíscas, detalhes);
 * - `motif`: o desenho que voa junto (penas no Corvo, notas na Lira, gotas no Aquário...);
 * - `weapon`: como o golpe colado e o tiro aparecem.
 */
export type Weapon =
  /** Corte em arco (espada, foice, bico largo). */
  | "blade"
  /** Três riscos de garra (felinos, cães, ursos, pinças). */
  | "claw"
  /** Estocada reta (ferrão, bico, lança, chifre). */
  | "pierce"
  /** Pancada com onda no chão e lascas (clava, casco, escudo, cauda). */
  | "blunt"
  /** Flecha que risca o ar. */
  | "arrow"
  /** Esfera de energia com rastro do motivo. */
  | "orb";

export interface VfxProfile {
  color: string;
  accent: string;
  motif: Cell;
  weapon: Weapon;
}

const p = (color: string, accent: string, motif: Cell, weapon: Weapon): VfxProfile => ({ color, accent, motif, weapon });

export const HERO_VFX: Record<HeroId, VfxProfile> = {
  // ★3
  lince: p("#ffc861", "#fff1d0", "star", "claw"),
  flecha: p("#4ff0d2", "#e6fff9", "feather", "arrow"),
  corvo: p("#8d9bff", "#dfe3ff", "feather", "pierce"),
  escudo: p("#ffa77a", "#ffe6d8", "hex", "blunt"),
  lebre: p("#ffc3a1", "#ffffff", "star", "blunt"),
  mosca: p("#c6ff70", "#f4ffd8", "dot", "pierce"),
  pomba: p("#d9f0ff", "#b6f59a", "leaf", "orb"),
  raposa: p("#ff9440", "#ffe0b8", "ember", "orb"),
  taca: p("#d35cff", "#ffd1f0", "drop", "orb"),
  triangulo: p("#ffb347", "#fff1c9", "shard", "arrow"),
  // ★4
  lira: p("#ff8fd0", "#fff2d8", "note", "orb"),
  cisne: p("#98dcff", "#ffffff", "feather", "blunt"),
  altar: p("#ff9338", "#ffe7a3", "ember", "orb"),
  anta_do_norte: p("#d0a676", "#fff0d0", "rock", "blunt"),
  ave_do_paraiso: p("#4ff0bd", "#ffd76b", "feather", "orb"),
  buril: p("#cbb2ff", "#ffffff", "shard", "blade"),
  bussola: p("#6fd4ff", "#ffffff", "spark", "orb"),
  cabeleira_de_berenice: p("#ffd15c", "#fff3c9", "petal", "orb"),
  caes_de_caca: p("#ffad5c", "#fff4e0", "star", "claw"),
  camaleao: p("#78ff86", "#e0ff6b", "leaf", "orb"),
  cao_menor: p("#ffd596", "#ffffff", "star", "claw"),
  cavalo_menor: p("#c3a8ff", "#ffffff", "star", "blunt"),
  cerbero: p("#ff5533", "#ffd08a", "ember", "claw"),
  cocheiro: p("#ffdc7a", "#ffffff", "star", "blade"),
  compasso: p("#86ccff", "#ffffff", "gear", "orb"),
  coroa_austral: p("#9cf080", "#fff3c4", "leaf", "blunt"),
  coroa_boreal: p("#ffd45c", "#ffffff", "star", "orb"),
  coruja: p("#c09cff", "#ffe9a8", "feather", "arrow"),
  dourado: p("#ffc43d", "#fff3c9", "shard", "orb"),
  eridano: p("#55b2ff", "#d6f3ff", "drop", "orb"),
  escultor: p("#e0c69e", "#ffffff", "rock", "blunt"),
  esquadro: p("#92ccff", "#ffffff", "shard", "orb"),
  fornalha: p("#ff7024", "#ffd36b", "ember", "orb"),
  gato: p("#ffca80", "#ffffff", "star", "claw"),
  girafa: p("#ffbf5c", "#fff4dd", "leaf", "arrow"),
  golfinho: p("#52dcff", "#e0fbff", "bubble", "orb"),
  grou: p("#ff6e5e", "#ffffff", "feather", "orb"),
  hidra_macho: p("#5ff0cb", "#d6fff3", "drop", "pierce"),
  indio: p("#ff9152", "#ffe0b8", "feather", "arrow"),
  lagarto: p("#93ea5f", "#e9ffd1", "rock", "blunt"),
  leao_menor: p("#ffbf5c", "#ffffff", "star", "claw"),
  lobo: p("#b0c2ff", "#ffffff", "snow", "claw"),
  maquina_pneumatica: p("#94e4ff", "#ffffff", "gear", "orb"),
  mesa: p("#e6bb85", "#ffffff", "rock", "blunt"),
  microscopio: p("#7dffc0", "#ffffff", "bubble", "orb"),
  nuvens_de_magalhaes: p("#d09cff", "#ffd6f5", "smoke", "orb"),
  oitante: p("#74d1ff", "#ffffff", "gear", "orb"),
  pavao: p("#2fe0c4", "#5f8dff", "feather", "blunt"),
  peixe_austral: p("#5fdcff", "#e0fbff", "bubble", "orb"),
  peixe_voador: p("#929fff", "#e0e6ff", "drop", "blade"),
  pintor: p("#ff5fcb", "#5fdcff", "splat", "orb"),
  popa: p("#ffa77a", "#e0f6ff", "drop", "arrow"),
  quadrante_mural: p("#ffcf5c", "#ffffff", "star", "arrow"),
  quilha: p("#d0a676", "#d6f3ff", "drop", "blunt"),
  relogio: p("#ffd57a", "#ffffff", "gear", "orb"),
  reticulo: p("#ff5f5f", "#ffffff", "spark", "arrow"),
  saco_de_carvao: p("#8a70ff", "#d6ccff", "smoke", "orb"),
  serpente: p("#9cf070", "#ffffff", "drop", "pierce"),
  sextante: p("#82ccff", "#ffffff", "gear", "arrow"),
  telescopio: p("#9cc2ff", "#ffffff", "spark", "arrow"),
  triangulo_austral: p("#ffad5c", "#ffffff", "shard", "blunt"),
  tucano: p("#ffa81f", "#fff3c9", "feather", "pierce"),
  unicornio: p("#ffbcff", "#c8f0ff", "star", "orb"),
  veado: p("#c3ff8f", "#ffffff", "leaf", "blunt"),
  vela: p("#b6e2ff", "#ffffff", "streak", "orb"),
  // ★5
  aguia: p("#ffdc7a", "#ffffff", "feather", "arrow"),
  andromeda: p("#ff8fd0", "#c3b0ff", "star", "orb"),
  argo_navis: p("#ffd15c", "#74d1ff", "star", "orb"),
  baleia: p("#5fa8ff", "#d6ecff", "drop", "blunt"),
  boieiro: p("#ff9a42", "#ffe0b8", "star", "blunt"),
  cao_maior: p("#94d4ff", "#ffffff", "spark", "claw"),
  cefeu: p("#ffca5c", "#ffffff", "star", "orb"),
  centauro: p("#ffcb80", "#ffffff", "star", "pierce"),
  ema: p("#f5cb96", "#ffffff", "feather", "pierce"),
  fenix: p("#ff6e1f", "#ffd36b", "ember", "orb"),
  hercules: p("#ffbf5c", "#ffffff", "star", "blunt"),
  hidra: p("#70ff94", "#d6ff8a", "bubble", "blunt"),
  homem_velho: p("#82ccff", "#ffffff", "drop", "orb"),
  ofiuco: p("#82ffaa", "#fff3c4", "drop", "orb"),
  pegaso: p("#b09cff", "#e0f6ff", "feather", "orb"),
  perseu: p("#ca9cff", "#94ffd4", "star", "blade"),
  pleiades: p("#94c4ff", "#ffffff", "spark", "orb"),
  ursa_maior: p("#ffd596", "#ffffff", "star", "claw"),
  ursa_menor: p("#c3b0ff", "#ffffff", "spark", "orb"),
  // ★6
  escorpiao: p("#ff4555", "#9cf26b", "drop", "pierce"),
  cassiopeia: p("#a487ff", "#ffd86b", "star", "orb"),
  orion: p("#78afff", "#ffe7a3", "star", "arrow"),
  aries: p("#ffb347", "#fff1c9", "star", "blunt"),
  touro: p("#ff7047", "#ffd0a0", "rock", "blunt"),
  gemeos: p("#82b2ff", "#ffd36b", "star", "blade"),
  cancer: p("#ff8361", "#d6f3ff", "bubble", "claw"),
  leao: p("#ffbe42", "#fff3c9", "star", "claw"),
  virgem: p("#c3ff82", "#ffe9a8", "petal", "orb"),
  libra: p("#ffdc7a", "#c3d4ff", "star", "orb"),
  sagitario: p("#ff8fd0", "#ffd36b", "spark", "arrow"),
  capricornio: p("#74e0cd", "#d6fff8", "drop", "blunt"),
  aquario: p("#52c4ff", "#e0f8ff", "drop", "orb"),
  peixes: p("#ff94bb", "#94dcff", "bubble", "orb"),
  cruzeiro_do_sul: p("#94c4ff", "#ffffff", "spark", "blunt"),
  dragao: p("#70ffbb", "#ffd36b", "ember", "orb"),
};

/** Inimigos: a energia escura do Eclipse, com o tom de cada um. */
export const ENEMY_VFX: Record<EnemyKind, VfxProfile> = {
  fragmento: p("#ff4fd8", "#ffc2f0", "shard", "blade"),
  lente: p("#ff4f9a", "#ffd0e4", "spark", "orb"),
  buraco: p("#b04dff", "#e6c8ff", "smoke", "orb"),
  eclipse: p("#ff6b3c", "#ffd0a0", "ember", "blade"),
  cometa: p("#7ad7ff", "#e6f8ff", "snow", "blunt"),
  meteoro: p("#ff7a2e", "#ffd36b", "rock", "blunt"),
  pulsar: p("#8ab8ff", "#ffffff", "spark", "orb"),
  ana_branca: p("#d6ecff", "#9ad0ff", "hex", "orb"),
  magnetar: p("#c07aff", "#ff6bd0", "ring", "orb"),
  labareda: p("#ff6b2e", "#ffd36b", "ember", "orb"),
  asteroide: p("#d8a878", "#ff9a5c", "rock", "blunt"),
  gigante: p("#ff4d3c", "#ffb36b", "ember", "blunt"),
  espectro: p("#9affd8", "#c77dff", "smoke", "claw"),
  quasar: p("#ffffff", "#8ab8ff", "spark", "orb"),
};

/** O miolo escuro da energia do Eclipse (raios e fumaça dos inimigos). */
export const DARK_CORE = "#1a0626";

const NEUTRAL: VfxProfile = p("#ffe7a3", "#ffffff", "star", "blunt");

export function profileOf(kind: string, side: string): VfxProfile {
  if (side === "hero") return HERO_VFX[kind as HeroId] ?? NEUTRAL;
  if (side === "enemy") return ENEMY_VFX[kind as EnemyKind] ?? ENEMY_VFX.fragmento;
  return NEUTRAL;
}
