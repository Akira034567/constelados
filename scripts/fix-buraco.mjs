/**
 * Conserta o Buraco Negro depois de `reduce-enemy.mjs`. O Meshy fez a esfera prateada e o anel roxo;
 * este script separa a peça em três partes, cada uma com seu material:
 *
 * - esfera: preta e sem luz (`KHR_materials_unlit`), um buraco no céu, como a figura de código;
 * - anel: a mesma textura com o roxo girado para laranja, e acesa;
 * - cristais: como vieram.
 *
 *   node scripts/reduce-enemy.mjs <modelo.glb> buraco
 *   node scripts/fix-buraco.mjs [public/models/enemies/buraco.glb]
 *
 * Como separa: a esfera são os triângulos a um raio fixo do centro dela (achado pelos vértices de
 * textura cinza); o anel é a maior peça conectada que cai numa faixa em volta do plano em que ele
 * está (achado por busca de direções), e só os triângulos dessa peça que ficam dentro da faixa. Feito
 * para este modelo: se o Buraco Negro for gerado de novo, confira o resultado.
 */
import { resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const file = resolve(process.argv[2] ?? resolve(import.meta.dirname, "../public/models/enemies/buraco.glb"));
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(file);
const mesh = doc.getRoot().listMeshes()[0];
if (mesh.listPrimitives().length !== 1) throw new Error("esperava uma peça só (saída de reduce-enemy.mjs); já foi consertado?");
const prim = mesh.listPrimitives()[0];
const base = prim.getMaterial();
const idx = prim.getIndices().getArray();
const pos = prim.getAttribute("POSITION");
const uv = prim.getAttribute("TEXCOORD_0");
const T = idx.length / 3;
const el = [];
const v = Array.from({ length: pos.getCount() }, (_, i) => pos.getElement(i, el).slice());

// Centro e raio da esfera: os vértices em textura cinza (pouca saturação) são os dela.
const baseTex = base.getBaseColorTexture();
const { data, info } = await sharp(Buffer.from(baseTex.getImage())).raw().toBuffer({ resolveWithObject: true });
const greyVerts = v.filter((_, i) => {
  const [s, t] = uv.getElement(i, el);
  const x = Math.min(info.width - 1, Math.max(0, Math.floor(s * info.width)));
  const y = Math.min(info.height - 1, Math.max(0, Math.floor(t * info.height)));
  const o = (y * info.width + x) * info.channels;
  const max = Math.max(data[o], data[o + 1], data[o + 2]);
  const min = Math.min(data[o], data[o + 1], data[o + 2]);
  return max > 0 && (max - min) / max < 0.18;
});
const c = [0, 1, 2].map((k) => greyVerts.reduce((sum, a) => sum + a[k], 0) / greyVerts.length);
const rel = v.map((a) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]]);
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const greyDist = greyVerts.map((a) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2])).sort((a, b) => a - b);
const R = greyDist[Math.floor(greyDist.length / 2)];

// Plano do anel: a direção que deixa mais vértices (fora da esfera) rentes ao plano pelo centro.
let n = [0, 1, 0];
let best = -1;
for (let i = 0; i < 4000; i++) {
  const y = 1 - (i + 0.5) / 4000;
  const r = Math.sqrt(1 - y * y);
  const phi = i * 2.399963;
  const d = [Math.cos(phi) * r, y, Math.sin(phi) * r];
  let score = 0;
  for (const a of rel) {
    const l = len(a);
    if (l > R * 1.15 && l < 1.6 && Math.abs(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) < 0.035) score++;
  }
  if (score > best) [best, n] = [score, d];
}
const height = (a) => a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
const inPlane = (a) => Math.sqrt(Math.max(0, len(a) ** 2 - height(a) ** 2));

const SPHERE = 0;
const RING = 1;
const CRYSTAL = 2;
const kind = (t) => {
  const tri = [0, 1, 2].map((k) => rel[idx[3 * t + k]]);
  if (tri.every((a) => Math.abs(len(a) - R) < R * 0.2)) return SPHERE;
  if (tri.every((a) => Math.abs(height(a)) < 0.14 && inPlane(a) > 0.5 && inPlane(a) < 1.12)) return RING;
  return CRYSTAL;
};
const kinds = Array.from({ length: T }, (_, t) => kind(t));

// Peças conectadas, com os vértices soldados por posição (as costuras de UV os duplicam).
const weld = new Map();
const rep = v.map((a) => {
  const key = a.map((x) => Math.round(x * 400)).join(",");
  if (!weld.has(key)) weld.set(key, weld.size);
  return weld.get(key);
});
const parent = Array.from({ length: weld.size }, (_, i) => i);
const find = (x) => {
  while (parent[x] !== x) x = parent[x] = parent[parent[x]];
  return x;
};
for (let t = 0; t < T; t++) {
  const [a, b, d] = [0, 1, 2].map((k) => find(rep[idx[3 * t + k]]));
  parent[a] = b;
  parent[find(b)] = find(d);
}
const piece = Array.from({ length: T }, (_, t) => find(rep[idx[3 * t]]));
const ringVotes = new Map();
piece.forEach((p, t) => kinds[t] === RING && ringVotes.set(p, (ringVotes.get(p) ?? 0) + 1));
const ringPiece = [...ringVotes].sort((a, b) => b[1] - a[1])[0][0];
const sphereVotes = new Map();
piece.forEach((p, t) => sphereVotes.set(p, (sphereVotes.get(p) ?? 0) + (kinds[t] === SPHERE ? 1 : -1)));
const classes = kinds.map((k, t) => {
  if (piece[t] === ringPiece) return k;
  return k === SPHERE && sphereVotes.get(piece[t]) > 0 ? SPHERE : CRYSTAL;
});

const orange = await sharp(Buffer.from(baseTex.getImage())).modulate({ hue: 100, saturation: 1.25, brightness: 1.15 }).webp({ quality: 90 }).toBuffer();
const ringTex = doc.createTexture("buraco_anel").setImage(new Uint8Array(orange)).setMimeType("image/webp");
const ringMat = base.clone().setName("anel").setBaseColorTexture(ringTex).setEmissiveTexture(ringTex).setEmissiveFactor([0.9, 0.9, 0.9]).setMetallicFactor(0).setMetallicRoughnessTexture(null);
const unlit = doc.createExtension(KHRMaterialsUnlit);
const sphereMat = doc
  .createMaterial("horizonte")
  .setBaseColorFactor([0.008, 0.004, 0.03, 1])
  .setMetallicFactor(0)
  .setRoughnessFactor(1)
  .setDoubleSided(true)
  .setExtension("KHR_materials_unlit", unlit.createUnlit());

const lists = [[], [], []];
classes.forEach((k, t) => lists[k].push(idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]));
const materials = [sphereMat, ringMat, base];
const buffer = doc.getRoot().listBuffers()[0];
const Indices = idx.constructor;
lists.forEach((list, k) => {
  if (!list.length) return;
  const part = prim.clone().setMaterial(materials[k]);
  part.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Indices(list)).setBuffer(buffer));
  mesh.addPrimitive(part);
});
mesh.removePrimitive(prim);
prim.getIndices().dispose();
prim.dispose();
await io.write(file, doc);
console.log(`${file}: esfera ${lists[0].length / 3}, anel ${lists[1].length / 3}, cristais ${lists[2].length / 3} triângulos`);
