import { ArrowDownWideNarrow, Check, ChevronDown, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useNav } from "../app/nav";
import type { HeroClass, Rarity } from "../game/core/types";
import { CLASS_LABEL, hasClass, HEROES, HERO_IDS, type HeroId } from "../game/data/heroes";
import { useMeta } from "../store/meta";
import { CLASS_ICON } from "../ui/bits";
import { haptic } from "../ui/feedback";
import { HeroCard } from "../ui/HeroCard";
import { TopBar } from "../ui/TopBar";

type RarityFilter = "all" | Rarity;
const RARITIES: RarityFilter[] = ["all", 6, 5, 4, 3];

type SortKey = "rarity" | "level" | "ascension";
const SORT_LABEL: Record<SortKey, string> = { rarity: "Raridade", level: "Nível", ascension: "Ascensão" };
const SORT_KEYS = Object.keys(SORT_LABEL) as SortKey[];

/** Sem acento e sem maiúscula: "orion" acha o Órion. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Os filtros ficam como o jogador deixou: abrir um herói e voltar não apaga a busca. */
const kept: { query: string; rarity: RarityFilter; cls: HeroClass | null; sort: SortKey } = { query: "", rarity: "all", cls: null, sort: "rarity" };

function useKept<K extends keyof typeof kept>(key: K) {
  const [value, setValue] = useState(kept[key]);
  const set = (next: (typeof kept)[K]) => {
    kept[key] = next;
    setValue(next);
  };
  return [value, set] as const;
}

export function Collection() {
  const roster = useMeta((s) => s.save.roster);
  const go = useNav((s) => s.go);
  const [query, setQuery] = useKept("query");
  const [rarity, setRarity] = useKept("rarity");
  const [cls, setCls] = useKept("cls");
  const [sort, setSort] = useKept("sort");
  const owned = HERO_IDS.filter((id) => roster[id]).length;

  // Os que o jogador tem vêm sempre primeiro; dentro de cada grupo, a ordem escolhida e depois as outras duas.
  const order = (a: HeroId, b: HeroId) => {
    const ra = roster[a];
    const rb = roster[b];
    if (!!ra !== !!rb) return ra ? -1 : 1;
    const byRarity = HEROES[b].rarity - HEROES[a].rarity;
    const byLevel = (rb?.level ?? 0) - (ra?.level ?? 0);
    const byAscension = (rb?.ascension ?? 0) - (ra?.ascension ?? 0);
    const keys = sort === "level" ? [byLevel, byAscension, byRarity] : sort === "ascension" ? [byAscension, byLevel, byRarity] : [byRarity, byLevel, byAscension];
    return keys.find((k) => k !== 0) ?? 0;
  };

  const needle = fold(query.trim());
  const visible = HERO_IDS.filter(
    (id) => (rarity === "all" || HEROES[id].rarity === rarity) && (!cls || hasClass(HEROES[id], cls)) && (!needle || fold(HEROES[id].name).includes(needle)),
  ).sort(order);

  return (
    <>
      <TopBar kicker="Constelações despertas" title={`Coleção ${owned}/${HERO_IDS.length}`} />

      <div className="interactive space-y-2 px-4 pb-3">
        <div className="flex items-center gap-2">
          <label className="well flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full pr-1 pl-3 transition-shadow focus-within:shadow-[0_0_0_1px_rgba(237,197,107,0.45)]">
            <Search size={14} className="shrink-0 text-dim" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar pelo nome"
              aria-label="Buscar pelo nome"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-star outline-none placeholder:text-faint"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => {
                  haptic("tap");
                  setQuery("");
                }}
                className="grid size-7 shrink-0 place-items-center rounded-full text-dim"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <SortMenu
            value={sort}
            onChange={(s) => {
              haptic("tap");
              setSort(s);
            }}
          />
        </div>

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
        {visible.length === 0 && (
          <p className="mt-10 text-center text-sm text-dim">{needle ? `Nenhuma constelação chamada “${query.trim()}” com esse filtro.` : "Nenhuma constelação com esse filtro."}</p>
        )}
      </div>
    </>
  );
}

/** Botão da ordem: abre uma listinha com as três opções. */
function SortMenu({ value, onChange }: { value: SortKey; onChange(s: SortKey): void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Toque fora fecha.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Ordenar por ${SORT_LABEL[value]}`}
        onClick={() => {
          haptic("tap");
          setOpen(!open);
        }}
        className={`flex h-9 items-center gap-1.5 rounded-full pr-2.5 pl-3 text-[12px] font-semibold transition-colors ${open ? "bg-star/10 text-star" : "btn-ghost-line text-star"}`}
      >
        <ArrowDownWideNarrow size={14} className="text-gold" />
        {SORT_LABEL[value]}
        <ChevronDown size={13} className={`text-dim transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Ordenar por"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute top-full right-0 z-30 mt-1.5 w-44 origin-top-right rounded-[18px] bg-ink-900/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] ring-1 ring-star/10 backdrop-blur-md"
          >
            <span className="label block px-2.5 pt-1 pb-1.5 !text-[9.5px]">Ordenar por</span>
            {SORT_KEYS.map((k) => {
              const on = k === value;
              return (
                <button
                  key={k}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    onChange(k);
                    setOpen(false);
                  }}
                  className={`flex h-9 w-full items-center justify-between rounded-[12px] px-2.5 text-[13px] font-semibold transition-colors ${
                    on ? "bg-gold/12 text-gold" : "text-star hover:bg-white/5"
                  }`}
                >
                  {SORT_LABEL[k]}
                  {on && <Check size={14} />}
                </button>
              );
            })}
            <p className="px-2.5 pt-1.5 pb-1 text-[10.5px] leading-snug text-faint">Os seus heróis vêm sempre primeiro.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
