import type { HeroId } from "../../data/heroes";

/**
 * As regras que no PvE falam da intenção do inimigo (atordoado, provocado, camuflado, "quem mira",
 * "perde o ataque") e o que viram no duelo, onde os dois lados são heróis e ninguém telegrafa nada.
 * O motor aplica tudo isto quando `BattleState.pvp` existe; esta tabela é a referência (e a prova,
 * em `rules.test.ts`, herói por herói).
 */

export type PvpEquivalence = "equivalente" | "parcial" | "sem equivalente";

export interface PvpRule {
  hero: HeroId;
  /** Nome do poder (habilidade, ultimate ou passiva). */
  power: string;
  pve: string;
  pvp: string;
  status: PvpEquivalence;
}

/** Os estados, valendo para todos os heróis. */
export const PVP_STATUS_RULES = {
  atordoado:
    "Perde a ação (não a caminhada) na próxima vez do time dele; se foi atordoado na vez do próprio time e ainda não ativou nela, já nesta. Nos Gêmeos, as duas peças.",
  provocado:
    "Na próxima ativação, se agir, a habilidade tem de alcançar quem provocou, quando alguma escolha de alvo alcançar; se nenhuma alcança, fica livre. Some no fim da ativação.",
  camuflado:
    "Não é alvo direto de habilidade adversária (o Camaleão que não agiu, o Perseu do Capacete de Hades, o Oitante com outro aliado à vista). Área ainda pega.",
  mira:
    "'Quem mira' é quem alcançou a peça com uma habilidade desde o começo da vez do time dela (ferir, deslocar, envenenar, atordoar, provocar). Vale até o começo da vez seguinte desse time.",
  enfraquecido: "Causa −1 de dano com golpes e tiros (nunca menos que 1).",
  envenenado: "Causa −1 de dano com golpes e tiros (−2 com Girtab do Escorpião adversário), além do veneno do fim da rodada.",
} as const;

export const PVP_RULES: PvpRule[] = [
  {
    hero: "lince",
    power: "Provocar",
    pve: "Os inimigos colados viram a mira para o Lince.",
    pvp: "Os heróis adversários colados ficam provocados pelo Lince.",
    status: "equivalente",
  },
  {
    hero: "cao_menor",
    power: "Cão de Guarda",
    pve: "Os inimigos colados passam a mirá-lo.",
    pvp: "Os heróis adversários colados ficam provocados por ele.",
    status: "equivalente",
  },
  {
    hero: "pavao",
    power: "Leque",
    pve: "Os inimigos a até 2 casas passam a mirá-lo.",
    pvp: "Os heróis adversários a até 2 casas ficam provocados por ele.",
    status: "equivalente",
  },
  {
    hero: "pavao",
    power: "Olhos de Argos",
    pve: "Quem mira o Pavão fica marcado.",
    pvp: "Quem alcança o Pavão com uma habilidade fica marcado.",
    status: "equivalente",
  },
  {
    hero: "boieiro",
    power: "Cajado",
    pve: "O inimigo puxado (e, com Seginus, os colados nele) passa a mirar o Boieiro.",
    pvp: "O herói puxado (e os colados nele) fica provocado pelo Boieiro.",
    status: "equivalente",
  },
  {
    hero: "boieiro",
    power: "Arcturo",
    pve: "No começo do turno, 1 de escudo por inimigo que o mira (Arcturus: também nos aliados colados).",
    pvp: "No começo da vez do time, 1 de escudo por herói adversário que o alcançou com habilidade desde a vez anterior.",
    status: "equivalente",
  },
  {
    hero: "touro",
    power: "Olho de Aldebaran / Olhar Feroz",
    pve: "Quem mira o Touro fica marcado (Elnath: e enfraquecido).",
    pvp: "Quem alcança o Touro com uma habilidade fica marcado (Elnath: e enfraquecido).",
    status: "equivalente",
  },
  {
    hero: "camaleao",
    power: "Camuflagem",
    pve: "Se não agiu, nenhum inimigo o mira na próxima rodada.",
    pvp: "Se não agiu na vez do time, não é alvo direto de habilidade adversária até o fim da vez seguinte dele.",
    status: "equivalente",
  },
  {
    hero: "oitante",
    power: "Polo Discreto",
    pve: "Os inimigos só o miram se não houver outro herói à vista.",
    pvp: "Só é alvo direto se não houver outro herói do time dele à vista.",
    status: "equivalente",
  },
  {
    hero: "perseu",
    power: "Mirfak (Capacete de Hades)",
    pve: "Se abater, some: nenhum inimigo o mira na próxima rodada.",
    pvp: "Se abater, não é alvo direto até o fim da rodada seguinte.",
    status: "equivalente",
  },
  {
    hero: "cruzeiro_do_sul",
    power: "Cruzeiro (ultimate)",
    pve: "Cancela todas as intenções inimigas da rodada.",
    pvp: "Os heróis adversários perdem a ação na próxima vez do time deles (ainda andam).",
    status: "equivalente",
  },
  {
    hero: "capricornio",
    power: "Solstício (ultimate)",
    pve: "Todas as intenções inimigas giram 180°.",
    pvp: "Os heróis adversários dão meia-volta (vale para o que depende da frente: Carapaça, Colmeia...). Yen: escudo igual.",
    status: "parcial",
  },
  {
    hero: "libra",
    power: "Prato da Balança",
    pve: "O escudo é o dano da intenção de um inimigo.",
    pvp: "Pesa qualquer herói adversário de pé: o escudo é o ataque dele (menos enfraquecido e veneno).",
    status: "equivalente",
  },
  {
    hero: "relogio",
    power: "Atraso",
    pve: "O inimigo ataca por último na fase inimiga.",
    pvp: "O herói adversário não pode ser a 1ª ação da próxima vez do time dele (se houver outro a ativar).",
    status: "equivalente",
  },
  {
    hero: "bussola",
    power: "Rumo / Agulha",
    pve: "Vira o inimigo e a intenção dele; se ela acertar outro inimigo, +1.",
    pvp: "Vira o herói adversário. A Agulha não tem equivalente (não há intenção a desviar).",
    status: "parcial",
  },
  {
    hero: "cassiopeia",
    power: "Shedar",
    pve: "Quem gira com o Trono perde o ataque deste turno.",
    pvp: "Os heróis adversários girados ficam atordoados.",
    status: "equivalente",
  },
  {
    hero: "gemeos",
    power: "Abraço Imortal (Pollux)",
    pve: "Quem fica entre os irmãos no fim do turno perde o ataque.",
    pvp: "Quem fica entre os irmãos no fim da vez dos Gêmeos fica atordoado.",
    status: "equivalente",
  },
  {
    hero: "escorpiao",
    power: "Peçonha",
    pve: "Inimigos envenenados causam −1 (Girtab: −2).",
    pvp: "Heróis adversários envenenados causam −1 (Girtab: −2) com golpes e tiros.",
    status: "equivalente",
  },
  {
    hero: "leao",
    power: "Rugido",
    pve: "Os inimigos colados causam −1 nesta rodada.",
    pvp: "Os heróis adversários colados ficam enfraquecidos: −1 com golpes e tiros.",
    status: "equivalente",
  },
  {
    hero: "coruja",
    power: "Sabedoria",
    pve: "Mostra a intenção que o inimigo telegrafaria se replanejasse agora.",
    pvp: "Nada: no duelo ninguém telegrafa.",
    status: "sem equivalente",
  },
  {
    hero: "saco_de_carvao",
    power: "Arrependimento",
    pve: "+1 contra o Eclipse e os Eclipsados.",
    pvp: "Nada: os adversários são heróis, não Eclipsados.",
    status: "sem equivalente",
  },
  {
    hero: "mesa",
    power: "Toalha de Nuvens",
    pve: "O aliado logo atrás dela não leva dano de raio.",
    pvp: "Nada: heróis não disparam raio de intenção.",
    status: "sem equivalente",
  },
  {
    hero: "dragao",
    power: "Escamas / Escamas de Ferro",
    pve: "O raio inimigo fere 1 por parte do corpo; o golpe que pega só o corpo fere 1 (Edasich: 0).",
    pvp: "Nada: só vale contra as intenções dos Eclipsados.",
    status: "sem equivalente",
  },
];

/** Heróis com algum poder sem equivalente no duelo. */
export const PVP_WITHOUT_EQUIVALENT: HeroId[] = [...new Set(PVP_RULES.filter((r) => r.status === "sem equivalente").map((r) => r.hero))];
