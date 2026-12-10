import { Check, Lock, Swords, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { useNav } from "../app/nav";
import { nebulaDust, nebulaElixirs } from "../game/core/nebula";
import { squadMembers } from "../game/core/save";
import type { EnemyKind } from "../game/data/enemies";
import { ENCOUNTERS } from "../game/data/encounters";
import { NEBULAE, type NebulaDef } from "../game/data/nebulae";
import { loadBattle } from "../store/battle";
import { startNebula, useMeta } from "../store/meta";
import { Dust, Elixirs, LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { OngoingBattle } from "../ui/OngoingBattle";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";

/** A arte de cada Nebulosa (pintada por `scripts/render-nebulae.mjs`), em retrato 2:3. */
export const nebulaArtUrl = (id: string) => `${import.meta.env.BASE_URL}nebulae/${id}.webp`;

/** A cor de cada nuvem: rótulos, contornos e o brilho do cartão. */
const TINT: Record<string, string> = {
  lagoa: "#ff8fc7",
  caranguejo: "#ffab6b",
  aguia: "#7fe3d0",
  "cabeca-de-cavalo": "#ff7a86",
  carina: "#ffc277",
};

/** Duas propostas de tela, para comparar: `?neb=galeria` (lista) ou `?neb=carrossel` (uma por vez). */
type Layout = "galeria" | "carrossel";
const LAYOUT: Layout =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("neb") === "carrossel" ? "carrossel" : "galeria";

/** A tela avulsa (aberta de outros lugares, como a ficha do herói). */
export function Nebulae() {
  return (
    <>
      <TopBar back kicker="Onde as estrelas nascem" title="Nebulosas" />
      <OngoingBattle className="interactive mx-4 mb-2" />
      <NebulaList />
    </>
  );
}

// ------------------------------------------------------------------ dados de cada cartão

interface NebulaView {
  nebula: NebulaDef;
  index: number;
  open: boolean;
  /** A próxima a vencer pela primeira vez. */
  next: boolean;
  won: boolean;
  tint: string;
  /** Quem pode aparecer (cada entrada sorteia uma das lutas da nebulosa). */
  kinds: EnemyKind[];
  sizes: string;
  /** Nível dos inimigos menos o nível médio do esquadrão. */
  gap: number;
}

function useNebulaViews(): { views: NebulaView[]; avgLevel: number } {
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const cleared = useMeta((s) => s.save.progress.nebulaCleared);
  const members = squadMembers(squad);
  const avgLevel = Math.round(members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) / Math.max(1, members.length));
  const views = NEBULAE.map((nebula, index) => {
    const kinds = new Set<EnemyKind>();
    const counts = new Set<number>();
    for (const id of nebula.encounters) {
      const enc = ENCOUNTERS[id];
      if (!enc) continue;
      counts.add(enc.enemies.length);
      for (const e of enc.enemies) kinds.add(e.kind);
    }
    return {
      nebula,
      index,
      open: index <= cleared,
      next: index === cleared,
      won: index < cleared,
      tint: TINT[nebula.id] ?? "#a993ff",
      kinds: [...kinds],
      sizes: `${[...counts].sort((a, b) => a - b).join(" ou ")} inimigos`,
      gap: nebula.level - avgLevel,
    };
  });
  return { views, avgLevel };
}

function difficulty(gap: number): { label: string; className: string } {
  if (gap > 4) return { label: "Muito difícil", className: "bg-danger/15 text-danger ring-danger/25" };
  if (gap > 1) return { label: "Desafiador", className: "bg-gold/12 text-gold-soft ring-gold/25" };
  return { label: "Equilibrado", className: "bg-heal/12 text-heal ring-heal/25" };
}

/** Entrar numa Nebulosa: só sem outra luta em andamento e com alguém no esquadrão. */
function useEnter() {
  const go = useNav((s) => s.go);
  const busy = useMeta((s) => !!(s.save.stage || s.save.nebula));
  const empty = useMeta((s) => squadMembers(s.save.squad).length === 0);
  const [toast, setToast] = useState<string | null>(null);
  const enter = (nebula: NebulaDef) => {
    if (busy) {
      sfx("error");
      setToast("Termine antes a luta em andamento.");
      setTimeout(() => setToast(null), 2400);
      return;
    }
    haptic("select");
    loadBattle(startNebula(nebula.id));
    go("battle");
  };
  return { enter, disabled: busy || empty, toast };
}

// ------------------------------------------------------------------ peças comuns

function SquadStrip({ avgLevel }: { avgLevel: number }) {
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const members = squadMembers(squad);
  return (
    <div className="well flex items-center gap-2 rounded-[20px] p-2.5">
      <div className="flex shrink-0 -space-x-2">
        {members.map(({ heroId }) => (
          <Portrait key={heroId} heroId={heroId} framing="bust" className="size-10 rounded-full ring-2 ring-ink-900" />
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-hidden pl-1">
        <div className="label !text-[9.5px]">Esquadrão</div>
        <div className="truncate text-[12.5px] font-semibold">
          <LevelPill level={avgLevel} className="mr-1 align-middle" />
          <span className="text-dim">de média</span>
        </div>
      </div>
      <Button variant="ghost" className="btn-ghost-line !min-h-10 shrink-0 !rounded-full !px-3 text-[12px]" onClick={() => go("squad")}>
        <Users size={14} /> Formação
      </Button>
    </div>
  );
}

/** O esquadrão em miniatura (rostos e nível médio): toque para mudar a formação. */
function SquadChip({ avgLevel }: { avgLevel: number }) {
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const members = squadMembers(squad);
  return (
    <Button
      variant="ghost"
      className="well !min-h-10 shrink-0 !gap-1.5 !rounded-full !py-1 !pr-2.5 !pl-1 text-[12px]"
      onClick={() => go("squad")}
      aria-label={`Formação: nível médio ${avgLevel}`}
    >
      <span className="flex -space-x-2.5">
        {members.map(({ heroId }) => (
          <Portrait key={heroId} heroId={heroId} framing="bust" className="size-8 rounded-full ring-2 ring-ink-900" />
        ))}
      </span>
      <LevelPill level={avgLevel} />
    </Button>
  );
}

/** Os inimigos possíveis, em retratos encostados. */
function Foes({ kinds, size = "size-9" }: { kinds: EnemyKind[]; size?: string }) {
  return (
    <div className="flex -space-x-1.5" aria-label="Inimigos possíveis">
      {kinds.map((kind) => (
        <EnemyPortrait key={kind} kind={kind} className={`${size} rounded-[10px] ring-2 ring-ink-950`} />
      ))}
    </div>
  );
}

/** Quem aparece, em que nível e quanto isso pesa para o esquadrão de agora. */
function FoeRow({ view }: { view: NebulaView }) {
  const diff = difficulty(view.gap);
  return (
    <div className="flex items-center gap-2.5">
      <Foes kinds={view.kinds} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="text-[13px] font-semibold whitespace-nowrap">Nv {view.nebula.level}</span>
          <span className={`rounded-full px-2 py-px text-[10.5px] font-bold whitespace-nowrap ring-1 ${diff.className}`}>{diff.label}</span>
        </div>
        <div className="mt-0.5 text-[11px] text-dim">{view.sizes}</div>
      </div>
    </div>
  );
}

function StatusChip({ view }: { view: NebulaView }) {
  if (view.won)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-ink-950/70 px-2 py-0.5 text-[10.5px] font-bold text-heal backdrop-blur-sm">
        <Check size={11} strokeWidth={3} /> Vencida
      </span>
    );
  if (view.next)
    return (
      <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-ink-950" style={{ background: view.tint }}>
        Nova
      </span>
    );
  return null;
}

function Rewards({ nebula, className = "" }: { nebula: NebulaDef; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] whitespace-nowrap ${className}`}>
      <span className="flex items-center gap-2">
        <span className="text-faint">Vitória</span>
        <Dust value={nebula.dust} className="text-star" />
        <Elixirs value={nebula.elixirs} size={13} className="text-star" />
      </span>
      <span className="h-3.5 w-px bg-star/15" />
      <span className="flex items-center gap-2" title="Vencendo dentro da meta de turnos">
        <span className="text-faint">Na meta</span>
        <Dust value={nebulaDust(nebula, true)} className="text-gold-soft" />
        <Elixirs value={nebulaElixirs(nebula, true)} size={13} className="text-gold-soft" />
      </span>
    </div>
  );
}

function EnterButton({ view, onEnter, disabled, className = "" }: { view: NebulaView; onEnter(): void; disabled: boolean; className?: string }) {
  return (
    <Button
      variant={view.next ? "gold" : "glass"}
      className={`w-full ${className}`}
      sound="confirm"
      disabled={disabled}
      onClick={onEnter}
      aria-label={`Entrar na ${view.nebula.name}`}
    >
      <Swords size={16} /> Entrar
    </Button>
  );
}

function Toast({ text }: { text: string | null }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="glass absolute inset-x-4 bottom-32 z-30 rounded-[18px] p-3 text-center text-sm font-semibold text-danger"
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const TIP = (
  <>
    As Nebulosas são lutas avulsas e repetíveis, com HP cheio. É aqui que se junta <strong className="text-violet">Poeira</strong> para a Ascensão e{" "}
    <strong className="text-heal">Elixires</strong> para subir de nível.
  </>
);

/** As Nebulosas: lutas avulsas e repetíveis que rendem Poeira Estelar e Elixires. */
export function NebulaList() {
  return LAYOUT === "carrossel" ? <Carousel /> : <Gallery />;
}

// ------------------------------------------------------------------ Galeria: cartões ilustrados, um embaixo do outro

function Gallery() {
  const { views, avgLevel } = useNebulaViews();
  const { enter, disabled, toast } = useEnter();
  const scroller = useRef<HTMLDivElement>(null);
  const nextCard = useRef<HTMLLIElement>(null);
  const cleared = useMeta((s) => s.save.progress.nebulaCleared);
  useLayoutEffect(() => {
    // Quem já abriu várias abre a tela na mais alta que ainda tem para vencer (ou na última).
    if (cleared >= 2 && scroller.current && nextCard.current) scroller.current.scrollTop = nextCard.current.offsetTop - 12;
    // Só ao abrir a tela.
  }, []);
  const focus = Math.min(cleared, NEBULAE.length - 1);
  return (
    <>
      <div ref={scroller} className="interactive no-scrollbar relative min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-28">
        <Tip id="nebulae" className="mb-2">
          {TIP}
        </Tip>
        <SquadStrip avgLevel={avgLevel} />
        <ul className="mt-3 space-y-3">
          {views.map((view) => (
            <motion.li
              ref={view.index === focus ? nextCard : undefined}
              key={view.nebula.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: view.index * 0.04 }}
            >
              {view.open ? <GalleryCard view={view} disabled={disabled} onEnter={() => enter(view.nebula)} /> : <LockedRow view={view} />}
            </motion.li>
          ))}
        </ul>
      </div>
      <Toast text={toast} />
    </>
  );
}

function GalleryCard({ view, onEnter, disabled }: { view: NebulaView; onEnter(): void; disabled: boolean }) {
  const { nebula, tint } = view;
  return (
    <article
      className="panel overflow-hidden rounded-[24px]"
      style={view.next ? { boxShadow: `inset 0 0 0 1px ${tint}66, 0 18px 44px -16px ${tint}55` } : undefined}
    >
      <div className="relative h-[176px] short:h-[150px]">
        <img src={nebulaArtUrl(nebula.id)} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/35 to-transparent" />
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span
            className="rounded-full bg-ink-950/65 px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] uppercase backdrop-blur-sm"
            style={{ color: tint }}
          >
            {nebula.catalog}
          </span>
          <StatusChip view={view} />
        </div>
        <div className="absolute inset-x-4 bottom-2.5">
          <h3 className="display text-[24px] leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">{nebula.name}</h3>
          <p className="font-lore line-clamp-1 text-[14px] leading-snug text-star/75 italic">{nebula.lore}</p>
        </div>
      </div>
      <div className="px-4 pt-2.5 pb-4">
        <FoeRow view={view} />
        <Rewards nebula={nebula} className="mt-2.5" />
        <EnterButton view={view} onEnter={onEnter} disabled={disabled} className="mt-3" />
      </div>
    </article>
  );
}

function LockedRow({ view }: { view: NebulaView }) {
  const before = NEBULAE[view.index - 1];
  return (
    <div className="panel relative flex h-[78px] items-center gap-3 overflow-hidden rounded-[20px] px-4">
      <img src={nebulaArtUrl(view.nebula.id)} alt="" draggable={false} className="absolute inset-0 size-full object-cover opacity-30 grayscale" />
      <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/80 to-ink-950/40" />
      <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-ink-950/70 ring-1 ring-star/10">
        <Lock size={16} className="text-dim" />
      </span>
      <div className="relative min-w-0">
        <div className="text-[10px] font-bold tracking-[0.18em] text-faint uppercase">
          {view.nebula.catalog} · Nv {view.nebula.level}
        </div>
        <div className="display truncate text-[18px] leading-tight text-star/85">{view.nebula.name}</div>
        <div className="truncate text-[11.5px] font-semibold text-gold-soft/75">Vença a {before?.name} para abrir</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Carrossel: uma nebulosa por vez, de arrastar para o lado

function Carousel() {
  const { views, avgLevel } = useNebulaViews();
  const { enter, disabled, toast } = useEnter();
  const cleared = useMeta((s) => s.save.progress.nebulaCleared);
  const start = Math.min(cleared, NEBULAE.length - 1);
  const [active, setActive] = useState(start);
  const track = useRef<HTMLDivElement>(null);

  const step = () => {
    const el = track.current;
    const first = el?.children[0] as HTMLElement | undefined;
    return first ? first.offsetWidth + 12 : 1;
  };
  useLayoutEffect(() => {
    if (track.current) track.current.scrollLeft = start * step();
    // Só ao abrir, na próxima a vencer: depois, quem manda é o dedo.
  }, []);

  const goTo = (i: number) => {
    haptic("tap");
    sfx("tab");
    track.current?.scrollTo({ left: i * step(), behavior: "smooth" });
  };

  return (
    <>
      {/* Em tela baixa o cartão não encolhe além do que precisa: a área rola na vertical. */}
      <div className="interactive no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pt-2 pb-28">
        <div className="shrink-0 px-4">
          <Tip id="nebulae" className="mb-2">
            {TIP}
          </Tip>
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5" role="tablist" aria-label="Nebulosas">
              {views.map((view) => {
                const on = view.index === active;
                return (
                  <button
                    key={view.nebula.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-label={view.nebula.name}
                    onClick={() => goTo(view.index)}
                    className="relative size-9 shrink-0 overflow-hidden rounded-full transition-transform"
                    style={{
                      boxShadow: on ? `0 0 0 2px ${view.tint}, 0 0 14px ${view.tint}88` : "0 0 0 1px rgba(255,255,255,0.12)",
                      transform: on ? "scale(1.08)" : undefined,
                    }}
                  >
                    <img
                      src={nebulaArtUrl(view.nebula.id)}
                      alt=""
                      draggable={false}
                      className={`size-full object-cover ${view.open ? "" : "opacity-40 grayscale"}`}
                    />
                    {!view.open && <Lock size={13} className="absolute inset-0 m-auto text-star/80" />}
                  </button>
                );
              })}
            </div>
            <SquadChip avgLevel={avgLevel} />
          </div>
        </div>
        <div
          ref={track}
          className="no-scrollbar mt-3 flex min-h-[430px] flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-[7%]"
          onScroll={(e) => {
            const i = Math.round(e.currentTarget.scrollLeft / step());
            if (i !== active) setActive(Math.max(0, Math.min(NEBULAE.length - 1, i)));
          }}
        >
          {views.map((view) => (
            <CarouselCard key={view.nebula.id} view={view} active={view.index === active} disabled={disabled} onEnter={() => enter(view.nebula)} />
          ))}
        </div>
      </div>
      <Toast text={toast} />
    </>
  );
}

function CarouselCard({ view, active, onEnter, disabled }: { view: NebulaView; active: boolean; onEnter(): void; disabled: boolean }) {
  const { nebula, tint } = view;
  const before = NEBULAE[view.index - 1];
  return (
    <article
      className="relative h-full w-[86%] shrink-0 snap-center overflow-hidden rounded-[28px] transition-[opacity,transform] duration-300"
      style={{
        opacity: active ? 1 : 0.55,
        transform: active ? "scale(1)" : "scale(0.95)",
        boxShadow: active ? `0 0 0 1px ${tint}55, 0 24px 60px -20px ${tint}66` : "0 0 0 1px rgba(255,255,255,0.06)",
      }}
    >
      <img
        src={nebulaArtUrl(nebula.id)}
        alt=""
        draggable={false}
        className={`absolute inset-0 size-full object-cover ${view.open ? "" : "opacity-60 grayscale"}`}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/55 via-45% to-transparent" />
      <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-2">
        <span className="rounded-full bg-ink-950/65 px-2.5 py-1 text-[10.5px] font-bold tracking-[0.18em] uppercase backdrop-blur-sm" style={{ color: tint }}>
          {nebula.catalog}
        </span>
        <StatusChip view={view} />
      </div>

      <div className="absolute inset-x-4 bottom-4">
        <h3 className="display text-[30px] leading-[1.05] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] short:text-[26px]">{nebula.name}</h3>
        <p className="font-lore mt-1 line-clamp-2 text-[15px] leading-snug text-star/80 italic short:line-clamp-1">{nebula.lore}</p>
        {view.open ? (
          <>
            <div className="glass mt-3 rounded-[18px] p-3 short:mt-2 short:p-2.5">
              <FoeRow view={view} />
              <Rewards nebula={nebula} className="mt-2.5 border-t border-star/[0.07] pt-2.5 short:mt-2 short:pt-2" />
            </div>
            <EnterButton view={view} onEnter={onEnter} disabled={disabled} className="mt-3 h-14 text-[17px] short:mt-2 short:h-12" />
          </>
        ) : (
          <div className="glass mt-3 flex items-center gap-3 rounded-[18px] p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-950/70 ring-1 ring-star/10">
              <Lock size={16} className="text-dim" />
            </span>
            <div className="min-w-0 text-[12.5px] leading-snug">
              <div className="font-semibold text-gold-soft">Vença a {before?.name} para abrir</div>
              <div className="text-dim">Inimigos Nv {nebula.level}</div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
