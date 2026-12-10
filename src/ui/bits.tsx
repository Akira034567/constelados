import { Compass, Crosshair, FlaskConical, Gem, Heart, Shield, Sparkles, Swords, type LucideIcon } from "lucide-react";
import type { HeroClass, Rarity } from "../game/core/types";

export const RARITY_COLOR: Record<Rarity, string> = {
  3: "#b8c4d6",
  4: "#a993ff",
  5: "#edc56b",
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
export function Stars({ rarity, size = 12, compact = false, className = "" }: { rarity: Rarity; size?: number; compact?: boolean; className?: string }) {
  // Compacta: uma estrela só com o número ao lado, para linhas apertadas (o nome vem primeiro).
  if (compact)
    return (
      <span className={`inline-flex items-center gap-0.5 font-bold leading-none ${rarity === 6 ? "holo-text" : ""} ${className}`} style={{ fontSize: size + 4, color: rarity === 6 ? undefined : RARITY_COLOR[rarity] }} aria-label={`${rarity} estrelas`}>
        {rarity}
        <svg width={size + 2} height={size + 2} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.8-6.2 3.8 1.6-7L2 9.2l7.1-.6z" fill={rarity === 6 ? "url(#holo-star)" : RARITY_COLOR[rarity]} />
        </svg>
      </span>
    );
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

/** Astrolábio: a moeda da Elite e dos Eventos, gasta na Loja. */
export function Astrolabes({ value, className = "", size = 14 }: { value: number; className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`}>
      <Compass size={size} className="text-brass" aria-hidden="true" />
      {value.toLocaleString("pt-BR")}
    </span>
  );
}

/** Elixir Estelar: a experiência que o jogador gasta nos heróis. */
export function Elixirs({ value, className = "", size = 14 }: { value: number; className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`}>
      <FlaskConical size={size} className="text-heal" aria-hidden="true" />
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

/** Brilho de quatro pontas: a carga da ultimate (diferente da estrela de raridade, de cinco). */
const SPARK = "M12 1.5c.9 6.1 3.4 8.6 9.5 9.5v2c-6.1.9-8.6 3.4-9.5 9.5h-2c-.9-6.1-3.4-8.6-9.5-9.5v-2c6.1-.9 8.6-3.4 9.5-9.5z";

/**
 * Carga da ultimate como estrelas que se acendem uma a uma. Cheia: todas em ouro, cintilando.
 * `compact` encolhe o espaço entre elas (embaixo da barra de vida, no tabuleiro).
 */
export function UltStars({ charge, cost, size = 9, className = "" }: { charge: number; cost: number; size?: number; className?: string }) {
  if (cost <= 0) return null;
  const full = charge >= cost;
  return (
    <span className={`inline-flex items-center gap-[1px] ${className}`} role="img" aria-label={full ? "Ultimate pronta" : `Ultimate ${charge} de ${cost}`}>
      {Array.from({ length: cost }, (_, i) => {
        const lit = i < charge;
        return (
          <svg
            key={i}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            aria-hidden="true"
            className={full ? "twinkle" : ""}
            style={{
              animationDelay: `${i * 0.15}s`,
              transition: "transform 380ms cubic-bezier(.2,1.8,.4,1), filter 380ms",
              transform: lit ? "scale(1)" : "scale(0.78)",
              filter: lit ? `drop-shadow(0 0 ${full ? 4 : 2}px ${full ? "#ffd36b" : "rgba(237,197,107,0.7)"})` : "none",
            }}
          >
            <path d={SPARK} fill={lit ? (full ? "#fff0b8" : "#e8cf8c") : "rgba(200,210,255,0.16)"} stroke={lit ? "none" : "rgba(200,210,255,0.35)"} strokeWidth="1.2" />
          </svg>
        );
      })}
    </span>
  );
}
