import { CalendarDays, ChevronUp, Gem, Info, Repeat, Sparkles, Users } from "lucide-react";
import { animate, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  expectedPullsPer6,
  GUARANTEE_4_EVERY,
  HARD_PITY,
  PULL_COST,
  pullsToHardPity,
  SOFT_PITY_START,
  SOFT_PITY_STEP,
  SPARK_COST,
  STANDARD_RULES,
  STARTER_HARD_PITY,
  STARTER_PULLS,
  STARTER_RULES,
} from "../game/core/gacha";
import { resolveBanner, starterLeft, type BannerSlot, type RevealedPull } from "../game/core/collection";
import type { Rarity } from "../game/core/types";
import { featuredAt, ROTATION_DAYS, type BannerDef } from "../game/data/banners";
import { classLabel, DUST_PER_EXTRA, HEROES, MAX_AWAKENING, RARITY_LABEL } from "../game/data/heroes";
import { chooseStarter, claimSpark, useMeta } from "../store/meta";
import { advanceReveal, closeSummon, launch, phaseTime, revealTimeline, setAim, setSlot, skipSummon, startSummon, useSummon } from "../store/summon";
import { bell, midi } from "../ui/audio";
import { CLASS_ICON, Fragments, RARITY_COLOR, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { timeLeft, useNow } from "../ui/time";
import { TopBar } from "../ui/TopBar";
import { BannerSheet, CalendarSheet, StarterSheet } from "./BannerSheets";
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
  const pity = useMeta((s) => s.save.gacha.pity);
  const spark = useMeta((s) => s.save.gacha.spark);
  const starter = useMeta((s) => s.save.gacha.starter);
  const open = starter.pulls < STARTER_PULLS;
  const chosen = useSummon((s) => s.slot);
  // Acabou a Estreia: volta para o destaque da rotação.
  const slot = open ? chosen : "featured";
  useEffect(() => {
    if (slot !== chosen) setSlot(slot);
  }, [slot, chosen]);
  const now = useNow();
  const save = useMeta((s) => s.save);
  const target = resolveBanner(save, slot, now);
  const window = featuredAt(now);
  const banner = target?.banner ?? null;
  const rules = slot === "starter" ? STARTER_RULES : STANDARD_RULES;
  const left = STARTER_PULLS - starter.pulls;
  const multi = slot === "starter" ? Math.min(10, left) : 10;
  const sparkHere = slot === "featured" ? (spark[window.banner.id] ?? 0) : 0;
  const sparkReady = sparkHere >= SPARK_COST;
  const rising = slot === "featured" && pity.since6 + 1 >= SOFT_PITY_START;

  const [rates, setRates] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [picker, setPicker] = useState(false);
  const [info, setInfo] = useState<{ banner: BannerDef; pick: boolean } | null>(null);

  const summon = (count: number) => {
    if (!startSummon(count)) return;
    haptic("select");
  };

  return (
    <>
      <TopBar title="Observatório" />
      <div className="px-5 pt-1">
        {open && <SlotSwitch slot={slot} left={left} until={timeLeft(window.end, now)} />}
        {banner ? (
          <>
            <div className="label !text-gold/90">
              {slot === "starter" ? `Sua Estreia · restam ${left} de ${STARTER_PULLS} puxadas` : `Em destaque · termina em ${timeLeft(window.end, now)}`}
            </div>
            <h2 className="display mt-1 text-[30px] leading-[1.05] text-star">{banner.name}</h2>
            <p className="font-lore mt-1 max-w-[300px] text-[15px] leading-snug text-dim italic">{banner.lore}</p>
            <div className="mt-3 flex items-center gap-2.5">
              <span className="holo rounded-full p-px">
                <span className="block rounded-full bg-ink-950/90 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.16em] text-star uppercase">★6</span>
              </span>
              <span className="display holo-text text-[22px] leading-none">{HEROES[banner.hero6].name}</span>
              <Stars rarity={6} size={10} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="glass interactive inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-gold-soft" onClick={() => setInfo({ banner, pick: false })}>
                <Users size={14} /> Quem está no banner
              </button>
              <button type="button" className="glass interactive inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-dim" onClick={() => setCalendar(true)}>
                <CalendarDays size={14} /> Calendário
              </button>
              {slot === "starter" && starter.pulls === 0 && (
                <button type="button" className="glass interactive inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-dim" onClick={() => setPicker(true)}>
                  <Repeat size={14} /> Trocar
                </button>
              )}
            </div>
          </>
        ) : (
          <StarterIntro onChoose={() => setPicker(true)} />
        )}
      </div>

      <div className="flex-1" />

      {banner && (
        <div className="space-y-2.5 px-4 pb-3">
          <div className="glass interactive rounded-[24px] p-4">
            <div className="grid grid-cols-3 gap-3">
              <PityStat label="★6 garantido em" value={pullsToHardPity(pity, rules)} note={rising ? "chance subindo" : undefined} />
              <PityStat label="★4+ garantido em" value={GUARANTEE_4_EVERY - pity.since4} />
              {slot === "featured" ? (
                <div className="min-w-0">
                  <div className="label !text-[9px] !tracking-[0.14em]">Faísca</div>
                  <div className="mt-0.5 text-[22px] leading-none font-bold tabular-nums">
                    {Math.min(sparkHere, SPARK_COST)}
                    <span className="text-xs font-semibold text-faint">/{SPARK_COST}</span>
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-star/10">
                    <div className="h-full rounded-full" style={{ width: `${(Math.min(sparkHere, SPARK_COST) / SPARK_COST) * 100}%`, background: "linear-gradient(90deg,#a993ff,#ff9de2)" }} />
                  </div>
                </div>
              ) : (
                <PityStat label="Estreia" value={left} note="uma vez só" />
              )}
            </div>
            <div className="rule my-3" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-dim">
                Taxa ★6 <strong className="text-star tabular-nums">{pct(rules.rates[6])}</strong> · ★5 <strong className="text-star tabular-nums">{pct(rules.rates[5])}</strong>
                {slot === "starter" && <span className="ml-1 font-semibold text-gold">em dobro</span>}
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
                  claimSpark();
                  sfx("reveal6");
                  haptic(6);
                }}
              >
                <Sparkles size={16} /> Levar {HEROES[window.banner.hero6].name} com a Faísca
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button className="h-[60px] flex-col !gap-0.5" disabled={fragments < PULL_COST} onClick={() => summon(1)}>
              <span className="display text-[17px] leading-none">Invocar 1×</span>
              <Fragments value={PULL_COST} className="text-xs text-dim" />
            </Button>
            <Button variant="gold" className="sheen h-[60px] flex-col !gap-0.5" disabled={multi < 2 || fragments < PULL_COST * multi} onClick={() => summon(multi)}>
              <span className="display text-[17px] leading-none">Invocar {multi}×</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold opacity-80">
                <Gem size={12} /> {(PULL_COST * multi).toLocaleString("pt-BR")}
                {multi === 10 && " · ★4+ garantido"}
              </span>
            </Button>
          </div>
          {fragments < PULL_COST && <p className="text-center text-xs text-dim">Fragmentos vêm das vitórias nas expedições.</p>}
        </div>
      )}

      <RatesSheet open={rates} onClose={() => setRates(false)} slot={slot} />
      <CalendarSheet open={calendar} onClose={() => setCalendar(false)} onOpen={(b) => setInfo({ banner: b, pick: false })} />
      <StarterSheet open={picker} onClose={() => setPicker(false)} onOpen={(b) => setInfo({ banner: b, pick: true })} />
      <BannerSheet
        banner={info?.banner ?? null}
        hideWhen={info?.pick}
        onClose={() => setInfo(null)}
        action={
          info?.pick
            ? {
                label: `Estrear com ${HEROES[info.banner.hero6].name}`,
                onClick: (b) => {
                  chooseStarter(b.id);
                  setSlot("starter");
                  setInfo(null);
                  setPicker(false);
                  sfx("reveal6");
                  haptic("select");
                },
              }
            : undefined
        }
      />
    </>
  );
}

const pct = (rate: number) => `${(rate * 100).toLocaleString("pt-BR")}%`;

/** As duas vagas do Observatório enquanto a Estreia não acabou. */
function SlotSwitch({ slot, left, until }: { slot: BannerSlot; left: number; until: string }) {
  const tabs: { id: BannerSlot; label: string; sub: string }[] = [
    { id: "starter", label: "Estreia", sub: `${left} puxadas` },
    { id: "featured", label: "Destaque", sub: `troca em ${until}` },
  ];
  return (
    <div className="glass interactive mb-3 grid grid-cols-2 gap-1 rounded-full p-1" role="tablist" aria-label="Banners">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={slot === t.id}
          onClick={() => {
            if (slot === t.id) return;
            haptic("tap");
            sfx("select");
            setSlot(t.id);
          }}
          className={`flex min-h-10 flex-col items-center justify-center rounded-full px-2 leading-tight transition-colors ${slot === t.id ? "btn-gold" : "text-dim"}`}
        >
          <span className="text-[13px] font-bold">{t.label}</span>
          <span className="text-[10px] font-semibold opacity-75 tabular-nums">{t.sub}</span>
        </button>
      ))}
    </div>
  );
}

/** Estreia ainda sem banner: o convite para escolher. */
function StarterIntro({ onChoose }: { onChoose(): void }) {
  return (
    <div className="glass interactive mt-1 rounded-[24px] p-4">
      <div className="label !text-gold/90">Sua Estreia</div>
      <h2 className="display mt-1 text-[26px] leading-[1.05] text-star">Escolha a primeira Nova</h2>
      <ul className="mt-2.5 space-y-1.5 text-[13px] leading-snug text-dim">
        {[
          "Qualquer um dos 15 banners, um para cada ★6.",
          `${STARTER_PULLS} puxadas, uma vez só, com ★6 e ★5 em dobro.`,
          `O ★6 escolhido chega até a ${STARTER_HARD_PITY}ª puxada.`,
        ].map((text) => (
          <li key={text} className="flex gap-2.5">
            <span className="mt-[7px] size-1 shrink-0 rotate-45 bg-gold/70" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <Button variant="gold" className="sheen mt-3.5 w-full" onClick={onChoose}>
        <span className="display text-[17px]">Escolher a Estreia</span>
      </Button>
    </div>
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

function RatesSheet({ open, onClose, slot }: { open: boolean; onClose(): void; slot: BannerSlot }) {
  const rules = slot === "starter" ? STARTER_RULES : STANDARD_RULES;
  const every = Math.round(expectedPullsPer6());
  const real = (100 / expectedPullsPer6()).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <Sheet open={open} onClose={onClose} title={slot === "starter" ? "Taxas da Estreia" : "Taxas e regras"}>
      <div className="well overflow-hidden rounded-2xl">
        {([6, 5, 4, 3] as Rarity[]).map((r) => (
          <div key={r} className="flex items-center gap-3 border-b border-star/5 px-3.5 py-2.5 last:border-0">
            <Stars rarity={r} size={11} />
            <span className="flex-1 text-sm text-dim">{RARITY_LABEL[r]}</span>
            <span className="font-bold tabular-nums">{pct(rules.rates[r])}</span>
          </div>
        ))}
      </div>
      <ul className="mt-4 space-y-2 text-sm leading-snug text-dim">
        {[
          ...(slot === "starter"
            ? [
                `Estreia: ${STARTER_PULLS} puxadas, uma vez só, com ★6 e ★5 em dobro. O ★6 do banner chega até a ${STARTER_HARD_PITY}ª.`,
                "As puxadas da Estreia também contam no pity dos banners em destaque.",
              ]
            : [
                `A partir da ${SOFT_PITY_START}ª puxada sem ★6, a chance sobe ${pct(SOFT_PITY_STEP).replace("%", "")} pontos por puxada. Na ${HARD_PITY}ª, é certa.`,
                `Com o pity, a taxa real de ★6 fica em torno de ${real}% (um a cada ~${every} puxadas).`,
              ]),
          `Em quaisquer ${GUARANTEE_4_EVERY} puxadas seguidas sai ao menos um ★4 ou melhor.`,
          "Cada banner tem um ★6 só: todo ★6 que sai é o dele. Os ★5 e ★4 são os do banner, e as Estrelas Anãs (★3) saem em todos.",
          `O pity é um só: as puxadas de um banner contam no seguinte. O destaque troca a cada ${ROTATION_DAYS} dias, igual para todo mundo.`,
          `Cada puxada no destaque soma 1 de Faísca nele. Com ${SPARK_COST}, você leva o ★6 do banner.`,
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
          {classLabel(def)}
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
  const bannerName = useSummon((s) => s.bannerName);
  const slot = useSummon((s) => s.slot);
  const fragments = useMeta((s) => s.save.fragments);
  const left = useMeta((s) => starterLeft(s.save));
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const count = results.length;
  // Na Estreia, "de novo" não passa das puxadas que sobraram.
  const again = slot === "starter" ? Math.min(count, left) : count;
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
      <TopBar title="Resultado" kicker={bannerName} />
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
        {slot === "starter" && left === 0 && <p className="mt-1 text-center text-xs font-semibold text-gold">Sua Estreia terminou. Daqui em diante, vale o banner em destaque.</p>}
      </div>
      <div className={`grid gap-2.5 px-4 pb-3 ${again > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
        <Button onClick={closeSummon}>Concluir</Button>
        {again > 0 && (
          <Button
            variant="gold"
            disabled={fragments < PULL_COST * again}
            onClick={() => {
              closeSummon();
              startSummon(again);
            }}
          >
            <span className="display">De novo {again}×</span>
          </Button>
        )}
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
