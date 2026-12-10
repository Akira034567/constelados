import { Check, ChevronRight, Lock, Sparkles, Star } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { eventProgress, eventStars, provaUnlocked, squadMagnitude } from "../game/core/event";
import { squadIds } from "../game/core/save";
import { BLESSING, blessedIn, EVENT_MILESTONES, eventAt, PROVA_NUMERALS, PROVA_RULES, PROVA_STAR_ASTROLABES, type EventDef, type Milestone, type ProvaDef } from "../game/data/events";
import { HEROES, type HeroId } from "../game/data/heroes";
import { startProva, useMeta } from "../store/meta";
import { Astrolabes, Elixirs, Fragments, Stars } from "../ui/bits";
import { haptic, sfx } from "../ui/feedback";
import { OngoingBattle } from "../ui/OngoingBattle";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { timeLeft, useNow } from "../ui/time";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";
import { FightPreview } from "./FightPreview";

/** A cor do Evento: o rosa holográfico do ★6. */
const TINT = "#ff9de2";
const MAX_STARS = 15;

/** O Evento no ar (o do destaque de agora) e o progresso do jogador nele. */
function useEvent() {
  const now = useNow();
  const event = eventAt(now);
  const stored = useMeta((s) => s.save.event);
  const progress = eventProgress({ event: stored }, event);
  return { now, event, progress };
}

/**
 * Evento: as cinco Provas do ★6 em destaque, com a bênção dos heróis do banner, os marcos de
 * estrelas e o relógio até o destaque trocar.
 */
export function EventScreen() {
  const { now, event, progress } = useEvent();
  const [preview, setPreview] = useState<ProvaDef | null>(null);
  const hero6 = HEROES[event.banner.hero6];
  const total = eventStars(progress);

  return (
    <>
      <TopBar back currencies={false} kicker={`Evento · termina em ${timeLeft(event.end, now)}`} title={`Provas de ${hero6.name}`} />
      <OngoingBattle className="interactive mx-4 mb-2" />
      <div className="interactive no-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pt-1 pb-28">
        <Tip id="event">
          Cada destaque do Observatório traz cinco <strong>Provas</strong> do ★6 dele. Os heróis do banner entram{" "}
          <strong className="text-[#ffb8ea]">abençoados</strong>, e a 3ª estrela pede um esquadrão leve: ★3 e ★4 têm vez.
        </Tip>
        <Header event={event} />
        <MilestoneTrack total={total} claimed={progress.claimed} />
        <div className="space-y-2">
          {event.provas.map((prova) => (
            <ProvaRow
              key={prova.index}
              prova={prova}
              stars={progress.stars[prova.index] ?? 0}
              open={provaUnlocked(progress, prova.index)}
              onPick={() => setPreview(prova)}
            />
          ))}
        </div>
      </div>
      <Sheet open={!!preview} onClose={() => setPreview(null)} maxHeight={0.9}>
        {preview && <ProvaPreview event={event} prova={preview} onClose={() => setPreview(null)} />}
      </Sheet>
    </>
  );
}

/** O ★6 do Evento, o banner dele e a bênção, com os rostos de quem a recebe. */
function Header({ event }: { event: EventDef }) {
  const roster = useMeta((s) => s.save.roster);
  const squad = useMeta((s) => s.save.squad);
  const inSquad = new Set<HeroId>(squadIds(squad));
  const hero6 = HEROES[event.banner.hero6];
  const blessed: HeroId[] = [event.banner.hero6, ...event.banner.heroes];
  return (
    <div className="panel relative overflow-hidden rounded-[26px] p-3">
      <div className="pointer-events-none absolute -top-16 -left-10 size-48 rounded-full opacity-40 blur-3xl" style={{ background: `radial-gradient(circle, ${TINT}, transparent 65%)` }} />
      <div className="relative flex items-center gap-3">
        <span className="holo shrink-0 rounded-[18px] p-[1.5px]">
          <Portrait heroId={hero6.id} framing="bust" className="size-[76px] rounded-[16.5px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="label truncate !text-[9.5px]" style={{ color: TINT }}>
            Banner {event.banner.name}
          </div>
          <div className="flex items-center gap-2">
            <span className="display holo-text truncate text-[24px] leading-tight">{hero6.name}</span>
            <Stars rarity={6} size={9} />
          </div>
          <p className="font-lore text-[14px] leading-snug text-dim italic">Cinco estrelas da constelação pedem prova de valor.</p>
        </div>
      </div>
      <div className="well relative mt-3 rounded-[18px] p-2.5">
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#ffc6ef]">
          <Sparkles size={13} /> Bênção: +{BLESSING.atk} ATQ e +{BLESSING.shield} de escudo
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {blessed.map((id) => {
            const owned = !!roster[id];
            return (
              <span key={id} className="relative" title={HEROES[id].name}>
                <Portrait
                  heroId={id}
                  framing="bust"
                  className={`size-10 rounded-full ring-2 ${inSquad.has(id) ? "ring-[#ff9de2]" : "ring-ink-900"} ${owned ? "" : "opacity-40 grayscale"}`}
                />
                {inSquad.has(id) && <span className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-[#ff9de2] text-[9px] font-black text-ink-950">✦</span>}
              </span>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-faint">Em cinza, os que você ainda não tem; com ✦, os que estão na formação.</p>
      </div>
    </div>
  );
}

function MilestoneReward({ m }: { m: Milestone }) {
  if (m.fragments) return <Fragments value={m.fragments} className="text-[12px]" />;
  if (m.astrolabes) return <Astrolabes value={m.astrolabes} className="text-[12px]" />;
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums">
      <Sparkles size={13} className="text-[#ff9de2]" aria-hidden="true" />
      {m.spark} Faísca
    </span>
  );
}

/** As estrelas somadas das cinco Provas e os três marcos no caminho. */
function MilestoneTrack({ total, claimed }: { total: number; claimed: number[] }) {
  return (
    <div className="panel rounded-[22px] px-3.5 pt-3 pb-2.5">
      <div className="flex items-center justify-between">
        <span className="label !text-[9.5px]">Estrelas do Evento</span>
        <span className="inline-flex items-center gap-1 text-[13px] font-bold tabular-nums">
          <Star size={12} className="fill-gold text-gold" /> {total}
          <span className="text-faint">/ {MAX_STARS}</span>
        </span>
      </div>
      <div className="relative mt-3 mb-1 h-2 rounded-full bg-star/10">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: "linear-gradient(90deg,#a993ff,#ff9de2)" }}
          initial={false}
          animate={{ width: `${(Math.min(total, MAX_STARS) / MAX_STARS) * 100}%` }}
        />
        {EVENT_MILESTONES.map((m) => {
          const reached = total >= m.stars;
          return (
            <span
              key={m.stars}
              className={`absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[9px] font-black ${reached ? "bg-[#ff9de2] text-ink-950" : "bg-ink-800 text-dim ring-1 ring-star/20"}`}
              style={{ left: `${Math.min(97, (m.stars / MAX_STARS) * 100)}%` }}
            >
              {m.stars}
            </span>
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {EVENT_MILESTONES.map((m, i) => {
          const got = claimed.includes(i);
          return (
            <div key={m.stars} className={`flex flex-col items-center gap-0.5 rounded-[12px] py-1.5 ${got ? "bg-[#ff9de2]/10" : "bg-star/[0.03]"}`}>
              <MilestoneReward m={m} />
              <span className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${got ? "text-[#ffc6ef]" : "text-faint"}`}>
                {got ? (
                  <>
                    <Check size={10} strokeWidth={3} /> Recebido
                  </>
                ) : (
                  `${m.stars} estrelas`
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProvaRow({ prova, stars, open, onPick }: { prova: ProvaDef; stars: number; open: boolean; onPick(): void }) {
  const won = stars > 0;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={() => {
        haptic("tap");
        sfx(open ? "select" : "error");
        onPick();
      }}
      className={`panel flex w-full items-center gap-3 rounded-[20px] p-2.5 pr-3 text-left ${open ? "" : "opacity-60"}`}
      aria-label={`Prova ${PROVA_NUMERALS[prova.index]}: ${prova.name}${open ? (won ? `, ${stars} estrelas` : "") : " (fechada)"}`}
    >
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-full ${won ? "btn-gold" : open ? "panel" : "well text-faint"}`}
        style={open && !won ? { boxShadow: `inset 0 0 0 2px ${TINT}, 0 0 20px -4px ${TINT}` } : undefined}
      >
        {open ? <span className="display text-[17px] leading-none">{PROVA_NUMERALS[prova.index]}</span> : <Lock size={15} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="display block truncate text-[17px] leading-tight">{prova.name}</span>
        <span className="mt-0.5 block text-[11px] text-dim">
          Nv {prova.level} · Magnitude até {prova.magnitudeCap}
        </span>
      </span>
      {won ? (
        <span className="flex shrink-0 gap-px" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <Star key={n} size={14} className={n <= stars ? "fill-gold text-gold" : "text-star/20"} />
          ))}
        </span>
      ) : (
        open && (
          <span className="flex shrink-0 flex-col items-end gap-0.5 text-[11.5px]">
            <Fragments value={prova.fragments} />
            <Astrolabes value={prova.astrolabes} />
          </span>
        )
      )}
      <ChevronRight size={16} className="shrink-0 text-faint" />
    </motion.button>
  );
}

function ProvaPreview({ event, prova, onClose }: { event: EventDef; prova: ProvaDef; onClose(): void }) {
  const stored = useMeta((s) => s.save.event);
  const magnitude = useMeta((s) => squadMagnitude(s.save));
  const squad = useMeta((s) => s.save.squad);
  const progress = eventProgress({ event: stored }, event);
  const stars = progress.stars[prova.index] ?? 0;
  const won = stars > 0;
  const blessed = squadIds(squad).filter((id) => blessedIn(event, id));
  const light = magnitude <= prova.magnitudeCap;

  return (
    <FightPreview
      kicker={`Evento · Prova ${PROVA_NUMERALS[prova.index]}`}
      tint={TINT}
      title={prova.name}
      level={prova.level}
      turnGoal={prova.turnGoal}
      encounterId={prova.encounterId}
      chips={<span className="rounded-full bg-[#ff9de2]/10 px-2 py-0.5 text-[#ffc6ef] ring-1 ring-[#ff9de2]/25">Magnitude até {prova.magnitudeCap}</span>}
      note={
        <div className="mt-2 flex items-start gap-2.5 rounded-[16px] bg-[#ff9de2]/[0.07] px-3 py-2.5 text-[12.5px] leading-snug ring-1 ring-[#ff9de2]/20">
          <Sparkles size={16} className="mt-px shrink-0 text-[#ff9de2]" />
          <span>
            <span className="font-bold text-[#ffc6ef]">
              Bênção: +{BLESSING.atk} ATQ e +{BLESSING.shield} de escudo
            </span>
            <span className="block text-dim">
              {blessed.length > 0
                ? `Abençoados na formação: ${blessed.map((id) => HEROES[id].name).join(", ")}.`
                : `Nenhum herói do banner ${event.banner.name} na formação.`}
            </span>
          </span>
        </div>
      }
      squadExtra={
        <div className={`mt-0.5 text-[11px] font-semibold ${light ? "text-heal" : "text-gold-soft"}`}>
          Magnitude {magnitude} (teto {prova.magnitudeCap})
        </div>
      }
      stars={stars}
      rules={PROVA_RULES(prova).map((label, i) => ({
        label,
        bonus: i > 0 ? <Astrolabes value={PROVA_STAR_ASTROLABES} className="text-[12px]" /> : undefined,
      }))}
      reward={{
        label: won ? "Repetir" : "Primeira vitória",
        items: won ? (
          <Elixirs value={prova.replayElixirs} />
        ) : (
          <>
            <Fragments value={prova.fragments} />
            <Astrolabes value={prova.astrolabes} />
          </>
        ),
      }}
      open={provaUnlocked(progress, prova.index)}
      lockedLabel="Vença a Prova anterior"
      start={() => startProva(prova.index)}
      onClose={onClose}
    />
  );
}
