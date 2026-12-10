import { motion } from "motion/react";
import { CLASS_LABEL, HEROES, MAX_AWAKENING, type HeroId } from "../game/data/heroes";
import { CLASS_ICON, LevelPill, Stars } from "./bits";
import { haptic, sfx } from "./feedback";
import { Portrait, rarityRing } from "./Portrait";

interface Props {
  heroId: HeroId;
  owned: boolean;
  awakening?: number;
  onClick?(): void;
  /** Carta pequena (busto, quadrada): bandeja do Esquadrão. A normal é alta, de corpo inteiro. */
  compact?: boolean;
  selected?: boolean;
  badge?: string;
  /** Nível e Ascensão: aparecem no canto de cima, à esquerda (se não houver `badge`). */
  level?: number;
  ascension?: number;
  /** Vaga da formação (0–3): troca o ícone da classe pelo número da vaga. */
  slot?: number;
  /** Sem o som de toque (quem usa toca o próprio). */
  silent?: boolean;
}

/** Os seis Despertares como pontinhos: acesos em ouro. */
function AwakeningPips({ lit }: { lit: number }) {
  return (
    <span className="flex gap-[3px]" aria-label={`${lit} de ${MAX_AWAKENING} Despertares`}>
      {Array.from({ length: MAX_AWAKENING }, (_, i) => (
        <span key={i} className={`size-[5px] rotate-45 rounded-[1px] ${i < lit ? "bg-gold shadow-[0_0_5px_#edc56b]" : "bg-star/15"}`} />
      ))}
    </span>
  );
}

export function HeroCard({ heroId, owned, awakening = 0, onClick, compact = false, selected = false, badge, level, ascension = 0, slot, silent = false }: Props) {
  const def = HEROES[heroId];
  const Icon = CLASS_ICON[def.cls];
  const holo = def.rarity === 6 && owned;
  return (
    <motion.button
      type="button"
      layout
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 600, damping: 32 }}
      onClick={() => {
        if (!silent) {
          haptic("tap");
          sfx("select");
        }
        onClick?.();
      }}
      className={`interactive relative block w-full rounded-[18px] p-[1.5px] text-left ${holo ? "holo" : ""} ${
        selected ? "shadow-[0_0_0_2px_#05070f,0_0_0_3.5px_#edc56b,0_0_18px_rgba(237,197,107,0.45)]" : ""
      }`}
      style={owned ? (holo ? undefined : rarityRing(def.rarity)) : { background: "rgba(190,205,255,0.1)" }}
      aria-label={owned ? `${def.name}, ${def.rarity} estrelas` : "Herói não despertado"}
    >
      <div className={`relative overflow-hidden rounded-[16.5px] ${compact ? "aspect-square" : "aspect-[2/3]"}`}>
        <Portrait heroId={heroId} framing={compact ? "bust" : "full"} silhouette={!owned} constellation={!compact} className="!absolute inset-0" />
        {/* Faixa de leitura embaixo: o nome sempre legível sobre o retrato. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-ink-950 via-ink-950/80 to-transparent" />
        {badge ? (
          <span className="absolute top-1.5 left-1.5 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-ink-950">{badge}</span>
        ) : (
          owned && level !== undefined && <LevelPill level={level} ascension={ascension} compact={compact} className="absolute top-1.5 left-1.5 !bg-ink-950/75 ring-1 ring-star/10" />
        )}
        {owned && slot !== undefined ? (
          <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-extrabold text-ink-950 shadow-[0_0_10px_rgba(237,197,107,0.6)]" aria-label={`Vaga ${slot + 1}`}>
            {slot + 1}
          </span>
        ) : (
          owned &&
          !compact && (
            <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-ink-950/70 ring-1 ring-star/10">
              <Icon size={12} className="text-star/90" aria-label={CLASS_LABEL[def.cls]} />
            </span>
          )
        )}
        <div className={`absolute inset-x-0 bottom-0 ${compact ? "px-1.5 pb-1.5" : "px-2 pb-2"}`}>
          <div className={`display truncate leading-tight ${compact ? "text-[12px]" : "text-[15px]"} ${owned ? "text-star" : "text-faint"}`}>{owned ? def.name : "???"}</div>
          <div className="mt-0.5 flex items-center justify-between gap-1">
            <Stars rarity={def.rarity} size={compact ? 7 : 9} />
            {owned && !compact && <AwakeningPips lit={awakening} />}
          </div>
        </div>
      </div>
    </motion.button>
  );
}
