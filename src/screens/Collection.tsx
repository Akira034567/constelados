import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import type { HeroClass, Rarity } from "../game/core/types";
import { CLASS_LABEL, hasClass, HEROES, HERO_IDS } from "../game/data/heroes";
import { useMeta } from "../store/meta";
import { CLASS_ICON } from "../ui/bits";
import { haptic } from "../ui/feedback";
import { HeroCard } from "../ui/HeroCard";
import { TopBar } from "../ui/TopBar";

type RarityFilter = "all" | Rarity;
const RARITIES: RarityFilter[] = ["all", 6, 5, 4, 3];

export function Collection() {
  const roster = useMeta((s) => s.save.roster);
  const go = useNav((s) => s.go);
  const [rarity, setRarity] = useState<RarityFilter>("all");
  const [cls, setCls] = useState<HeroClass | null>(null);
  const owned = HERO_IDS.filter((id) => roster[id]).length;

  const visible = HERO_IDS.filter((id) => (rarity === "all" || HEROES[id].rarity === rarity) && (!cls || hasClass(HEROES[id], cls))).sort(
    (a, b) => HEROES[b].rarity - HEROES[a].rarity || Number(!!roster[b]) - Number(!!roster[a]),
  );

  return (
    <>
      <TopBar kicker="Constelações despertas" title={`Coleção ${owned}/${HERO_IDS.length}`} />

      <div className="interactive space-y-2 px-4 pb-3">
        {/* Raridade: controle segmentado, com a pílula deslizando para a escolhida. */}
        <div className="well grid grid-cols-5 rounded-full p-1" role="radiogroup" aria-label="Raridade">
          {RARITIES.map((r) => {
            const on = rarity === r;
            return (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  haptic("tap");
                  setRarity(r);
                }}
                className={`relative h-9 rounded-full text-[13px] font-bold transition-colors ${on ? "text-ink-950" : "text-dim"}`}
              >
                {on && <motion.span layoutId="rarity-pill" className="btn-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 520, damping: 38 }} />}
                <span className="relative">{r === "all" ? "Todos" : `${r}★`}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Classe">
          {(Object.keys(CLASS_LABEL) as HeroClass[]).map((c) => {
            const Icon = CLASS_ICON[c];
            const on = cls === c;
            return (
              <button
                key={c}
                type="button"
                aria-label={CLASS_LABEL[c]}
                aria-pressed={on}
                onClick={() => {
                  haptic("tap");
                  setCls(on ? null : c);
                }}
                className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[11px] font-semibold transition-colors ${
                  on ? "bg-star text-ink-950" : "btn-ghost-line text-dim"
                }`}
              >
                <Icon size={14} />
                {on && <span>{CLASS_LABEL[c]}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-28">
        <div className="grid grid-cols-3 gap-2.5">
          {visible.map((id, i) => (
            <motion.div key={id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 9) * 0.03 }}>
              <HeroCard
                heroId={id}
                owned={!!roster[id]}
                awakening={roster[id]?.awakening ?? 0}
                level={roster[id]?.level}
                ascension={roster[id]?.ascension}
                onClick={() => go("hero", { heroId: id })}
              />
            </motion.div>
          ))}
        </div>
        {visible.length === 0 && <p className="mt-10 text-center text-sm text-dim">Nenhuma constelação com esse filtro.</p>}
      </div>
    </>
  );
}
