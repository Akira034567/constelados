import { Crown, DoorOpen, Lock, Play, Shield, Sparkles, Swords, Trophy, Users } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useNav } from "../app/nav";
import type { LeagueId } from "../game/core/rating";
import { squadIds } from "../game/core/save";
import { HEROES } from "../game/data/heroes";
import { ApiError } from "../online/api";
import { supabase } from "../online/client";
import { cancelSearch, enterMatch, searchDuel, useMatch } from "../online/match";
import {
  arenaOpponents,
  createCoopRoom,
  createFriendlyRoom,
  joinCoopRoom,
  joinFriendlyRoom,
  mirrorWeek,
  ranking,
  setArenaDefense,
  type ArenaOpponent,
  type MatchMode,
  type MirrorWeek,
  type PublicRating,
  type Ranking,
  type RatedMode,
} from "../online/modes";
import { flushAccount, myUserId, useOnline } from "../online/session";
import { playArena, playMirror } from "../online/solo";
import { useMeta } from "../store/meta";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { TeamBlock } from "../ui/Formation";
import { Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { TopBar } from "../ui/TopBar";
import { AccountSheet } from "./AccountSheet";

/** A cor de cada liga (docs/MULTIJOGADOR.md, "Ranking"). */
const LEAGUE_COLOR: Record<LeagueId, string> = {
  ana: "#c9a27a",
  gigante: "#9fd3ff",
  supergigante: "#c6a8ff",
  nova: "#ffd77a",
};

/**
 * Arena Celeste: o hub online. Duelo ranqueado e amistoso, Desafio Espelhado, Arena, Expedição a dois,
 * Raide do Eclipse e o ranking. Ver docs/MULTIJOGADOR.md, "Modos".
 */
export function ArenaHub() {
  const phase = useOnline((s) => s.phase);
  const guest = useOnline((s) => !!s.user?.anonymous);
  const [account, setAccount] = useState(false);
  const [board, setBoard] = useState<RatedMode | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<unknown>) => {
    setError(null);
    try {
      // A partida usa o save do servidor: as mudanças da conta sobem antes.
      await flushAccount();
      await task();
    } catch (e) {
      // Já está numa partida (outra aba, ou o app fechou no meio): volta para ela.
      const open = e instanceof ApiError ? (e.detail as { codigo?: string; partida?: string } | undefined) : undefined;
      if (open?.codigo === "ja_em_partida" && open.partida) return enterMatch(open.partida);
      sfx("error");
      setError(e instanceof Error ? e.message : "não deu certo");
    }
  };

  return (
    <>
      <TopBar back title="Arena Celeste" kicker="Duelos e jogo em conjunto" currencies={false} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6">
        {phase !== "on" ? (
          <Card tone="gold">
            <p className="text-[14px] text-dim">Os modos online usam a conta no servidor. Convidado já joga amistoso, Desafio Espelhado e cooperativo.</p>
            <Button variant="gold" className="mt-3 w-full" onClick={() => setAccount(true)}>
              Entrar para jogar online
            </Button>
          </Card>
        ) : (
          <>
            {/* O time da vez é o que entra no Espelhado, na Arena e no cooperativo: troca-se aqui. */}
            <TeamBlock />
            <OngoingCard />
            <RankedCard guest={guest} run={run} onBoard={() => setBoard("duelo")} />
            <FriendlyCard run={run} />
            <MirrorCard run={run} />
            <ArenaCard guest={guest} run={run} onBoard={() => setBoard("arena")} />
            <CoopCard run={run} />
          </>
        )}
        {error && <p className="px-1 text-center text-[13px] text-danger">{error}</p>}
      </div>
      <AccountSheet open={account} onClose={() => setAccount(false)} />
      <RankingSheet mode={board} onClose={() => setBoard(null)} />
    </>
  );
}

type Run = (task: () => Promise<unknown>) => Promise<void>;

function Card({ children, tone = "glass", className = "" }: { children: ReactNode; tone?: "glass" | "gold" | "red" | "cyan"; className?: string }) {
  const ring = tone === "gold" ? "ring-gold/35" : tone === "red" ? "ring-danger/35" : tone === "cyan" ? "ring-cyan/30" : "ring-star/10";
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`glass rounded-[24px] p-3.5 ring-1 ${ring} ${className}`}>
      {children}
    </motion.section>
  );
}

function CardTitle({ icon, title, right }: { icon: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      {icon}
      <h2 className="display flex-1 text-[19px] leading-none text-star">{title}</h2>
      {right}
    </div>
  );
}

const MODE_NAME: Record<MatchMode, string> = {
  duelo: "Duelo ranqueado",
  amistoso: "Duelo amistoso",
  expedicao: "Expedição a dois",
  raide: "Raide do Eclipse",
};

/** Uma partida que ficou aberta (o app fechou no meio, ou caiu a rede): volta para ela. */
function OngoingCard() {
  const [open, setOpen] = useState<{ id: string; modo: MatchMode; status: string } | null>(null);
  useEffect(() => {
    const uid = myUserId();
    if (!uid) return;
    void supabase()
      .then((sb) =>
        sb.from("partidas").select("id, modo, status").contains("jogadores", [uid]).neq("status", "fim").order("criada_em", { ascending: false }).limit(1),
      )
      .then(({ data }) => setOpen((data?.[0] as typeof open) ?? null))
      .catch(() => {});
  }, []);
  if (!open) return null;
  return (
    <Card tone="gold">
      <div className="flex items-center gap-3">
        <Play size={20} className="shrink-0 text-gold" />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">{MODE_NAME[open.modo]}</div>
          <div className="text-[12px] text-dim">{open.status === "escolha" ? "Na sala, esperando" : "Em andamento"}</div>
        </div>
        <Button variant="gold" className="text-[13px]" onClick={() => enterMatch(open.id)}>
          Voltar
        </Button>
      </div>
    </Card>
  );
}

function LeagueBadge({ rating }: { rating: PublicRating | null }) {
  const liga = rating?.liga ?? { id: "ana" as LeagueId, name: "Anã", provisional: true };
  const color = LEAGUE_COLOR[liga.id];
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="grid size-12 place-items-center rounded-full border-2" style={{ boxShadow: `0 0 18px ${color}55`, borderColor: color }}>
        <Crown size={22} style={{ color }} />
      </span>
      <div>
        <div className="display text-[18px]" style={{ color }}>
          {liga.name}
          {liga.provisional && <span className="ml-1.5 text-[11px] text-dim">provisória</span>}
        </div>
        <div className="text-[12px] text-dim tabular-nums">
          {rating?.rating ?? 1500} · {rating?.vitorias ?? 0}V {rating?.derrotas ?? 0}D {rating?.empates ? `${rating.empates}E` : ""}
        </div>
      </div>
    </div>
  );
}

function RankedCard({ guest, run, onBoard }: { guest: boolean; run: Run; onBoard(): void }) {
  const [data, setData] = useState<Ranking | null>(null);
  const searching = useMatch((s) => s.searching);
  const wait = useMatch((s) => s.wait);
  useEffect(() => {
    if (!guest) void ranking("duelo").then(setData, () => {});
  }, [guest]);
  return (
    <Card tone="red">
      <CardTitle
        icon={<Swords size={20} className="text-[#ff9b9b]" />}
        title="Duelo Estelar"
        right={
          <button type="button" className="interactive text-[12px] font-semibold text-gold" onClick={onBoard}>
            Ranking
          </button>
        }
      />
      {guest ? (
        <p className="flex items-center gap-2 text-[13px] text-dim">
          <Lock size={14} /> O ranqueado pede conta vinculada (Conta, no Início).
        </p>
      ) : (
        <>
          <LeagueBadge rating={data?.eu ?? null} />
          <p className="mb-2.5 text-[12px] text-faint">Quatro heróis da sua coleção, escolhidos às cegas. Ativações alternadas, 12 rodadas.</p>
          {searching ? (
            <Button className="w-full" onClick={() => void run(cancelSearch)}>
              Procurando adversário{wait ? ` · ${wait.espera}s` : "…"} (cancelar)
            </Button>
          ) : (
            <Button variant="gold" className="w-full" onClick={() => void run(searchDuel)}>
              Buscar duelo
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function CodeRow({ onJoin, label }: { onJoin(code: string): void; label: string }) {
  const [code, setCode] = useState("");
  return (
    <div className="flex gap-2">
      <input
        className="interactive well h-11 min-w-0 flex-1 rounded-[14px] px-3.5 font-mono text-[15px] tracking-[0.25em] text-star uppercase outline-none placeholder:tracking-normal placeholder:text-faint focus:ring-2 focus:ring-gold/50"
        maxLength={8}
        placeholder="código"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, ""))}
        style={{ userSelect: "text" }}
      />
      <Button className="text-[13px]" disabled={code.length < 4} onClick={() => onJoin(code)}>
        <DoorOpen size={16} /> {label}
      </Button>
    </div>
  );
}

function FriendlyCard({ run }: { run: Run }) {
  return (
    <Card>
      <CardTitle icon={<Users size={19} className="text-cyan" />} title="Duelo amistoso" />
      <div className="space-y-2">
        <Button className="w-full text-[13px]" onClick={() => void run(async () => enterMatch((await createFriendlyRoom()).partida.id))}>
          Criar sala
        </Button>
        <CodeRow label="Entrar" onJoin={(code) => void run(async () => enterMatch((await joinFriendlyRoom(code)).partida.id))} />
      </div>
    </Card>
  );
}

function MirrorCard({ run }: { run: Run }) {
  const [week, setWeek] = useState<MirrorWeek | null>(null);
  useEffect(() => {
    void mirrorWeek().then(setWeek, () => {});
  }, []);
  const me = week?.eu;
  return (
    <Card tone="cyan">
      <CardTitle
        icon={<Sparkles size={19} className="text-cyan" />}
        title="Desafio Espelhado"
        right={me?.posicao ? <span className="text-[12px] text-gold tabular-nums">{me.posicao}º lugar</span> : null}
      />
      <p className="mb-2.5 text-[12.5px] text-dim">A mesma luta para todos nesta semana, com os seus heróis. Vale vencer em menos turnos e com mais vida.</p>
      {me && (
        <p className="mb-2 text-[12px] text-dim tabular-nums">
          Seu melhor: {me.venceu ? `${me.turnos} turnos · ${me.hp_pct}%` : "sem vitória"} · {me.tentativas} tentativa{me.tentativas === 1 ? "" : "s"}
        </p>
      )}
      {week && week.placar.length > 0 && (
        <ol className="mb-2.5 space-y-1">
          {week.placar.slice(0, 3).map((row) => (
            <li key={row.usuario} className="flex items-center gap-2 text-[12.5px]">
              <span className="w-4 text-gold tabular-nums">{row.posicao}</span>
              {row.avatar && HEROES[row.avatar] ? <Portrait heroId={row.avatar} className="size-6 rounded-full" /> : <span className="size-6 rounded-full bg-ink-700" />}
              <span className="flex-1 truncate">{row.nome}</span>
              <span className="text-dim tabular-nums">
                {row.turnos}t · {row.hp_pct}%
              </span>
            </li>
          ))}
        </ol>
      )}
      <Button variant="gold" className="w-full" disabled={!week} onClick={() => week && void run(() => playMirror(week.semana))}>
        Jogar a luta da semana
      </Button>
    </Card>
  );
}

function ArenaCard({ guest, run, onBoard }: { guest: boolean; run: Run; onBoard(): void }) {
  const squad = useMeta((s) => s.save.squad);
  const [opponents, setOpponents] = useState<ArenaOpponent[] | null>(null);
  const [rating, setRating] = useState<PublicRating | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <Card>
      <CardTitle
        icon={<Shield size={19} className="text-brass" />}
        title="Arena"
        right={
          <button type="button" className="interactive text-[12px] font-semibold text-gold" onClick={onBoard}>
            Ranking
          </button>
        }
      />
      {guest ? (
        <p className="flex items-center gap-2 text-[13px] text-dim">
          <Lock size={14} /> A Arena pede conta vinculada.
        </p>
      ) : (
        <>
          <p className="mb-2.5 text-[12.5px] text-dim">Sua defesa luta sozinha contra quem atacar. Ataque as defesas dos outros com o seu esquadrão.</p>
          {rating && <LeagueBadge rating={rating} />}
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="w-full text-[13px]"
              disabled={squadIds(squad).length === 0}
              onClick={() =>
                void run(async () => {
                  await setArenaDefense([...squad]);
                  setSaved(true);
                })
              }
            >
              {saved ? "Defesa salva" : "Time vira defesa"}
            </Button>
            <Button
              variant="gold"
              className="w-full text-[13px]"
              onClick={() =>
                void run(async () => {
                  const reply = await arenaOpponents();
                  setOpponents(reply.oponentes);
                  setRating(reply.rating);
                })
              }
            >
              Procurar
            </Button>
          </div>
          {opponents && (
            <div className="mt-2.5 space-y-1.5">
              {opponents.length === 0 && <div className="text-[12.5px] text-dim">Ninguém perto do seu rating ainda.</div>}
              {opponents.map((o) => (
                <button
                  key={o.usuario}
                  type="button"
                  className="interactive well flex w-full items-center gap-2.5 rounded-[16px] p-2 text-left"
                  onClick={() => {
                    haptic("tap");
                    void run(() => playArena(o));
                  }}
                >
                  {o.avatar && HEROES[o.avatar] ? <Portrait heroId={o.avatar} className="size-9 rounded-full" /> : <span className="size-9 rounded-full bg-ink-700" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{o.nome}</span>
                    <span className="block text-[11.5px] text-dim tabular-nums">
                      {o.rating} · Magnitude {o.poder}
                    </span>
                  </span>
                  <span className="flex -space-x-1.5">
                    {o.herois.slice(0, 4).map((h) => (
                      <Portrait key={h.heroId} heroId={h.heroId} className="size-7 rounded-full ring-1 ring-ink-950" />
                    ))}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function CoopCard({ run }: { run: Run }) {
  const go = useNav((s) => s.go);
  return (
    <Card tone="gold">
      <CardTitle icon={<Users size={19} className="text-gold" />} title="Jogar junto" />
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button className="w-full text-[13px]" onClick={() => go("expedition")}>
            Expedição a dois
          </Button>
          <Button className="w-full text-[13px]" onClick={() => void run(async () => enterMatch((await createCoopRoom("raide")).partida.id))}>
            Raide do Eclipse
          </Button>
        </div>
        <CodeRow label="Entrar" onJoin={(code) => void run(async () => enterMatch((await joinCoopRoom(code)).partida.id))} />
        <p className="text-[11.5px] text-faint">Na Expedição, escolha um estágio já vencido e toque em "Jogar a dois". O Raide paga a primeira vitória da semana.</p>
      </div>
    </Card>
  );
}

function RankingSheet({ mode, onClose }: { mode: RatedMode | null; onClose(): void }) {
  const [data, setData] = useState<Ranking | null>(null);
  const me = myUserId();
  useEffect(() => {
    setData(null);
    if (mode) void ranking(mode).then(setData, () => {});
  }, [mode]);
  return (
    <Sheet open={!!mode} onClose={onClose} title={mode === "arena" ? "Ranking da Arena" : "Ranking do Duelo"}>
      {!data ? (
        <p className="text-[13px] text-dim">Carregando…</p>
      ) : (
        <>
          <p className="mb-2 text-[11.5px] text-faint">{data.temporada.nome} · até {new Date(data.temporada.fim).toLocaleDateString("pt-BR")}</p>
          <ol className="space-y-1.5 pb-2">
            {data.top.length === 0 && <li className="text-[13px] text-dim">Ninguém jogou nesta temporada ainda.</li>}
            {data.top.map((row) => (
              <RankRow key={row.usuario} pos={row.posicao} name={row.nome} avatar={row.avatar} rating={row} me={row.usuario === me} />
            ))}
            {data.eu?.posicao && !data.top.some((r) => r.usuario === me) && (
              <>
                <li className="text-center text-faint">⋯</li>
                <RankRow pos={data.eu.posicao} name="Você" avatar={null} rating={data.eu} me />
              </>
            )}
          </ol>
        </>
      )}
    </Sheet>
  );
}

function RankRow({ pos, name, avatar, rating, me }: { pos: number; name: string; avatar: string | null; rating: PublicRating; me: boolean }) {
  const color = LEAGUE_COLOR[rating.liga.id];
  return (
    <li className={`flex items-center gap-2.5 rounded-[14px] px-2.5 py-1.5 ${me ? "bg-gold/10 ring-1 ring-gold/30" : ""}`}>
      <span className="w-7 text-right text-[13px] text-gold tabular-nums">{pos}</span>
      {avatar && avatar in HEROES ? <Portrait heroId={avatar as keyof typeof HEROES} className="size-8 rounded-full" /> : <Trophy size={18} className="mx-1.5 text-dim" />}
      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{name}</span>
      <span className="text-[12px] tabular-nums" style={{ color }}>
        {rating.rating}
      </span>
    </li>
  );
}
