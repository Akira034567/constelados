import { ChevronRight, Cloud, Flag, Heart, Lock, Moon, Swords, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useNav } from "../app/nav";
import { nextNodes, REWARDS, type RunNode, type RunState } from "../game/core/run";
import { squadMembers } from "../game/core/save";
import { ENCOUNTERS } from "../game/data/encounters";
import { ENEMIES, enemyStats } from "../game/data/enemies";
import { HEROES } from "../game/data/heroes";
import { battleXp } from "../game/data/progression";
import { SKIES, skyByTier } from "../game/data/skies";
import { loadBattle } from "../store/battle";
import { abandonRun, closeRun, enterNode, startRun, unlockedSkies, useMeta } from "../store/meta";
import { Bar, Fragments, LevelPill } from "../ui/bits";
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
  const go = useNav((s) => s.go);
  const squad = useMeta((s) => s.save.squad);
  const roster = useMeta((s) => s.save.roster);
  const skyCleared = useMeta((s) => s.save.progress.skyCleared);
  const open = useMeta((s) => unlockedSkies(s.save));
  const [tier, setTier] = useState(open);
  const sky = skyByTier(Math.min(tier, open));
  const firstClear = sky.tier > skyCleared;
  const members = squadMembers(squad);
  const avgLevel = Math.round(members.reduce((sum, m) => sum + (roster[m.heroId]?.level ?? 1), 0) / Math.max(1, members.length));
  const reward = (n: number) => Math.round((n * sky.reward) / 5) * 5;
  return (
    <>
      <TopBar title="Expedição" />
      {/* Rola em tela baixa; quando cabe, fica encostado embaixo, na zona do polegar. */}
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-28">
        <div className="flex min-h-full flex-col justify-end gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => go("nebulae")}
            className="glass interactive flex w-full items-center gap-3 rounded-3xl p-3 text-left"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-violet/20 text-violet">
              <Cloud size={24} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">Nebulosas</span>
              <span className="block text-xs text-dim">Lutas rápidas: Poeira Estelar para a Ascensão e experiência.</span>
            </span>
            <ChevronRight className="shrink-0 text-dim" />
          </motion.button>

          <div className="glass interactive rounded-3xl p-4">
            <div className="text-[11px] font-bold tracking-widest text-gold uppercase">Rumo à estrela apagada</div>
            <h2 className="text-2xl font-extrabold">O Eclipse</h2>
            <p className="mt-1 text-sm text-dim">Cinco paradas até o Eclipse, com um Santuário no caminho. O HP continua de uma luta para a outra.</p>

            <div className="mt-3 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Céu">
              {SKIES.map((s) => {
                const locked = s.tier > open;
                const chosen = s.tier === sky.tier;
                return (
                  <button
                    key={s.tier}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    aria-label={`Céu ${s.numeral}${locked ? " (fechado)" : ""}`}
                    disabled={locked}
                    onClick={() => {
                      haptic("select");
                      sfx("select");
                      setTier(s.tier);
                    }}
                    className={`flex min-h-12 flex-col items-center justify-center rounded-2xl text-sm font-extrabold transition-colors ${
                      chosen ? "btn-gold" : locked ? "bg-ink-950/40 text-faint" : "bg-ink-950/60 text-star"
                    }`}
                  >
                    {locked ? <Lock size={14} /> : s.numeral}
                    <span className={`text-[9px] font-bold ${chosen ? "" : "text-dim"}`}>Nv {s.enemyLevel}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-baseline justify-between text-sm">
              <span className="font-bold">
                Céu {sky.numeral} · {sky.name}
              </span>
              <span className={`text-xs font-semibold ${avgLevel < sky.enemyLevel - 2 ? "text-danger" : "text-dim"}`}>Seu esquadrão: Nv {avgLevel}</span>
            </div>
            {open < SKIES.length && <p className="text-xs text-dim">Vença o Eclipse do Céu {SKIES[open - 1]!.numeral} para abrir o próximo.</p>}

            <ul className="mt-3 space-y-1 text-sm">
              <li className="flex items-center gap-2">
                <Swords size={15} className="text-dim" /> Vitória: <Fragments value={reward(REWARDS.combat)} /> (+{reward(REWARDS.combatGoal)} na meta) · +
                {battleXp(sky.enemyLevel)} XP
              </li>
              <li className="flex items-center gap-2">
                <Moon size={15} className="text-dim" /> Eclipse: <Fragments value={reward(REWARDS.boss)} />
                {firstClear && <span className="text-gold">+{REWARDS.firstBossClear} na primeira vez</span>}
              </li>
            </ul>
            <div className="mt-3 flex gap-2">
              {members.map(({ heroId }) => (
                <div key={heroId} className="relative w-14 overflow-hidden rounded-xl">
                  <ConstellationArt heroId={heroId} className="block aspect-square w-full" />
                  <LevelPill level={roster[heroId]?.level ?? 1} ascension={roster[heroId]?.ascension} compact className="absolute top-0.5 left-0.5" />
                  <div className="truncate bg-ink-950 py-0.5 text-center text-[10px] font-bold">{HEROES[heroId].name}</div>
                </div>
              ))}
            </div>
            <Button variant="gold" className="mt-3 h-14 w-full text-lg" sound="confirm" onClick={() => startRun(sky.tier)}>
              Partir
            </Button>
          </div>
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
    // Uma luta por vez: a da Nebulosa precisa acabar (ou ser abandonada) antes.
    if (useMeta.getState().save.nebula) {
      sfx("error");
      setToast("Termine antes a luta da Nebulosa.");
      setTimeout(() => setToast(null), 2600);
      return;
    }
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
      <TopBar title={`Expedição · Céu ${skyByTier(run.sky ?? 1).numeral}`} />
      <div className="interactive no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1">
        {run.party.map((m) => (
          <div key={m.heroId} className={`glass min-w-[76px] flex-1 rounded-2xl p-2 ${m.hp <= 0 ? "opacity-40" : ""}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-xs font-bold">{HEROES[m.heroId].name}</span>
              <span className="text-[10px] font-bold text-dim">Nv {m.level ?? 1}</span>
            </div>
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
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`glass absolute inset-x-4 bottom-32 z-30 rounded-2xl p-3 text-center text-sm font-semibold ${toast.startsWith("Termine") ? "text-danger" : "text-heal"}`}
        >
          {toast}
        </motion.div>
      )}

      <Sheet open={!!preview} onClose={() => setPreview(null)} title={preview ? (preview.encounterId ? ENCOUNTERS[preview.encounterId]!.name : NODE_LABEL[preview.kind]) : ""}>
        {preview && <NodePreview node={preview} level={run.enemyLevel ?? 1} onEnter={() => enter(preview)} />}
      </Sheet>
    </>
  );
}

function NodePreview({ node, level, onEnter }: { node: RunNode; level: number; onEnter(): void }) {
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
          const stats = enemyStats(def.kind, level);
          return (
            <li key={kind} className="rounded-2xl bg-ink-950/55 p-3">
              <div className="font-bold">
                {n}× {def.name}{" "}
                <span className="text-xs font-semibold text-dim">
                  Nv {level} · HP {stats.hp} · ATQ {stats.atk}
                </span>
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
