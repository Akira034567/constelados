/**
 * Estilo B · Vitral Cósmico. Vitral Art Nouveau com luz atravessando: vidro colorido manchado, chumbo
 * escuro entre os painéis, rosto pintado em grisalha. O chumbo do fundo é a grade celeste real, e as
 * estrelas da constelação são cabochões de vidro ligados por chumbo dourado.
 */
import { useId, type ReactNode } from "react";
import { starColor, starSize } from "../../game/data/constellations";
import { curve, ink, type P } from "../kit/curve";
import * as S from "./cassiopeiaShapes";

const LEAD = "#15121b";
const PAINT = "#3a2216";
const SKY = ["#0d2a6b", "#173a94", "#1e4bb0", "#0a1f55", "#2456c0", "#122f7c", "#3a2a9a", "#0f2560", "#1b6fc0", "#251f78", "#0e3f8f", "#2b62d0"];

interface Props {
  className?: string;
  viewBox?: string;
  stars?: boolean;
}

/** Chumbo: faixa escura com um fio de brilho metálico. */
function Lead({ d, w = 6 }: { d: string; w?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={LEAD} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#6a6276" strokeWidth={Math.max(0.8, w * 0.16)} strokeLinejoin="round" strokeLinecap="round" opacity={0.5} transform="translate(-0.7 -0.7)" />
    </>
  );
}

interface Piece {
  pts: P[];
  fill: string;
  lead?: number;
  /** Grisalha no lado longe da luz. */
  matte?: { shift: [number, number]; color: string; opacity: number };
  opacity?: number;
  /** Desenho extra logo depois desta peça (e antes das peças da frente). */
  after?: ReactNode;
}

/** Regiões entre dobras consecutivas do vestido (cada uma, um painel de vidro). */
function foldRegions(): string[] {
  const out: string[] = [];
  for (let k = 0; k < S.SKIRT_FOLDS.length - 1; k++) {
    const a = S.SKIRT_FOLDS[k]!;
    const b = [...S.SKIRT_FOLDS[k + 1]!].reverse();
    const pts = [...a, [a[a.length - 1]![0], 880] as P, [b[0]![0], 880] as P, ...b];
    out.push(`M${pts.map((p) => `${p[0]} ${p[1]}`).join("L")}Z`);
  }
  return out;
}

const PANES = ["#7b3fc8", "#4c248f", "#8f4fdb", "#3e1d7c"];

export function CassiopeiaVitral({ className, viewBox = `0 0 ${S.W} ${S.H}`, stars = true }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const u = (name: string) => `url(#${id}-${name})`;
  const crown = S.CROWN;
  const d = (pts: P[]) => curve(pts);
  const regions = foldRegions();
  const crownPath = `M${crown.left} ${crown.baseY} ${crown.jewels.map((j) => `L${j.x} ${j.y}`).join(" ")} L${crown.right} ${crown.baseY} L${crown.right - 4} ${crown.baseY + 8} L${crown.left + 2} ${crown.baseY + 8} Z`;
  const shadow = (shift: [number, number], color = PAINT, opacity = 0.45) => ({ shift, color, opacity });

  const pieces: Piece[] = [
    { pts: S.DAIS, fill: "#4b2f78", lead: 6 },
    { pts: S.THRONE_LEG, fill: u("amber"), lead: 6, matte: shadow([12, 0], "#5a2a00", 0.5) },
    {
      pts: S.THRONE,
      fill: u("amber"),
      lead: 7,
      matte: shadow([18, -8], "#5a2a00", 0.5),
      after: <Lead d={curve([[146, 262], [124, 318], [116, 396], [128, 466], [162, 516], [214, 546]], false)} w={4} />,
    },
    { pts: S.SEAT, fill: "#b3123c", lead: 6, matte: shadow([0, -8], "#2a0010", 0.5) },
    {
      pts: S.MANTLE,
      fill: u("ruby"),
      lead: 7,
      matte: shadow([24, -6], "#2a0010", 0.5),
      after: (
        <g clipPath={u("mantle")}>
          {[
            [[322, 260], [270, 420], [200, 600], [120, 790]],
            [[338, 330], [300, 520], [250, 700], [200, 840]],
          ].map((pts, i) => (
            <Lead key={i} d={curve(pts as unknown as P[], false)} w={5} />
          ))}
        </g>
      ),
    },
    { pts: S.MANTLE_LINING, fill: "#3bb0e0", lead: 5 },
    {
      pts: S.HAIR_BACK,
      fill: u("plum"),
      lead: 7,
      matte: shadow([16, -4], "#0a0018", 0.5),
      after: (
        <g clipPath={u("hair")}>
          {S.HAIR_STRANDS.map((pts, i) => (
            <Lead key={i} d={curve(pts, false)} w={i % 2 ? 3 : 4.5} />
          ))}
        </g>
      ),
    },
    {
      pts: S.SKIRT,
      fill: "#5a2ca0",
      lead: 7,
      after: (
        <>
          <g clipPath={u("skirt")} filter={u("glass")}>
            {regions.map((r, i) => (
              <path key={i} d={r} fill={PANES[i % PANES.length]} />
            ))}
          </g>
          <MatteLayer id={`${id}-skm`} pts={S.SKIRT} shift={[40, -14]} color="#12002a" opacity={0.4} soften={u("soften")} />
          <g clipPath={u("skirt")}>
            {S.SKIRT_FOLDS.map((fold, i) => (
              <Lead key={i} d={curve(fold, false)} w={5} />
            ))}
            <Lead d={curve([[96, 812], [180, 826], [270, 826], [366, 804]], false)} w={4} />
          </g>
          <Lead d={d(S.SKIRT)} w={7} />
        </>
      ),
    },
    { pts: S.SLIPPER, fill: u("amber"), lead: 5 },
    { pts: S.FOREARM, fill: u("skin"), lead: 4.5, matte: shadow([6, -6], PAINT, 0.35) },
    { pts: S.LAP_HAND, fill: u("skin"), lead: 4.5, matte: shadow([4, -5], PAINT, 0.35) },
    {
      pts: S.BODICE,
      fill: u("bodice"),
      lead: 6,
      matte: shadow([18, -10], "#12002a", 0.4),
      after: (
        <>
          <path d="M284 460 Q318 472 354 458 L352 474 Q318 488 284 476 Z" fill="#f3c33a" filter={u("glass")} />
          <Lead d="M284 460 Q318 472 354 458 L352 474 Q318 488 284 476 Z" w={4} />
        </>
      ),
    },
    { pts: S.NECK, fill: u("skin"), lead: 4.5, matte: shadow([8, -2], PAINT, 0.4) },
    { pts: S.FACE, fill: u("skin"), lead: 4.5, matte: shadow([9, -3], PAINT, 0.32) },
    { pts: S.HAIR_LOCK, fill: u("plum"), lead: 4.5 },
    { pts: S.HAIR_FRINGE, fill: u("plum"), lead: 4.5 },
    { pts: S.ARM, fill: u("skin"), lead: 4.5, matte: shadow([8, -8], PAINT, 0.35) },
    { pts: S.SLEEVE, fill: "#cdbcff", lead: 4, opacity: 0.8 },
    { pts: S.HAND, fill: u("skin"), lead: 4 },
  ];

  const fills = (withFilter: boolean) =>
    pieces.map((piece, i) => (
      <path key={i} d={d(piece.pts)} fill={piece.fill} opacity={piece.opacity} filter={withFilter ? u("glass") : undefined} />
    ));

  return (
    <svg viewBox={viewBox} className={className} role="img" aria-label="Cassiopeia, estilo Vitral Cósmico">
      <defs>
        <linearGradient id={`${id}-amber`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="0.5" stopColor="#f2b530" />
          <stop offset="1" stopColor="#c47a12" />
        </linearGradient>
        <linearGradient id={`${id}-ruby`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e2365c" />
          <stop offset="0.6" stopColor="#a8123a" />
          <stop offset="1" stopColor="#6e0a26" />
        </linearGradient>
        <linearGradient id={`${id}-plum`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a42ad" />
          <stop offset="1" stopColor="#2c1458" />
        </linearGradient>
        <linearGradient id={`${id}-bodice`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a26cef" />
          <stop offset="1" stopColor="#4d23a0" />
        </linearGradient>
        <radialGradient id={`${id}-skin`} cx="70%" cy="25%" r="90%">
          <stop offset="0" stopColor="#fff5e2" />
          <stop offset="1" stopColor="#f0cfa6" />
        </radialGradient>
        <radialGradient id={`${id}-mirror`} cx="38%" cy="32%" r="80%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#dff3ff" />
          <stop offset="1" stopColor="#8fc4ef" />
        </radialGradient>
        <radialGradient id={`${id}-light`} cx="74%" cy="20%" r="80%">
          <stop offset="0" stopColor="#fff6d8" stopOpacity="0.5" />
          <stop offset="0.45" stopColor="#bcd4ff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-jewel`} cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="currentColor" />
          <stop offset="1" stopColor="#1b1430" />
        </radialGradient>
        <radialGradient id={`${id}-halo`}>
          <stop offset="0" stopColor="currentColor" stopOpacity="0.75" />
          <stop offset="0.4" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}-skirt`}>
          <path d={d(S.SKIRT)} />
        </clipPath>
        <clipPath id={`${id}-mantle`}>
          <path d={d(S.MANTLE)} />
        </clipPath>
        <clipPath id={`${id}-hair`}>
          <path d={d(S.HAIR_BACK)} />
        </clipPath>
        {/* Vidro antigo: manchas e estrias de espessura. */}
        <filter id={`${id}-glass`} x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.05" numOctaves="3" seed="5" result="n" />
          <feColorMatrix in="n" type="saturate" values="0" result="g" />
          <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="1.1" k2="0.45" k3="0.06" k4="0" result="w" />
          <feComposite in="w" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={`${id}-bloom`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
        <filter id={`${id}-soften`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        <filter id={`${id}-paint`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="0.45" />
        </filter>
      </defs>

      <rect width={S.W} height={S.H} fill="#07060c" />
      {/* Fundo: cada célula da grade celeste é um painel. */}
      <g filter={u("glass")}>
        {S.GRID_CELLS.map((c) => (
          <path key={`${c.i}-${c.j}`} d={c.d} fill={SKY[(c.i * 7 + c.j * 5 + ((c.i * c.j) % 3)) % SKY.length]} />
        ))}
      </g>
      {S.GRID_CELLS.map((c) => (
        <Lead key={`l${c.i}-${c.j}`} d={c.d} w={3.4} />
      ))}
      {/* Brilho do vidro vazando por baixo das peças. */}
      <g filter={u("bloom")} opacity={0.28}>
        {fills(false)}
      </g>

      {/* Peça por peça: vidro, grisalha, chumbo. As da frente cobrem o chumbo das de trás. */}
      {pieces.map((piece, i) => (
        <g key={i}>
          <path d={d(piece.pts)} fill={piece.fill} opacity={piece.opacity} filter={u("glass")} />
          {piece.matte && <MatteLayer id={`${id}-m${i}`} pts={piece.pts} {...piece.matte} soften={u("soften")} />}
          {piece.after}
          {piece.lead && <Lead d={d(piece.pts)} w={piece.lead} />}
        </g>
      ))}

      {/* Rosto, mãos e fios pintados em grisalha. */}
      <g fill={PAINT} filter={u("paint")}>
        <path d={ink(S.FACE_LINES.brow, 2.4, { seed: 1 })} />
        <path d={ink(S.FACE_LINES.farBrow, 1.8, { seed: 2 })} />
        <path d={ink(S.FACE_LINES.lidUpper, 3.4, { seed: 3, taper: [0.1, 0.45] })} />
        <path d={ink(S.FACE_LINES.lidLower, 1, { seed: 4 })} />
        <path d={ink(S.FACE_LINES.farLid, 2.2, { seed: 5 })} />
        <path d={ink(S.FACE_LINES.nose, 1.6, { seed: 6, taper: [0.6, 0.2] })} />
        <path d={ink(S.FACE_LINES.mouth, 1.4, { seed: 7 })} />
        <circle cx={S.FACE_LINES.iris.x} cy={S.FACE_LINES.iris.y} r={4} />
        <circle cx={S.FACE_LINES.farIris.x} cy={S.FACE_LINES.farIris.y} r={2.2} />
        <path d={ink([[502, 250], [514, 248]], 1.1, { seed: 8 })} />
        <path d={ink([[501, 256], [514, 255]], 1.1, { seed: 9 })} />
      </g>
      <ellipse cx={S.FACE_LINES.lips.x} cy={S.FACE_LINES.lips.y} rx={S.FACE_LINES.lips.rx} ry={S.FACE_LINES.lips.ry} fill="#c42a4a" opacity={0.75} />
      <circle cx={S.FACE_LINES.iris.x + 1.3} cy={S.FACE_LINES.iris.y - 1.3} r={1} fill="#fff" />

      {/* Coroa e espelho. */}
      <g transform="rotate(4 390 100)">
        <path d={crownPath} fill={u("amber")} filter={u("glass")} />
        <Lead d={crownPath} w={4} />
        {crown.jewels.map((j) => (
          <circle key={j.name} cx={j.x} cy={j.y} r={3.6 + starSize(j.mag) * 2} fill={u("jewel")} stroke={LEAD} strokeWidth={2.4} style={{ color: starColor(j.bv) }} />
        ))}
      </g>
      <path d={curve(S.MIRROR.handle, false)} stroke={LEAD} strokeWidth={11} fill="none" strokeLinecap="round" />
      <path d={curve(S.MIRROR.handle, false)} stroke="#f0b72f" strokeWidth={6} fill="none" strokeLinecap="round" />
      <path d={d(S.HAND)} fill={u("skin")} filter={u("glass")} />
      <Lead d={d(S.HAND)} w={4} />
      <g transform={`rotate(${S.MIRROR.rotate} ${S.MIRROR.cx} ${S.MIRROR.cy})`}>
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx + 9} ry={S.MIRROR.ry + 9} fill={u("amber")} filter={u("glass")} />
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} fill={u("mirror")} />
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx + 9} ry={S.MIRROR.ry + 9} fill="none" stroke={LEAD} strokeWidth={5} />
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} fill="none" stroke={LEAD} strokeWidth={5} />
        <path
          d={crown.jewels.map((j, i) => `${i ? "L" : "M"}${S.MIRROR.cx - 18 + ((j.x - crown.left) / 64) * 36} ${S.MIRROR.cy - 6 + ((j.y - 60) / 44) * 20}`).join("")}
          fill="none"
          stroke={LEAD}
          strokeWidth={2.6}
          strokeLinejoin="round"
        />
      </g>

      {/* Luz atravessando, mais forte do lado do espelho. */}
      <rect width={S.W} height={S.H} fill={u("light")} style={{ mixBlendMode: "screen" }} />

      {/* A constelação: cabochões de vidro ligados por chumbo dourado. */}
      {stars && (
        <g>
          {S.LINES.map(([a, b], i) => {
            const p = `M${S.STARS[a]!.px} ${S.STARS[a]!.py}L${S.STARS[b]!.px} ${S.STARS[b]!.py}`;
            return (
              <g key={i}>
                <path d={p} stroke={LEAD} strokeWidth={8} strokeLinecap="round" />
                <path d={p} stroke="#e0b24a" strokeWidth={3.4} strokeLinecap="round" />
              </g>
            );
          })}
          {S.STARS.map((s) => {
            const r = 7 + starSize(s.mag) * 8;
            return (
              <g key={s.hip} style={{ color: starColor(s.bv) }}>
                <circle cx={s.px} cy={s.py} r={r * 3.2} fill={u("halo")} />
                <circle cx={s.px} cy={s.py} r={r} fill={u("jewel")} stroke={LEAD} strokeWidth={4} />
                <circle cx={s.px - r * 0.3} cy={s.py - r * 0.35} r={r * 0.22} fill="#fff" opacity={0.9} />
              </g>
            );
          })}
        </g>
      )}

      {/* Moldura de pedra. */}
      <rect x={6} y={6} width={S.W - 12} height={S.H - 12} fill="none" stroke="#2a2433" strokeWidth={14} />
      <rect x={13} y={13} width={S.W - 26} height={S.H - 26} fill="none" stroke={LEAD} strokeWidth={4} />
    </svg>
  );
}

/** Grisalha no lado longe da luz (o "matting" do vitralista). */
function MatteLayer({ id, pts, shift, color, opacity, soften }: { id: string; pts: P[]; shift: [number, number]; color: string; opacity: number; soften: string }) {
  const d = curve(pts);
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={S.W} height={S.H}>
        <path d={d} fill="#fff" />
        <path d={d} fill="#000" transform={`translate(${shift[0]} ${shift[1]})`} filter={soften} />
      </mask>
      <rect width={S.W} height={S.H} fill={color} opacity={opacity} mask={`url(#${id})`} />
    </>
  );
}
