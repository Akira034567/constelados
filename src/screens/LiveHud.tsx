import { CircleSlash, Crown, Flag, Hourglass, Loader2, Scale, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { clockLeft, closeLive, useLive, type LiveEnd } from "../online/live";
import { Astrolabes, Dust, Elixirs, Fragments } from "../ui/bits";
import { Button } from "../ui/Button";
import { motivoText, OUTCOME_TITLE } from "./MatchScreen";

/**
 * O que a luta online mostra por cima da tela de batalha: o relógio do Duelo, se o parceiro do
 * cooperativo está pronto, os avisos (sua vez, rodada, tempo esgotado) e o resultado.
 */
export function LiveHud() {
  const kind = useLive((s) => s.kind);
  return (
    <>
      {kind === "duel" && <DuelClocks />}
      <Notice />
      <EndOverlay />
    </>
  );
}

const secs = (ms: number) => Math.ceil(ms / 1000);
const mmss = (ms: number) => {
  const s = secs(ms);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Os dois relógios: o da ativação (25 s) de quem está na vez e a reserva de cada um. */
function DuelClocks() {
  const clocks = useLive((s) => s.clocks);
  const clockAt = useLive((s) => s.clockAt);
  const me = useLive((s) => s.me);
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
        {turn && left.activation > 0 && (
          <span className="flex items-center gap-0.5">
            <Hourglass size={11} /> {secs(left.activation)}
          </span>
        )}
        <span className={turn && left.activation > 0 ? "opacity-70" : ""}>{mmss(left.reserve[team]!)}</span>
      </div>
    );
  };
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-center gap-2 px-3" style={{ top: "calc(env(safe-area-inset-top, 0px) + 54px)" }}>
      {side(me)}
      {side(me === 0 ? 1 : 0)}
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
