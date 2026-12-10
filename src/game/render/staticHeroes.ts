import type { HeroId } from "../data/heroes";
import type { Twin } from "../data/twins";

/**
 * Heróis com modelo final pronto (feito fora do jogo e reduzido por `scripts/reduce-hero.mjs`):
 * entram como estão, parados, sem esqueleto nem receita. Cada um tem duas versões do mesmo
 * original: `close` para a ficha, o zoom e o Observatório, e `board` para o tabuleiro e o início,
 * onde a peça aparece pequena.
 */
export interface StaticHeroModel {
  close: string;
  board: string;
  /** Altura total da peça (m), do chão ao ponto mais alto; o modelo é escalado para ela. */
  height: number;
  /** Altura dos olhos (m) depois da escala, para enquadrar o rosto. */
  eyeY: number;
}

/**
 * A escala segue uma regra só: olhos a 1,66 m, como um humano em pé, e a peça inteira com no máximo
 * 2,05 m (o que passa disso, como mastro ou cajado, encolhe a figura). Quem fica agachado, sentado ou
 * no meio do salto recebe altura própria, com a nota ao lado.
 */
export const STATIC_HEROES: Partial<Record<HeroId, StaticHeroModel>> = {
  // Agachada, em posição de investida.
  aries: { close: "aries-perto.glb", board: "aries-tabuleiro.glb", height: 1.58, eyeY: 1.35 },
  touro: { close: "touro-perto.glb", board: "touro-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  gemeos: { close: "gemeos-perto.glb", board: "gemeos-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  cancer: { close: "cancer-perto.glb", board: "cancer-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  leao: { close: "leao-perto.glb", board: "leao-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  virgem: { close: "virgem-perto.glb", board: "virgem-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  libra: { close: "libra-perto.glb", board: "libra-tabuleiro.glb", height: 1.77, eyeY: 1.66 },
  // Agachada, com a cauda por cima: a ponta do ferrão é o ponto mais alto.
  escorpiao: { close: "escorpiao-perto.glb", board: "escorpiao-tabuleiro.glb", height: 1.7, eyeY: 1.05 },
  sagitario: { close: "sagitario-perto.glb", board: "sagitario-tabuleiro.glb", height: 1.94, eyeY: 1.66 },
  capricornio: { close: "capricornio-perto.glb", board: "capricornio-tabuleiro.glb", height: 1.94, eyeY: 1.66 },
  aquario: { close: "aquario-perto.glb", board: "aquario-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  peixes: { close: "peixes-perto.glb", board: "peixes-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  orion: { close: "orion-perto.glb", board: "orion-tabuleiro.glb", height: 1.98, eyeY: 1.66 },
  cruzeiro_do_sul: { close: "cruzeiro_do_sul-perto.glb", board: "cruzeiro_do_sul-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  dragao: { close: "dragao-perto.glb", board: "dragao-tabuleiro.glb", height: 2.0, eyeY: 1.66 },
  aguia: { close: "aguia-perto.glb", board: "aguia-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  andromeda: { close: "andromeda-perto.glb", board: "andromeda-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  argo_navis: { close: "argo_navis-perto.glb", board: "argo_navis-tabuleiro.glb", height: 2.02, eyeY: 1.66 },
  baleia: { close: "baleia-perto.glb", board: "baleia-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  boieiro: { close: "boieiro-perto.glb", board: "boieiro-tabuleiro.glb", height: 1.95, eyeY: 1.66 },
  cao_maior: { close: "cao_maior-perto.glb", board: "cao_maior-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  cassiopeia: { close: "cassiopeia-perto.glb", board: "cassiopeia-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  cefeu: { close: "cefeu-perto.glb", board: "cefeu-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  centauro: { close: "centauro-perto.glb", board: "centauro-tabuleiro.glb", height: 1.79, eyeY: 1.66 },
  ema: { close: "ema-perto.glb", board: "ema-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  fenix: { close: "fenix-perto.glb", board: "fenix-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  hercules: { close: "hercules-perto.glb", board: "hercules-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  hidra: { close: "hidra-perto.glb", board: "hidra-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  homem_velho: { close: "homem_velho-perto.glb", board: "homem_velho-tabuleiro.glb", height: 1.98, eyeY: 1.66 },
  ofiuco: { close: "ofiuco-perto.glb", board: "ofiuco-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  pegaso: { close: "pegaso-perto.glb", board: "pegaso-tabuleiro.glb", height: 1.98, eyeY: 1.66 },
  perseu: { close: "perseu-perto.glb", board: "perseu-tabuleiro.glb", height: 1.78, eyeY: 1.66 },
  pleiades: { close: "pleiades-perto.glb", board: "pleiades-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  ursa_maior: { close: "ursa_maior-perto.glb", board: "ursa_maior-tabuleiro.glb", height: 1.9, eyeY: 1.66 },
  // Menina: o cajado passa bem acima da cabeça.
  ursa_menor: { close: "ursa_menor-perto.glb", board: "ursa_menor-tabuleiro.glb", height: 1.85, eyeY: 1.45 },
  altar: { close: "altar-perto.glb", board: "altar-tabuleiro.glb", height: 1.77, eyeY: 1.66 },
  anta_do_norte: { close: "anta_do_norte-perto.glb", board: "anta_do_norte-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  ave_do_paraiso: { close: "ave_do_paraiso-perto.glb", board: "ave_do_paraiso-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  buril: { close: "buril-perto.glb", board: "buril-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  bussola: { close: "bussola-perto.glb", board: "bussola-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  cabeleira_de_berenice: { close: "cabeleira_de_berenice-perto.glb", board: "cabeleira_de_berenice-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  caes_de_caca: { close: "caes_de_caca-perto.glb", board: "caes_de_caca-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  // Com um pé sobre a pedra, curvado.
  camaleao: { close: "camaleao-perto.glb", board: "camaleao-tabuleiro.glb", height: 1.69, eyeY: 1.5 },
  cao_menor: { close: "cao_menor-perto.glb", board: "cao_menor-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  cavalo_menor: { close: "cavalo_menor-perto.glb", board: "cavalo_menor-tabuleiro.glb", height: 1.78, eyeY: 1.66 },
  cerbero: { close: "cerbero-perto.glb", board: "cerbero-tabuleiro.glb", height: 2.02, eyeY: 1.66 },
  cisne: { close: "cisne-perto.glb", board: "cisne-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  cocheiro: { close: "cocheiro-perto.glb", board: "cocheiro-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  compasso: { close: "compasso-perto.glb", board: "compasso-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  coroa_austral: { close: "coroa_austral-perto.glb", board: "coroa_austral-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  coroa_boreal: { close: "coroa_boreal-perto.glb", board: "coroa_boreal-tabuleiro.glb", height: 1.78, eyeY: 1.66 },
  coruja: { close: "coruja-perto.glb", board: "coruja-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  dourado: { close: "dourado-perto.glb", board: "dourado-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  eridano: { close: "eridano-perto.glb", board: "eridano-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  escultor: { close: "escultor-perto.glb", board: "escultor-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  esquadro: { close: "esquadro-perto.glb", board: "esquadro-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  fornalha: { close: "fornalha-perto.glb", board: "fornalha-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  // Agachado, pronto para o bote.
  gato: { close: "gato-perto.glb", board: "gato-tabuleiro.glb", height: 1.72, eyeY: 1.45 },
  girafa: { close: "girafa-perto.glb", board: "girafa-tabuleiro.glb", height: 1.91, eyeY: 1.66 },
  golfinho: { close: "golfinho-perto.glb", board: "golfinho-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  grou: { close: "grou-perto.glb", board: "grou-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  hidra_macho: { close: "hidra_macho-perto.glb", board: "hidra_macho-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  indio: { close: "indio-perto.glb", board: "indio-tabuleiro.glb", height: 1.9, eyeY: 1.66 },
  lagarto: { close: "lagarto-perto.glb", board: "lagarto-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  leao_menor: { close: "leao_menor-perto.glb", board: "leao_menor-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  lira: { close: "lira-perto.glb", board: "lira-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  lobo: { close: "lobo-perto.glb", board: "lobo-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  maquina_pneumatica: { close: "maquina_pneumatica-perto.glb", board: "maquina_pneumatica-tabuleiro.glb", height: 1.78, eyeY: 1.66 },
  mesa: { close: "mesa-perto.glb", board: "mesa-tabuleiro.glb", height: 1.88, eyeY: 1.66 },
  microscopio: { close: "microscopio-perto.glb", board: "microscopio-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  nuvens_de_magalhaes: { close: "nuvens_de_magalhaes-perto.glb", board: "nuvens_de_magalhaes-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  oitante: { close: "oitante-perto.glb", board: "oitante-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  pavao: { close: "pavao-perto.glb", board: "pavao-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  peixe_austral: { close: "peixe_austral-perto.glb", board: "peixe_austral-tabuleiro.glb", height: 2.02, eyeY: 1.66 },
  // No meio do salto, com as pernas dobradas.
  peixe_voador: { close: "peixe_voador-perto.glb", board: "peixe_voador-tabuleiro.glb", height: 1.75, eyeY: 1.45 },
  pintor: { close: "pintor-perto.glb", board: "pintor-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  popa: { close: "popa-perto.glb", board: "popa-tabuleiro.glb", height: 1.78, eyeY: 1.66 },
  quadrante_mural: { close: "quadrante_mural-perto.glb", board: "quadrante_mural-tabuleiro.glb", height: 1.77, eyeY: 1.66 },
  quilha: { close: "quilha-perto.glb", board: "quilha-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  relogio: { close: "relogio-perto.glb", board: "relogio-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  reticulo: { close: "reticulo-perto.glb", board: "reticulo-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  saco_de_carvao: { close: "saco_de_carvao-perto.glb", board: "saco_de_carvao-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  serpente: { close: "serpente-perto.glb", board: "serpente-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  sextante: { close: "sextante-perto.glb", board: "sextante-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  telescopio: { close: "telescopio-perto.glb", board: "telescopio-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  triangulo_austral: { close: "triangulo_austral-perto.glb", board: "triangulo_austral-tabuleiro.glb", height: 1.79, eyeY: 1.66 },
  tucano: { close: "tucano-perto.glb", board: "tucano-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  unicornio: { close: "unicornio-perto.glb", board: "unicornio-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  veado: { close: "veado-perto.glb", board: "veado-tabuleiro.glb", height: 1.93, eyeY: 1.66 },
  vela: { close: "vela-perto.glb", board: "vela-tabuleiro.glb", height: 2.05, eyeY: 1.66 },
  corvo: { close: "corvo-perto.glb", board: "corvo-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  escudo: { close: "escudo-perto.glb", board: "escudo-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
  flecha: { close: "flecha-perto.glb", board: "flecha-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  lebre: { close: "lebre-perto.glb", board: "lebre-tabuleiro.glb", height: 2.02, eyeY: 1.66 },
  lince: { close: "lince-perto.glb", board: "lince-tabuleiro.glb", height: 1.93, eyeY: 1.66 },
  mosca: { close: "mosca-perto.glb", board: "mosca-tabuleiro.glb", height: 1.87, eyeY: 1.66 },
  pomba: { close: "pomba-perto.glb", board: "pomba-tabuleiro.glb", height: 1.84, eyeY: 1.66 },
  raposa: { close: "raposa-perto.glb", board: "raposa-tabuleiro.glb", height: 1.95, eyeY: 1.66 },
  taca: { close: "taca-perto.glb", board: "taca-tabuleiro.glb", height: 1.82, eyeY: 1.66 },
  triangulo: { close: "triangulo-perto.glb", board: "triangulo-tabuleiro.glb", height: 1.8, eyeY: 1.66 },
};

/**
 * Os Gêmeos: o arquivo traz cada irmão como uma peça própria do modelo, com o nome dele (`castor`,
 * `polux`), dividindo material e texturas. Na ficha, na Coleção e no Observatório os dois aparecem
 * juntos, como no arquivo; no tabuleiro cada peça mostra só o seu irmão. No arquivo os dois ficam em V,
 * cada um girado para fora, então a peça sozinha gira para olhar para a frente, em torno do quadril.
 */
export interface TwinModel {
  /** Ponto do chão sob o quadril do irmão (x, z), no espaço do arquivo. */
  pivot: [number, number];
  /** Giro (rad) que o põe de frente. */
  facing: number;
}

const deg = (d: number) => (d * Math.PI) / 180;

export const TWIN_MODELS: Record<Twin, TwinModel> = {
  // Castor olha 45° para a esquerda do par; Pólux, 65° para a direita.
  castor: { pivot: [-0.23, 0.03], facing: deg(45) },
  polux: { pivot: [0.39, -0.075], facing: deg(-65) },
};

/** Qual versão do modelo a cena pede. */
export type HeroDetail = "close" | "board";

const HOSTED: Record<string, string> = JSON.parse(import.meta.env.VITE_MODEL_URLS ?? "{}");

/** Onde está o arquivo: `public/models/heroes/`, ou a URL que o build passar em `VITE_MODEL_URLS`. */
export const staticModelUrl = (file: string): string => HOSTED[file] ?? `${import.meta.env.BASE_URL}models/heroes/${file}`;
