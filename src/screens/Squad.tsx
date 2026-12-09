import { Plus } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { DEPLOY, GRID_W } from "../game/core/battle";
import { squadIds, type Squad as Formation } from "../game/core/save";
import { FAMILY_BONUS, FAMILY_LABEL, HEROES, HERO_IDS, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { setSquad, useMeta } from "../store/meta";
import { LevelPill, RARITY_COLOR } from "../ui/bits";
import { ConstellationArt } from "../ui/ConstellationArt";
import { haptic, sfx } from "../ui/feedback";
import { HeroCard } from "../ui/HeroCard";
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
      <TopBar title="Esquadrão" />
      {/* Painel de vidro: o texto continua legível com o esquadrão 3D passando por trás. */}
      <div className="glass interactive mx-3 rounded-3xl px-3 pt-2.5 pb-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold tracking-widest text-dim uppercase">
          <span>Formação</span>
          <span className="text-danger/80">↑ inimigos</span>
        </div>
        {/* As duas fileiras de baixo do tabuleiro, casa por casa: cada vaga é onde o herói entra na luta. */}
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${GRID_W}, minmax(0, 1fr))` }}>
          {DEPLOY_ROWS.flatMap((y) =>
            Array.from({ length: GRID_W }, (_, x) => {
              const slot = DEPLOY.findIndex((p) => p.x === x && p.y === y);
              if (slot < 0) return <div key={`${x}:${y}`} className="rounded-xl border border-star/8 bg-star/[0.03]" aria-hidden="true" />;
              return <SlotCard key={`${x}:${y}`} slot={slot} heroId={squad[slot] ?? null} picked={picked === slot} onTap={() => tapSlot(slot)} onDrop={place} />;
            }),
          )}
        </div>
        <div className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto text-[11px] font-semibold whitespace-nowrap">
          <span className="shrink-0 rounded-full bg-ink-950/60 px-2.5 py-1">Magnitude {magnitude}</span>
          {[...families.entries()].map(([family, n]) => (
            <span key={family} className={`shrink-0 rounded-full px-2.5 py-1 ${n >= 2 && family !== "zodiaco" ? "bg-cyan/15 text-cyan" : "bg-ink-950/60 text-dim"}`}>
              {n >= 2 && family !== "zodiaco" ? FAMILY_BONUS[family as keyof typeof FAMILY_BONUS] : `${FAMILY_LABEL[family as keyof typeof FAMILY_LABEL]} ${n}/2`}
            </span>
          ))}
        </div>
        <p className={`mt-1.5 text-xs leading-snug ${picked !== null ? "font-semibold text-gold-soft" : "text-dim"}`}>
          {picked !== null
            ? "Toque em outra vaga para trocar as posições."
            : locked
              ? "Na expedição dá para trocar só as posições; vale na próxima luta."
              : "Cada vaga é a casa onde o herói entra na luta. Toque em duas vagas para trocar."}
        </p>
      </div>

      {/* O esquadrão em 3D aparece aqui no meio, na mesma formação. */}
      <div className="min-h-4 flex-1" />

      <div className="glass interactive no-scrollbar max-h-[34%] overflow-y-auto rounded-t-[28px] px-4 pt-3 pb-28">
        <p className="mb-2 text-xs text-dim">{locked ? "O esquadrão fica travado durante a expedição." : "Toque para entrar ou sair. Arraste uma carta até uma vaga."}</p>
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
                className="relative touch-none"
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
      className={`interactive relative aspect-square touch-none overflow-hidden rounded-xl border-2 bg-ink-950/50 ${
        def ? "border-solid" : "border-dashed border-star/20"
      } ${picked ? "ring-2 ring-gold ring-offset-2 ring-offset-ink-950" : ""}`}
      style={def ? { borderColor: RARITY_COLOR[def.rarity] } : undefined}
      aria-label={def ? `Vaga ${slot + 1}: ${def.name}${picked ? " (escolhida para trocar)" : ""}` : `Vaga ${slot + 1} livre`}
      aria-pressed={picked}
    >
      {heroId && def ? (
        <>
          <ConstellationArt heroId={heroId} className="pointer-events-none absolute inset-0 size-full" />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-ink-950 via-ink-950/80 px-0.5 pt-3 pb-0.5">
            <span className="block w-full truncate text-center text-[10px] leading-tight font-bold">{def.name}</span>
            {owned && <LevelPill level={owned.level} ascension={owned.ascension} compact className="!bg-transparent !py-0" />}
          </span>
        </>
      ) : (
        <Plus className="pointer-events-none mx-auto text-faint" size={18} />
      )}
      <span className="pointer-events-none absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-extrabold text-ink-950">{slot + 1}</span>
    </motion.button>
  );
}
