import type { Rarity } from "../core/types";
import { HEROES, HERO_IDS, type HeroId } from "./heroes";

/**
 * Banners: um para cada ★6. O elenco inteiro é dividido entre eles: cada ★5 e cada ★4 mora num
 * banner só, escolhido pelo céu ou pelo mito (os vizinhos de constelação, quem lutou com quem).
 * As Estrelas Anãs (★3) saem em todos, porque são a maior parte das puxadas.
 *
 * Os banners se revezam no destaque a cada 14 dias, na mesma ordem para todo mundo. A exceção é a
 * Estreia: uma conta nova escolhe qualquer um dos 15 e puxa nele, uma vez só.
 */
export interface BannerDef {
  /** O id do ★6 do banner. */
  id: HeroId;
  name: string;
  /** Uma linha de céu: quem está no banner e por quê. */
  lore: string;
  /** O único ★6 que sai neste banner. */
  hero6: HeroId;
  /** Os ★5 e ★4 deste banner (cada um mora num banner só). */
  heroes: HeroId[];
  /** O que pode sair em cada raridade. */
  pool: Record<Rarity, HeroId[]>;
}

/** As Estrelas Anãs saem em todos os banners. */
export const COMMON_HEROES: HeroId[] = HERO_IDS.filter((id) => HEROES[id].rarity === 3);

function banner(hero6: HeroId, name: string, lore: string, heroes: HeroId[]): BannerDef {
  const of = (rarity: Rarity) => heroes.filter((id) => HEROES[id].rarity === rarity);
  return { id: hero6, name, lore, hero6, heroes, pool: { 6: [hero6], 5: of(5), 4: of(4), 3: COMMON_HEROES } };
}

const LIST: BannerDef[] = [
  banner("orion", "O Cinturão do Caçador", "Órion caça com o Cão Maior pelas margens do Erídano.", [
    "cao_maior",
    "eridano",
    "fornalha",
    "buril",
    "reticulo",
  ]),
  banner("cruzeiro_do_sul", "Os Ponteiros do Sul", "O Centauro aponta a Cruz, e a Ema guarani bebe no Saco de Carvão.", [
    "centauro",
    "ema",
    "saco_de_carvao",
    "camaleao",
    "nuvens_de_magalhaes",
  ]),
  banner("leao", "O Primeiro Trabalho", "Hércules contra o Leão de Nemeia, e o Cérbero que ele ainda vai buscar.", [
    "hercules",
    "leao_menor",
    "cerbero",
    "coroa_boreal",
    "sextante",
  ]),
  banner("gemeos", "Os Cavaleiros Gêmeos", "Castor doma cavalos e Pólux luta. Pégaso galopa com eles.", [
    "pegaso",
    "cocheiro",
    "cavalo_menor",
    "unicornio",
    "cao_menor",
  ]),
  banner("sagitario", "O Centro da Galáxia", "A flecha do Sagitário e a Águia de Zeus miram o coração da Via Láctea.", [
    "aguia",
    "coroa_austral",
    "telescopio",
    "indio",
    "microscopio",
  ]),
  banner("aries", "A Busca do Velocino", "A nau Argo parte atrás do carneiro de ouro, com popa, quilha e vela.", [
    "argo_navis",
    "popa",
    "quilha",
    "vela",
    "bussola",
  ]),
  banner("virgem", "A Colheita da Primavera", "Spica e Arcturo: o Boieiro ara, a Virgem colhe e a Grande Ursa vigia.", [
    "boieiro",
    "ursa_maior",
    "caes_de_caca",
    "quadrante_mural",
    "cabeleira_de_berenice",
  ]),
  banner("escorpiao", "O Coração de Antares", "Ofiúco pisa no Escorpião e segura a Serpente. Órion nunca está no céu junto.", [
    "ofiuco",
    "serpente",
    "altar",
    "lobo",
    "hidra_macho",
  ]),
  banner("dragao", "O Polo Antigo", "Thuban já foi a estrela polar. Hoje o posto é da Ursa Menor, e Cassiopeia gira ao redor.", [
    "ursa_menor",
    "cassiopeia",
    "cisne",
    "lira",
    "lagarto",
  ]),
  banner("touro", "As Sete Irmãs", "As Plêiades no ombro do Touro, e o Homem Velho guarani que nasce delas.", [
    "pleiades",
    "homem_velho",
    "veado",
    "anta_do_norte",
    "girafa",
  ]),
  banner("cancer", "O Dorso da Hidra", "O caranguejo que Hera mandou e a Hidra de Lerna, com a Coruja e o Gato nas costas dela.", [
    "hidra",
    "coruja",
    "gato",
    "maquina_pneumatica",
    "relogio",
  ]),
  banner("libra", "A Régua do Céu", "Cefeu pulsa no ritmo que mede o universo. Libra pesa, com esquadro e compasso.", [
    "cefeu",
    "esquadro",
    "compasso",
    "triangulo_austral",
    "oitante",
  ]),
  banner("aquario", "As Águas do Céu", "Fomalhaut bebe da jarra do Aquário, e a Baleia nada no rio que ele derrama.", [
    "baleia",
    "peixe_austral",
    "escultor",
    "golfinho",
    "grou",
  ]),
  banner("capricornio", "O Solstício", "O Sol dá meia-volta no Trópico de Capricórnio, e a Fênix renasce entre as aves do sul.", [
    "fenix",
    "tucano",
    "pavao",
    "ave_do_paraiso",
    "pintor",
  ]),
  banner("peixes", "O Resgate de Andrômeda", "Perseu corta as correntes da princesa, e os Peixes fogem nadando.", [
    "andromeda",
    "perseu",
    "dourado",
    "peixe_voador",
    "mesa",
  ]),
];

export const BANNERS = Object.fromEntries(LIST.map((b) => [b.id, b])) as Partial<Record<HeroId, BannerDef>>;

export const bannerById = (id: string): BannerDef | undefined => BANNERS[id as HeroId];

/** O banner onde o herói sai (as Estrelas Anãs saem em todos: `null`). */
export function bannerOf(heroId: HeroId): BannerDef | null {
  return LIST.find((b) => b.hero6 === heroId || b.heroes.includes(heroId)) ?? null;
}

// ------------------------------------------------------------------ rotação

/** A ordem do destaque. Órion e Escorpião ficam em lados opostos: nunca dividem o céu. */
export const ROTATION: HeroId[] = LIST.map((b) => b.id);
export const ROTATION_DAYS = 14;
/** Segunda, 7 de dezembro de 2026, 0h em Brasília: começa o primeiro destaque. */
export const ROTATION_START = Date.UTC(2026, 11, 7, 3);
const PERIOD = ROTATION_DAYS * 86_400_000;

export interface BannerWindow {
  banner: BannerDef;
  start: Date;
  end: Date;
}

/** O banner em destaque em `now`; `offset` anda na fila (1 = o próximo, -1 = o anterior). */
export function featuredAt(now: Date, offset = 0): BannerWindow {
  const turn = Math.floor((now.getTime() - ROTATION_START) / PERIOD) + offset;
  const n = ROTATION.length;
  const start = ROTATION_START + turn * PERIOD;
  return { banner: BANNERS[ROTATION[((turn % n) + n) % n]!]!, start: new Date(start), end: new Date(start + PERIOD) };
}

/** O destaque de agora e os que vêm depois, um ciclo inteiro. */
export function upcoming(now: Date, count = ROTATION.length): BannerWindow[] {
  return Array.from({ length: count }, (_, i) => featuredAt(now, i));
}

/** Quando o banner volta (ou está) em destaque, a partir de `now`. */
export function nextWindowOf(bannerId: HeroId, now: Date): BannerWindow {
  return upcoming(now).find((w) => w.banner.id === bannerId)!;
}
