# Créditos

## Dados astronômicos

Posições, magnitudes, cores (B−V), nomes de estrelas e traçados das constelações vêm do
[d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7.35, de Olaf Frohn, processados por
`scripts/gen-constellations.mjs` em `src/game/data/constellations.gen.ts`.

```
Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Corpos e animações 3D dos heróis

Os corpos (`public/models/quaternius/body_female.glb` e `body_male.glb`, com esqueleto, olhos e
sobrancelhas, do **Universal Base Characters**) e as animações (`anims.glb`) são de
[Quaternius](https://quaternius.com), em domínio público
([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)); ver
`public/models/quaternius/LICENSE.txt`. Os arquivos foram empacotados por `scripts/pack-models.py`
(texturas reduzidas) e `scripts/slim-anims.py` (só as animações e trilhas usadas).

Cabelo, rosto, roupas, armas, poses e efeitos de cada herói são gerados em código, em `src/art3d/`.

## Modelos finais dos heróis

Os modelos em `public/models/heroes/` foram feitos para o jogo no [Meshy](https://www.meshy.ai),
a partir das imagens de `docs/personagens/`, e reduzidos por `scripts/reduce-hero.mjs`. Cobrem os
100 heróis.
