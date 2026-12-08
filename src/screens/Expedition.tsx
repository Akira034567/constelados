import { Flag, Heart, Moon, Swords, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { nextNodes, REWARDS, type RunNode, type RunState } from "../game/core/run";
import { ENCOUNTERS } from "../game/data/encounters";
import { ENEMIES } from "../game/data/enemies";
import { HEROES } from "../game/data/heroes";
import { loadBattle } from "../store/battle";
import { abandonRun, closeRun, enterNode, startRun, useMeta } from "../store/meta";
import { Bar, Fragments } from "../ui/bits";
import { Button } from "../ui/Button";
import { ConstellationArt } from "../ui/ConstellationArt";
import { haptic, sfx } from "../ui/feedback";
import { Sheet } from "../ui/Sheet";
import { TopBar } from "../ui/TopBar";

export function Expedition() {
  const run = useMeta((s) => s.save.run);
  if (!run) return <StartView />;
  if (run.status !== "active") return <EndView run={run} />;
  return <MapView run={run} />;
}

function StartView() {
  const squad = useMeta((s) => s.save.squad);
  const bossCleared = useMeta((s) => s.save.stats.bossCleared);
  return (
    <>
      <TopBar title="Expedição" />
      <div className="flex flex-1 flex-col justify-end px-4 pb-28">
        <div className="glass interactive rounded-3xl p-5">
          <div className="text-[11px] font-bold tracking-widest text-gold uppercase">Rumo à estrela apagada</div>
          <h2 className="text-2xl font-extrabold">O Eclipse</h2>
          <p className="mt-1 text-sm text-dim">
            Cinco paradas pelo mapa estelar: lutas, um Santuário e o Eclipse no fim. O HP do esquadrão continua de uma luta para a outra.
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            <li className="flex items-center gap-2">
              <Swords size={15} className="text-dim" /> Vitória: <Fragments value={REWARDS.combat} /> (+{REWARDS.combatGoal} dentro da meta de turnos)
            </li>
            <li className="flex items-center gap-2">
              <Moon size={15} className="text-dim" /> Eclipse: <Fragments value={REWARDS.boss} />
              {!bossCleared && <span className="text-gold">+{REWARDS.firstBossClear} na primeira vez</span>}
            </li>
          </ul>
          <div className="mt-4 flex gap-2">
            {squad.map((id) => (
              <div key={id} className="w-14 overflow-hidden rounded-xl">
                <ConstellationArt heroId={id} className="block aspect-square w-full" />
                <div className="truncate bg-ink-950 py-0.5 text-center text-[10px] font-bold">{HEROES[id].name}</div>
              </div>
            ))}
          </div>
          <Button variant="gold" className="mt-4 h-14 w-full text-lg" sound="confirm" onClick={startRun}>
            Partir
          </Button>
        </div>
      </div>
    </>
  );
}

const NODE_ICON = { combat: Swords, sanctuary: Heart, boss: Moon };
const NODE_LABEL = { combat: "Combate", sanctuary: "Santuário", boss: "Chefe" };

function MapView({ run }: { run: RunState }) {
  const go = useNav((s) => s.go);
  const [preview, setPreview] = useState<RunNode | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const available = nextNodes(run);
  const layers = Math.max(...run.nodes.map((n) => n.layer));
  // Camada 0 embaixo, Eclipse em cima: a expedição "sobe" pelo céu.
  const pos = (n: RunNode) => ({ x: 12 + n.lane * 76, y: 90 - (n.layer / layers) * 78 });

  const enter = (node: RunNode) => {
    setPreview(null);
    const kind = enterNode(node.id);
    if (kind === "sanctuary") {
      sfx("heal");
      haptic(4);
      setToast("O Santuário curou o esquadrão e levantou os caídos.");
      setTimeout(() => setToast(null), 2600);
      return;
    }
    const battle = useMeta.getState().save.run?.battle;
    if (battle) {
      loadBattle(battle);
      go("battle");
    }
  };

  return (
    <>
      <TopBar title="Expedição" />
      <div className="interactive no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1">
        {run.party.map((m) => (
          <div key={m.heroId} className={`glass min-w-[76px] flex-1 rounded-2xl p-2 ${m.hp <= 0 ? "opacity-40" : ""}`}>
            <div className="truncate text-xs font-bold">{HEROES[m.heroId].name}</div>
            <Bar value={m.hp} max={m.maxHp} color={m.hp / m.maxHp > 0.4 ? "#5eead4" : "#ff5d73"} className="mt-1" />
            <div className="mt-0.5 text-[10px] text-dim tabular-nums">{m.hp > 0 ? `${m.hp}/${m.maxHp}` : "caído"}</div>
          </div>
        ))}
      </div>

      <div className="relative mx-4 min-h-0 flex-1">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          {run.nodes.flatMap((n) =>
            n.next.map((id) => {
              const to = run.nodes.find((m) => m.id === id)!;
              const a = pos(n);
              const b = pos(to);
              const walked = run.visited.includes(n.id) && (run.visited.includes(id) || available.some((x) => x.id === id));
              return (
                <line
                  key={`${n.id}-${id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={walked ? "#f5c04a" : "#3b4370"}
                  strokeWidth={walked ? 0.9 : 0.5}
                  strokeDasharray={walked ? undefined : "1.5 1.5"}
                  vectorEffect="non-scaling-stroke"
                />
              );
            }),
          )}
        </svg>
        {run.nodes.map((n) => {
          const p = pos(n);
          const Icon = NODE_ICON[n.kind];
          const open = available.some((a) => a.id === n.id);
          const done = run.visited.includes(n.id);
          return (
            <motion.button
              key={n.id}
              type="button"
              disabled={!open}
              whileTap={open ? { scale: 0.9 } : undefined}
              onClick={() => {
                haptic("select");
                sfx("select");
                setPreview(n);
              }}
              className={`interactive absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 ${
                n.kind === "boss" ? "size-16" : "size-12"
              } ${open ? "pulse-ring border-gold bg-ink-800 text-gold" : done ? "border-gold/60 bg-gold/20 text-gold-soft" : "border-ink-600 bg-ink-900 text-faint"}`}
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
              aria-label={`${NODE_LABEL[n.kind]}${open ? " (disponível)" : done ? " (concluído)" : ""}`}
            >
              <Icon size={n.kind === "boss" ? 26 : 20} />
            </motion.button>
          );
        })}
      </div>

      {run.battle && (
        <div className="px-4 pb-2">
          <Button
            variant="gold"
            className="h-14 w-full text-lg"
            sound="confirm"
            onClick={() => {
              loadBattle(run.battle!);
              go("battle");
            }}
          >
            <Swords size={20} /> Voltar à luta
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between px-4 pb-28 text-sm">
        <span className="text-dim">
          Ganho na expedição: <Fragments value={run.earned} className="text-star" />
        </span>
        <Button variant={confirmQuit ? "danger" : "ghost"} className="!min-h-10 text-sm" onClick={() => (confirmQuit ? abandonRun() : setConfirmQuit(true))}>
          <Flag size={15} /> {confirmQuit ? "Confirmar desistência" : "Desistir"}
        </Button>
      </div>

      {toast && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass absolute inset-x-4 bottom-32 z-30 rounded-2xl p-3 text-center text-sm font-semibold text-heal">
          {toast}
        </motion.div>
      )}

      <Sheet open={!!preview} onClose={() => setPreview(null)} title={preview ? (preview.encounterId ? ENCOUNTERS[preview.encounterId]!.name : NODE_LABEL[preview.kind]) : ""}>
        {preview && <NodePreview node={preview} onEnter={() => enter(preview)} />}
      </Sheet>
    </>
  );
}

function NodePreview({ node, onEnter }: { node: RunNode; onEnter(): void }) {
  if (node.kind === "sanctuary") {
    return (
      <div>
        <p className="text-sm text-dim">Cura metade do HP de quem está de pé e levanta os caídos com 30%.</p>
        <Button variant="gold" className="mt-4 w-full" onClick={onEnter}>
          <Heart size={18} /> Descansar
        </Button>
      </div>
    );
  }
  const encounter = ENCOUNTERS[node.encounterId!]!;
  const counts = new Map<string, number>();
  for (const e of encounter.enemies) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  return (
    <div>
      <ul className="space-y-2">
        {[...counts.entries()].map(([kind, n]) => {
          const def = ENEMIES[kind as keyof typeof ENEMIES];
          return (
            <li key={kind} className="rounded-2xl bg-ink-950/55 p-3">
              <div className="font-bold">
                {n}× {def.name} <span className="text-xs font-semibold text-dim">HP {def.hp} · ATQ {def.atk}</span>
              </div>
              <p className="text-sm text-dim">{def.desc}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-dim">
        Meta: vencer em até <strong className="text-star">{encounter.turnGoal} turnos</strong>.
      </p>
      <Button variant="gold" className="mt-4 w-full" sound="confirm" onClick={onEnter}>
        <Swords size={18} /> Lutar
      </Button>
    </div>
  );
}

function EndView({ run }: { run: RunState }) {
  const won = run.status === "won";
  return (
    <>
      <TopBar title="Expedição" />
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-28 text-center">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
          {won ? <Trophy size={64} className="mx-auto text-gold" /> : <Moon size={64} className="mx-auto text-faint" />}
        </motion.div>
        <h2 className="mt-3 text-3xl font-extrabold">{won ? "O céu reacendeu" : "O Eclipse venceu"}</h2>
        <p className="mt-1 text-dim">{won ? "O Eclipse recuou. As estrelas voltam a brilhar." : "O esquadrão caiu, mas as constelações não se apagam de vez."}</p>
        <div className="glass mt-5 rounded-2xl px-5 py-3">
          <div className="text-xs text-dim">Fragmentos ganhos</div>
          <Fragments value={run.earned} className="text-2xl" />
          <div className="mt-1 text-xs text-dim">Metas de turno cumpridas: {run.goalsMet}</div>
        </div>
        <Button variant="gold" className="mt-6 w-full max-w-xs" onClick={closeRun}>
          Voltar ao céu
        </Button>
      </div>
    </>
  );
}
