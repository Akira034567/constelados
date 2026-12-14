# Constelados: os Eclipsados

> Os inimigos do jogo: os 4 da fatia vertical e os 10 novos. Referência de design. Os dados ficam em
> `src/game/data/enemies.ts`, os ataques e a IA em `src/game/core/battle/enemyAi.ts`, a arte em
> `src/game/render/EnemyFigure.tsx` e `enemyModels.ts`, e os testes de cada um em `src/game/core/battle/enemies.test.ts`.

## Regras que valem para todos

- **Intenção telegrafada e relativa.** Cada inimigo anda e mostra o ataque antes do turno do jogador.
  O ataque fica preso à posição e à mira dele: empurrar, puxar, trocar ou girar o inimigo muda onde
  o golpe cai, e tira a mira de cima dos heróis.
- **Nível.** HP e ataque crescem pela mesma regra dos heróis (+4% do HP base por nível; +1 de ataque
  nos níveis 10, 20, 30 e 40). Os números abaixo são do Nv 1, sem o reforço dos capítulos.
- **Provocação.** O Lince, o Cão Menor, o Pavão e os outros que provocam viram a mira de todo ataque
  com direção: Golpe, Laser, Investida, Feixe duplo, Leque, Encontrão e Raio largo. Não mexem na
  Queda do Meteoro, na Atração, na Repulsão, no Escudo nem nos ataques do Eclipse.
- **Sem fogo amigo (14/12/2026).** Nenhum Eclipsado fere outro: Laser, Feixe duplo, Raio largo,
  Leque, Queda e Colapso passam pelos aliados sem ferir, e a colisão que um Eclipsado causa só dói nos
  heróis. Empurrar e espalhar aliados continua valendo. A IA não desconta mais acertar um aliado.

## Resumo

| Inimigo | HP | ATQ | Mov | Ataque | Entra em |
|---|---|---|---|---|---|
| Fragmento | 5 | 2 | 3 | **Golpe:** casa vizinha | 1-1 |
| Lente | 4 | 2 | 2 | **Laser:** linha até a borda | 1-1 |
| Buraco Negro | 6 | 1 | 1 | **Atração:** puxa em cruz, fere quem fica colado | 1-7 |
| Eclipse (chefe) | 24 | 3 | 1 | **Umbra** e **Corona**, alternadas | 1-10 |
| **Cometa** | 4 | 2 | 2 | **Investida:** corre até a primeira peça, fere e empurra | 1-4 |
| **Meteoro** | 4 | 2 | 2 | **Queda:** 2 casas à frente, por cima; espalha os vizinhos | 1-6 |
| **Labareda** | 5 | 2 | 2 | **Leque:** as 3 casas à frente | 1-8 |
| **Pulsar** | 4 | 2 | 1 | **Feixe duplo:** dois lasers opostos | 2-3 |
| **Asteroide** | 8 | 2 | 1 | **Encontrão:** golpe que empurra. Armadura 1 | 2-4 |
| **Anã Branca** | 5 | 0 | 2 | **Escudo:** +2 nos aliados colados (até 4) | 2-6 |
| **Magnetar** | 6 | 1 | 1 | **Repulsão:** empurra em cruz; colisão dói mais | 2-8 |
| **Gigante Vermelha** | 6 | 2 | 1 | **Golpe**; ao cair, **Colapso** nas 8 casas em volta | 3-2 |
| **Espectro** | 3 | 3 | 4 | **Golpe**, depois de saltar por cima de tudo | 3-2 |
| **Quasar** | 5 | 2 | 0 | **Raio largo:** 3 faixas, a cada 2 rodadas | 4-3 |

## Os quatro da fatia vertical

- **Fragmento:** estilhaço do Eclipse. Anda até 3 casas e golpeia uma casa vizinha.
- **Lente:** laser em linha até a borda; acerta todos os heróis no caminho (os aliados dela, não).
  Prefere atirar de longe.
- **Buraco Negro:** puxa tudo em cruz (até 3 casas) e fere quem terminar colado nele.
- **Eclipse (chefe):** 2×2, não pode ser deslocado. Alterna *Umbra* (raio de duas colunas para baixo)
  e *Corona* (anel em volta). Com metade do HP entra na fase 2: invoca 2 Fragmentos e ganha +1 de
  ataque.

## Os dez novos

### Cometa

*Uma bola de gelo sujo que mergulhou na sombra e não freia mais.*

- **Investida:** corre em linha reta, na direção da mira, até a casa antes da primeira peça que
  encontrar (herói, aliado ou bloco). Fere essa peça com o ataque dele e a empurra 1 casa na mesma
  direção; se ela bater na borda ou em alguém, há colisão. Sem ninguém na linha, só corre até a borda.
- **No tabuleiro:** as casas listradas são a corrida inteira até a primeira peça. Quem entra no
  caminho vira o alvo; quem fica atrás de outra peça está protegido por ela.
- **Detalhes:** a Tela do Pintor para a corrida no meio, e aí ele não acerta ninguém. Preso, não
  corre: só acerta se a peça já estiver colada.
- **Como enfrentar:** ponha um Guardião na frente da fila ou gire o Cometa para que ele invista contra
  um aliado dele.

### Meteoro

*Pedra em brasa. Sempre cai de cima, nunca de frente.*

- **Queda:** cai exatamente 2 casas à frente, por cima de quem estiver no meio. Fere quem estiver na
  casa do impacto e empurra 1 casa para fora as peças coladas nela (sem dano, salvo colisão).
- **No tabuleiro:** só a casa do impacto fica listrada; quatro pontinhas em volta dela mostram para
  onde os vizinhos vão. Quando a queda cai numa casa vazia só para jogar heróis contra a borda, o
  chip da fila diz "espalha".
- **Detalhes:** a peça que está no meio do caminho é jogada contra o próprio Meteoro (colisão nos
  dois; se for um Eclipsado, só o Meteoro sente). A queda é dano à distância: a Pele de Nemeia do Leão a ignora. Não é provocável.
- **Como enfrentar:** saia da casa do impacto e deixe espaço atrás de quem ficar colado nela. A queda
  nunca cai a 1 casa: colado no Meteoro pelo lado ou por trás não há risco, mas a casa bem à frente
  dele é jogada contra ele.

### Labareda

*Uma língua de fogo solta de uma estrela que morreu.*

- **Leque:** queima as 3 casas à frente dela: a da frente e as duas ao lado dessa.
- **No tabuleiro:** as três casas listradas; a seta aponta para a do meio.
- **Detalhes:** o fogo é dano à distância (o Leão não sente) e pega quem estiver lá, aliado ou não.
- **Como enfrentar:** fique colado nela pelo lado, fora do leque, ou vire-a para o próprio bando.

### Pulsar

*Gira tão rápido que o brilho dele vira dois feixes.*

- **Feixe duplo:** dispara dois lasers até a borda, um para cada lado do eixo da mira (para cima e
  para baixo, ou para a esquerda e para a direita).
- **No tabuleiro:** duas setas saindo dele, uma para cada lado, e as duas linhas listradas.
- **Detalhes:** os feixes param como o laser da Lente (no Breu, no bloco do Escultor e no corpo do
  Dragão; a Névoa encurta para 2 casas). Girar o Pulsar 90° troca o eixo dos dois feixes de uma vez.
- **Como enfrentar:** não fique na linha nem na coluna dele; um giro da Cassiopeia ou da Bússola tira
  os dois feixes de cima dos heróis.

### Asteroide

*Rocha lenta e pesada, que o Eclipse usa como aríete.*

- **Encontrão:** golpeia a casa da frente e empurra o alvo 1 casa (colisão se bater).
- **Armadura 1:** cada dano que ele leva cai 1 (mínimo 1), como num Guardião.
- **No tabuleiro:** a mesma seta do golpe; a frase do ataque termina em "e empurra".
- **Como enfrentar:** dano grande de uma vez rende mais que vários golpes pequenos. Veneno e dano
  puro passam pela armadura.

### Anã Branca

*O que sobra de uma estrela: pequena, pálida e teimosa.*

- **Escudo:** não ataca. No fim da fase inimiga, dá 2 de escudo a cada aliado colado nela, até o
  aliado ter 4. Ela mesma não ganha escudo.
- **No tabuleiro:** não listra casa nenhuma (não é perigo). O chip da fila mostra os aliados que ela
  vai proteger, ou "sem aliado".
- **Detalhes:** planeja por último, depois que os aliados já escolheram onde ficar, e age por último.
  Prefere ficar longe dos heróis.
- **Como enfrentar:** derrube-a cedo ou afaste-a do bando com um empurrão; sozinha, ela não faz nada.

### Magnetar

*Uma estrela morta com o campo magnético mais forte do céu.*

- **Repulsão:** empurra 1 casa para longe tudo o que estiver em cruz até 3 casas dele, da peça mais
  longe para a mais perto, para a fila andar junta. Não fere ninguém diretamente.
- **Colisão reforçada:** as colisões que ele causa doem 1 + o ataque dele (2 no Nv 1), em cada herói
  envolvido (os Eclipsados que batem não se ferem).
- **No tabuleiro:** a cruz listrada e pontas para fora no fim de cada braço. O chip diz "empurra".
- **Como enfrentar:** não fique encostado na borda nem em outra peça na linha ou na coluna dele.

### Gigante Vermelha

*Uma estrela inchada no fim da vida. Pulsa porque está para estourar.*

- **Golpe:** golpeia uma casa vizinha, como o Fragmento.
- **Colapso:** ao cair, por qualquer causa (golpe, veneno ou colisão),
  causa o ataque dela + 1 nos heróis das 8 casas em volta, diagonais inclusive. Os aliados dela não
  sentem (sem fogo amigo), então não há mais cadeia de Gigantes.
- **No tabuleiro:** "COLAPSO!" sobre ela quando estoura. A prévia de qualquer ação que a derrube já
  mostra o dano do colapso em quem estiver em volta.
- **Detalhes:** o colapso é dano à distância (o Leão não sente; armadura e escudo valem).
- **Como enfrentar:** derrube-a de longe, ou longe dos heróis.

### Espectro

*Um vulto que some de uma casa e aparece em outra.*

- **Salto:** em vez de andar, salta para qualquer casa livre até 4 casas de distância, por cima de
  tudo. Depois golpeia uma casa vizinha com 3 de ataque.
- **No tabuleiro:** desliza direto para perto de quem vai golpear, sem fazer caminho; a ameaça é um
  golpe normal.
- **Detalhes:** o salto ignora o Portão do Cérbero, mas a Tela do Pintor o prende. Preso, não salta.
  Frágil: só 3 de HP.
- **Como enfrentar:** ele sempre chega antes; mate-o no turno seguinte, de preferência com tiro.

### Quasar

*Um farol no fundo do céu, alimentado por um buraco negro.*

- **Raio largo:** dispara um raio de 3 faixas lado a lado (a coluna dele e as duas vizinhas) até a
  borda. As casas logo ao lado dele ficam fora.
- **Recarga:** numa rodada carrega, na outra dispara. Começa a luta carregando. Enquanto carrega, não
  tem intenção e mostra o estado "Carregando" (◔).
- **Detalhes:** não anda, mas pode ser empurrado e girado. As faixas param como o laser. Atordoado ou
  cancelado na rodada de disparo, dispara na rodada seguinte.
- **Como enfrentar:** use a rodada de carga para tirá-lo da mira ou derrubá-lo; gire-o para fora do
  esquadrão quando ele estiver para disparar.

## Lutas novas

| Luta | Inimigos | Meta | Carta Celeste | Nebulosa |
|---|---|---|---|---|
| Cauda de Cometa | 2 Cometas, Fragmento | 4 | 1-4, 2-2 | da Lagoa |
| Chuva de Meteoros | 2 Meteoros, Fragmento | 4 | 1-6, 2-7 | da Águia |
| Brasa | 2 Labaredas, Lente | 4 | 1-8 | da Lagoa |
| Farol | Pulsar, 2 Cometas, Fragmento | 5 | 2-3, 3-1 | do Caranguejo |
| Cinturão de Asteroides | 2 Asteroides, 2 Meteoros | 5 | 2-4, 4-1 | da Águia |
| Escolta Branca | Anã Branca, Asteroide, Fragmento, Lente | 5 | 2-6, 3-4 | Cabeça de Cavalo |
| Campo Magnético | Magnetar, 2 Lentes, Fragmento | 5 | 2-8, 3-7 | — |
| Espectros | 2 Espectros, Gigante Vermelha, Fragmento | 5 | 3-2, 4-7 | Cabeça de Cavalo |
| Gigantes Vermelhas | 2 Gigantes, Anã Branca, 2 Labaredas | 6 | 3-6, 4-5, 5-4 | de Carina |
| Tempestade Solar | 2 Labaredas, Magnetar, 2 Cometas | 6 | 3-9, 4-8, 5-3 | — |
| Bombardeio | 3 Meteoros, 2 Asteroides | 6 | 4-6, 5-5 | — |
| Farol do Abismo | Quasar, 2 Asteroides, Pulsar, Espectro | 6 | 4-3, 5-2, 5-7 | — |
| O Eclipse e a Escolta (chefe) | Eclipse, Anã Branca, Espectro, Cometa | 8 | 4-10 | — |

Os novos entram aos poucos: Cometa, Meteoro e Labareda no capítulo I; Pulsar, Asteroide, Anã Branca e
Magnetar no II; Espectro e Gigante Vermelha no III; Quasar no IV. Cada Nebulosa ganhou uma luta nova
na lista dela. O Caranguejo, que tem um pulsar de verdade no centro, ganhou o Farol. Carina, onde
Eta Carinae está para explodir, ganhou as Gigantes Vermelhas.

## Arte

Todos os catorze têm modelo 3D gerado no Meshy, reduzido a uns 800 triângulos (1600 no Eclipse) com a
textura original encolhida para 1024. Os dez novos saíram da arte de cada um (o documento "Os 10 novos
Eclipsados"). Os quatro da fatia vertical não tinham arte: o Meshy Agent pintou uma para cada, no
estilo das dez, e fez o modelo a partir dela. Ficam em `public/models/enemies/` e são registrados em
`src/game/render/enemyModels.ts`. A figura de código em `EnemyFigure.tsx` continua como reserva enquanto
o arquivo carrega. Todos ficam sobre o aro vermelho de inimigo, menos o Eclipse, e os retratos saem de
`npm run portraits`.

Para trocar ou acrescentar um modelo:

1. gerar no Meshy (Imagem para 3D, com textura) e baixar o GLB;
2. `node scripts/reduce-enemy.mjs <modelo.glb> <tipo>`, com `--corte <fração>` se o Meshy grudou um
   pedestal no corpo (o aro chato no chão sai sozinho);
3. registrar o tipo em `ENEMY_MODELS`, com o tamanho e a altura do centro;
4. `npm run portraits -- <tipo>`.

O Buraco Negro tem um passo a mais: o Meshy fez a esfera prateada e o anel roxo, e
`node scripts/fix-buraco.mjs` (depois do passo 2) separa a peça em esfera preta sem luz, anel laranja
aceso e cristais.

O Cometa também foi consertado à mão: o Meshy modelou junto a lua escura do fundo da arte, que no
tabuleiro aparecia como uma cúpula cinza. A textura dele ganhou transparência (recorte de alfa) onde
ficava a lua e nos vãos entre as chamas. Se o Cometa for reduzido de novo, o recorte se perde.

Os modelos vieram de arte 2D e são quase chatos: no tabuleiro ficam sempre de frente para a câmera e
inclinados para trás, em vez de girar com a mira. A exceção é o Pulsar, que é redondo e tem os feixes
no eixo da mira. O Cometa espelha quando mira para a direita, para a cabeça ir na frente. A Lente e o
Asteroide inclinam quase o ângulo todo da câmera: o disco aceso da Lente fica fundo no anel, e as
crateras do Asteroide ficam na frente. O Quasar não inclina: o disco dele é deitado, e inclinar o
poria de lado para a câmera.

| Inimigo | Modelo | Triângulos | Movimento |
|---|---|---|---|
| Fragmento | estilhaço de cristal violeta com um olho aceso e duas lascas soltas | 800 | flutua |
| Lente | anel de cristal com o disco magenta aceso e um espinho embaixo | 796 | flutua |
| Buraco Negro | esfera preta com anel laranja aceso e lascas violeta em volta | 784 | flutua |
| Eclipse | disco negro com a coroa dourada em espinhos e lascas violeta; vermelha na fase 2 | 1600 | flutua, a coroa gira |
| Cometa | cristal violeta com a cauda ciano, uma placa sem espessura; sem a lua da arte | 691 | flutua |
| Meteoro | rocha vermelha com veios de lava e lascas soltas | 800 | flutua |
| Labareda | chama magenta em espiral | 798 | flutua e tremula |
| Pulsar | núcleo com anel e dois feixes de cristal | 798 | flutua e gira com a mira |
| Asteroide | rocha violeta com crateras | 800 | parado no chão |
| Anã Branca | estrela pálida dentro de um anel com seis escudos | 800 | flutua, o anel gira |
| Magnetar | esfera entre duas alças de cristal azul | 798 | flutua |
| Gigante Vermelha | esfera vermelha com labaredas em volta | 788 | flutua e pulsa |
| Espectro | vulto de fitas violeta, sem o pedestal da arte | 800 | flutua |
| Quasar | vórtice com disco de acreção e dois jatos | 792 | flutua, o disco gira |
