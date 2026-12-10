import { ChevronUp, Lock, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { DEPLOY, GRID_W } from "../game/core/battle";
import { squadIds, type Squad as Formation } from "../game/core/save";
import { FAMILY_BONUS, FAMILY_LABEL, HEROES, HERO_IDS, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { setSquad, useMeta } from "../store/meta";
import { LevelPill, RARITY_COLOR } from "../ui/bits";
import { haptic, sfx } from "../ui/feedback";
import { HeroCard } from "../ui/HeroCard";
import { Portrait } from "../ui/Portrait";
import { TopBar } from "../ui/TopBar";

/** Vaga em que o dedo soltou a carta arrastada, se houver. */
function slotAt(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const slot = (el as HTMLElement).dataset?.slot;
    if (slot !== undefined) return Number(slot);
  }
  return null;
}

/** As duas fileiras de baixo do tabuleiro, onde o esquadrão entra. A de cima é a mais perto dos inimigos. */
const DEPLOY_ROWS = [...new Set(DEPLOY.map((p) => p.y))].sort((a, b) => a - b);

export function Squad() {
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const run = useMeta((s) => s.save.run);
  // Durante a expedição os membros ficam travados, mas as posições podem trocar entre as lutas.
  const locked = run?.status === "active";
  const [picked, setPicked] = useState<number | null>(null);
  const members = squadIds(squad);
  const owned = HERO_IDS.filter((id) => roster[id]).sort((a, b) => HEROES[b].rarity - HEROES[a].rarity || (roster[b]?.level ?? 1) - (roster[a]?.level ?? 1));
  const magnitude = members.reduce((sum, id) => sum + MAGNITUDE[HEROES[id].rarity], 0);
  const families = new Map<string, number>();
  for (const id of members) families.set(HEROES[id].family, (families.get(HEROES[id].family) ?? 0) + 1);

  const commit = (next: Formation) => {
    setSquad(next);
    setPicked(null);
    haptic("select");
    sfx("select");
  };

  /**
   * Põe o herói na vaga. Se ele já está na formação, troca de lugar com quem estiver lá (ou só se
   * muda, se a vaga estiver vazia). Se está fora, substitui o ocupante.
   */
  const place = (heroId: HeroId, slot: number) => {
    const next = [...squad];
    const from = next.indexOf(heroId);
    if (from === slot) return;
    if (from >= 0) {
      [next[from], next[slot]] = [next[slot] ?? null, next[from] ?? null];
    } else {
      if (locked) return sfx("error");
      next[slot] = heroId;
    }
    commit(next);
  };

  /** Toque numa vaga: escolhe, desiste, ou troca com a vaga escolhida antes. */
  const tapSlot = (slot: number) => {
    if (picked === null) {
      if (!squad[slot]) return sfx("error");
      setPicked(slot);
      haptic("select");
      sfx("select");
      return;
    }
    if (picked === slot) return setPicked(null);
    const heroId = squad[picked];
    if (heroId) place(heroId, slot);
  };

  /** Toque na carta da coleção: entra na primeira vaga livre, ou sai (a vaga fica vazia). */
  const toggle = (heroId: HeroId) => {
    if (locked) return sfx("error");
    const next = [...squad];
    const at = next.indexOf(heroId);
    if (at >= 0) {
      if (members.length === 1) return sfx("error");
      next[at] = null;
    } else {
      const free = picked !== null && !next[picked] ? picked : next.indexOf(null);
      if (free < 0) return sfx("error");
      next[free] = heroId;
    }
    commit(next);
  };

  return (
    <>
      <TopBar kicker={`${members.length} de 4 vagas`} title="Esquadrão" />
      {/* Painel de vidro: o texto continua legível com o esquadrão 3D passando por trás. */}
      <div className="glass interactive mx-3 rounded-[24px] px-3 pt-3 pb-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="label">Formação</span>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.16em] text-danger/80 uppercase">
            <ChevronUp size={13} strokeWidth={2.4} /> Inimigos
          </span>
        </div>
        {/* As duas fileiras de baixo do tabuleiro, casa por casa: cada vaga é onde o herói entra na luta. */}
        <div className="well grid gap-1.5 rounded-[18px] p-1.5" style={{ gridTemplateColumns: `repeat(${GRID_W}, minmax(0, 1fr))` }}>
          {DEPLOY_ROWS.flatMap((y) =>
            Array.from({ length: GRID_W }, (_, x) => {
              const slot = DEPLOY.findIndex((p) => p.x === x && p.y === y);
              if (slot < 0) return <div key={`${x}:${y}`} className="aspect-square rounded-[12px] border border-dashed border-star/[0.07]" aria-hidden="true" />;
              return <SlotCard key={`${x}:${y}`} slot={slot} heroId={squad[slot] ?? null} picked={picked === slot} onTap={() => tapSlot(slot)} onDrop={place} />;
            }),
          )}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="well shrink-0 rounded-full px-2.5 py-1 text-dim">
            Magnitude <span className="text-star">{magnitude}</span>
          </span>
          {[...families.entries()].map(([family, n]) => (
            <span key={family} className={`shrink-0 rounded-full px-2.5 py-1 ${n >= 2 ? "bg-cyan/12 text-cyan ring-1 ring-cyan/25" : "well text-dim"}`}>
              {n >= 2 ? FAMILY_BONUS[family as keyof typeof FAMILY_BONUS] : `${FAMILY_LABEL[family as keyof typeof FAMILY_LABEL]} ${n}/2`}
            </span>
          ))}
        </div>
        <p className={`mt-2 text-[12px] leading-snug ${picked !== null ? "font-semibold text-gold-soft" : "text-dim"}`}>
          {picked !== null
            ? "Toque em outra vaga para trocar as posições."
            : locked
              ? "Na expedição dá para trocar só as posições; vale na próxima luta."
              : "Cada vaga é a casa onde o herói entra na luta. Toque em duas para trocar."}
        </p>
      </div>

      {/* O esquadrão em 3D aparece aqui no meio, na mesma formação. */}
      <div className="min-h-4 flex-1" />

      <div className="glass interactive no-scrollbar max-h-[34%] overflow-y-auto rounded-t-[28px] !border-b-0 px-4 pt-3.5 pb-28">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="label">Seus heróis</span>
          <span className="inline-flex items-center gap-1 text-[11px] text-dim">
            {locked ? (
              <>
                <Lock size={11} /> Travado na expedição
              </>
            ) : (
              "Toque para entrar ou sair · arraste até uma vaga"
            )}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {owned.map((id) => {
            const slot = squad.indexOf(id);
            return (
              <motion.div
                key={id}
                drag={!locked}
                dragSnapToOrigin
                dragElastic={0.6}
                whileDrag={{ scale: 1.08, zIndex: 50 }}
                onDragEnd={(_, info) => {
                  const target = slotAt(info.point.x - window.scrollX, info.point.y - window.scrollY);
                  if (target !== null) place(id, target);
                }}
                className={`relative touch-none ${locked && slot < 0 ? "opacity-45" : ""}`}
              >
                <HeroCard
                  heroId={id}
                  owned
                  awakening={roster[id]?.awakening}
                  level={roster[id]?.level ?? 1}
                  ascension={roster[id]?.ascension}
                  slot={slot >= 0 ? slot : undefined}
                  compact
                  selected={slot >= 0}
                  onClick={() => toggle(id)}
                />
              </motion.div>
            );
          })}
        </div>
      </div>
    </>
  );
}

interface SlotProps {
  slot: number;
  heroId: HeroId | null;
  picked: boolean;
  onTap(): void;
  onDrop(heroId: HeroId, slot: number): void;
}

/** Uma vaga da formação: arrasta para outra vaga para trocar; toque escolhe para trocar. */
function SlotCard({ slot, heroId, picked, onTap, onDrop }: SlotProps) {
  const owned = useMeta((s) => (heroId ? s.save.roster[heroId] : undefined));
  const def = heroId ? HEROES[heroId] : null;
  return (
    <motion.button
      type="button"
      data-slot={slot}
      drag={!!heroId}
      dragSnapToOrigin
      dragElastic={0.6}
      whileDrag={{ scale: 1.1, zIndex: 50 }}
      whileTap={{ scale: 0.95 }}
      onDragEnd={(_, info) => {
        const target = slotAt(info.point.x - window.scrollX, info.point.y - window.scrollY);
        if (heroId && target !== null && target !== slot) onDrop(heroId, target);
      }}
      onClick={onTap}
      className={`interactive relative aspect-square touch-none overflow-hidden rounded-[12px] ${
        def ? "" : "border border-dashed border-gold/35 bg-gold/[0.04]"
      } ${picked ? "shadow-[0_0_0_2px_#05070f,0_0_0_3.5px_#edc56b,0_0_16px_rgba(237,197,107,0.5)]" : ""}`}
      style={def ? { boxShadow: picked ? undefined : `inset 0 0 0 1.5px ${RARITY_COLOR[def.rarity]}` } : undefined}
      aria-label={def ? `Vaga ${slot + 1}: ${def.name}${picked ? " (escolhida para trocar)" : ""}` : `Vaga ${slot + 1} livre`}
      aria-pressed={picked}
    >
      {heroId && def ? (
        <>
          <Portrait heroId={heroId} framing="bust" className="pointer-events-none !absolute inset-0" />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-ink-950 via-ink-950/75 to-transparent px-0.5 pt-4 pb-0.5">
            <span className="display block w-full truncate text-center text-[10.5px] leading-tight">{def.name}</span>
            {owned && <LevelPill level={owned.level} ascension={owned.ascension} compact className="!bg-transparent !py-0 !text-[8.5px] text-dim" />}
          </span>
          {picked && <span className="pointer-events-none absolute inset-0 rounded-[12px] ring-2 ring-gold ring-inset" />}
        </>
      ) : (
        <Plus className="pointer-events-none mx-auto text-gold/50" size={18} />
      )}
      <span className="pointer-events-none absolute top-1 left-1 grid size-[18px] place-items-center rounded-full bg-gold text-[10px] font-extrabold text-ink-950 shadow-[0_0_8px_rgba(237,197,107,0.5)]">
        {slot + 1}
      </span>
    </motion.button>
  );
}
