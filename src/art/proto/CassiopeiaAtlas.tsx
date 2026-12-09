/**
 * Estilo A · Atlas Celeste. Uma página de atlas antigo (Hevelius 1690, Bode 1801, Urania's Mirror
 * 1824) colorida à mão: pergaminho, nanquim sépia de espessura variável, hachura no lado da sombra,
 * aquarela transparente e ouro em folha. A grade e as estrelas são as reais.
 */
import { useId } from "react";
import { starColor, starSize } from "../../game/data/constellations";
import { curve, ink, rand, type P } from "../kit/curve";
import * as S from "./cassiopeiaShapes";

const INK = "#2a1a12";
const RED = "#9a3a26";

interface Props {
  className?: string;
  viewBox?: string;
  stars?: boolean;
  labels?: boolean;
}

/** Contorno fechado em nanquim: a fita afina num ponto, como a pena que levanta do papel. */
function Outline({ pts, w, seed = 1, color = INK }: { pts: P[]; w: number; seed?: number; color?: string }) {
  const loop = [...pts, pts[0]!] as P[];
  return <path d={ink(loop, w, { taper: [0.04, 0.06], pressure: 0.5, seed, tip: 0.2 })} fill={color} />;
}

/** Linha aberta em nanquim. */
function Line({ pts, w, seed = 1, color = INK, taper = [0.3, 0.35] as [number, number] }: { pts: P[]; w: number; seed?: number; color?: string; taper?: [number, number] }) {
  return <path d={ink(pts, w, { taper, pressure: 0.3, seed })} fill={color} />;
}

/**
 * Sombra de gravura: hachura só na faixa do objeto que fica longe da luz (a luz vem de cima, à
 * direita, do espelho). A faixa é o objeto menos ele mesmo deslocado em direção à luz.
 */
function Shade({ id, pts, shift, pattern, opacity = 0.8 }: { id: string; pts: P[]; shift: [number, number]; pattern: string; opacity?: number }) {
  const d = curve(pts);
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={S.W} height={S.H}>
        <path d={d} fill="#fff" />
        <path d={d} fill="#000" transform={`translate(${shift[0]} ${shift[1]})`} />
      </mask>
      <rect width={S.W} height={S.H} fill={`url(#${pattern})`} mask={`url(#${id})`} opacity={opacity} />
    </>
  );
}

/** Aquarela: cor transparente que varia de densidade, como pigmento em papel. */
function Wash({ pts, color, opacity = 0.85, filter }: { pts: P[]; color: string; opacity?: number; filter: string }) {
  return <path d={curve(pts)} fill={color} opacity={opacity} filter={filter} />;
}

/** Estrela de atlas: oito raios dourados com contorno a nanquim e um halo da cor real. */
function AtlasStar({ x, y, mag, bv, id }: { x: number; y: number; mag: number; bv: number; id: string }) {
  const r = 8 + starSize(mag) * 9;
  const pts = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const len = i % 4 === 0 ? r : i % 2 === 0 ? r * 0.55 : r * 0.22;
    return `${(x + Math.cos(a) * len).toFixed(1)},${(y + Math.sin(a) * len).toFixed(1)}`;
  });
  return (
    <g>
      <circle cx={x} cy={y} r={r * 1.5} fill={starColor(bv)} opacity={0.35} filter={`url(#${id}-soft)`} />
      <polygon points={pts.join(" ")} fill={`url(#${id}-gold)`} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
      <circle cx={x} cy={y} r={r * 0.17} fill={starColor(bv)} stroke={INK} strokeWidth={0.8} />
    </g>
  );
}

export function CassiopeiaAtlas({ className, viewBox = `0 0 ${S.W} ${S.H}`, stars = true, labels = true }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const u = (name: string) => `url(#${id}-${name})`;
  const pat = (name: string) => `${id}-${name}`;
  const r = rand(7);
  const dust = Array.from({ length: 120 }, () => ({ x: r() * S.W, y: r() * S.H, s: r() }));
  const foxing = Array.from({ length: 14 }, () => ({ x: r() * S.W, y: r() * S.H, s: 8 + r() * 30 }));
  const crown = S.CROWN;
  const crownLine: P[] = crown.jewels.map((j) => [j.x, j.y, 1] as const);
  const wash = u("wash");

  return (
    <svg viewBox={viewBox} className={className} role="img" aria-label="Cassiopeia, estilo Atlas Celeste">
      <defs>
        <radialGradient id={`${id}-paper`} cx="55%" cy="40%" r="80%">
          <stop offset="0" stopColor="#f4ead0" />
          <stop offset="0.6" stopColor="#ead9b2" />
          <stop offset="1" stopColor="#c9ac78" />
        </radialGradient>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8a5a1a" />
          <stop offset="0.3" stopColor="#e7bf5e" />
          <stop offset="0.48" stopColor="#fff1b4" />
          <stop offset="0.66" stopColor="#c9952c" />
          <stop offset="1" stopColor="#7a4e14" />
        </linearGradient>
        <radialGradient id={`${id}-glass`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#c8d4ef" />
          <stop offset="1" stopColor="#6d7fb8" />
        </radialGradient>

        {/* Hachuras de gravura, a nanquim sépia. */}
        <pattern id={pat("hatch")} width="4.6" height="4.6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <line x1="0" y1="0" x2="0" y2="4.6" stroke={INK} strokeWidth="1.1" />
        </pattern>
        <pattern id={pat("hatchFine")} width="3.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(-48)">
          <line x1="0" y1="0" x2="0" y2="3.6" stroke={INK} strokeWidth="0.75" />
        </pattern>
        <pattern id={pat("cross")} width="4.6" height="4.6" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
          <line x1="0" y1="0" x2="0" y2="4.6" stroke={INK} strokeWidth="0.9" />
        </pattern>
        <pattern id={pat("stars")} width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
          <path d="M13 7 L14.4 11.6 L19 13 L14.4 14.4 L13 19 L11.6 14.4 L7 13 L11.6 11.6 Z" fill="#e7bf5e" stroke={INK} strokeWidth="0.5" />
        </pattern>

        <filter id={`${id}-wash`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="3" seed="4" result="n" />
          <feColorMatrix in="n" type="saturate" values="0" result="g" />
          <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="0.7" k2="0.62" k3="0" k4="0" result="w" />
          <feComposite in="w" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id={`${id}-gilt`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="9" result="t" />
          <feSpecularLighting in="t" surfaceScale="1.8" specularConstant="0.9" specularExponent="14" lightingColor="#fff7d6" result="s">
            <feDistantLight azimuth="225" elevation="46" />
          </feSpecularLighting>
          <feComposite in="s" in2="SourceAlpha" operator="in" result="sp" />
          <feBlend in="SourceGraphic" in2="sp" mode="screen" />
        </filter>
        <filter id={`${id}-soft`} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="2" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.24  0 0 0 0 0.12  0 0 0 1.4 -0.6" />
        </filter>
        <filter id={`${id}-blot`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      {/* ---------------------------------------------------------- pergaminho e carta celeste */}
      <rect width={S.W} height={S.H} fill={u("paper")} />
      {foxing.map((f, i) => (
        <circle key={i} cx={f.x} cy={f.y} r={f.s} fill="#b88a4a" opacity={0.12} filter={u("blot")} />
      ))}
      <g fill="none" stroke={RED} strokeOpacity={0.55}>
        {S.GRID.parallels.map((p) => (
          <path key={p.dec} d={p.d} strokeWidth={p.dec % 20 === 0 ? 1.4 : 0.9} />
        ))}
        {S.GRID.meridians.map((m) => (
          <path key={m.ra} d={m.d} strokeWidth={0.9} strokeDasharray="5 3" />
        ))}
      </g>
      {dust.map((s, i) =>
        s.s > 0.8 ? (
          <path key={i} d={`M${s.x} ${s.y - 3}L${s.x + 0.8} ${s.y - 0.8}L${s.x + 3} ${s.y}L${s.x + 0.8} ${s.y + 0.8}L${s.x} ${s.y + 3}L${s.x - 0.8} ${s.y + 0.8}L${s.x - 3} ${s.y}L${s.x - 0.8} ${s.y - 0.8}Z`} fill={INK} opacity={0.6} />
        ) : (
          <circle key={i} cx={s.x} cy={s.y} r={0.5 + s.s * 1.1} fill={INK} opacity={0.5} />
        ),
      )}

      {/* ---------------------------------------------------------- estrado e trono */}
      <path d={curve(S.DAIS)} fill="#b9a27a" opacity={0.6} />
      <rect x={46} y={842} width={520} height={34} fill={u("hatchFine")} opacity={0.55} />
      <Outline pts={S.DAIS} w={4} seed={3} />
      <path d={curve(S.THRONE_LEG)} fill={u("gold")} filter={u("gilt")} />
      <Shade id={pat("m-leg")} pts={S.THRONE_LEG} shift={[12, 0]} pattern={pat("hatch")} />
      <Outline pts={S.THRONE_LEG} w={3.6} seed={5} />

      <path d={curve(S.THRONE)} fill={u("gold")} filter={u("gilt")} />
      <Shade id={pat("m-throne")} pts={S.THRONE} shift={[18, -8]} pattern={pat("hatch")} />
      <Line
        pts={[
          [146, 262],
          [124, 318],
          [116, 396],
          [128, 466],
          [162, 516],
          [214, 546],
        ]}
        w={1.6}
        seed={6}
        taper={[0.2, 0.2]}
      />
      <Outline pts={S.THRONE} w={5} seed={8} />

      <Wash pts={S.SEAT} color="#7c2b3e" filter={wash} />
      <Shade id={pat("m-seat")} pts={S.SEAT} shift={[0, -8]} pattern={pat("hatch")} />
      <Outline pts={S.SEAT} w={3.4} seed={9} />

      {/* ---------------------------------------------------------- manto */}
      <Wash pts={S.MANTLE} color="#8c2638" filter={wash} opacity={0.9} />
      <path d={curve(S.MANTLE)} fill={u("stars")} opacity={0.85} />
      <Shade id={pat("m-mantle")} pts={S.MANTLE} shift={[26, -6]} pattern={pat("hatch")} />
      <Shade id={pat("m-mantle2")} pts={S.MANTLE} shift={[12, -2]} pattern={pat("cross")} opacity={0.5} />
      <Wash pts={S.MANTLE_LINING} color="#2f4a8c" filter={wash} />
      <Outline pts={S.MANTLE_LINING} w={2.4} seed={10} />
      <Outline pts={S.MANTLE} w={4.4} seed={11} />

      {/* ---------------------------------------------------------- cabelo de trás */}
      <Wash pts={S.HAIR_BACK} color="#3b2a68" filter={wash} opacity={0.95} />
      <Shade id={pat("m-hair")} pts={S.HAIR_BACK} shift={[16, -4]} pattern={pat("hatch")} opacity={0.7} />
      {S.HAIR_STRANDS.map((pts, i) => (
        <Line key={i} pts={pts} w={1.5} seed={i + 12} color="#d7c8f2" taper={[0.3, 0.5]} />
      ))}
      <Outline pts={S.HAIR_BACK} w={4.2} seed={13} />

      {/* ---------------------------------------------------------- vestido */}
      <Wash pts={S.SKIRT} color="#5b4cb4" filter={wash} opacity={0.88} />
      <Shade id={pat("m-skirt")} pts={S.SKIRT} shift={[44, -14]} pattern={pat("hatch")} opacity={0.7} />
      {S.SKIRT_FOLDS.map((fold, i) => (
        <g key={i}>
          <path d={ink(fold.map(([x, y]) => [x - 8, y] as const), 18, { taper: [0.35, 0.2] })} fill={u("hatchFine")} opacity={0.85} />
          <Line pts={fold} w={2.6} seed={20 + i} />
        </g>
      ))}
      {/* Barra bordada: uma faixa de ouro com estrelinhas. */}
      <path
        d={ink(
          [
            [96, 818],
            [160, 830],
            [240, 830],
            [320, 820],
            [366, 806],
          ],
          9,
          { taper: [0.05, 0.1], pressure: 0.1 },
        )}
        fill={u("gold")}
        filter={u("gilt")}
      />
      <Outline pts={S.SKIRT} w={4.6} seed={22} />
      <path d={curve(S.SLIPPER)} fill={u("gold")} filter={u("gilt")} />
      <Outline pts={S.SLIPPER} w={2.8} seed={23} />

      {/* ---------------------------------------------------------- corpo */}
      <Wash pts={S.FOREARM} color="#f3d5bb" filter={wash} opacity={1} />
      <Shade id={pat("m-fore")} pts={S.FOREARM} shift={[6, -6]} pattern={pat("hatchFine")} />
      <Outline pts={S.FOREARM} w={2.6} seed={24} />
      <Wash pts={S.LAP_HAND} color="#f3d5bb" filter={wash} opacity={1} />
      <Shade id={pat("m-lap")} pts={S.LAP_HAND} shift={[4, -5]} pattern={pat("hatchFine")} />
      <Outline pts={S.LAP_HAND} w={2.4} seed={25} />

      <Wash pts={S.BODICE} color="#4a3d9e" filter={wash} opacity={0.92} />
      <Shade id={pat("m-bodice")} pts={S.BODICE} shift={[20, -10]} pattern={pat("hatch")} />
      {/* Bordado de ouro: uma corrente de estrelinhas do decote à cintura. */}
      {Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        const x = 392 - 62 * t - 8 * Math.sin(t * Math.PI);
        const y = 236 + 226 * t;
        return <path key={i} d={`M${x} ${y - 5}L${x + 1.4} ${y - 1.4}L${x + 5} ${y}L${x + 1.4} ${y + 1.4}L${x} ${y + 5}L${x - 1.4} ${y + 1.4}L${x - 5} ${y}L${x - 1.4} ${y - 1.4}Z`} fill={u("gold")} stroke={INK} strokeWidth={0.6} />;
      })}
      <Outline pts={S.BODICE} w={3.8} seed={27} />
      <path d="M284 460 Q318 472 354 458 L352 474 Q318 488 284 476 Z" fill={u("gold")} filter={u("gilt")} />
      <Line pts={[[284, 460], [318, 471], [354, 458]]} w={1.8} seed={28} />
      <Line pts={[[284, 476], [318, 487], [352, 474]]} w={1.8} seed={28.5} />

      <Wash pts={S.NECK} color="#f3d5bb" filter={wash} opacity={1} />
      <Shade id={pat("m-neck")} pts={S.NECK} shift={[9, -2]} pattern={pat("hatchFine")} />
      <Outline pts={S.NECK} w={2.4} seed={29} />
      <Line pts={S.NECKLACE} w={1.6} seed={29.5} color="#8a5a1a" taper={[0.1, 0.1]} />

      {/* ---------------------------------------------------------- cabeça */}
      <Wash pts={S.FACE} color="#f6dcc4" filter={wash} opacity={1} />
      <Shade id={pat("m-face")} pts={S.FACE} shift={[10, -3]} pattern={pat("hatchFine")} opacity={0.6} />
      <circle cx={S.FACE_LINES.cheek.x} cy={S.FACE_LINES.cheek.y} r={S.FACE_LINES.cheek.r} fill="#d8606a" opacity={0.3} filter={u("blot")} />
      <Outline pts={S.FACE} w={2.8} seed={30} />
      <ellipse cx={404} cy={133.5} rx={9} ry={4.8} fill="#fffaf0" />
      <circle cx={S.FACE_LINES.iris.x} cy={S.FACE_LINES.iris.y} r={S.FACE_LINES.iris.r} fill="#4b3aa0" />
      <circle cx={S.FACE_LINES.iris.x} cy={S.FACE_LINES.iris.y} r={1.9} fill={INK} />
      <circle cx={S.FACE_LINES.iris.x + 1.5} cy={S.FACE_LINES.iris.y - 1.5} r={1.1} fill="#fff" />
      <Line pts={S.FACE_LINES.lidUpper} w={3.6} seed={31} taper={[0.1, 0.45]} />
      {/* Cílios no canto externo. */}
      <Line pts={[[395, 132], [389, 128]]} w={1.6} seed={31.2} taper={[0, 0.8]} />
      <Line pts={[[397, 129], [392, 124]]} w={1.4} seed={31.4} taper={[0, 0.8]} />
      <Line pts={S.FACE_LINES.lidLower} w={1} seed={32} />
      <ellipse cx={424.4} cy={132.6} rx={3.6} ry={2.5} fill="#fffaf0" />
      <circle cx={S.FACE_LINES.farIris.x} cy={S.FACE_LINES.farIris.y} r={S.FACE_LINES.farIris.r} fill="#4b3aa0" />
      <Line pts={S.FACE_LINES.farLid} w={2.4} seed={33} taper={[0.2, 0.5]} />
      <Line pts={S.FACE_LINES.brow} w={2.6} seed={34} />
      <Line pts={S.FACE_LINES.farBrow} w={1.9} seed={35} />
      <Line pts={S.FACE_LINES.nose} w={1.7} seed={36} taper={[0.6, 0.2]} />
      <ellipse cx={S.FACE_LINES.lips.x} cy={S.FACE_LINES.lips.y} rx={S.FACE_LINES.lips.rx} ry={S.FACE_LINES.lips.ry} fill="#b0303f" opacity={0.85} />
      <Line pts={S.FACE_LINES.mouth} w={1.5} seed={37} />

      <Wash pts={S.HAIR_LOCK} color="#3b2a68" filter={wash} opacity={0.95} />
      <Wash pts={S.HAIR_FRINGE} color="#3b2a68" filter={wash} opacity={0.95} />
      <Line pts={[[378, 128], [370, 180], [360, 240], [358, 284]]} w={1.3} seed={38} color="#d7c8f2" />
      <Line pts={[[384, 100], [404, 98], [420, 108]]} w={1.3} seed={39} color="#d7c8f2" />
      <Outline pts={S.HAIR_LOCK} w={2.8} seed={40} />
      <Outline pts={S.HAIR_FRINGE} w={2.8} seed={41} />

      {/* Coroa: o W real de Cassiopeia, com uma joia em cada estrela. */}
      <g transform="rotate(4 390 100)">
        <path
          d={`M${crown.left} ${crown.baseY} ${crown.jewels.map((j) => `L${j.x} ${j.y}`).join(" ")} L${crown.right} ${crown.baseY} L${crown.right - 4} ${crown.baseY + 8} L${crown.left + 2} ${crown.baseY + 8} Z`}
          fill={u("gold")}
          filter={u("gilt")}
        />
        <Line pts={crownLine} w={3} seed={42} taper={[0.05, 0.05]} />
        <path d={`M${crown.left} ${crown.baseY} L${crown.right} ${crown.baseY}M${crown.left + 2} ${crown.baseY + 8} L${crown.right - 4} ${crown.baseY + 8}`} stroke={INK} strokeWidth={2} />
        {crown.jewels.map((j) => (
          <circle key={j.name} cx={j.x} cy={j.y} r={2.8 + starSize(j.mag) * 1.8} fill={starColor(j.bv)} stroke={INK} strokeWidth={1.4} />
        ))}
      </g>

      {/* ---------------------------------------------------------- braço, manga e espelho */}
      <Wash pts={S.ARM} color="#f3d5bb" filter={wash} opacity={1} />
      <Shade id={pat("m-arm")} pts={S.ARM} shift={[9, -8]} pattern={pat("hatchFine")} />
      <Outline pts={S.ARM} w={2.8} seed={43} />
      <path d={curve(S.SLEEVE)} fill="#9d8fe0" opacity={0.32} />
      <Line pts={[[420, 240], [446, 320], [466, 400]]} w={1.2} seed={44} />
      <Line pts={[[430, 236], [458, 300], [476, 380]]} w={1} seed={44.5} />
      <Outline pts={S.SLEEVE} w={2.2} seed={45} />

      <g transform={`rotate(${S.MIRROR.rotate} ${S.MIRROR.cx} ${S.MIRROR.cy})`}>
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx + 8} ry={S.MIRROR.ry + 8} fill={u("gold")} filter={u("gilt")} />
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} fill={u("glass")} />
        <g>
          {crown.jewels.map((j, i) => {
            const mx = (v: number) => S.MIRROR.cx - 18 + ((v - crown.left) / 64) * 36;
            const my = (v: number) => S.MIRROR.cy - 6 + ((v - 60) / 44) * 20;
            const next = crown.jewels[i + 1];
            return (
              <g key={j.name}>
                {next && <line x1={mx(j.x)} y1={my(j.y)} x2={mx(next.x)} y2={my(next.y)} stroke={INK} strokeWidth={0.9} strokeDasharray="1 2" />}
                <circle cx={mx(j.x)} cy={my(j.y)} r={1.9} fill={INK} />
              </g>
            );
          })}
        </g>
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx + 8} ry={S.MIRROR.ry + 8} fill="none" stroke={INK} strokeWidth={3} />
        <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} fill="none" stroke={INK} strokeWidth={1.8} />
        <path d={`M${S.MIRROR.cx - 18} ${S.MIRROR.cy - 24} q 8 -12 22 -10`} stroke="#fff" strokeWidth={2.6} fill="none" strokeLinecap="round" />
      </g>
      <path d={curve(S.MIRROR.handle, false)} stroke={INK} strokeWidth={10} fill="none" strokeLinecap="round" />
      <path d={curve(S.MIRROR.handle, false)} stroke="#e2b65a" strokeWidth={6} fill="none" strokeLinecap="round" />
      <Wash pts={S.HAND} color="#f3d5bb" filter={wash} opacity={1} />
      <Outline pts={S.HAND} w={2.4} seed={46} />
      <Line pts={[[502, 250], [514, 248]]} w={1.1} seed={47} />
      <Line pts={[[501, 256], [514, 255]]} w={1.1} seed={48} />

      {/* ---------------------------------------------------------- a constelação real */}
      {stars && (
        <g>
          <g stroke={INK} strokeWidth={1.6} strokeDasharray="1.5 6" strokeLinecap="round" opacity={0.9}>
            {S.LINES.map(([a, b], i) => (
              <line key={i} x1={S.STARS[a]!.px} y1={S.STARS[a]!.py} x2={S.STARS[b]!.px} y2={S.STARS[b]!.py} />
            ))}
          </g>
          {S.STARS.map((s) => (
            <AtlasStar key={s.hip} x={s.px} y={s.py} mag={s.mag} bv={s.bv} id={id} />
          ))}
          {labels &&
            S.STARS.map((s) => {
              const left = s.name === "Caph";
              return (
                <text
                  key={`t${s.hip}`}
                  x={s.px + (left ? -14 : 18)}
                  y={s.py + (left ? -18 : 6)}
                  textAnchor={left ? "end" : "start"}
                  fill={INK}
                  fontFamily="'Cormorant Garamond', serif"
                  fontStyle="italic"
                  fontWeight={600}
                  fontSize={18}
                  stroke="#f1e4c4"
                  strokeWidth={4}
                  paintOrder="stroke"
                >
                  {s.name}
                </text>
              );
            })}
        </g>
      )}

      <rect width={S.W} height={S.H} filter={u("grain")} opacity={0.35} />
    </svg>
  );
}
