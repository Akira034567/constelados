/**
 * Pinta a arte de cada Nebulosa (`public/nebulae/<id>.webp`), em retrato 2:3.
 *
 *   node scripts/render-nebulae.mjs                 # todas
 *   node scripts/render-nebulae.mjs lagoa carina    # só algumas
 *   node scripts/render-nebulae.mjs --out pasta     # em outra pasta, em PNG (para comparar)
 *
 * Cada uma é um shader 2D próprio, com a forma que a nebulosa de verdade tem: a lagoa rosa com a
 * faixa escura, o resto de supernova com filamentos, os Pilares da Criação, a cabeça de cavalo
 * recortada contra o vermelho e o V escuro de Carina. Nada de foto: tudo sai daqui.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const preview = outFlag >= 0 ? resolve(args[outFlag + 1]) : null;
const only = args.filter((a, i) => !a.startsWith("--") && i !== outFlag + 1);
const out = preview ?? resolve(root, "public/nebulae");
mkdirSync(out, { recursive: true });

/** Ordem igual à de `src/game/data/nebulae.ts`; `kind` escolhe a forma no shader. */
const NEBULAE = [
  { id: "lagoa", kind: 0, seed: 3.1 },
  { id: "caranguejo", kind: 1, seed: 7.4 },
  { id: "aguia", kind: 2, seed: 11.2 },
  { id: "cabeca-de-cavalo", kind: 3, seed: 5.6 },
  { id: "carina", kind: 4, seed: 9.9 },
].filter((n) => !only.length || only.includes(n.id));

/** Pinta em 1080×1620 e reduz para 720×1080: as estrelinhas ficam nítidas sem serrilhado. */
const W = 1080;
const H = 1620;

const FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 res;
uniform int kind;
uniform float seed;

vec3 hash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

float gnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(hash3(i + vec3(0, 0, 0)), f - vec3(0, 0, 0));
  float n100 = dot(hash3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
  float n010 = dot(hash3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
  float n110 = dot(hash3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
  float n001 = dot(hash3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
  float n101 = dot(hash3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
  float n011 = dot(hash3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
  float n111 = dot(hash3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
const mat3 ROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 7; i++) {
    sum += amp * gnoise(p);
    p = ROT * p * 2.03 + 0.17;
    amp *= 0.5;
  }
  return clamp(sum * 1.55 + 0.5, 0.0, 1.0);
}
float ridged(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 6; i++) {
    float n = 1.0 - abs(gnoise(p) * 2.0);
    sum += amp * n * n;
    p = ROT * p * 2.1 + 0.31;
    amp *= 0.5;
  }
  return sum;
}

mat2 rot(float a) { float c = cos(a); float s = sin(a); return mat2(c, -s, s, c); }
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
/** Coluna que afina da base (ra) ao topo (rb). */
float sdTaper(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * t) - mix(ra, rb, t);
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

/** Estrela brilhante com as quatro pontas de difração (como nas fotos de telescópio). */
vec3 bigStar(vec2 p, vec2 pos, float s, vec3 tint, float spikes) {
  vec2 d = p - pos;
  float r2 = dot(d, d);
  float core = exp(-r2 / (s * s));
  float halo = exp(-sqrt(r2) / (s * 5.0)) * 0.22;
  float sx = exp(-abs(d.y) / (s * 0.2)) * exp(-abs(d.x) / (s * 7.0 * spikes));
  float sy = exp(-abs(d.x) / (s * 0.2)) * exp(-abs(d.y) / (s * 7.0 * spikes));
  return tint * (core * 1.8 + halo + (sx + sy) * 0.45 * spikes);
}

/** Poeira de estrelas: uma por célula, a maioria fraca. */
vec3 starDust(vec2 p, float cells, float threshold, float off) {
  vec2 g = p * cells + off;
  vec2 id = floor(g);
  float h = hash1(id + off * 1.3);
  if (h < threshold) return vec3(0.0);
  vec2 o = 0.2 + 0.6 * hash2(id + off);
  float r = length(fract(g) - o) / cells;
  float mag = pow(hash1(id * 1.7 + off), 4.0);
  float s = 0.0007 + mag * 0.0014;
  vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.7), hash1(id * 2.3 + off));
  return tint * exp(-r * r / (s * s)) * (0.35 + 0.9 * mag);
}

vec3 field(vec2 p, float density) {
  return (starDust(p, 150.0, 1.0 - 0.06 * density, seed) + starDust(p, 290.0, 1.0 - 0.09 * density, seed + 5.0) * 0.6);
}

/** Algumas estrelas grandes, espalhadas pela semente. */
vec3 brightStars(vec2 p, float aspect, int count, float scale) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    if (i >= count) break;
    vec2 h = hash2(vec2(float(i) * 3.7, seed * 11.0));
    vec2 pos = (h - 0.5) * vec2(aspect, 1.0) * 0.96;
    float m = hash1(vec2(float(i), seed + 2.0));
    vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.88, 0.72), hash1(vec2(seed, float(i))));
    acc += bigStar(p, pos, (0.0012 + pow(m, 3.0) * 0.0026) * scale, tint, 0.5 + m);
  }
  return acc;
}

void main() {
  vec2 uv = gl_FragCoord.xy / res;
  float aspect = res.x / res.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Campos de ruído comuns: nuvem com domínio torcido, filamentos e um ruído de "matiz".
  vec3 q = vec3(p * 2.4, seed);
  vec3 w = vec3(fbm(q + vec3(1.3, 4.1, 2.7)), fbm(q + vec3(7.7, 0.3, 5.1)), 0.0) - 0.5;
  float cloud = fbm(vec3(p * 3.2, seed + 1.0) + w * 1.8);
  float fine = fbm(vec3(p * 9.0, seed + 2.0) + w * 2.5);
  float wisp = ridged(vec3(p * 4.5, seed + 3.0) + w * 2.2);
  float hue = fbm(vec3(p * 1.6, seed + 4.0) + w);

  vec3 col = vec3(0.0);

  if (kind == 0) {
    // M8, Lagoa: nuvem rosa larga, uma faixa escura atravessada e a "Ampulheta" brilhando no meio.
    col = mix(vec3(0.03, 0.01, 0.05), vec3(0.08, 0.02, 0.07), uv.y);
    col += field(p, 1.0);
    vec2 c = rot(0.25) * (p - vec2(0.0, 0.02));
    float blob = exp(-pow(length(c / vec2(0.42, 0.26)), 2.0));
    float dens = blob * (0.25 + 1.0 * smoothstep(0.3, 0.85, cloud)) + 0.7 * pow(wisp, 3.0) * blob;
    vec3 gas = mix(vec3(0.55, 0.08, 0.32), vec3(1.0, 0.36, 0.6), smoothstep(0.3, 0.8, hue));
    gas = mix(gas, vec3(0.45, 0.55, 1.0), smoothstep(0.62, 0.85, fine) * 0.25);
    col += gas * dens * 1.25 + mix(gas, vec3(1.0), 0.5) * pow(dens, 3.0) * 0.9;
    float d = sdSegment(p, vec2(-0.4, 0.17), vec2(0.4, -0.07)) + (fine - 0.5) * 0.07 + (cloud - 0.5) * 0.04;
    float lane = exp(-pow(d / 0.032, 2.0));
    col *= 1.0 - 0.78 * lane;
    vec2 hg = p - vec2(0.07, 0.03);
    col += vec3(1.0, 0.93, 0.86) * exp(-dot(hg, hg) / 0.0005) * 1.3 + vec3(1.0, 0.55, 0.7) * exp(-dot(hg, hg) / 0.005) * 0.45;
    col += brightStars(p, aspect, 12, 1.0);
    // O aglomerado azul do lado esquerdo.
    for (int i = 0; i < 9; i++) {
      vec2 h = hash2(vec2(float(i) * 5.1, 1.7));
      col += bigStar(p, vec2(-0.17, 0.0) + (h - 0.5) * vec2(0.12, 0.1), 0.0016 + 0.0016 * h.x, vec3(0.7, 0.82, 1.0), 0.6 + h.y);
    }
  } else if (kind == 1) {
    // M1, Caranguejo: resto de supernova, uma elipse de filamentos laranja sobre um brilho azul, e o pulsar no meio.
    col = mix(vec3(0.01, 0.015, 0.04), vec3(0.02, 0.03, 0.07), uv.y);
    col += field(p, 1.0);
    vec2 c = rot(-0.45) * p;
    float r = length(c / vec2(0.29, 0.2));
    r += (cloud - 0.5) * 0.5;
    float m = smoothstep(1.05, 0.5, r);
    col += vec3(0.3, 0.55, 1.0) * exp(-r * r * 2.0) * 0.6 * (0.55 + 0.7 * fine);
    float fil = pow(ridged(vec3(c * 7.5, seed + 5.0) + w * 1.6), 3.0) * m;
    vec3 fcol = mix(vec3(1.0, 0.3, 0.14), vec3(1.0, 0.75, 0.32), smoothstep(0.3, 0.8, hue));
    fcol = mix(fcol, vec3(0.6, 1.0, 0.55), smoothstep(0.68, 0.9, fine) * 0.45);
    col += fcol * fil * 1.9;
    col += fcol * exp(-pow((r - 0.95) / 0.12, 2.0)) * 0.12 * (0.5 + cloud);
    col += brightStars(p, aspect, 10, 1.0);
    col += bigStar(p, vec2(0.0, 0.0), 0.0032, vec3(0.85, 0.92, 1.0), 1.4);
  } else if (kind == 2) {
    // M16, Águia: os Pilares da Criação, colunas escuras com a borda acesa contra o gás verde-dourado.
    col = mix(vec3(0.01, 0.03, 0.04), vec3(0.03, 0.06, 0.06), uv.y);
    col += field(p, 0.7);
    float dens = (0.08 + 0.95 * smoothstep(0.35, 0.9, cloud)) * (0.5 + 0.7 * smoothstep(-0.5, 0.6, p.y + p.x * 0.6));
    vec3 gas = mix(vec3(0.05, 0.42, 0.44), vec3(0.3, 0.6, 0.45), smoothstep(0.3, 0.8, hue));
    gas = mix(gas, vec3(1.0, 0.62, 0.28), smoothstep(0.55, 0.85, cloud) * smoothstep(0.3, -0.3, p.y) * 0.7);
    col += gas * dens * 0.95 + mix(gas, vec3(1.0), 0.35) * pow(wisp, 3.0) * 0.45;
    // Três pilares, largos na base e com a cabeça irregular; a luz vem de cima, à direita.
    vec2 pp = p + vec2((fbm(vec3(p.y * 5.0, p.x * 2.0, seed + 6.0)) - 0.5) * 0.08, 0.0);
    float jitter = (fbm(vec3(p * 7.0, seed + 6.5)) - 0.5) * 0.07 + (ridged(vec3(p * 16.0, seed + 7.0)) - 0.45) * 0.02;
    float sd = smin(sdTaper(pp, vec2(-0.2, -0.62), vec2(-0.08, 0.1), 0.11, 0.05), length(pp - vec2(-0.06, 0.13)) - 0.065, 0.05);
    sd = smin(sd, smin(sdTaper(pp, vec2(0.05, -0.62), vec2(0.08, -0.05), 0.085, 0.04), length(pp - vec2(0.088, -0.06)) - 0.045, 0.07), 0.03);
    sd = smin(sd, smin(sdTaper(pp, vec2(0.24, -0.62), vec2(0.19, -0.25), 0.07, 0.03), length(pp - vec2(0.18, -0.25)) - 0.036, 0.03), 0.03);
    sd += jitter;
    // Normal pelo ruído também: a borda acesa segue os calombos.
    vec2 n = normalize(vec2(dFdx(sd), dFdy(sd)) + 1e-6);
    float facing = clamp(dot(n, normalize(vec2(0.45, 0.9))), 0.0, 1.0);
    float inside = smoothstep(0.003, -0.008, sd);
    float depth = smoothstep(0.0, -0.07, sd);
    vec3 pillar = mix(vec3(0.22, 0.12, 0.07), vec3(0.035, 0.02, 0.015), depth) * (0.55 + 0.8 * fine);
    col = mix(col, pillar, inside * 0.96);
    float rimIn = smoothstep(-0.025, 0.0, sd) * inside;
    col += vec3(1.0, 0.78, 0.48) * rimIn * pow(facing, 1.3) * 1.25;
    col += vec3(1.0, 0.7, 0.4) * exp(-max(sd, 0.0) / 0.018) * (1.0 - inside) * facing * 0.4;
    col += brightStars(p, aspect, 9, 0.9) * (1.0 - inside * 0.9);
  } else if (kind == 3) {
    // B33, Cabeça de Cavalo: o vermelho com estrias em cima e a nuvem escura subindo, com a cabeça virada para a esquerda.
    col = vec3(0.04, 0.01, 0.02);
    col += field(p, 0.8);
    float streak = fbm(vec3(p.x * 1.8, p.y * 7.0, seed + 7.0) + w * 0.8);
    float dens = (0.3 + 0.95 * smoothstep(0.25, 0.8, streak * 0.6 + cloud * 0.5)) * smoothstep(-0.4, 0.3, p.y);
    vec3 gas = mix(vec3(0.5, 0.04, 0.1), vec3(1.0, 0.3, 0.34), smoothstep(0.3, 0.8, hue));
    col += gas * dens * 1.1 + vec3(1.0, 0.6, 0.6) * pow(dens * cloud, 3.0) * 0.5;
    col += brightStars(p, aspect, 8, 0.9);
    col += bigStar(p, vec2(0.13, 0.36), 0.0045, vec3(0.85, 0.9, 1.0), 1.5);
    // Silhueta de cavalo de xadrez: pescoço grosso saindo da nuvem, cabeça grande, focinho para baixo
    // e à esquerda, a crina curvando para a direita.
    float edgeY = -0.08 + (fbm(vec3(p.x * 3.0, 0.0, seed + 8.0)) - 0.5) * 0.08;
    float ground = p.y - edgeY;
    float neck = sdTaper(p, vec2(0.07, -0.12), vec2(0.05, 0.04), 0.085, 0.05);
    float head = (length(rot(0.35) * (p - vec2(0.025, 0.085)) / vec2(0.07, 0.052)) - 1.0) * 0.05;
    float snout = sdTaper(p, vec2(-0.005, 0.075), vec2(-0.075, 0.025), 0.042, 0.03);
    float mane = smin(length(p - vec2(0.075, 0.11)) - 0.045, length(p - vec2(0.105, 0.065)) - 0.03, 0.03);
    float ear = sdTaper(p, vec2(0.045, 0.12), vec2(0.06, 0.162), 0.016, 0.006);
    float horse = smin(smin(neck, head, 0.035), smin(smin(snout, mane, 0.03), ear, 0.012), 0.03);
    float sd = smin(ground, horse, 0.045) + (fbm(vec3(p * 16.0, seed + 9.0)) - 0.5) * 0.02 + (fbm(vec3(p * 40.0, seed + 9.5)) - 0.5) * 0.008;
    float dark = smoothstep(0.005, -0.012, sd);
    // A frente de ionização: a borda da nuvem escura brilha, mais no alto.
    col += vec3(1.0, 0.5, 0.55) * exp(-abs(sd) / 0.016) * smoothstep(-0.3, 0.1, p.y) * 0.55;
    col = mix(col, vec3(0.025, 0.012, 0.016) + vec3(0.07, 0.035, 0.04) * fine * fine, dark * 0.96);
    vec2 rn = p - vec2(-0.17, -0.3);
    col += vec3(0.5, 0.68, 1.0) * exp(-dot(rn, rn) / 0.005) * 0.55 * (0.6 + 0.6 * cloud);
    col += bigStar(p, vec2(-0.17, -0.3), 0.0026, vec3(0.8, 0.88, 1.0), 1.0);
    col += field(p * 1.3 + 0.7, 0.08) * dark;
  } else {
    // NGC 3372, Carina: gás laranja e azul, o V escuro de poeira, o Buraco da Fechadura e Eta Carinae.
    col = mix(vec3(0.02, 0.015, 0.03), vec3(0.04, 0.03, 0.06), uv.y);
    col += field(p, 1.2);
    float core = exp(-dot(p, p) * 5.0);
    float dens = (0.04 + 1.0 * smoothstep(0.38, 0.9, cloud)) * (0.45 + 0.8 * core);
    vec3 warm = mix(vec3(0.75, 0.16, 0.05), vec3(1.0, 0.62, 0.26), smoothstep(0.55, 0.9, cloud));
    vec3 gas = mix(warm, vec3(0.12, 0.42, 0.95), smoothstep(0.5, 0.75, hue));
    col += gas * dens * 1.25 + mix(gas, vec3(1.0, 0.95, 0.85), 0.45) * pow(dens, 3.0) * 0.8;
    col += vec3(0.4, 0.8, 1.0) * pow(wisp, 4.0) * 0.35 * (0.3 + core);
    float wob = (fine - 0.5) * 0.08 + (cloud - 0.5) * 0.04;
    float d1 = sdSegment(p, vec2(-0.36, 0.42), vec2(0.0, -0.06)) + wob;
    float d2 = sdSegment(p, vec2(0.34, 0.36), vec2(0.0, -0.06)) - wob;
    float d3 = sdSegment(p, vec2(0.0, -0.06), vec2(0.06, -0.5)) + wob;
    float lanes = max(max(exp(-pow(d1 / 0.055, 2.0)), exp(-pow(d2 / 0.045, 2.0))), exp(-pow(d3 / 0.06, 2.0)) * 0.85);
    col *= 1.0 - 0.9 * lanes;
    float key = smoothstep(0.04, 0.012, length((p - vec2(0.03, 0.02)) * vec2(1.0, 1.5)) + (fine - 0.5) * 0.03);
    col *= 1.0 - 0.75 * key;
    col += brightStars(p, aspect, 16, 1.0);
    // Trumpler 14: um aglomerado de azuis no alto, à direita.
    for (int i = 0; i < 12; i++) {
      vec2 h = hash2(vec2(float(i) * 2.9, 4.4));
      col += bigStar(p, vec2(0.14, 0.17) + (h - 0.5) * vec2(0.1, 0.09), 0.0013 + 0.0018 * h.x, vec3(0.72, 0.84, 1.0), 0.5 + h.y);
    }
    vec2 eta = vec2(-0.05, 0.05);
    col += vec3(1.0, 0.7, 0.45) * exp(-dot(p - eta, p - eta) / 0.002) * 0.5;
    col += bigStar(p, eta, 0.0048, vec3(1.0, 0.92, 0.82), 1.7);
  }

  // Revelação: curva suave (sem estourar), um pouco de vinheta e um grão contra faixas.
  col = vec3(1.0) - exp(-col * 1.35);
  col *= 1.0 - 0.28 * pow(length(p * vec2(1.25, 0.95)), 2.0);
  col += (hash1(gl_FragCoord.xy + seed) - 0.5) / 160.0;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H}"></canvas>
<script>
const canvas = document.getElementById("c");
const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false });
gl.getExtension("OES_standard_derivatives");
function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }"));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, ${JSON.stringify(FRAGMENT)}));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "a");
gl.enableVertexAttribArray(loc);
gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
window.paint = ({ kind, seed }) => {
  gl.viewport(0, 0, ${W}, ${H});
  gl.uniform2f(gl.getUniformLocation(prog, "res"), ${W}, ${H});
  gl.uniform1i(gl.getUniformLocation(prog, "kind"), kind);
  gl.uniform1f(gl.getUniformLocation(prog, "seed"), seed);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas.toDataURL("image/png");
};
</script></body></html>`;

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  page.on("pageerror", (e) => console.error("  erro na página:", e.message));
  await page.setContent(PAGE);
  for (const nebula of NEBULAE) {
    const url = await page.evaluate((n) => window.paint(n), nebula);
    const png = Buffer.from(url.split(",")[1], "base64");
    const img = sharp(png).resize(720, 1080, { kernel: "lanczos3" });
    const file = resolve(out, preview ? `${nebula.id}.png` : `${nebula.id}.webp`);
    writeFileSync(file, preview ? await img.png().toBuffer() : await img.webp({ quality: 82, effort: 6 }).toBuffer());
    console.log(`  ${file}`);
  }
} finally {
  await browser.close();
}
