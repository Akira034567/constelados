/**
 * Transforma o modelo de um Eclipsado gerado no Meshy (1 a 3 milhões de triângulos) na peça leve que
 * o jogo usa: poucos triângulos, a textura original encolhida e sem o pedestal que o Meshy copia da
 * arte de referência.
 *
 *   node scripts/reduce-enemy.mjs <modelo.glb> <tipo> [triângulos] [--corte <fração>] [--saida <pasta>]
 *
 * - `triângulos`: quantos ficam (padrão 800; abaixo de uns 600 a textura começa a borrar). O
 *   simplificador junta vértices até chegar lá, pode atravessar costuras de UV (senão as centenas de
 *   ilhas do atlas do Meshy travam a redução), mas paga caro por esticar a textura, e joga fora
 *   faíscas soltas pequenas demais para aparecer.
 * - `--corte`: além do aro chato no chão (sai sozinho), apaga tudo abaixo dessa fração da altura,
 *   para pedestais grudados no corpo (Espectro, Quasar).
 *
 * Sai `public/models/enemies/<tipo>.glb` (ou na pasta de `--saida`), com a cor em 1024 e o relevo e
 * o metal em 512, em WebP (a mesma regra dos heróis: só a cor tem o detalhe), e material de dupla
 * face: os modelos vindos de arte 2D são cascas abertas atrás (o Cometa é uma placa sem espessura).
 * Depois: registrar em `src/game/render/enemyModels.ts` e refazer os retratos (`npm run portraits`).
 */
import { mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const [, value] = args.splice(i, 2);
  return value;
};
const cut = Number(option("--corte") ?? 0);
const outDir = resolve(option("--saida") ?? resolve(import.meta.dirname, "../public/models/enemies"));
const [src, kind, trianglesArg] = args;
if (!src || !kind) {
  console.error("uso: node scripts/reduce-enemy.mjs <modelo.glb> <tipo> [triângulos] [--corte <fração>] [--saida <pasta>]");
  process.exit(1);
}
const target = Number(trianglesArg ?? 800);
/** Lado da textura de cor; o relevo e o metal/rugosidade ficam com a metade. */
const COLOR = 1024;
const MAPS = COLOR / 2;

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** Troca os índices e deixa nos atributos só os vértices que eles usam. */
function compact(prim, kept) {
  const count = prim.getAttribute("POSITION").getCount();
  const remap = new Int32Array(count).fill(-1);
  let used = 0;
  for (const v of kept) if (remap[v] < 0) remap[v] = used++;
  for (const semantic of prim.listSemantics()) {
    const accessor = prim.getAttribute(semantic);
    const size = accessor.getElementSize();
    const from = accessor.getArray();
    const to = new from.constructor(used * size);
    for (let v = 0; v < count; v++) {
      if (remap[v] < 0) continue;
      for (let k = 0; k < size; k++) to[remap[v] * size + k] = from[v * size + k];
    }
    accessor.setArray(to);
  }
  prim.getIndices().setArray(Uint32Array.from(kept, (v) => remap[v]));
}

/**
 * Tira o que o Meshy copiou do chão da arte: pedaços chatos encostados no ponto mais baixo (o aro
 * vermelho) e, com `--corte`, todo triângulo abaixo da fração pedida da altura.
 */
function dropBase(prim) {
  const pos = prim.getAttribute("POSITION").getArray();
  const idx = prim.getIndices().getArray();
  let minY = Infinity;
  let maxY = -Infinity;
  for (let v = 1; v < pos.length; v += 3) {
    minY = Math.min(minY, pos[v]);
    maxY = Math.max(maxY, pos[v]);
  }
  const height = maxY - minY;
  // Pedaços conexos, juntando vértices na mesma posição (as costuras de UV separam vértices).
  const ids = new Map();
  const point = new Int32Array(pos.length / 3);
  for (let v = 0; v < point.length; v++) {
    const key = `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = ids.size));
    point[v] = id;
  }
  const parent = Int32Array.from({ length: ids.size }, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(point[idx[t]]);
    for (const b of [find(point[idx[t + 1]]), find(point[idx[t + 2]])]) if (a !== b) parent[find(b)] = find(a);
  }
  const span = new Map();
  for (let v = 0; v < point.length; v++) {
    const c = find(point[v]);
    const s = span.get(c) ?? { lo: Infinity, hi: -Infinity };
    s.lo = Math.min(s.lo, pos[v * 3 + 1]);
    s.hi = Math.max(s.hi, pos[v * 3 + 1]);
    span.set(c, s);
  }
  const flatFloor = (c) => {
    const s = span.get(c);
    return s.hi - s.lo < height * 0.03 && s.lo - minY < height * 0.03;
  };
  const floor = minY + height * cut;
  const kept = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (flatFloor(find(point[idx[t]]))) continue;
    const y = (pos[idx[t] * 3 + 1] + pos[idx[t + 1] * 3 + 1] + pos[idx[t + 2] * 3 + 1]) / 3;
    if (cut > 0 && y < floor) continue;
    kept.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  return idx.length / 3 - kept.length / 3 > 0 ? kept : null;
}

/**
 * Reduz até `triangles`. A UV pesa 4 (a normal, 0,3): com peso 1 o miolo da Anã Branca e os cristais
 * do Magnetar viravam borrão em 800 triângulos.
 */
function reduce(prim, triangles) {
  const indices = new Uint32Array(prim.getIndices().getArray());
  const positions = prim.getAttribute("POSITION").getArray();
  const uv = prim.getAttribute("TEXCOORD_0").getArray();
  const normals = prim.getAttribute("NORMAL").getArray();
  const count = positions.length / 3;
  const attributes = new Float32Array(count * 5);
  for (let v = 0; v < count; v++) {
    attributes.set(normals.subarray(v * 3, v * 3 + 3), v * 5);
    attributes.set(uv.subarray(v * 2, v * 2 + 2), v * 5 + 3);
  }
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    indices, positions, 3, attributes, 5, [0.3, 0.3, 0.3, 4, 4], null, triangles * 3, 1, ["Prune", "Permissive"],
  );
  return kept;
}

const doc = await io.read(src);
await doc.transform(weld());
let before = 0;
let after = 0;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    before += prim.getIndices().getCount() / 3;
    const withoutBase = dropBase(prim);
    if (withoutBase) compact(prim, withoutBase);
    compact(prim, reduce(prim, target));
    after += prim.getIndices().getCount() / 3;
  }
}
for (const material of doc.getRoot().listMaterials()) material.setDoubleSided(true);
await doc.transform(
  dedup(),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [COLOR, COLOR], slots: /^(baseColor|emissive)/, quality: 82 }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [MAPS, MAPS], slots: /^(metallicRoughness|occlusion)/, quality: 88 }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [MAPS, MAPS], slots: /^normal/, quality: 95 }),
  // "high": normais dos vértices em 8 bits com o filtro octaédrico (ver `reduce-hero.mjs`).
  meshopt({ encoder: MeshoptEncoder, level: "high" }),
);
mkdirSync(outDir, { recursive: true });
const file = resolve(outDir, `${kind}.glb`);
await io.write(file, doc);
console.log(`${kind}.glb: ${before} → ${after} triângulos, ${(statSync(file).size / 1e6).toFixed(2)} MB`);
