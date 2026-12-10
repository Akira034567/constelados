# Constelados: documento de design

> Tática em grade, em retrato, jogada com uma mão. Constelações viram heróis no Observatório
> (o gacha), e a raridade muda o que cada uma faz no tabuleiro.

## Premissa

O céu está apagando: o **Eclipse** devora constelações, uma estrela de cada vez. Você é a
Cartógrafa ou o Cartógrafo Celeste. No **Observatório**, você desperta constelações como heróis
e os leva em **Expedições** pelo mapa estelar até a estrela apagada.

## Loop

```
Observatório (invocar) → Esquadrão (formação de 4) → Expedição (Fragmentos + XP) → Observatório …
                                                   ↘ Nebulosas (Poeira + XP) → Ascensão Estelar
```

- **Fragmentos de Céu:** a moeda do Observatório. Vêm só da Expedição (vitórias, primeira vitória
  de cada Céu, metas de turno). Não existe dinheiro real.
- **Poeira Estelar:** paga a Ascensão Estelar. Vem das Nebulosas e das duplicatas de heróis já no
  máximo.
- **Experiência:** toda vitória, na Expedição ou numa Nebulosa, dá experiência a cada herói que
  entrou na luta (caídos inclusive).

## Expedição (roguelite)

O mapa é ramificado, no estilo Slay the Spire. O progresso é salvo a cada nó, então dá para
fechar o app e voltar.

| Nó | Função |
|---|---|
| Combate | luta comum |
| Elite | luta difícil, mais recompensa (próximas versões) |
| Evento | escolha narrativa (próximas versões) |
| Santuário | cura e revive o esquadrão |
| Loja de Astrolábios | relíquias que mudam regras (próximas versões) |
| Chefe | Eclipse |

**Na fatia vertical:** 5 camadas (Combate → 2 opções de Combate → 2 opções de Combate →
Santuário → Chefe). O HP dos heróis persiste entre os nós. Heróis derrubados ficam fora até o
Santuário.

### Céus (dificuldade)

Antes de partir, o jogador escolhe o Céu. O Céu fixa o nível de todos os inimigos da expedição e
multiplica os Fragmentos. Vencer o Eclipse de um Céu abre o seguinte e paga +500 Fragmentos na
primeira vez.

| Céu | Nome | Inimigos | Fragmentos |
|---|---|---|---|
| I | Crepúsculo | Nv 1 | ×1 |
| II | Lua Nova | Nv 10 | ×1,25 |
| III | Meia-Noite | Nv 20 | ×1,5 |
| IV | Penumbra | Nv 30 | ×1,75 |
| V | Eclipse Total | Nv 40 | ×2 |

Quem sobe de nível ou ascende no meio da expedição já entra mais forte na luta seguinte. O HP sobe
junto com o máximo, e quem caiu continua caído.

## Combate

- **Grade:** 5×6, em retrato. Seus heróis entram nas duas linhas de baixo e os inimigos nas de cima.
- **Formação:** as 4 vagas do Esquadrão são casas fixas do tabuleiro. As vagas 1 e 2 ficam na
  fileira de baixo, no centro; as 3 e 4, uma fileira acima, nas pontas. Cada herói entra sempre na
  casa da sua vaga, mesmo que um colega tenha caído, e vaga vazia é permitida. A tela de Esquadrão
  mostra essas duas fileiras casa por casa. Troca-se de posição tocando duas vagas ou arrastando;
  durante a expedição os membros ficam travados, mas as posições podem mudar entre as lutas.
- **Ritmo da rodada:** os inimigos se posicionam e **telegrafam** o ataque → você joga → os ataques
  telegrafados acontecem → repete.
- **Intenções relativas:** a intenção do inimigo é presa à posição e à direção dele. Empurrar,
  puxar, trocar ou girar um inimigo muda onde o ataque cai, inclusive em cima de outro inimigo.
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
- **Colisão:** unidade empurrada contra outra unidade ou contra a borda leva 1 de dano. A unidade
  atingida também leva 1.
- **Vitória:** derrotar todos os inimigos. Derrota: perder todos os heróis.
- **Meta de turnos:** vencer dentro da meta rende Fragmentos extras e mantém a partida em 3–5 min.

### Gestos (mobile primeiro)

| Gesto | Efeito |
|---|---|
| tocar no herói | seleciona e mostra o alcance |
| arrastar o herói | move; a peça flutua acima do dedo e o destino é a casa sob a peça |
| tocar numa casa azul | move o selecionado (alternativa ao arrasto) |
| Habilidade / Ultimate | acende os alvos válidos |
| **arrastar a mira** (habilidade armada) | de qualquer ponto do tabuleiro, a mira sai do herói em direção ao dedo, com a prévia ao vivo; soltar dispara |
| arrastar a partir do botão da habilidade | arma e já sai mirando, num gesto só |
| soltar perto do herói ou sobre o HUD | desiste do tiro (a habilidade continua armada) |
| tocar num alvo | mostra a prévia (dano, empurrões, HP final) |
| tocar de novo ou Confirmar | executa |
| toque longo | ficha de informação (não existe hover no celular) |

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
  "−N" em vermelho.
- **Placa de vida:** barra segmentada (um traço a cada 5 de HP), escudo ◆ e veneno ☠ ao lado, e a
  **carga da ultimate em estrelas** logo abaixo, que vão se acendendo. Todas acesas: pronta.
  Prévia de dano aparece como um fantasma piscando na barra.
- **Movimento:** casas azuis mostram até onde o herói anda; o caminho aparece em pontos com "N passos"
  ou "perigo −N" se o destino estiver na mira de algum inimigo.
- **Painel de ação (embaixo, altura fixa):** sem seleção, os 3 passos do turno (Mover → Agir →
  Encerrar) com o passo da vez aceso; com herói, retrato, pegadas de movimento restante e os botões
  das habilidades com etiquetas curtas ("avança 2", "2 dano", "empurra"); mirando, o que fazer e
  Cancelar/Confirmar; com inimigo, a frase do ataque ("Golpe ↓ · 2 de dano no Corvo").
- **Bandeja do esquadrão:** rosto de cada herói com vida, estrelas da ultimate, ponto dourado se
  ainda pode agir e ✓ se já agiu. O botão Encerrar diz quantos ainda estão prontos e pulsa em ouro
  quando ninguém falta.
- **Câmera:** enquadra o tabuleiro no vão entre a fila de cima e o painel de baixo, em qualquer
  tamanho de tela; em telas baixas o HUD encolhe.
- **"?":** folha "Como jogar" com os 3 passos, a legenda das cores e as dicas de colisão e
  intenção relativa.

### Classes

| Classe | Papel | Traço |
|---|---|---|
| Guardião | tanque | Armadura 1 (reduz cada dano em 1, mínimo 1) |
| Lâmina | dano corpo a corpo | maior movimento |
| Arqueiro | dano à distância | alcance em linha |
| Místico | controle e reposicionamento | mexe em unidades |
| Curandeiro | suporte | cura |

### Famílias

Duas ou mais da mesma família no esquadrão ativam o bônus:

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
- **Ultimate:** só ★5 e ★6. A carga sobe +1 por ação usada e +1 por dano recebido.
- **Despertares:** cada duplicata acende uma estrela da constelação do herói (até 6). Cada
  Despertar dá +1 de HP máximo, e o 3º e o 6º dão +1 de ataque. Duplicata além do 6º vira Poeira
  Estelar (★3=5, ★4=20, ★5=60, ★6=150).
- **Despertares especiais (★5 e ★6):** além do status, cada estrela é um poder, com o nome da estrela
  real. O 4º sempre barateia a ultimate em 1; o 6º muda a forma de jogar o herói. Em batalha, cada
  poder que dispara mostra o nome da estrela sobre o herói (dados em `src/game/data/awakenings.ts`).

| Herói | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Escorpião | **Acrab:** veneno dura 3 rodadas | **Dschubba:** o Ferrão envenena mais um inimigo vizinho de onde pousa | **Girtab:** Peçonha −2 em vez de −1 | **Sargas:** Bote Final custa 3 | **Shaula:** executa com ≤40% | **Antares, Coração Rubro:** abates espalham veneno nos vizinhos e devolvem 2 cargas |
| Cassiopeia | **Caph:** Reflexo alcança 4 | **Segin:** aliados trocados ganham 1 de escudo | **Ruchbah:** Espelho causa 2 | **Navi:** Trono custa 3 | **Shedar:** inimigos girados perdem o ataque do turno | **Coroa Completa:** o jogador escolhe o sentido do Trono (horário, anti-horário, meia-volta) arrastando para onde vai a casa de cima |
| Órion | **Bellatrix:** aliados atravessados pela Lança ganham 1 de escudo | **Rigel:** a Caçada devolve também 2 de movimento | **Mintaka:** a Lança empurra o último inimigo atravessado | **Alnilam:** Três Marias custa 4 | **Alnitak:** tiro que abate ricocheteia (2 de dano no inimigo mais próximo, sem encadear) | **Betelgeuse, Supernova:** 1×/luta, ao cair volta com metade do HP e causa 3 nos inimigos vizinhos |

## Nível e Ascensão Estelar

Cada herói tem **nível** (1–40). Heróis e inimigos crescem pela mesma regra, então com o mesmo
nível dos dois lados a luta pesa como no nível 1. Estar acima do inimigo facilita, e estar abaixo
complica.

- **HP:** +4% do HP base por nível (no Nv 40, 2,56× o base). Os Despertares somam por cima.
- **Ataque:** +1 nos níveis 10, 20, 30 e 40.
- **Experiência por vitória:** 30 + 5 × nível do inimigo (o chefe vale 3×). Para subir do nível N:
  20 + 10 × N.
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

No teto, a experiência ganha se perde. A ficha do herói mostra o nível, a barra de experiência, as
três Ascensões e o botão de ascender, com o motivo quando ele está bloqueado.

## Nebulosas (farm)

Nuvens onde as estrelas nascem. Cada Nebulosa é uma luta avulsa: sem mapa, com o esquadrão de HP
cheio e com uma luta sorteada da lista dela. Rende **Poeira Estelar** (+50% dentro da meta de
turnos) e experiência. A primeira começa aberta, e vencer uma abre a seguinte. Derrota não custa
nada.

| Nebulosa | Catálogo | Inimigos | Poeira |
|---|---|---|---|
| da Lagoa | M8 | Nv 1 | 6 |
| do Caranguejo | M1 | Nv 10 | 10 |
| da Águia | M16 | Nv 20 | 16 |
| Cabeça de Cavalo | B33 | Nv 30 | 24 |
| de Carina | NGC 3372 | Nv 40 | 32 |

A luta em andamento fica salva, como a da Expedição. Só uma luta por vez: não se entra numa
Nebulosa durante uma luta da Expedição, nem o contrário.

## Elenco (fatia vertical)

| | Herói | Classe | Família | Kit |
|---|---|---|---|---|
| ★3 | **Lince** | Guardião | Boreal | **Investida:** avança até 2 casas em linha; se parar colado num inimigo, causa dano e o empurra. Depois, todo inimigo adjacente passa a mirar o Lince. |
| ★3 | **Flecha** | Arqueira | Boreal | **Disparo:** acerta o primeiro inimigo em linha reta, até 4 casas. |
| ★3 | **Corvo** | Lâmina | Austral | **Bicada:** golpe adjacente; +2 de dano se o alvo estiver isolado. |
| ★4 | **Lira** | Curandeira | Boreal | **Acorde:** cura 4 (+1 a cada 10 níveis) a até 3 casas. *Ressonância:* o curado ganha +1 de movimento. |
| ★4 | **Cisne** | Místico | Boreal | **Asas:** empurra todas as unidades adjacentes e causa 1 de dano aos inimigos. *Corrente de ar:* colisões causadas pelo Cisne doem +1. |
| ★5 | **Cassiopeia** | Mística | Boreal | **Reflexo:** troca duas unidades de lugar. *Espelho:* inimigos deslocados por ela levam 1 de dano. **Ult — Trono:** gira uma área 3×3 em 90°, inclusive a mira dos inimigos. |
| ★6 | **Escorpião** | Lâmina | Zodíaco | **Ferrão:** dano + veneno e atravessa o alvo. *Peçonha:* inimigos envenenados causam −1 de dano, e fora do turno ele revida: inimigo colado que o atacar é envenenado na hora (quebra a regra de só agir no próprio turno). **Ult — Bote Final:** salta em qualquer envenenado e executa se ele ficar abaixo de 30%. |
| ★6 | **Órion** | Arqueiro | Austral | **Lança de Luz:** raio perfurante que só fere inimigos. *Caçada:* o 1º abate do turno devolve a ação (quebra a regra de uma ação). **Ult — Três Marias:** três tiros marcados em quaisquer inimigos. |

### Eclipsados (inimigos)

| Inimigo | Comportamento |
|---|---|
| Fragmento | corpo a corpo, golpeia uma casa vizinha |
| Lente | laser em linha até a borda; acerta todos no caminho, aliados dele inclusive |
| Buraco Negro | puxa em cruz (até 3 casas) e fere quem terminar colado |
| **Eclipse** (chefe) | 2×2, não pode ser deslocado. Alterna *Umbra* (raio de duas colunas para baixo) e *Corona* (anel ao redor). Com metade do HP entra na fase 2: invoca 2 Fragmentos e ganha +1 de ataque. |

### Próximos banners

- **Cruzeiro do Sul** (★6, Austral): cancela todas as intenções inimigas por 1 turno.
- **Zodíaco:** os outros 11 signos, todos ★6, a começar por Leão, Gêmeos e Sagitário.
- **Dragão** (★6, Boreal): uma serpente de 3 casas.
- O resto do elenco de 100 está em [ELENCO.md](ELENCO.md).

## Observatório (gacha)

| Raridade | Taxa base |
|---|---|
| ★6 | 1% |
| ★5 | 6% |
| ★4 | 23% |
| ★3 | 70% |

- **Soft pity ★6:** a partir da 50ª puxada sem ★6, +6% por puxada. Hard pity na 70ª.
- **Garantia ★5+:** em quaisquer 10 puxadas seguidas aparece ao menos um ★5 ou melhor.
- **Banner:**
  - ★6 em destaque no 50/50; quem perde tem o próximo garantido;
  - os ★5 em destaque ficam com metade das saídas ★5.
- **Banner atual (O Cinturão do Caçador):** Órion em destaque e Cassiopeia com taxa aumentada.
  Quem perde o 50/50 leva o Escorpião, o rival do Órion.
- **Faísca (spark):** 150 puxadas no mesmo banner permitem escolher o ★6 em destaque.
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
- **Modelo final:** cada herói ganha um modelo próprio, feito fora do jogo (hoje no Meshy, com
  milhões de triângulos), que entra **parado, sem esqueleto nem animação**, na pose do modelo.
  `scripts/reduce-hero.mjs` tira duas versões do mesmo original sem mudar a aparência:
  - **perto** (ficha, zoom, Observatório): 200 mil triângulos, texturas de 2048, cerca de 4,5 MB;
  - **tabuleiro** (batalha e início, onde a peça é pequena): 30 mil, texturas de 1024, cerca de 1,3 MB.

  O herói entra em `src/game/render/staticHeroes.ts` com a altura da peça e a dos olhos. O primeiro
  foi o Escorpião.
- **Enquanto o modelo final não chega:** o herói é montado em código sobre o corpo da Quaternius
  (`src/art3d/`).

## UX mobile

- **Toque:**
  - retrato, safe areas e ações principais na zona do polegar;
  - alvos de toque ≥ 48 px;
  - sem zoom, sem menu de toque longo, sem pull-to-refresh.
- **Resposta:** todo botão responde em menos de 100 ms, com mola. Vibração onde existir (o iOS
  não vibra).
- **Acessibilidade:**
  - "reduzir movimento";
  - raridade por cor e por contagem de estrelas;
  - intenção inimiga com padrão listrado, não só vermelho.
- **Qualidade Baixa / Média / Alta:** controla DPR, contorno e bloom.
- **App instalável (PWA):** funciona offline.

## Roadmap

| Marco | Conteúdo |
|---|---|
| 0 — fatia vertical (este repo) | gacha completo, 8 heróis, 3 inimigos + chefe, expedição de 5 camadas, PWA |
| 1 — profundidade | ~~níveis de herói~~ (feito: nível, Ascensão Estelar, Nebulosas, Céus), Elite, Eventos, Loja de Astrolábios, segundo banner, novos heróis do [elenco de 100](ELENCO.md) |
| 2 — conta na nuvem | Supabase: save na nuvem e puxadas validadas no servidor (Edge Function) |
| 3 — arte | modelos GLB animados, trilha sonora, dublagem curta |
| 4 — lojas | empacotar com Capacitor para Android/iOS |
