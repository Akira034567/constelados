import { Check, Copy, Crown, DoorOpen, Hourglass, Loader2, Share2, Swords, Users } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useNav } from "../app/nav";
import type { FightRef } from "../game/core/account";
import { squadIds } from "../game/core/save";
import { STAGES } from "../game/data/campaign";
import { HEROES, MAGNITUDE, type HeroId } from "../game/data/heroes";
import { nebulaById } from "../game/data/nebulae";
import { raidOfWeek } from "../game/data/raid";
import { inviteLink, inviteText, type Invite } from "../online/invite";
import { closeLive, leaveLive, openLive, pickLive, useLive, type LiveEnd } from "../online/live";
import { useMatch } from "../online/match";
import { useMeta } from "../store/meta";
import { LevelPill, Stars } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { Portrait } from "../ui/Portrait";
import { TopBar } from "../ui/TopBar";

/**
 * A partida online antes e depois da luta: a sala (com o código para o amigo), a escolha secreta do
 * esquadrão, a espera pelo outro e o fim que não chegou a ter luta. A luta em si é a tela de batalha,
 * com o controlador online (`src/online/live.ts`). Ver docs/MULTIJOGADOR.md.
 */
export function MatchScreen() {
  const matchId = useMatch((s) => s.matchId);
  const phase = useLive((s) => s.phase);
  const error = useLive((s) => s.error);
  const end = useLive((s) => s.end);
  const go = useNav((s) => s.go);

  useEffect(() => {
    if (matchId) void openLive(matchId);
    else go("arena", { replace: true });
  }, [matchId, go]);

  return (
    <>
      <TopBar title={useTitle()} kicker="Arena Celeste" currencies={false} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {phase === "conectando" && <Waiting text="Conectando à partida…" />}
        {phase === "erro" && <Failure text={error ?? "Não deu para abrir a partida."} />}
        {phase === "escolha" && <Lobby />}
        {phase === "jogando" && (
          <div className="mt-16 flex flex-col items-center gap-4">
            <p className="text-[14px] text-dim">A luta está em andamento.</p>
            <Button variant="gold" onClick={() => go("battle")}>
              <Swords size={17} /> Voltar à luta
            </Button>
          </div>
        )}
        {phase === "fim" && end && <EndCard end={end} />}
      </div>
    </>
  );
}

function useTitle(): string {
  const mode = useLive((s) => s.mode);
  const ref = useLive((s) => s.ref);
  if (mode === "duelo") return "Duelo ranqueado";
  if (mode === "amistoso") return "Duelo amistoso";
  if (mode === "raide") return raidOfWeek((ref as { semana?: number } | null)?.semana ?? 0).name;
  if (mode === "expedicao") return `A dois · ${fightName(ref as FightRef | null)}`;
  return "Partida";
}

function fightName(ref: FightRef | null): string {
  if (ref?.mode === "stage") return STAGES[ref.index]?.name ?? "Expedição";
  if (ref?.mode === "nebula") return nebulaById(ref.id)?.name ?? "Nebulosa";
  return "Expedição";
}

function Waiting({ text }: { text: string }) {
  return (
    <div className="mt-24 flex flex-col items-center gap-3 text-[14px] text-dim">
      <Loader2 size={26} className="animate-spin text-gold" />
      {text}
    </div>
  );
}

function Failure({ text }: { text: string }) {
  return (
    <div className="mt-20 flex flex-col items-center gap-4 text-center">
      <p className="max-w-72 text-[14px] text-dim">{text}</p>
      <Button onClick={closeLive}>Voltar à Arena</Button>
    </div>
  );
}

/** Segundos que faltam para `iso` (atualiza a cada segundo). */
function useCountdown(iso: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// ------------------------------------------------------------------ sala e escolha

function Lobby() {
  const players = useLive((s) => s.players);
  const code = useLive((s) => s.code);
  const kind = useLive((s) => s.kind);
  const deadline = useLive((s) => s.deadline);
  const left = useCountdown(deadline);

  if (players < 2)
    return (
      <div className="mt-8 flex flex-col items-center gap-4 text-center">
        <Users size={30} className="text-cyan" />
        <p className="text-[14px] text-dim">{kind === "duel" ? "Mande o convite para quem vai duelar com você." : "Mande o convite para quem vai jogar com você."}</p>
        {code && <RoomInvite invite={{ kind: kind === "coop" ? "coop" : "duel", code }} />}
        <p className="flex items-center gap-1.5 text-[12.5px] text-faint">
          <Loader2 size={13} className="animate-spin" /> Esperando o outro entrar{left !== null ? ` · ${clock(left)}` : ""}
        </p>
        <Button className="mt-4" sound="back" onClick={() => void leaveLive()}>
          <DoorOpen size={16} /> Fechar a sala
        </Button>
      </div>
    );
  return <Picker />;
}

/**
 * O convite da sala: um link que, tocado, abre o jogo e já entra nesta sala (`src/online/invite.ts`),
 * pelo compartilhar do celular (WhatsApp, mensagem...). Sem ele (no PC), o link vai para a área de
 * transferência. O código fica embaixo, para quem preferir digitar; tocar nele copia.
 */
function RoomInvite({ invite }: { invite: Invite }) {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const flash = (what: "link" | "code") => {
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };
  const share = async () => {
    const text = inviteText(invite);
    const url = inviteLink(invite, location.href);
    try {
      if (navigator.share) await navigator.share({ title: "Constelados", text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        flash("link");
      }
    } catch {
      // o jogador desistiu de compartilhar
    }
  };
  const copyCode = async () => {
    haptic("tap");
    try {
      await navigator.clipboard.writeText(invite.code);
      flash("code");
    } catch {
      // sem área de transferência
    }
  };
  return (
    <div className="flex w-full max-w-[300px] flex-col items-center gap-2.5">
      <Button variant="gold" className="h-14 w-full text-[16px]" sound="confirm" onClick={() => void share()}>
        {copied === "link" ? <Check size={18} /> : <Share2 size={18} />} {copied === "link" ? "Link copiado" : "Enviar convite"}
      </Button>
      <button type="button" onClick={() => void copyCode()} className="interactive flex items-center gap-2.5 rounded-full px-3 py-1.5" aria-label={`Copiar o código ${invite.code}`}>
        <span className="text-[12px] text-faint">ou o código</span>
        <span className="font-mono text-[20px] font-bold tracking-[0.3em] text-gold-soft">{invite.code}</span>
        {copied === "code" ? <Check size={15} className="text-gold" /> : <Copy size={15} className="text-dim" />}
      </button>
    </div>
  );
}

/**
 * Escolha secreta: os heróis da coleção (só os que a conta tem, como estão), na ordem das vagas. O
 * outro só vê o esquadrão quando a luta começa.
 */
function Picker() {
  const kind = useLive((s) => s.kind);
  const mode = useLive((s) => s.mode);
  const me = useLive((s) => s.me);
  const picked = useLive((s) => s.picked);
  const sent = useLive((s) => s.pickSent);
  const deadline = useLive((s) => s.deadline);
  const left = useCountdown(deadline);
  const roster = useMeta((s) => s.save.roster);
  const squad = useMeta((s) => s.save.squad);
  const size = mode === "expedicao" ? 2 : 4;
  const [chosen, setChosen] = useState<HeroId[]>(() => squadIds(squad).slice(0, size));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const other = picked[me === 0 ? 1 : 0];

  const owned = useMemo(
    () =>
      (Object.keys(roster) as HeroId[]).sort(
        (a, b) => HEROES[b].rarity - HEROES[a].rarity || (roster[b]?.level ?? 0) - (roster[a]?.level ?? 0) || HEROES[a].name.localeCompare(HEROES[b].name),
      ),
    [roster],
  );
  const power = chosen.reduce((s, id) => s + MAGNITUDE[HEROES[id].rarity], 0);

  const toggle = (id: HeroId) => {
    haptic("select");
    setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < size ? [...list, id] : list));
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await pickLive(chosen);
      sfx("confirm");
    } catch (e) {
      sfx("error");
      setError(e instanceof Error ? e.message : "não deu certo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="glass flex items-center gap-3 rounded-[20px] px-3.5 py-2.5">
        <Hourglass size={18} className="shrink-0 text-gold" />
        <p className="flex-1 text-[12.5px] leading-snug text-dim">
          {kind === "duel"
            ? "Escolha às cegas: o adversário só vê o seu esquadrão quando a luta começar."
            : size === 2
              ? "Cada um leva dois heróis. Vocês jogam juntos e cada um comanda os seus."
              : "Cada um leva até quatro heróis contra os Eclipses Gêmeos."}
        </p>
        {left !== null && <span className="display text-[18px] text-gold tabular-nums">{clock(left)}</span>}
      </div>

      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: size }, (_, i) => chosen[i]).map((id, i) => (
          <div key={i} className="well relative aspect-[3/4] overflow-hidden rounded-[14px]">
            {id ? (
              <button type="button" className="interactive absolute inset-0" onClick={() => toggle(id)} aria-label={`Tirar ${HEROES[id].name}`}>
                <Portrait heroId={id} framing="bust" className="!absolute inset-0" />
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink-950/95 to-transparent px-1.5 pt-4 pb-1 text-[11px] font-semibold">{HEROES[id].name}</span>
              </button>
            ) : (
              <span className="absolute inset-0 grid place-items-center text-[11px] text-faint">vaga {i + 1}</span>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between px-1 text-[12px] text-dim">
        <span>
          {chosen.length}/{size} · Magnitude {power}
        </span>
        <span className={other ? "text-gold" : ""}>{other ? "O outro já escolheu" : "O outro ainda escolhe"}</span>
      </div>

      <Button variant="gold" className="h-13 w-full text-[16px]" sound="confirm" disabled={busy || chosen.length === 0} onClick={() => void confirm()}>
        {busy ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
        {sent ? "Trocar a escolha" : "Confirmar"}
      </Button>
      {sent && !other && (
        <p className="flex items-center justify-center gap-1.5 text-[12.5px] text-faint">
          <Loader2 size={13} className="animate-spin" /> Esperando a escolha do outro
        </p>
      )}
      {error && <p className="text-center text-[12.5px] text-danger">{error}</p>}

      <div className="grid grid-cols-4 gap-2 pt-1">
        {owned.map((id) => {
          const on = chosen.includes(id);
          const hero = roster[id]!;
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => toggle(id)}
              className={`interactive relative aspect-[3/4] overflow-hidden rounded-[14px] ring-2 ${on ? "ring-gold" : "ring-transparent"}`}
              aria-pressed={on}
              aria-label={HEROES[id].name}
            >
              <Portrait heroId={id} framing="bust" className={`!absolute inset-0 ${on ? "" : "opacity-85"}`} />
              <Stars rarity={HEROES[id].rarity} size={6} compact className="absolute top-1.5 left-1.5" />
              <LevelPill level={hero.level} ascension={hero.ascension} compact className="absolute top-1 right-1 !bg-ink-950/80" />
              {on && (
                <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-bold text-ink-950">{chosen.indexOf(id) + 1}</span>
              )}
            </motion.button>
          );
        })}
      </div>
      <Button className="mt-2 w-full text-[13px]" sound="back" onClick={() => void leaveLive()}>
        <DoorOpen size={15} /> Sair da partida
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ fim

const MOTIVO: Record<string, string> = {
  sala_vazia: "Ninguém entrou na sala a tempo.",
  sala_fechada: "A sala foi fechada.",
  escolha: "A escolha não terminou a tempo.",
  desistencia: "Alguém desistiu.",
  ausencia: "Alguém sumiu da partida.",
  tempo: "Três tempos esgotados seguidos.",
  inatividade: "A partida ficou parada tempo demais.",
  elimination: "Eliminação.",
  score: "Na rodada final, pela vida que sobrou.",
  resign: "Desistência.",
  timeout: "Três tempos esgotados seguidos.",
  vitoria: "O Eclipse caiu.",
  derrota: "Os heróis caíram.",
};

export const OUTCOME_TITLE: Record<LiveEnd["mine"], string> = {
  vitoria: "Vitória",
  derrota: "Derrota",
  empate: "Empate",
  cancelada: "Partida cancelada",
};

export const motivoText = (motivo: string | null) => (motivo ? (MOTIVO[motivo] ?? "") : "");

function EndCard({ end }: { end: LiveEnd }) {
  return (
    <div className="mt-16 flex flex-col items-center gap-3 text-center">
      <Crown size={30} className={end.mine === "vitoria" ? "text-gold" : "text-dim"} />
      <h2 className="display text-[30px]">{OUTCOME_TITLE[end.mine]}</h2>
      <p className="max-w-72 text-[13px] text-dim">{motivoText(end.motivo)}</p>
      <Button variant="gold" className="mt-3" onClick={closeLive}>
        Voltar à Arena
      </Button>
    </div>
  );
}
