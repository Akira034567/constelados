import { useState } from "react";
import { HEROES, type HeroId } from "../game/data/heroes";
import { CLASS_ICON } from "./bits";

export type AbilityKind = "skill" | "passive" | "ult";

/**
 * Ícone pintado de cada habilidade (`public/skills/<herói>-<tipo>.webp`, tirados do Elenco dos 100).
 * Herói sem o ícone ainda: o símbolo da classe no lugar.
 */
export const skillIconUrl = (heroId: HeroId, kind: AbilityKind) => `${import.meta.env.BASE_URL}skills/${heroId}-${kind}.webp`;

export const KIND_COLOR: Record<AbilityKind, string> = { skill: "#7fe3f0", passive: "#a993ff", ult: "#edc56b" };

export function SkillIcon({ heroId, kind, className = "", dim = false }: { heroId: HeroId; kind: AbilityKind; className?: string; dim?: boolean }) {
  const [failed, setFailed] = useState(false);
  const Icon = CLASS_ICON[HEROES[heroId].cls];
  return (
    <span className={`relative grid place-items-center overflow-hidden bg-ink-900 ${className}`} aria-hidden="true">
      {failed ? (
        <Icon className="size-1/2" style={{ color: KIND_COLOR[kind] }} />
      ) : (
        <img
          src={skillIconUrl(heroId, kind)}
          alt=""
          draggable={false}
          decoding="async"
          onError={() => setFailed(true)}
          className={`pointer-events-none size-full object-cover ${dim ? "opacity-45 grayscale-[0.7]" : ""}`}
        />
      )}
    </span>
  );
}
