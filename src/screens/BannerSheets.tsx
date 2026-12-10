import { Check } from "lucide-react";
import { useRef } from "react";
import { useNav } from "../app/nav";
import type { Rarity } from "../game/core/types";
import { BANNERS, COMMON_HEROES, nextWindowOf, ROTATION, upcoming, type BannerDef, type BannerWindow } from "../game/data/banners";
import { classLabel, HEROES, RARITY_LABEL, type HeroId } from "../game/data/heroes";
import { useMeta } from "../store/meta";
import { CLASS_ICON, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait, rarityRing } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { lastDay, shortDate, timeLeft, useNow } from "../ui/time";

/** "7 dez – 20 dez". */
const range = (w: BannerWindow) => `${shortDate(w.start)} – ${shortDate(lastDay(w.end))}`;

/** Quando o banner está ou volta ao destaque. */
function whenLine(bannerId: HeroId, now: Date): string {
  const w = nextWindowOf(bannerId, now);
  return w.start <= now ? `Em destaque agora · termina em ${timeLeft(w.end, now)}` : `Volta ao destaque de ${range(w)}`;
}

// ------------------------------------------------------------------ quem está no banner

interface BannerSheetProps {
  banner: BannerDef | null;
  onClose(): void;
  /** Botão no pé da folha (a escolha da Estreia usa). */
  action?: { label: string; onClick(banner: BannerDef): void };
  /** Esconde a linha de quando o banner volta (na Estreia ela não importa). */
  hideWhen?: boolean;
}

export function BannerSheet({ banner, onClose, action, hideWhen = false }: BannerSheetProps) {
  // Guarda o último banner para a folha sair animando com o conteúdo.
  const last = useRef(banner);
  if (banner) last.current = banner;
  const shown = last.current;
  const now = useNow();
  return (
    <Sheet open={!!banner} onClose={onClose} title={shown?.name} maxHeight={0.9}>
      {shown && (
        <>
          <p className="font-lore -mt-1 text-[16px] leading-snug text-dim italic">{shown.lore}</p>
          {!hideWhen && <p className="mt-1.5 text-[12px] font-semibold text-gold">{whenLine(shown.id, now)}</p>}
          <BannerRoster banner={shown} />
          {action && (
            <div className="sticky bottom-0 -mx-5 mt-2 bg-gradient-to-t from-ink-900 via-ink-900/95 to-transparent px-5 pt-5 pb-1">
              <Button variant="gold" className="w-full" sound="confirm" onClick={() => action.onClick(shown)}>
                <span className="display text-[17px]">{action.label}</span>
              </Button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

function BannerRoster({ banner }: { banner: BannerDef }) {
  const six = HEROES[banner.hero6];
  const Icon = CLASS_ICON[six.cls];
  return (
    <div className="mt-4 space-y-5">
      <HeroLink heroId={six.id} className="holo flex w-full items-stretch rounded-[20px] p-[1.5px] text-left">
        <span className="flex w-full items-center gap-3.5 rounded-[18.5px] bg-ink-950/90 p-2 pr-4">
          <Portrait heroId={six.id} framing="full" className="aspect-[3/4] w-[84px] shrink-0 rounded-[14px]" />
          <span className="min-w-0 flex-1">
            <span className="label block !text-[9.5px] !text-gold">O ★6 do banner</span>
            <span className="display holo-text block truncate text-[26px] leading-tight">{six.name}</span>
            <span className="font-lore block truncate text-[15px] text-star/80 italic">{six.title}</span>
            <span className="mt-1 flex items-center gap-2 text-[12px] text-dim">
              <Stars rarity={6} size={9} />
              <Icon size={12} /> {classLabel(six)}
            </span>
          </span>
          <OwnedMark heroId={six.id} />
        </span>
      </HeroLink>
      <RosterGroup rarity={5} ids={banner.pool[5]} cols="grid-cols-3" />
      <RosterGroup rarity={4} ids={banner.pool[4]} cols="grid-cols-4" />
      <RosterGroup rarity={3} ids={COMMON_HEROES} cols="grid-cols-5" note="As mesmas em todos os banners." />
    </div>
  );
}

function RosterGroup({ rarity, ids, cols, note }: { rarity: Rarity; ids: HeroId[]; cols: string; note?: string }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2">
        <Stars rarity={rarity} size={10} />
        <span className="label !text-[10px]">{RARITY_LABEL[rarity]}</span>
        {note && <span className="ml-auto text-[11px] text-faint">{note}</span>}
      </div>
      <div className={`grid gap-2 ${cols}`}>
        {ids.map((id) => (
          <HeroTile key={id} heroId={id} small={rarity === 3} />
        ))}
      </div>
    </section>
  );
}

function HeroTile({ heroId, small }: { heroId: HeroId; small: boolean }) {
  const def = HEROES[heroId];
  return (
    <HeroLink heroId={heroId} className="relative block rounded-[14px] p-[1.5px] text-left" style={rarityRing(def.rarity)}>
      <span className="relative block overflow-hidden rounded-[12.5px] bg-ink-950">
        <Portrait heroId={heroId} framing="bust" className="aspect-square w-full" />
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/80 to-transparent px-1 pt-3 pb-1 text-center">
          <span className={`display block truncate leading-tight ${small ? "text-[9.5px]" : "text-[11.5px]"}`}>{def.name}</span>
        </span>
        <OwnedMark heroId={heroId} corner />
      </span>
    </HeroLink>
  );
}

/** Um ✓ dourado em quem o jogador já tem. */
function OwnedMark({ heroId, corner = false }: { heroId: HeroId; corner?: boolean }) {
  const owned = useMeta((s) => !!s.save.roster[heroId]);
  if (!owned) return null;
  return (
    <span
      className={`grid size-[18px] shrink-0 place-items-center rounded-full bg-gold text-ink-950 shadow-[0_0_8px_rgba(237,197,107,0.5)] ${corner ? "absolute top-1 right-1" : ""}`}
      aria-label="Já despertado"
    >
      <Check size={11} strokeWidth={3.5} />
    </span>
  );
}

function HeroLink({ heroId, className, style, children }: { heroId: HeroId; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const go = useNav((s) => s.go);
  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-label={`${HEROES[heroId].name}, ${HEROES[heroId].rarity} estrelas`}
      onClick={() => {
        haptic("tap");
        sfx("select");
        go("hero", { heroId });
      }}
    >
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ calendário

/** Todos os banners na ordem do destaque: o de agora e os próximos, com as datas. */
export function CalendarSheet({ open, onClose, onOpen }: { open: boolean; onClose(): void; onOpen(banner: BannerDef): void }) {
  const now = useNow();
  const windows = upcoming(now);
  return (
    <Sheet open={open} onClose={onClose} title="Calendário do céu" maxHeight={0.9}>
      <p className="-mt-1 text-[13px] leading-snug text-dim">
        O destaque muda a cada 14 dias, igual para todo mundo. Toque num banner para ver quem está nele.
      </p>
      <ol className="mt-3 space-y-2">
        {windows.map((w, i) => (
          <li key={w.banner.id}>
            <BannerRow banner={w.banner} onClick={() => onOpen(w.banner)} live={i === 0}>
              {i === 0 ? <span className="text-gold">Agora · termina em {timeLeft(w.end, now)}</span> : range(w)}
            </BannerRow>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

function BannerRow({ banner, onClick, live = false, children }: { banner: BannerDef; onClick(): void; live?: boolean; children: React.ReactNode }) {
  const six = HEROES[banner.hero6];
  const fives = banner.pool[5].map((id) => HEROES[id].name).join(" e ");
  return (
    <button
      type="button"
      onClick={() => {
        haptic("tap");
        sfx("select");
        onClick();
      }}
      className={`flex w-full items-center gap-3 rounded-[18px] p-2 pr-3 text-left ${live ? "glass ring-1 ring-gold/40" : "well"}`}
    >
      <span className="holo shrink-0 rounded-[13px] p-[1.5px]">
        <Portrait heroId={six.id} framing="bust" className="size-[52px] rounded-[11.5px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-semibold text-dim tabular-nums">{children}</span>
        <span className="display block truncate text-[16px] leading-tight">{banner.name}</span>
        <span className="block truncate text-[11.5px] text-dim">
          <span className="holo-text font-bold">{six.name}</span> · {fives}
        </span>
      </span>
    </button>
  );
}

// ------------------------------------------------------------------ escolha da Estreia

/** Os 15 banners para a conta nova escolher a Estreia. */
export function StarterSheet({ open, onClose, onOpen }: { open: boolean; onClose(): void; onOpen(banner: BannerDef): void }) {
  const chosen = useMeta((s) => s.save.gacha.starter.bannerId);
  return (
    <Sheet open={open} onClose={onClose} title="Escolha sua Estreia" maxHeight={0.92}>
      <p className="-mt-1 text-[13px] leading-snug text-dim">
        Uma vez só, e só sua: 50 puxadas no banner que você escolher, com ★6 e ★5 em dobro. O ★6 dele chega até a 50ª.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {ROTATION.map((id) => {
          const banner = BANNERS[id]!;
          const six = HEROES[banner.hero6];
          const picked = chosen === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={`${banner.name}: ${six.name}`}
              onClick={() => {
                haptic("tap");
                sfx("select");
                onOpen(banner);
              }}
              className={`holo relative rounded-[16px] p-[1.5px] text-left ${picked ? "shadow-[0_0_0_2px_#05070f,0_0_0_3.5px_#edc56b]" : ""}`}
            >
              <span className="relative block overflow-hidden rounded-[14.5px] bg-ink-950">
                <Portrait heroId={six.id} framing="full" className="aspect-[3/4] w-full" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/85 to-transparent px-1.5 pt-6 pb-1.5">
                  <span className="display holo-text block truncate text-[14px] leading-tight">{six.name}</span>
                  <span className="block truncate text-[9.5px] leading-tight text-dim">{banner.name}</span>
                </span>
                {picked && <span className="btn-gold absolute top-1.5 left-1.5 rounded-full px-1.5 py-px text-[9px] font-extrabold tracking-wide">ESCOLHIDA</span>}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
