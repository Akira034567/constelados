import { useState } from "react";
import { useNav } from "../app/nav";
import type { HeroClass, Rarity } from "../game/core/types";
import { CLASS_LABEL, HEROES, HERO_IDS } from "../game/data/heroes";
import { useMeta } from "../store/meta";
import { CLASS_ICON } from "../ui/bits";
import { HeroCard } from "../ui/HeroCard";
import { TopBar } from "../ui/TopBar";

type RarityFilter = "all" | Rarity;

export function Collection() {
  const roster = useMeta((s) => s.save.roster);
  const go = useNav((s) => s.go);
  const [rarity, setRarity] = useState<RarityFilter>("all");
  const [cls, setCls] = useState<HeroClass | null>(null);
  const owned = HERO_IDS.filter((id) => roster[id]).length;

  const visible = HERO_IDS.filter((id) => (rarity === "all" || HEROES[id].rarity === rarity) && (!cls || HEROES[id].cls === cls)).sort(
    (a, b) => HEROES[b].rarity - HEROES[a].rarity || Number(!!roster[b]) - Number(!!roster[a]),
  );

  return (
    <>
      <TopBar title={`Coleção ${owned}/${HERO_IDS.length}`} />
      <div className="interactive no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
        {(["all", 6, 5, 4, 3] as RarityFilter[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRarity(r)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-bold transition-colors ${rarity === r ? "bg-star text-ink-950" : "glass text-dim"}`}
          >
            {r === "all" ? "Todos" : `${r}★`}
          </button>
        ))}
        <span className="mx-1 w-px shrink-0 bg-star/15" />
        {(Object.keys(CLASS_LABEL) as HeroClass[]).map((c) => {
          const Icon = CLASS_ICON[c];
          return (
            <button
              key={c}
              type="button"
              aria-label={CLASS_LABEL[c]}
              aria-pressed={cls === c}
              onClick={() => setCls(cls === c ? null : c)}
              className={`grid size-10 shrink-0 place-items-center rounded-full transition-colors ${cls === c ? "bg-star text-ink-950" : "glass text-dim"}`}
            >
              <Icon size={17} />
            </button>
          );
        })}
      </div>
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-28">
        <div className="grid grid-cols-3 gap-2.5">
          {visible.map((id) => (
            <HeroCard
              key={id}
              heroId={id}
              owned={!!roster[id]}
              awakening={roster[id]?.awakening ?? 0}
              level={roster[id]?.level}
              ascension={roster[id]?.ascension}
              onClick={() => go("hero", { heroId: id })}
            />
          ))}
        </div>
        {visible.length === 0 && <p className="mt-10 text-center text-dim">Nenhuma constelação com esse filtro.</p>}
      </div>
    </>
  );
}
