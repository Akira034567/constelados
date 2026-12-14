import * as THREE from "three";
import type { Pos } from "../core/types";

/**
 * Texturas do tabuleiro, desenhadas uma vez num canvas: a carta celeste (casas, cruzetas e moldura),
 * as casas acesas (movimento, alvo, perigo) e os anéis no chão. Tudo em branco, tingido pelo
 * material, para uma textura servir a várias cores.
 */

/**
 * Tamanho do tabuleiro em cena, em casas. Muda com a luta carregada (`setBoardSize`): a câmera, as
 * casas e os efeitos leem estes valores na hora (são ligações vivas do módulo).
 */
export let BOARD_W = 5;
export let BOARD_H = 6;
/** Destroços do tabuleiro em cena. */
export let BOARD_WALLS: Pos[] = [];

/** Ajusta a cena ao tabuleiro da luta (chamado antes de desenhar as peças). */
export function setBoardSize(w: number, h: number, walls: Pos[] = []): void {
  BOARD_W = w;
  BOARD_H = h;
  BOARD_WALLS = walls;
}
/** Margem da moldura em volta das casas (em casas). */
export const BOARD_MARGIN = 0.34;
const PX = 168;

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return [el, el.getContext("2d")!];
}

function texture(el: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(el);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Pseudoaleatório fixo: o céu do tabuleiro sai igual em toda luta. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const boardTextures = new Map<string, THREE.CanvasTexture | null>();

/**
 * A carta celeste de um tabuleiro `w`×`h` (uma por tamanho e desenho de destroços, guardada): casas
 * escuras com borda de luz, cruzetas douradas nos cantos e moldura dupla. Nos destroços, a casa vira
 * pedra rachada.
 */
export function boardTextureFor(w: number, h: number, walls: Pos[] = []): THREE.CanvasTexture | null {
  const id = `${w}x${h}:${walls.map((p) => `${p.x},${p.y}`).join(";")}`;
  if (!boardTextures.has(id)) boardTextures.set(id, drawBoard(w, h, walls));
  return boardTextures.get(id)!;
}

function drawBoard(BOARD_W: number, BOARD_H: number, walls: Pos[]): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const wall = (x: number, y: number) => walls.some((p) => p.x === x && p.y === y);
  const cols = BOARD_W + BOARD_MARGIN * 2;
  const rows = BOARD_H + BOARD_MARGIN * 2;
  const [el, g] = canvas(Math.round(cols * PX), Math.round(rows * PX));
  const m = BOARD_MARGIN * PX;

  // Fundo: azul-noite com um halo no centro.
  const bg = g.createRadialGradient(el.width / 2, el.height * 0.45, 40, el.width / 2, el.height / 2, el.width * 0.85);
  bg.addColorStop(0, "#151b3f");
  bg.addColorStop(1, "#080b1c");
  g.fillStyle = bg;
  g.fillRect(0, 0, el.width, el.height);

  // Poeira de estrelas bem fraca.
  const rand = seeded(7);
  for (let i = 0; i < 420; i++) {
    const x = rand() * el.width;
    const y = rand() * el.height;
    const r = rand() < 0.08 ? 1.6 : 0.8;
    g.fillStyle = `rgba(210,220,255,${0.08 + rand() * 0.18})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Casas: placas levemente mais claras, com um fio de luz por dentro.
  const inset = 0.045 * PX;
  const radius = 0.11 * PX;
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) {
      const px = m + x * PX + inset;
      const py = m + y * PX + inset;
      const size = PX - inset * 2;
      if (wall(x, y)) {
        // Destroço: a casa afunda num buraco escuro com rachaduras (a pedra em 3D vai por cima).
        roundRect(g, px, py, size, size, radius);
        g.fillStyle = "rgba(4,5,14,0.92)";
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = "rgba(255,120,150,0.22)";
        g.stroke();
        g.strokeStyle = "rgba(160,120,200,0.35)";
        g.lineWidth = 2.5;
        const rand = seeded(31 * x + 7 * y + 3);
        for (let k = 0; k < 4; k++) {
          const cx = px + size / 2;
          const cy = py + size / 2;
          const a = rand() * Math.PI * 2;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a) * size * 0.28, cy + Math.sin(a) * size * 0.28);
          g.lineTo(cx + Math.cos(a + 0.4) * size * 0.46, cy + Math.sin(a + 0.4) * size * 0.46);
          g.stroke();
        }
        continue;
      }
      const tile = g.createLinearGradient(px, py, px + size, py + size);
      const lift = (x + y) % 2 ? 0 : 0.02;
      tile.addColorStop(0, `rgba(120,140,220,${0.15 + lift})`);
      tile.addColorStop(1, `rgba(60,72,140,${0.1 + lift})`);
      roundRect(g, px, py, size, size, radius);
      g.fillStyle = tile;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "rgba(170,190,255,0.16)";
      g.stroke();
    }
  }

  // Cruzetas douradas nos cruzamentos da grade, como numa carta do céu.
  g.strokeStyle = "rgba(237,197,107,0.5)";
  g.lineWidth = 2;
  for (let y = 0; y <= BOARD_H; y++) {
    for (let x = 0; x <= BOARD_W; x++) {
      const cx = m + x * PX;
      const cy = m + y * PX;
      const arm = x === 0 || y === 0 || x === BOARD_W || y === BOARD_H ? 9 : 7;
      g.beginPath();
      g.moveTo(cx - arm, cy);
      g.lineTo(cx + arm, cy);
      g.moveTo(cx, cy - arm);
      g.lineTo(cx, cy + arm);
      g.stroke();
    }
  }

  // Moldura dupla: um fio grosso e um fino, com marcas de escala entre eles.
  const frame = (pad: number, width: number, alpha: number) => {
    g.lineWidth = width;
    g.strokeStyle = `rgba(237,197,107,${alpha})`;
    roundRect(g, pad, pad, el.width - pad * 2, el.height - pad * 2, 18);
    g.stroke();
  };
  frame(m * 0.28, 3, 0.75);
  frame(m * 0.58, 1.5, 0.45);
  g.strokeStyle = "rgba(237,197,107,0.4)";
  g.lineWidth = 1.5;
  const a = m * 0.28;
  const b = m * 0.58;
  for (let i = 0; i <= BOARD_W * 4; i++) {
    const x = m + (i / 4) * PX;
    const long = i % 4 === 0 ? 1 : 0.55;
    for (const [y0, y1] of [
      [a, a + (b - a) * long],
      [el.height - a, el.height - a - (b - a) * long],
    ] as const) {
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y1);
      g.stroke();
    }
  }
  for (let i = 0; i <= BOARD_H * 4; i++) {
    const y = m + (i / 4) * PX;
    const long = i % 4 === 0 ? 1 : 0.55;
    for (const [x0, x1] of [
      [a, a + (b - a) * long],
      [el.width - a, el.width - a - (b - a) * long],
    ] as const) {
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x1, y);
      g.stroke();
    }
  }
  // Estrelas de quatro pontas nos cantos.
  const sparkle = (cx: number, cy: number, r: number) => {
    g.fillStyle = "rgba(251,229,168,0.95)";
    g.beginPath();
    g.moveTo(cx, cy - r);
    g.quadraticCurveTo(cx, cy, cx + r, cy);
    g.quadraticCurveTo(cx, cy, cx, cy + r);
    g.quadraticCurveTo(cx, cy, cx - r, cy);
    g.quadraticCurveTo(cx, cy, cx, cy - r);
    g.fill();
  };
  const c = (a + b) / 2;
  for (const [x, y] of [
    [c, c],
    [el.width - c, c],
    [c, el.height - c],
    [el.width - c, el.height - c],
  ] as const)
    sparkle(x, y, m * 0.36);

  return texture(el);
}

/** Casa acesa: borda firme e miolo translúcido, cantos redondos (tingida pelo material). */
export const tileTexture = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(128, 128);
  roundRect(g, 6, 6, 116, 116, 16);
  g.fillStyle = "rgba(255,255,255,0.32)";
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = "rgba(255,255,255,1)";
  roundRect(g, 8.5, 8.5, 111, 111, 14);
  g.stroke();
  return texture(el);
})();

/** Casa em perigo: listras diagonais e borda (o padrão comunica sem depender só da cor). */
export const dangerTileTexture = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(128, 128);
  g.save();
  roundRect(g, 6, 6, 116, 116, 16);
  g.clip();
  g.fillStyle = "rgba(255,80,110,0.26)";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(255,120,145,0.85)";
  g.lineWidth = 6;
  for (let i = -128; i < 256; i += 22) {
    g.beginPath();
    g.moveTo(i, 128);
    g.lineTo(i + 128, 0);
    g.stroke();
  }
  g.restore();
  g.lineWidth = 4;
  g.strokeStyle = "rgba(255,130,155,0.95)";
  roundRect(g, 8, 8, 112, 112, 14);
  g.stroke();
  return texture(el);
})();

/** O dano somado de uma casa em perigo ("−4"), numa plaquinha para deitar no canto da casa. */
const dangerNumbers = new Map<number, THREE.CanvasTexture | null>();
export function dangerNumberTexture(amount: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cached = dangerNumbers.get(amount);
  if (cached !== undefined) return cached;
  const [el, g] = canvas(128, 80);
  roundRect(g, 4, 4, 120, 72, 30);
  g.fillStyle = "rgba(48,6,20,0.9)";
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = "rgba(255,120,145,0.95)";
  g.stroke();
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${amount >= 10 ? 46 : 52}px "Outfit Variable", system-ui, sans-serif`;
  g.fillText(`−${amount}`, 64, 43);
  const t = texture(el);
  dangerNumbers.set(amount, t);
  return t;
}

/** Anel tracejado (seleção), girado no chão. */
export const dashedRingTexture = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256, 256);
  g.translate(128, 128);
  g.lineCap = "round";
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2;
    g.beginPath();
    g.arc(0, 0, 112, a0, a0 + (Math.PI * 2) / 24 * 0.55);
    g.lineWidth = 9;
    g.strokeStyle = "rgba(255,255,255,1)";
    g.stroke();
  }
  return texture(el);
})();

/** Halo macio no chão (herói pronto para agir). */
export const softRingTexture = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 60, 128, 128, 126);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.0)");
  grad.addColorStop(0.8, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.9, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return texture(el);
})();

/** Ponto redondo com brilho (o caminho do movimento). */
export const dotTexture = (() => {
  if (typeof document === "undefined") return null;
  const [el, g] = canvas(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return texture(el);
})();
