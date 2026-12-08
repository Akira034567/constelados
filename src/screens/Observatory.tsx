import { ChevronsUp, Gem, Info, Sparkles } from "lucide-react";
import { AnimatePresence, motion, animate } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { emptyPity, GUARANTEE_5_EVERY, HARD_PITY, PULL_COST, RATES, SOFT_PITY_START, SPARK_COST } from "../game/core/gacha";
import type { Rarity } from "../game/core/types";
import { CURRENT_BANNER } from "../game/data/banners";
import { CLASS_LABEL, DUST_PER_EXTRA, HEROES, RARITY_LABEL } from "../game/data/heroes";
import { claimSpark, useMeta } from "../store/meta";
import { advanceReveal, closeSummon, launch, REVEAL_MS, setAim, skipSummon, startSummon, useSummon } from "../store/summon";
import { Bar, Fragments, RARITY_COLOR, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { ConstellationArt } from "../ui/ConstellationArt";
import { haptic, sfx } from "../ui/feedback";
import { Sheet } from "../ui/Sheet";
import { TopBar } from "../ui/TopBar";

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

// ------------------------------------------------------------------ banner

function BannerView() {
  const fragments = useMeta((s) => s.save.fragments);
  const pity = useMeta((s) => s.save.gacha.pity[CURRENT_BANNER.id] ?? emptyPity());
  const [rates, setRates] = useState(false);
  const featured = HEROES[CURRENT_BANNER.featured6[0]!];
  const sparkReady = pity.spark >= SPARK_COST;

  const summon = (count: number) => {
    if (!startSummon(count)) return;
    haptic("select");
  };

  return (
    <>
      <TopBar title="Observatório" />
      <div className="px-4">
        <div className="holo rounded-3xl p-[2px]">
          <div className="rounded-[22px] bg-ink-900/90 p-4">
            <div className="text-[11px] font-bold tracking-widest text-gold uppercase">Banner por tempo limitado</div>
            <h2 className="text-2xl leading-tight font-extrabold">{CURRENT_BANNER.name}</h2>
            <p className="mt-0.5 text-xs text-dim">{CURRENT_BANNER.subtitle}</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="holo-text text-lg font-extrabold">{featured.name}</span>
              <Stars rarity={6} size={11} />
              <span className="text-xs text-dim">{featured.title}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1" />

      <div className="space-y-2 px-4 pb-3">
        <div className="glass interactive rounded-3xl p-3.5">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-dim">★6 garantido em</div>
              <div className="text-lg font-extrabold tabular-nums">
                {HARD_PITY - pity.since6} <span className="text-xs font-semibold text-dim">puxadas</span>
              </div>
              {pity.since6 + 1 >= SOFT_PITY_START && <div className="font-semibold text-gold">Chance subindo!</div>}
            </div>
            <div>
              <div className="text-dim">★5+ garantido em</div>
              <div className="text-lg font-extrabold tabular-nums">
                {GUARANTEE_5_EVERY - pity.since5} <span className="text-xs font-semibold text-dim">puxadas</span>
              </div>
              {pity.guaranteed6 && <div className="font-semibold text-gold">Próximo ★6 é o {featured.name}</div>}
            </div>
          </div>
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-dim">
                Faísca{" "}
                <span className="text-star tabular-nums">
                  {Math.min(pity.spark, SPARK_COST)}/{SPARK_COST}
                </span>
              </span>
              <button type="button" className="-my-2 inline-flex min-h-10 items-center gap-1 px-1 font-semibold text-dim" onClick={() => setRates(true)}>
                <Info size={14} /> Taxas e regras
              </button>
            </div>
            <Bar value={pity.spark} max={SPARK_COST} color="linear-gradient(90deg,#a78bfa,#ff9de2)" />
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

        <div className="grid grid-cols-2 gap-2">
          <Button className="h-16 flex-col !gap-0" disabled={fragments < PULL_COST} onClick={() => summon(1)}>
            <span className="text-base font-extrabold">Invocar 1×</span>
            <Fragments value={PULL_COST} className="text-xs text-dim" />
          </Button>
          <Button variant="gold" className="h-16 flex-col !gap-0" disabled={fragments < PULL_COST * 10} onClick={() => summon(10)}>
            <span className="text-base font-extrabold">Invocar 10×</span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold">
              <Gem size={12} /> {(PULL_COST * 10).toLocaleString("pt-BR")}
            </span>
          </Button>
        </div>
        {fragments < PULL_COST && <p className="text-center text-xs text-dim">Fragmentos vêm das vitórias nas expedições.</p>}
      </div>
      <RatesSheet open={rates} onClose={() => setRates(false)} />
    </>
  );
}

function RatesSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Taxas e regras">
      <table className="w-full text-sm">
        <tbody>
          {([6, 5, 4, 3] as Rarity[]).map((r) => (
            <tr key={r} className="border-b border-star/10">
              <td className="py-2">
                <Stars rarity={r} size={11} />
              </td>
              <td className="py-2 text-dim">{RARITY_LABEL[r]}</td>
              <td className="py-2 text-right font-bold tabular-nums">{(RATES[r] * 100).toLocaleString("pt-BR")}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-dim">
        <li>A partir da {SOFT_PITY_START}ª puxada sem ★6, a chance sobe 6 pontos por puxada. Na {HARD_PITY}ª, é certa.</li>
        <li>Com o pity, a taxa real de ★6 fica em torno de 2,4% (um a cada ~42 puxadas).</li>
        <li>Em quaisquer {GUARANTEE_5_EVERY} puxadas seguidas sai ao menos um ★5 ou melhor.</li>
        <li>★6 em destaque no 50/50: perdeu, o próximo ★6 é o destaque. Metade dos ★5 sai entre os destaques.</li>
        <li>Cada puxada soma 1 de Faísca. Com {SPARK_COST}, você escolhe o destaque.</li>
        <li>
          Duplicatas acendem Despertares (até 6). Depois disso viram Poeira Estelar: {Object.entries(DUST_PER_EXTRA)
            .map(([r, d]) => `★${r}=${d}`)
            .join(", ")}
          .
        </li>
        <li>Fragmentos só vêm de jogar. Não há compra com dinheiro real.</li>
      </ul>
    </Sheet>
  );
}

// ------------------------------------------------------------------ mira (arrastar para cima)

function AimView() {
  const start = useRef<number | null>(null);
  const height = useRef(1);
  const aim = useSummon((s) => s.aim);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);

  const release = () => {
    start.current = null;
    if (useSummon.getState().aim >= 0.75) return launch();
    animate(useSummon.getState().aim, 0, { duration: 0.25, onUpdate: setAim });
  };

  return (
    <div
      className="interactive relative flex flex-1 touch-none flex-col items-center justify-end pb-[18%]"
      onPointerDown={(e) => {
        start.current = e.clientY;
        height.current = e.currentTarget.clientHeight;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current === null) return;
        const next = (start.current - e.clientY) / (height.current * 0.38);
        if (Math.floor(next * 6) !== Math.floor(useSummon.getState().aim * 6)) haptic("tap");
        setAim(next);
        if (next >= 1) release();
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <button type="button" className="safe-top absolute top-0 right-4 px-3 py-2 text-sm font-semibold text-dim" onClick={launch}>
        Pular
      </button>
      <motion.div
        animate={reduced ? undefined : { y: [0, -12, 0] }}
        transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
        style={{ opacity: 1 - aim * 0.6 }}
        className="flex flex-col items-center text-gold-soft"
      >
        <ChevronsUp size={44} />
        <p className="mt-1 text-lg font-bold">Arraste para cima</p>
        <p className="text-sm text-dim">para girar o telescópio</p>
      </motion.div>
      <div className="mt-6 h-2 w-48 overflow-hidden rounded-full bg-star/10">
        <div className="h-full rounded-full bg-gradient-to-r from-violet to-gold" style={{ width: `${aim * 100}%` }} />
      </div>
    </div>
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

  useEffect(() => {
    setShowCard(false);
    if (phase !== "reveal") return;
    const delay = Math.max(0, REVEAL_MS - 400 - (performance.now() - startedAt));
    const id = setTimeout(() => setShowCard(true), delay);
    return () => clearTimeout(id);
  }, [phase, cursor, startedAt]);

  return (
    <div className="interactive relative flex flex-1 flex-col justify-end" onClick={advanceReveal}>
      <button
        type="button"
        className="safe-top absolute top-0 right-4 z-10 px-3 py-2 text-sm font-semibold text-dim"
        onClick={(e) => {
          e.stopPropagation();
          skipSummon();
        }}
      >
        Pular
      </button>
      <AnimatePresence>
        {result && showCard && (
          <motion.div
            key={`${cursor}-${result.heroId}`}
            className="px-5 pb-[12%] text-center"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
          >
            <Stars rarity={result.rarity} size={20} className="justify-center" />
            <h2 className={`mt-1 text-4xl font-extrabold ${result.rarity === 6 ? "holo-text" : ""}`} style={result.rarity === 6 ? undefined : { color: RARITY_COLOR[result.rarity] }}>
              {HEROES[result.heroId].name}
            </h2>
            <p className="text-dim">
              {HEROES[result.heroId].title} · {CLASS_LABEL[HEROES[result.heroId].cls]}
            </p>
            <GrantBadge kind={result.kind} awakening={result.awakening} dust={result.dust} />
            <p className="mt-5 text-xs text-faint">Toque para continuar</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function GrantBadge({ kind, awakening, dust }: { kind: string; awakening: number; dust: number }) {
  const text = kind === "new" ? "Novo!" : kind === "awaken" ? `Despertar ${awakening}/6` : `+${dust} Poeira Estelar`;
  return <span className={`mt-3 inline-block rounded-full px-3 py-1 text-sm font-bold ${kind === "new" ? "bg-gold text-ink-950" : "glass text-gold-soft"}`}>{text}</span>;
}

// ------------------------------------------------------------------ resumo

function SummaryView() {
  const results = useSummon((s) => s.results);
  const fragments = useMeta((s) => s.save.fragments);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const count = results.length;

  useEffect(() => {
    if (!reduced) results.forEach((r, i) => setTimeout(() => r.rarity >= 5 && haptic(r.rarity), 250 + i * 110));
  }, [results, reduced]);

  return (
    <>
      <TopBar title="Resultado" />
      <div className="flex flex-1 flex-col justify-center px-4">
        <div className={`grid gap-2 ${count > 1 ? "grid-cols-5" : "mx-auto w-40 grid-cols-1"}`}>
          {results.map((r, i) => (
            <motion.div
              key={i}
              initial={reduced ? { opacity: 0 } : { rotateY: 180, opacity: 0, scale: 0.8 }}
              animate={reduced ? { opacity: 1 } : { rotateY: 0, opacity: 1, scale: 1 }}
              transition={{ delay: 0.15 + i * 0.11, type: "spring", stiffness: 260, damping: 22 }}
              onAnimationStart={() => !reduced && setTimeout(() => sfx("tap"), 150 + i * 110)}
              className={`relative rounded-xl p-[2px] ${r.rarity === 6 ? "holo" : ""}`}
              style={r.rarity === 6 ? { boxShadow: "0 0 18px #ff9de2" } : { background: RARITY_COLOR[r.rarity], boxShadow: r.rarity >= 5 ? `0 0 16px ${RARITY_COLOR[r.rarity]}` : undefined }}
            >
              <div className="overflow-hidden rounded-[10px] bg-ink-950">
                <ConstellationArt heroId={r.heroId} className="block aspect-[3/4] w-full" />
                <div className="px-1 pb-1 text-center">
                  <div className="truncate text-[10px] font-bold">{HEROES[r.heroId].name}</div>
                  <Stars rarity={r.rarity} size={6} className="justify-center" />
                </div>
              </div>
              {r.kind === "new" && <span className="absolute -top-1.5 -right-1 rounded-full bg-gold px-1.5 text-[9px] font-extrabold text-ink-950">NOVO</span>}
            </motion.div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-4">
        <Button onClick={closeSummon}>Concluir</Button>
        <Button
          variant="gold"
          disabled={fragments < PULL_COST * count}
          onClick={() => {
            closeSummon();
            startSummon(count);
          }}
        >
          De novo {count}×
        </Button>
      </div>
    </>
  );
}
