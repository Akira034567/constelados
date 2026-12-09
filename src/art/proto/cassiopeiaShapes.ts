/**
 * Geometria da Cassiopeia, compartilhada pelos três estilos do protótipo (só o acabamento muda).
 *
 * Quadro 600×900. As cinco estrelas reais entram com escala uniforme e rotação (−135°), nada mais:
 *  Caph → ponta do encosto em lua crescente · Shedar → coração (broche) · Navi → cintura
 *  Ruchbah → joelho · Segin → ponta do sapato.
 * A coroa é o próprio W de Cassiopeia, nas proporções reais, com uma joia em cada estrela.
 */
import { CONSTELLATIONS, findStar, project } from "../../game/data/constellations";
import { fitStars, wave, type P } from "../kit/curve";

export const W = 600;
export const H = 900;

const CAS = CONSTELLATIONS.cassiopeia!;
const NAVI = findStar(CAS, "Navi")!;

/** Encaixe da constelação no corpo: escala e rotação apenas. */
export const FIT = { origin: { x: NAVI.x, y: NAVI.y }, at: [310, 470] as [number, number], scale: 580, rotate: -135 };

const toCanvas = (x: number, y: number) => fitStars([{ x, y }], FIT)[0]!;

export const STARS = fitStars(CAS.stars, FIT);
export const LINES = CAS.lines;
export const star = (name: string) => STARS.find((s) => s.name === name)!;

/** Polo celeste norte projetado (fica fora do quadro, embaixo à esquerda). */
export const POLE = (() => {
  const p = project(CAS, 0, 90);
  const c = toCanvas(p.x, p.y);
  return { x: c.px, y: c.py };
})();

/** Grade celeste real: paralelos de declinação e meridianos de ascensão reta, já no quadro. */
export const GRID = (() => {
  const toPath = (pts: { x: number; y: number }[]) =>
    pts
      .map((p, i) => {
        const c = toCanvas(p.x, p.y);
        return `${i ? "L" : "M"}${c.px.toFixed(1)} ${c.py.toFixed(1)}`;
      })
      .join("");
  const parallels = [40, 50, 60, 70, 80].map((dec) => ({
    dec,
    d: toPath(Array.from({ length: 121 }, (_, i) => project(CAS, -60 + i * 1.5, dec))),
  }));
  const meridians = Array.from({ length: 12 }, (_, h) => h * 15 - 75).map((ra) => ({
    ra,
    d: toPath(Array.from({ length: 60 }, (_, i) => project(CAS, ra, 30 + i))),
  }));
  return { parallels, meridians };
})();

/** Coroa: o W real (sem girar nem espelhar), em cima da cabeça. */
export const CROWN = (() => {
  const order = ["Segin", "Ruchbah", "Navi", "Shedar", "Caph"];
  const pts = order.map((name) => findStar(CAS, name)!);
  const size = 60;
  const ox = 366;
  const oy = 62;
  const jewels = pts.map((s) => ({ name: s.name!, x: ox + s.x * size, y: oy + s.y * size, mag: s.mag, bv: s.bv }));
  const baseY = 104;
  const tine: P[] = jewels.map((j) => [j.x, j.y, 1] as const);
  return { jewels, tine, baseY, left: ox - 4, right: ox + size + 2 };
})();

// ------------------------------------------------------------------ formas (pontos → curvas)

/** Encosto em lua crescente; a ponta de cima é Caph. */
export const THRONE: P[] = [
  [142, 239, 1],
  [124, 268],
  [108, 310],
  [98, 360],
  [97, 412],
  [106, 462],
  [126, 505],
  [156, 540],
  [196, 562],
  [240, 572],
  [286, 566, 1],
  [262, 548],
  [226, 536],
  [196, 514],
  [174, 482],
  [162, 440],
  [160, 392],
  [165, 344],
  [172, 306],
  [168, 270],
];

/** Pé do trono em voluta. */
export const THRONE_LEG: P[] = [
  [140, 546],
  [170, 552],
  [178, 590],
  [164, 640],
  [150, 700],
  [158, 760],
  [180, 800],
  [196, 842, 1],
  [118, 842, 1],
  [128, 806],
  [116, 756],
  [120, 690],
  [138, 630],
  [148, 590],
];

/** Almofada do assento, aparecendo atrás do vestido. */
export const SEAT: P[] = [
  [160, 512],
  [196, 494],
  [262, 486],
  [306, 490],
  [316, 512],
  [300, 534],
  [220, 544],
  [168, 536],
];

export const DAIS: P[] = [
  [64, 842, 1],
  [548, 842, 1],
  [566, 876, 1],
  [46, 876, 1],
];

/** Manto real preso nos ombros, caindo por trás e se derramando no chão à esquerda. */
export const MANTLE: P[] = [
  [352, 212],
  [330, 226],
  [312, 262],
  [292, 320],
  [262, 400],
  [228, 480],
  [190, 560],
  [150, 640],
  [110, 724],
  [74, 800],
  [52, 840, 1],
  [140, 846],
  [230, 846],
  [290, 700],
  [318, 560],
  [330, 420],
  [344, 300],
];

/** Barra do forro aparecendo na borda virada do manto. */
export const MANTLE_LINING: P[] = [
  [74, 800],
  [52, 840, 1],
  [96, 842],
  [120, 812],
  [150, 760],
  [128, 770],
  [100, 790],
];

const hairOuter = wave(
  [
    [324, 176],
    [300, 250],
    [272, 318],
    [246, 392],
    [222, 466],
    [206, 536],
    [200, 596],
  ],
  11,
  3.2,
  30,
);
const hairInner = wave(
  [
    [236, 600],
    [244, 548],
    [262, 494],
    [282, 434],
    [302, 370],
    [320, 312],
    [340, 256],
    [358, 222],
  ],
  7,
  2.6,
  22,
  1.4,
);

/** Cabelo de trás: ondas Art Nouveau até um cacho enrolado na ponta. */
export const HAIR_BACK: P[] = [
  [400, 84],
  [374, 78],
  [348, 88],
  [330, 110],
  [324, 140],
  ...hairOuter,
  [206, 638],
  [228, 664],
  [256, 664],
  [270, 644],
  [262, 624, 1],
  [252, 640],
  [236, 636],
  ...hairInner,
  [366, 196],
  [364, 168],
  [368, 140],
  [378, 116],
  [396, 104],
  [416, 104],
  [426, 94, 1],
];

/** Fios desenhados dentro do cabelo (seguem as ondas). */
export const HAIR_STRANDS: P[][] = [0, 1, 2, 3].map((k) =>
  wave(
    [
      [352 - k * 6, 104 + k * 6],
      [330 - k * 8, 200],
      [300 - k * 10, 290],
      [270 - k * 10, 380],
      [246 - k * 8, 470],
      [232 - k * 6, 560],
      [236 - k * 4, 620 - k * 10],
    ],
    6 + k,
    3,
    26,
    k * 0.7,
  ),
);

/** Franja varrida sobre a testa, por baixo da coroa. */
export const HAIR_FRINGE: P[] = [
  [366, 116],
  [374, 100],
  [392, 92],
  [412, 96],
  [426, 108],
  [432, 122, 1],
  [418, 112],
  [404, 110],
  [392, 116],
  [382, 128],
  [376, 140, 1],
];

/** Mecha da frente, caindo diante do ombro de trás. */
export const HAIR_LOCK: P[] = [
  [376, 110],
  [366, 134],
  [362, 168],
  [356, 204],
  [348, 242],
  [350, 278],
  [364, 302],
  [376, 304, 1],
  [364, 284],
  [362, 252],
  [372, 214],
  [380, 172],
  [384, 136],
];

export const FACE: P[] = [
  [378, 108],
  [398, 100],
  [416, 105],
  [426, 117],
  [428, 128],
  [433, 138],
  [439, 147, 1],
  [432, 151],
  [433, 156],
  [429, 160],
  [431, 164],
  [427, 170],
  [423, 178, 1],
  [412, 182],
  [398, 180],
  [387, 172],
  [379, 158],
  [374, 138],
  [374, 120],
];

export const NECK: P[] = [
  [390, 166],
  [410, 176],
  [407, 198],
  [414, 218],
  [396, 226],
  [378, 218],
  [388, 198],
];

export const BODICE: P[] = [
  [338, 222],
  [360, 212],
  [380, 214],
  [396, 222],
  [412, 218],
  [424, 232],
  [430, 252],
  [427, 274],
  [414, 294, 1],
  [400, 332],
  [380, 382],
  [362, 432],
  [352, 470, 1],
  [318, 478],
  [284, 470, 1],
  [290, 420],
  [298, 370],
  [308, 320],
  [318, 280],
  [326, 246],
];

export const SKIRT: P[] = [
  [284, 468, 1],
  [352, 468, 1],
  [382, 486],
  [412, 510],
  [436, 538],
  [454, 564],
  [466, 590],
  [469, 622],
  [473, 682],
  [479, 742],
  [487, 792],
  [496, 820, 1],
  [470, 826],
  [446, 816],
  [430, 798],
  [410, 788],
  [388, 792],
  [368, 812],
  [326, 828],
  [272, 836],
  [220, 840],
  [168, 842],
  [126, 838],
  [94, 826],
  [80, 808],
  [94, 798],
  [118, 804],
  [150, 798],
  [176, 780],
  [196, 748],
  [210, 698],
  [224, 640],
  [240, 590],
  [258, 544],
  [272, 504],
];

/** Dobras do vestido (linhas abertas): do quadril ao chão. */
export const SKIRT_FOLDS: P[][] = [
  [
    [352, 486],
    [398, 540],
    [430, 600],
    [446, 700],
    [452, 800],
  ],
  [
    [316, 500],
    [334, 590],
    [352, 680],
    [372, 760],
    [384, 790],
  ],
  [
    [296, 520],
    [290, 610],
    [292, 700],
    [306, 790],
    [316, 824],
  ],
  [
    [276, 540],
    [258, 630],
    [244, 720],
    [238, 800],
    [232, 836],
  ],
  [
    [246, 600],
    [214, 690],
    [180, 770],
    [146, 806],
  ],
];

export const SLIPPER: P[] = [
  [384, 800],
  [398, 790],
  [414, 794],
  [428, 804],
  [444, 816, 1],
  [422, 820],
  [400, 820],
  [386, 812],
];

/** Braço da frente: ombro → cotovelo → punho erguido segurando o espelho. */
export const ARM: P[] = [
  [406, 222],
  [426, 230],
  [442, 258],
  [454, 294],
  [460, 318],
  [456, 334, 1],
  [470, 314],
  [486, 290],
  [500, 270],
  [507, 260],
  [498, 250],
  [487, 260],
  [470, 284],
  [453, 304],
  [446, 292],
  [434, 262],
  [420, 242],
];

/** Manga translúcida pendendo do braço. */
export const SLEEVE: P[] = [
  [410, 222],
  [438, 236],
  [458, 296],
  [468, 340],
  [482, 392],
  [478, 436, 1],
  [460, 420],
  [444, 386],
  [430, 342],
  [414, 300],
  [406, 260],
];

export const HAND: P[] = [
  [494, 256],
  [500, 243],
  [510, 237],
  [519, 241],
  [521, 252],
  [515, 262],
  [504, 266],
  [496, 264],
];

/** Antebraço de trás, saindo de trás do corpete até a mão no joelho. */
export const FOREARM: P[] = [
  [352, 420],
  [370, 430],
  [404, 494],
  [398, 506],
  [384, 502],
  [350, 440],
];

export const LAP_HAND: P[] = [
  [390, 494],
  [404, 486],
  [420, 488],
  [434, 496],
  [444, 508],
  [447, 522],
  [441, 528],
  [434, 520],
  [431, 530],
  [424, 526],
  [420, 534],
  [413, 528],
  [404, 520],
  [394, 512],
];

/** Colar com pingente: uma gota de ouro com Shedar no centro do peito. */
export const NECKLACE: P[] = [
  [376, 214],
  [386, 236],
  [372, 258],
];

export const MIRROR = { cx: 524, cy: 176, rx: 30, ry: 42, rotate: -12, handle: [[506, 250], [512, 232], [516, 216]] as P[] };

/** Traços do rosto (3/4, olhando para o espelho). */
export const FACE_LINES = {
  brow: [
    [393, 121],
    [402, 116],
    [413, 118],
  ] as P[],
  farBrow: [
    [420, 119],
    [427, 121],
  ] as P[],
  lidUpper: [
    [393, 133],
    [402, 127.5],
    [413, 130],
  ] as P[],
  lidLower: [
    [397, 137],
    [404, 138.5],
    [410, 136],
  ] as P[],
  iris: { x: 405, y: 133.4, r: 4.8 },
  farLid: [
    [420, 131],
    [425, 129.5],
    [428, 131],
  ] as P[],
  farIris: { x: 424.5, y: 132.6, r: 2.4 },
  nose: [
    [427, 134],
    [430, 143],
    [436, 148],
  ] as P[],
  mouth: [
    [422, 162],
    [426, 163],
    [430, 161.5],
  ] as P[],
  lips: { x: 426, y: 163, rx: 5, ry: 2.8 },
  cheek: { x: 408, y: 152, r: 10 },
  jaw: [
    [388, 172],
    [400, 180],
    [414, 181],
  ] as P[],
};

// ------------------------------------------------------------------ células e faixas da grade real

const inCanvas = (pts: { px: number; py: number }[], margin = 60) =>
  pts.some((p) => p.px > -margin && p.px < W + margin && p.py > -margin && p.py < H + margin);

const polyPath = (pts: { px: number; py: number }[]) =>
  pts.map((p, i) => `${i ? "L" : "M"}${p.px.toFixed(1)} ${p.py.toFixed(1)}`).join("") + "Z";

/**
 * Células da grade celeste real (10° de declinação × 15° de ascensão reta): no vitral, cada uma vira
 * um painel de vidro, e o chumbo entre elas é a própria grade.
 */
export const GRID_CELLS = (() => {
  const cells: { d: string; i: number; j: number; cx: number; cy: number }[] = [];
  const DD = 2.5;
  const DR = 3.75;
  for (let i = 0; i < 90 / DD; i++) {
    const d0 = i * DD;
    const d1 = d0 + DD;
    for (let j = 0; j < 360 / DR; j++) {
      const r0 = j * DR;
      const r1 = r0 + DR;
      const raw: { x: number; y: number }[] = [];
      for (let t = 0; t <= 4; t++) raw.push(project(CAS, r0 + (t * DR) / 4, d0));
      for (let t = 1; t <= 4; t++) raw.push(project(CAS, r1, d0 + (t * DD) / 4));
      for (let t = 1; t <= 4; t++) raw.push(project(CAS, r1 - (t * DR) / 4, d1));
      for (let t = 1; t < 4; t++) raw.push(project(CAS, r0, d1 - (t * DD) / 4));
      const pts = raw.map((p) => toCanvas(p.x, p.y));
      if (!inCanvas(pts, 10)) continue;
      const cx = pts.reduce((a, p) => a + p.px, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.py, 0) / pts.length;
      cells.push({ d: polyPath(pts), i, j, cx, cy });
    }
  }
  return cells;
})();

/** Faixas entre paralelos (anéis em volta do polo): no papel recortado, cada uma é uma folha. */
export const GRID_BANDS = (() => {
  const ring = (dec: number) => polyPath(Array.from({ length: 180 }, (_, k) => project(CAS, k * 2, dec)).map((p) => toCanvas(p.x, p.y)));
  const out: { dec: number; d: string }[] = [];
  for (let dec = 30; dec < 88; dec += 4) out.push({ dec, d: `${ring(dec)}${ring(Math.min(89.9, dec + 4))}` });
  return out;
})();
