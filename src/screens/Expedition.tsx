import {
  Cloud,
  FastForward,
  Lock,
  Map as MapIcon,
  Shield,
  Star,
  Eclipse,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { eliteAny, eliteUnlocked, eliteWon } from "../game/core/elite";
import { stageUnlocked, sweepsLeft, type SweepOutcome } from "../game/core/campaign";
import {
  CHAPTERS,
  replayReward,
  STAGES,
  stagesOf,
  STAR_RULES,
  starBonus,
  SWEEPS_PER_DAY,
  sweepReward,
  type ChapterDef,
  type StageDef,
} from "../game/data/campaign";
import {
  distortionOf,
  ELITE_PER_CHAPTER,
  ELITE_STAR_ASTROLABES,
  eliteOf,
  eliteReplay,
  type EliteStageDef,
} from "../game/data/elite";
import { eliteCode, startElite, startStage, sweep, useMeta } from "../store/meta";
import { Astrolabes, Dust, Elixirs, Fragments } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { OngoingBattle } from "../ui/OngoingBattle";
import { Sheet } from "../ui/Sheet";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";
import { FightPreview } from "./FightPreview";
import { PlayTogether } from "./PlayTogether";
import "./meta.css";
import { NebulaList } from "./Nebulae";

type View = "campaign" | "nebulae";
/** A aba fica como o jogador deixou (voltar de uma luta de Nebulosa cai nas Nebulosas). */
let lastView: View = "campaign";
/** Abre a Expedição já numa aba (o atalho das Nebulosas na Home). */
export const setExpeditionView = (v: View) => {
  lastView = v;
};

type Track = "normal" | "elite";
/** A trilha da Carta Celeste fica como o jogador deixou (voltar de uma luta Elite cai na Elite). */
let lastTrack: Track = "normal";
/** Abre a Carta Celeste já numa trilha. */
export const setCampaignTrack = (t: Track) => {
  lastTrack = t;
};

export function Expedition() {
  const [view, setViewState] = useState<View>(lastView);
  const cleared = useMeta((s) => s.save.campaign.cleared);
  const setView = (v: View) => {
    if (v === view) return;
    haptic("tap");
    sfx("tab");
    lastView = v;
    setViewState(v);
  };
  const segments: {
    id: View;
    label: string;
    sub: string;
    icon: typeof MapIcon;
  }[] = [
    {
      id: "campaign",
      label: "Carta Celeste",
      sub: `Campanha · ${cleared}/${STAGES.length}`,
      icon: MapIcon,
    },
    {
      id: "nebulae",
      label: "Nebulosas",
      sub: "Poeira e Elixires",
      icon: Cloud,
    },
  ];

  return (
    <>
      <TopBar kicker="Rumo à estrela apagada" title="Expedição" />
      <div className="interactive shrink-0 px-4">
        <div
          className="panel grid grid-cols-2 gap-1 rounded-[20px] p-1"
          role="tablist"
          aria-label="Modo da Expedição"
        >
          {segments.map((s) => {
            const on = view === s.id;
            const SegIcon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setView(s.id)}
                className={`relative flex items-center gap-2.5 rounded-[16px] px-3 py-2 text-left transition-colors ${on ? "text-star" : "text-dim"}`}
              >
                {on && (
                  <motion.span
                    layoutId="exp-seg"
                    className="absolute inset-0 rounded-[16px] bg-star/[0.07] ring-1 ring-gold/35"
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  />
                )}
                <SegIcon
                  size={19}
                  className={`relative shrink-0 ${on ? "text-gold" : ""}`}
                />
                <span className="relative min-w-0">
                  <span className="block text-[13.5px] leading-tight font-bold">
                    {s.label}
                  </span>
                  <span className="block truncate text-[10.5px] text-dim">
                    {s.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <OngoingBattle className="mt-2" />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={{ opacity: 0, x: view === "campaign" ? -14 : 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {view === "campaign" ? <Campaign /> : <NebulaList />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

// ------------------------------------------------------------------ Carta Celeste

/** Altura de cada estágio no mapa e as margens de cima (capítulo) e de baixo (barra de navegação). */
const ROW = 92;
const BOTTOM = 132;

/**
 * Onde cada estágio fica na largura do mapa (0 a 100): uma trilha sinuosa, do 1 embaixo ao chefe
 * em cima. Com menos estágios (a Elite), a trilha balança mais por passo.
 */
const nodeX = (k: number, count: number, chapter: number) =>
  k === count - 1 ? 50 : 50 + 27 * Math.sin(k * 1.05 * (10 / count) ** 0.5 + chapter * 0.8);
const nodeY = (k: number, count: number, top: number) =>
  top + (count - 1 - k) * ROW + ROW / 2;

/** Campanha normal ou Elite, com o mapa do capítulo escolhido. */
function Campaign() {
  const eliteOpen = useMeta((s) => eliteAny(s.save));
  const [track, setTrackState] = useState<Track>(
    eliteOpen ? lastTrack : "normal",
  );
  const [toast, setToast] = useState<string | null>(null);
  const say = (text: string) => {
    sfx("error");
    setToast(text);
    setTimeout(() => setToast(null), 2400);
  };
  const setTrack = (t: Track) => {
    if (t === track) return;
    if (t === "elite" && !eliteOpen)
      return say(
        `Vença o ${STAGES[9]!.name}, o Eclipse do capítulo I, para abrir a Elite.`,
      );
    haptic("tap");
    sfx("tab");
    lastTrack = t;
    setTrackState(t);
  };

  return (
    <>
      <TrackToggle track={track} eliteOpen={eliteOpen} onPick={setTrack} />
      {track === "elite" ? (
        <EliteTrack onLocked={say} />
      ) : (
        <NormalTrack onLocked={say} />
      )}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="glass absolute inset-x-4 bottom-32 z-30 rounded-[18px] p-3 text-center text-[13px] font-semibold text-gold-soft"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Normal ou Elite: a Elite aparece com cadeado até o primeiro Eclipse cair. */
function TrackToggle({
  track,
  eliteOpen,
  onPick,
}: {
  track: Track;
  eliteOpen: boolean;
  onPick(t: Track): void;
}) {
  const options: { id: Track; label: string }[] = [
    { id: "normal", label: "Normal" },
    { id: "elite", label: "Elite" },
  ];
  return (
    <div className="interactive mt-2 flex shrink-0 justify-center px-4">
      <div
        className="well flex gap-0.5 rounded-full p-0.5"
        role="tablist"
        aria-label="Trilha da Carta Celeste"
      >
        {options.map((o) => {
          const on = track === o.id;
          const locked = o.id === "elite" && !eliteOpen;
          return (
            <button
              key={o.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onPick(o.id)}
              className={`relative flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-bold transition-colors ${on ? (o.id === "elite" ? "text-brass" : "text-star") : "text-dim"} ${locked ? "opacity-60" : ""}`}
            >
              {on && (
                <motion.span
                  layoutId="track-seg"
                  className={`absolute inset-0 rounded-full ${o.id === "elite" ? "bg-brass/12 ring-1 ring-brass/40" : "bg-star/[0.08] ring-1 ring-gold/30"}`}
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              {locked ? (
                <Lock size={12} className="relative" />
              ) : (
                o.id === "elite" && <Eclipse size={13} className="relative" />
              )}
              <span className="relative">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ChapterChip {
  open: boolean;
  /** Todos os estágios do capítulo vencidos. */
  done: boolean;
  stars: number;
  maxStars: number;
  /** Quanto do capítulo já foi vencido, de 0 a 1 (o anel em volta do mundo). */
  progress: number;
}

/** O diâmetro do mundo na fileira (px). */
const ORB = 42;
/** As pontas da fileira somem aos poucos: o que passa da tela fica sugerido, não cortado. */
const STRIP_FADE = "linear-gradient(90deg, transparent 0, #000 22px, #000 calc(100% - 22px), transparent 100%)";
const SPRING = { type: "spring", stiffness: 520, damping: 44 } as const;

/**
 * Os capítulos como mundos numa fileira que rola para o lado: cada um é uma esfera na cor dele, com o
 * anel do quanto já foi vencido. O escolhido se abre com o nome e as estrelas, e a fileira o traz para
 * o meio. Cabe qualquer número de capítulos sem apertar nenhum.
 */
function ChapterStrip({
  chapterN,
  chapters,
  onPick,
  onLocked,
}: {
  chapterN: number;
  chapters: ChapterChip[];
  onPick(n: number): void;
  onLocked(c: ChapterDef): void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<number, HTMLElement>());
  const opened = useRef(false);

  // O mundo escolhido vai para o meio da fileira: na hora ao abrir a tela, deslizando ao trocar.
  useLayoutEffect(() => {
    const el = scroller.current;
    const item = items.current.get(chapterN);
    if (!el || !item) return;
    const left = item.offsetLeft - (el.clientWidth - item.offsetWidth) / 2;
    el.scrollTo({ left, behavior: opened.current ? "smooth" : "auto" });
    opened.current = true;
  }, [chapterN]);

  return (
    <div className="interactive mt-2 shrink-0">
      <motion.div
        ref={scroller}
        layoutScroll
        className="no-scrollbar relative overflow-x-auto"
        style={{ maskImage: STRIP_FADE, WebkitMaskImage: STRIP_FADE }}
        role="group"
        aria-label="Capítulos"
      >
        <div className="flex w-max items-center px-6 py-1">
          {CHAPTERS.map((c, i) => {
            const chip = chapters[i]!;
            const on = c.n === chapterN;
            return (
              <Fragment key={c.n}>
                {i > 0 && <WorldLink walked={chapters[i - 1]!.done} open={chip.open} />}
                <motion.button
                  layout
                  transition={SPRING}
                  ref={(node: HTMLButtonElement | null) => {
                    if (node) items.current.set(c.n, node);
                    else items.current.delete(c.n);
                  }}
                  type="button"
                  aria-label={`Capítulo ${c.numeral}: ${c.name}${chip.open ? "" : " (fechado)"}`}
                  aria-pressed={on}
                  onClick={() => {
                    if (!chip.open) return onLocked(c);
                    if (on) return;
                    haptic("select");
                    sfx("select");
                    onPick(c.n);
                  }}
                  className={`relative flex shrink-0 items-center ${on ? "panel gap-2.5 py-[3px] pr-4 pl-[3px]" : ""}`}
                  style={{
                    borderRadius: 999,
                    boxShadow: on ? `inset 0 0 0 1px ${c.tint}70, 0 0 26px -8px ${c.tint}` : undefined,
                  }}
                >
                  <WorldOrb chapter={c} chip={chip} on={on} />
                  {on && (
                    <motion.span
                      layout="position"
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.22, delay: 0.06 }}
                      className="flex flex-col items-start text-left leading-none"
                    >
                      <span className="display text-[15.5px] whitespace-nowrap" style={{ color: c.tint }}>
                        {c.name}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-gold-soft tabular-nums">
                        <Star size={9} className="fill-current" />
                        <span>
                          {chip.stars}
                          <span className="text-faint">/{chip.maxStars}</span>
                        </span>
                      </span>
                    </motion.span>
                  )}
                </motion.button>
              </Fragment>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

/** O caminho entre dois mundos: dourado se o de antes já foi vencido, tracejado até o próximo abrir. */
function WorldLink({ walked, open }: { walked: boolean; open: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="mx-1 h-[2px] w-3 shrink-0 rounded-full"
      style={{
        background: walked
          ? "linear-gradient(90deg, #c9963d, #fbe5a8)"
          : open
            ? "rgba(220,228,255,0.22)"
            : "repeating-linear-gradient(90deg, rgba(220,228,255,0.2) 0 3px, transparent 3px 6px)",
        boxShadow: walked ? "0 0 6px rgba(237,197,107,0.55)" : undefined,
      }}
    />
  );
}

/**
 * Um mundo: a esfera na cor do capítulo (escura e com cadeado enquanto fechado), o numeral no meio e
 * o anel do progresso, dourado e cheio quando o capítulo foi todo vencido. Todas as estrelas: o selo.
 */
function WorldOrb({ chapter, chip, on }: { chapter: ChapterDef; chip: ChapterChip; on: boolean }) {
  const { tint, numeral } = chapter;
  const center = ORB / 2;
  const r = center - 1.5;
  const length = 2 * Math.PI * r;
  const perfect = chip.done && chip.stars >= chip.maxStars;
  return (
    <motion.span layout="position" transition={SPRING} className="relative grid shrink-0 place-items-center" style={{ width: ORB, height: ORB }}>
      <span
        className="absolute inset-[5px] rounded-full"
        style={
          chip.open
            ? {
                background: `radial-gradient(circle at 34% 30%, ${tint} 0%, ${tint}b3 30%, ${tint}40 62%, #070a1c 100%)`,
                boxShadow: `0 0 ${on ? 18 : 9}px -2px ${tint}${on ? "b3" : "59"}, inset -3px -4px 8px rgba(0,0,0,0.45)`,
              }
            : {
                background: "radial-gradient(circle at 34% 30%, #2b3056, #0b0e22 78%)",
                boxShadow: "inset -3px -4px 8px rgba(0,0,0,0.5)",
              }
        }
      />
      <svg className="absolute inset-0" width={ORB} height={ORB} viewBox={`0 0 ${ORB} ${ORB}`} aria-hidden="true">
        <circle
          cx={center}
          cy={center}
          r={r}
          fill="none"
          stroke={chip.open ? "rgba(255,255,255,0.13)" : "rgba(220,228,255,0.16)"}
          strokeWidth={2}
          strokeDasharray={chip.open ? undefined : "2 4"}
        />
        {chip.open && chip.progress > 0 && (
          <circle
            cx={center}
            cy={center}
            r={r}
            fill="none"
            stroke={chip.done ? "#edc56b" : tint}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeDasharray={`${length * Math.min(1, chip.progress)} ${length}`}
            transform={`rotate(-90 ${center} ${center})`}
            style={chip.done ? { filter: "drop-shadow(0 0 3px rgba(237,197,107,0.7))" } : undefined}
          />
        )}
      </svg>
      {chip.open ? (
        <span
          className="display relative leading-none text-white"
          style={{ fontSize: numeral.length >= 4 ? 12 : 14, textShadow: "0 1px 3px rgba(0,0,0,0.75)" }}
        >
          {numeral}
        </span>
      ) : (
        <Lock size={14} className="relative text-faint" />
      )}
      {perfect && (
        <span className="absolute -right-0.5 -bottom-0.5 grid size-[15px] place-items-center rounded-full bg-gold text-ink-950 shadow-[0_0_6px_rgba(237,197,107,0.8)]">
          <Star size={8} className="fill-current" strokeWidth={0} />
        </span>
      )}
    </motion.span>
  );
}

// ------------------------------------------------------------------ trilha normal

function NormalTrack({ onLocked }: { onLocked(text: string): void }) {
  const cleared = useMeta((s) => s.save.campaign.cleared);
  // Seleciona a lista guardada (estável) e soma aqui: um seletor que monta array novo re-renderiza sem fim.
  const byStage = useMeta((s) => s.save.campaign.stars);
  const current = Math.min(cleared, STAGES.length - 1);
  const [chapterN, setChapterN] = useState(STAGES[current]!.chapter);
  const [preview, setPreview] = useState<StageDef | null>(null);
  const chapter = CHAPTERS[chapterN - 1]!;
  const chapters = CHAPTERS.map((c) => {
    const list = stagesOf(c.n);
    return {
      open: (c.n - 1) * 10 <= cleared,
      done: cleared >= c.n * 10,
      stars: list.reduce((sum, st) => sum + (byStage[st.index] ?? 0), 0),
      maxStars: list.length * 3,
      progress: Math.max(0, Math.min(1, (cleared - list[0]!.index) / list.length)),
    };
  });
  const stages = stagesOf(chapter.n);
  const here = cleared - stages[0]!.index; // posição do próximo estágio dentro do capítulo (pode passar de 9)

  return (
    <>
      <ChapterStrip
        chapterN={chapterN}
        chapters={chapters}
        onPick={setChapterN}
        onLocked={(c) =>
          onLocked(
            `Vença o ${STAGES[(c.n - 1) * 10 - 1]!.name} para abrir o capítulo ${c.numeral}.`,
          )
        }
      />
      <TrailMap
        key={chapterN}
        chapter={chapter}
        top={96}
        here={here}
        header={
          <>
            <div className="label !text-[9.5px]" style={{ color: chapter.tint }}>
              Capítulo {chapter.numeral}
            </div>
            <h2 className="display text-[26px] leading-tight">{chapter.name}</h2>
            <p className="font-lore mx-auto max-w-[300px] text-[15px] leading-snug text-dim italic">
              {chapter.blurb}
            </p>
          </>
        }
        nodes={stages.map((stage) => ({
          key: stage.index,
          stage,
          aria: `Estágio ${stage.code}`,
          stars: byStage[stage.index] ?? 0,
          state:
            stage.index < cleared
              ? "done"
              : stage.index === cleared
                ? "next"
                : "locked",
          onPick: () => setPreview(stage),
        }))}
        tip={
          here === 0 &&
          chapter.n === 1 && (
            <Tip id="campaign">
              Toque na estrela para ver a luta. Cada estágio vale até{" "}
              <strong>3 estrelas</strong>; vencer abre o próximo, e o 10º é o
              Eclipse do capítulo.
            </Tip>
          )
        }
      />
      <Sheet open={!!preview} onClose={() => setPreview(null)} maxHeight={0.9}>
        {preview && (
          <StagePreview stage={preview} onClose={() => setPreview(null)} />
        )}
      </Sheet>
    </>
  );
}

// ------------------------------------------------------------------ trilha Elite

function EliteTrack({ onLocked }: { onLocked(text: string): void }) {
  const campaignCleared = useMeta((s) => s.save.campaign.cleared);
  const cleared = useMeta((s) => s.save.elite.cleared);
  const byStage = useMeta((s) => s.save.elite.stars);
  const chapterOpen = (n: number) => campaignCleared >= n * 10;
  const [chapterN, setChapterN] = useState(() => {
    // Abre no capítulo aberto com Elite por vencer (ou no último aberto).
    const opened = CHAPTERS.filter((c) => chapterOpen(c.n));
    const pending = opened.find((c) => (cleared[c.n - 1] ?? 0) < ELITE_PER_CHAPTER);
    return (pending ?? opened[opened.length - 1] ?? CHAPTERS[0]!).n;
  });
  const [preview, setPreview] = useState<EliteStageDef | null>(null);
  const chapter = CHAPTERS[chapterN - 1]!;
  const done = cleared[chapterN - 1] ?? 0;
  const stages = eliteOf(chapterN);
  const distortion = distortionOf(stages[0]!);
  const chapters = CHAPTERS.map((c) => {
    const list = eliteOf(c.n);
    const won = cleared[c.n - 1] ?? 0;
    return {
      open: chapterOpen(c.n),
      done: won >= ELITE_PER_CHAPTER,
      stars: list.reduce((sum, st) => sum + (byStage[st.index] ?? 0), 0),
      maxStars: list.length * 3,
      progress: Math.min(1, won / ELITE_PER_CHAPTER),
    };
  });

  return (
    <>
      <ChapterStrip
        chapterN={chapterN}
        chapters={chapters}
        onPick={setChapterN}
        onLocked={(c) =>
          onLocked(
            `Vença o ${STAGES[c.n * 10 - 1]!.name} para abrir a Elite do capítulo ${c.numeral}.`,
          )
        }
      />
      <TrailMap
        key={chapterN}
        chapter={chapter}
        top={150}
        here={done}
        header={
          <>
            <div className="label !text-[9.5px] !text-brass">
              Capítulo {chapter.numeral} · Elite
            </div>
            <h2 className="display text-[26px] leading-tight">{chapter.name}</h2>
            <div className="mx-auto mt-2 flex max-w-[320px] items-start gap-2.5 rounded-[16px] bg-danger/[0.08] px-3 py-2 text-left ring-1 ring-danger/20">
              <Eclipse size={17} className="mt-0.5 shrink-0 text-[#ff9db0]" />
              <span className="text-[12px] leading-snug">
                <span className="font-bold text-[#ffc2cd]">
                  Distorção · {distortion.name}
                </span>
                <span className="block text-dim">{distortion.desc}</span>
              </span>
            </div>
          </>
        }
        nodes={stages.map((stage) => ({
          key: stage.index,
          stage: { ...stage, code: `${chapter.numeral}-${stage.number}` },
          aria: eliteCode(stage),
          stars: byStage[stage.index] ?? 0,
          state:
            stage.number <= done
              ? "done"
              : stage.number === done + 1
                ? "next"
                : "locked",
          onPick: () => setPreview(stage),
        }))}
        tip={
          chapterN === 1 &&
          done === 0 && (
            <Tip id="elite">
              A Elite revisita o capítulo mais forte, com uma{" "}
              <strong>Distorção</strong> que vale para todas as lutas dele. Paga{" "}
              <strong className="text-brass">Astrolábios</strong>, a moeda da
              Loja.
            </Tip>
          )
        }
      />
      <Sheet open={!!preview} onClose={() => setPreview(null)} maxHeight={0.9}>
        {preview && (
          <ElitePreview stage={preview} onClose={() => setPreview(null)} />
        )}
      </Sheet>
    </>
  );
}

// ------------------------------------------------------------------ o mapa

type NodeState = "done" | "next" | "locked";
type NodeStage = Pick<StageDef, "boss" | "code" | "name" | "number" | "level">;

interface TrailNode {
  key: number;
  stage: NodeStage;
  /** Como o leitor de tela chama o estágio ("Estágio 1-3", "Elite I-3"). */
  aria: string;
  stars: number;
  state: NodeState;
  onPick(): void;
}

/** O mapa de um capítulo: as estrelas numa trilha, do 1 lá embaixo ao chefe no alto. */
function TrailMap({
  chapter,
  top,
  here,
  header,
  nodes,
  tip,
}: {
  chapter: ChapterDef;
  /** Espaço do cabeçalho, acima do chefe. */
  top: number;
  /** Posição do próximo estágio na trilha (pode passar do último). */
  here: number;
  header: ReactNode;
  nodes: TrailNode[];
  /** Uma dica embaixo do primeiro estágio. */
  tip?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const count = nodes.length;
  const height = top + count * ROW + BOTTOM;
  const glowId = useId();

  // Abre o mapa com o próximo estágio no meio da tela.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const k = Math.max(0, Math.min(count - 1, here));
    el.scrollTop = Math.max(0, nodeY(k, count, top) - el.clientHeight * 0.55);
  }, [here, count, top]);

  const points = nodes.map((_, k) => ({
    x: nodeX(k, count, chapter.n),
    y: nodeY(k, count, top),
  }));
  // Trilha suave entre as estrelas (curvas de Bézier verticais).
  const pathBetween = (
    a: { x: number; y: number },
    b: { x: number; y: number },
  ) => {
    const my = (a.y + b.y) / 2;
    return `M ${a.x} ${a.y} C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  };

  return (
    <div
      ref={scroller}
      className="interactive no-scrollbar relative mt-2 min-h-0 flex-1 overflow-y-auto"
    >
      <div className="relative mx-auto w-full max-w-[440px]" style={{ height }}>
        {/* Brilho do capítulo, atrás do chefe. */}
        <div
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full opacity-35 blur-3xl"
          style={{
            top: top - 40,
            width: 320,
            height: 260,
            background: `radial-gradient(circle, ${chapter.tint}, transparent 65%)`,
          }}
        />
        <div className="absolute inset-x-4 top-1 text-center">{header}</div>

        <svg
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={glowId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#c9963d" />
              <stop offset="1" stopColor="#fbe5a8" />
            </linearGradient>
          </defs>
          {points.slice(1).map((p, i) => {
            const walked = nodes[i + 1]!.state !== "locked";
            return (
              <path
                key={i}
                d={pathBetween(points[i]!, p)}
                fill="none"
                vectorEffect="non-scaling-stroke"
                stroke={walked ? `url(#${glowId})` : "rgba(220,228,255,0.16)"}
                strokeWidth={walked ? 2.5 : 1.6}
                strokeDasharray={walked ? undefined : "2 7"}
                strokeLinecap="round"
                style={
                  walked
                    ? { filter: "drop-shadow(0 0 4px rgba(237,197,107,0.6))" }
                    : undefined
                }
              />
            );
          })}
        </svg>

        {nodes.map((node, k) => {
          const p = points[k]!;
          return (
            <StageNode
              key={node.key}
              node={node}
              x={p.x}
              y={p.y}
              tint={chapter.tint}
            />
          );
        })}
        {tip && (
          <div className="absolute inset-x-4" style={{ top: nodeY(0, count, top) + 52 }}>
            {tip}
          </div>
        )}
      </div>
    </div>
  );
}

function StageNode({
  node,
  x,
  y,
  tint,
}: {
  node: TrailNode;
  x: number;
  y: number;
  tint: string;
}) {
  const { stage, state, stars } = node;
  const size = stage.boss ? 74 : 54;
  const labelLeft = x > 55;
  const locked = state === "locked";
  return (
    <div
      className="absolute"
      style={{ left: `${x}%`, top: y, transform: "translate(-50%, -50%)" }}
    >
      <motion.button
        type="button"
        whileTap={locked ? undefined : { scale: 0.92 }}
        onClick={() => {
          haptic("tap");
          sfx(locked ? "error" : "select");
          node.onPick();
        }}
        aria-label={`${node.aria}: ${stage.name}${locked ? " (fechado)" : state === "done" ? `, ${stars} estrelas` : ", próximo"}`}
        className={`relative grid place-items-center rounded-full ${stage.boss && state === "next" ? "map-pulse" : ""}`}
        style={{ width: size, height: size }}
      >
        {state === "next" && (
          <span
            className="map-ping absolute inset-0 rounded-full"
            style={{ boxShadow: `0 0 0 2px ${tint}` }}
          />
        )}
        {stage.boss ? (
          <BossGlyph state={state} tint={tint} />
        ) : (
          <span
            className={`grid size-full place-items-center rounded-full text-[17px] font-extrabold tabular-nums ${
              state === "done"
                ? "btn-gold"
                : state === "next"
                  ? "panel text-star"
                  : "well text-faint"
            }`}
            style={
              state === "next"
                ? {
                    boxShadow: `inset 0 0 0 2px ${tint}, 0 0 24px -2px ${tint}`,
                  }
                : undefined
            }
          >
            {locked ? <Lock size={16} /> : stage.number}
          </span>
        )}
      </motion.button>
      {/* Estrelas ganhas, coladas embaixo da bolinha. */}
      {state === "done" && (
        <span
          className="absolute left-1/2 flex -translate-x-1/2 gap-px"
          style={{ top: size - 6 }}
        >
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              size={11}
              className={
                n <= stars
                  ? "fill-gold text-gold drop-shadow-[0_0_4px_#edc56b]"
                  : "fill-ink-950 text-star/25"
              }
            />
          ))}
        </span>
      )}
      <span
        className={`pointer-events-none absolute top-1/2 w-[128px] -translate-y-1/2 ${labelLeft ? "right-full mr-3 text-right" : "left-full ml-3"}`}
      >
        <span className="block text-[10px] font-bold tracking-[0.14em] text-dim tabular-nums">
          {stage.boss ? `${stage.code} · CHEFE` : stage.code}
        </span>
        <span
          className={`display block text-[15px] leading-tight ${locked ? "text-star/40" : state === "next" ? "text-star" : "text-star/80"}`}
        >
          {stage.name}
        </span>
        <span className="block text-[10.5px] text-faint">Nv {stage.level}</span>
      </span>
    </div>
  );
}

function BossGlyph({ state, tint }: { state: NodeState; tint: string }) {
  const id = useId();
  const corona =
    state === "locked"
      ? "rgba(200,210,255,0.35)"
      : state === "done"
        ? "#f6d98c"
        : tint;
  return (
    <svg viewBox="0 0 48 48" className="size-full" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset="0.45" stopColor={corona} stopOpacity="0.95" />
          <stop offset="0.64" stopColor={corona} stopOpacity="0.3" />
          <stop offset="1" stopColor={corona} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="24" fill={`url(#${id})`} />
      <circle
        cx="24"
        cy="24"
        r="12"
        fill="#020108"
        stroke={corona}
        strokeWidth="1.4"
      />
      {state === "locked" && (
        <path
          d="M21 24.5v-2a3 3 0 0 1 6 0v2m-7 0h8v5h-8z"
          fill="none"
          stroke="rgba(220,228,255,0.6)"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}
      {state === "done" && (
        <path
          d="M19.5 24.5l3 3 6-6.5"
          fill="none"
          stroke="#f6d98c"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

// ------------------------------------------------------------------ prévias

/** As três estrelas de sempre, com a meta de turnos do estágio. */
const stageRules = (turnGoal: number, bonus: ReactNode) =>
  STAR_RULES.map((rule, i) => ({
    label: i === 2 ? `Vencer em até ${turnGoal} turnos` : rule,
    bonus: i > 0 ? bonus : undefined,
  }));

function StagePreview({
  stage,
  onClose,
}: {
  stage: StageDef;
  onClose(): void;
}) {
  const stars = useMeta((s) => s.save.campaign.stars[stage.index] ?? 0);
  const open = useMeta((s) => stageUnlocked(s.save, stage.index));
  const cleared = useMeta((s) => s.save.campaign.cleared);
  const chapter = CHAPTERS[stage.chapter - 1]!;
  const won = stage.index < cleared;
  const replay = replayReward(stage);
  const reinforced = stage.boost.hp > 1.001 || stage.boost.atk > 0;

  return (
    <FightPreview
      kicker={`Capítulo ${chapter.numeral} · Estágio ${stage.number}${stage.boss ? " · Chefe" : ""}`}
      tint={chapter.tint}
      title={stage.name}
      level={stage.level}
      turnGoal={stage.turnGoal}
      encounterId={stage.encounterId}
      boost={stage.boost}
      chips={
        reinforced && (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet/12 px-2 py-0.5 text-violet ring-1 ring-violet/25">
            <Shield size={10} /> Reforçados
          </span>
        )
      }
      stars={stars}
      rules={stageRules(
        stage.turnGoal,
        <Fragments value={starBonus(stage)} className="text-[12px]" />,
      )}
      reward={{
        label: won ? "Repetir" : "Primeira vitória",
        items: (
          <>
            <Fragments value={won ? replay.fragments : stage.fragments} />
            <Elixirs value={won ? replay.elixirs : stage.elixirs} />
          </>
        ),
      }}
      open={open}
      lockedLabel="Vença o estágio anterior"
      start={() => startStage(stage.index)}
      onClose={onClose}
      footer={
        won && (
          <>
            <SweepBar stage={stage} stars={stars} />
            <PlayTogether fight={{ mode: "stage", index: stage.index }} className="mt-2" />
          </>
        )
      }
    />
  );
}

/** Quantas varreduras o botão grande faz de uma vez. */
const SWEEP_BATCH = 5;

/**
 * A varredura de um estágio de 3 estrelas: a vitória sem jogar, que rende os Elixires da repetição e
 * a experiência do esquadrão, nunca Fragmentos, até um limite por dia somando todos os estágios.
 */
function SweepBar({ stage, stars }: { stage: StageDef; stars: number }) {
  const left = useMeta((s) => sweepsLeft(s.save));
  const [last, setLast] = useState<SweepOutcome | null>(null);
  if (stars < 3)
    return (
      <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11.5px] text-faint">
        <FastForward size={12} /> Com as 3 estrelas, este estágio ganha a varredura.
      </p>
    );
  const batch = Math.min(SWEEP_BATCH, left);
  const run = (times: number) => {
    try {
      setLast(sweep(stage.index, times));
      sfx("elixir");
      haptic("select");
    } catch {
      sfx("error");
    }
  };
  return (
    <div className="well mt-2 rounded-[16px] p-2.5" data-testid="sweep">
      <div className="flex items-center gap-2 px-0.5 text-[12.5px] leading-tight whitespace-nowrap">
        <FastForward size={15} className="shrink-0 text-cyan" />
        <span className="font-semibold text-star">Varredura</span>
        <span className="ml-auto text-dim">{left > 0 ? `${left} de ${SWEEPS_PER_DAY} hoje` : "voltam amanhã"}</span>
      </div>
      <p className="mt-0.5 pl-[25px] text-[11.5px] leading-snug text-dim">
        Vitória sem jogar: <Elixirs value={sweepReward(stage).elixirs} size={11} /> e experiência cada, sem Fragmentos.
      </p>
      <div className="mt-2 flex gap-2">
        <Button variant="glass" className="!min-h-10 flex-1 !rounded-full text-[13px]" sound={null} disabled={left === 0} onClick={() => run(1)}>
          <FastForward size={14} /> Varrer
        </Button>
        {batch > 1 && (
          <Button variant="glass" className="!min-h-10 flex-1 !rounded-full text-[13px]" sound={null} onClick={() => run(batch)}>
            Varrer ×{batch}
          </Button>
        )}
      </div>
      {last && (
        <p className="mt-1.5 text-center text-[11.5px] font-semibold text-heal" role="status">
          {last.times === 1 ? "Varrido" : `Varrido ${last.times}×`}: +{last.elixirs} Elixires e +{last.xp[0]?.amount ?? 0} XP
          para cada herói do esquadrão.
        </p>
      )}
    </div>
  );
}

function ElitePreview({
  stage,
  onClose,
}: {
  stage: EliteStageDef;
  onClose(): void;
}) {
  const stars = useMeta((s) => s.save.elite.stars[stage.index] ?? 0);
  const open = useMeta((s) => eliteUnlocked(s.save, stage.index));
  const won = useMeta((s) => eliteWon(s.save, stage));
  const chapter = CHAPTERS[stage.chapter - 1]!;
  const distortion = distortionOf(stage);
  const replay = eliteReplay(stage);

  return (
    <FightPreview
      kicker={`Capítulo ${chapter.numeral} · Elite ${stage.number}${stage.boss ? " · Chefe" : ""}`}
      tint={chapter.tint}
      title={stage.name}
      level={stage.level}
      turnGoal={stage.turnGoal}
      encounterId={stage.encounterId}
      boost={stage.boost}
      chips={
        <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[#ffb3c0] ring-1 ring-danger/25">
          <Eclipse size={10} /> {distortion.name}
        </span>
      }
      note={
        <div className="mt-2 flex items-start gap-2.5 rounded-[16px] bg-danger/[0.07] px-3 py-2.5 text-[12.5px] leading-snug ring-1 ring-danger/20">
          <Eclipse size={16} className="mt-px shrink-0 text-[#ff9db0]" />
          <span>
            <span className="font-bold text-[#ffc2cd]">
              Distorção · {distortion.name}
            </span>
            <span className="block text-dim">{distortion.desc}</span>
          </span>
        </div>
      }
      stars={stars}
      rules={stageRules(
        stage.turnGoal,
        <Astrolabes value={ELITE_STAR_ASTROLABES} className="text-[12px]" />,
      )}
      reward={{
        label: won ? "Repetir" : "Primeira vitória",
        items: (
          <>
            <Astrolabes value={won ? replay.astrolabes : stage.astrolabes} />
            <Dust value={won ? replay.dust : stage.dust} />
          </>
        ),
      }}
      open={open}
      lockedLabel="Vença o estágio Elite anterior"
      start={() => startElite(stage.index)}
      onClose={onClose}
    />
  );
}
