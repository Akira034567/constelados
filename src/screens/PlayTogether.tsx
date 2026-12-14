import { Users } from "lucide-react";
import { useState } from "react";
import type { FightRef } from "../game/core/account";
import { enterMatch } from "../online/match";
import { createCoopRoom } from "../online/modes";
import { flushAccount } from "../online/session";
import { useMeta } from "../store/meta";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";

/**
 * "Jogar a dois": abre uma sala da Expedição a dois para uma luta já vencida (estágio ou Nebulosa) e
 * leva à tela da partida, onde aparece o código para o amigo entrar. Só existe com a conta online:
 * a sala vive no servidor.
 */
export function PlayTogether({ fight, compact = false, className = "" }: { fight: FightRef; compact?: boolean; className?: string }) {
  const online = useMeta((s) => s.mode === "online");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!online) return null;

  const open = async () => {
    haptic("select");
    setBusy(true);
    setError(null);
    try {
      await flushAccount();
      const ticket = await createCoopRoom("expedicao", fight);
      enterMatch(ticket.partida.id);
    } catch (e) {
      sfx("error");
      setError(e instanceof Error ? e.message : "Não deu para abrir a sala.");
      setTimeout(() => setError(null), 3200);
    } finally {
      setBusy(false);
    }
  };

  if (compact)
    return (
      <Button variant="glass" className={`!px-0 ${className}`} disabled={busy} onClick={() => void open()} aria-label="Jogar a dois" title={error ?? "Jogar a dois"}>
        <Users size={18} />
      </Button>
    );

  return (
    <div className={className}>
      <Button variant="glass" className="w-full" disabled={busy} onClick={() => void open()}>
        <Users size={16} /> {busy ? "Abrindo a sala…" : "Jogar a dois"}
      </Button>
      {error && <p className="mt-1.5 text-center text-[12px] text-[#ffb3c0]">{error}</p>}
    </div>
  );
}
