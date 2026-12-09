import { Crosshair, Gem, Heart, Shield, Sparkles, Swords, type LucideIcon } from "lucide-react";
import type { HeroClass, Rarity } from "../game/core/types";

export const RARITY_COLOR: Record<Rarity, string> = {
  3: "#b8c4d6",
  4: "#a78bfa",
  5: "#f5c04a",
  6: "#ff9de2",
};

export const CLASS_ICON: Record<HeroClass, LucideIcon> = {
  guardiao: Shield,
  lamina: Swords,
  arqueiro: Crosshair,
  mistico: Sparkles,
  curandeiro: Heart,
};

/** Raridade por cor E por contagem: legível também para quem não distingue as cores. */
export function Stars({ rarity, size = 12, className = "" }: { rarity: Rarity; size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-px ${rarity === 6 ? "holo-text" : ""} ${className}`} aria-label={`${rarity} estrelas`}>
      {Array.from({ length: rarity }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.8-6.2 3.8 1.6-7L2 9.2l7.1-.6z"
            fill={rarity === 6 ? "url(#holo-star)" : RARITY_COLOR[rarity]}
          />
        </svg>
      ))}
    </span>
  );
}

/** Gradiente compartilhado pelas estrelas holográficas (montado uma vez no Shell). */
export function SvgDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <linearGradient id="holo-star" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9de2" />
          <stop offset="0.5" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Fragments({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`}>
      <Gem size={14} className="text-cyan" aria-hidden="true" />
      {value.toLocaleString("pt-BR")}
    </span>
  );
}

export function Dust({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`}>
      <Sparkles size={14} className="text-violet" aria-hidden="true" />
      {value.toLocaleString("pt-BR")}
    </span>
  );
}

export function Bar({ value, max, color, className = "" }: { value: number; max: number; color: string; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-star/10 ${className}`}>
      <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct * 100}%`, background: color }} />
    </div>
  );
}

/**
 * "Nv 12" com uma ✦ por Ascensão: o mesmo selo em cartas, fichas e resultado. Em espaço apertado
 * (`compact`), a Ascensão vira "✦2".
 */
export function LevelPill({ level, ascension = 0, compact = false, className = "" }: { level: number; ascension?: number; compact?: boolean; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full bg-ink-950/80 py-0.5 leading-none font-bold whitespace-nowrap text-star tabular-nums ${
        compact ? "px-1 text-[9px]" : "px-1.5 text-[10px]"
      } ${className}`}
      aria-label={`Nível ${level}${ascension > 0 ? `, Ascensão ${ascension}` : ""}`}
    >
      Nv {level}
      {ascension > 0 && <span className="text-gold">{compact ? `✦${ascension}` : "✦".repeat(ascension)}</span>}
    </span>
  );
}
