# Constelados

Tática em grade, em retrato e com uma mão, com gacha de constelações despertas. Roda no navegador
do celular, instala como app (PWA) e é publicado no GitHub Pages.

O design completo está em [docs/GDD.md](docs/GDD.md).

## Requisitos

- Node.js 24 LTS
- npm 11+

## Comandos

```bash
npm install
npm run dev          # http://localhost:5173 (e na rede local, para abrir no celular)
npm test             # regras do jogo: gacha, batalha, Carta Celeste, nível, Elixires, Nebulosas, save
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e     # fluxo completo em Pixel 7 e iPhone 14 emulados
npm run simular      # duelos IA contra IA: taxa de vitória por herói e de quem começa
npm run icons        # regera os PNGs do app a partir de public/icons/icon.svg
npm run portraits    # refotografa os retratos dos heróis e inimigos (public/portraits/)
```

**Retratos:** as fichas, o HUD da batalha e o gacha mostram o rosto de cada herói fotografado do
próprio modelo 3D. Mudou um herói, uma roupa ou um inimigo? Rode `npm run portraits` (ou
`npm run portraits -- orion` para um só) e confira as imagens em `public/portraits/`. A página
`portraits.html` é o estúdio usado pelo script (só no `npm run dev`).

**Atalhos de URL:**

- `?seed=abc` cria uma conta nova com semente fixa, para testes reproduzíveis.
- `?screen=observatory` abre direto numa tela.
- `?reset=1` apaga o save local (a conta nova abre com o tutorial; "Pular tutorial" vai direto ao jogo).

## Arquitetura

```
src/
  app/        casca: roteador de telas, barra inferior, tema
  ui/         componentes de interface, vibração, sons (sintetizados com Web Audio)
  screens/    Abertura, Início, Observatório, Coleção, Herói, Esquadrão, Expedição (Carta Celeste e Nebulosas), Batalha, Arena Celeste, Partida
  online/     conta na nuvem (Supabase), fila de ações do save, partidas em tempo real
  server/     as rotas do servidor, puras (a Edge Function em supabase/functions/api as chama)
  game/
    core/     regras em TypeScript puro (sem React e sem three): rng, gacha, batalha, campanha, progressão, nebulosas, save
    data/     heróis, inimigos, banners, encontros, constelações, progressão, Carta Celeste, Nebulosas
    render/   cenas 3D (React Three Fiber): tabuleiro, miniaturas, revelação
    store/    estado (Zustand) ligando o core à interface
```

O `core` é determinístico e serializável: cada comando da batalha devolve um estado novo e uma
lista de eventos, que a camada 3D só anima. Por isso a prévia de qualquer ação é exata, desfazer é
trivial, e o servidor valida as regras rodando o mesmo código (docs/MULTIJOGADOR.md).

## Servidor (multijogador)

Conta na nuvem, Duelo, Arena, Desafio Espelhado e cooperativo rodam num projeto
[Supabase](https://supabase.com) (Postgres, login, tempo real e a Edge Function `api`, que roda o
mesmo motor do jogo). Sem as variáveis `VITE_SUPABASE_*` no build, o jogo funciona como sempre, só
local, e os botões online não aparecem. O desenho está em [docs/MULTIJOGADOR.md](docs/MULTIJOGADOR.md).

**Rodar local** (precisa do Docker):

```bash
npx supabase start          # sobe Postgres, Auth, Realtime e Functions em contêineres
npx supabase db reset       # aplica supabase/migrations
npm run motor               # empacota o motor para a função (supabase/functions/_shared/motor.js)
npx supabase functions serve api
npm run smoke:servidor      # (outro terminal) joga um duelo, uma ranqueada e uma Expedição a dois
npx supabase status         # API_URL e ANON_KEY, para o app (e MAILPIT_URL: os códigos de login caem lá):
VITE_SUPABASE_URL=<API_URL> VITE_SUPABASE_ANON_KEY=<ANON_KEY> npm run dev
npm run robo -- CODIGO      # um adversário (ou parceiro) robô entra na sala pelo código do app
npx supabase stop
```

No servidor local, o runtime da função soma a CPU de todos os pedidos de um worker e o recicla
quando passa do limite ("CPU time soft limit reached", "WorkerAlreadyRetired"): de vez em quando um
pedido volta 500/503 ou demora a primeira carga. O app tenta de novo os comandos da partida e os
envios do Espelhado e da Arena. No Supabase de verdade o limite é por pedido (2 s de CPU), e a
réplica mais cara (a Arena) fica perto de 0,1 s.

**Pôr no ar (uma vez, pelo dono):**

1. Criar o projeto no Supabase, região **South America (São Paulo)**.
2. Authentication → Sign In / Providers: ligar **Anonymous sign-ins**, **Manual linking** e **Confirm
   email** (a conta por e-mail é por código, sem senha). No provedor **Email**, **Email OTP
   expiration** em `600` (os e-mails dizem 10 minutos) e **Email OTP length** em `6` (o padrão é 8, e o
   jogo confirma sozinho aos 6 dígitos).
   - **Google** (opcional): no Google Cloud, um projeto com a tela de consentimento **Externa** e
     **publicada** (página inicial do jogo, link de `privacidade.html` e os domínios autorizados
     `akira034567.github.io` e `<ref>.supabase.co`; sem a política o Google não deixa publicar) e um
     cliente OAuth **Aplicativo da Web** com origem `https://akira034567.github.io` e retorno
     `https://<ref>.supabase.co/auth/v1/callback`. O Client ID e o Client Secret vão no provedor
     Google do Supabase, e a variável `VITE_LOGIN_GOOGLE=1` faz o botão aparecer no jogo. Hoje o
     projeto do Google Cloud é o `constelados`, na conta do Gmail do jogo.
   - **E-mail pelo Gmail** (o serviço padrão do Supabase só entrega para a equipe do projeto): na conta
     Google que vai mandar os códigos, ligar a verificação em duas etapas e criar uma **senha de app**
     (https://myaccount.google.com/apppasswords). Em Authentication → Emails → SMTP Settings: host
     `smtp.gmail.com`, porta `465`, usuário e remetente = o endereço Gmail, senha = a senha de app,
     nome do remetente `Constelados`. O Gmail comum manda até uns 500 e-mails por dia.
   - Authentication → Emails → Templates: em **Confirm sign up**, **Magic link** e **Change email
     address**, assunto `Seu código do Constelados` e o HTML de `supabase/templates/codigo.html`.
3. Authentication → URL Configuration: Site URL `https://akira034567.github.io/constelados/` e, nos
   Redirect URLs, o mesmo endereço e os de desenvolvimento (`http://localhost:*`).
4. No GitHub, Settings → Secrets and variables → Actions:
   - **Variables:** `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (a chave publicável, `sb_publishable_…`,
     em Project Settings → API Keys) e `SUPABASE_POOLER_HOST` (Connect → Direct → Session pooler,
     o `host`: o runner do GitHub só tem IPv4, e o host direto do banco só IPv6);
   - **Secrets:** `SUPABASE_ACCESS_TOKEN` (Account → Access Tokens; escopo só no projeto, com
     Edge Functions em Read and write), `SUPABASE_DB_PASSWORD` (a senha
     do banco) e `SUPABASE_PROJECT_REF` (o id do projeto, na URL do painel).
5. Rodar o workflow **Deploy do servidor (Supabase)** (Actions → Run workflow), que aplica as
   migrations e publica a função. Depois ele roda sozinho a cada push em `main` que mexa no servidor
   ou no motor.
6. Conferir no painel (Integrations → Cron): as duas tarefas que as migrations agendam,
   `constelados-encerrar-abandonadas` (a cada minuto) e `delete-job-run-details` (limpa o log do
   pg_cron uma vez por dia). Não precisa clicar em "Enable cleanup": a migration já cria a limpeza.

O plano grátis atende bem o começo (50 mil usuários ativos por mês, banco de 500 MB), mas pausa o
projeto depois de uma semana sem uso: abrir o jogo de vez em quando, ou o plano pago, evita isso.

## Deploy

Todo push no `main` roda os testes, faz o build e publica no GitHub Pages
(`.github/workflows/deploy.yml`). Mudanças em `supabase/`, `src/server/` ou no motor também publicam o
servidor (`.github/workflows/supabase.yml`).
