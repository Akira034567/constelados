# Constelados: documento de design

> Tática em grade, em retrato, jogada com uma mão. Constelações viram heróis no Observatório
> (o gacha), e a raridade muda o que cada uma faz no tabuleiro.

## Premissa

O céu está apagando: o **Eclipse** devora constelações, uma estrela de cada vez. Você é a
Cartógrafa ou o Cartógrafo Celeste. No **Observatório**, você desperta constelações como heróis
e os leva em **Expedições** pelo mapa estelar até a estrela apagada.

## Loop

```
Observatório (invocar) → Time (formação de 4, no menu de antes da luta) → Carta Celeste (Fragmentos + Elixires) → Observatório …
                                                   ↘ Nebulosas (Poeira + Elixires) → Evoluir e Ascender
                                                   ↘ Elite e Provas do Evento (Astrolábios) → Loja
```

- **Fragmentos de Céu:** a moeda do Observatório. Vêm da Carta Celeste (primeira vitória de cada
  estágio, estrelas novas, repetições) e dos [Presentes](#presentes) do dia. Não existe dinheiro
  real.
- **Elixires Estelares:** sobem o nível dos heróis, na ficha do herói (aba Evoluir). Vêm das
  vitórias na Carta Celeste e nas Nebulosas; a conta nova começa com 30.
- **Poeira Estelar:** paga a Ascensão Estelar. Vem das Nebulosas e das duplicatas de heróis já no
  máximo.
- **Astrolábios:** a moeda da [Loja](#loja-de-astrolábios). Vêm da [Elite](#elite) e das Provas do
  [Evento](#eventos).
- **Experiência:** toda vitória dá um pouco a cada herói que entrou na luta (caídos inclusive). O
  grosso do nível vem dos Elixires, por escolha do jogador.

## Expedição

A Expedição tem duas abas, lado a lado no topo da tela: a **Carta Celeste** (a campanha) e as
**Nebulosas** (o farm). O atalho "Nebulosas" da Home abre direto na segunda.

### Carta Celeste (campanha)

Dez capítulos de dez estágios, num mapa vertical: o estágio 1 embaixo e o Eclipse do capítulo
no alto, ligados por uma trilha que se acende conforme o jogador avança. Cada estágio leva o nome
de uma estrela de verdade e é uma luta com o esquadrão de HP cheio. Vencer abre o seguinte; o 10º
de cada capítulo é o chefe, e vencê-lo abre o próximo capítulo. A luta em andamento fica salva.

Os capítulos são **mundos numa fileira que rola para o lado**, acima do mapa: cada um é uma esfera
na cor do capítulo com o numeral no meio, e um anel em volta mostra quanto dele já foi vencido
(dourado e cheio quando todo; um selo de estrela quando tem todas as estrelas). Os fechados são
esferas escuras com cadeado, e tocar num deles diz o que falta para abrir. O mundo escolhido se abre
numa pílula com o nome e as estrelas (`26/30`) e a fileira o traz para o meio da tela. Entre um mundo
e o seguinte, o caminho fica dourado quando o de antes foi vencido. A fileira não aperta com mais
capítulos: só fica mais comprida, e as pontas somem aos poucos para indicar que continua.

| Capítulo | Nome | Inimigos | Reforço dos inimigos |
|---|---|---|---|
| I | Crepúsculo | Nv 1–9 | — |
| II | Lua Nova | Nv 9–18 | HP ×1,1 |
| III | Meia-Noite | Nv 18–27 | HP ×1,2, +1 de ataque |
| IV | Penumbra | Nv 27–36 | HP ×1,32, +1 de ataque |
| V | Eclipse Total | Nv 36–45 | HP ×1,45, +2 de ataque |
| VI | Céu Partido | Nv 46–51 | HP ×1,55, +2 de ataque, 1 de escudo |
| VII | Mar de Estilhaços | Nv 52–57 | HP ×1,64, +2 de ataque, +1 de armadura, 1 de escudo |
| VIII | Vazio | Nv 58–63 | HP ×1,73, +3 de ataque, +1 de armadura, 2 de escudo |
| IX | Via Láctea | Nv 64–69 | HP ×1,83, +3 de ataque, +1 de armadura, 2 de escudo |
| X | Grande Atrator | Nv 70–75 | HP ×1,93, +3 de ataque, +1 de armadura, 3 de escudo |

Dentro do capítulo, o reforço de HP cresce mais 0,6% por estágio. Os encontros também pesam mais:
nos capítulos altos entram Cerco, Vórtice, Abismo, as lutas de cinco Eclipsados novos (Gigantes
Vermelhas, Tempestade Solar, Bombardeio, Farol do Abismo) e os Eclipses coroados. Os dez Eclipsados
novos entram aos poucos, do capítulo I ao IV ([INIMIGOS.md](INIMIGOS.md)).

**Depois do Eclipse (capítulos VI a X):** o tabuleiro cresce e ganha **destroços**:

| Capítulo | Tabuleiro | Destroços | Inimigos por luta | Chefe |
|---|---|---|---|---|
| VI | 6×7 | 2 a 4 | 5 a 6 | Eclipse do Céu Partido (com dois Asteroides e duas Lentes) |
| VII | 6×8 | 2 a 4 | 6 | Eclipse dos Estilhaços (com duas Anãs Brancas coladas nele) |
| VIII | 7×8 | 3 a 5 | 5 a 7 | Os Eclipses do Vazio (dois Eclipses na mesma luta) |
| IX | 10×10 | 4 a 6 | 9 a 11 | Eclipse da Via Láctea (dois Eclipses, Lentes, Anãs Brancas e Asteroides) |
| X | 10×10 | 5 a 8 | 11 a 13 | Os Eclipses do Grande Atrator (três Eclipses lado a lado e nove Eclipsados) |

O IX e o X são campos abertos: um exército em cada luta, que leva de 11 a 14 turnos de meta.

Um destroço é uma casa fora do jogo, que vale como a borda: ninguém pisa, salta, surge nem é
empurrado para ela; laser e investida param antes dela; unidade empurrada contra um destroço leva
1 de dano de colisão. Todo encontro é validado por teste: as casas de entrada livres, nenhum
inimigo em destroço e todas as casas livres ligadas entre si. A folha do estágio mostra o tamanho
do tabuleiro, quantos destroços há e a armadura e o escudo de cada inimigo.

**Estrelas (até 3 por estágio):** vencer; nenhum herói cair; vencer dentro da meta de turnos.

**Prêmios:**
- **primeira vitória:** Fragmentos (40 × escala; o chefe, 300 × escala, com escala = 1 + 0,25 por
  capítulo) e Elixires (3 + 2 por capítulo; o chefe, o triplo);
- **cada estrela nova** (a 2ª e a 3ª): +25% dos Fragmentos do estágio;
- **repetir um estágio vencido:** 15% dos Fragmentos e um terço dos Elixires.
- **varredura** (só nos estágios com as 3 estrelas): a vitória sem jogar a luta, na folha do estágio,
  1 de cada vez ou 5 de uma vez. Rende os Elixires da repetição e a experiência do esquadrão, **nunca
  Fragmentos**, e só **10 por dia** somando todos os estágios (o dia vira à 0h de Brasília, como o
  login diário; o contador fica no save). Por quê: sem isso, a Carta Celeste viraria fonte infinita de
  gemas sem jogar, e de Elixires que tirariam o sentido das Nebulosas. Gema continua vindo de jogar:
  primeira vitória, estrelas e a repetição jogada.

A folha do estágio mostra os inimigos (com HP e ataque já reforçados), o nível médio do esquadrão
contra o da luta ("Equilibrado", "Desafiador", "Muito difícil"), as três estrelas e os prêmios.

### Elite

A Carta Celeste tem duas trilhas, **Normal** e **Elite**, num seletor acima dos capítulos. A Elite
aparece com cadeado até o primeiro Eclipse cair, e cada capítulo Elite abre quando o Eclipse do
capítulo cai na campanha normal. São **cinco estágios por capítulo** (50 ao todo), cada um com o
nome de uma estrela que não está na campanha; o 5º é o chefe, uma Sombra do capítulo. Os inimigos
começam dois níveis acima do Eclipse do capítulo e sobem um por estágio, com o HP do capítulo ×1,1.

Cada capítulo Elite tem uma **Distorção**, que vale para todas as lutas dele e aparece no alto do
mapa e na folha do estágio:

| Capítulo | Distorção | Efeito |
|---|---|---|
| I | Vigília | os inimigos entram com 2 de escudo |
| II | Passo Largo | os inimigos andam 1 casa a mais |
| III | Couraça | +1 de armadura |
| IV | Sombra Longa | 1 casa a mais e 2 de escudo |
| V | Noite Sem Fim | +1 de armadura e 3 de escudo |
| VI | Rachadura | +1 de armadura e 1 casa a mais |
| VII | Maré Escura | 5 de escudo |
| VIII | Fim do Céu | +1 de armadura, 1 casa a mais e 4 de escudo |
| IX | Correnteza Galáctica | +1 de armadura, 1 casa a mais e 5 de escudo |
| X | Atração Total | +2 de armadura, 1 casa a mais e 5 de escudo |

A Elite dos capítulos VI a X usa os tabuleiros grandes e os destroços da campanha.

**Estrelas:** as mesmas da campanha. **Prêmios:** primeira vitória em **Astrolábios**
(15 + 10 por capítulo; o chefe, o triplo) e Poeira (8 + 6 por capítulo; o chefe, o dobro); cada
estrela nova, +5 Astrolábios; repetir, 20% dos Astrolábios (no mínimo 3) e um terço da Poeira.

## Combate

- **Grade:** 5×6, em retrato (6×7, 6×8, 7×8 e 10×10 nos capítulos VI a X, com destroços). Seus heróis
  entram nas duas linhas de baixo e os inimigos nas de cima.
- **Formação:** as 4 vagas do time são casas fixas do tabuleiro. As vagas 1 e 2 ficam na
  fileira de baixo, no centro; as 3 e 4, uma fileira acima, nas pontas. No tabuleiro de largura 6
  as vagas ficam espelhadas (colunas 1 e 4 embaixo, 0 e 5 acima; no de largura 10, colunas 3 e 6 e
  2 e 7); no de largura 7, o desenho do 5×6 vai uma coluna para o centro. Cada herói entra sempre na
  casa da sua vaga, mesmo que um colega tenha caído, e vaga vazia é permitida.
- **Times e o menu de formação (14/12/2026):** não há mais tela nem aba de Esquadrão. O jogador deixa
  até **5 times** montados, e escolhe um antes de cada luta: na folha da luta (Carta Celeste, Elite,
  Provas), um toque na aba do time troca, e "Editar" abre o menu inteiro; nas Nebulosas, entrar abre o
  menu, e a luta começa no botão dele; no resultado, "Formação" abre o menu e já luta de novo dali. O
  menu mostra as abas dos 5 times, as 4 vagas como ficam no tabuleiro (as da frente um passo acima), a
  Magnitude, as famílias (o bônus aceso com 2; as outras com "1/2") e os heróis do jogador. Toque num
  herói para escalar (na vaga escolhida ou na primeira livre) ou tirar; toque em duas vagas para trocar
  as posições. Toda troca já fica salva, e o time mexido por último é o da vez: a **última formação
  fica salva** (`save.squad` é sempre `teams[team]`, nunca vazio). Time ainda não montado fica vazio e
  só vira o da vez quando ganha alguém.
- **Tipo e associação sempre à vista:** toda carta de herói (Coleção, menu de formação, vagas, ficha,
  ficha da peça na batalha) mostra a **classe** (o tipo, em ícone branco) e a **família** (a
  associação: Boreal ❄ em ciano, Austral ⚓ em âmbar, Zodíaco em lilás, com ícone e cor; a Libra mostra
  as três).
- **Ritmo da rodada:** os inimigos se posicionam e **telegrafam** o ataque → você joga → os ataques
  telegrafados acontecem → repete.
- **Intenções relativas:** a intenção do inimigo é presa à posição e à direção dele. Empurrar,
  puxar, trocar ou girar um inimigo muda onde o ataque cai: tirar a mira de cima dos heróis.
- **Sem fogo amigo (14/12/2026):** ninguém fere o próprio lado, nem herói a herói, nem Eclipsado a
  Eclipsado (no duelo, vale o time de cada um). Empurrar, puxar e trocar aliados continua valendo; só o
  dano some: o golpe, o laser ou o colapso passam pelo aliado sem ferir, e a colisão só dói em quem é
  inimigo de quem causou. Ferir a si mesmo (a Oferenda do Altar) continua. **Amparo:** quando a ação de
  um herói ★6 pegaria um aliado (o Jorro e o Dilúvio do Aquário, um inimigo arremessado pelo Áries ou
  pelo Touro contra um aliado), o aliado ganha 1 de escudo, até ter 2. O teto segura o Jorro, que pode
  passar por aliados todo turno. Consequências: a Agulha da Bússola virou "o inimigo virado fica
  marcado"; a Gigante Vermelha não derruba outra em cadeia; a IA não desconta mais acertar um aliado.
  O Coice do Capricórnio, que só empurrava e valia por jogar o inimigo na mira de outro, passou a
  golpear com o ataque dele antes de empurrar 2 casas: medido numa rodada completa no nível 40, ele
  voltou ao valor de antes (12,7 contra 12,9; sem o golpe, 7,2). A Cassiopeia perdeu valor parecido no
  Reflexo, mas segue acima da mediana dos ★5 e ficou como está. Pela mesma razão, a Corrente da
  Andrômeda, a Tragada da Baleia, o Cajado do Boieiro e o Bastão do Homem Velho passaram a ferir o
  inimigo deslocado com metade do ataque, para cima (Diphda e Muphrid: o ataque inteiro; Aldebaran:
  +2; Almach: +1 por casa, somado), e a Maré Alta do Câncer fere com o ataque +2. Medido do mesmo
  jeito, sem Despertar: Baleia 5,6 → 9,5 (antes 11,1), Boieiro 4,3 → 8,3 (8,0), Homem Velho
  7,4 → 11,4 (12,2), Andrômeda 8,1 → 10,5 (12,7) e a ult do Câncer 17,8 → 23,5 (23,2). A Fênix
  perdeu um pouco no Voo de Fogo, mas ficou na mediana dos ★5 e não mudou.
- **Para onde a peça olha** (só visual, sem efeito nas regras): cada peça fica virada para a direção
  do último passo que deu ou da última mira. O esquadrão entra de frente para a câmera. Inimigos de
  golpe ou laser ficam de frente para onde vão atacar, e quem gira no Trono gira a frente junto.
  Enquanto o jogador arrasta a peça ou a mira, o herói já vira para onde vai. Mirar a própria casa
  (Lira curando a si mesma, Asas do Cisne) não vira. O Eclipse fica sempre de frente para a câmera.
- **Seu turno:**
  - cada herói tem **pontos de movimento** e **uma ação**;
  - pode mover em partes, mas agir encerra o movimento;
  - o movimento pode ser desfeito até o herói agir.
- **Sem sorte no combate:** a resolução não tem aleatoriedade, então a prévia de cada ação é exata.
- **Colisão:** unidade empurrada contra outra unidade, contra a borda ou contra um destroço leva 1
  de dano. A unidade atingida também leva 1. Sem fogo amigo, só se fere quem é inimigo de quem causou
  o empurrão: um aliado empurrado bate e não se fere.
- **Vitória:** derrotar todos os inimigos. Derrota: perder todos os heróis.
- **Meta de turnos:** vencer dentro da meta vale uma estrela (ou +50% nas Nebulosas) e mantém a
  partida em 3–5 min.

### Gestos (mobile primeiro)

| Gesto | Efeito |
|---|---|
| (nada) | o turno abre com o primeiro herói pronto já escolhido; depois de cada ação, o próximo |
| tocar no herói | seleciona e mostra o alcance |
| arrastar o herói | move; a peça fica onde foi pega (não pula nem sobe) e acompanha o dedo; o destino é a casa sob a peça |
| tocar numa casa azul | move o selecionado (alternativa ao arrasto) |
| tocar no ícone da habilidade | arma e já mira no **melhor alvo** (mais dano e abates, cura e escudo, menos ataque caindo nos heróis), com a prévia na tela; o ícone ganha a faixa **USAR** |
| tocar num inimigo ao alcance da habilidade (herói escolhido, nada armado) | arma a habilidade já mirando nele, com a prévia |
| **arrastar a mira** (habilidade armada) | de qualquer ponto do tabuleiro, a mira sai do herói em direção ao dedo, com a prévia ao vivo; soltar dispara |
| arrastar a partir do ícone da habilidade | arma e já sai mirando, num gesto só |
| soltar perto do herói ou sobre o HUD | desiste do tiro (a habilidade continua armada) |
| tocar noutra casa dourada | troca o alvo e a prévia (dano, empurrões, HP final) |
| tocar de novo no alvo ou no ícone com "USAR" | executa (um toque colado no que abriu a prévia, a menos de 0,26 s, não conta: a prévia tem de ser vista) |
| tocar fora dos alvos, ou no ✕ ao lado das habilidades | desiste da mira (noutro herói: escolhe ele) |
| tocar num herói durante a animação de uma ação | escolhe esse herói para a próxima ação (nunca abre a ficha); a habilidade tocada nesse meio-tempo arma quando a animação acaba |
| toque longo numa peça ou num rosto do esquadrão | ficha de informação (não existe hover no celular) |
| toque longo no ícone da habilidade | o que ela faz (nome, etiquetas e descrição); some ao soltar |
| **pinçar o tabuleiro** (ou a roda do mouse) | aproxima em volta dos dedos, até 2× no 10×10 e 1,5× nos campos menores; mover os dois dedos arrasta a vista junto. Um segundo dedo desfaz o arrasto de herói ou a mira que o primeiro tinha começado |
| arrastar o campo com zoom | move a vista (o ponto sob o dedo acompanha o dedo), sem passar da borda do tabuleiro; sem zoom, nada muda |
| arrastar herói ou mira até a borda, com zoom | a vista anda sozinha para aquele lado (só para a borda para onde o dedo foi) |
| botão ⤡ no alto do campo (só com zoom) | volta ao campo inteiro, deslizando; cada luta começa sem zoom |
| primeira luta num campo de 9+ casas | uma dica no topo ensina a pinça; some ao fechar ou quando o jogador aproxima o campo pela primeira vez (e não volta) |
| tocar num ataque da fila (chip), com zoom | além de mostrar o inimigo, a vista desliza até ele e as casas que ele vai acertar |

**Câmera dirigida.** Com zoom, na vez do Eclipse, a vista desliza até cada inimigo que ataca (a
peça e as casas do golpe, dentro da borda do tabuleiro), dá um respiro para chegar antes do golpe e,
no fim da vez, volta para onde o jogador tinha deixado. Se o jogador mexe na vista no meio (pinça,
arrasto, ⤡), a câmera solta e a vista fica com ele. Sem zoom, a câmera não anda. Por cima da vista,
sem mexer nela, há dois closes passageiros (fora com movimento reduzido): a **ultimate** aproxima
1,3× de quem a usa e volta enquanto o golpe sai, e o **golpe final** — o que derruba o último
inimigo — aproxima 1,4× de quem cai, em **câmera lenta** (0,35× por meio segundo em volta da
queda). A câmera lenta é uma janela marcada de antemão no relógio da batalha, então os sons do
golpe caem junto com a cena, e o resultado só abre depois de a câmera voltar.

**Miniatura na ficha do herói.** Arrastar gira a miniatura; pinçar (ou a roda do mouse, ou os botões
+ e −) aproxima até 3×, com a câmera indo do corpo inteiro ao rosto; toque duplo alterna entre corpo
inteiro e meio corpo. Ao sair do corpo inteiro a miniatura para de girar sozinha e se vira de frente;
girar com o dedo continua livre. Cada herói abre sem zoom.

**Mira em 4 direções.** As habilidades de linha (Investida do Lince, Disparo da Flecha, Bicada do
Corvo, Ferrão do Escorpião, Lança de Luz do Órion) encaixam numa das 4 direções do grid, pelo eixo
dominante do arrasto, com zona morta de 0,35 casa em volta do herói. Direção sem alvo fica vermelha,
com "sem alvo", e soltar ali não faz nada. As outras (curas, trocas, ultimates de área) encaixam no
alvo válido mais perto do dedo. A prévia desenha o que vai acontecer: rastro da investida, feixe,
setas de empurrão, colisões em vermelho e o anel do Trono com o sentido do giro.

### Lendo a batalha (HUD)

A tela responde sempre a quatro perguntas: **quem ataca, quando, quanto e onde**.

- **Fila de ataques (topo):** um chip por inimigo, na ordem em que vão atacar: retrato, número da
  ordem, tipo (golpe, laser, puxão, Umbra), dano e o rosto de quem vai ser atingido ("sem alvo" se
  o ataque cai no vazio). Na vez do Eclipse, o chip do ataque em curso acende e os já resolvidos
  apagam com um ✓. Tocar no chip seleciona o inimigo.
- **No tabuleiro:** as casas que vão ser atingidas ficam listradas; uma seta sai de cada inimigo
  até o alvo; o selo com o número da ordem fica sobre a vida do inimigo; o herói ameaçado mostra
  "−N" em vermelho. Com um herói escolhido (ou sendo arrastado), cada casa listrada ganha no canto
  uma plaquinha com o **dano somado** de todos os ataques que caem ali ("−10" onde dois golpes de 5
  se cruzam), para escolher onde parar sem abrir nada. É o dano do ataque, antes de armadura e escudo.
- **Placa de vida:** barra segmentada (um traço a cada 5 de HP), escudo ◆ e veneno ☠ ao lado, e a
  **carga da ultimate em estrelas** logo abaixo, que vão se acendendo. Todas acesas: pronta.
  Prévia de dano aparece como um fantasma piscando na barra.
- **Movimento:** casas azuis mostram até onde o herói anda; o caminho aparece em pontos com "N passos"
  ou "perigo −N" se o destino estiver na mira de algum inimigo.
- **Painel de ação (embaixo, altura fixa, quase sem texto):** à esquerda, quem está escolhido: nome
  (toque abre a ficha), barra de vida com um traço a cada 5 de HP e o escudo ◆, e os números em
  ícones (⚔ ataque, pegadas de movimento, um chip por estado). À direita, onde o polegar alcança, as
  habilidades como **ícones grandes** com moldura (ciano na habilidade, ouro na ultimate); armada com
  a prévia na tela, a faixa **USAR**. A **carga da ultimate** fica no próprio ícone: um anel com um
  gomo por ponto de carga, aceso até onde carregou, o número no meio ("2/5") e, embaixo, quanto
  falta ("faltam 3"); cheia, a faixa **PRONTA**. O toque longo no ícone diz a carga e como ela sobe
  (+1 ao usar a habilidade, +1 a cada golpe que tira HP). Entre os dois, botões redondos pequenos:
  desfazer o passo (↶), a troca de forma do Capricórnio e, mirando, o ✕. Só a mira de dois passos
  (Gêmeos, Câncer, giro da Cassiopeia) ganha uma linha flutuante dizendo o segundo passo. Com
  inimigo: retrato, vida, números e o ataque dele em ícones (ordem, tipo, dano, rostos atingidos).
  Na vez do Eclipse: quem ataca agora, o progresso da fila e o botão de **velocidade** (1×, 2×, 3×;
  um toque passa para a seguinte e ela fica guardada). Tudo da vez do Eclipse corre num relógio próprio
  da batalha: animações, efeitos, sons e pausas aceleram juntos. Tocar no campo nessa hora apressa só
  o ataque em curso (4×). Todos agiram: o painel vira o botão
  grande **Encerrar turno**. O aviso de turno é só o título; o passo a passo ficou na luta guiada.
  O "Vez do Eclipse" sai da tela antes do primeiro ataque inimigo, para não cobrir o efeito dele.
- **Barra de cima:** pausa à esquerda (continuar, como jogar e sair; a luta fica salva), o turno com
  a meta no meio (um losango por turno até 6; acima disso, "até N", e em tela estreita como a do
  iPhone SE já acima de 4) e o **Encerrar** compacto no canto oposto, longe das habilidades. Com herói ainda
  pronto, o primeiro toque só pede confirmação (fica vermelho, "Confirmar", com uma barrinha de
  2,8 s); o segundo encerra. Com todos tendo agido, um toque basta, e ele fica dourado.
- **Bandeja do esquadrão:** rosto de cada herói com vida, estrelas da ultimate, ponto dourado se
  ainda pode agir e ✓ se já agiu. Tocar escolhe (tocar no já escolhido não desfaz a escolha); toque
  longo abre a ficha.
- **Câmera:** enquadra o tabuleiro no vão entre a fila de cima e o painel de baixo, em qualquer
  tamanho de tela; em telas baixas o HUD encolhe.
- **Pausa → Como jogar:** folha com o turno, a legenda das cores e as dicas de colisão e intenção
  relativa.
- **Resultado:** as estrelas acendem uma a uma (cada uma com sua nota), com as regras cumpridas ou
  não, os prêmios, a experiência de cada herói, o **resumo da luta** (quanto cada herói causou, sofreu
  e curou, os abates e quem caiu, com uma coroa no destaque: dano e cura valem o mesmo, e cada abate
  vale 3) e os botões "Próximo estágio" (ou "Tentar de novo"), "Mapa" e "Formação". Na **derrota**,
  em cima de tudo, a causa ("Lince caiu primeiro, no turno 6, pelo Pulsar") e uma dica pela distância
  de nível: inimigos mais de 4 níveis acima pedem Elixires; de 2 a 4, um ou dois níveis já mudam a
  luta; no nível, a dica é posição (fora das casas listradas) e formação. O placar fica no estado da
  luta (`tally`), então sobrevive a fechar e reabrir o jogo no meio dela; os Gêmeos somam numa linha.

### Classes

| Classe | Papel | Traço |
|---|---|---|
| Guardião | tanque | Armadura 1 (reduz cada dano em 1, mínimo 1) |
| Lâmina | dano corpo a corpo | maior movimento |
| Arqueiro | dano à distância | alcance em linha |
| Místico | controle e reposicionamento | mexe em unidades |
| Curandeiro | suporte | cura |

### Famílias

Duas ou mais da mesma família no time ativam o bônus (o menu de formação mostra o ícone e a cor de cada
uma, e quanto falta):

- **Boreal — Aurora:** os Boreais começam a luta com 2 de escudo.
- **Austral — Cruzeiro:** os Austrais ganham +1 de ataque.
- **Zodíaco — Eclíptica:** os Zodiacais começam a luta com 1 de carga na ultimate. Os 12 signos
  formam esta família, e todos são ★6.

## Raridade: complexidade e quebra de regras

| Raridade | Nome | Kit | Papel |
|---|---|---|---|
| ★3 | Estrela Anã | 1 habilidade simples | confiável, fácil de maximizar |
| ★4 | Gigante | habilidade + passiva condicional | sinergia |
| ★5 | Supergigante | habilidade + passiva + ultimate que mexe na grade | estrela do time |
| ★6 | Nova | quebra uma regra do jogo | caça do banner |

- **Elenco completo:** 100 heróis, contando os 8 da fatia vertical. São 15 ★6 (os 12 signos do
  Zodíaco, Órion, Cruzeiro do Sul e Dragão), 20 ★5, 55 ★4 e 10 ★3. Cada ★6 quebra uma regra
  diferente do jogo. Lista, kits e regras quebradas em [ELENCO.md](ELENCO.md).
- **Magnitude:** brilho em astronomia vira custo de esquadrão (★3=1, ★4=2, ★5=3, ★6=4). Alguns
  modos (torre, eventos) terão teto de Magnitude, então os ★3 continuam úteis.
- **Ultimate:** só ★5 e ★6. A carga sobe +1 por ação usada e +1 por dano recebido. Como ela custa
  4 ou 5 ações, tem de render bem mais que uma (rework de 14/12/2026): o dano da ult sai do ataque do
  herói (o ataque em área, o dobro num alvo só), a colisão de uma ult que empurra dói o ataque dele
  no inimigo (no aliado, só o de sempre) e as curas fixas das ults crescem +1 a cada 10 níveis, como o
  Acorde da Lira. Ação de dois passos só acende se der para completar os dois.
- **Despertares:** cada duplicata acende uma estrela da constelação do herói (até 6). Cada
  Despertar dá +1 de HP máximo, e o 3º e o 6º dão +1 de ataque. Duplicata além do 6º vira Poeira
  Estelar (★3=5, ★4=20, ★5=60, ★6=150).
- **Despertares especiais (★5 e ★6):** além do status, cada estrela é um poder, com o nome da estrela
  real. O 4º sempre barateia a ultimate em 1; o 6º muda a forma de jogar o herói. Em batalha, cada
  poder que dispara mostra o nome da estrela sobre o herói (dados em `src/game/data/awakenings.ts`).
  Todas as ★5 e ★6 têm esses poderes. Onde a constelação não tem estrelas com nome próprio que
  cheguem, o poder leva a designação de Bayer ("β Phe"). Um poder sem estrela acende a constelação
  inteira.

| Herói | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Escorpião | **Acrab:** veneno dura 3 rodadas | **Dschubba:** o Ferrão envenena mais um inimigo vizinho de onde pousa | **Girtab:** Peçonha −2 em vez de −1 | **Sargas:** Bote Final custa 3 | **Shaula:** executa com ≤40% | **Antares, Coração Rubro:** abates espalham veneno nos vizinhos e devolvem 2 cargas |
| Cassiopeia | **Caph:** Reflexo alcança 4 | **Segin:** aliados trocados ganham 1 de escudo | **Ruchbah:** Espelho causa 2 | **Navi:** Trono custa 3 | **Shedar:** inimigos girados perdem o ataque do turno | **Coroa Completa:** o jogador escolhe o sentido do Trono (horário, anti-horário, meia-volta) arrastando para onde vai a casa de cima |
| Órion | **Bellatrix:** aliados atravessados pela Lança ganham 1 de escudo | **Rigel:** a Caçada devolve também 2 de movimento | **Mintaka:** a Lança empurra o último inimigo atravessado | **Alnilam:** Três Marias custa 3 | **Alnitak:** tiro que abate ricocheteia (2 de dano no inimigo mais próximo, sem encadear) | **Betelgeuse, Supernova:** 1×/luta, ao cair volta com metade do HP e causa 3 nos inimigos vizinhos |
| Áries | **Botein:** colisões causadas pelo Áries doem +1 | **Mesarthim:** a Marrada dá 1 de escudo ao Áries | **Bharani:** inimigo arremessado pela Marrada que voa 2 casas ou mais fica atordoado | **Sheratan:** a Carga do Carneiro custa 3 cargas | **Hamal:** a Carga do Carneiro dá 1 de escudo ao Áries por inimigo arremessado | **Efeito Dominó:** quem o arremessado pela Marrada acerta também voa na mesma direção, em cadeia |
| Touro | **Secunda Hyadum:** a Chifrada empurra 2 casas | **Elnath:** inimigo que mirar o Touro também fica enfraquecido | **Tianguan:** a Chifrada atordoa inimigos marcados, mesmo sem bater | **Ain:** o Estouro da Manada custa 3 cargas | **Chamukuy:** o Estouro da Manada atordoa os inimigos atropelados | **Aldebaran, Fúria Rubra:** cada golpe que o Touro leva dá +1 de dano à próxima Chifrada (até +3) |
| Gêmeos | **Alzirr:** cada irmão anda +1 casa | **Wasat:** se os dois irmãos golpearem o mesmo inimigo na Dupla, ele fica atordoado | **Mebsuta:** o Laço Fraterno dá +2 de dano em vez de +1 | **Tejat:** o Imortal Dividido custa 3 cargas | **Alhena:** no Imortal Dividido, cada irmão golpeia com +1 e os atingidos ficam marcados | **Pollux, Abraço Imortal:** no fim do turno, inimigos em linha entre os dois irmãos perdem o ataque da rodada |
| Câncer | **Asellus Borealis:** a Colmeia dá 2 de escudo | **Acubens:** com um só inimigo colado, ele leva as duas pinças | **Zubanah:** inimigos atingidos pelas Pinças ficam presos | **Asellus Australis:** a Maré Alta custa 3 cargas | **Tarf:** os inimigos puxados pela Maré Alta ficam presos | **Casco de Espinhos:** o dano que a Carapaça zera volta para quem atacou |
| Leão | **Adhafera:** o Rugido alcança inimigos a até 2 casas | **Chertan:** a Garra fere +1 inimigos enfraquecidos ou atordoados | **Algieba:** o Rugido dá 2 de escudo ao Leão | **Denebola:** o Salto Real custa 3 cargas | **Rasalas:** o Salto Real fere +1 e ruge se abater alguém | **Regulus, Rugido do Rei:** o Rugido atordoa em vez de enfraquecer |
| Virgem | **Zavijava:** a Espiga alcança 4 casas | **Heze:** a Espiga dá 2 de escudo | **Vindemiatrix:** cada cura da Virgem também dá 1 de carga a ela | **Porrima:** a Primavera custa 4 cargas | **Minelauva:** a Primavera revive com o HP cheio | **Spica, Semente:** a Espiga também ergue um aliado caído a até 3 casas, na casa onde caiu, com 3 de HP |
| Libra | **Brachium:** o Prato da Balança alcança 4 casas | **Zubenelhakrabi:** o Prato da Balança dá +1 de escudo | **Zubenelgenubi:** o inimigo pesado no Prato fica enfraquecido | **υ Lib:** o Juízo custa 4 cargas | **Zubeneschamali:** inimigo que o Juízo deixa com 25% do HP ou menos cai na hora | **Equilíbrio:** o Prato da Balança também fere o inimigo pesado no mesmo valor do escudo |
| Sagitário | **Alnasl:** a Seta Curva alcança 5 casas | **Albaldah:** a Seta Curva deixa o alvo marcado | **Ascella:** a Seta Curva fere +1 | **Kaus Borealis:** o Centro da Galáxia custa 3 cargas | **Nunki:** o Centro da Galáxia fere +1 | **Kaus Australis, Caçador:** uma vez por turno, a Seta Curva num inimigo já marcado não gasta a ação |
| Capricórnio | **Prima Giedi:** colisões do Coice doem +1 | **Wei:** o Redemoinho alcança 4 casas e deixa o inimigo marcado | **Nashira:** ao trocar de forma, ganha 1 de escudo (uma vez por turno) | **Dabih:** o Solstício custa 3 cargas | **Yen:** o Solstício também dá 2 de escudo a todos os aliados | **Deneb Algedi, Cabra-Peixe:** as duas naturezas de uma vez: a armadura da Cabra e o movimento do Peixe valem sempre |
| Aquário | **Albali:** inimigos atingidos pelo Jorro ficam enfraquecidos | **Ancha:** aliados atingidos pelo Jorro curam 2 | **Sadaltager:** o Jorro fere +1 | **Sadachbia:** o Dilúvio custa 3 cargas | **Sadalmelik:** o Dilúvio fere +2 cada inimigo | **Sadalsuud, Sorte das Sortes:** inimigo que o Aquário faz dar a volta pela borda leva 3 de dano |
| Peixes | **Kuton:** o Cordão alcança 4 casas | **Torcular:** o Cordão cura 3 cada um | **Fumalsamakah:** a parte do dano que passa pelo Cordão perde 1 | **Revati:** a Maré Viva custa 3 cargas | **Alpherg:** a Maré Viva cura +1 e dá 1 de escudo a todos os aliados | **Alrescha, Nó de Alrescha:** dois Cordões ao mesmo tempo: um Cordão novo só desfaz o mais antigo |
| Cruzeiro do Sul | **Ginan:** a Cruz de Luz alcança aliados a até 2 casas em cruz | **Imai:** a Cruz de Luz dá 3 de escudo | **Gacrux:** o Rumo Sul dá +2 de movimento | **Mimosa:** o Cruzeiro custa 4 cargas | **Acrux:** o Cruzeiro também dá 2 de escudo a todos os aliados | **Luz do Sul:** aliados com escudo da Cruz de Luz causam +1 de dano enquanto o escudo durar |
| Dragão | **Grumium:** o Dragão anda 1 casa a mais | **Edasich:** golpe inimigo que pega só o corpo não fere, e raio que para no corpo fere 1, não importa quantas partes atinja | **Rastaban:** inimigo apertado por 2 partes ou mais também fica atordoado | **Altais:** o Thuban custa 3 cargas | **Aldhibah:** o Dragão cresce até 9 casas, e o aperto do Thuban fere +1 | **Eltanin, Anéis do Dragão:** o aperto fere +1 por parte colada no inimigo (até +4) |
| Águia | **Okab:** o Olhar de Altair fere +1 alvos a 4 casas ou mais | **Alshain:** na fileira de trás, a Águia começa o turno com 1 de escudo | **Almizan:** o Olhar de Altair deixa o alvo marcado | **Al Thalimain Prior:** a Rapina custa 3 cargas | **Tarazed:** a Rapina larga o inimigo a até 4 casas, e a queda fere +2 | **Altair, Raio de Altair:** o Olhar de Altair fere todos os inimigos da linha escolhida, até a borda |
| Andrômeda | **Nembus:** a Corrente alcança 5 casas | **Almach:** inimigo puxado pela Corrente leva +1 de dano por casa arrastada | **Mirach:** aliado puxado pela Corrente ganha 2 de escudo | **δ And:** a Galáxia Vizinha custa 3 cargas | **Alpheratz:** a Galáxia Vizinha também puxa quem está a 3 casas, e os inimigos puxados ficam presos | **Correntes do Mar:** inimigos presos levam +1 de dano de qualquer fonte |
| Argo Navis | **Avior:** o Embarque alcança 5 casas | **Miaplacidus:** o Embarque dá 3 de escudo em vez de 2 | **Regor:** inimigos empurrados pelo Rumo ao Velocino levam 2 de dano | **Suhail:** o Rumo ao Velocino custa 3 cargas | **Naos:** o Rumo ao Velocino anda até 4 casas, e a tripulação chega com 1 de escudo | **Canopus, Estrela-Guia:** aliados colados na Argo ganham +1 de armadura |
| Baleia | **Menkar:** a Tragada alcança 4 casas | **Diphda:** o inimigo trazido pela Tragada leva o ataque inteiro da Baleia, não a metade | **Dheneb:** a Tragada dá 2 de escudo à Baleia | **Baten Kaitos:** a Rabanada custa 3 cargas | **Kaffaljidhma:** a Rabanada também empurra a coluna da Baleia | **Mira, Mira Variável:** a Mira para de alternar: armadura 2 e +1 de dano em todas as rodadas |
| Boieiro | **Izar:** o Cajado alcança 3 casas | **Muphrid:** o inimigo puxado pelo Cajado leva o ataque inteiro do Boieiro, não a metade | **Seginus:** o Cajado também faz os inimigos colados no puxado mirarem o Boieiro | **Nekkar:** o Pastoreio custa 3 cargas | **Thiba:** o Pastoreio empurra 2 casas | **Arcturus, Guardião do Rebanho:** o Arcturo protege também os aliados colados: cada um ganha 1 de escudo por inimigo que o mira |
| Cão Maior | **Mirzam:** o Faro dá até +3 de movimento | **Wezen:** a Mordida ganha o bônus também contra inimigos envenenados ou marcados | **Adhara:** o bônus da Mordida vai a +3 | **Aludra:** o Sirius custa 3 cargas | **Furud:** o Sirius alcança 3 casas e deixa os atingidos marcados | **Sirius, Canícula:** abate com a Mordida devolve a ação e 2 de movimento, uma vez por turno |
| Cefeu | **Errai:** o Cetro alcança 1 casa a mais | **Alfirk:** inimigo atingido pelo Cetro a 3 casas ou mais é empurrado 1 casa para longe | **Kabalfird:** o Cetro passa por cima de aliados | **Al Kidr:** a Régua do Universo custa 3 cargas | **The Garnet Star:** a Régua do Universo fere 2 cada inimigo empurrado | **Alderamin, Rei do Norte:** o Cetro alcança até a borda |
| Centauro | **Menkent:** a Lança Dupla alcança 3 casas em linha | **Muhlifain:** a Lança Dupla empurra 1 casa o inimigo mais distante que acertar | **Alnair:** os Ponteiros também valem para o Centauro quando um aliado está alinhado com ele | **Ke Kwan:** as Patas Dianteiras custam 3 cargas | **Hadar:** as Patas Dianteiras ferem 2 e atordoam os inimigos empurrados | **Rigil Kentaurus, Ponteiros do Sul:** os Ponteiros dão +2 de dano em vez de +1 |
| Ema | **Choo:** as Pernas Longas dão +3 de movimento | **Atria:** a Bicada Larga empurra 1 casa os inimigos atingidos | **Sargas:** atacar não encerra o movimento da Ema | **Mimosa:** a Pisada custa 3 cargas | **Acrux:** a Pisada empurra 2 casas | **Hadar, Disparada:** se andar 3 casas ou mais antes de agir, a Bicada Larga fere o dobro |
| Fênix | **Wurren:** os vizinhos do alvo da Labareda levam 2 | **γ Phe:** as Cinzas ferem 4 e curam 3 | **β Phe:** o alvo da Labareda fica envenenado por 2 rodadas | **ε Phe:** o Voo de Fogo custa 3 cargas | **δ Phe:** o Voo de Fogo alcança 5 casas e fere +1 cada inimigo | **Ankaa, Renascer:** uma vez por luta, ao cair, a Fênix explode em Cinzas e renasce com metade do HP |
| Hércules | **Sarin:** colisões da Clava doem +1 | **Rutilicus:** cada abate do Hércules dá 2 de escudo a ele | **Rasalgethi:** os Trabalhos vão até +5 de ataque | **π Her:** o Segura o Céu custa 3 cargas | **Kornephoros:** os inimigos colados onde o arremessado pelo Segura o Céu cai levam o ataque do Hércules | **Semideus:** a Clava golpeia todos os inimigos colados e empurra cada um 2 casas para longe |
| Hidra | **Ukdah:** a Constrição também envenena por 2 rodadas | **Zhang:** a Hidra cura 2 no início de cada turno | **Minchir:** as Cabeças contam golpes de 2 ou mais | **Ashlesha:** o Pântano de Lerna custa 3 cargas | **Minazal:** o Pântano de Lerna também envenena os inimigos presos | **Alphard, Nove Cabeças:** a Constrição golpeia mais um inimigo colado por Cabeça ganha na luta |
| Homem Velho | **Hatysa:** o Bastão alcança 3 casas | **Alcyone:** o Verão dá 2 de escudo | **Aldebaran:** o Bastão fere +2 o inimigo empurrado | **Bellatrix:** a Chegada das Chuvas custa 3 cargas | **Betelgeuse:** inimigos que a Chegada das Chuvas troca de lado levam +2 de dano | **Rigel, Verão Eterno:** o Verão protege todos os aliados feridos, não só o mais ferido |
| Ofiúco | **Cebalrai:** o Antídoto cura 4 | **Sabik:** o aliado curado pelo Antídoto ganha 1 de escudo | **Yed Posterior:** o veneno nos inimigos fere 3 por rodada em vez de 2 | **Saik:** o Bastão de Asclépio custa 3 cargas | **Sinistra:** o Bastão de Asclépio cura +1 e envenena por 3 rodadas | **Rasalhague, Serpentário Pleno:** cada cura do Ofiúco também envenena os inimigos colados no aliado curado |
| Pégaso | **Homam:** a fonte dura 3 rodadas | **Matar:** quem se cura na fonte também ganha 1 de escudo | **Algenib:** o Pégaso anda +1 casa | **Markab:** o Grande Quadrado custa 3 cargas | **Scheat:** os inimigos empurrados pelo Grande Quadrado levam 2 de dano | **Enif, Asas Abertas:** o Pégaso voa por cima das unidades, e o Galope Alado vale com 2 casas andadas |
| Perseu | **Miram:** a Harpe também dobra contra inimigos marcados | **Atik:** o Perseu começa cada turno com 1 de escudo | **Gorgonea Secunda:** inimigo atingido pela Harpe fica preso | **Gorgonea Tertia:** a Cabeça da Medusa custa 3 cargas | **Algol:** a Cabeça da Medusa petrifica também a linha oposta | **Mirfak, Capacete de Hades:** se abater com a Harpe, o Perseu some: nenhum inimigo o mira na próxima rodada |
| Plêiades | **Taygeta:** o Aglomerado alcança 3 casas | **Electra:** a Irmandade dá 2 de escudo | **Maia:** o Aglomerado cura 3 | **Merope:** o Reencontro custa 3 cargas | **Atlas:** o Reencontro traz até 4 aliados e cura +1 | **Alcyone, Irmandade Total:** toda cura das Plêiades dá o escudo da Irmandade, com HP cheio ou não |
| Ursa Maior | **Megrez:** a Patada dá 3 de escudo | **Phecda:** a Patada empurra 2 casas | **Merak:** a Hibernação dá 6 de escudo | **Mizar:** o Grande Carro custa 3 cargas | **Alkaid:** cada inimigo empurrado pelo Grande Carro leva 2 de dano | **Dubhe, Abraço da Ursa:** o escudo da Ursa Maior protege os aliados colados: o dano neles sai primeiro do escudo dela |
| Ursa Menor | **Yildun:** o Norte alcança 4 casas | **Pherkad:** o aliado curado pelo Norte ganha 1 de escudo | **Kochab:** o Norte cura 4 | **Akfa Farkadain:** o Eixo do Céu custa 3 cargas | **Circitores:** o Eixo do Céu também enfraquece todos os inimigos | **Polaris, Estrela Polar:** enquanto a Ursa Menor estiver de pé, inimigos não deslocam nenhum aliado |

## Nível e Ascensão Estelar

Cada herói tem **nível** (1–40). Heróis e inimigos crescem pela mesma regra, então com o mesmo
nível dos dois lados a luta pesa como no nível 1. Estar acima do inimigo facilita, e estar abaixo
complica.

- **HP:** +4% do HP base por nível (no Nv 40, 2,56× o base). Os Despertares somam por cima.
- **Ataque:** +1 nos níveis 10, 20, 30 e 40.
- **Experiência por vitória:** pouca, 4 + nível do inimigo (o chefe vale 3×). Para subir do nível
  N: 20 + 10 × N.
- **Elixires Estelares:** cada um vale 50 de experiência. Na aba Evoluir da ficha: "+1 nível" ou
  "Até o Nv X" (o máximo que os Elixires da conta pagam, até o teto). A aba acende um ponto verde
  quando dá para subir de nível ou ascender.
- **Curas e dano fixo:** o Acorde da Lira acompanha o nível. Colisão, veneno e Espelho continuam
  fixos, valendo mais no começo.

O nível trava num **teto**. A **Ascensão Estelar** abre o próximo teto e liga um bônus fixo. Para
ascender é preciso estar no teto e pagar Poeira Estelar:

| Ascensão | Nome | Bônus | Novo teto | Poeira |
|---|---|---|---|---|
| — | — | — | Nv 10 | — |
| ✦ | Brilho | começa cada luta com 1 de escudo | Nv 20 | 40 |
| ✦✦ | Fulgor | +1 de ataque | Nv 30 | 100 |
| ✦✦✦ | Zênite | +1 de movimento | Nv 40 | 200 |

No teto, a experiência ganha se perde. A aba Evoluir mostra o nível, a barra de experiência, os
botões de Elixir, as três Ascensões e o botão de ascender, com o motivo quando ele está bloqueado.

## Nebulosas (farm)

Nuvens onde as estrelas nascem. Cada Nebulosa é uma luta avulsa: sem mapa, com o esquadrão de HP
cheio e com uma luta sorteada da lista dela. Rende **Poeira Estelar** e **Elixires** (os dois +50%
dentro da meta de turnos) e um pouco de experiência. A primeira começa aberta, e vencer uma abre a
seguinte. Derrota não custa nada.

| Nebulosa | Catálogo | Inimigos | Poeira | Elixires |
|---|---|---|---|---|
| da Lagoa | M8 | Nv 1 | 6 | 2 |
| do Caranguejo | M1 | Nv 10 | 10 | 4 |
| da Águia | M16 | Nv 20 | 16 | 6 |
| Cabeça de Cavalo | B33 | Nv 30 | 24 | 8 |
| de Carina | NGC 3372 | Nv 40 | 32 | 10 |

A luta em andamento fica salva, como a da Carta Celeste. Só uma luta por vez, de qualquer modo:
Carta Celeste, Elite, Nebulosa ou Prova do Evento.

Cada Nebulosa tem uma arte própria, com a forma da nebulosa de verdade: a lagoa rosa com a faixa
escura, os filamentos do Caranguejo, os Pilares da Criação, a cabeça de cavalo recortada contra o
vermelho e o V escuro de Carina. É pintada por shader (`npm run nebulae`), sem foto.

A tela é um carrossel: uma Nebulosa por vez, com a arte ocupando o cartão, de arrastar para o lado.
Abre na próxima a vencer, e as miniaturas no alto levam direto a cada uma (as fechadas com cadeado).
O cartão mostra os inimigos possíveis, o nível deles contra o do esquadrão (Equilibrado,
Desafiador, Muito difícil) e o prêmio da vitória e da vitória na meta. Na luta, o catálogo (M8,
B33…) fica no topo.

## Eventos

Cada destaque do Observatório (14 dias) traz as **Provas** do ★6 dele: cinco lutas com o nome das
estrelas mais brilhantes da constelação (no destaque de Órion: Rigel, Betelgeuse, Bellatrix,
Alnilam, Alnitak). A primeira começa aberta; vencer uma abre a seguinte. Cada Prova sorteia uma luta
da lista dela, a mesma para todo mundo naquele destaque. Quando o destaque troca, o Evento recomeça
do zero com o ★6 seguinte; uma Prova começada antes da troca ainda conta para o Evento dela.

- **Bênção:** o ★6 e os ★5/★4 do banner entram com +1 de ataque e +2 de escudo. A tela mostra os
  rostos de quem recebe (em cinza os que o jogador não tem; com ✦ os que estão na formação).
- **Magnitude:** a soma das raridades da formação (★3 = 1, ★4 = 2, ★5 = 3, ★6 = 4). A 3ª estrela de
  cada Prova pede a Magnitude abaixo de um teto: os ★3 e ★4 têm vez.

| Prova | Inimigos | Teto de Magnitude | Primeira vitória | Repetir |
|---|---|---|---|---|
| I | Nv 5 | 10 | 100 Fragmentos, 10 Astrolábios | 1 Elixir |
| II | Nv 12 | 10 | 150 Fragmentos, 15 Astrolábios | 2 Elixires |
| III | Nv 20 | 9 | 200 Fragmentos, 20 Astrolábios | 3 Elixires |
| IV | Nv 28 | 9 | 250 Fragmentos, 25 Astrolábios | 4 Elixires |
| V | Nv 36 | 8 | 400 Fragmentos, 40 Astrolábios | 5 Elixires |

**Estrelas (até 3 por Prova):** vencer; vencer dentro da meta de turnos; Magnitude até o teto. Cada
estrela nova dá +5 Astrolábios. **Marcos** pela soma das estrelas das cinco Provas: 5 → 200
Fragmentos; 10 → 30 Astrolábios; 15 → 15 de Faísca no banner em destaque.

O Evento entra pela Home, num atalho na lateral direita (o ★6 com as estrelas e o relógio).

## Presentes

Um painel só, **Presentes do dia**, aberto pelo atalho "Presentes" da lateral da Home (com um ponto
vermelho quando há o que receber). Ele abre sozinho uma vez por dia, quando há presente e o
tutorial já acabou. O dia vira à 0h de Brasília (UTC−3).

**Login diário**, todo dia e para sempre: um presente por dia, num ciclo de 7.

| Dia do ciclo | 1º | 2º | 3º | 4º | 5º | 6º | 7º |
|---|---|---|---|---|---|---|---|
| Fragmentos | 15 | 15 | 20 | 20 | 25 | 25 | 30 |

Faltar um dia não zera o ciclo: o presente seguinte continua de onde parou.

**Boas-vindas**, dez presentes, um por dia de login, sem prazo (faltar um dia não perde nada):

| Dia | Presente |
|---|---|
| 1 | 1.000 Fragmentos |
| 2 | 50 Elixires e 40 de Poeira |
| 3 | 1.000 Fragmentos |
| 4 | 100 Astrolábios |
| 5 | 1.500 Fragmentos |
| 6 | 80 Elixires e 60 de Poeira |
| 7 | 1.000 Fragmentos e 50 Astrolábios |
| 8 | 100 Elixires e 100 de Poeira |
| 9 | 2.000 Fragmentos |
| 10 | **um ★6 à escolha**, entre todos os ★6 do jogo |

O 10º abre uma grade com os ★6, cada um marcado "Novo na coleção" ou "Despertar"; escolher um que
o jogador já tem vale como tirá-lo de novo no Observatório (Despertar, ou Poeira se já estiver no
máximo). Terminados os dez, a seção some do painel. As contas que já existiam também recebem as
Boas-vindas, uma vez.

## Loja de Astrolábios

Troca os Astrolábios por recursos e heróis. O estoque e os limites viram toda **segunda à 0h** de
Brasília, junto com a rotação dos banners. Entra pela Home, no atalho embaixo do Evento.

| Item | Preço | Limite por semana |
|---|---|---|
| ★5 da semana | 400 | 1 |
| ★4 da semana | 150 | 1 |
| 10 Elixires | 25 | 6 |
| 15 de Poeira | 30 | 6 |
| 100 Fragmentos | 50 | 4 |
| 10 de Faísca (banner em destaque) | 60 | 2 |

Os heróis da semana seguem uma ordem embaralhada fixa, um ★5 e um ★4 por semana. Comprar um é como
tirá-lo no Observatório: novo, mais um Despertar, ou Poeira se já estiver no máximo. Cada compra
passa por uma confirmação com o saldo depois dela.

## Elenco (fatia vertical)

| | Herói | Classe | Família | Kit |
|---|---|---|---|---|
| ★3 | **Lince** | Guardião | Boreal | **Investida:** avança até 2 casas em linha; se parar colado num inimigo, causa dano e o empurra. Depois, todo inimigo adjacente passa a mirar o Lince. |
| ★3 | **Flecha** | Arqueira | Boreal | **Disparo:** acerta o primeiro inimigo em linha reta, até 4 casas. |
| ★3 | **Corvo** | Lâmina | Austral | **Bicada:** golpe adjacente; +2 de dano se o alvo estiver isolado. |
| ★4 | **Lira** | Curandeira | Boreal | **Acorde:** cura 4 (+1 a cada 10 níveis) a até 3 casas. *Ressonância:* o curado ganha +1 de movimento. |
| ★4 | **Cisne** | Místico | Boreal | **Asas:** empurra todas as unidades adjacentes e causa 1 de dano aos inimigos. *Corrente de ar:* colisões causadas pelo Cisne doem +1. |
| ★5 | **Cassiopeia** | Mística | Boreal | **Reflexo:** troca duas unidades de lugar. *Espelho:* inimigos deslocados por ela levam 1 de dano. **Ult — Trono:** gira uma área 3×3 em 90°, inclusive a mira dos inimigos; quem sai do lugar leva o ataque dela. |
| ★6 | **Escorpião** | Lâmina | Zodíaco | **Ferrão:** dano + veneno e atravessa o alvo. *Peçonha:* inimigos envenenados causam −1 de dano, e fora do turno ele revida: inimigo colado que o atacar é envenenado na hora (quebra a regra de só agir no próprio turno). **Ult — Bote Final:** salta em qualquer envenenado, fere o dobro do ataque e executa se ele ficar abaixo de 30%. |
| ★6 | **Órion** | Arqueiro | Austral | **Lança de Luz:** raio perfurante que só fere inimigos. *Caçada:* o 1º abate do turno devolve a ação (quebra a regra de uma ação). **Ult — Três Marias:** três tiros marcados em quaisquer inimigos. |

### Eclipsados (inimigos)

| Inimigo | Comportamento |
|---|---|
| Fragmento | corpo a corpo, golpeia uma casa vizinha |
| Lente | laser em linha até a borda; acerta todos os heróis no caminho |
| Buraco Negro | puxa em cruz (até 3 casas) e fere quem terminar colado |
| **Eclipse** (chefe) | 2×2, não pode ser deslocado. Alterna *Umbra* (raio de duas colunas para baixo) e *Corona* (anel ao redor). Com metade do HP entra na fase 2: invoca 2 Fragmentos e ganha +1 de ataque. |
| Cometa | investe em linha até a primeira peça, fere e empurra |
| Meteoro | cai 2 casas à frente, por cima, e espalha quem estiver colado no impacto |
| Labareda | queima em leque as 3 casas à frente |
| Pulsar | dois lasers opostos até a borda |
| Asteroide | armadura 1; golpe que empurra |
| Anã Branca | não ataca: dá 2 de escudo aos aliados colados (até 4) |
| Magnetar | empurra em cruz para longe; as colisões dele doem 1 + o ataque |
| Gigante Vermelha | golpe vizinho; ao cair, colapsa e fere os heróis das 8 casas em volta |
| Espectro | salta por cima de tudo, até 4 casas, e golpeia |
| Quasar | não anda; carrega numa rodada e dispara um raio de 3 faixas na outra |

Fichas completas, lutas novas e onde cada um entra: [INIMIGOS.md](INIMIGOS.md).

## Observatório (gacha)

| Raridade | Taxa base | Na Estreia |
|---|---|---|
| ★6 | 1% | 2% |
| ★5 | 6% | 12% |
| ★4 | 23% | 23% |
| ★3 | 70% | 63% |

- **Soft pity ★6:** a partir da 50ª puxada sem ★6, +3% por puxada. Hard pity na 70ª. A taxa real
  de ★6 fica em ~2,3% (um a cada ~43 puxadas).
- **Garantia ★4+:** em quaisquer 10 puxadas seguidas aparece ao menos um ★4 ou melhor.
- **Pity único:** o contador vale para todos os banners. Quem fez 40 puxadas num banner que saiu do
  destaque precisa de no máximo mais 30 no seguinte.
- **Banners:** um para cada ★6 (15 no total). Cada ★5 e cada ★4 mora em exatamente um banner,
  escolhido pelo céu ou pelo mito; as 10 Estrelas Anãs (★3) saem em todos. Cada banner tem um ★6
  só, então todo ★6 que sai é o dele (não há 50/50). A lista fica em `src/game/data/banners.ts`.

| Ordem | ★6 | Banner | ★5 | ★4 |
|---|---|---|---|---|
| 1 | Órion | O Cinturão do Caçador | Cão Maior | Erídano, Fornalha, Buril, Retículo |
| 2 | Cruzeiro do Sul | Os Ponteiros do Sul | Centauro, Ema | Saco de Carvão, Camaleão, Nuvens de Magalhães |
| 3 | Leão | O Primeiro Trabalho | Hércules | Leão Menor, Cérbero, Coroa Boreal, Sextante |
| 4 | Gêmeos | Os Cavaleiros Gêmeos | Pégaso | Cocheiro, Cavalo Menor, Unicórnio, Cão Menor |
| 5 | Sagitário | O Centro da Galáxia | Águia | Coroa Austral, Telescópio, Índio, Microscópio |
| 6 | Áries | A Busca do Velocino | Argo Navis | Popa, Quilha, Vela, Bússola |
| 7 | Virgem | A Colheita da Primavera | Boieiro, Ursa Maior | Cães de Caça, Quadrante Mural, Cabeleira de Berenice |
| 8 | Escorpião | O Coração de Antares | Ofiúco | Serpente, Altar, Lobo, Hidra Macho |
| 9 | Dragão | O Polo Antigo | Ursa Menor, Cassiopeia | Cisne, Lira, Lagarto |
| 10 | Touro | As Sete Irmãs | Plêiades, Homem Velho | Veado, Anta do Norte, Girafa |
| 11 | Câncer | O Dorso da Hidra | Hidra | Coruja, Gato, Máquina Pneumática, Relógio |
| 12 | Libra | A Régua do Céu | Cefeu | Esquadro, Compasso, Triângulo Austral, Oitante |
| 13 | Aquário | As Águas do Céu | Baleia | Peixe Austral, Escultor, Golfinho, Grou |
| 14 | Capricórnio | O Solstício | Fênix | Tucano, Pavão, Ave-do-Paraíso, Pintor |
| 15 | Peixes | O Resgate de Andrômeda | Andrômeda, Perseu | Dourado, Peixe Voador, Mesa |

- **Rotação:** um banner em destaque a cada 14 dias, na ordem da tabela, igual para todo mundo. O
  primeiro (Órion) começou na segunda, 7 de dezembro de 2026, à 0h de Brasília. Órion e Escorpião
  ficam em lados opostos da fila: nunca dividem o céu. O Calendário do Observatório mostra o destaque
  de agora, quando ele termina e as datas dos próximos; tocar num banner mostra quem está nele.
- **Estreia:** a conta nova escolhe qualquer um dos 15 banners, uma vez só. São 50 puxadas com ★6 e
  ★5 em dobro, e o ★6 do banner chega até a 50ª. Dá para trocar a escolha enquanto não houver puxada.
  As puxadas da Estreia contam no pity da rotação. Quando as 50 acabam, ela some do Observatório.
- **Faísca (spark):** cada puxada no destaque soma 1 de Faísca naquele banner. Com 150, o jogador
  leva o ★6 dele. A Estreia não soma Faísca.
- **Custo:** 100 Fragmentos por puxada, 1000 a 10x.
- **Conta nova:** Lince, Flecha e Corvo, mais 2000 Fragmentos (20 puxadas).
- **Transparência:** taxas, contador de pity e faísca sempre à vista.
- **Determinismo:** o RNG tem semente e mora no save, o que deixa os resultados reproduzíveis nos
  testes e facilita uma validação no servidor no futuro.

### Sequência de revelação

1. **Telescópio:** o jogador arrasta o dedo para cima para girar o telescópio.
2. **Estrelas cadentes:** uma por puxada (até 10). A cor denuncia a maior raridade: azul-gelo
   (★3), violeta (★4), ouro (★5), holográfico (★6).
3. **Constelação:** desenha-se linha a linha e condensa na miniatura 3D, que pousa no pedestal.
   Na 10x, só ★5+ e heróis novos ganham a revelação completa.
4. **Resumo:** grade de cartas que viram, com selos "Novo!" e "Despertar".

Dá para pular a qualquer momento. Vibração e som escalam com a raridade.

## Direção de arte

O conceito é **peças de um tabuleiro astral**.

- **Heróis:** miniaturas 3D sobre pedestais hexagonais de pedra escura, com um filete que acende
  na cor da raridade: prata, violeta, ouro ou holográfico.
- **Retratos:** cada herói e inimigo é fotografado do próprio modelo 3D (`npm run portraits`), e
  esse rosto aparece nas fichas, no HUD da batalha e no gacha.
- **Interface:** vidro escuro, ouro só no que importa (ação principal, raridade alta), títulos em
  Marcellus, frases de lore em Cormorant itálico, texto em Outfit.
- **Constelação real:** um halo de estrelas emissivas atrás de cada miniatura desenha a constelação
  do herói.
- **Tabuleiro:** uma carta celeste flutuante num céu de nebulosa. Bloom só nas estrelas e nas
  habilidades.
- **Efeitos dos ataques:** cada herói tem uma assinatura em `src/game/render/vfx/profiles.ts`:
  - a cor da energia e uma segunda cor (as paletas dos modelos são escuras demais para brilhar);
  - um desenho que voa junto: penas no Corvo, notas na Lira, gotas no Aquário, brasas na Fênix,
    engrenagens nos instrumentos, pétalas na Virgem;
  - o jeito do golpe: corte em arco (lâmina), três riscos (garra), estocada (ferrão, bico, lança),
    pancada com onda no chão e lascas (clava, casco, escudo), flecha que risca o ar ou esfera com
    rastro. A cura chega em arcos de luz até o aliado.

  Os inimigos usam a energia escura do Eclipse, com o tom de cada um: o Meteoro cai do alto, a
  Labareda sopra um leque de fogo, o Buraco Negro puxa num redemoinho, o Magnetar solta ondas.
  - **Ultimate:** a tela escurece, a constelação do herói se desenha no céu sobre o tabuleiro, a
    luz da estrela mais brilhante desce até ele e só então o golpe sai, maior.
  - **Motor:** partículas instanciadas (um desenho só para todas, com um atlas gerado em canvas) e
    formas com shader próprio: corte, onda no chão, raio, coluna de luz, círculo mágico e escudo. O
    brilho vem no próprio desenho, então funciona sem bloom; na qualidade Alta o bloom soma. A
    qualidade Baixa usa metade das partículas, e "reduzir movimento" tira o tremor e o escurecer.
- **Modelo final:** cada herói ganha um modelo próprio, feito fora do jogo (hoje no Meshy, com
  milhões de triângulos), que entra **parado, sem esqueleto nem animação**, na pose do modelo.
  `scripts/reduce-hero.mjs` tira duas versões do mesmo original sem mudar a aparência:
  - **perto** (ficha, zoom, Observatório): 200 mil triângulos, cor em 2048 e relevo e metal em 1024,
    cerca de 2,7 MB;
  - **tabuleiro** (batalha e início, onde a peça é pequena): 30 mil, cor em 1024 e relevo e metal em
    512, cerca de 0,7 MB.

  Só a cor fica no tamanho cheio: é ela que tem o detalhe. O relevo destes modelos é quase liso e
  o metal e a rugosidade mudam devagar; no tamanho da cor eles não mudavam a imagem e gastavam
  dois terços da memória de vídeo do herói.

  **Compressão dos arquivos** (o padrão dos scripts; vale para todo modelo novo): a cor vai em WebP
  q82, o relevo em q95 e o metal e a rugosidade em q88; a malha vai com meshopt no nível "high",
  que guarda as normais dos vértices em 8 bits (filtro octaédrico). Os Eclipsados saem de
  `scripts/reduce-enemy.mjs` com a mesma regra: cor em 1024 e relevo e metal em 512 (cerca de
  320 KB cada). Medido em retratos antes e depois: a malha cai 28% sem mudar a imagem (50 a 55 dB);
  a cor em q82 cai 12% e fica entre 40 e 44 dB. O relevo abaixo de q95 já mudava o brilho das
  escamas, e AVIF (metade do tamanho) apagava o brilho fino da cor, por isso ficaram de fora. A
  geometria é cerca de 60% de cada arquivo perto; o resto é textura.

  **Protótipo, desligado por padrão:** `?texturas=comprimidas` (fica gravado no aparelho;
  `?texturas=normais` desliga) comprime as texturas dos heróis na placa de vídeo ao carregar, com o
  spark.js (ASTC no celular, BC7 no computador): um quarto da memória, mesmo arquivo baixado. Um
  selo no canto mostra o que foi comprimido. Código em `src/game/render/compressedTextures.ts`. Os
  shaders do spark.js são gratuitos para uso não comercial ou até US$ 100 mil de receita.

  **Memória dos modelos:** a imagem decodificada de cada textura é fechada assim que sobe para a placa
  de vídeo, e um modelo sai da placa quando a última peça que o usa sai de cena: os heróis pelo
  conjunto de `heroModels.ts`; os Eclipsados e o corpo do Dragão por `sharedModels.ts`, 5 s depois,
  para a próxima peça do mesmo tipo reaproveitar. Antes, cada tipo de inimigo visto ficava para
  sempre (12 MB de imagem e 16 MB de placa) e ia junto da luta para o início e a invocação.

  O herói entra em `src/game/render/staticHeroes.ts` com a altura da peça e a dos olhos. Hoje
  **os 100 heróis** têm modelo final, gerado no Meshy a partir das imagens de `docs/personagens/`.
  A escala segue uma regra só: olhos a cerca de 1,66 m, como um humano em pé, e a peça inteira
  com no máximo 2,05 m. Quem fica agachado ou sentado recebe altura e olhos próprios.
- **Ateliê:** as receitas em código sobre o corpo da Quaternius (`src/art3d/`) continuam só no
  Ateliê, como estudo; o jogo usa os modelos finais.

## UX mobile

- **Toque:**
  - retrato, safe areas e ações principais na zona do polegar;
  - alvos de toque ≥ 48 px;
  - sem zoom da página (só o do tabuleiro, por pinça), sem menu de toque longo, sem pull-to-refresh.
- **Resposta:** todo botão responde em menos de 100 ms, com mola. Vibração onde existir (o iOS
  não vibra).
- **Acessibilidade:**
  - "reduzir movimento";
  - raridade por cor e por contagem de estrelas;
  - intenção inimiga com padrão listrado, não só vermelho.
- **Qualidade Baixa / Média / Alta:** controla DPR, contorno, bloom e a resolução do céu.
- **Tutorial:** conta nova abre com a história em quatro cartões (o Eclipse, os heróis, o combate,
  os Elixires) e "Começar a primeira luta", que entra no estágio 1-1 com uma luta guiada: uma dica
  no topo reage ao que o jogador faz (andar → tocar no ícone → mirar → usar → casas listradas →
  encerrar → vez do Eclipse). Depois, dicas de primeira visita (Carta Celeste, Nebulosas, Elixires)
  que somem ao fechar. "Pular tutorial" na abertura; "Rever o tutorial" nos Ajustes.
- **Som:** tudo sintetizado na hora (Web Audio, sem arquivos), no mesmo motor do Observatório:
  sinos de vidro, FM, cordas dedilhadas, sopros e impactos com corpo. Cada evento da batalha tem
  um som próprio, tocado no instante em que a animação dele começa; os sons variam um pouco de
  afinação a cada toque e há um limite de vozes simultâneas.
- **Céu:** nebulosa procedural (ruído com distorção de domínio, faixa galáctica, poeira escura e
  poeira de estrelas) assada uma vez num cubemap, estrelas com magnitude, cor de temperatura e
  espículas nas mais brilhantes, estrelas cadentes e vinheta. Segue o relógio de quem joga:
  **Aurora** de dia (6h às 18h, verde-azulado, violeta e miolo dourado) e **Abismo** de noite
  (18h às 6h, azul profundo e ciano). Se a hora vira com o jogo aberto, o céu passa de um para o
  outro em alguns segundos. `?ceu=aurora` ou `?ceu=abismo` fixa um deles.
- **App instalável (PWA):** funciona offline.

## Roadmap

| Marco | Conteúdo |
|---|---|
| 0 — fatia vertical (este repo) | gacha completo, 8 heróis, 3 inimigos + chefe, expedição (hoje a Carta Celeste), PWA |
| 1 — profundidade | ~~níveis de herói~~ (feito: nível, Ascensão Estelar, Nebulosas, Carta Celeste com 100 estágios, tabuleiros grandes com destroços (até 10×10), Elixires, tutorial), ~~Elite, Eventos, Loja de Astrolábios~~ (feito: 50 estágios Elite com Distorções, Provas do ★6 em destaque, Loja semanal, Presentes do dia e Boas-vindas), ~~banners~~ (feito: um por ★6, rotação de 14 dias e Estreia), novos heróis do [elenco de 100](ELENCO.md) |
| 2 — conta na nuvem e multijogador | Supabase: o servidor é o dono do save (puxadas e lutas conferidas nele), convidado e conta vinculada, Duelo Estelar (ranqueado e amistoso), Desafio Espelhado, Arena, Expedição a dois e Raide do Eclipse. Desenho em [MULTIJOGADOR.md](MULTIJOGADOR.md) |
| 3 — arte | modelos GLB animados, trilha sonora, dublagem curta |
| 4 — lojas | empacotar com Capacitor para Android/iOS |
