import {
  Cloud,
  Crown,
  Hourglass,
  Lock,
  Map as MapIcon,
  Shield,
  Star,
  Swords,
  Users,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useNav } from "../app/nav";
import { stageUnlocked } from "../game/core/campaign";
import { squadMembers } from "../game/core/save";
import {
  CHAPTERS,
  replayReward,
  STAGES,
  stagesOf,
  STAR_RULES,
  starBonus,
  type ChapterDef,
  type StageDef,
} from "../game/data/campaign";
import { ENCOUNTERS } from "../game/data/encounters";
import { ENEMIES, enemyStats, type EnemyKind } from "../game/data/enemies";
import { loadBattle } from "../store/battle";
import { startStage, useMeta } from "../store/meta";
import { Elixirs, Fragments, LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { OngoingBattle } from "../ui/OngoingBattle";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { Tip } from "../ui/Tip";
import { TopBar } from "../ui/TopBar";
import "./meta.css";
import { NebulaList } from "./Nebulae";

type View = "campaign" | "nebulae";
/** A aba fica como o jogador deixou (voltar de uma luta de Nebulosa cai nas Nebulosas). */
let lastView: View = "campaign";
/** Abre a Expedição já numa aba (o atalho das Nebulosas na Home). */
export const setExpeditionView = (v: View) => {
  lastView = v;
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
const TOP = 96;
const BOTTOM = 132;

/** Onde cada estágio fica na largura do mapa (0 a 100): uma trilha sinuosa, do 1 embaixo ao chefe em cima. */
const nodeX = (k: number, chapter: number) =>
  k === 9 ? 50 : 50 + 27 * Math.sin(k * 1.05 + chapter * 0.8);
const nodeY = (k: number) => TOP + (9 - k) * ROW + ROW / 2;

function Campaign() {
  const cleared = useMeta((s) => s.save.campaign.cleared);
  const current = Math.min(cleared, STAGES.length - 1);
  const [chapterN, setChapterN] = useState(STAGES[current]!.chapter);
  const [preview, setPreview] = useState<StageDef | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const chapter = CHAPTERS[chapterN - 1]!;

  return (
    <>
      <ChapterStrip
        chapterN={chapterN}
        cleared={cleared}
        onPick={setChapterN}
        onLocked={(c) => {
          sfx("error");
          setToast(
            `Vença o ${STAGES[(c.n - 1) * 10 - 1]!.name} para abrir o capítulo ${c.numeral}.`,
          );
          setTimeout(() => setToast(null), 2400);
        }}
      />
      <ChapterMap
        key={chapterN}
        chapter={chapter}
        cleared={cleared}
        onPick={setPreview}
      />
      <Sheet open={!!preview} onClose={() => setPreview(null)} maxHeight={0.9}>
        {preview && (
          <StagePreview stage={preview} onClose={() => setPreview(null)} />
        )}
      </Sheet>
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

/** Os cinco capítulos numa fileira: o escolhido aberto, os fechados com cadeado. */
function ChapterStrip({
  chapterN,
  cleared,
  onPick,
  onLocked,
}: {
  chapterN: number;
  cleared: number;
  onPick(n: number): void;
  onLocked(c: ChapterDef): void;
}) {
  // Seleciona a lista guardada (estável) e soma aqui: um seletor que monta array novo re-renderiza sem fim.
  const byStage = useMeta((s) => s.save.campaign.stars);
  const stars = CHAPTERS.map((c) =>
    stagesOf(c.n).reduce((sum, st) => sum + (byStage[st.index] ?? 0), 0),
  );
  return (
    <div className="interactive mt-2 shrink-0 px-4">
      <div className="grid grid-cols-5 gap-1.5">
        {CHAPTERS.map((c, i) => {
          const open = (c.n - 1) * 10 <= cleared;
          const on = c.n === chapterN;
          const done = cleared >= c.n * 10;
          return (
            <button
              key={c.n}
              type="button"
              aria-label={`Capítulo ${c.numeral}: ${c.name}${open ? "" : " (fechado)"}`}
              aria-pressed={on}
              onClick={() => {
                if (!open) return onLocked(c);
                if (on) return;
                haptic("select");
                sfx("select");
                onPick(c.n);
              }}
              className={`relative flex h-[50px] flex-col items-center justify-center rounded-[14px] transition-colors ${on ? "panel" : "well"} ${open ? "" : "opacity-55"}`}
              style={
                on
                  ? {
                      boxShadow: `inset 0 0 0 1px ${c.tint}66, 0 0 22px -6px ${c.tint}88`,
                    }
                  : undefined
              }
            >
              {open ? (
                <span
                  className="display text-[18px] leading-none"
                  style={{ color: on ? c.tint : undefined }}
                >
                  {c.numeral}
                </span>
              ) : (
                <Lock size={14} className="text-faint" />
              )}
              <span
                className={`mt-1 inline-flex items-center gap-0.5 text-[9.5px] font-bold tabular-nums ${done ? "text-gold-soft" : "text-dim"}`}
              >
                {open ? (
                  <>
                    <Star size={8} className="fill-current" /> {stars[i]}
                  </>
                ) : (
                  "—"
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** O mapa de um capítulo: dez estrelas numa trilha, do 1 lá embaixo ao Eclipse no alto. */
function ChapterMap({
  chapter,
  cleared,
  onPick,
}: {
  chapter: ChapterDef;
  cleared: number;
  onPick(stage: StageDef): void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const starsByStage = useMeta((s) => s.save.campaign.stars);
  const stages = stagesOf(chapter.n);
  const height = TOP + 10 * ROW + BOTTOM;
  const first = stages[0]!.index;
  const here = cleared - first; // posição do próximo estágio dentro do capítulo (pode passar de 9)
  const glowId = useId();

  // Abre o mapa com o próximo estágio no meio da tela.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const k = Math.max(0, Math.min(9, here));
    el.scrollTop = Math.max(0, nodeY(k) - el.clientHeight * 0.55);
  }, [here]);

  const points = stages.map((_, k) => ({
    x: nodeX(k, chapter.n),
    y: nodeY(k),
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
        {/* Brilho do capítulo, atrás do Eclipse. */}
        <div
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full opacity-35 blur-3xl"
          style={{
            top: TOP - 40,
            width: 320,
            height: 260,
            background: `radial-gradient(circle, ${chapter.tint}, transparent 65%)`,
          }}
        />
        <div className="absolute inset-x-4 top-1 text-center">
          <div className="label !text-[9.5px]" style={{ color: chapter.tint }}>
            Capítulo {chapter.numeral}
          </div>
          <h2 className="display text-[26px] leading-tight">{chapter.name}</h2>
          <p className="font-lore mx-auto max-w-[300px] text-[15px] leading-snug text-dim italic">
            {chapter.blurb}
          </p>
        </div>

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
            const walked = first + i + 1 <= cleared;
            const next = first + i + 1 === cleared;
            return (
              <path
                key={i}
                d={pathBetween(points[i]!, p)}
                fill="none"
                vectorEffect="non-scaling-stroke"
                stroke={
                  walked
                    ? `url(#${glowId})`
                    : next
                      ? chapter.tint
                      : "rgba(220,228,255,0.16)"
                }
                strokeWidth={walked ? 2.5 : 1.6}
                strokeDasharray={walked ? undefined : "2 7"}
                strokeLinecap="round"
                className={next ? "map-march" : undefined}
                style={
                  walked
                    ? { filter: "drop-shadow(0 0 4px rgba(237,197,107,0.6))" }
                    : undefined
                }
              />
            );
          })}
        </svg>

        {stages.map((stage, k) => {
          const p = points[k]!;
          return (
            <StageNode
              key={stage.index}
              stage={stage}
              x={p.x}
              y={p.y}
              tint={chapter.tint}
              stars={starsByStage[stage.index] ?? 0}
              state={
                stage.index < cleared
                  ? "done"
                  : stage.index === cleared
                    ? "next"
                    : "locked"
              }
              onPick={() => onPick(stage)}
            />
          );
        })}
        {here === 0 && chapter.n === 1 && (
          <div className="absolute inset-x-4" style={{ top: nodeY(0) + 52 }}>
            <Tip id="campaign">
              Toque na estrela para ver a luta. Cada estágio vale até{" "}
              <strong>3 estrelas</strong>; vencer abre o próximo, e o 10º é o
              Eclipse do capítulo.
            </Tip>
          </div>
        )}
      </div>
    </div>
  );
}

function StageNode({
  stage,
  x,
  y,
  tint,
  stars,
  state,
  onPick,
}: {
  stage: StageDef;
  x: number;
  y: number;
  tint: string;
  stars: number;
  state: "done" | "next" | "locked";
  onPick(): void;
}) {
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
          onPick();
        }}
        aria-label={`Estágio ${stage.code}: ${stage.name}${locked ? " (fechado)" : state === "done" ? `, ${stars} estrelas` : ", próximo"}`}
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

function BossGlyph({
  state,
  tint,
}: {
  state: "done" | "next" | "locked";
  tint: string;
}) {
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

// ------------------------------------------------------------------ estágio

function StagePreview({
  stage,
  onClose,
}: {
  stage: StageDef;
  onClose(): void;
}) {
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const stars = useMeta((s) => s.save.campaign.stars[stage.index] ?? 0);
  const open = useMeta((s) => stageUnlocked(s.save, stage.index));
  const busy = useMeta((s) => !!(s.save.stage || s.save.nebula));
  const cleared = useMeta((s) => s.save.campaign.cleared);
  const chapter = CHAPTERS[stage.chapter - 1]!;
  const encounter = ENCOUNTERS[stage.encounterId]!;
  const members = squadMembers(squad);
  const avgLevel = Math.round(
    members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) /
      Math.max(1, members.length),
  );
  const gap = stage.level - avgLevel;
  const counts = new Map<EnemyKind, number>();
  for (const e of encounter.enemies)
    counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  const won = stage.index < cleared;
  const replay = replayReward(stage);
  const reinforced = stage.boost.hp > 1.001 || stage.boost.atk > 0;

  const fight = () => {
    haptic("select");
    const battle = startStage(stage.index);
    loadBattle(battle);
    onClose();
    go("battle");
  };

  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="label !text-[9.5px]" style={{ color: chapter.tint }}>
            Capítulo {chapter.numeral} · Estágio {stage.number}
            {stage.boss && " · Chefe"}
          </div>
          <h2 className="display text-[26px] leading-tight">{stage.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-danger/12 px-2 py-0.5 text-danger ring-1 ring-danger/20">
              Inimigos Nv {stage.level}
            </span>
            {reinforced && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet/12 px-2 py-0.5 text-violet ring-1 ring-violet/25">
                <Shield size={10} /> Reforçados
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-star/[0.06] px-2 py-0.5 text-dim">
              <Hourglass size={10} /> Meta: {stage.turnGoal} turnos
            </span>
          </div>
        </div>
        <span
          className="flex shrink-0 gap-0.5 pt-1"
          aria-label={`${stars} de 3 estrelas`}
        >
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              size={18}
              className={
                n <= stars
                  ? "fill-gold text-gold drop-shadow-[0_0_6px_#edc56b]"
                  : "text-star/20"
              }
            />
          ))}
        </span>
      </div>

      <div
        className="mt-3 grid gap-2"
        style={{
          gridTemplateColumns: `repeat(${Math.max(3, counts.size)}, minmax(0, 1fr))`,
        }}
      >
        {[...counts.entries()].map(([kind, n]) => {
          const def = ENEMIES[kind];
          const st = enemyStats(kind, stage.level, stage.boost);
          return (
            <div key={kind} className="well rounded-[16px] p-2 text-center">
              <div className="relative mx-auto size-14">
                <EnemyPortrait
                  kind={kind}
                  className="size-full rounded-[12px]"
                />
                {n > 1 && (
                  <span className="absolute -right-1.5 -bottom-1 rounded-full bg-danger px-1.5 text-[10.5px] font-extrabold text-white">
                    ×{n}
                  </span>
                )}
              </div>
              <div className="mt-1 truncate text-[12px] font-semibold">
                {def.name}
              </div>
              <div className="text-[10.5px] text-dim tabular-nums">
                <span className="text-heal">{st.hp}</span> HP ·{" "}
                <span className="text-danger">{st.atk}</span> ATQ
              </div>
            </div>
          );
        })}
      </div>

      {/* O esquadrão contra o nível da luta. */}
      <div className="well mt-2 flex items-center gap-2 rounded-[16px] p-2.5">
        <div className="flex -space-x-2">
          {members.map(({ heroId }) => (
            <Portrait
              key={heroId}
              heroId={heroId}
              framing="bust"
              className="size-9 rounded-full ring-2 ring-ink-900"
            />
          ))}
        </div>
        <div className="min-w-0 flex-1 pl-1 text-[12px] leading-tight">
          <span className="text-dim">Seu esquadrão</span>{" "}
          <LevelPill level={avgLevel} className="ml-0.5 align-middle" />
          <div
            className={`mt-0.5 font-semibold ${gap > 4 ? "text-danger" : gap > 1 ? "text-gold-soft" : "text-heal"}`}
          >
            {gap > 4
              ? "Muito difícil: evolua com Elixires"
              : gap > 1
                ? "Desafiador"
                : "Equilibrado"}
          </div>
        </div>
        <Button
          variant="ghost"
          className="btn-ghost-line !min-h-9 !rounded-full !px-3 text-[12px]"
          onClick={() => {
            onClose();
            go("squad");
          }}
        >
          <Users size={13} /> Formação
        </Button>
      </div>

      {/* Estrelas e prêmios. */}
      <ul className="well mt-2 divide-y divide-star/[0.06] rounded-[16px] px-3 text-[12.5px]">
        {STAR_RULES.map((rule, i) => (
          <li key={rule} className="flex items-center gap-2 py-2">
            <Star
              size={14}
              className={
                i < stars
                  ? "shrink-0 fill-gold text-gold"
                  : "shrink-0 text-star/25"
              }
            />
            <span className={`flex-1 ${i < stars ? "text-star" : "text-dim"}`}>
              {i === 2 ? `Vencer em até ${stage.turnGoal} turnos` : rule}
            </span>
            {i > 0 && i >= stars && (
              <Fragments value={starBonus(stage)} className="text-[12px]" />
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-2 rounded-[16px] bg-gold/[0.06] px-3 py-2.5 text-[12.5px] ring-1 ring-gold/15">
        <span className="inline-flex items-center gap-1.5 font-semibold text-gold-soft">
          <Crown size={14} /> {won ? "Repetir" : "Primeira vitória"}
        </span>
        <span className="flex items-center gap-3">
          <Fragments value={won ? replay.fragments : stage.fragments} />
          <Elixirs value={won ? replay.elixirs : stage.elixirs} />
        </span>
      </div>

      <Button
        variant="gold"
        className="mt-4 h-14 w-full text-[17px]"
        sound="confirm"
        disabled={!open || busy || members.length === 0}
        onClick={fight}
      >
        {open ? (
          <>
            <Swords size={18} />{" "}
            {busy ? "Termine a luta em andamento" : "Lutar"}
          </>
        ) : (
          <>
            <Lock size={16} /> Vença o estágio anterior
          </>
        )}
      </Button>
    </div>
  );
}
