import { CircleSlash, Crown, Flag, Hourglass, Loader2, Scale, Sparkle, UserRound, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { teamOf } from "../game/core/battle/grid";
import { actionsLeft } from "../game/core/pvp";
import type { HeroId } from "../game/data/heroes";
import { DUEL_ACTIONS, DUEL_FIRST_ACTIONS } from "../game/data/pvp";
import { useReducedMotion } from "../game/render/quality";
import { actionsText, clockLeft, closeLive, finishToss, useLive, type LiveEnd } from "../online/live";
import { Astrolabes, Dust, Elixirs, Fragments } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { motivoText, OUTCOME_TITLE } from "./MatchScreen";

/**
 * O que a luta online mostra por cima da tela de batalha: o sorteio de quem começa e o relógio do
 * Duelo, se o parceiro do cooperativo está pronto, os avisos (sua vez, rodada, tempo esgotado) e o
 * resultado.
 */
export function LiveHud() {
  const kind = useLive((s) => s.kind);
  return (
    <>
      {kind === "duel" && <DuelClocks />}
      <Notice />
      {kind === "duel" && <DuelToss />}
      <EndOverlay />
    </>
  );
}

const secs = (ms: number) => Math.ceil(ms / 1000);
const mmss = (ms: number) => {
  const s = secs(ms);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Os dois relógios: o da vez (40 s) de quem está na vez, as ações dela e a reserva de cada um. */
function DuelClocks() {
  const clocks = useLive((s) => s.clocks);
  const clockAt = useLive((s) => s.clockAt);
  const me = useLive((s) => s.me);
  const duel = useLive((s) => s.duel);
  const over = useLive((s) => !!s.end);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (over) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [over]);
  if (!clocks || over) return null;
  const left = clockLeft(clocks, clockAt, now);
  const side = (team: 0 | 1) => {
    const turn = left.team === team;
    const low = turn && left.activation === 0 && left.reserve[team]! < 15_000;
    return (
      <div
        className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold tabular-nums ${
          turn ? (low ? "bg-danger text-white" : team === me ? "bg-gold/90 text-ink-950" : "bg-danger/80 text-white") : "glass text-dim"
        }`}
      >
        <span className="text-[10.5px] tracking-wide uppercase opacity-80">{team === me ? "Você" : "Rival"}</span>
        {turn && actionPips(team)}
        {turn && left.activation > 0 && (
          <span className="flex items-center gap-0.5">
            <Hourglass size={11} /> {secs(left.activation)}
          </span>
        )}
        <span className={turn && left.activation > 0 ? "opacity-70" : ""}>{mmss(left.reserve[team]!)}</span>
      </div>
    );
  };
  /** As ações da vez: cheias as que sobram, apagadas as já gastas (a do herói ativo inclusive). */
  function actionPips(team: 0 | 1) {
    if (!duel || duel.turn !== team || duel.winner !== null) return null;
    const spent = duel.used.length;
    const total = spent + actionsLeft(duel, team);
    if (total === 0) return null;
    return (
      <span className="flex items-center gap-[3px]" role="img" aria-label={`${actionsText(total - spent)} de ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`size-[7px] rounded-full bg-current ${i < spent ? "opacity-30" : ""}`} />
        ))}
      </span>
    );
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-center gap-2 px-3" style={{ top: "calc(env(safe-area-inset-top, 0px) + 54px)" }}>
      {side(me)}
      {side(me === 0 ? 1 : 0)}
    </div>
  );
}

// ------------------------------------------------------------------ sorteio de quem começa

/** As trocas de lado da roleta (ms entre uma e outra): começa rápida e freia. Número par: termina onde começou. */
const TOSS_STEPS = [70, 75, 80, 90, 100, 115, 130, 150, 175, 210, 255, 320];
/** A entrada (os dois lados chegando) antes de a roleta girar. */
const TOSS_ENTER_MS = 450;
/** O resultado na tela antes de sumir sozinho (tocar pula). */
const TOSS_HOLD_MS = 2300;

/** O sorteio de quem começa, no começo do duelo (só uma vez por partida). */
function DuelToss() {
  const toss = useLive((s) => s.toss);
  return <AnimatePresence>{toss && <TossOverlay key={toss.at} first={toss.first} />}</AnimatePresence>;
}

/**
 * Você à esquerda, o rival à direita, a estrela girando no meio e a luz indo de um lado para o outro
 * até frear em quem começa. O resultado já veio do servidor; a roleta só o revela. No fim, quem começa
 * leva "1 ação" e o outro "2 ações", a regra do duelo em uma linha.
 */
function TossOverlay({ first }: { first: 0 | 1 }) {
  const me = useLive((s) => s.me);
  const people = useLive((s) => s.people);
  const duel = useLive((s) => s.duel);
  const reduced = useReducedMotion();
  const rival: 0 | 1 = me === 0 ? 1 : 0;
  // Lados na tela: 0 = você (esquerda), 1 = o rival (direita).
  const winner: 0 | 1 = first === me ? 0 : 1;
  const [lit, setLit] = useState<0 | 1>(winner);
  const [landed, setLanded] = useState(reduced);

  useEffect(() => {
    const ids: ReturnType<typeof setTimeout>[] = [];
    if (reduced) {
      sfx("confirm");
      ids.push(setTimeout(finishToss, TOSS_HOLD_MS));
      return () => ids.forEach(clearTimeout);
    }
    let t = TOSS_ENTER_MS;
    TOSS_STEPS.forEach((gap, i) => {
      t += gap;
      ids.push(
        setTimeout(() => {
          setLit((v) => (v === 0 ? 1 : 0));
          if (i % 2 === 0 || i > TOSS_STEPS.length - 5) sfx("tap");
        }, t),
      );
    });
    ids.push(
      setTimeout(() => {
        setLanded(true);
        sfx("confirm");
        haptic("select");
      }, t + 140),
    );
    ids.push(setTimeout(finishToss, t + 140 + TOSS_HOLD_MS));
    return () => ids.forEach(clearTimeout);
  }, [reduced]);

  const avatarOf = (team: 0 | 1): HeroId | null =>
    people[team]?.avatar ?? ((duel?.battle.units.find((u) => u.side === "hero" && teamOf(u) === team)?.kind as HeroId | undefined) ?? null);
  const nameOf = (team: 0 | 1): string => people[team]?.nome ?? (team === me ? "Você" : "Rival");
  const title = !landed ? "Quem começa?" : first === me ? "Você começa" : `${people[rival]?.nome ?? "O rival"} começa`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      onClick={() => landed && finishToss()}
      className="interactive absolute inset-0 z-40 flex flex-col items-center justify-center bg-ink-950/80 px-4 backdrop-blur-[3px]"
      data-testid="duel-toss"
      role="dialog"
      aria-label={landed ? title : "Sorteio de quem começa"}
    >
      <span className="text-[11px] font-bold tracking-[0.22em] text-faint uppercase">Sorteio</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.h2
          key={title}
          initial={{ opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
          className={`display mt-1.5 text-center text-[30px] leading-none ${landed ? "gold-text" : "text-star"}`}
        >
          {title}
        </motion.h2>
      </AnimatePresence>

      <div className="mt-7 flex items-center justify-center gap-2.5">
        <TossSeat side={0} heroId={avatarOf(me)} name={nameOf(me)} tag="Você" lit={lit === 0} landed={landed} won={winner === 0} />
        <TossCoin landed={landed} lit={lit} reduced={reduced} />
        <TossSeat side={1} heroId={avatarOf(rival)} name={nameOf(rival)} tag="Rival" lit={lit === 1} landed={landed} won={winner === 1} />
      </div>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: landed ? 1 : 0 }}
        transition={{ delay: landed ? 0.25 : 0 }}
        className="mt-6 max-w-72 text-center text-[12.5px] leading-snug text-dim"
      >
        Quem começa joga {actionsText(DUEL_FIRST_ACTIONS)}. Depois, {actionsText(DUEL_ACTIONS)} para cada um.
      </motion.p>
    </motion.div>
  );
}

function TossSeat({ side, heroId, name, tag, lit, landed, won }: { side: 0 | 1; heroId: HeroId | null; name: string; tag: string; lit: boolean; landed: boolean; won: boolean }) {
  const glow = landed ? won : lit;
  return (
    <motion.div
      initial={{ opacity: 0, x: side === 0 ? -36 : 36 }}
      animate={{ opacity: landed && !won ? 0.55 : 1, x: 0, scale: landed ? (won ? 1.1 : 0.9) : lit ? 1.05 : 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
      className="flex w-[118px] flex-col items-center"
    >
      <span className="text-[10px] font-bold tracking-[0.16em] text-faint uppercase">{tag}</span>
      <div
        className={`relative mt-1.5 rounded-full p-[3px] transition-[background-color,box-shadow] duration-100 ${
          glow ? "bg-gradient-to-b from-[#fff3cf] via-gold to-gold-deep shadow-[0_0_30px_rgba(237,197,107,0.7)]" : "bg-white/12"
        }`}
      >
        {heroId ? (
          <Portrait heroId={heroId} className={`size-[92px] rounded-full ${landed && !won ? "grayscale" : ""}`} />
        ) : (
          <div className="grid size-[92px] place-items-center rounded-full bg-ink-800">
            <UserRound size={40} className="text-dim" />
          </div>
        )}
        {landed && won && (
          <motion.span
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: -12 }}
            transition={{ type: "spring", stiffness: 420, damping: 16, delay: 0.05 }}
            className="absolute -top-3 -left-1"
          >
            <Crown size={26} className="fill-gold text-gold drop-shadow-[0_0_8px_rgba(237,197,107,0.9)]" />
          </motion.span>
        )}
      </div>
      <span className="mt-2 max-w-full truncate text-[14px] font-bold text-star">{name}</span>
      <motion.span
        initial={false}
        animate={{ opacity: landed ? 1 : 0, y: landed ? 0 : 4 }}
        transition={{ delay: landed ? 0.15 : 0 }}
        className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${won ? "bg-gold text-ink-950" : "glass text-dim"}`}
      >
        {actionsText(won ? DUEL_FIRST_ACTIONS : DUEL_ACTIONS)}
      </motion.span>
    </motion.div>
  );
}

/** A estrela do meio: gira enquanto a roleta corre e, no fim, aponta para quem começa. */
function TossCoin({ landed, lit, reduced }: { landed: boolean; lit: 0 | 1; reduced: boolean }) {
  return (
    <div className="relative grid size-14 shrink-0 place-items-center" style={{ perspective: 400 }}>
      <motion.div
        animate={
          reduced
            ? { rotateY: 0 }
            : landed
              ? { rotateY: 0, scale: [1.3, 1], x: lit === 0 ? -4 : 4 }
              : { rotateY: [0, 360] }
        }
        transition={landed || reduced ? { duration: 0.35 } : { duration: 0.42, repeat: Infinity, ease: "linear" }}
        className="grid size-14 place-items-center rounded-full bg-gradient-to-b from-[#fff3cf] via-gold to-gold-deep shadow-[0_0_22px_rgba(237,197,107,0.55)]"
      >
        <Sparkle size={26} strokeWidth={2.2} className="fill-ink-950 text-ink-950" />
      </motion.div>
    </div>
  );
}

/**
 * Como está o parceiro do cooperativo. Entra na pilha do topo da tela da luta (abaixo das intenções e
 * acima das dicas), para não cobrir nada.
 */
export function PartnerChip() {
  const kind = useLive((s) => s.kind);
  const coop = useLive((s) => s.coop);
  const me = useLive((s) => s.me);
  if (kind !== "coop" || !coop || coop.battle.phase !== "player") return null;
  const ready = coop.ready[me === 0 ? 1 : 0];
  return (
    <div className="pointer-events-none mx-3 mt-1.5 flex justify-end">
      <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${ready ? "bg-gold/90 text-ink-950" : "glass text-dim"}`}>
        <Users size={12} /> {ready ? "Parceiro pronto" : "Parceiro jogando"}
      </span>
    </div>
  );
}

/** Aviso curto no meio da tela (sua vez, rodada nova, tempo esgotado, recusa do servidor). */
function Notice() {
  const notice = useLive((s) => s.notice);
  const [shown, setShown] = useState<typeof notice>(null);
  useEffect(() => {
    if (!notice) return;
    setShown(notice);
    const id = setTimeout(() => setShown(null), 1300);
    return () => clearTimeout(id);
  }, [notice]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.at}
          initial={{ opacity: 0, scaleX: 0.6 }}
          animate={{ opacity: 1, scaleX: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none absolute inset-x-0 top-[30%] z-20 flex justify-center"
        >
          <div
            className={`w-full py-3 text-center ${shown.tone === "red" ? "bg-gradient-to-r from-transparent via-[#3a0f1f]/90 to-transparent" : "bg-gradient-to-r from-transparent via-ink-950/90 to-transparent"}`}
          >
            <span className={`display text-[26px] leading-none tracking-[0.05em] uppercase ${shown.tone === "red" ? "text-[#ff9db0]" : shown.tone === "gold" ? "gold-text" : "text-star"}`}>
              {shown.text}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Coroa só na vitória: a derrota é a bandeira baixada; o empate, a balança. */
function OutcomeIcon({ mine }: { mine: LiveEnd["mine"] }) {
  const Icon = { vitoria: Crown, derrota: Flag, empate: Scale, cancelada: CircleSlash }[mine];
  return <Icon size={30} className={`mx-auto ${mine === "vitoria" ? "text-gold" : "text-dim"}`} />;
}

function EndOverlay() {
  const end = useLive((s) => s.end);
  const [visible, setVisible] = useState(false);
  // O golpe final anima antes do resultado subir.
  useEffect(() => {
    if (!end) return setVisible(false);
    const id = setTimeout(() => setVisible(true), 1200);
    return () => clearTimeout(id);
  }, [!!end]); // eslint-disable-line react-hooks/exhaustive-deps
  const reward = end?.reward;
  const won = end?.mine === "vitoria";
  return (
    <AnimatePresence>
      {end && visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="interactive absolute inset-0 z-30 flex items-center justify-center bg-ink-950/75 px-6 backdrop-blur-[2px]"
        >
          <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }} className="glass w-full max-w-80 rounded-[28px] p-5 text-center ring-1 ring-gold/25">
            <OutcomeIcon mine={end.mine} />
            <h2 className={`display mt-1 text-[34px] leading-none ${won ? "gold-text" : "text-star"}`}>{OUTCOME_TITLE[end.mine]}</h2>
            {end.motivo && <p className="mt-2 text-[12.5px] text-dim">{motivoText(end.motivo)}</p>}
            {end.detail && <p className="mt-2 text-[13px] text-star tabular-nums">{end.detail}</p>}
            {end.rating && (
              <div className="mt-3 text-[13px]">
                <span className="font-bold text-star">{end.rating.liga.name}</span>
                {end.rating.liga.provisional && <span className="ml-1 text-[11px] text-faint">provisória</span>}
                <span className="ml-2 text-dim tabular-nums">{end.rating.rating}</span>
              </div>
            )}
            {reward && (reward.fragments > 0 || reward.elixirs > 0 || reward.dust > 0 || reward.astrolabes > 0) && (
              <div className="mt-3 flex items-center justify-center gap-3">
                {reward.fragments > 0 && <Fragments value={reward.fragments} />}
                {reward.astrolabes > 0 && <Astrolabes value={reward.astrolabes} />}
                {reward.elixirs > 0 && <Elixirs value={reward.elixirs} size={18} />}
                {reward.dust > 0 && <Dust value={reward.dust} />}
              </div>
            )}
            {!end.confirmed && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-faint">
                <Loader2 size={13} className="animate-spin" /> Confirmando com o servidor…
              </p>
            )}
            <Button variant="gold" className="mt-4 w-full" onClick={closeLive}>
              Voltar à Arena
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
