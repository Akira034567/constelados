# Constelados: multijogador

> Contas na nuvem (com convidado), PvP pela força da própria conta e cooperativo. Este documento é
> o desenho e o contrato entre o motor (`src/game/core`), o servidor (`supabase/`, `src/server`) e o
> app (`src/online`, telas). Decisões do dono (14/12/2026): PvP **só com a coleção de cada um**, sem
> teto de Magnitude, sem status normalizados e sem heróis liberados: ganha quem joga melhor **e** quem
> montou e evoluiu a conta melhor. Sem modo "Comandante do Eclipse".

## Modos

| Modo | Tipo | Quem joga | Conta |
|---|---|---|---|
| **Duelo Estelar ranqueado** | PvP em tempo real, 4 contra 4 | conta vinculada | rating Glicko-2 da temporada |
| **Duelo amistoso** | PvP em tempo real por código de sala | qualquer um (convidado incluso) | não mexe no rating |
| **Desafio Espelhado** | PvP assíncrono: o mesmo encontro e a mesma semente na semana para todos | qualquer um | placar semanal |
| **Arena** | PvP assíncrono contra a defesa de outro jogador, pilotada pela IA | conta vinculada | rating da Arena |
| **Expedição a dois** | cooperativo, 2 + 2 heróis, estágio que o anfitrião já venceu | qualquer um | recompensa de repetição + bônus |
| **Raide do Eclipse** | cooperativo semanal, 4 + 4 heróis no 10×10 | qualquer um | recompensa semanal |

**Convite por link** (duelo amistoso e cooperativo): na sala, "Enviar convite" compartilha uma mensagem
com o link da página do jogo e o código, `?duelo=<código>` ou `?junto=<código>`
(`src/online/invite.ts`). Quem toca no link abre o jogo (o app instalado, no Android) e entra na sala
sozinho; sem conta, a folha do convite oferece entrar (convidado já basta) e entra logo depois. O
convite sai da barra de endereço na hora e fica guardado na aba por até 10 minutos, o prazo da sala, o
que cobre a ida e volta do login com o Google. A prévia do link vem das tags `og:` do `index.html`.
Com convite na fila (e durante a partida dele), a abertura do tutorial espera: o convidado novo duela
primeiro e vê o tutorial na volta.

**iPhone:** o iOS nunca abre um link no app da tela inicial (abre no Safari, que guarda os dados
separado do app). A ponte é a área de transferência: no Safari do iPhone, a folha do convite oferece
"Copiar convite para o app"; no app pela tela inicial, o botão **Convite** do início lê o convite
copiado (o iOS pede o toque em "Colar") e segue como se o jogo tivesse aberto pelo link
(`iosBridge` e `pasteInvite` em `src/online/invite.ts`). No Android, o app instalado pelo Chrome já
recebe os links do endereço dele.

## Contas

### Local, convidado e vinculada

- **Local:** sem servidor configurado ou sem entrar, o jogo é o de hoje: save no navegador, tudo
  offline, sem modos online.
- **Convidado:** login anônimo do Supabase (`signInAnonymously`). É uma conta de verdade, com save no
  servidor. Joga amistoso, Desafio Espelhado e cooperativo. Não entra no ranqueado nem na Arena (o
  token traz `is_anonymous`; o servidor recusa).
- **Vinculada:** o convidado vincula o e-mail **por código**, sem senha: `updateUser({ email })` manda
  um código de 6 dígitos para o e-mail e `verifyOtp({ type: "email_change" })` o confere. O id não
  muda, então nada se perde, e a sessão nova já vem sem `is_anonymous` (libera ranqueado e Arena).
  Google também vincula (`linkIdentity`); o botão só aparece com `VITE_LOGIN_GOOGLE=1`, ligado desde
  15/12/2026 (o provedor está configurado no Supabase; passo a passo no README).
- **Entrar por e-mail:** em outro aparelho, ou sem passar por convidado: `signInWithOtp` manda o
  código (cria a conta se o e-mail ainda não tem uma) e `verifyOtp({ type: "email" })` entra. Não há
  senha para esquecer, e ninguém vincula um e-mail que não é seu. Se a conta já tem progresso, o do
  aparelho não sobe (`importacao_tardia`): a conta abre como está.
- **E-mails:** os três modelos (Confirm sign up, Magic link, Change email address) mandam só o código,
  sem link (`supabase/templates/codigo.html`), valendo 10 minutos. Saem pelo SMTP do Gmail do jogo: o
  serviço de e-mail padrão do Supabase só entrega para a equipe do projeto, 2 por hora, e não deixa
  editar os modelos.
- **Importar o progresso do aparelho:** uma vez por conta, ao abrir a conta online pela primeira vez,
  o save local pode subir para o servidor (passa por `sanitizeSave`). O perfil guarda `importado_em`.
  O servidor só aceita enquanto `config.permitir_importacao` for verdadeiro.

### O servidor é o dono do save

PvP pela coleção só é justo com a conta verdadeira. Então, para conta online:

- O save mora em `contas.save` no servidor. O app recebe uma cópia **sem o estado do sorteio do
  gacha** (`gacha.rng` vai zerado): sem ele, não dá para prever invocações.
- Toda mudança é uma **ação de conta** (`AccountAction`, em `src/game/core/account.ts`), aplicada por
  `applyAction(save, action, now)`: a mesma função pura roda no app (previsão imediata) e no servidor
  (a que vale). O relógio que vale é o do servidor.
- O app aplica a ação na hora e a põe numa **fila de saída** (persistida no aparelho). A fila sobe em
  ordem (`conta.acoes`); a resposta traz o save do servidor, que substitui o local quando a fila
  esvazia. Divergiu? Vale o do servidor.
- **Invocar** só online: `pull` é ação só do servidor (o app não tem o `rng`). A tela espera a
  resposta enquanto o telescópio gira.
- **Lutas de PvE:** `startFight` cria a luta no servidor e no app de forma idêntica (a semente vem de
  `save.seed` e dos contadores, que o app conhece). O app joga sozinho, sem ida e volta por comando, e
  cada comando fica em `battle.log`. No fim, `finishFight` sobe o `log`; o servidor **refaz a luta**
  (`replayBattle`) a partir da luta que ele criou e só então paga. Vitória forjada não paga.
- Luta em andamento: o app guarda a luta local (com o `log`) e, enquanto a fila sincroniza, mantém a
  luta local por cima da do servidor quando é a mesma luta.

## Motor

### Registro e réplica

- `BattleState.log?: Command[]`: `applyCommand` anexa cada comando do jogador. Desfazer volta o estado
  anterior, e com ele o `log`.
- `replayBattle(initial, log)`: aplica cada comando e, entre eles, avança a fase inimiga até voltar ao
  jogador. Comando inválido lança erro (o servidor recusa).

### Lado e time

`side` continua dizendo **que peça é** (`hero` = tem kit de herói). A **aliança** passa a ser
relacional:

- `Unit.team?: 0 | 1`: no PvP, o time. Ausente no PvE (heróis são o time 0, inimigos o 1).
- `teamOf(u)`, `isAlly(a, b)`, `isFoe(a, b)`, `alliesOf(s, u)`, `foesOf(s, u)` em `grid.ts`. Onde o
  código quer dizer "aliado de quem age" ou "inimigo de quem age", usa estes; onde quer dizer "peça de
  herói com tal kit", continua `side === "hero"`. No PvE o comportamento não muda (a suíte prova).
- No PvP, os ids das peças do time 1 ganham prefixo próprio (dois jogadores podem ter o mesmo herói).
  O app identifica o herói pelo `kind`, nunca pelo id.
- `Unit.player?: 0 | 1`: no cooperativo, quem comanda a peça.

### Duelo (`src/game/core/pvp/`)

- **Arena:** tabuleiros simétricos (o padrão é 6×8; variações com destroços espelhados). O time 0
  entra nas duas fileiras de baixo, nas vagas do time; o time 1 nas duas de cima, espelhado
  (giro de 180°).
- **Escolha:** cada jogador escolhe 4 heróis da própria coleção e a formação, às escondidas. Vale o
  herói como está na conta (nível, Despertares, Ascensão). Revela quando os dois confirmam.
- **Quem começa:** sorteio do servidor, mostrado no app numa animação ("Quem começa?") antes da
  primeira ação. Quem começa joga **1 ação** na primeira vez e começa com +1 de carga na ultimate de
  todos os heróis (até o custo, `DUEL_OPENER_CHARGE`); depois, **2 ações por vez** para cada um.
- **Vez de 2 ações:** na vez dele, o time ativa um herói (`activate`), anda e age (andar pode ser
  desfeito até agir) e conclui (`finish`); sobrando ação, ativa outro. Numa vez, cada herói ativa no
  máximo uma vez; na vez seguinte, pode de novo, inclusive o mesmo. Herói que nunca é ativado é
  escolha do jogador. Os Gêmeos e o Dragão contam como uma ação. `pass` encerra a vez (conclui o herói
  ativo e abre mão da ação que sobra). Herói caído não tira ação de ninguém.
- **Rodada:** uma vez de cada time, quem começa primeiro. No começo da vez de um time, os efeitos de
  início de turno dele; no fim da vez, os de fim de turno dele. No fim da rodada (depois da vez do
  segundo), o veneno, o Eclipse e a contagem dos estados.
- **Perspectiva:** cada jogador vê o próprio time embaixo. `duelView(state, team)` dá o tabuleiro do
  ponto de vista do time (giro de 180° para o time 1) e os comandos vão nas coordenadas da vista; o
  motor converte. Efeitos que dependem de "fileira de trás", "para cima" etc. valem para cada time a
  partir do seu lado.
- **Regras que no PvE falam da intenção do inimigo, no PvP:**
  - *Atordoado:* o herói perde a ação na próxima vez do time dele (ainda anda).
  - *Provocado* (Provocação do Lince, do Cão Menor; Pastoreio do Boieiro...): na próxima ativação, se
    agir, a habilidade tem de alcançar o provocador quando houver um alvo válido que o alcance.
  - *Camuflado* (Camaleão, Capacete de Hades do Perseu): não pode ser alvo direto de habilidade
    adversária na próxima vez do adversário.
  - *"Inimigo que mira o herói"* (Touro, Pavão, Arcturo do Boieiro...): conta quem usou habilidade
    que alcançou o herói desde o começo da vez do time dele.
  - *"Perde o ataque da rodada"* (Pollux, Shedar da Cassiopeia...): perde a ação na próxima vez.
  - *Cruzeiro do Sul* (ultimate): os heróis adversários perdem a ação na próxima vez do time deles.
  - *Atraso* (Relógio): o herói adversário não pode ser a 1ª ação da próxima vez do time dele.
  - A tabela completa, herói por herói, fica em `src/game/core/pvp/rules.ts`, com teste.
- **Morte súbita, o Eclipse avança:** da rodada 7 em diante, no fim de cada rodada, toda peça no anel
  de fora do tabuleiro leva 2 de dano; a cada 2 rodadas o anel cresce uma casa para dentro e o dano
  sobe 1. As casas tomadas aparecem marcadas (campo `eclipse`).
- **Fim:** vence quem derrubar todos os heróis do outro. Na rodada 14, vence quem tiver mais HP em %
  somado; empate é empate.
- **Relógio:** 40 s por vez (as 2 ações) mais uma reserva de 90 s por jogador. Estourou: a vez é
  encerrada.
  Três estouros seguidos, ou 60 s sem conexão na vez, é derrota.
- **Ajuste só de PvP:** `src/game/data/pvp.ts` (multiplicador de HP geral e ajuste por herói de HP,
  ataque e custo da ultimate). Começa neutro; o ajuste sai da simulação e da telemetria.

### Cooperativo (`src/game/core/coop/`)

- **Expedição a dois:** o anfitrião abre a sala com um estágio que já venceu (Carta Celeste ou
  Nebulosa) e leva os heróis das vagas 1 e 2; o convidado, os das vagas 3 e 4, da coleção dele. Na
  fase do jogador, os dois agem ao mesmo tempo, cada um só nos seus heróis; cada um toca "Pronto", e a
  vez do Eclipse começa quando os dois estão prontos. Quem está pronto não comanda (tocar de novo
  desfaz). Recompensa: a de repetição do estágio para cada um, com +50% de Elixires; não mexe no
  progresso de ninguém.
- **Raide do Eclipse:** semanal, 4 + 4 heróis num 10×10 (oito vagas: um bloco de quatro de cada lado),
  inimigos com reforço e dois Eclipses Gêmeos que só caem se os dois caírem na mesma rodada (o que
  cair sozinho volta com metade do HP no fim da rodada). Primeira vitória da semana paga Poeira e
  Astrolábios.

### IA de herói (`src/game/core/ai/`)

Pilota a defesa na Arena e joga na simulação de equilíbrio. Para cada ação da vez, avalia os heróis
disponíveis, as casas alcançáveis e os alvos com `applyCommand` (prévia exata) e escolhe pela nota
(dano, abates, HP perdido, ameaça). Determinística: desempate pela semente da luta.

### Arena (`src/game/core/pvp/arena.ts`)

- É um duelo comum em que o atacante é o time 0 e **abre sempre** (1 ação na primeira vez e a carga
  a mais de quem abre, como em todo duelo); a defesa (time 1, a IA) joga 2 ações por vez. O tabuleiro
  sai da semente do servidor.
- O app joga a luta inteira no aparelho (`src/online/solo.ts`): o comando do jogador vale na hora, a
  IA responde no mesmo motor e a tela anima a defesa passo a passo. No fim, sobe só o `log` do
  atacante (`arena.enviar`); o servidor refaz a luta com a mesma semente e a IA joga igual lá.
- **App e servidor precisam do mesmo motor.** Se a IA ou um kit mudar e um lado estiver numa versão
  antiga (o PWA em cache, a função ainda não publicada), a réplica não confere e a luta volta 400
  (`luta_invalida`). Os dois saem do mesmo push em `main`; numa mudança de IA ou de kit, vale
  conferir que a função foi publicada antes de anunciar.
- Desistir sobe o `log` com `resign` (derrota na hora); luta abandonada vira derrota no prazo.

### Comandos que vêm de fora

O duelo e o cooperativo aplicam comandos que chegam do aparelho, então o motor recusa o que não é
dele: `applyCommand` só aceita `move`, `skill` (com `slot` `skill` ou `ult`), `transform` e `endTurn`,
e lança erro no resto. A Arena ainda confere a forma do comando antes (`checkCommand`).

## Servidor

### Onde fica

Um projeto Supabase (região São Paulo): Postgres, autenticação, tempo real e uma Edge Function `api`
(Deno) que roda o mesmo motor, empacotado de `src/server/entry.ts` por `npm run motor`. Nada roda no
GitHub Pages além do app.

### Tabelas (`supabase/migrations`)

O app não escreve em tabela nenhuma: toda escrita passa pela função (chave de serviço). Leitura
direta só onde está dito.

- `config`: chave/valor (`permitir_importacao`, temporada atual...).
- `perfis` (leitura pública): id (= usuário), nome único, avatar (herói), título, vitrine (4 heróis),
  importado_em, criado_em.
- `contas`: id, save (sem segredo), segredo (`gacha.rng`), rev, atualizado_em.
- `temporadas`: id, nome, início, fim.
- `ratings` (leitura pública): usuário, temporada, modo (`duelo`, `arena`), rating, rd, volatilidade,
  jogos, vitórias, derrotas, empates.
- `partidas`: id, modo (`duelo`, `amistoso`, `expedicao`, `raide`), código da sala, jogadores, status
  (`escolha`, `jogando`, `fim`), estado (motor), rev, prazo, relógios, vencedor, criada_em,
  encerrada_em, temporada.
- `partida_comandos` (leitura para os participantes, em tempo real): partida, seq, jogador, comando,
  criado_em. É o canal: o app recebe o comando e o aplica no próprio motor, então o estado nunca
  trafega inteiro (só na reconexão).
- `fila`: usuário, modo, rating, entrou_em.
- `espelhado_semanas` (leitura pública) e `espelhado_entradas` (placar público; o `log` não).
- `arena_defesas` (instantâneo dos heróis e da formação) e `arena_lutas` (atacante, defensor, semente,
  status, resultado, log).

### Rotas da função `api`

`POST` com `{ rota, ...dados }` e o token do usuário. Erros voltam `{ erro }` com 4xx.

| Rota | Faz |
|---|---|
| `conta.abrir` `{ importar? }` | cria a conta se não existe (save novo com semente do servidor, ou o importado) e devolve `{ save, rev, perfil }` |
| `conta.acoes` `{ rev, acoes }` | aplica as ações em ordem com o relógio do servidor; devolve `{ save, rev, resultados }` |
| `perfil.salvar` / `perfil.ver` | edita o próprio perfil / perfil público com estatísticas |
| `duelo.fila` / `duelo.sair_fila` | entra e sai da fila ranqueada (janela de rating que alarga com a espera) |
| `duelo.sala` / `duelo.entrar` | cria sala amistosa com código / entra pelo código |
| `duelo.escolher` | escolha secreta dos 4 heróis e da formação |
| `duelo.comando` `{ partida, seq, comando }` | confere a vez e o prazo, aplica no motor, grava o comando |
| `duelo.reivindicar` / `duelo.desistir` | prazo vencido do outro / abandona |
| `coop.sala` / `coop.entrar` / `coop.escolher` / `coop.comando` | o mesmo, no cooperativo |
| `espelhado.semana` / `espelhado.enviar` | encontro da semana e placares / envia o `log`, o servidor refaz e pontua |
| `arena.defesa` / `arena.oponentes` / `arena.iniciar` / `arena.enviar` | registra a defesa / 3 oponentes perto do rating / abre a luta com semente / envia o `log` para conferir |
| `ranking` `{ modo }` | os 100 primeiros e a posição de quem pede |

Concorrência: cada escrita confere a `rev` da linha (`update ... where rev = $esperada`); conflito
recarrega e tenta de novo. Prazos são conferidos a cada chamada; uma tarefa agendada (pg_cron)
encerra partida abandonada, e outra apaga, uma vez por dia, o log do pg_cron com mais de 7 dias.

### No app: a partida em tempo real (`src/online/live.ts`)

- **Canal:** o app assina `postgres_changes` (INSERT em `partida_comandos`, UPDATE em `partidas`) e,
  logo depois do SUBSCRIBED e a cada batida, busca com `select` o que tem `seq` maior que o último
  visto (a assinatura só vale de fato um pouco depois do SUBSCRIBED, e o tempo real pode cair).
  Linhas fora de ordem esperam no buffer; buraco no meio dispara a busca.
- **Eventos do servidor** (`jogador` nulo): `sala`, `pareado`, `entrou`, `escolheu`, `inicio`
  (o estado inicial do motor), `tempo` (vira `{ type: "timeout" }` do time) e `fim`
  (`resultado`, `vencedor` como índice, `motivo`, `ratings[time]`, `recompensas[jogador]`).
- **Previsão:** o comando do jogador vale na hora no aparelho (`pending`) e sobe em fila, um por vez
  (`duelo.comando` com `seq` = último visto + 1). Quando volta pelo canal, só confirma. Se antes
  chegar um comando do outro (no cooperativo os dois jogam juntos), a previsão é refeita em cima.
  Recusa (4xx): a previsão cai, vale o canal. Se o canal não conferir com o motor, a partida é refeita
  do zero a partir do `inicio`.
- **Duelo na tela:** o primeiro gesto com um herói manda `activate` + o comando. O botão de encerrar
  vira Concluir (com herói ativo) ou Passar (encerra a vez, abrindo mão da ação que sobra); o
  desfazer é o `undo` do motor. As bolinhas ao lado do relógio mostram as ações da vez. A loja da batalha recebe
  a vista do time (`duelView`) e os eventos girados (`viewEvents`).
- **Cooperativo na tela:** "Pronto" e "Cancelar pronto"; a vez do Eclipse é animada passo a passo
  (`coopCommand` com `step`), e o que chega nesse meio tempo espera a animação acabar.
- **Presença:** `partida.ping` a cada 5 s na sala e na vez do adversário (é o que faz o servidor
  conferir o relógio de quem sumiu), 10 s na própria vez, 15 s no cooperativo.
- **Desafio Espelhado** (`src/online/solo.ts`): a luta é a do PvE, montada por
  `src/game/core/mirror.ts` (a mesma função do servidor), sem gravar no save da campanha; no fim sobe
  o `log`.
- **Arena** (`src/online/solo.ts`): ver "Arena" em Motor.
- **Partida aberta:** o hub mostra a partida que ficou aberta (o app fechou no meio) e volta para ela;
  criar outra com uma aberta (`ja_em_partida`) também leva à aberta.

### Ranking

- **Glicko-2** (`src/game/core/rating/glicko2.ts`): começa em 1500, RD 350, volatilidade 0,06,
  τ = 0,5; atualiza a cada partida.
- **Ligas** pelo rating: Anã (< 1350), Gigante (1350), Supergigante (1550), Nova (1750). Até 10
  partidas, a liga aparece como provisória.
- **Temporadas** de 8 semanas; na virada, rating novo = 1500 + (antigo − 1500) / 2 e RD pelo menos 150.

## Equilíbrio

- **Simulação:** `npm run simular` joga milhares de duelos IA contra IA com esquadrões variados
  (mesmo nível) e lista a taxa de vitória por herói, por par de heróis e de quem começa. Roda antes de
  cada ajuste.
- **Telemetria:** toda partida guarda os esquadrões, quem começou e o resultado. As views
  `pvp_herois` (escolha e vitória por herói) e `pvp_primeiro` (vitória de quem começa) saem daí.
- **Ajuste:** só em `src/game/data/pvp.ts`, nunca nos kits (o PvE não muda).
- **Primeira medição (14/12/2026, `--n 2000`, nível 20, sem despertar; feita ANTES do rework das ults, `ff0fb40` — refazer com `npm run simular -- --n 2000 --seed equilibrio`):** quem abre vence 49,8%,
  o segundo 49,1%, empate 1,1% (o corredor é o tabuleiro mais torto: 52,4% para quem abre). 75% das
  lutas acabam por eliminação, em 9,8 rodadas em média. O desequilíbrio está entre heróis: 83 de 100
  fora da faixa 45–55% (Órion 80%, Touro 76% no alto; Vela 25%, Bússola 28% embaixo) e ★6 vence 59%
  contra 48% do ★3 no mesmo nível. Heróis de campo, invocação e suporte podem estar subestimados pela
  própria IA: conferir jogando antes de mexer em `data/pvp.ts`, que ainda está neutro.
- **Medição das 2 ações por vez (18/12/2026, `--n 3000 --seed confirmacao`):** quem abre vence 47,9%,
  o segundo 49,0%, empate 3,1%. 85% das lutas acabam por eliminação, em 11,6 rodadas e 42 ativações
  (eram 9,3 rodadas e 56 ativações nas ativações alternadas). A calibração saiu de variantes com
  `--n 1000 --seed equilibrio --ajuste ...`: sem a carga a mais de quem abre, o segundo vencia 53%
  contra 45%; com o Eclipse na 6 e o fim na 12, só 70% acabavam por eliminação; com o Eclipse na 8 e o
  fim na 16, os empates (os dois times caindo juntos no Eclipse) passavam de 6%. Com 2 ações, 74% das
  ativações de um time vão para os 2 heróis mais usados (63% antes). Fora da faixa 45–55%: 72 de 100;
  no alto, Órion 88% e Cruzeiro do Sul 69% (a ultimate tira a vez inteira do adversário); embaixo,
  Relógio 30%.

## Configurar (dono)

Ver o README, seção "Servidor". Resumo: criar o projeto Supabase (São Paulo), ligar login anônimo,
vínculo manual e confirmação de e-mail, ligar o SMTP do Gmail e pôr o modelo do código nos três
e-mails, pôr `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `SUPABASE_POOLER_HOST` nas variáveis do
repositório e `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` e `SUPABASE_PROJECT_REF` nos segredos.
O workflow `supabase.yml` aplica as migrations e publica a função a cada push em `main` que mexa nelas.
