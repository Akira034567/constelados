import { DoorOpen, Loader2, Swords, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../online/api";
import { dropInvite, useInvite } from "../online/invite";
import { enterMatch } from "../online/match";
import { joinCoopRoom, joinFriendlyRoom } from "../online/modes";
import { flushAccount, useOnline } from "../online/session";
import { useMeta } from "../store/meta";
import { Button } from "../ui/Button";
import { sfx } from "../ui/feedback";
import { Sheet } from "../ui/Sheet";
import { SignIn } from "./AccountSheet";

/**
 * O jogo abriu por um link de convite (`src/online/invite.ts`): com a conta online de pé, entra na
 * sala sozinho e vai para a partida. Sem conta, oferece entrar (convidado já duela) e entra logo em
 * seguida. Espera a abertura do tutorial terminar, para não brigar com ela.
 */
export function InviteSheet() {
  const invite = useInvite((s) => s.invite);
  const phase = useOnline((s) => s.phase);
  const intro = useMeta((s) => !s.save.tutorial.intro);
  const [error, setError] = useState<string | null>(null);
  // Um pedido por convite: o efeito roda de novo a cada troca de fase da conta.
  const tried = useRef<string | null>(null);

  useEffect(() => {
    if (!invite || phase !== "on" || intro || error) return;
    const key = `${invite.kind}:${invite.code}`;
    if (tried.current === key) return;
    tried.current = key;
    void (async () => {
      try {
        // A partida usa o save do servidor: as mudanças da conta sobem antes.
        await flushAccount();
        const ticket = invite.kind === "duel" ? await joinFriendlyRoom(invite.code) : await joinCoopRoom(invite.code);
        dropInvite();
        enterMatch(ticket.partida.id);
      } catch (e) {
        // Já está numa partida (outra aba, ou o app fechou no meio): volta para ela.
        const open = e instanceof ApiError ? (e.detail as { partida?: string } | undefined) : undefined;
        if (e instanceof ApiError && e.code === "ja_em_partida" && open?.partida) {
          dropInvite();
          return enterMatch(open.partida);
        }
        sfx("error");
        setError(e instanceof Error ? e.message : "não deu para entrar na sala");
      }
    })();
  }, [invite, phase, intro, error]);

  const close = () => {
    dropInvite();
    setError(null);
    tried.current = null;
  };
  const retry = () => {
    tried.current = null;
    setError(null);
  };

  const duel = invite?.kind !== "coop";
  const title = duel ? "Convite para um duelo" : "Convite para jogar junto";
  return (
    <Sheet open={!!invite && !intro} onClose={close} title={title} label={title} maxHeight={0.9}>
      <div className="space-y-4 pb-2">
        <div className="well flex items-center gap-3 rounded-[16px] px-3.5 py-3">
          {duel ? <Swords size={20} className="shrink-0 text-[#ff9b9b]" /> : <Users size={20} className="shrink-0 text-gold" />}
          <span className="flex-1 text-[13.5px] text-dim">Sala</span>
          <span className="font-mono text-[20px] font-bold tracking-[0.3em] text-gold-soft">{invite?.code}</span>
        </div>
        {error ? (
          <>
            <p className="text-center text-[13.5px] text-danger">{error}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button sound="back" onClick={close}>
                Fechar
              </Button>
              <Button variant="gold" onClick={retry}>
                <DoorOpen size={16} /> Tentar de novo
              </Button>
            </div>
          </>
        ) : phase === "off" ? (
          <>
            <p className="text-[13.5px] text-star">
              {duel ? "Para aceitar o duelo, entre no modo online." : "Para jogar junto, entre no modo online."} Como convidado já dá.
            </p>
            <SignIn busy={false} />
          </>
        ) : (
          <p className="flex items-center justify-center gap-2 py-3 text-[14px] text-dim">
            <Loader2 size={16} className="animate-spin" /> {phase === "starting" ? "Conectando…" : "Entrando na sala…"}
          </p>
        )}
      </div>
    </Sheet>
  );
}
