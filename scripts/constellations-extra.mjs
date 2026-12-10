/**
 * Desenhos feitos à mão para `scripts/gen-constellations.mjs`: o que o d3-celestial não traz pronto.
 *
 * As estrelas são sempre reais (posição, brilho e cor do próprio d3-celestial); só as linhas, e os poucos
 * pontos sintéticos das Nuvens de Magalhães, são desenho nosso. Uma estrela se escreve como:
 *   - "Cód desig": código IAU e designação do starnames.json ("Cru ε", "Her 102", "Tau θ2");
 *   - "Nome": nome próprio, se for único ("Aldebaran", "Rigil Kentaurus");
 *   - número: o HIP, para as estrelas sem nome nem designação;
 *   - "#chave": um ponto sintético declarado em `pontos` da própria figura.
 * Cada traçado é uma polilinha: ["A", "B", "C"] liga A–B e B–C.
 */

/**
 * Estrelas que os traçados do d3-celestial usam e que faltam no stars.6.json, copiadas do stars.8.json da
 * mesma versão 0.7.35.
 */
export const ESTRELAS_FORA_DO_CATALOGO = [
  // Mira (ο Cet), o pescoço da Baleia: variável da 2ª à 10ª grandeza; o catálogo traz 6,47.
  { hip: 10826, ra: 34.8366, dec: -2.9776, mag: 6.47, bv: "0.966" },
];

/**
 * Ajustes nos traçados do d3-celestial, por código IAU.
 *   - `poe`: polilinhas acrescentadas (a figura do d3 fica, ganha estrelas e linhas);
 *   - `tira`: segmentos do d3 removidos (quando uma estrela nova entra no meio deles);
 *   - `corta`: estrelas removidas com todas as suas linhas (só nas pontas de uma figura).
 *
 * As figuras pequenas do d3 (Cruzeiro, Cão Menor, Cães de Caça...) têm 2 a 4 estrelas; aqui ganham estrelas
 * vizinhas da mesma constelação até ao menos 5, porque cada Despertar acende uma estrela.
 */
export const AJUSTES = {
  // Máquina Pneumática: o corpo da bomba (ε–η–ι) e o bico (α–θ).
  Ant: { poe: [["Ant ε", "Ant η", "Ant ι"], ["Ant α", "Ant θ"]] },
  // Ave-do-Paraíso: a cauda de plumas segue de α para ε e η.
  Aps: { poe: [["Aps α", "Aps ε", "Aps η"]] },
  // Áries: a pata traseira desce de Bharani (41 Ari) por ε até Botein, "a barriguinha".
  Ari: { poe: [["Ari c", "Ari ε", "Ari δ"]] },
  // Buril: o cabo do cinzel sobe de β para a estrela sem nome logo ao norte.
  Cae: { poe: [["Cae β", 21958]] },
  // Cães de Caça: Chara e Cor Caroli no corpo de um cão (com 20 e 25 CVn); 24 CVn é a cabeça.
  CVn: { poe: [["CVn α2", "CVn 25", "CVn 20", "CVn β"], ["CVn 20", "CVn 24"]] },
  // Cão Menor: Gomeisa no pescoço, cabeça em γ e ε, orelha em 6 CMi; Procyon no peito, patas em δ1 e ζ.
  CMi: { poe: [["CMi ε", "CMi β", "CMi γ", "CMi 6"], ["CMi α", "CMi ζ"], ["CMi α", "CMi δ1"]] },
  // Compasso: além das duas pernas, o arco que ele risca (α–η–ε–δ–γ).
  Cir: { poe: [["Cir α", "Cir η", "Cir ε", "Cir δ", "Cir γ"]] },
  // Cabeleira de Berenice: as mechas caem de γ pelo aglomerado (12 e 23 Com) até 11 Com.
  Com: { poe: [["Com γ", "Com 12", "Com 11"], ["Com γ", "Com 23"]] },
  // Cruzeiro do Sul: a cruz e o losango em volta, como uma pipa, passando pela Intrometida (ε).
  Cru: { poe: [["Cru γ", "Cru β", "Cru α1", "Cru ε", "Cru δ", "Cru γ"]] },
  // Cavalo Menor: a cabeça fecha em triângulo com β, e o focinho vai até ε.
  Equ: { poe: [["Equ δ", "Equ β", "Equ α"], ["Equ α", "Equ ε"]] },
  // Fornalha: a boca do forno (ν–ω–α) e a chaminé até δ.
  For: { poe: [["For ν", "For ω", "For α"], ["For α", "For δ"]] },
  // Mesa: o tampo do monte se estende de μ a θ.
  Men: { poe: [["Men β", "Men μ"], ["Men α", "Men θ"]] },
  // Esquadro: a régua desce de η por κ até ι1.
  Nor: { poe: [["Nor η", "Nor κ", "Nor ι1"]] },
  // Oitante: o braço do instrumento sai de β por γ1 até θ.
  Oct: { poe: [["Oct β", "Oct γ1", "Oct θ"]] },
  // Pintor: a segunda perna do cavalete (β–δ–61–α).
  Pic: { poe: [["Pic β", "Pic δ", "Pic 61", "Pic α"]] },
  // Bússola: a agulha continua de γ por δ até κ.
  Pyx: { poe: [["Pyx γ", "Pyx δ", "Pyx κ"]] },
  // Retículo: a cruz de fios no meio do losango, em γ.
  Ret: { poe: [["Ret ε", "Ret γ", "Ret β"], ["Ret α", "Ret γ", "Ret δ"]] },
  // Escultor: o bloco de pedra fecha de α por η e θ até β.
  Scl: { poe: [["Scl α", "Scl η", "Scl θ", "Scl β"]] },
  // Escudo: a alça do escudo, de β a η.
  Sct: { poe: [["Sct β", "Sct η"]] },
  // Sextante: o arco graduado (γ–ε–δ).
  Sex: { poe: [["Sex γ", "Sex ε", "Sex δ"]] },
  // Telescópio: o tubo segue de ζ por λ até η.
  Tel: { poe: [["Tel ζ", "Tel λ", "Tel η"]] },
  // Triângulo: com o Triângulo Menor de Hevelius ao lado (6, 10 e 12 Tri).
  Tri: { poe: [["Tri 6", "Tri 10", "Tri 12", "Tri 6"]] },
  // Triângulo Austral: ε e ζ entram nos lados γ–β e α–γ, onde já estão no céu.
  TrA: {
    tira: [
      ["TrA β", "TrA γ"],
      ["TrA α", "TrA γ"],
    ],
    poe: [["TrA β", "TrA ε", "TrA γ", "TrA ζ", "TrA α"]],
  },
  // Hidra: a figura inteira cobre ~100° de céu, e numa projeção só a cauda sairia até 40% esticada. Fica da
  // cabeça até ξ Hya, sob a Taça: a parte que cabe no desenho sem distorcer mais de 3%.
  Hya: { corta: ["Hya β", "Hya γ", "Hya π", "Hya E"] },
  // Erídano: de Cursa a Achernar são ~60°, demais para uma projeção só. O rio começa em Beid (ο1) e corre
  // até Achernar, "o fim do rio".
  Eri: { corta: ["Eri β", "Eri μ", "Eri ν"] },
};

/**
 * As figuras que não são constelações da IAU: constelações perdidas, o céu tupi-guarani e objetos do céu.
 * `base` junta traçados do d3-celestial; `desenho` acrescenta polilinhas; `pontos` declara pontos sintéticos
 * (HIP negativo, único em todas as figuras).
 */
export const FIGURAS = {
  // A nau inteira, antes de Lacaille desmontá-la em Quilha, Popa e Vela.
  argo_navis: { code: "Arg", base: ["Car", "Pup", "Vel"] },

  // Cérbero (Hevelius): a serpente de três cabeças na mão de Hércules, nas estrelas 93 a 109 Her.
  cerbero: {
    code: "Cer",
    desenho: [
      ["Her 109", "Her 102"],
      ["Her 102", "Her 98", "Her 95"],
      ["Her 102", "Her 96"],
      ["Her 102", "Her 101", "Her 93"],
    ],
  },

  // Coruja (Noctua, Burritt 1833): pousada na ponta da cauda da Hidra (E Hya), entre a Hidra e a Balança.
  coruja: {
    code: "Noc",
    desenho: [["Lib 12", 72488, "Lib 4", "Hya m", "Hya 56", "Hya 57", "Hya E", "Hya 59", "Lib 12"]],
  },

  // Gato (Felis, Lalande 1799), entre a Hidra e a Máquina Pneumática. A cabeça é a estrela que a IAU
  // batizou de Felis em homenagem a ele.
  gato: {
    code: "Fel",
    desenho: [
      ["Felis", "Hya I", 47187, 46578],
      ["Felis", 48559, "Ant θ", 47187],
    ],
  },

  // Quadrante Mural (Lalande 1795), no norte do Boieiro, onde fica o radiante das Quadrântidas: o
  // quadrante com o vértice em i Boo, o arco a leste e a parede em Merga.
  quadrante_mural: {
    code: "Qua",
    desenho: [["Merga", "Boo i", 76568, 76594, 75043, "Boo i"]],
  },

  // Ema (Guirá Nhandu): o bico em Acrux e Mimosa, a cabeça no Saco de Carvão, o pescoço por Hadar e Rigil
  // Kentaurus, o corpo sobre o Triângulo Austral e o Altar, a cauda em Sargas e as pernas na Ave-do-Paraíso.
  ema: {
    code: "Ema",
    desenho: [
      ["Acrux", "Mimosa", "Hadar", "Rigil Kentaurus", "TrA β", "Ara α", "Sargas"],
      ["Rigil Kentaurus", "TrA γ", "Atria", "Ara β", "Ara α"],
      ["TrA γ", "Aps α"],
      ["Atria", "Aps γ"],
    ],
  },

  // Homem Velho (Tuya'i): o penacho nas Plêiades, a cabeça nas Híades, o corpo em Órion. Uma perna vai até
  // Rigel; a outra, que a mulher cortou, termina curta em Hatysa.
  homem_velho: {
    code: "Tuy",
    desenho: [
      ["Alcyone", "Ain"],
      ["Ain", "Secunda Hyadum", "Prima Hyadum", "Chamukuy", "Aldebaran", "Ain"],
      ["Aldebaran", "Bellatrix", "Betelgeuse", "Alnitak", "Alnilam", "Mintaka", "Bellatrix"],
      ["Mintaka", "Rigel"],
      ["Alnilam", "Hatysa"],
    ],
  },

  // Anta do Norte (Tapi'i), deitada na Via Láctea: a cabeça e a tromba em Cassiopeia, o lombo em Cefeu, a
  // barriga pelo Lagarto e a anca em Deneb.
  anta_do_norte: {
    code: "Tap",
    desenho: [
      ["Navi", "Caph", "Shedar", "Fulu"],
      ["Caph", "Cep δ", "Cep ζ", "Alderamin", "Cep η"],
      ["Caph", "And λ", "And κ"],
      ["And λ", "Lac α", "Cyg ρ", "Deneb"],
      ["Cep η", "Deneb", "Sadr"],
    ],
  },

  // Veado (Guaxu), em Vela e Quilha: a galhada de Naos a ψ Vel, a cabeça em Regor, o corpo em volta da
  // Falsa Cruz (Alsephina, Markeb, Avior, Aspidiske) e as patas descendo pela Quilha até Miaplacidus e ω Car.
  veado: {
    code: "Gua",
    desenho: [
      ["Naos", "Regor", "Vel b", "Suhail", "Vel ψ"],
      ["Regor", "Alsephina", "Vel κ", "Vel φ", "Vel μ"],
      ["Alsephina", "Avior", "Aspidiske", "Car q", "Car p", "Vel μ"],
      ["Car p", "Car θ", "Car ω"],
      ["Aspidiske", "Car υ", "Miaplacidus"],
    ],
  },

  // Plêiades (M45): a concha de Alcyone, Merope, Electra e Maia, o cabo até Atlas e Pleione, e as irmãs
  // mais apagadas ao lado.
  pleiades: {
    code: "M45",
    desenho: [
      ["Alcyone", "Merope", "Electra", "Maia", "Alcyone", "Atlas", "Pleione"],
      ["Electra", "Celaeno"],
      ["Maia", "Taygeta", "Asterope"],
    ],
  },

  // Nuvens de Magalhães: as estrelas de Dourado e Mesa em volta da Grande Nuvem, as de Tucano e Hidra Macho
  // em volta da Pequena, a barra de cada galáxia e a Ponte de Magalhães entre as duas. Os centros das
  // nuvens e 47 Tucanae são pontos sintéticos, com o brilho integrado de cada objeto.
  nuvens_de_magalhaes: {
    code: "Mag",
    pontos: {
      grande: { hip: -1, ra: 80.894, dec: -69.756, mag: 0.9, bv: 0.5, name: "Grande Nuvem" },
      pequena: { hip: -2, ra: 13.187, dec: -72.829, mag: 2.7, bv: 0.45, name: "Pequena Nuvem" },
      tuc47: { hip: -3, ra: 6.024, dec: -72.081, mag: 4.09, bv: 0.88, name: "47 Tucanae" },
    },
    desenho: [
      ["Dor θ", "Dor ε", "Dor ν", "Men WX", "Men β", "Men μ", "Dor θ"],
      ["Men μ", "#grande", "Dor ν"],
      ["Tuc π", "Tuc λ2", "Tuc κ", "Hyi λ", 377, "Tuc π"],
      [377, "#tuc47", "#pequena", "Tuc κ"],
      ["Hyi λ", "Men μ"],
    ],
  },

  // Saco de Carvão: a nebulosa escura ao lado do Cruzeiro, contornada pelas estrelas da borda, de Mimosa e
  // Acrux às do Centauro e da Mosca.
  saco_de_carvao: {
    code: "Saco",
    desenho: [["Mimosa", 64425, 65271, 65387, 64094, 62027, "Acrux", "Mimosa"]],
  },
};
