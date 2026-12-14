/**
 * Transforma o modelo final de um herói (milhões de triângulos, do Meshy ou de artista) nas duas
 * versões que o jogo usa, sem mudar a aparência:
 *
 *   node scripts/reduce-hero.mjs <modelo.glb> <id-do-herói>
 *
 * Saem em `public/models/heroes/`:
 * - `<id>-perto.glb`: 200 mil triângulos, cor em 2048 e os outros mapas em 1024 (ficha, zoom, Observatório);
 * - `<id>-tabuleiro.glb`: 30 mil, cor em 1024 e os outros em 512 (tabuleiro e início, onde a peça é pequena).
 *
 * Só a cor fica no tamanho cheio: é ela que tem o detalhe. O relevo (normal) destes modelos é quase
 * liso, e o metal e a rugosidade mudam devagar; no tamanho da cor eles não mudavam a imagem e ocupavam
 * dois terços da memória de vídeo do herói.
 *
 * A redução só remove vértices (nenhum sai do lugar) e prende as costuras de UV, então a textura
 * original continua valendo. Na versão de perto, o simplificador também pesa as normais: guarda
 * triângulos onde a luz muda de direção (mechas, dobras), senão o brilho do cabelo fica amassado.
 * No tabuleiro isso deformava o rosto, então lá a redução é só pela forma.
 *
 * Depois: registrar o herói em `src/game/render/staticHeroes.ts` e refazer os retratos
 * (`npm run portraits -- <id>`).
 */
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const VERSIONS = [
  { suffix: "perto", triangles: 200_000, normalWeight: 0.5, color: 2048, maps: 1024 },
  { suffix: "tabuleiro", triangles: 30_000, normalWeight: 0, color: 1024, maps: 512 },
];

const [src, id] = process.argv.slice(2);
if (!src || !id) {
  console.error("uso: node scripts/reduce-hero.mjs <modelo.glb> <id-do-herói>");
  process.exit(1);
}
const out = resolve(import.meta.dirname, "../public/models/heroes");

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const countTriangles = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);

/**
 * Simplifica pesando as normais junto com a forma, e deixa só os vértices usados. Com mais de uma peça
 * no arquivo (os Gêmeos: um irmão em cada), a meta se divide entre elas pelo tamanho de cada uma.
 */
function simplifyWithNormals(doc, triangles, weight) {
  const total = countTriangles(doc);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = new Uint32Array(prim.getIndices().getArray());
      const positions = prim.getAttribute("POSITION").getArray();
      const normals = prim.getAttribute("NORMAL").getArray();
      const target = Math.round((triangles * indices.length) / 3 / total);
      const [kept] = MeshoptSimplifier.simplifyWithAttributes(
        indices, positions, 3, normals, 3, [weight, weight, weight], null, target * 3, 1, [],
      );
      const remap = new Int32Array(positions.length / 3).fill(-1);
      let used = 0;
      for (const v of kept) if (remap[v] < 0) remap[v] = used++;
      for (const semantic of prim.listSemantics()) {
        const accessor = prim.getAttribute(semantic);
        const size = accessor.getElementSize();
        const from = accessor.getArray();
        const to = new from.constructor(used * size);
        for (let v = 0; v < remap.length; v++) {
          if (remap[v] < 0) continue;
          for (let k = 0; k < size; k++) to[remap[v] * size + k] = from[v * size + k];
        }
        accessor.setArray(to);
      }
      prim.getIndices().setArray(Uint32Array.from(kept, (v) => remap[v]));
    }
  }
}

for (const version of VERSIONS) {
  const doc = await io.read(src);
  const before = countTriangles(doc);
  await doc.transform(weld());
  if (version.normalWeight > 0) simplifyWithNormals(doc, version.triangles, version.normalWeight);
  else await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: version.triangles / before, error: 1, lockBorder: false }));
  const after = countTriangles(doc);
  const color = [version.color, version.color];
  const maps = [version.maps, version.maps];
  await doc.transform(
    dedup(),
    prune(),
    // Cor em q82: 12% menor que em q88, e a diferença não aparece nos retratos (40 a 44 dB).
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: color, slots: /^(baseColor|emissive)/, quality: 82 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: maps, slots: /^(metallicRoughness|occlusion)/, quality: 88 }),
    // Relevo com perda baixa: artefato de compressão no mapa de normais vira brilho errado (em q85, o
    // brilho das escamas do Dragão já mudava).
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: maps, slots: /^normal/, quality: 95 }),
    // "high": as normais dos vértices vão em 8 bits com o filtro octaédrico do meshopt. A geometria é a
    // maior parte do arquivo de perto, e assim ela fica 28% menor sem mudar a imagem (50 a 55 dB).
    meshopt({ encoder: MeshoptEncoder, level: "high" }),
  );
  const file = resolve(out, `${id}-${version.suffix}.glb`);
  await io.write(file, doc);
  console.log(`${id}-${version.suffix}.glb: ${before} → ${after} triângulos, ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}
