import { motion } from "motion/react";
import { CLASS_LABEL, HEROES, MAX_AWAKENING, type HeroId } from "../game/data/heroes";
import { CLASS_ICON, LevelPill, RARITY_COLOR, Stars } from "./bits";
import { ConstellationArt } from "./ConstellationArt";
import { haptic, sfx } from "./feedback";

interface Props {
  heroId: HeroId;
  owned: boolean;
  awakening?: number;
  onClick?(): void;
  compact?: boolean;
  selected?: boolean;
  badge?: string;
  /** Nível e Ascensão: aparecem no canto de cima, à esquerda (se não houver `badge`). */
  level?: number;
  ascension?: number;
  /** Vaga da formação (0–3): troca o ícone da classe pelo número da vaga. */
  slot?: number;
}

export function HeroCard({ heroId, owned, awakening = 0, onClick, compact = false, selected = false, badge, level, ascension = 0, slot }: Props) {
  const def = HEROES[heroId];
  const Icon = CLASS_ICON[def.cls];
  const frame = def.rarity === 6 ? "holo" : "";
  return (
    <motion.button
      type="button"
      layout
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 600, damping: 32 }}
      onClick={() => {
        haptic("tap");
        sfx("select");
        onClick?.();
      }}
      className={`interactive relative rounded-[18px] p-[2px] text-left ${frame} ${selected ? "ring-2 ring-gold ring-offset-2 ring-offset-ink-950" : ""}`}
      style={def.rarity === 6 ? undefined : { background: owned ? `linear-gradient(160deg, ${RARITY_COLOR[def.rarity]}, ${RARITY_COLOR[def.rarity]}33)` : "#1b2147" }}
      aria-label={owned ? `${def.name}, ${def.rarity} estrelas` : "Herói não despertado"}
    >
      <div className="relative overflow-hidden rounded-[16px] bg-ink-950">
        <ConstellationArt heroId={heroId} dim={!owned} lit={awakening} className="block aspect-square w-full" />
        {badge ? (
          <span className="absolute top-1.5 left-1.5 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-ink-950">{badge}</span>
        ) : (
          owned && level !== undefined && <LevelPill level={level} ascension={ascension} compact={compact} className="absolute top-1.5 left-1.5" />
        )}
        {owned && slot !== undefined ? (
          <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-extrabold text-ink-950" aria-label={`Vaga ${slot + 1}`}>
            {slot + 1}
          </span>
        ) : (
          owned && (
            <span className={`absolute top-1.5 right-1.5 grid place-items-center rounded-full bg-ink-950/70 ${compact ? "size-5" : "size-6"}`}>
              <Icon size={compact ? 11 : 13} className="text-star" aria-label={CLASS_LABEL[def.cls]} />
            </span>
          )
        )}
        <div className={`bg-gradient-to-t from-ink-950 via-ink-950/90 to-transparent px-2 pb-2 ${compact ? "pt-3" : "pt-5"} absolute inset-x-0 bottom-0`}>
          <div className={`truncate font-bold leading-tight ${compact ? "text-xs" : "text-sm"} ${owned ? "text-star" : "text-faint"}`}>{owned ? def.name : "???"}</div>
          <div className="flex items-center justify-between">
            <Stars rarity={def.rarity} size={compact ? 8 : 10} />
            {owned && !compact && awakening > 0 && (
              <span className="text-[10px] font-semibold text-gold-soft">
                {awakening}/{MAX_AWAKENING}
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.button>
  );
}
