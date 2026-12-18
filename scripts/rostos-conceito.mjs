/**
 * Recorta o rosto de cada herói do conceito dele (`docs/personagens/`) para os chips da batalha
 * (`public/faces/<id>.webp`).
 *
 *   npm run rostos            # todos
 *   npm run rostos -- corvo   # só alguns
 *
 * A caixa de cada recorte está em `scripts/rostos-conceito.json`: canto `x`, `y` e `lado` do quadrado,
 * em px do conceito original. Saiu de um detector de rosto (YuNet, do OpenCV) rodado sobre cada conceito:
 * lado = 2,9 × a altura do rosto detectado, olhos a 46% da altura do recorte, rosto no meio. O chip mostra
 * só a faixa do meio do quadrado (a janela dele é larga), e com isso a cabeça inteira cai dentro dela.
 * Os Gêmeos têm um recorte de cada irmão (`gemeos-castor`, `gemeos-polux`), mais fechado, porque cada um
 * ocupa só meio chip. O Leão, cara de leão, o detector não acha: a caixa dele foi medida a olho.
 *
 * `area`, quando existe, é o retângulo da pintura dentro do arquivo: tira a borda branca de alguns
 * conceitos e a moldura dos de 750 × 1000 (sem ela, a pintura é o arquivo menos as `BORDA` linhas de
 * cima). Quando a cabeça encosta no topo da pintura, o recorte começa
 * acima dela (`y` menor que o topo da área): o topo que falta é completado esticando e desfocando as
 * primeiras linhas, que nesses conceitos são fundo liso. Os olhos ficam então a 40%, e o completado
 * fica acima da janela do chip.
 *
 * A janela do rosto no chip tem uns 83 pt de largura, perto de 250 px numa tela 3x: é o tamanho da saída.
 * Os conceitos pequenos (uns 300 × 500 px) dão recortes menores que isso e são ampliados.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "public/faces");
const SIZE = 256;
/** Linhas de cima que todo conceito perde: alguns jpg trazem uma linha clara na borda. */
const BORDA = 2;
/** Linhas do topo da pintura esticadas e desfocadas para completar o que falta acima dela. */
const FAIXA = 4;

const boxes = JSON.parse(readFileSync(resolve(import.meta.dirname, "rostos-conceito.json"), "utf8"));
const only = process.argv.slice(2);
const ids = Object.keys(boxes).filter((id) => !only.length || only.includes(id) || only.includes(id.split("-")[0]));

mkdirSync(out, { recursive: true });
for (const id of ids) {
  const { arquivo, x, y, lado, area } = boxes[id];
  const src = resolve(root, "docs/personagens", arquivo);
  const { width, height } = await sharp(src).metadata();
  const [ax0, ay0, ax1, ay1] = area ?? [0, BORDA, width, height];
  const w = ax1 - ax0;
  let pintura = await sharp(src).extract({ left: ax0, top: ay0, width: w, height: ay1 - ay0 }).png().toBuffer();
  const falta = Math.max(0, ay0 - y);
  if (falta) {
    const topo = await sharp(pintura)
      .extract({ left: 0, top: 0, width: w, height: FAIXA })
      .resize(w, falta, { fit: "fill" })
      .blur(Math.max(3, w / 25))
      .png()
      .toBuffer();
    pintura = await sharp(pintura).extend({ top: falta, background: "#000" }).composite([{ input: topo, top: 0, left: 0 }]).png().toBuffer();
  }
  await sharp(pintura)
    .extract({ left: x - ax0, top: y - ay0 + falta, width: lado, height: lado })
    .resize(SIZE, SIZE, { kernel: "lanczos3" })
    .webp({ quality: 82 })
    .toFile(resolve(out, `${id}.webp`));
}
console.log(`${ids.length} rostos em public/faces/`);
