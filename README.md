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
  screens/    Abertura, Início, Observatório, Coleção, Herói, Esquadrão, Expedição (Carta Celeste e Nebulosas), Batalha
  game/
    core/     regras em TypeScript puro (sem React e sem three): rng, gacha, batalha, campanha, progressão, nebulosas, save
    data/     heróis, inimigos, banners, encontros, constelações, progressão, Carta Celeste, Nebulosas
    render/   cenas 3D (React Three Fiber): tabuleiro, miniaturas, revelação
    store/    estado (Zustand) ligando o core à interface
```

O `core` é determinístico e serializável: cada comando da batalha devolve um estado novo e uma
lista de eventos, que a camada 3D só anima. Por isso a prévia de qualquer ação é exata, desfazer é
trivial, e as regras podem um dia ser validadas num servidor.

## Deploy

Todo push no `main` roda os testes, faz o build e publica no GitHub Pages
(`.github/workflows/deploy.yml`).
