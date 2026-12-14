import { CloudCheck, CloudOff, LogOut, Mail, RefreshCw, UserRound } from "lucide-react";
import { useState } from "react";
import { HEROES, type HeroId } from "../game/data/heroes";
import { ownedHeroIds } from "../game/core/save";
import {
  continueWithGoogle,
  deviceHasProgress,
  linkEmail,
  playAsGuest,
  saveProfile,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  useOnline,
} from "../online/session";
import { useMeta } from "../store/meta";
import { Button } from "../ui/Button";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";

/**
 * A conta online: entrar como convidado, com e-mail ou Google, vincular o convidado, editar o perfil e
 * sair. Ver docs/MULTIJOGADOR.md, "Contas".
 */
export function AccountSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const phase = useOnline((s) => s.phase);
  return (
    <Sheet open={open} onClose={onClose} title={phase === "on" ? "Sua conta" : "Jogar online"} maxHeight={0.9}>
      <div className="space-y-4 pb-2">{phase === "on" ? <Signed /> : <SignIn busy={phase === "starting"} />}</div>
    </Sheet>
  );
}

function SignIn({ busy }: { busy: boolean }) {
  const error = useOnline((s) => s.error);
  const [bring, setBring] = useState(deviceHasProgress());
  const [email, setEmail] = useState(false);
  return (
    <>
      <p className="text-[13.5px] text-dim">
        A conta fica no servidor: dá para jogar em qualquer aparelho, duelar e jogar junto. Sem entrar, o jogo continua só neste
        aparelho.
      </p>
      {deviceHasProgress() && (
        <label className="well flex items-center gap-3 rounded-[16px] px-3.5 py-3 text-[13.5px]">
          <input type="checkbox" className="size-4 accent-[#edc56b]" checked={bring} onChange={(e) => setBring(e.target.checked)} />
          <span>
            <span className="block font-semibold">Levar o progresso deste aparelho</span>
            <span className="block text-[12px] text-dim">Só ao criar a conta, uma vez.</span>
          </span>
        </label>
      )}
      <Button variant="gold" className="w-full" disabled={busy} onClick={() => void playAsGuest(bring).catch(() => {})}>
        <UserRound size={17} /> {busy ? "Conectando…" : "Jogar como convidado"}
      </Button>
      {email ? (
        <EmailForm mode="signin" bring={bring} />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button className="w-full text-[13px]" disabled={busy} onClick={() => setEmail(true)}>
            <Mail size={16} /> E-mail
          </Button>
          <Button className="w-full text-[13px]" disabled={busy} onClick={() => void continueWithGoogle().catch(() => {})}>
            <GoogleMark /> Google
          </Button>
        </div>
      )}
      {error && <p className="px-1 text-[13px] text-danger">{error}</p>}
      <p className="text-[12px] text-faint">Convidado joga amistoso, Desafio Espelhado e cooperativo. O ranqueado e a Arena pedem conta vinculada.</p>
    </>
  );
}

/** Entrar, criar conta ou (convidado) vincular e-mail e senha. */
function EmailForm({ mode, bring = false }: { mode: "signin" | "link"; bring?: boolean }) {
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ready = /.+@.+\..+/.test(address) && password.length >= 6;
  const run = async (task: () => Promise<void>, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
      if (done) setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "não deu certo");
    } finally {
      setBusy(false);
    }
  };
  const field = "interactive well h-11 w-full rounded-[14px] px-3.5 text-[14px] text-star outline-none placeholder:text-faint focus:ring-2 focus:ring-gold/50";
  return (
    <div className="space-y-2">
      <input className={field} type="email" autoComplete="email" placeholder="e-mail" value={address} onChange={(e) => setAddress(e.target.value)} style={{ userSelect: "text" }} />
      <input
        className={field}
        type="password"
        autoComplete={mode === "link" ? "new-password" : "current-password"}
        placeholder="senha (6 ou mais)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        style={{ userSelect: "text" }}
      />
      {mode === "link" ? (
        <Button variant="gold" className="w-full" disabled={!ready || busy} onClick={() => void run(() => linkEmail(address, password), "Conta vinculada. Agora é só entrar com esse e-mail em outro aparelho.")}>
          Vincular
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="gold" className="w-full text-[13px]" disabled={!ready || busy} onClick={() => void run(() => signInWithEmail(address, password))}>
            Entrar
          </Button>
          <Button className="w-full text-[13px]" disabled={!ready || busy} onClick={() => void run(() => signUpWithEmail(address, password, bring))}>
            Criar conta
          </Button>
        </div>
      )}
      {message && <p className="px-1 text-[13px] text-gold-soft">{message}</p>}
    </div>
  );
}

function Signed() {
  const user = useOnline((s) => s.user)!;
  const profile = useOnline((s) => s.profile);
  const sync = useOnline((s) => s.sync);
  const save = useMeta((s) => s.save);
  const [name, setName] = useState(profile?.nome ?? "");
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const owned = ownedHeroIds(save);
  const avatar = profile?.avatar && save.roster[profile.avatar] ? profile.avatar : owned[0];

  const store = async (patch: Parameters<typeof saveProfile>[0], done: string) => {
    try {
      await saveProfile(patch);
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "não deu para salvar");
    }
  };

  return (
    <>
      <div className="glass flex items-center gap-3.5 rounded-[22px] p-3">
        <button type="button" className="interactive shrink-0" onClick={() => setPicking((v) => !v)} aria-label="Trocar o avatar">
          {avatar ? (
            <Portrait heroId={avatar} framing="bust" className="size-16 rounded-full ring-2 ring-gold/50" />
          ) : (
            <span className="grid size-16 place-items-center rounded-full bg-ink-800 ring-2 ring-gold/50">
              <UserRound size={26} className="text-gold" />
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="display truncate text-[20px] text-star">{profile?.nome ?? "Cartógrafo"}</div>
          <div className="truncate text-[12px] text-dim">{user.anonymous ? "Convidado" : (user.email ?? "Conta vinculada")}</div>
          <SyncLine state={sync} />
        </div>
      </div>

      {picking && (
        <div className="grid max-h-56 grid-cols-6 gap-1.5 overflow-y-auto">
          {owned.map((id: HeroId) => (
            <button
              key={id}
              type="button"
              className={`interactive rounded-full ${id === avatar ? "ring-2 ring-gold" : ""}`}
              onClick={() => {
                setPicking(false);
                void store({ avatar: id }, `${HEROES[id].name} no avatar.`);
              }}
              aria-label={HEROES[id].name}
            >
              <Portrait heroId={id} framing="bust" className="aspect-square w-full rounded-full" />
            </button>
          ))}
        </div>
      )}

      <section className="space-y-2">
        <h3 className="label">Nome</h3>
        <div className="flex gap-2">
          <input
            className="interactive well h-11 min-w-0 flex-1 rounded-[14px] px-3.5 text-[14px] text-star outline-none focus:ring-2 focus:ring-gold/50"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ userSelect: "text" }}
          />
          <Button className="text-[13px]" disabled={!name.trim() || name.trim() === profile?.nome} onClick={() => void store({ nome: name.trim() }, "Nome salvo.")}>
            Salvar
          </Button>
        </div>
        {message && <p className="px-1 text-[13px] text-gold-soft">{message}</p>}
      </section>

      {user.anonymous && (
        <section className="space-y-2">
          <h3 className="label">Vincular conta</h3>
          <p className="text-[12.5px] text-dim">Convidado só existe neste aparelho. Vincule para não perder a conta e para entrar no ranqueado e na Arena.</p>
          <EmailForm mode="link" />
          <Button className="w-full text-[13px]" onClick={() => void continueWithGoogle().catch((e: Error) => setMessage(e.message))}>
            <GoogleMark /> Vincular com Google
          </Button>
        </section>
      )}

      <Button variant="ghost" className="w-full text-[13px]" onClick={() => void signOut()}>
        <LogOut size={16} /> Sair da conta (volta ao jogo deste aparelho)
      </Button>
    </>
  );
}

function SyncLine({ state }: { state: ReturnType<typeof useOnline.getState>["sync"] }) {
  if (state.kind === "ok")
    return (
      <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-cyan">
        <CloudCheck size={13} /> Salvo no servidor
      </div>
    );
  if (state.kind === "pending")
    return (
      <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-dim">
        <RefreshCw size={12} className="animate-spin" /> Enviando…
      </div>
    );
  if (state.kind === "offline")
    return (
      <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-gold-soft">
        <CloudOff size={13} /> Sem conexão: {state.count} {state.count === 1 ? "mudança espera" : "mudanças esperam"}
      </div>
    );
  return <div className="mt-0.5 text-[11.5px] text-gold-soft">Corrigido pelo servidor</div>;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.8-5.4 3.8-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.8 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}
