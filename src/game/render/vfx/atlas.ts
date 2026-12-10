import * as THREE from "three";

/**
 * Atlas das partículas dos efeitos: desenhos brancos num canvas 8×4, um por casa de 128 px. A cor vem
 * da partícula; o desenho dá só o formato (canal alfa). Tudo é gerado na hora, sem baixar imagens.
 */
export const CELL = {
  glow: 0,
  spark: 1,
  ring: 2,
  feather: 3,
  petal: 4,
  leaf: 5,
  drop: 6,
  note: 7,
  shard: 8,
  smoke: 9,
  ember: 10,
  bubble: 11,
  snow: 12,
  plus: 13,
  streak: 14,
  gear: 15,
  heart: 16,
  hex: 17,
  star: 18,
  rock: 19,
  bolt: 20,
  chevron: 21,
  claw: 22,
  rune: 23,
  splat: 24,
  flare: 25,
  dot: 26,
  crescent: 27,
} as const;

export type Cell = keyof typeof CELL;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
const SIZE = 128;
/** Raio útil do desenho: a casa tem 64 px de raio e sobra uma folga contra o vazamento do mipmap. */
const R = 56;

type Draw = (ctx: CanvasRenderingContext2D) => void;

function radial(ctx: CanvasRenderingContext2D, radius: number, stops: [number, number][]) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
}

/** Raio fino de luz (para as pontas das estrelas). */
function ray(ctx: CanvasRenderingContext2D, angle: number, length: number, width: number) {
  ctx.save();
  ctx.rotate(angle);
  ctx.scale(width / length, 1);
  radial(ctx, length, [
    [0, 1],
    [0.25, 0.7],
    [0.6, 0.18],
    [1, 0],
  ]);
  ctx.restore();
}

function glowing(ctx: CanvasRenderingContext2D, blur: number, draw: () => void) {
  ctx.save();
  ctx.shadowColor = "white";
  ctx.shadowBlur = blur;
  draw();
  ctx.restore();
}

/** Pseudoaleatório fixo: o atlas sai igual em toda carga. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const DRAW: Record<Cell, Draw> = {
  glow: (ctx) =>
    radial(ctx, 62, [
      [0, 1],
      [0.12, 0.88],
      [0.3, 0.45],
      [0.55, 0.14],
      [1, 0],
    ]),
  spark: (ctx) => {
    ray(ctx, 0, R + 4, 7);
    ray(ctx, Math.PI / 2, R + 4, 7);
    ray(ctx, Math.PI / 4, R * 0.45, 4);
    ray(ctx, -Math.PI / 4, R * 0.45, 4);
    radial(ctx, 22, [
      [0, 1],
      [0.4, 0.6],
      [1, 0],
    ]);
  },
  ring: (ctx) =>
    radial(ctx, 62, [
      [0, 0],
      [0.62, 0],
      [0.78, 1],
      [0.84, 0.9],
      [1, 0],
    ]),
  feather: (ctx) => {
    ctx.rotate(-0.25);
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.bezierCurveTo(24, -36, 22, 24, 3, R - 6);
    ctx.lineTo(-3, R - 6);
    ctx.bezierCurveTo(-18, 22, -16, -34, 0, -R);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
    // Barbas: cortes finos em diagonal, e a haste por cima.
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 2;
    for (let y = -40; y < 40; y += 11) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(24, y - 12);
      ctx.moveTo(0, y + 5);
      ctx.lineTo(-22, y - 7);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "rgba(255,255,255,1)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -R + 6);
    ctx.lineTo(0, R);
    ctx.stroke();
  },
  petal: (ctx) => {
    const g = ctx.createRadialGradient(0, 14, 4, 0, 0, R);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0.6)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, R - 4);
    ctx.bezierCurveTo(46, 20, 34, -40, 6, -R + 4);
    ctx.quadraticCurveTo(0, -R + 16, -6, -R + 4);
    ctx.bezierCurveTo(-34, -40, -46, 20, 0, R - 4);
    ctx.fill();
  },
  leaf: (ctx) => {
    ctx.rotate(0.5);
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.quadraticCurveTo(36, 0, 0, R);
    ctx.quadraticCurveTo(-36, 0, 0, -R);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -R + 8);
    ctx.lineTo(0, R - 6);
    for (let y = -30; y < 34; y += 16) {
      ctx.moveTo(0, y + 8);
      ctx.lineTo(13, y - 4);
      ctx.moveTo(0, y + 8);
      ctx.lineTo(-13, y - 4);
    }
    ctx.stroke();
  },
  drop: (ctx) => {
    const g = ctx.createRadialGradient(-8, 14, 2, 0, 16, 40);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0.95)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.bezierCurveTo(10, -24, 38, -6, 38, 18);
    ctx.arc(0, 18, 38, 0, Math.PI);
    ctx.bezierCurveTo(-38, -6, -10, -24, 0, -R);
    ctx.fill();
  },
  note: (ctx) =>
    glowing(ctx, 8, () => {
      ctx.fillStyle = "white";
      ctx.save();
      ctx.translate(-14, 32);
      ctx.rotate(-0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillRect(2, -50, 7, 84);
      ctx.beginPath();
      ctx.moveTo(9, -50);
      ctx.bezierCurveTo(30, -38, 40, -22, 26, 0);
      ctx.bezierCurveTo(30, -18, 22, -28, 9, -30);
      ctx.fill();
    }),
  shard: (ctx) => {
    const g = ctx.createLinearGradient(-20, 0, 20, 0);
    g.addColorStop(0, "rgba(255,255,255,0.7)");
    g.addColorStop(0.5, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0.55)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.lineTo(20, -6);
    ctx.lineTo(0, R);
    ctx.lineTo(-20, -6);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -R + 6);
    ctx.lineTo(4, R - 8);
    ctx.stroke();
  },
  smoke: (ctx) => {
    const rnd = seeded(7);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 20;
      ctx.save();
      ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
      radial(ctx, 30 + rnd() * 14, [
        [0, 0.42],
        [0.5, 0.25],
        [1, 0],
      ]);
      ctx.restore();
    }
  },
  ember: (ctx) => {
    const g = ctx.createLinearGradient(0, R, 0, -R);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.bezierCurveTo(10, -26, 34, 6, 30, 26);
    ctx.arc(0, 26, 30, 0, Math.PI);
    ctx.bezierCurveTo(-34, 6, -10, -26, 0, -R);
    ctx.fill();
    ctx.save();
    ctx.translate(0, 26);
    radial(ctx, 26, [
      [0, 1],
      [1, 0],
    ]);
    ctx.restore();
  },
  bubble: (ctx) => {
    radial(ctx, 50, [
      [0, 0.08],
      [0.8, 0.18],
      [0.92, 0.95],
      [1, 0],
    ]);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.ellipse(-17, -18, 11, 7, -0.7, 0, Math.PI * 2);
    ctx.fill();
  },
  snow: (ctx) =>
    glowing(ctx, 6, () => {
      ctx.strokeStyle = "white";
      ctx.lineCap = "round";
      ctx.lineWidth = 6;
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -R + 4);
        ctx.moveTo(0, -30);
        ctx.lineTo(13, -42);
        ctx.moveTo(0, -30);
        ctx.lineTo(-13, -42);
        ctx.stroke();
        ctx.restore();
      }
    }),
  plus: (ctx) =>
    glowing(ctx, 14, () => {
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.roundRect(-11, -40, 22, 80, 8);
      ctx.roundRect(-40, -11, 80, 22, 8);
      ctx.fill();
    }),
  streak: (ctx) => {
    ctx.scale(1, 0.13);
    radial(ctx, 62, [
      [0, 1],
      [0.35, 0.75],
      [0.7, 0.2],
      [1, 0],
    ]);
  },
  gear: (ctx) =>
    glowing(ctx, 6, () => {
      ctx.fillStyle = "white";
      ctx.beginPath();
      const teeth = 10;
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? R - 2 : R - 14;
        const half = (Math.PI / (teeth * 2)) * 0.8;
        ctx.lineTo(Math.cos(a - half) * r, Math.sin(a - half) * r);
        ctx.lineTo(Math.cos(a + half) * r, Math.sin(a + half) * r);
      }
      ctx.closePath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2, true);
      ctx.fill();
    }),
  heart: (ctx) =>
    glowing(ctx, 10, () => {
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.moveTo(0, 44);
      ctx.bezierCurveTo(-60, 0, -36, -52, 0, -22);
      ctx.bezierCurveTo(36, -52, 60, 0, 0, 44);
      ctx.fill();
    }),
  hex: (ctx) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      ctx.lineTo(Math.cos(a) * (R - 6), Math.sin(a) * (R - 6));
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fill();
    glowing(ctx, 8, () => {
      ctx.strokeStyle = "white";
      ctx.lineWidth = 6;
      ctx.stroke();
    });
  },
  star: (ctx) =>
    glowing(ctx, 12, () => {
      ctx.fillStyle = "white";
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? R - 6 : (R - 6) * 0.42;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }),
  rock: (ctx) => {
    const rnd = seeded(3);
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = 32 + rnd() * 18;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,1)";
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.moveTo(-10, -30);
    ctx.lineTo(30, -10);
    ctx.lineTo(20, 30);
    ctx.lineTo(-6, 10);
    ctx.fill();
  },
  bolt: (ctx) =>
    glowing(ctx, 10, () => {
      ctx.strokeStyle = "white";
      ctx.lineWidth = 7;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(8, -R);
      ctx.lineTo(-14, -8);
      ctx.lineTo(10, -4);
      ctx.lineTo(-10, R);
      ctx.stroke();
    }),
  chevron: (ctx) =>
    glowing(ctx, 10, () => {
      ctx.strokeStyle = "white";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-34, 18);
      ctx.lineTo(0, -18);
      ctx.lineTo(34, 18);
      ctx.stroke();
    }),
  claw: (ctx) => {
    ctx.rotate(-0.6);
    for (const x of [-24, 0, 24]) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.beginPath();
      ctx.moveTo(0, -R);
      ctx.quadraticCurveTo(9, 0, 0, R);
      ctx.quadraticCurveTo(3, 0, 0, -R);
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.restore();
    }
  },
  rune: (ctx) =>
    glowing(ctx, 8, () => {
      ctx.strokeStyle = "white";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, R - 8, 0, Math.PI * 2);
      ctx.moveTo(0, -R + 8);
      ctx.lineTo((R - 8) * Math.cos(Math.PI / 6), (R - 8) * 0.5);
      ctx.lineTo(-(R - 8) * Math.cos(Math.PI / 6), (R - 8) * 0.5);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }),
  splat: (ctx) => {
    const rnd = seeded(11);
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 30 + rnd() * 20;
      const r = 4 + rnd() * 9;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = r * 1.2;
      ctx.strokeStyle = "white";
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      ctx.stroke();
    }
  },
  flare: (ctx) => {
    for (let i = 0; i < 4; i++) ray(ctx, (i * Math.PI) / 4, i % 2 === 0 ? R + 4 : R * 0.6, i % 2 === 0 ? 5 : 3.5);
    radial(ctx, 34, [
      [0, 1],
      [0.3, 0.6],
      [1, 0],
    ]);
  },
  dot: (ctx) =>
    radial(ctx, 40, [
      [0, 1],
      [0.55, 1],
      [0.8, 0.5],
      [1, 0],
    ]),
  crescent: (ctx) => {
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(0, 0, R - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(18, -8, R - 10, 0, Math.PI * 2);
    ctx.fill();
  },
};

let atlas: THREE.Texture | null = null;

export function atlasTexture(): THREE.Texture {
  if (atlas) return atlas;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE * ATLAS_COLS;
  canvas.height = SIZE * ATLAS_ROWS;
  const ctx = canvas.getContext("2d")!;
  for (const [name, index] of Object.entries(CELL) as [Cell, number][]) {
    ctx.save();
    ctx.translate((index % ATLAS_COLS) * SIZE + SIZE / 2, Math.floor(index / ATLAS_COLS) * SIZE + SIZE / 2);
    ctx.beginPath();
    ctx.rect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
    ctx.clip();
    DRAW[name](ctx);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 2;
  atlas = texture;
  return texture;
}
