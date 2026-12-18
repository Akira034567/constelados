import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Unit } from "../game/core/battle";
import { HEROES, type HeroId } from "../game/data/heroes";
import { TWIN_NAME, twinOf } from "../game/data/twins";
import { useReducedMotion } from "../game/render/quality";
import { ULT_RELEASE_MS, ULT_WINDUP_MS } from "../game/render/vfx/bridge";
import { profileOf } from "../game/render/vfx/profiles";
import { isMine } from "../game/render/viewer";
import { useBattle } from "../store/battle";
import { battleNow, battleRate } from "../store/battleClock";
import { portraitUrl } from "../ui/Portrait";

/** Quanto o cut-in fica (ms da batalha): sai pouco antes da liberação, para o golpe tomar a tela. */
const SHOW = ULT_WINDUP_MS - ULT_RELEASE_MS - 60;

interface Shown {
  seq: number;
  unit: Unit;
  /** Duração na hora da página (já no ritmo da luta). */
  ms: number;
}

/**
 * O cut-in da ultimate: uma faixa diagonal na cor do herói corta a tela com linhas de velocidade, o
 * retrato dele entra deslizando e o nome da ultimate bate ao lado. Dura a preparação (a energia sendo
 * sugada) e sai logo antes do golpe. Do adversário (no duelo), vem do outro lado.
 */
export function UltCutIn() {
  const fx = useBattle((s) => s.fx);
  const [shown, setShown] = useState<Shown | null>(null);
  const seen = useRef<Set<number> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const now = battleNow();
    // Ao montar, o que já passou não toca de novo.
    if (!seen.current) {
      seen.current = new Set(fx.filter((f) => f.event.t === "ult" && f.at < now).map((f) => f.seq));
    }
    for (const f of fx) {
      if (f.event.t !== "ult" || seen.current.has(f.seq)) continue;
      seen.current.add(f.seq);
      if (now - f.at > 250) continue;
      const id = f.event.id;
      const unit = useBattle.getState().state?.units.find((u) => u.id === id);
      if (!unit || !(unit.kind in HEROES)) continue;
      const rate = battleRate();
      const ms = SHOW / rate;
      setShown({ seq: f.seq, unit, ms });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setShown(null), Math.max(0, (f.at - now) / rate) + ms);
    }
  }, [fx]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return <AnimatePresence>{shown && <CutIn key={shown.seq} shown={shown} />}</AnimatePresence>;
}

function CutIn({ shown }: { shown: Shown }) {
  const reduced = useReducedMotion();
  const { unit, ms } = shown;
  const heroId = unit.kind as HeroId;
  const hero = HEROES[heroId];
  const twin = twinOf(unit);
  const { color, accent } = profileOf(unit.kind, unit.side);
  // O adversário entra pelo outro lado.
  const side = isMine(unit) ? 1 : -1;
  const s = ms / 1000;
  const name = twin ? TWIN_NAME[twin] : hero.name;
  const title = hero.ult?.name ?? "Ultimate";
  // O nome cabe numa linha: os longos (Bastão de Asclépio) encolhem.
  const titleSize = Math.min(38, Math.floor(520 / Math.max(10, title.length)));

  return (
    <motion.div
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
      initial={{ opacity: reduced ? 0 : 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduced ? 0.15 : 0.12 } }}
      transition={{ duration: 0.12 }}
    >
      <motion.div
        className="absolute inset-x-[-15%] top-[59%] h-[140px]"
        style={{ rotate: -5 * side, originX: side > 0 ? 0 : 1 }}
        initial={reduced ? false : { scaleY: 0.05, scaleX: 0.4 }}
        animate={{ scaleY: 1, scaleX: 1 }}
        exit={reduced ? undefined : { x: `${30 * side}%`, scaleY: 0.6 }}
        transition={{ duration: 0.16, ease: [0.2, 0.9, 0.3, 1] }}
      >
        {/* A faixa: escura no meio, acesa nas pontas, na cor do herói. */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{
            background: `linear-gradient(${side > 0 ? 90 : 270}deg, ${color}f2 0%, #0b0a1ef0 38%, #0b0a1ef0 70%, ${color}cc 100%)`,
            boxShadow: `0 0 40px ${color}88, inset 0 0 30px #00000080`,
          }}
        >
          {/* Linhas de velocidade correndo. */}
          {!reduced && (
            <div
              className="absolute inset-0 opacity-70 mix-blend-screen"
              style={{
                backgroundImage: `repeating-linear-gradient(90deg, transparent 0 34px, ${accent}55 34px 36px, transparent 36px 70px, #ffffff40 70px 71px, transparent 71px 140px)`,
                backgroundSize: "420px 100%",
                transform: side < 0 ? "scaleX(-1)" : undefined,
                animation: `ult-speed ${Math.round(260 / Math.max(0.2, s / 0.62))}ms linear infinite`,
              }}
            />
          )}
          {/* O herói: entra deslizando e segue andando devagar. */}
          <motion.img
            src={portraitUrl(heroId, "full", twin)}
            alt=""
            draggable={false}
            className="absolute h-[420px] max-w-none"
            style={{ top: -30, [side > 0 ? "left" : "right"]: "14%", filter: `drop-shadow(0 0 14px ${color})`, transform: side < 0 ? "scaleX(-1)" : undefined }}
            initial={reduced ? false : { x: -260 * side, opacity: 0 }}
            animate={reduced ? { opacity: 1 } : { x: [-260 * side, 6 * side, 22 * side], opacity: 1 }}
            transition={reduced ? { duration: 0.15 } : { duration: s, times: [0, 0.3, 1], ease: ["easeOut", "linear"] }}
            onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = "none")}
          />
          {/* Clarão branco na entrada da faixa. */}
          {!reduced && (
            <motion.div
              className="absolute inset-0 bg-white"
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            />
          )}
        </div>
        {/* Os filetes de luz nas bordas. */}
        <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)` }} />
        <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${accent}, #ffffff, ${accent}, transparent)` }} />
        {/* O nome: o herói pequeno em cima, a ultimate grande. */}
        <motion.div
          className={`absolute top-1/2 flex -translate-y-1/2 flex-col ${side > 0 ? "right-[19%] items-end text-right" : "left-[19%] items-start text-left"}`}
          initial={reduced ? false : { x: 90 * side, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.2, delay: reduced ? 0 : 0.07, ease: [0.2, 0.9, 0.3, 1] }}
          style={{ rotate: 0 }}
        >
          <span className="text-[13px] font-bold tracking-[0.32em] uppercase" style={{ color: accent, textShadow: "0 2px 6px #000" }}>
            {name}
          </span>
          <span
            className="display gold-text leading-[1.02] tracking-[0.03em] whitespace-nowrap uppercase"
            style={{ fontSize: titleSize, filter: `drop-shadow(0 0 10px ${color}) drop-shadow(0 3px 4px #000)` }}
          >
            {title}
          </span>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
