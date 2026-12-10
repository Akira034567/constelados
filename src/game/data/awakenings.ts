import { CONSTELLATIONS, starLabel } from "./constellations";
import { HEROES, HERO_IDS, MAX_AWAKENING, type HeroId } from "./heroes";

/**
 * Despertares: cada cópia extra acende uma estrela da constelação do herói. Todos ganham +1 HP por
 * nível e +1 ATK no 3º e no 6º (`heroStats`). Nas ★5 e ★6, cada estrela também é um poder.
 */
export interface AwakeningNode {
  level: number;
  /**
   * Estrela real que acende neste nível: o nome próprio ou, onde faltam nomes, a designação de Bayer
   * com a sigla da constelação ("β Phe"). Sem estrela, o poder acende a constelação inteira (a Coroa
   * Completa da Cassiopeia).
   */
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

  // ---------------------------------------------------------------- ★6 Nova
  aries: [
    { star: "Botein", name: "Chifres de Ouro", desc: "Colisões causadas pelo Áries doem +1." },
    { star: "Mesarthim", name: "Velo", desc: "A Marrada dá 1 de escudo ao Áries." },
    { star: "Bharani", name: "Tonteira", desc: "Inimigo arremessado pela Marrada que voa 2 casas ou mais fica atordoado." },
    { star: "Sheratan", name: "Carga Rápida", desc: "A Carga do Carneiro custa 3 cargas." },
    { star: "Hamal", name: "Carga Dourada", desc: "A Carga do Carneiro dá 1 de escudo ao Áries por inimigo arremessado." },
    { name: "Efeito Dominó", desc: "Quem o arremessado pela Marrada acerta também voa na mesma direção, em cadeia." },
  ],
  touro: [
    { star: "Secunda Hyadum", name: "Chifrada Longa", desc: "A Chifrada empurra 2 casas." },
    { star: "Elnath", name: "Olhar Feroz", desc: "Inimigo que mirar o Touro também fica enfraquecido." },
    { star: "Tianguan", name: "Alvo Marcado", desc: "A Chifrada atordoa inimigos marcados, mesmo sem bater." },
    { star: "Ain", name: "Estouro Rápido", desc: "O Estouro da Manada custa 3 cargas." },
    { star: "Chamukuy", name: "Manada", desc: "O Estouro da Manada atordoa os inimigos atropelados." },
    { star: "Aldebaran", name: "Fúria Rubra", desc: "Cada golpe que o Touro leva dá +1 de dano à próxima Chifrada (até +3)." },
  ],
  gemeos: [
    { star: "Alzirr", name: "Passo Gêmeo", desc: "Cada irmão anda +1 casa." },
    { star: "Wasat", name: "Golpe Gêmeo", desc: "Se os dois irmãos golpearem o mesmo inimigo na Dupla, ele fica atordoado." },
    { star: "Mebsuta", name: "Laço de Sangue", desc: "O Laço Fraterno dá +2 de dano em vez de +1." },
    { star: "Tejat", name: "Troca Rápida", desc: "O Imortal Dividido custa 3 cargas." },
    { star: "Alhena", name: "Dioscuros", desc: "No Imortal Dividido, cada irmão golpeia com +1 e os atingidos ficam marcados." },
    { star: "Pollux", name: "Abraço Imortal", desc: "No fim do turno, inimigos em linha entre os dois irmãos perdem o ataque da rodada." },
  ],
  cancer: [
    { star: "Asellus Borealis", name: "Colmeia Cheia", desc: "A Colmeia dá 2 de escudo." },
    { star: "Acubens", name: "Pinça Dupla", desc: "Com um só inimigo colado, ele leva as duas pinças." },
    { star: "Zubanah", name: "Aperto", desc: "Inimigos atingidos pelas Pinças ficam presos." },
    { star: "Asellus Australis", name: "Maré Cedo", desc: "A Maré Alta custa 3 cargas." },
    { star: "Tarf", name: "Ressaca", desc: "Os inimigos puxados pela Maré Alta levam dano igual ao ataque do Câncer." },
    { name: "Casco de Espinhos", desc: "O dano que a Carapaça zera volta para quem atacou." },
  ],
  leao: [
    { star: "Adhafera", name: "Rugido Longo", desc: "O Rugido alcança inimigos a até 2 casas." },
    { star: "Chertan", name: "Garra Funda", desc: "A Garra fere +1 inimigos enfraquecidos ou atordoados." },
    { star: "Algieba", name: "Juba Dourada", desc: "O Rugido dá 2 de escudo ao Leão." },
    { star: "Denebola", name: "Salto Ligeiro", desc: "O Salto Real custa 3 cargas." },
    { star: "Rasalas", name: "Salto Feroz", desc: "O Salto Real fere +1 e ruge se abater alguém." },
    { star: "Regulus", name: "Rugido do Rei", desc: "O Rugido atordoa em vez de enfraquecer." },
  ],
  virgem: [
    { star: "Zavijava", name: "Espiga Longa", desc: "A Espiga alcança 4 casas." },
    { star: "Heze", name: "Grão Dourado", desc: "A Espiga dá 2 de escudo." },
    { star: "Vindemiatrix", name: "Vindima", desc: "Cada cura da Virgem também dá 1 de carga a ela." },
    { star: "Porrima", name: "Primavera Cedo", desc: "A Primavera custa 4 cargas." },
    { star: "Minelauva", name: "Primavera Plena", desc: "A Primavera revive com o HP cheio." },
    { star: "Spica", name: "Semente", desc: "A Espiga também ergue um aliado caído a até 3 casas, na casa onde caiu, com 3 de HP." },
  ],
  libra: [
    { star: "Brachium", name: "Prato Largo", desc: "O Prato da Balança alcança 4 casas." },
    { star: "Zubenelhakrabi", name: "Contrapeso", desc: "O Prato da Balança dá +1 de escudo." },
    { star: "Zubenelgenubi", name: "Garra do Sul", desc: "O inimigo pesado no Prato fica enfraquecido." },
    { star: "υ Lib", name: "Juízo Rápido", desc: "O Juízo custa 4 cargas." },
    { star: "Zubeneschamali", name: "Juízo Final", desc: "Inimigo que o Juízo deixa com 25% do HP ou menos cai na hora." },
    { name: "Equilíbrio", desc: "O Prato da Balança também fere o inimigo pesado no mesmo valor do escudo." },
  ],
  sagitario: [
    { star: "Alnasl", name: "Ponta da Flecha", desc: "A Seta Curva alcança 5 casas." },
    { star: "Albaldah", name: "Seta Marcada", desc: "A Seta Curva deixa o alvo marcado." },
    { star: "Ascella", name: "Pontaria", desc: "A Seta Curva fere +1." },
    { star: "Kaus Borealis", name: "Céu Pronto", desc: "O Centro da Galáxia custa 3 cargas." },
    { star: "Nunki", name: "Chuva de Flechas", desc: "O Centro da Galáxia fere 3." },
    { star: "Kaus Australis", name: "Caçador", desc: "Uma vez por turno, a Seta Curva num inimigo já marcado não gasta a ação." },
  ],
  capricornio: [
    { star: "Prima Giedi", name: "Coice Duro", desc: "Colisões do Coice doem +1." },
    { star: "Wei", name: "Redemoinho Fundo", desc: "O Redemoinho alcança 4 casas e deixa o inimigo marcado." },
    { star: "Nashira", name: "Muda", desc: "Ao trocar de forma, ganha 1 de escudo (uma vez por turno)." },
    { star: "Dabih", name: "Solstício Cedo", desc: "O Solstício custa 4 cargas." },
    { star: "Yen", name: "Solstício Pleno", desc: "O Solstício também dá 2 de escudo a todos os aliados." },
    { star: "Deneb Algedi", name: "Cabra-Peixe", desc: "As duas naturezas de uma vez: a armadura da Cabra e o movimento do Peixe valem sempre." },
  ],
  aquario: [
    { star: "Albali", name: "Água Fria", desc: "Inimigos atingidos pelo Jorro ficam enfraquecidos." },
    { star: "Ancha", name: "Banho", desc: "Aliados atingidos pelo Jorro curam 2." },
    { star: "Sadaltager", name: "Jato Forte", desc: "O Jorro fere +1." },
    { star: "Sadachbia", name: "Cheia Rápida", desc: "O Dilúvio custa 3 cargas." },
    { star: "Sadalmelik", name: "Dilúvio Bravo", desc: "O Dilúvio fere 2 todos os inimigos." },
    { star: "Sadalsuud", name: "Sorte das Sortes", desc: "Inimigo que o Aquário faz dar a volta pela borda leva 3 de dano." },
  ],
  peixes: [
    { star: "Kuton", name: "Cordão Longo", desc: "O Cordão alcança 4 casas." },
    { star: "Torcular", name: "Laço Curativo", desc: "O Cordão cura 3 cada um." },
    { star: "Fumalsamakah", name: "Nó Firme", desc: "A parte do dano que passa pelo Cordão perde 1." },
    { star: "Revati", name: "Maré Rápida", desc: "A Maré Viva custa 3 cargas." },
    { star: "Alpherg", name: "Maré Cheia", desc: "A Maré Viva cura 5 e dá 1 de escudo a todos os aliados." },
    { star: "Alrescha", name: "Nó de Alrescha", desc: "Dois Cordões ao mesmo tempo: um Cordão novo só desfaz o mais antigo." },
  ],
  cruzeiro_do_sul: [
    { star: "Ginan", name: "Cruz Larga", desc: "A Cruz de Luz alcança aliados a até 2 casas em cruz." },
    { star: "Imai", name: "Luz Firme", desc: "A Cruz de Luz dá 3 de escudo." },
    { star: "Gacrux", name: "Rumo Sul Forte", desc: "O Rumo Sul dá +2 de movimento." },
    { star: "Mimosa", name: "Cruzeiro Pronto", desc: "O Cruzeiro custa 4 cargas." },
    { star: "Acrux", name: "Cruzeiro Pleno", desc: "O Cruzeiro também dá 2 de escudo a todos os aliados." },
    { name: "Luz do Sul", desc: "Aliados com escudo da Cruz de Luz causam +1 de dano enquanto o escudo durar." },
  ],
  dragao: [
    { star: "Grumium", name: "Bote Longo", desc: "No Enrosco, a cabeça avança até 4 casas." },
    {
      star: "Edasich",
      name: "Escamas de Ferro",
      desc: "Golpe inimigo que pega só o corpo não fere, e raio que para no corpo fere 1, não importa quantas partes atinja.",
    },
    { star: "Rastaban", name: "Estrangular", desc: "Inimigo apertado na curva também fica atordoado." },
    { star: "Altais", name: "Polo Ligeiro", desc: "O Thuban custa 3 cargas." },
    { star: "Aldhibah", name: "Serpente Antiga", desc: "O Dragão cresce até 9 casas, e o aperto do Thuban fere +1." },
    {
      star: "Eltanin",
      name: "Anéis do Dragão",
      desc: "O aperto fere o ataque vezes o número de partes coladas no inimigo, até 4 vezes.",
    },
  ],

  // ---------------------------------------------------------------- ★5 Supergigante
  aguia: [
    { star: "Okab", name: "Olhar Longo", desc: "O Olhar de Altair fere +1 alvos a 4 casas ou mais." },
    { star: "Alshain", name: "Ninho Alto", desc: "Na fileira de trás, a Águia começa o turno com 1 de escudo." },
    { star: "Almizan", name: "Visão Aguda", desc: "O Olhar de Altair deixa o alvo marcado." },
    { star: "Al Thalimain Prior", name: "Voo Rasante", desc: "A Rapina custa 3 cargas." },
    { star: "Tarazed", name: "Garras de Ferro", desc: "A Rapina larga o inimigo a até 4 casas, e a queda fere 4." },
    { star: "Altair", name: "Raio de Altair", desc: "O Olhar de Altair fere todos os inimigos da linha escolhida, até a borda." },
  ],
  andromeda: [
    { star: "Nembus", name: "Corrente Longa", desc: "A Corrente alcança 5 casas." },
    { star: "Almach", name: "Elos Pesados", desc: "Inimigo puxado pela Corrente leva 1 de dano por casa arrastada." },
    { star: "Mirach", name: "Resgate", desc: "Aliado puxado pela Corrente ganha 2 de escudo." },
    { star: "δ And", name: "Galáxia Próxima", desc: "A Galáxia Vizinha custa 3 cargas." },
    { star: "Alpheratz", name: "Grande Galáxia", desc: "A Galáxia Vizinha também puxa quem está a 3 casas, e os inimigos puxados ficam presos." },
    { name: "Correntes do Mar", desc: "Inimigos presos levam +1 de dano de qualquer fonte." },
  ],
  argo_navis: [
    { star: "Avior", name: "Vela Cheia", desc: "O Embarque alcança 5 casas." },
    { star: "Miaplacidus", name: "Casco Firme", desc: "O Embarque dá 3 de escudo em vez de 2." },
    { star: "Regor", name: "Abalroar", desc: "Inimigos empurrados pelo Rumo ao Velocino levam 2 de dano." },
    { star: "Suhail", name: "Remos", desc: "O Rumo ao Velocino custa 3 cargas." },
    { star: "Naos", name: "Velocino de Ouro", desc: "O Rumo ao Velocino anda até 4 casas, e a tripulação chega com 1 de escudo." },
    { star: "Canopus", name: "Estrela-Guia", desc: "Aliados colados na Argo ganham +1 de armadura." },
  ],
  baleia: [
    { star: "Menkar", name: "Bocarra", desc: "A Tragada alcança 4 casas." },
    { star: "Diphda", name: "Engolir", desc: "O inimigo trazido pela Tragada leva dano igual ao ataque da Baleia." },
    { star: "Dheneb", name: "Barbatana", desc: "A Tragada dá 2 de escudo à Baleia." },
    { star: "Baten Kaitos", name: "Fôlego", desc: "A Rabanada custa 3 cargas." },
    { star: "Kaffaljidhma", name: "Rabanada Dupla", desc: "A Rabanada também empurra a coluna da Baleia." },
    { star: "Mira", name: "Mira Variável", desc: "A Mira para de alternar: armadura 2 e +1 de dano em todas as rodadas." },
  ],
  boieiro: [
    { star: "Izar", name: "Cajado Longo", desc: "O Cajado alcança 3 casas." },
    { star: "Muphrid", name: "Golpe de Cajado", desc: "O inimigo puxado pelo Cajado leva dano igual ao ataque do Boieiro." },
    { star: "Seginus", name: "Rebanho", desc: "O Cajado também faz os inimigos colados no puxado mirarem o Boieiro." },
    { star: "Nekkar", name: "Pastor Atento", desc: "O Pastoreio custa 3 cargas." },
    { star: "Thiba", name: "Estouro do Gado", desc: "O Pastoreio empurra 2 casas." },
    { star: "Arcturus", name: "Guardião do Rebanho", desc: "O Arcturo protege também os aliados colados: cada um ganha 1 de escudo por inimigo que o mira." },
  ],
  cao_maior: [
    { star: "Mirzam", name: "Anúncio", desc: "O Faro dá até +3 de movimento." },
    { star: "Wezen", name: "Faro de Sangue", desc: "A Mordida ganha o bônus também contra inimigos envenenados ou marcados." },
    { star: "Adhara", name: "Presas", desc: "O bônus da Mordida vai a +3." },
    { star: "Aludra", name: "Brilho Rápido", desc: "O Sirius custa 3 cargas." },
    { star: "Furud", name: "Brilho Cegante", desc: "O Sirius alcança 3 casas e deixa os atingidos marcados." },
    { star: "Sirius", name: "Canícula", desc: "Abate com a Mordida devolve a ação e 2 de movimento, uma vez por turno." },
  ],
  cefeu: [
    { star: "Errai", name: "Cetro Longo", desc: "O Cetro alcança 1 casa a mais." },
    { star: "Alfirk", name: "Peso da Coroa", desc: "Inimigo atingido pelo Cetro a 3 casas ou mais é empurrado 1 casa para longe." },
    { star: "Kabalfird", name: "Por Cima", desc: "O Cetro passa por cima de aliados." },
    { star: "Al Kidr", name: "Régua Curta", desc: "A Régua do Universo custa 3 cargas." },
    { star: "The Garnet Star", name: "Estrela Granada", desc: "A Régua do Universo fere 2 cada inimigo empurrado." },
    { star: "Alderamin", name: "Rei do Norte", desc: "O Cetro alcança até a borda." },
  ],
  centauro: [
    { star: "Menkent", name: "Lança Longa", desc: "A Lança Dupla alcança 3 casas em linha." },
    { star: "Muhlifain", name: "Coice Traseiro", desc: "A Lança Dupla empurra 1 casa o inimigo mais distante que acertar." },
    { star: "Alnair", name: "Mestre Quíron", desc: "Os Ponteiros também valem para o Centauro quando um aliado está alinhado com ele." },
    { star: "Ke Kwan", name: "Galope Curto", desc: "As Patas Dianteiras custam 3 cargas." },
    { star: "Hadar", name: "Patas de Bronze", desc: "As Patas Dianteiras ferem 2 e atordoam os inimigos empurrados." },
    { star: "Rigil Kentaurus", name: "Ponteiros do Sul", desc: "Os Ponteiros dão +2 de dano em vez de +1." },
  ],
  ema: [
    { star: "Choo", name: "Passada", desc: "As Pernas Longas dão +3 de movimento." },
    { star: "Atria", name: "Bico de Ferro", desc: "A Bicada Larga empurra 1 casa os inimigos atingidos." },
    { star: "Sargas", name: "Fuga", desc: "Atacar não encerra o movimento da Ema." },
    { star: "Mimosa", name: "Pata Pronta", desc: "A Pisada custa 3 cargas." },
    { star: "Acrux", name: "Pisada Forte", desc: "A Pisada empurra 2 casas." },
    { star: "Hadar", name: "Disparada", desc: "Se andar 3 casas ou mais antes de agir, a Bicada Larga fere o dobro." },
  ],
  fenix: [
    { star: "Wurren", name: "Brasas", desc: "Os vizinhos do alvo da Labareda levam 2." },
    { star: "γ Phe", name: "Cinzas Quentes", desc: "As Cinzas ferem 4 e curam 3." },
    { star: "β Phe", name: "Queimadura", desc: "O alvo da Labareda fica envenenado por 2 rodadas." },
    { star: "ε Phe", name: "Asas Rápidas", desc: "O Voo de Fogo custa 3 cargas." },
    { star: "δ Phe", name: "Rastro de Fogo", desc: "O Voo de Fogo alcança 5 casas e fere 3 cada inimigo." },
    { star: "Ankaa", name: "Renascer", desc: "Uma vez por luta, ao cair, a Fênix explode em Cinzas e renasce com metade do HP." },
  ],
  hercules: [
    { star: "Sarin", name: "Clava Pesada", desc: "Colisões da Clava doem +1." },
    { star: "Rutilicus", name: "Pele do Leão", desc: "Cada abate do Hércules dá 2 de escudo a ele." },
    { star: "Rasalgethi", name: "Doze Trabalhos", desc: "Os Trabalhos vão até +5 de ataque." },
    { star: "π Her", name: "Braço Forte", desc: "O Segura o Céu custa 3 cargas." },
    { star: "Kornephoros", name: "Atlas", desc: "O inimigo arremessado pelo Segura o Céu leva dano igual ao ataque do Hércules." },
    { name: "Semideus", desc: "A Clava golpeia todos os inimigos colados e empurra cada um 2 casas para longe." },
  ],
  hidra: [
    { star: "Ukdah", name: "Sangue de Lerna", desc: "A Constrição também envenena por 2 rodadas." },
    { star: "Zhang", name: "Regeneração", desc: "A Hidra cura 2 no início de cada turno." },
    { star: "Minchir", name: "Cabeças Novas", desc: "As Cabeças contam golpes de 2 ou mais." },
    { star: "Ashlesha", name: "Lama Rasa", desc: "O Pântano de Lerna custa 3 cargas." },
    { star: "Minazal", name: "Pântano Venenoso", desc: "O Pântano de Lerna também envenena os inimigos presos." },
    { star: "Alphard", name: "Nove Cabeças", desc: "A Constrição golpeia mais um inimigo colado por Cabeça ganha na luta." },
  ],
  homem_velho: [
    { star: "Hatysa", name: "Bastão Longo", desc: "O Bastão alcança 3 casas." },
    { star: "Alcyone", name: "Verão Forte", desc: "O Verão dá 2 de escudo." },
    { star: "Aldebaran", name: "Pancada", desc: "O Bastão fere 2 o inimigo empurrado." },
    { star: "Bellatrix", name: "Chuva Cedo", desc: "A Chegada das Chuvas custa 3 cargas." },
    { star: "Betelgeuse", name: "Tempestade", desc: "Inimigos que a Chegada das Chuvas troca de lado levam 2 de dano." },
    { star: "Rigel", name: "Verão Eterno", desc: "O Verão protege todos os aliados feridos, não só o mais ferido." },
  ],
  ofiuco: [
    { star: "Cebalrai", name: "Antídoto Forte", desc: "O Antídoto cura 4." },
    { star: "Sabik", name: "Escama Protetora", desc: "O aliado curado pelo Antídoto ganha 1 de escudo." },
    { star: "Yed Posterior", name: "Peçonha Viva", desc: "O veneno nos inimigos fere 3 por rodada em vez de 2." },
    { star: "Saik", name: "Serpente Pronta", desc: "O Bastão de Asclépio custa 3 cargas." },
    { star: "Sinistra", name: "Serpente Longa", desc: "O Bastão de Asclépio cura 4 e envenena por 3 rodadas." },
    { star: "Rasalhague", name: "Serpentário Pleno", desc: "Cada cura do Ofiúco também envenena os inimigos colados no aliado curado." },
  ],
  pegaso: [
    { star: "Homam", name: "Fonte Funda", desc: "A fonte dura 3 rodadas." },
    { star: "Matar", name: "Água Viva", desc: "Quem se cura na fonte também ganha 1 de escudo." },
    { star: "Algenib", name: "Casco Ligeiro", desc: "O Pégaso anda +1 casa." },
    { star: "Markab", name: "Quadrado Ligeiro", desc: "O Grande Quadrado custa 3 cargas." },
    { star: "Scheat", name: "Coices", desc: "Os inimigos empurrados pelo Grande Quadrado levam 2 de dano." },
    { star: "Enif", name: "Asas Abertas", desc: "O Pégaso voa por cima das unidades, e o Galope Alado vale com 2 casas andadas." },
  ],
  perseu: [
    { star: "Miram", name: "Lâmina Curva", desc: "A Harpe também dobra contra inimigos marcados." },
    { star: "Atik", name: "Escudo de Atena", desc: "O Perseu começa cada turno com 1 de escudo." },
    { star: "Gorgonea Secunda", name: "Olhar Petrificante", desc: "Inimigo atingido pela Harpe fica preso." },
    { star: "Gorgonea Tertia", name: "Olhar Rápido", desc: "A Cabeça da Medusa custa 3 cargas." },
    { star: "Algol", name: "Olho do Demônio", desc: "A Cabeça da Medusa petrifica também a linha oposta." },
    { star: "Mirfak", name: "Capacete de Hades", desc: "Se abater com a Harpe, o Perseu some: nenhum inimigo o mira na próxima rodada." },
  ],
  pleiades: [
    { star: "Taygeta", name: "Aglomerado Largo", desc: "O Aglomerado alcança 3 casas." },
    { star: "Electra", name: "Sete Irmãs", desc: "A Irmandade dá 2 de escudo." },
    { star: "Maia", name: "Cura Plena", desc: "O Aglomerado cura 3." },
    { star: "Merope", name: "Reencontro Rápido", desc: "O Reencontro custa 3 cargas." },
    { star: "Atlas", name: "Pai Atlas", desc: "O Reencontro traz até 4 aliados e cura 4." },
    { star: "Alcyone", name: "Irmandade Total", desc: "Toda cura das Plêiades dá o escudo da Irmandade, com HP cheio ou não." },
  ],
  ursa_maior: [
    { star: "Megrez", name: "Pelagem", desc: "A Patada dá 3 de escudo." },
    { star: "Phecda", name: "Patada Forte", desc: "A Patada empurra 2 casas." },
    { star: "Merak", name: "Hibernação Funda", desc: "A Hibernação dá 6 de escudo." },
    { star: "Mizar", name: "Carro Ligeiro", desc: "O Grande Carro custa 3 cargas." },
    { star: "Alkaid", name: "Atropelo", desc: "Cada inimigo empurrado pelo Grande Carro leva 2 de dano." },
    { star: "Dubhe", name: "Abraço da Ursa", desc: "O escudo da Ursa Maior protege os aliados colados: o dano neles sai primeiro do escudo dela." },
  ],
  ursa_menor: [
    { star: "Yildun", name: "Norte Longo", desc: "O Norte alcança 4 casas." },
    { star: "Pherkad", name: "Guardas do Polo", desc: "O aliado curado pelo Norte ganha 1 de escudo." },
    { star: "Kochab", name: "Norte Forte", desc: "O Norte cura 4." },
    { star: "Akfa Farkadain", name: "Eixo Pronto", desc: "O Eixo do Céu custa 3 cargas." },
    { star: "Circitores", name: "Céu Parado", desc: "O Eixo do Céu também enfraquece todos os inimigos." },
    { star: "Polaris", name: "Estrela Polar", desc: "Enquanto a Ursa Menor estiver de pé, inimigos não deslocam nenhum aliado." },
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

/** Custo da ultimate já com o 4º Despertar (nas ★5/★6 com poderes, ele barateia a ultimate em 1). */
export function ultCostFor(id: HeroId, awakening: number): number {
  const base = HEROES[id].ultCost;
  if (base === 0) return 0;
  return SPECIAL[id] && awakening >= 4 ? base - 1 : base;
}
