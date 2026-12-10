import { useId } from "react";
import { CONSTELLATIONS, starColor, starSize } from "../game/data/constellations";
import { HEROES, type HeroId } from "../game/data/heroes";
import { RARITY_COLOR } from "./bits";

interface Props {
  heroId: HeroId;
  /** Não despertado: só o contorno apagado. */
  dim?: boolean;
  /** Quantas estrelas acesas em ouro (Despertares), da mais brilhante para a mais fraca. */
  lit?: number;
  /** Sem o fundo de céu (para pôr por trás de um retrato). */
  transparent?: boolean;
  className?: string;
}

/**
 * A constelação do herói em SVG, com posições, brilho e cor reais. A proporção é a do céu: o desenho
 * fica centrado num quadro quadrado, sem esticar.
 */
export function ConstellationArt({ heroId, dim = false, lit = 0, transparent = false, className = "" }: Props) {
  const id = useId();
  const def = HEROES[heroId];
  const { stars, lines, width, height } = CONSTELLATIONS[heroId]!;
  const color = dim ? "#3b4370" : RARITY_COLOR[def.rarity];
  const pad = 14;
  const scale = 100 - pad * 2;
  const ox = pad + ((1 - width) * scale) / 2;
  const oy = pad + ((1 - height) * scale) / 2;
  const px = (v: number) => ox + v * scale;
  const py = (v: number) => oy + v * scale;
  // Estrelas muitas (Órion tem 23): o raio acompanha a densidade.
  const density = Math.min(1, Math.sqrt(8 / stars.length));

  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-bg`} cx="50%" cy="45%" r="70%">
          <stop offset="0" stopColor={dim ? "#141a3d" : def.palette.body} stopOpacity={dim ? 1 : 0.55} />
          <stop offset="1" stopColor="#070b1f" stopOpacity="1" />
        </radialGradient>
        <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {!transparent && <rect width="100" height="100" fill={`url(#${id}-bg)`} />}
      <g stroke={color} strokeOpacity={dim ? 0.5 : 0.7} strokeWidth="0.9" strokeLinecap="round" filter={dim ? undefined : `url(#${id}-glow)`}>
        {lines.map(([a, b], i) => (
          <line key={i} x1={px(stars[a]!.x)} y1={py(stars[a]!.y)} x2={px(stars[b]!.x)} y2={py(stars[b]!.y)} />
        ))}
      </g>
      <g filter={dim ? undefined : `url(#${id}-glow)`}>
        {stars.map((star, i) => (
          <circle
            key={star.hip}
            cx={px(star.x)}
            cy={py(star.y)}
            r={starSize(star.mag) * 2.6 * density + 0.4}
            fill={i < lit ? "#fff3c4" : dim ? "#4a5385" : starColor(star.bv)}
          />
        ))}
      </g>
    </svg>
  );
}
