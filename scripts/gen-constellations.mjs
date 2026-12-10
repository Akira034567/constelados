/**
 * Gera `src/game/data/constellations.gen.ts` a partir dos dados do d3-celestial (BSD-3-Clause,
 * © 2015 Olaf Frohn): traçados das constelações, posição/magnitude/cor das estrelas e nomes próprios.
 * Os ajustes nos traçados e as figuras fora da IAU (constelações perdidas, céu tupi-guarani, objetos do
 * céu) são desenhados à mão em `scripts/constellations-extra.mjs`, sempre sobre estrelas do mesmo catálogo.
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
import { AJUSTES, ESTRELAS_FORA_DO_CATALOGO, FIGURAS } from "./constellations-extra.mjs";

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
  // Os demais da IAU, na ordem do elenco (docs/ELENCO.md).
  aries: "Ari",
  touro: "Tau",
  gemeos: "Gem",
  cancer: "Cnc",
  leao: "Leo",
  virgem: "Vir",
  libra: "Lib",
  sagitario: "Sgr",
  capricornio: "Cap",
  aquario: "Aqr",
  peixes: "Psc",
  cruzeiro_do_sul: "Cru",
  dragao: "Dra",
  aguia: "Aql",
  andromeda: "And",
  baleia: "Cet",
  boieiro: "Boo",
  cao_maior: "CMa",
  cefeu: "Cep",
  centauro: "Cen",
  fenix: "Phe",
  hercules: "Her",
  hidra: "Hya",
  ofiuco: "Oph",
  pegaso: "Peg",
  perseu: "Per",
  ursa_maior: "UMa",
  ursa_menor: "UMi",
  altar: "Ara",
  ave_do_paraiso: "Aps",
  buril: "Cae",
  bussola: "Pyx",
  cabeleira_de_berenice: "Com",
  caes_de_caca: "CVn",
  camaleao: "Cha",
  cao_menor: "CMi",
  cavalo_menor: "Equ",
  cocheiro: "Aur",
  compasso: "Cir",
  coroa_austral: "CrA",
  coroa_boreal: "CrB",
  dourado: "Dor",
  eridano: "Eri",
  escultor: "Scl",
  esquadro: "Nor",
  fornalha: "For",
  girafa: "Cam",
  golfinho: "Del",
  grou: "Gru",
  hidra_macho: "Hyi",
  indio: "Ind",
  lagarto: "Lac",
  leao_menor: "LMi",
  lobo: "Lup",
  maquina_pneumatica: "Ant",
  mesa: "Men",
  microscopio: "Mic",
  oitante: "Oct",
  pavao: "Pav",
  peixe_austral: "PsA",
  peixe_voador: "Vol",
  pintor: "Pic",
  popa: "Pup",
  quilha: "Car",
  relogio: "Hor",
  reticulo: "Ret",
  // A Serpente é a única partida em duas no d3 (Cabeça e Cauda, dois traçados "Ser"): entram as duas.
  serpente: "Ser",
  sextante: "Sex",
  telescopio: "Tel",
  triangulo_austral: "TrA",
  tucano: "Tuc",
  unicornio: "Mon",
  vela: "Vel",
  escudo: "Sct",
  lebre: "Lep",
  mosca: "Mus",
  pomba: "Col",
  raposa: "Vul",
  taca: "Crt",
  triangulo: "Tri",
};

const lines = read("constellations.lines.json");
const stars = read("stars.6.json").features;
for (const s of ESTRELAS_FORA_DO_CATALOGO) {
  stars.push({ type: "Feature", id: s.hip, properties: { mag: s.mag, bv: s.bv }, geometry: { type: "Point", coordinates: [s.ra, s.dec] } });
}
const names = read("starnames.json");
const starById = new Map(stars.map((s) => [s.id, s]));

const RAD = Math.PI / 180;
/** Separação angular em graus entre dois pontos [ra, dec] (graus). */
function separation([ra1, d1], [ra2, d2]) {
  const c = Math.sin(d1 * RAD) * Math.sin(d2 * RAD) + Math.cos(d1 * RAD) * Math.cos(d2 * RAD) * Math.cos((ra1 - ra2) * RAD);
  return Math.acos(Math.min(1, Math.max(-1, c))) / RAD;
}

/** Componentes de uma estrela dupla mais próximas que isso (graus) contam como um ponto só do traçado. */
const DUPLA = 0.01;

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
  // Numa dupla cerrada, o traçado aponta para a componente mais brilhante (Cor Caroli, não α1 CVn).
  let brightest = best;
  for (const star of stars) {
    if (star.properties.mag >= brightest.properties.mag) continue;
    if (separation(best.geometry.coordinates, star.geometry.coordinates) < DUPLA) brightest = star;
  }
  return brightest;
}

/** Designação legível: o d3 traz uma ou outra quebrada ("undefined3"). */
const clean = (v) => (v && !v.includes("undefined") ? v : undefined);

/**
 * Resolve uma estrela de `constellations-extra.mjs`: HIP (número), "#ponto" sintético, "Cód desig" ou nome
 * próprio. Só aceita uma resposta: nome ou designação ambíguos dão erro.
 */
function resolveStar(ref, points) {
  if (typeof ref === "number") {
    const star = starById.get(ref);
    if (!star) throw new Error(`HIP ${ref} não está no catálogo`);
    return star;
  }
  if (ref.startsWith("#")) {
    const p = points?.[ref.slice(1)];
    if (!p) throw new Error(`ponto ${ref} não declarado`);
    return { type: "Feature", id: p.hip, properties: { mag: p.mag, bv: String(p.bv) }, geometry: { type: "Point", coordinates: [p.ra, p.dec] }, info: p };
  }
  const m = /^([A-Z][A-Za-z]{2}) (.+)$/.exec(ref);
  const matches = (exact) =>
    stars.filter((s) => {
      const info = names[String(s.id)];
      if (!info) return false;
      if (!m) return info.name === ref;
      if (info.c !== m[1]) return false;
      return exact ? info.desig === m[2] : info.desig === m[2] || info.bayer === m[2] || info.flam === m[2];
    });
  let found = matches(true);
  if (m && found.length !== 1) found = matches(false);
  if (found.length !== 1) throw new Error(`"${ref}": ${found.length} estrelas no catálogo`);
  return found[0];
}

/**
 * Junta os traçados do d3-celestial de `codes`, aplica os ajustes e acrescenta o `desenho`. Devolve as
 * estrelas únicas (por HIP, na ordem em que aparecem) e os segmentos sem repetição.
 */
function assemble(codes, { tira = [], corta = [], poe = [] } = {}, points = {}) {
  const byHip = new Map();
  const segments = new Set();
  const key = (a, b) => {
    const [x, y] = [a, b].sort((p, q) => p - q);
    return `${x}:${y}`;
  };
  for (const code of codes) {
    const features = lines.features.filter((f) => f.id === code);
    if (!features.length) throw new Error(`sem traçado para ${code}`);
    for (const feature of features) {
      for (const polyline of feature.geometry.coordinates) {
        let prev = null;
        for (const coord of polyline) {
          const star = nearestStar(coord);
          if (!byHip.has(star.id)) byHip.set(star.id, star);
          if (prev !== null && prev !== star.id) segments.add(key(prev, star.id));
          prev = star.id;
        }
      }
    }
  }
  for (const [a, b] of tira) {
    const k = key(resolveStar(a, points).id, resolveStar(b, points).id);
    if (!segments.delete(k)) throw new Error(`${codes} não tem a linha ${a}–${b}`);
  }
  for (const ref of corta) {
    const id = resolveStar(ref, points).id;
    if (!byHip.delete(id)) throw new Error(`${codes} não tem ${ref}`);
    for (const k of [...segments]) if (k.split(":").map(Number).includes(id)) segments.delete(k);
  }
  for (const polyline of poe) {
    let prev = null;
    for (const ref of polyline) {
      const star = resolveStar(ref, points);
      if (!byHip.has(star.id)) byHip.set(star.id, star);
      if (prev !== null && prev !== star.id) segments.add(key(prev, star.id));
      prev = star.id;
    }
  }
  return { list: [...byHip.values()], segments: [...segments].map((s) => s.split(":").map(Number)) };
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** Projeção estereográfica em (ra0, dec0), em radianos; x cresce para oeste e y para o sul, como na tela. */
function project(star, ra0, dec0) {
  const ra = star.geometry.coordinates[0] * RAD;
  const dec = star.geometry.coordinates[1] * RAD;
  const cosc = Math.sin(dec0) * Math.sin(dec) + Math.cos(dec0) * Math.cos(dec) * Math.cos(ra - ra0);
  // Estereográfica: conforme (preserva a forma local) e quase sem distorção até ~20° do centro.
  const k = 2 / (1 + cosc);
  const X = k * Math.cos(dec) * Math.sin(ra - ra0);
  const Y = k * (Math.cos(dec0) * Math.sin(dec) - Math.sin(dec0) * Math.cos(dec) * Math.cos(ra - ra0));
  // Visto da Terra: leste (RA maior) à esquerda; y da tela cresce para baixo.
  return { star, x: -X, y: -Y };
}

/** Centro: média dos vetores unitários. */
function meanCenter(list) {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const s of list) {
    const [ra, dec] = s.geometry.coordinates;
    cx += Math.cos(dec * RAD) * Math.cos(ra * RAD);
    cy += Math.cos(dec * RAD) * Math.sin(ra * RAD);
    cz += Math.sin(dec * RAD);
  }
  return [Math.atan2(cy, cx), Math.atan2(cz, Math.hypot(cx, cy))];
}

/** Razões entre o comprimento projetado (escala do centro) e o real, linha a linha. */
function ratios(list, segments, ra0, dec0) {
  const byId = new Map(list.map((s) => [s.id, project(s, ra0, dec0)]));
  return segments.map(([a, b]) => {
    const pa = byId.get(a);
    const pb = byId.get(b);
    return Math.hypot(pa.x - pb.x, pa.y - pb.y) / (separation(pa.star.geometry.coordinates, pb.star.geometry.coordinates) * RAD);
  });
}

/** Meia-amplitude relativa das razões: o erro que sobra com a melhor escala única. */
function spread(rs) {
  const lo = Math.min(...rs);
  const hi = Math.max(...rs);
  return (hi - lo) / (hi + lo);
}

/**
 * Para as figuras grandes: o centro (em graus, com 3 casas, como sai no arquivo) que minimiza a variação de
 * escala entre as linhas. Busca em padrão a partir do centro médio, de 8° até 0,001°.
 */
function bestCenter(list, segments) {
  const [r0, d0] = meanCenter(list);
  let ra = r0 / RAD;
  let dec = d0 / RAD;
  const cost = (r, d) => spread(ratios(list, segments, r * RAD, d * RAD));
  let best = cost(ra, dec);
  for (let step = 8; step >= 0.001; ) {
    let moved = false;
    for (const [dr, dd] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const r = ra + (dr * step) / Math.max(0.2, Math.cos(dec * RAD));
      const d = Math.max(-89.9, Math.min(89.9, dec + dd * step));
      const c = cost(r, d);
      if (c < best) {
        best = c;
        ra = r;
        dec = d;
        moved = true;
      }
    }
    if (!moved) step /= 2;
  }
  return [round((ra + 360) % 360, 3) * RAD, round(dec, 3) * RAD];
}

/** Monta a constelação normalizada; `scale` divide a escala do centro (1 = a do centro). */
function build(code, list, segments, ra0, dec0, scale) {
  const projected = list.map((s) => project(s, ra0, dec0));
  const minX = Math.min(...projected.map((p) => p.x));
  const maxX = Math.max(...projected.map((p) => p.x));
  const minY = Math.min(...projected.map((p) => p.y));
  const maxY = Math.max(...projected.map((p) => p.y));
  const span = Math.max(maxX - minX, maxY - minY);

  // Mais brilhante primeiro: os Despertares acendem nessa ordem.
  projected.sort((a, b) => a.star.properties.mag - b.star.properties.mag);
  const index = new Map(projected.map((p, i) => [p.star.id, i]));

  return {
    code,
    width: round((maxX - minX) / span),
    height: round((maxY - minY) / span),
    /** Graus de céu por unidade normalizada: a escala do centro; nas figuras grandes, a que melhor serve às linhas. */
    degPerUnit: round(span / RAD / scale, 3),
    center: { ra: round(((ra0 / RAD) + 360) % 360, 3), dec: round(dec0 / RAD, 3) },
    /** Para projetar outros pontos do céu (polo, grade) no mesmo desenho: ver `project`. */
    projection: { minX: round(minX, 6), minY: round(minY, 6), span: round(span, 6) },
    stars: projected.map((p) => {
      const info = names[String(p.star.id)] ?? p.star.info ?? {};
      const bv = Number.parseFloat(p.star.properties.bv);
      return {
        x: round((p.x - minX) / span),
        y: round((p.y - minY) / span),
        mag: p.star.properties.mag,
        bv: Number.isFinite(bv) ? bv : 0.6,
        hip: p.star.id,
        name: info.name || undefined,
        desig: clean(info.desig) || clean(info.bayer) || clean(info.flam) || undefined,
        ra: round((p.star.geometry.coordinates[0] + 360) % 360, 4),
        dec: round(p.star.geometry.coordinates[1], 4),
      };
    }),
    lines: segments.map(([a, b]) => [index.get(a), index.get(b)]),
  };
}

/** Separação real (graus) entre duas estrelas já arredondadas, como no teste. */
function trueSeparation(a, b) {
  const c = Math.sin(a.dec * RAD) * Math.sin(b.dec * RAD) + Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.cos((a.ra - b.ra) * RAD);
  return Math.acos(Math.min(1, c)) / RAD;
}

/** O pior erro relativo de comprimento entre as linhas desenhadas, medido no arquivo como o teste mede. */
function lineError(c) {
  let worst = 0;
  for (const [a, b] of c.lines) {
    const real = trueSeparation(c.stars[a], c.stars[b]);
    const drawn = Math.hypot(c.stars[a].x - c.stars[b].x, c.stars[a].y - c.stars[b].y) * c.degPerUnit;
    worst = Math.max(worst, Math.abs(drawn - real) / real);
  }
  return worst;
}

/**
 * O teste aceita 3% de erro nas distâncias; a folga cobre o arredondamento do arquivo. Acima disso, a figura
 * troca o centro médio e a escala do centro pelos refinados (`bestCenter`).
 */
const LIMIT = 0.028;

/** As mesmas garantias de `constellations.test.ts`, conferidas sobre o que vai para o arquivo. */
function problems(c) {
  const out = [];
  if (Math.abs(Math.max(c.width, c.height) - 1) >= 0.0005) out.push("maior dimensão ≠ 1");
  for (const [a, b] of c.lines) if (!c.stars[a] || !c.stars[b]) out.push(`linha ${a}-${b} inválida`);
  for (const s of c.stars) {
    if (s.x < 0 || s.x > c.width + 1e-6 || s.y < 0 || s.y > c.height + 1e-6) out.push(`HIP ${s.hip} fora da caixa`);
    // Mesma conta de `project` em constellations.ts, com os valores arredondados do arquivo.
    const a = s.ra * RAD - c.center.ra * RAD;
    const d0 = c.center.dec * RAD;
    const d = s.dec * RAD;
    const k = 2 / (1 + Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(a));
    const px = (-k * Math.cos(d) * Math.sin(a) - c.projection.minX) / c.projection.span;
    const py = (-k * (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(a)) - c.projection.minY) / c.projection.span;
    if (Math.abs(px - s.x) >= 0.0004 || Math.abs(py - s.y) >= 0.0004) out.push(`HIP ${s.hip} não reprojeta`);
  }
  for (let i = 1; i < c.stars.length; i++) if (c.stars[i].mag < c.stars[i - 1].mag) out.push("fora da ordem de brilho");
  if (lineError(c) >= LIMIT) out.push(`linha com ${(lineError(c) * 100).toFixed(1)}% de erro`);
  return out;
}

const figures = [
  ...Object.entries(HEROES).map(([id, code]) => [id, { code, base: [code], ajuste: AJUSTES[code] }]),
  ...Object.entries(FIGURAS).map(([id, f]) => [id, { code: f.code, base: f.base ?? [], ajuste: { poe: f.desenho ?? [] }, pontos: f.pontos }]),
];

const out = {};
const refined = new Set();
for (const [heroId, { code, base, ajuste, pontos }] of figures) {
  const { list, segments } = assemble(base, ajuste, pontos);
  const [ra0, dec0] = meanCenter(list);
  let c = build(code, list, segments, ra0, dec0, 1);
  if (problems(c).length) {
    // Figura grande demais para a escala do centro: centro e escala que equilibram as linhas.
    const [ra1, dec1] = bestCenter(list, segments);
    const rs = ratios(list, segments, ra1, dec1);
    c = build(code, list, segments, ra1, dec1, (Math.min(...rs) + Math.max(...rs)) / 2);
    refined.add(heroId);
    const p = problems(c);
    if (p.length) throw new Error(`${heroId}: ${p.join("; ")}`);
  }
  out[heroId] = c;
}

const header = `/**
 * GERADO por scripts/gen-constellations.mjs. Não edite à mão.
 *
 * Dados do d3-celestial 0.7.35 (https://github.com/ofrohn/d3-celestial), Copyright (c) 2015, Olaf
 * Frohn. Todos os direitos reservados. Usado sob a licença BSD-3-Clause (texto completo em CREDITS.md).
 * Os ajustes nos traçados e as figuras fora da IAU são desenho nosso, sobre as estrelas do mesmo catálogo
 * (scripts/constellations-extra.mjs).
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
  const err = `${(lineError(c) * 100).toFixed(1)}%${refined.has(id) ? "*" : " "}`;
  console.log(
    `${id.padEnd(22)} ${c.code.padEnd(4)} ${String(c.stars.length).padStart(2)} estrelas  ${String(c.lines.length).padStart(2)} linhas  ${err.padStart(5)}  ${c.width}×${c.height}  ${c.stars.map((s) => s.name ?? s.desig ?? `HIP ${s.hip}`).join(", ")}`,
  );
}
console.log(`${Object.keys(out).length} figuras; * = centro e escala refinados (figura grande)`);
