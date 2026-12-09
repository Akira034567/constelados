/**
 * Gera `src/game/data/constellations.gen.ts` a partir dos dados do d3-celestial (BSD-3-Clause,
 * © 2015 Olaf Frohn): traçados das constelações, posição/magnitude/cor das estrelas e nomes próprios.
 *
 * Uso:  node scripts/gen-constellations.mjs <pasta-com-os-json>
 *
 * A pasta precisa ter `constellations.lines.json`, `stars.6.json` e `starnames.json` da versão 0.7.35:
 *   https://cdn.jsdelivr.net/npm/d3-celestial@0.7.35/data/<arquivo>
 *
 * Projeção estereográfica no centro de cada constelação, como vista da Terra: norte para cima e leste à
 * esquerda. As coordenadas saem normalizadas com a proporção real (a maior dimensão mede 1).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("uso: node scripts/gen-constellations.mjs <pasta-com-os-json>");
  process.exit(1);
}
const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"));

/** Herói → código IAU. */
const HEROES = {
  lince: "Lyn",
  flecha: "Sge",
  corvo: "Crv",
  lira: "Lyr",
  cisne: "Cyg",
  cassiopeia: "Cas",
  escorpiao: "Sco",
  orion: "Ori",
};

const lines = read("constellations.lines.json");
const stars = read("stars.6.json").features;
const names = read("starnames.json");

const RAD = Math.PI / 180;
/** Separação angular em graus entre dois pontos [ra, dec] (graus). */
function separation([ra1, d1], [ra2, d2]) {
  const c = Math.sin(d1 * RAD) * Math.sin(d2 * RAD) + Math.cos(d1 * RAD) * Math.cos(d2 * RAD) * Math.cos((ra1 - ra2) * RAD);
  return Math.acos(Math.min(1, Math.max(-1, c))) / RAD;
}

function nearestStar(coord) {
  let best = null;
  let bestSep = Infinity;
  for (const star of stars) {
    const [ra, dec] = star.geometry.coordinates;
    if (Math.abs(dec - coord[1]) > 0.5) continue;
    const sep = separation(coord, [ra, dec]);
    if (sep < bestSep) {
      bestSep = sep;
      best = star;
    }
  }
  if (!best || bestSep > 0.05) throw new Error(`nenhuma estrela a 0,05° de ${coord} (mais perto: ${bestSep.toFixed(3)}°)`);
  return best;
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

const out = {};
for (const [heroId, code] of Object.entries(HEROES)) {
  const feature = lines.features.find((f) => f.id === code);
  if (!feature) throw new Error(`sem traçado para ${code}`);

  // Estrelas únicas (por HIP) e segmentos sem repetição.
  const byHip = new Map();
  const segments = new Set();
  for (const polyline of feature.geometry.coordinates) {
    let prev = null;
    for (const coord of polyline) {
      const star = nearestStar(coord);
      if (!byHip.has(star.id)) byHip.set(star.id, star);
      if (prev !== null && prev !== star.id) {
        const [a, b] = [prev, star.id].sort((x, y) => x - y);
        segments.add(`${a}:${b}`);
      }
      prev = star.id;
    }
  }

  // Centro: média dos vetores unitários.
  const list = [...byHip.values()];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const s of list) {
    const [ra, dec] = s.geometry.coordinates;
    cx += Math.cos(dec * RAD) * Math.cos(ra * RAD);
    cy += Math.cos(dec * RAD) * Math.sin(ra * RAD);
    cz += Math.sin(dec * RAD);
  }
  const ra0 = Math.atan2(cy, cx);
  const dec0 = Math.atan2(cz, Math.hypot(cx, cy));

  const projected = list.map((s) => {
    const ra = s.geometry.coordinates[0] * RAD;
    const dec = s.geometry.coordinates[1] * RAD;
    const cosc = Math.sin(dec0) * Math.sin(dec) + Math.cos(dec0) * Math.cos(dec) * Math.cos(ra - ra0);
    // Estereográfica: conforme (preserva a forma local) e quase sem distorção até ~20° do centro.
    const k = 2 / (1 + cosc);
    const X = k * Math.cos(dec) * Math.sin(ra - ra0);
    const Y = k * (Math.cos(dec0) * Math.sin(dec) - Math.sin(dec0) * Math.cos(dec) * Math.cos(ra - ra0));
    // Visto da Terra: leste (RA maior) à esquerda; y da tela cresce para baixo.
    return { star: s, x: -X, y: -Y };
  });

  const minX = Math.min(...projected.map((p) => p.x));
  const maxX = Math.max(...projected.map((p) => p.x));
  const minY = Math.min(...projected.map((p) => p.y));
  const maxY = Math.max(...projected.map((p) => p.y));
  const span = Math.max(maxX - minX, maxY - minY);

  // Mais brilhante primeiro: os Despertares acendem nessa ordem.
  projected.sort((a, b) => a.star.properties.mag - b.star.properties.mag);
  const index = new Map(projected.map((p, i) => [p.star.id, i]));

  out[heroId] = {
    code,
    width: round((maxX - minX) / span),
    height: round((maxY - minY) / span),
    /** Graus de céu por unidade normalizada (perto do centro). */
    degPerUnit: round((span / RAD) * 1, 3),
    center: { ra: round(((ra0 / RAD) + 360) % 360, 3), dec: round(dec0 / RAD, 3) },
    /** Para projetar outros pontos do céu (polo, grade) no mesmo desenho: ver `project`. */
    projection: { minX: round(minX, 6), minY: round(minY, 6), span: round(span, 6) },
    stars: projected.map((p) => {
      const info = names[String(p.star.id)] ?? {};
      const bv = Number.parseFloat(p.star.properties.bv);
      return {
        x: round((p.x - minX) / span),
        y: round((p.y - minY) / span),
        mag: p.star.properties.mag,
        bv: Number.isFinite(bv) ? bv : 0.6,
        hip: p.star.id,
        name: info.name || undefined,
        desig: info.desig || info.bayer || info.flam || undefined,
        ra: round((p.star.geometry.coordinates[0] + 360) % 360, 4),
        dec: round(p.star.geometry.coordinates[1], 4),
      };
    }),
    lines: [...segments].map((seg) => {
      const [a, b] = seg.split(":").map(Number);
      return [index.get(a), index.get(b)];
    }),
  };
}

const header = `/**
 * GERADO por scripts/gen-constellations.mjs. Não edite à mão.
 *
 * Dados do d3-celestial 0.7.35 (https://github.com/ofrohn/d3-celestial), Copyright (c) 2015, Olaf
 * Frohn. Todos os direitos reservados. Usado sob a licença BSD-3-Clause (texto completo em CREDITS.md).
 *
 * Projeção estereográfica no centro de cada constelação, vista da Terra (norte para cima, leste à esquerda).
 * Coordenadas normalizadas: a maior dimensão mede 1; \`width\` e \`height\` dão a proporção real.
 * Estrelas em ordem de brilho (a mais brilhante primeiro).
 */
import type { Constellation } from "./constellations";

export const CONSTELLATION_DATA: Record<string, Constellation> = ${JSON.stringify(out, null, 2)};
`;

const target = resolve(import.meta.dirname, "../src/game/data/constellations.gen.ts");
writeFileSync(target, header);
for (const [id, c] of Object.entries(out)) {
  console.log(`${id.padEnd(11)} ${c.code}  ${String(c.stars.length).padStart(2)} estrelas  ${String(c.lines.length).padStart(2)} linhas  ${c.width}×${c.height}  ${c.stars.map((s) => s.name ?? s.desig).join(", ")}`);
}
