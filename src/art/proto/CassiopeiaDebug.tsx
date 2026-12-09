import { curve } from "../kit/curve";
import * as S from "./cassiopeiaShapes";

/** Silhuetas chapadas + estrelas: para conferir a geometria antes do acabamento. */
export function CassiopeiaDebug() {
  return (
    <svg viewBox={`0 0 ${S.W} ${S.H}`} width={S.W} height={S.H} style={{ background: "#101530" }}>
      {S.GRID.parallels.map((p) => (
        <path key={p.dec} d={p.d} fill="none" stroke="#2c3770" />
      ))}
      {S.GRID.meridians.map((m) => (
        <path key={m.ra} d={m.d} fill="none" stroke="#2c3770" />
      ))}
      <path d={curve(S.DAIS)} fill="#554" />
      <path d={curve(S.THRONE_LEG)} fill="#a83" />
      <path d={curve(S.THRONE)} fill="#cb5" />
      <path d={curve(S.HAIR_BACK)} fill="#435" />
      <path d={curve(S.SKIRT)} fill="#548" />
      {S.SKIRT_FOLDS.map((f, i) => (
        <path key={i} d={curve(f, false)} fill="none" stroke="#326" strokeWidth={2} />
      ))}
      <path d={curve(S.SLIPPER)} fill="#db4" />
      <path d={curve(S.FOREARM)} fill="#eca" />
      <path d={curve(S.LAP_HAND)} fill="#fdb" />
      <path d={curve(S.BODICE)} fill="#76b" />
      <path d={curve(S.NECK)} fill="#eca" />
      <path d={curve(S.FACE)} fill="#fdc" />
      <path d={curve(S.HAIR_LOCK)} fill="#435" />
      <path d={curve(S.SLEEVE)} fill="#cbf" fillOpacity={0.5} />
      <path d={curve(S.ARM)} fill="#eca" />
      <ellipse cx={S.MIRROR.cx} cy={S.MIRROR.cy} rx={S.MIRROR.rx} ry={S.MIRROR.ry} transform={`rotate(${S.MIRROR.rotate} ${S.MIRROR.cx} ${S.MIRROR.cy})`} fill="#acf" stroke="#db4" strokeWidth={6} />
      <path d={curve(S.MIRROR.handle, false)} stroke="#db4" strokeWidth={6} fill="none" />
      <path d={curve(S.HAND)} fill="#fdb" />
      <path d={`M${S.CROWN.left} ${S.CROWN.baseY}${S.CROWN.jewels.map((j) => `L${j.x} ${j.y}`).join("")}L${S.CROWN.right} ${S.CROWN.baseY}Z`} fill="#db4" />
      {S.LINES.map(([a, b], i) => (
        <line key={i} x1={S.STARS[a]!.px} y1={S.STARS[a]!.py} x2={S.STARS[b]!.px} y2={S.STARS[b]!.py} stroke="#fff" strokeOpacity={0.5} strokeDasharray="4 4" />
      ))}
      {S.STARS.map((s) => (
        <g key={s.hip}>
          <circle cx={s.px} cy={s.py} r={6} fill="#fff" />
          <text x={s.px + 9} y={s.py + 4} fill="#fff" fontSize={14}>
            {s.name}
          </text>
        </g>
      ))}
    </svg>
  );
}
