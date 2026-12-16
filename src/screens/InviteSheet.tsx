import { Check, ClipboardCopy, DoorOpen, Loader2, Swords, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../online/api";
import { dropInvite, inviteMessage, iosBridge, useInvite, type Invite } from "../online/invite";
import { enterMatch } from "../online/match";
import { joinCoopRoom, joinFriendlyRoom } from "../online/modes";
import { flushAccount, useOnline } from "../online/session";
import { Button } from "../ui/Button";
import { sfx } from "../ui/feedback";
import { Sheet } from "../ui/Sheet";
import { SignIn } from "./AccountSheet";

/**
 * O jogo abriu por um link de convite (`src/online/invite.ts`): com a conta online de pé, entra na
 * sala sozinho e vai para a partida. Sem conta, oferece entrar (convidado já duela) e entra logo em
 * seguida; no Safari do iPhone, oferece também levar o convite para o app da tela inicial. Vem antes
 * da abertura do tutorial (o Shell a segura enquanto há convite): quem foi chamado para duelar duela
 * primeiro.
 */
export function InviteSheet() {
  const invite = useInvite((s) => s.invite);
  const phase = useOnline((s) => s.phase);
  const [error, setError] = useState<string | null>(null);
  // Um pedido por convite: o efeito roda de novo a cada troca de fase da conta.
  const tried = useRef<string | null>(null);

  useEffect(() => {
    if (!invite || phase !== "on" || error) return;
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
  }, [invite, phase, error]);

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
    <Sheet open={!!invite} onClose={close} title={title} label={title} maxHeight={0.9}>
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
            {invite && iosBridge() === "browser" && <OpenInApp invite={invite} />}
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

/**
 * A ponte do iPhone, no Safari: o iOS não abre o link no app da tela inicial, e o app não enxerga o
 * que o Safari guarda. Copia o convite; no app, o botão Convite da tela inicial cola e entra na sala.
 */
function OpenInApp({ invite }: { invite: Invite }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteMessage(invite, location.href));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="well space-y-2.5 rounded-[18px] p-3.5 ring-1 ring-gold/25">
      <p className="text-[14px] font-semibold text-star">Tem o Constelados na tela inicial?</p>
      {copied ? (
        <p className="flex gap-2 text-[13px] text-star">
          <Check size={17} className="mt-px shrink-0 text-gold" />
          <span>
            Convite copiado. Agora abra o Constelados pelo ícone da tela inicial e toque em <b className="text-gold">Convite</b>.
          </span>
        </p>
      ) : (
        <>
          <p className="text-[12.5px] text-dim">O iPhone abre o link aqui no Safari. Para jogar no app, copie o convite e cole lá.</p>
          <Button className="w-full ring-1 ring-gold/40" onClick={() => void copy()}>
            <ClipboardCopy size={17} className="text-gold" /> Copiar convite para o app
          </Button>
          {copied === false && <p className="text-[12px] text-danger">Não deu para copiar. Digite o código {invite.code} na Arena do app.</p>}
        </>
      )}
    </div>
  );
}
