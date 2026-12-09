import { CONSTELLATIONS, starLabel } from "./constellations";
import { HEROES, HERO_IDS, MAX_AWAKENING, type HeroId } from "./heroes";

/**
 * Despertares: cada cópia extra acende uma estrela da constelação do herói. Todos ganham +1 HP por
 * nível e +1 ATK no 3º e no 6º (`heroStats`). Nas ★5 e ★6, cada estrela também é um poder.
 */
export interface AwakeningNode {
  level: number;
  /** Estrela real que acende neste nível. A Coroa Completa da Cassiopeia acende a constelação inteira. */
  star?: string;
  /** Nome do poder; só nos Despertares especiais. */
  name?: string;
  /** O que o poder faz; nos de status, o ganho de status. */
  desc: string;
  special: boolean;
}

export const statText = (level: number) => (level === 3 || level === 6 ? "+1 HP e +1 ATK" : "+1 HP");

type Special = Omit<AwakeningNode, "level" | "special">;

const SPECIAL: Partial<Record<HeroId, Special[]>> = {
  escorpiao: [
    { star: "Acrab", name: "Ferrão Fundo", desc: "O veneno dura 3 rodadas em vez de 2." },
    { star: "Dschubba", name: "Picada Dupla", desc: "O Ferrão também envenena um inimigo vizinho de onde o Escorpião pousa." },
    { star: "Girtab", name: "Peçonha Densa", desc: "Inimigos envenenados causam −2 de dano em vez de −1." },
    { star: "Sargas", name: "Bote Ligeiro", desc: "O Bote Final custa 3 cargas." },
    { star: "Shaula", name: "Misericórdia", desc: "O Bote Final executa quem fica com 40% do HP ou menos." },
    {
      star: "Antares",
      name: "Coração Rubro",
      desc: "Cada abate do Escorpião espalha veneno nos inimigos vizinhos da vítima e devolve 2 cargas.",
    },
  ],
  cassiopeia: [
    { star: "Caph", name: "Reflexo Longo", desc: "O Reflexo alcança unidades a até 4 casas." },
    { star: "Segin", name: "Guarda Real", desc: "Aliados trocados pelo Reflexo ganham 1 de escudo." },
    { star: "Ruchbah", name: "Espelho Cortante", desc: "O Espelho causa 2 de dano." },
    { star: "Navi", name: "Trono Ágil", desc: "O Trono custa 3 cargas." },
    { star: "Shedar", name: "Vertigem", desc: "Inimigos girados pelo Trono perdem o próximo ataque." },
    {
      name: "Coroa Completa",
      desc: "Você escolhe o sentido do Trono: horário, anti-horário ou meia-volta. Arraste para onde vai a casa de cima.",
    },
  ],
  orion: [
    { star: "Bellatrix", name: "Luz Guardiã", desc: "Aliados atravessados pela Lança de Luz ganham 1 de escudo." },
    { star: "Rigel", name: "Caçada Veloz", desc: "A Caçada também devolve 2 de movimento." },
    { star: "Mintaka", name: "Impacto", desc: "A Lança de Luz empurra 1 casa o último inimigo que atravessa." },
    { star: "Alnilam", name: "Cinturão", desc: "As Três Marias custam 4 cargas." },
    { star: "Alnitak", name: "Ricochete", desc: "Tiro do Órion que abate ricocheteia: 2 de dano no inimigo mais próximo." },
    {
      star: "Betelgeuse",
      name: "Supernova",
      desc: "Uma vez por luta, ao cair, o Órion volta com metade do HP e causa 3 de dano em todos os inimigos vizinhos.",
    },
  ],
};

function nodesFor(id: HeroId): AwakeningNode[] {
  const special = SPECIAL[id];
  if (special) return special.map((node, i) => ({ ...node, level: i + 1, special: true }));
  // Sem poderes: as estrelas acendem da mais brilhante para a mais fraca, como na carta.
  const stars = CONSTELLATIONS[id]!.stars;
  return Array.from({ length: MAX_AWAKENING }, (_, i) => ({
    level: i + 1,
    star: stars[i] ? starLabel(stars[i]) : undefined,
    desc: statText(i + 1),
    special: false,
  }));
}

export const AWAKENINGS: Record<HeroId, AwakeningNode[]> = Object.fromEntries(HERO_IDS.map((id) => [id, nodesFor(id)])) as Record<
  HeroId,
  AwakeningNode[]
>;

export const awakeningNode = (id: HeroId, level: number): AwakeningNode | undefined => AWAKENINGS[id][level - 1];

/** Rótulo curto do poder, para o texto flutuante em batalha. */
export function awakeningLabel(id: HeroId, level: number): string {
  const node = awakeningNode(id, level);
  return node?.star ?? node?.name ?? `Despertar ${level}`;
}

/** Custo da ultimate já com o 4º Despertar (as três ★5/★6 barateiam a ultimate nele). */
export function ultCostFor(id: HeroId, awakening: number): number {
  const base = HEROES[id].ultCost;
  if (base === 0) return 0;
  return SPECIAL[id] && awakening >= 4 ? base - 1 : base;
}
