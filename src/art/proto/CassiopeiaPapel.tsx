/**
 * Estilo C · Recorte de Papel. Diorama de papel recortado em camadas, com sombra entre elas e
 * paralaxe ao mover o mouse. Os anéis do fundo são as faixas reais de declinação em volta do polo; as
 * estrelas da constelação são furos com luz vazando, ligados por linha de bordado.
 */
import { useId, useRef, type ReactNode } from "react";
import { starColor, starSize } from "../../game/data/constellations";
import { curve, ink, rand, type P } from "../kit/curve";
import * as S from "./cassiopeiaShapes";

interface Props {
  className?: string;
  viewBox?: string;
  stars?: boolean;
  /** Paralaxe com o ponteiro. */
  parallax?: boolean;
}

const RINGS = ["#121a40", "#1c2a62", "#142050", "#22336f", "#18275a", "#2a3d80", "#1d2d66", "#31478e", "#22356f", "#3a539c", "#283e7c", "#4462aa", "#30498a", "#5070b8", "#3a5598"];

export function CassiopeiaPapel({ className, viewBox = `0 0 ${S.W} ${S.H}`, stars = true, parallax = true }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const u = (name: string) => `url(#${id}-${name})`;
  const ref = useRef<SVGSVGElement>(null);
  const d = (pts: P[]) => curve(pts);
  const crown = S.CROWN;
  const r = rand(21);
  const sparkles = Array.from({ length: 40 }, () => ({ x: r() * S.W, y: r() * S.H * 0.9, s: 0.5 + r() }));

  const layer = (depth: number, children: ReactNode, opts: { holes?: boolean; shadow?: "near" | "far" } = {}) => (
    <g
      style={{
        transform: `translate(calc(var(--mx, 0) * ${depth}px), calc(var(--my, 0) * ${depth}px))`,
        transition: "transform 120ms linear",
      }}
    >
      <g filter={u(opts.shadow === "far" ? "cutFar" : "cut")} mask={opts.holes ? u("holes") : undefined}>
        {children}
      </g>
    </g>
  );

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!parallax || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const my = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    ref.current.style.setProperty("--mx", mx.toFixed(3));
    ref.current.style.setProperty("--my", my.toFixed(3));
  };

  return (
    <svg
      ref={ref}
      viewBox={viewBox}
      className={className}
      role="img"
      aria-label="Cassiopeia, estilo Recorte de Papel"
      onPointerMove={move}
      onPointerLeave={() => {
        ref.current?.style.setProperty("--mx", "0");
        ref.current?.style.setProperty("--my", "0");
      }}
    >
      <defs>
        {/* Papel: fibra em relevo, borda levemente irregular de tesoura e sombra na folha de trás. */}
        <filter id={`${id}-cut`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="edge" />
          <feDisplacementMap in="SourceGraphic" in2="edge" scale="2.5" xChannelSelector="R" yChannelSelector="G" result="cutout" />
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="8" result="fiber" />
          <feDiffuseLighting in="fiber" surfaceScale="1.4" diffuseConstant="1.05" lightingColor="#fff" result="relief">
            <feDistantLight azimuth="235" elevation="62" />
          </feDiffuseLighting>
          <feComposite in="relief" in2="cutout" operator="in" result="reliefIn" />
          <feBlend in="cutout" in2="reliefIn" mode="multiply" result="paper" />
          <feDropShadow in="paper" dx="3" dy="8" stdDeviation="5" floodColor="#05040c" floodOpacity="0.62" />
        </filter>
        <filter id={`${id}-cutFar`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="8" result="fiber" />
          <feDiffuseLighting in="fiber" surfaceScale="1.2" diffuseConstant="1.05" lightingColor="#fff" result="relief">
            <feDistantLight azimuth="235" elevation="62" />
          </feDiffuseLighting>
          <feComposite in="relief" in2="SourceAlpha" operator="in" result="reliefIn" />
          <feBlend in="SourceGraphic" in2="reliefIn" mode="multiply" result="paper" />
          <feDropShadow in="paper" dx="2" dy="4" stdDeviation="3.5" floodColor="#05040c" floodOpacity="0.6" />
        </filter>
        <filter id={`${id}-glow`} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <radialGradient id={`${id}-light`}>
          <stop offset="0" stopColor="#fffbe6" />
          <stop offset="0.35" stopColor="#ffe6a0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffb84a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-mirror`} cx="38%" cy="32%" r="80%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#b9d3ee" />
        </radialGradient>
        {/* Furos das estrelas: atravessam todas as camadas da frente. */}
        <mask id={`${id}-holes`} maskUnits="userSpaceOnUse" x={-50} y={-50} width={S.W + 100} height={S.H + 100}>
          <rect x={-50} y={-50} width={S.W + 100} height={S.H + 100} fill="#fff" />
          {stars &&
            S.STARS.map((s) => (
              <path key={s.hip} d={starPath(s.px, s.py, 9 + starSize(s.mag) * 8)} fill="#000" />
            ))}
        </mask>
      </defs>

      {/* Folha de fundo e os anéis de declinação (as faixas reais em volta do polo). */}
      <rect width={S.W} height={S.H} fill="#0e1434" />
      {S.GRID_BANDS.map((b, i) => (
        <g key={b.dec}>{layer(1 + i * 0.4, <path d={b.d} fill={RINGS[i % RINGS.length]} fillRule="evenodd" />, { shadow: "far" })}</g>
      ))}
      {sparkles.map((s, i) => (
        <path key={i} d={starPath(s.x, s.y, 2 + s.s * 2)} fill="#ffe9b0" opacity={0.55} />
      ))}

      {/* Luz atrás das camadas: aparece pelos furos. */}
      {stars && (
        <g style={{ transform: "translate(calc(var(--mx, 0) * 5px), calc(var(--my, 0) * 5px))" }}>
          {S.STARS.map((s) => (
            <circle key={s.hip} cx={s.px} cy={s.py} r={22 + starSize(s.mag) * 14} fill={u("light")} />
          ))}
        </g>
      )}

      {/* Trono. */}
      {layer(
        6,
        <>
          <path d={d(S.DAIS)} fill="#5b3f73" />
          <path d={d(S.THRONE_LEG)} fill="#d9a441" />
          <path d={d(S.THRONE)} fill="#e3b04b" />
          <path d={curve([[146, 262], [124, 318], [116, 396], [128, 466], [162, 516], [214, 546], [196, 512], [174, 470], [166, 400], [170, 330], [168, 290]])} fill="#c88f2e" />
          <path d={d(S.SEAT)} fill="#c2453f" />
        </>,
        { holes: true },
      )}

      {/* Manto e cabelo. */}
      {layer(
        9,
        <>
          <path d={d(S.MANTLE)} fill="#c2453f" />
          <path d={curve([[322, 260], [270, 420], [200, 600], [120, 790], [96, 820], [170, 700], [240, 520], [300, 340]])} fill="#a8352f" />
          <path d={d(S.MANTLE_LINING)} fill="#3fa7a0" />
        </>,
        { holes: true },
      )}
      {layer(
        11,
        <>
          <path d={d(S.HAIR_BACK)} fill="#4a2c63" />
          {S.HAIR_STRANDS.slice(0, 2).map((pts, i) => (
            <path key={i} d={ink(pts, 10 - i * 3, { taper: [0.3, 0.4], pressure: 0.2 })} fill="#5c3a7a" />
          ))}
        </>,
        { holes: true },
      )}

      {/* Corpo: vestido com dobras em recortes sobrepostos. */}
      {layer(
        14,
        <>
          <path d={d(S.SKIRT)} fill="#8a72d4" />
          {S.SKIRT_FOLDS.map((fold, i) => (
            <path key={i} d={ink(fold.map(([x, y]) => [x - 6, y] as const), 22 - i * 2, { taper: [0.5, 0.05], pressure: 0.1 })} fill="#6e57bd" />
          ))}
          <path d={curve([[96, 818], [160, 830], [240, 830], [320, 820], [366, 806], [364, 816], [320, 830], [240, 840], [160, 840], [96, 828]])} fill="#f0c75e" />
          <path d={d(S.SLIPPER)} fill="#f0c75e" />
          <path d={d(S.FOREARM)} fill="#f2c9a5" />
          <path d={d(S.LAP_HAND)} fill="#f7d5b6" />
          <path d={d(S.BODICE)} fill="#5c45ae" />
          <path d="M284 460 Q318 472 354 458 L352 474 Q318 488 284 476 Z" fill="#f0c75e" />
          <path d={d(S.NECK)} fill="#eebf98" />
          <path d={d(S.FACE)} fill="#f7d5b6" />
          <circle cx={S.FACE_LINES.cheek.x} cy={S.FACE_LINES.cheek.y} r={8} fill="#f29a9a" />
          <path d="M394 132 Q403 125 414 130 Q405 137 394 132 Z" fill="#fff8ee" />
          <circle cx={405} cy={131.5} r={4.2} fill="#4b2f8a" />
          <circle cx={406.5} cy={130} r={1.3} fill="#fff" />
          <path d={ink(S.FACE_LINES.lidUpper, 3.4, { seed: 2, pressure: 0, taper: [0.05, 0.4] })} fill="#2a1a3a" />
          <path d="M421 131 Q424.5 128.5 428 131 Q424.5 134 421 131 Z" fill="#4b2f8a" />
          <path d={ink(S.FACE_LINES.brow, 3, { seed: 1, pressure: 0 })} fill="#3a2350" />
          <ellipse cx={S.FACE_LINES.lips.x} cy={S.FACE_LINES.lips.y} rx={4.6} ry={2.6} fill="#d8505e" />
        </>,
        { holes: true },
      )}

      {/* Detalhes da frente: rosto, cabelo, coroa, braço e espelho. */}
      {layer(
        17,
        <>
          <path d={d(S.HAIR_LOCK)} fill="#4a2c63" />
          <path d={d(S.HAIR_FRINGE)} fill="#5c3a7a" />
          <g transform="rotate(4 390 100)">
            <path
              d={`M${crown.left} ${crown.baseY} ${crown.jewels.map((j) => `L${j.x} ${j.y}`).join(" ")} L${crown.right} ${crown.baseY} L${crown.right - 4} ${crown.baseY + 8} L${crown.left + 2} ${crown.baseY + 8} Z`}
              fill="#f0c75e"
            />
            {crown.jewels.map((j) => (
              <circle key={j.name} cx={j.x} cy={j.y} r={3.4 + starSize(j.mag) * 1.6} fill={starColor(j.bv)} />
            ))}
          </g>
          <path d={d(S.ARM)} fill="#f2c9a5" />
          <path d={d(S.SLEEVE)} fill="#f4efff" opacity={0.72} />
          <path d={curve(S.MIRROR.handle, false)} stroke="#e0ac3c" strokeWidth={8} fill="none" strokeLinecap="round" />
          <g transform={`rotate(${S.MIRROR.rotate} ${S.MIRROR.cx} ${S.MIRROR.cy})`}>
            <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx + 9} ry={S.MIRROR.ry + 9} fill="#f0c75e" />
            <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} fill={u("mirror")} />
            <path
              d={crown.jewels.map((j, i) => `${i ? "L" : "M"}${S.MIRROR.cx - 18 + ((j.x - crown.left) / 64) * 36} ${S.MIRROR.cy - 6 + ((j.y - 60) / 44) * 20}`).join("")}
              fill="none"
              stroke="#6d84b8"
              strokeWidth={2}
              strokeDasharray="3 3"
            />
          </g>
          <path d={d(S.HAND)} fill="#f7d5b6" />
        </>,
        { holes: true },
      )}

      {/* Linha de bordado ligando os furos, e o brilho por cima. */}
      {stars && (
        <g style={{ transform: "translate(calc(var(--mx, 0) * 20px), calc(var(--my, 0) * 20px))" }}>
          {S.LINES.map(([a, b], i) => (
            <line
              key={i}
              x1={S.STARS[a]!.px}
              y1={S.STARS[a]!.py}
              x2={S.STARS[b]!.px}
              y2={S.STARS[b]!.py}
              stroke="#ffe08a"
              strokeWidth={2.4}
              strokeDasharray="7 5"
              strokeLinecap="round"
            />
          ))}
          {S.STARS.map((s) => (
            <circle key={s.hip} cx={s.px} cy={s.py} r={10 + starSize(s.mag) * 8} fill={starColor(s.bv)} opacity={0.55} filter={u("glow")} />
          ))}
        </g>
      )}

      {/* Nuvens de papel na frente. */}
      {layer(
        24,
        <>
          <path d="M-20 900 Q30 846 90 866 Q120 830 170 852 Q200 836 236 858 L240 920 L-20 920 Z" fill="#33467f" />
          <path d="M400 920 Q420 870 470 880 Q500 846 548 864 Q580 850 620 872 L620 920 Z" fill="#33467f" />
        </>,
      )}
    </svg>
  );
}

/** Estrela de quatro pontas, o furo do perfurador. */
function starPath(x: number, y: number, r: number): string {
  const i = r * 0.32;
  return `M${x} ${y - r}L${x + i} ${y - i}L${x + r} ${y}L${x + i} ${y + i}L${x} ${y + r}L${x - i} ${y + i}L${x - r} ${y}L${x - i} ${y - i}Z`;
}
