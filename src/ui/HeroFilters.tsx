import { ArrowDownWideNarrow, Check, ChevronDown, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { SaveData } from "../game/core/save";
import { HEROES, type HeroId } from "../game/data/heroes";
import { haptic } from "./feedback";

// Busca e ordem das listas de heróis (Coleção e menu de formação).

export type SortKey = "rarity" | "level" | "ascension";
const SORT_LABEL: Record<SortKey, string> = { rarity: "Raridade", level: "Nível", ascension: "Ascensão" };
const SORT_KEYS = Object.keys(SORT_LABEL) as SortKey[];

/** Sem acento e sem maiúscula: "orion" acha o Órion. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Filtro pelo nome: `query` vazia deixa passar todos. */
export function nameFilter(query: string): (id: HeroId) => boolean {
  const needle = fold(query.trim());
  return (id) => !needle || fold(HEROES[id].name).includes(needle);
}

/**
 * Ordem da lista: os heróis que o jogador tem vêm sempre primeiro; dentro de cada grupo, a ordem
 * escolhida e depois as outras duas. Empate fica na ordem do catálogo.
 */
export function heroOrder(roster: SaveData["roster"], sort: SortKey): (a: HeroId, b: HeroId) => number {
  return (a, b) => {
    const ra = roster[a];
    const rb = roster[b];
    if (!!ra !== !!rb) return ra ? -1 : 1;
    const byRarity = HEROES[b].rarity - HEROES[a].rarity;
    const byLevel = (rb?.level ?? 0) - (ra?.level ?? 0);
    const byAscension = (rb?.ascension ?? 0) - (ra?.ascension ?? 0);
    const keys = sort === "level" ? [byLevel, byAscension, byRarity] : sort === "ascension" ? [byAscension, byLevel, byRarity] : [byRarity, byLevel, byAscension];
    return keys.find((k) => k !== 0) ?? 0;
  };
}

/** Campo de busca pelo nome, em pílula, com o X para limpar. `compact`: mais baixo, para caber numa linha de título. */
export function SearchField({
  value,
  onChange,
  placeholder = "Buscar pelo nome",
  compact = false,
}: {
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  compact?: boolean;
}) {
  return (
    <label
      className={`well flex min-w-0 flex-1 items-center rounded-full pr-1 transition-shadow focus-within:shadow-[0_0_0_1px_rgba(237,197,107,0.45)] ${compact ? "h-8 gap-1.5 pl-2.5" : "h-9 gap-2 pl-3"}`}
    >
      <Search size={compact ? 13 : 14} className="shrink-0 text-dim" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Buscar pelo nome"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-star outline-none placeholder:text-faint"
      />
      {value && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => {
            haptic("tap");
            onChange("");
          }}
          className={`grid shrink-0 place-items-center rounded-full text-dim ${compact ? "size-6" : "size-7"}`}
        >
          <X size={compact ? 13 : 14} />
        </button>
      )}
    </label>
  );
}

/**
 * Botão da ordem: abre uma listinha com as três opções. `up` abre para cima (quando a lista está
 * no pé da tela, como a lista do menu de formação).
 */
export function SortMenu({
  value,
  onChange,
  up = false,
  compact = false,
  note,
}: {
  value: SortKey;
  onChange(s: SortKey): void;
  up?: boolean;
  /** Mais baixo, para caber numa linha de título. */
  compact?: boolean;
  note?: string;
}) {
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

  const shift = up ? 4 : -4;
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
        className={`flex items-center rounded-full font-semibold transition-colors ${compact ? "h-8 gap-1 pr-2 pl-2.5 text-[11.5px]" : "h-9 gap-1.5 pr-2.5 pl-3 text-[12px]"} ${
          open ? "bg-star/10 text-star" : "btn-ghost-line text-star"
        }`}
      >
        <ArrowDownWideNarrow size={compact ? 13 : 14} className="text-gold" />
        {SORT_LABEL[value]}
        <ChevronDown size={13} className={`text-dim transition-transform ${open !== up ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Ordenar por"
            initial={{ opacity: 0, y: shift, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: shift, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className={`absolute right-0 z-30 w-44 rounded-[18px] bg-ink-900/95 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] ring-1 ring-star/10 backdrop-blur-md ${
              up ? "bottom-full mb-1.5 origin-bottom-right" : "top-full mt-1.5 origin-top-right"
            }`}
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
                    haptic("tap");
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
            {note && <p className="px-2.5 pt-1.5 pb-1 text-[10.5px] leading-snug text-faint">{note}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
