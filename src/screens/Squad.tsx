import { Plus, X } from "lucide-react";
import { motion } from "motion/react";
import { SQUAD_SIZE } from "../game/core/save";
import { FAMILY_BONUS, FAMILY_LABEL, HEROES, HERO_IDS, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { setSquad, useMeta } from "../store/meta";
import { RARITY_COLOR, Stars } from "../ui/bits";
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

export function Squad() {
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const run = useMeta((s) => s.save.run);
  const locked = run?.status === "active";
  const owned = HERO_IDS.filter((id) => roster[id]).sort((a, b) => HEROES[b].rarity - HEROES[a].rarity);
  const magnitude = squad.reduce((sum, id) => sum + MAGNITUDE[HEROES[id].rarity], 0);
  const families = new Map<string, number>();
  for (const id of squad) families.set(HEROES[id].family, (families.get(HEROES[id].family) ?? 0) + 1);

  /** Soltar numa vaga: quem já está no esquadrão troca de lugar; quem está fora substitui o ocupante. */
  const place = (heroId: HeroId, slot: number) => {
    if (locked) return;
    const next = [...squad];
    const from = next.indexOf(heroId);
    if (from >= 0) {
      if (slot >= next.length) return;
      [next[from], next[slot]] = [next[slot]!, next[from]!];
    } else if (slot < next.length) {
      next[slot] = heroId;
    } else {
      next.push(heroId);
    }
    setSquad(next.slice(0, SQUAD_SIZE));
    haptic("select");
    sfx("select");
  };

  const toggle = (heroId: HeroId) => {
    if (locked) return;
    if (squad.includes(heroId)) {
      if (squad.length === 1) return sfx("error");
      setSquad(squad.filter((id) => id !== heroId));
    } else if (squad.length < SQUAD_SIZE) {
      setSquad([...squad, heroId]);
    } else {
      return sfx("error");
    }
    haptic("select");
  };

  return (
    <>
      <TopBar title="Esquadrão" />
      <div className="px-4">
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: SQUAD_SIZE }, (_, i) => {
            const heroId = squad[i];
            const def = heroId ? HEROES[heroId] : null;
            return (
              <button
                key={i}
                type="button"
                data-slot={i}
                onClick={() => heroId && toggle(heroId)}
                className="interactive relative aspect-[3/4] overflow-hidden rounded-2xl border-2 border-dashed border-star/15 bg-ink-950/50"
                style={def ? { borderStyle: "solid", borderColor: RARITY_COLOR[def.rarity] } : undefined}
                aria-label={def ? `Tirar ${def.name} do esquadrão` : "Vaga livre"}
              >
                {heroId && def ? (
                  <>
                    <ConstellationArt heroId={heroId} className="pointer-events-none absolute inset-0 size-full" />
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 px-1 pt-4 pb-1 text-center">
                      <span className="block truncate text-xs font-bold">{def.name}</span>
                      <Stars rarity={def.rarity} size={7} />
                    </span>
                    {!locked && (
                      <span className="pointer-events-none absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-ink-950/80">
                        <X size={12} />
                      </span>
                    )}
                  </>
                ) : (
                  <Plus className="pointer-events-none mx-auto text-faint" />
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="glass rounded-full px-2.5 py-1">Magnitude {magnitude}</span>
          {[...families.entries()].map(([family, n]) => (
            <span key={family} className={`rounded-full px-2.5 py-1 ${n >= 2 && family !== "zodiaco" ? "bg-cyan/15 text-cyan" : "glass text-dim"}`}>
              {n >= 2 && family !== "zodiaco" ? FAMILY_BONUS[family as keyof typeof FAMILY_BONUS] : `${FAMILY_LABEL[family as keyof typeof FAMILY_LABEL]} ${n}/2`}
            </span>
          ))}
        </div>
        {locked && <p className="mt-2 text-xs text-gold-soft">O esquadrão fica travado durante a expedição.</p>}
      </div>

      {/* O esquadrão em 3D aparece aqui no meio. */}
      <div className="min-h-24 flex-1" />

      <div className="glass interactive no-scrollbar max-h-[38%] overflow-y-auto rounded-t-[28px] px-4 pt-3 pb-28">
        <p className="mb-2 text-xs text-dim">Toque para entrar ou sair. Arraste uma carta até uma vaga para trocar.</p>
        <div className="grid grid-cols-4 gap-2">
          {owned.map((id) => (
            <motion.div
              key={id}
              drag={!locked}
              dragSnapToOrigin
              dragElastic={0.6}
              whileDrag={{ scale: 1.08, zIndex: 50 }}
              onDragEnd={(_, info) => {
                const slot = slotAt(info.point.x - window.scrollX, info.point.y - window.scrollY);
                if (slot !== null) place(id, slot);
              }}
              className="relative touch-none"
            >
              <HeroCard heroId={id} owned awakening={roster[id]?.awakening} compact selected={squad.includes(id)} onClick={() => toggle(id)} />
            </motion.div>
          ))}
        </div>
      </div>
    </>
  );
}
