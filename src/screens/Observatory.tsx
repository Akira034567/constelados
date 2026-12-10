import { ChevronUp, Gem, Info, Sparkles } from "lucide-react";
import { animate, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { emptyPity, GUARANTEE_5_EVERY, HARD_PITY, PULL_COST, RATES, SOFT_PITY_START, SPARK_COST } from "../game/core/gacha";
import type { RevealedPull } from "../game/core/collection";
import type { Rarity } from "../game/core/types";
import { CURRENT_BANNER } from "../game/data/banners";
import { CLASS_LABEL, DUST_PER_EXTRA, HEROES, MAX_AWAKENING, RARITY_LABEL } from "../game/data/heroes";
import { claimSpark, useMeta } from "../store/meta";
import { advanceReveal, closeSummon, launch, phaseTime, revealTimeline, setAim, skipSummon, startSummon, useSummon } from "../store/summon";
import { bell, midi } from "../ui/audio";
import { CLASS_ICON, Fragments, RARITY_COLOR, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { TopBar } from "../ui/TopBar";
import "./observatory.css";

export function Observatory() {
  const phase = useSummon((s) => s.phase);
  return (
    <>
      {phase === "idle" && <BannerView />}
      {phase === "aim" && <AimView />}
      {(phase === "shoot" || phase === "reveal") && <RevealView />}
      {phase === "summary" && <SummaryView />}
    </>
  );
}

/** Nome na cor da raridade: prata, violeta, ouro em relevo, holográfico. */
function rarityText(rarity: Rarity): { className: string; style?: React.CSSProperties } {
  if (rarity === 6) return { className: "holo-text" };
  if (rarity === 5) return { className: "gold-text" };
  return { className: "", style: { color: rarity === 4 ? "#d9ccff" : "#e6ecf8" } };
}

// ------------------------------------------------------------------ banner

function BannerView() {
  const fragments = useMeta((s) => s.save.fragments);
  // O fallback fica fora do seletor: um objeto novo a cada leitura faria o zustand renderizar sem fim.
  const pity = useMeta((s) => s.save.gacha.pity[CURRENT_BANNER.id]) ?? emptyPity();
  const [rates, setRates] = useState(false);
  const featured = HEROES[CURRENT_BANNER.featured6[0]!];
  const sparkReady = pity.spark >= SPARK_COST;
  const rising = pity.since6 + 1 >= SOFT_PITY_START;

  const summon = (count: number) => {
    if (!startSummon(count)) return;
    haptic("select");
  };

  return (
    <>
      <TopBar title="Observatório" />
      <div className="px-5 pt-1">
        <div className="label !text-gold/90">Banner por tempo limitado</div>
        <h2 className="display mt-1 text-[30px] leading-[1.05] text-star">{CURRENT_BANNER.name}</h2>
        <p className="mt-1 text-[13px] text-dim">{CURRENT_BANNER.subtitle}</p>
        <div className="mt-3 flex items-center gap-2.5">
          <span className="holo rounded-full p-px">
            <span className="block rounded-full bg-ink-950/90 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.16em] text-star uppercase">Destaque</span>
          </span>
          <span className="display holo-text text-[22px] leading-none">{featured.name}</span>
          <Stars rarity={6} size={10} />
        </div>
        <p className="mt-1 text-xs text-dim italic">{featured.title}</p>
      </div>

      <div className="flex-1" />

      <div className="space-y-2.5 px-4 pb-3">
        <div className="glass interactive rounded-[24px] p-4">
          <div className="grid grid-cols-3 gap-3">
            <PityStat label="★6 garantido em" value={HARD_PITY - pity.since6} note={pity.guaranteed6 ? `${featured.name} garantido` : rising ? "chance subindo" : undefined} />
            <PityStat label="★5+ garantido em" value={GUARANTEE_5_EVERY - pity.since5} />
            <div className="min-w-0">
              <div className="label !text-[9px] !tracking-[0.14em]">Faísca</div>
              <div className="mt-0.5 text-[22px] leading-none font-bold tabular-nums">
                {Math.min(pity.spark, SPARK_COST)}
                <span className="text-xs font-semibold text-faint">/{SPARK_COST}</span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-star/10">
                <div className="h-full rounded-full" style={{ width: `${(Math.min(pity.spark, SPARK_COST) / SPARK_COST) * 100}%`, background: "linear-gradient(90deg,#a993ff,#ff9de2)" }} />
              </div>
            </div>
          </div>
          <div className="rule my-3" />
          <div className="flex items-center justify-between text-xs">
            <span className="text-dim">
              Taxa ★6 <strong className="text-star tabular-nums">{(RATES[6] * 100).toLocaleString("pt-BR")}%</strong> · ★5{" "}
              <strong className="text-star tabular-nums">{(RATES[5] * 100).toLocaleString("pt-BR")}%</strong>
            </span>
            <button type="button" className="-my-2 inline-flex min-h-10 items-center gap-1 px-1 font-semibold text-gold/90" onClick={() => setRates(true)}>
              <Info size={14} /> Taxas e regras
            </button>
          </div>
          {sparkReady && (
            <Button
              variant="violet"
              className="mt-3 w-full text-sm"
              onClick={() => {
                claimSpark(featured.id);
                sfx("reveal6");
                haptic(6);
              }}
            >
              <Sparkles size={16} /> Escolher {featured.name} com a Faísca
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button className="h-[60px] flex-col !gap-0.5" disabled={fragments < PULL_COST} onClick={() => summon(1)}>
            <span className="display text-[17px] leading-none">Invocar 1×</span>
            <Fragments value={PULL_COST} className="text-xs text-dim" />
          </Button>
          <Button variant="gold" className="sheen h-[60px] flex-col !gap-0.5" disabled={fragments < PULL_COST * 10} onClick={() => summon(10)}>
            <span className="display text-[17px] leading-none">Invocar 10×</span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold opacity-80">
              <Gem size={12} /> {(PULL_COST * 10).toLocaleString("pt-BR")} · ★5+ garantido
            </span>
          </Button>
        </div>
        {fragments < PULL_COST && <p className="text-center text-xs text-dim">Fragmentos vêm das vitórias nas expedições.</p>}
      </div>
      <RatesSheet open={rates} onClose={() => setRates(false)} />
    </>
  );
}

function PityStat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="label !text-[9px] !tracking-[0.14em]">{label}</div>
      <div className="mt-0.5 text-[22px] leading-none font-bold tabular-nums">
        {value}
        <span className="ml-1 text-[11px] font-semibold text-faint">{value === 1 ? "puxada" : "puxadas"}</span>
      </div>
      {note && <div className="mt-1 truncate text-[10px] font-semibold text-gold">{note}</div>}
    </div>
  );
}

function RatesSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Taxas e regras">
      <div className="well overflow-hidden rounded-2xl">
        {([6, 5, 4, 3] as Rarity[]).map((r) => (
          <div key={r} className="flex items-center gap-3 border-b border-star/5 px-3.5 py-2.5 last:border-0">
            <Stars rarity={r} size={11} />
            <span className="flex-1 text-sm text-dim">{RARITY_LABEL[r]}</span>
            <span className="font-bold tabular-nums">{(RATES[r] * 100).toLocaleString("pt-BR")}%</span>
          </div>
        ))}
      </div>
      <ul className="mt-4 space-y-2 text-sm leading-snug text-dim">
        {[
          `A partir da ${SOFT_PITY_START}ª puxada sem ★6, a chance sobe 6 pontos por puxada. Na ${HARD_PITY}ª, é certa.`,
          "Com o pity, a taxa real de ★6 fica em torno de 2,4% (um a cada ~42 puxadas).",
          `Em quaisquer ${GUARANTEE_5_EVERY} puxadas seguidas sai ao menos um ★5 ou melhor.`,
          "★6 em destaque no 50/50: perdeu, o próximo ★6 é o destaque. Metade dos ★5 sai entre os destaques.",
          `Cada puxada soma 1 de Faísca. Com ${SPARK_COST}, você escolhe o destaque.`,
          `Duplicatas acendem Despertares (até 6). Depois disso viram Poeira Estelar: ${Object.entries(DUST_PER_EXTRA)
            .map(([r, d]) => `★${r}=${d}`)
            .join(", ")}.`,
          "Fragmentos só vêm de jogar. Não há compra com dinheiro real.",
        ].map((text) => (
          <li key={text} className="flex gap-2.5">
            <span className="mt-[7px] size-1 shrink-0 rotate-45 bg-gold/70" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ------------------------------------------------------------------ mira (arrastar para cima)

const NOTCHES = 6;

function AimView() {
  const start = useRef<number | null>(null);
  const height = useRef(1);
  const settle = useRef<{ stop(): void } | null>(null);
  const aim = useSummon((s) => s.aim);

  // Soltou antes do fim: o telescópio volta a descer (e para se o dedo voltar).
  const release = () => {
    start.current = null;
    if (useSummon.getState().aim >= 0.75) return launch();
    settle.current = animate(useSummon.getState().aim, 0, { duration: 0.3, ease: "easeOut", onUpdate: setAim });
  };
  useEffect(() => () => settle.current?.stop(), []);

  return (
    <div
      className="interactive relative flex flex-1 touch-none flex-col items-center justify-end pb-[14%]"
      onPointerDown={(e) => {
        settle.current?.stop();
        start.current = e.clientY + useSummon.getState().aim * e.currentTarget.clientHeight * 0.38;
        height.current = e.currentTarget.clientHeight;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current === null) return;
        const next = (start.current - e.clientY) / (height.current * 0.38);
        setAim(next);
        if (next >= 1) release();
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <SkipButton onClick={launch} />
      <div className="flex flex-col items-center" style={{ opacity: 1 - aim * 0.5 }}>
        {/* O medidor: seis estrelas que acendem conforme o telescópio sobe. */}
        <div className="mb-5 flex flex-col-reverse items-center gap-2.5" aria-hidden="true">
          {Array.from({ length: NOTCHES }, (_, i) => {
            const lit = aim * NOTCHES >= i + 0.999;
            return (
              <svg
                key={i}
                width={14 - i}
                height={14 - i}
                viewBox="0 0 24 24"
                style={{
                  transition: "transform 250ms cubic-bezier(.2,1.8,.4,1), filter 250ms",
                  transform: lit ? "scale(1.25)" : "scale(1)",
                  filter: lit ? "drop-shadow(0 0 6px #ffd36b)" : "none",
                }}
              >
                <path d="M12 1.5c.9 6.1 3.4 8.6 9.5 9.5v2c-6.1.9-8.6 3.4-9.5 9.5h-2c-.9-6.1-3.4-8.6-9.5-9.5v-2c6.1-.9 8.6-3.4 9.5-9.5z" fill={lit ? "#fff0b8" : "rgba(220,228,255,0.22)"} />
              </svg>
            );
          })}
        </div>
        <ChevronUp size={30} className="obs-chevron text-gold" />
        <p className="display mt-2 text-[26px] leading-none text-gold-soft [text-shadow:0_0_18px_rgba(237,197,107,0.45)]">Arraste para cima</p>
        <p className="mt-2 text-sm text-dim">para erguer o telescópio ao céu</p>
      </div>
    </div>
  );
}

function SkipButton({ onClick }: { onClick(): void }) {
  return (
    <button
      type="button"
      className="safe-top absolute top-0 right-3 z-10 px-3 py-2 text-[13px] font-semibold tracking-wide text-dim"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      Pular
    </button>
  );
}

// ------------------------------------------------------------------ revelação

function RevealView() {
  const phase = useSummon((s) => s.phase);
  const cursor = useSummon((s) => s.cursor);
  const queue = useSummon((s) => s.queue);
  const results = useSummon((s) => s.results);
  const startedAt = useSummon((s) => s.phaseStartedAt);
  const result = phase === "reveal" ? results[queue[cursor]!] : undefined;
  const [showCard, setShowCard] = useState(false);

  // A carta entra no instante marcado na linha do tempo (lido a cada quadro: pular só move o relógio).
  useEffect(() => {
    setShowCard(false);
    if (phase !== "reveal" || !result) return;
    const { card } = revealTimeline(result.heroId, result.rarity);
    let frame = 0;
    const check = () => {
      if (phaseTime() >= card) setShowCard(true);
      else frame = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [phase, cursor, startedAt, result]);

  return (
    <div className="interactive relative flex flex-1 flex-col justify-end" onClick={advanceReveal}>
      <SkipButton onClick={skipSummon} />
      {queue.length > 1 && phase === "reveal" && (
        <div className="safe-top pointer-events-none absolute top-0 left-4 py-2 text-[11px] font-bold tracking-[0.2em] text-faint tabular-nums">
          {cursor + 1} / {queue.length}
        </div>
      )}
      {result && showCard && <HeroCardReveal key={`${cursor}-${result.heroId}`} result={result} />}
    </div>
  );
}

const STAR_PATH = "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.8-6.2 3.8 1.6-7L2 9.2l7.1-.6z";

function HeroCardReveal({ result }: { result: RevealedPull }) {
  const def = HEROES[result.heroId];
  const Icon = CLASS_ICON[def.cls];
  const name = rarityText(result.rarity);
  return (
    <div className="relative px-6 pb-[9%] text-center">
      {/* Um véu escuro só atrás da carta: o herói continua visível em cima. */}
      <div className="pointer-events-none absolute inset-x-0 -top-24 bottom-0 bg-gradient-to-t from-ink-950/95 via-ink-950/70 to-transparent" />
      <div className="relative">
        <div className="flex justify-center gap-1" role="img" aria-label={`${result.rarity} estrelas`}>
          {Array.from({ length: result.rarity }, (_, i) => (
            <svg
              key={i}
              width={22}
              height={22}
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="obs-stamp"
              style={{ animationDelay: `${0.12 + i * 0.09}s`, filter: `drop-shadow(0 0 5px ${result.rarity === 6 ? "#ff9de2" : RARITY_COLOR[result.rarity]})` }}
            >
              <path d={STAR_PATH} fill={result.rarity === 6 ? "url(#holo-star)" : RARITY_COLOR[result.rarity]} />
            </svg>
          ))}
        </div>
        <div className="label mt-2 obs-fade !tracking-[0.3em]" style={{ animationDelay: "0.25s", color: RARITY_COLOR[result.rarity] }}>
          {RARITY_LABEL[result.rarity]}
        </div>
        <h2 className="display obs-rise mt-1 text-[46px] leading-none" style={{ animationDelay: "0.3s" }}>
          {/* O degradê do nome fica num span de dentro: a animação dele não briga com a de entrada. */}
          <span className={name.className} style={name.style}>
            {def.name}
          </span>
        </h2>
        <p className="obs-fade mt-2 flex items-center justify-center gap-2 text-sm text-dim" style={{ animationDelay: "0.55s" }}>
          <span className="font-lore text-[17px] text-star/85 italic">{def.title}</span>
          <span className="size-1 rounded-full bg-faint" />
          <Icon size={14} />
          {CLASS_LABEL[def.cls]}
        </p>
        <div className="obs-fade mt-4 flex justify-center" style={{ animationDelay: "0.75s" }}>
          <GrantBadge result={result} />
        </div>
        <p className="obs-breathe mt-6 text-[11px] font-semibold tracking-[0.24em] text-faint uppercase">Toque para continuar</p>
      </div>
    </div>
  );
}

function GrantBadge({ result }: { result: RevealedPull }) {
  if (result.kind === "new") return <span className="btn-gold rounded-full px-4 py-1.5 text-sm font-bold tracking-wide">Novo!</span>;
  if (result.kind === "awaken")
    return (
      <span className="glass inline-flex items-center gap-2.5 rounded-full px-4 py-1.5 text-sm font-semibold text-gold-soft">
        Despertar {result.awakening}/{MAX_AWAKENING}
        <span className="flex gap-1" aria-hidden="true">
          {Array.from({ length: MAX_AWAKENING }, (_, i) => (
            <span
              key={i}
              className={`size-1.5 rotate-45 ${i < result.awakening ? "bg-gold" : "bg-star/15"}`}
              style={i === result.awakening - 1 ? { boxShadow: "0 0 8px #edc56b" } : undefined}
            />
          ))}
        </span>
      </span>
    );
  return <span className="glass rounded-full px-4 py-1.5 text-sm font-semibold text-violet">+{result.dust} Poeira Estelar</span>;
}

// ------------------------------------------------------------------ resumo

function SummaryView() {
  const results = useSummon((s) => s.results);
  const fragments = useMeta((s) => s.save.fragments);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const count = results.length;
  const fresh = results.filter((r) => r.kind === "new").length;

  useEffect(() => {
    if (reduced) return;
    const timers = results.map((r, i) =>
      setTimeout(() => {
        // Cada carta vira com um clique; as ★5+ tocam um sino.
        if (r.rarity >= 5) {
          bell(midi(r.rarity === 6 ? 91 : 86), { gain: 0.13 });
          haptic(r.rarity);
        } else sfx("tap");
      }, 250 + i * 110),
    );
    return () => timers.forEach(clearTimeout);
  }, [results, reduced]);

  return (
    <>
      <TopBar title="Resultado" kicker={CURRENT_BANNER.name} />
      <div className="flex min-h-0 flex-1 flex-col justify-center px-4">
        {count > 1 && <RarityTally results={results} />}
        <div className={`grid gap-2 ${count > 1 ? "grid-cols-5" : "mx-auto w-44 grid-cols-1"}`} style={{ perspective: 800 }}>
          {results.map((r, i) => (
            <SummaryCard key={i} result={r} index={i} reduced={reduced} big={count === 1} />
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-dim">
          {fresh > 0 ? `${fresh} ${fresh === 1 ? "constelação nova despertou" : "constelações novas despertaram"}.` : "Nenhuma constelação nova, mas cada repetida acende um Despertar."}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 px-4 pb-3">
        <Button onClick={closeSummon}>Concluir</Button>
        <Button
          variant="gold"
          disabled={fragments < PULL_COST * count}
          onClick={() => {
            closeSummon();
            startSummon(count);
          }}
        >
          <span className="display">De novo {count}×</span>
        </Button>
      </div>
    </>
  );
}

/** Quantos de cada raridade vieram, da maior para a menor. */
function RarityTally({ results }: { results: RevealedPull[] }) {
  const tally = ([6, 5, 4, 3] as Rarity[]).map((r) => [r, results.filter((x) => x.rarity === r).length] as const).filter(([, n]) => n > 0);
  return (
    <div className="mb-4 flex justify-center gap-2">
      {tally.map(([rarity, n]) => (
        <span key={rarity} className="glass inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-2 text-xs font-bold tabular-nums">
          <Stars rarity={rarity} size={9} className="!gap-0" />
          <span className="text-dim">×</span>
          {n}
        </span>
      ))}
    </div>
  );
}

function SummaryCard({ result, index, reduced, big }: { result: RevealedPull; index: number; reduced: boolean; big: boolean }) {
  const def = HEROES[result.heroId];
  const rare = result.rarity >= 5;
  const color = RARITY_COLOR[result.rarity];
  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { rotateY: 180, opacity: 0, scale: 0.85, y: 10 }}
      animate={reduced ? { opacity: 1 } : { rotateY: 0, opacity: 1, scale: 1, y: 0 }}
      transition={{ delay: 0.15 + index * 0.11, type: "spring", stiffness: 240, damping: 22 }}
      className={`relative overflow-hidden rounded-[14px] p-[1.5px] ${result.rarity === 6 ? "holo" : ""}`}
      style={{
        ...(result.rarity === 6 ? {} : { background: `linear-gradient(160deg, ${color}, ${color}33 55%, ${color}aa)` }),
        boxShadow: rare ? `0 0 22px -2px ${result.rarity === 6 ? "#ff9de2" : color}` : undefined,
      }}
    >
      {rare && !reduced && <div className="obs-halo pointer-events-none" style={{ ["--halo" as string]: result.rarity === 6 ? "#ffffffaa" : "#ffe7a0aa" }} />}
      <div className={`relative overflow-hidden rounded-[12.5px] bg-ink-950 ${rare ? "sheen" : ""}`}>
        <Portrait heroId={result.heroId} framing="full" className={`w-full ${big ? "aspect-[3/4]" : "aspect-[3/4.4]"}`} />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/85 to-transparent px-1 pt-4 pb-1 text-center">
          <div className={`display truncate leading-tight ${big ? "text-lg" : "text-[10.5px]"}`}>{def.name}</div>
          <Stars rarity={result.rarity} size={big ? 11 : 6} className="justify-center" />
        </div>
      </div>
      {result.kind === "new" && (
        <span className={`btn-gold absolute top-1 right-1 rounded-full font-extrabold tracking-wide ${big ? "px-2 py-0.5 text-[11px]" : "px-1 text-[8px]"}`}>NOVO</span>
      )}
      {result.kind === "dust" && <span className="absolute top-1 right-1 rounded-full bg-ink-950/80 px-1 text-[8px] font-bold text-violet">+{result.dust}</span>}
    </motion.div>
  );
}
