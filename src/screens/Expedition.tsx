import { ChevronRight, Cloud, Flag, Heart, Hourglass, Lock, Moon, Swords, Users } from "lucide-react";
import { motion } from "motion/react";
import { useId, useState } from "react";
import { useNav } from "../app/nav";
import { nextNodes, REWARDS, type RunNode, type RunState } from "../game/core/run";
import { squadMembers } from "../game/core/save";
import { ENCOUNTERS } from "../game/data/encounters";
import { ENEMIES, enemyStats, type EnemyKind } from "../game/data/enemies";
import { HEROES } from "../game/data/heroes";
import { battleXp } from "../game/data/progression";
import { SKIES, skyByTier } from "../game/data/skies";
import { loadBattle } from "../store/battle";
import { abandonRun, closeRun, enterNode, startRun, unlockedSkies, useMeta } from "../store/meta";
import { Bar, Fragments, LevelPill } from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { TopBar } from "../ui/TopBar";
import "./meta.css";

export function Expedition() {
  const run = useMeta((s) => s.save.run);
  if (!run) return <StartView />;
  if (run.status !== "active") return <EndView run={run} />;
  return <MapView run={run} />;
}

// ------------------------------------------------------------------ partida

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
  const underLevel = avgLevel < sky.enemyLevel - 2;
  return (
    <>
      <TopBar kicker="Rumo à estrela apagada" title="Expedição" />
      {/* Rola em tela baixa; quando cabe, fica encostado embaixo, na zona do polegar. */}
      <div className="interactive no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-28">
        <div className="flex min-h-full flex-col justify-end gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              haptic("tap");
              sfx("tap");
              go("nebulae");
            }}
            className="glass interactive flex w-full items-center gap-3 rounded-[22px] p-3 text-left"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-violet/15 text-violet ring-1 ring-violet/25">
              <Cloud size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="display block text-[17px] leading-tight">Nebulosas</span>
              <span className="block text-[12px] text-dim">Lutas rápidas: Poeira Estelar e experiência.</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-faint" />
          </motion.button>

          <div className="glass interactive rounded-[26px] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="display text-[30px] leading-none">O Eclipse</h2>
                <p className="mt-1.5 text-[13px] leading-snug text-dim">Cinco paradas até o Eclipse, com um Santuário no caminho. O HP segue de uma luta para a outra.</p>
              </div>
              <EclipseGlyph className="mt-0.5 size-12 shrink-0" />
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="label">Céu</span>
              <span className={`text-[11.5px] font-semibold ${underLevel ? "text-danger" : "text-dim"}`}>Seu esquadrão: Nv {avgLevel}</span>
            </div>
            <div className="mt-1.5 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Céu">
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
                    className={`relative flex h-[58px] flex-col items-center justify-center rounded-[16px] transition-colors ${
                      chosen ? "btn-gold" : locked ? "well text-faint" : "well text-star"
                    }`}
                  >
                    {locked ? <Lock size={14} /> : <span className="display text-[20px] leading-none">{s.numeral}</span>}
                    <span className={`mt-1 text-[9.5px] font-bold ${chosen ? "text-[#241703]/75" : "text-dim"}`}>Nv {s.enemyLevel}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="display text-[17px]">{sky.name}</span>
              <span className="text-[11.5px] text-dim">Fragmentos ×{sky.reward.toLocaleString("pt-BR")}</span>
            </div>
            {open < SKIES.length && <p className="text-[11.5px] text-faint">Vença o Eclipse do Céu {SKIES[open - 1]!.numeral} para abrir o próximo.</p>}

            <ul className="well mt-3 divide-y divide-star/[0.06] rounded-[16px] px-3 text-[12.5px]">
              <li className="flex items-center gap-2 py-2">
                <Swords size={14} className="shrink-0 text-dim" />
                <span className="flex-1 text-dim">Vitória</span>
                <Fragments value={reward(REWARDS.combat)} />
                <span className="text-faint">+{reward(REWARDS.combatGoal)} na meta</span>
              </li>
              <li className="flex items-center gap-2 py-2">
                <Moon size={14} className="shrink-0 text-dim" />
                <span className="flex-1 text-dim">Eclipse</span>
                <Fragments value={reward(REWARDS.boss)} />
                {firstClear && <span className="text-gold">+{REWARDS.firstBossClear} na 1ª vez</span>}
              </li>
              <li className="flex items-center gap-2 py-2">
                <span className="w-3.5 shrink-0 text-center text-[12px] text-dim">✦</span>
                <span className="flex-1 text-dim">Experiência por vitória</span>
                <span className="font-semibold">+{battleXp(sky.enemyLevel)} XP</span>
              </li>
            </ul>

            <div className="mt-3 flex items-center gap-2">
              {members.map(({ heroId }) => (
                <div key={heroId} className="relative">
                  <Portrait heroId={heroId} framing="bust" className="size-11 rounded-full ring-1 ring-star/15" />
                  <LevelPill level={roster[heroId]?.level ?? 1} compact className="absolute -bottom-1 left-1/2 -translate-x-1/2 ring-1 ring-star/10" />
                </div>
              ))}
              <Button variant="ghost" className="ml-auto !min-h-10 !px-2 text-[12px]" onClick={() => go("squad")}>
                <Users size={14} /> Formação
              </Button>
            </div>
            <Button variant="gold" className="mt-3 h-14 w-full text-[17px]" sound="confirm" onClick={() => startRun(sky.tier)}>
              Partir
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

/** O Eclipse desenhado: disco negro com a coroa acesa. */
function EclipseGlyph({ className = "", phase2 = false }: { className?: string; phase2?: boolean }) {
  const corona = phase2 ? "#ff6b5a" : "#f6d98c";
  const id = useId();
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset="0.45" stopColor={corona} stopOpacity="0.9" />
          <stop offset="0.62" stopColor={corona} stopOpacity="0.35" />
          <stop offset="1" stopColor={corona} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="24" fill={`url(#${id})`} />
      <circle cx="24" cy="24" r="11.5" fill="#020108" stroke={corona} strokeWidth="1.4" />
    </svg>
  );
}

// ------------------------------------------------------------------ mapa

const NODE_ICON = { combat: Swords, sanctuary: Heart, boss: Moon };
const NODE_LABEL = { combat: "Combate", sanctuary: "Santuário", boss: "Chefe" };

/** Mapa como uma carta celeste: as paradas são estrelas ligadas como uma constelação. */
function MapView({ run }: { run: RunState }) {
  const go = useNav((s) => s.go);
  const [preview, setPreview] = useState<RunNode | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const available = nextNodes(run);
  const layers = Math.max(...run.nodes.map((n) => n.layer));
  const sky = skyByTier(run.sky ?? 1);
  // Camada 0 embaixo, Eclipse em cima: a expedição "sobe" pelo céu.
  const pos = (n: RunNode) => ({ x: 14 + n.lane * 72, y: 88 - (n.layer / layers) * 76 });
  const isOpen = (id: string) => available.some((a) => a.id === id);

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
      <TopBar kicker={`Expedição · Céu ${sky.numeral}`} title={sky.name} />
      <div className="interactive grid grid-cols-4 gap-1.5 px-3 pb-1">
        {run.party.map((m) => {
          const down = m.hp <= 0;
          const low = m.hp / m.maxHp <= 0.4;
          return (
            <div key={m.heroId} className={`glass flex items-center gap-1.5 rounded-[16px] p-1.5 pr-2 ${down ? "opacity-45 grayscale" : ""}`}>
              <Portrait heroId={m.heroId} framing="bust" className="size-9 shrink-0 rounded-[11px]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] leading-tight font-bold">{HEROES[m.heroId].name}</div>
                <Bar value={m.hp} max={m.maxHp} color={low ? "#ff5f78" : "#63e6c3"} className="mt-1 !h-1" />
                <div className={`mt-0.5 text-[9.5px] leading-none tabular-nums ${down ? "text-danger" : "text-dim"}`}>{down ? "caído" : `${m.hp}/${m.maxHp}`}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="relative mx-3 my-1 min-h-0 flex-1">
        {/* Fundo da carta: círculos de declinação e meridianos finos. */}
        <svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 size-full opacity-60" aria-hidden="true">
          <g fill="none" stroke="#a3abc9" strokeWidth="0.15">
            {[40, 70, 100, 130, 160].map((r) => (
              <circle key={r} cx="50" cy="190" r={r} strokeDasharray="0.6 1.4" />
            ))}
            {[-50, -25, 0, 25, 50].map((dx) => (
              <line key={dx} x1="50" y1="190" x2={50 + dx * 2.2} y2="-10" strokeDasharray="0.4 1.6" />
            ))}
          </g>
        </svg>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
          {run.nodes.flatMap((n) =>
            n.next.map((id) => {
              const to = run.nodes.find((m) => m.id === id)!;
              const a = pos(n);
              const b = pos(to);
              const walked = run.visited.includes(n.id) && run.visited.includes(id);
              const ahead = run.at === n.id && isOpen(id);
              return (
                <line
                  key={`${n.id}-${id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={ahead ? "map-march" : undefined}
                  stroke={walked ? "#edc56b" : ahead ? "#f6dc9a" : "#5a6290"}
                  strokeOpacity={walked ? 0.95 : ahead ? 0.9 : 0.45}
                  strokeWidth={walked ? 1.6 : ahead ? 1.4 : 1}
                  strokeDasharray={walked ? undefined : ahead ? "5 4" : "2 4"}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            }),
          )}
        </svg>
        {run.nodes.map((n) => {
          const p = pos(n);
          const open = isOpen(n.id);
          const done = run.visited.includes(n.id);
          const here = run.at === n.id;
          return <MapNode key={n.id} node={n} x={p.x} y={p.y} open={open} done={done} here={here} onPick={() => setPreview(n)} />;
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
      <div className="interactive mx-4 mb-24 flex items-center justify-between gap-2">
        <span className="text-[12.5px] text-dim">
          Ganho na expedição: <Fragments value={run.earned} className="text-star" />
        </span>
        <Button
          variant={confirmQuit ? "danger" : "ghost"}
          className="!min-h-10 !px-3 text-[12.5px]"
          onClick={() => {
            if (confirmQuit) return abandonRun();
            setConfirmQuit(true);
            setTimeout(() => setConfirmQuit(false), 3500);
          }}
        >
          <Flag size={14} /> {confirmQuit ? "Confirmar desistência" : "Desistir"}
        </Button>
      </div>

      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`glass absolute inset-x-4 bottom-32 z-30 rounded-[18px] p-3 text-center text-sm font-semibold ${toast.startsWith("Termine") ? "text-danger" : "text-heal"}`}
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

function MapNode({ node, x, y, open, done, here, onPick }: { node: RunNode; x: number; y: number; open: boolean; done: boolean; here: boolean; onPick(): void }) {
  const Icon = NODE_ICON[node.kind];
  const boss = node.kind === "boss";
  const sanctuary = node.kind === "sanctuary";
  const tint = sanctuary ? "#63e6c3" : "#edc56b";
  return (
    <motion.button
      type="button"
      disabled={!open}
      whileTap={open ? { scale: 0.9 } : undefined}
      onClick={() => {
        haptic("select");
        sfx("select");
        onPick();
      }}
      className="interactive absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
      style={{ left: `${x}%`, top: `${y}%` }}
      aria-label={`${NODE_LABEL[node.kind]}${open ? " (disponível)" : done ? " (concluído)" : ""}`}
    >
      {boss ? (
        <span className={`relative grid size-[68px] place-items-center ${open ? "map-pulse" : ""}`}>
          <EclipseGlyph className="absolute inset-0 size-full" />
        </span>
      ) : (
        <span className="relative grid size-12 place-items-center">
          {open && <span className="map-ping absolute inset-0 rounded-full" style={{ boxShadow: `0 0 0 2px ${tint}` }} />}
          {/* A estrela de quatro pontas atrás do botão: cada parada é uma estrela da carta. */}
          <svg viewBox="0 0 24 24" className={`absolute size-[54px] ${open ? "opacity-90" : done ? "opacity-70" : "opacity-25"}`} aria-hidden="true">
            <path d="M12 0c.6 7 4.4 10.8 12 12-7.6 1.2-11.4 5-12 12-.6-7-4.4-10.8-12-12 7.6-1.2 11.4-5 12-12z" fill={done || open ? tint : "#7d86b5"} opacity="0.35" />
          </svg>
          <span
            className={`relative grid size-10 place-items-center rounded-full ${
              open ? "bg-ink-900 text-gold-soft" : done ? "bg-gold/90 text-ink-950" : "bg-ink-900/90 text-faint ring-1 ring-star/10"
            }`}
            style={open ? { boxShadow: `0 0 0 1.5px ${tint}, 0 0 18px ${tint}88` } : done ? { boxShadow: `0 0 14px ${tint}99` } : undefined}
          >
            <Icon size={17} style={open ? { color: tint } : undefined} />
          </span>
          {here && <span className="absolute -bottom-1 size-2 rounded-full bg-star shadow-[0_0_8px_#fff]" />}
        </span>
      )}
      {(open || boss) && (
        <span className={`mt-0.5 text-[10px] font-bold tracking-[0.14em] uppercase ${open ? "text-gold-soft" : "text-faint"}`}>{boss ? "Eclipse" : NODE_LABEL[node.kind]}</span>
      )}
    </motion.button>
  );
}

function NodePreview({ node, level, onEnter }: { node: RunNode; level: number; onEnter(): void }) {
  if (node.kind === "sanctuary") {
    return (
      <div>
        <div className="well flex items-center gap-3 rounded-[18px] p-3.5">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-heal/12 text-heal ring-1 ring-heal/30">
            <Heart size={22} />
          </span>
          <p className="text-[13px] leading-snug text-dim">Cura metade do HP de quem está de pé e levanta os caídos com 30%.</p>
        </div>
        <Button variant="gold" className="mt-4 h-14 w-full" onClick={onEnter}>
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
      <div className="label mb-2">Inimigos · Nv {level}</div>
      <ul className="space-y-2">
        {[...counts.entries()].map(([kind, n]) => {
          const def = ENEMIES[kind as EnemyKind];
          const stats = enemyStats(def.kind, level);
          return (
            <li key={kind} className="well flex gap-3 rounded-[18px] p-2.5">
              <EnemyPortrait kind={def.kind} className="size-16 shrink-0 rounded-[14px]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="display text-[17px] leading-tight">
                    {def.name} {n > 1 && <span className="font-sans text-[13px] font-bold text-danger">×{n}</span>}
                  </span>
                </div>
                <div className="mt-1 flex gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full bg-heal/10 px-2 py-0.5 text-heal">{stats.hp} HP</span>
                  <span className="rounded-full bg-danger/10 px-2 py-0.5 text-danger">{stats.atk} ATQ</span>
                </div>
                <p className="mt-1 text-[12px] leading-snug text-dim">{def.desc}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="well mt-3 flex items-center gap-2 rounded-[16px] px-3 py-2.5 text-[12.5px] text-dim">
        <Hourglass size={14} className="text-gold" />
        Meta: vencer em até <strong className="text-star">{encounter.turnGoal} turnos</strong> para ganhar o bônus.
      </div>
      <Button variant="gold" className="mt-4 h-14 w-full text-[17px]" sound="confirm" onClick={onEnter}>
        <Swords size={18} /> Lutar
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ fim

function EndView({ run }: { run: RunState }) {
  const won = run.status === "won";
  return (
    <>
      <TopBar title="Expedição" />
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-28 text-center">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 18 }}>
          {won ? (
            <span className="relative grid size-28 place-items-center">
              <span className="absolute inset-0 rounded-full bg-gold/20 blur-2xl" />
              <svg viewBox="0 0 24 24" className="relative size-24 drop-shadow-[0_0_18px_rgba(237,197,107,0.8)]" aria-hidden="true">
                <path d="M12 0c.6 7 4.4 10.8 12 12-7.6 1.2-11.4 5-12 12-.6-7-4.4-10.8-12-12 7.6-1.2 11.4-5 12-12z" fill="#fbe5a8" />
              </svg>
            </span>
          ) : (
            <EclipseGlyph className="size-28" phase2 />
          )}
        </motion.div>
        <div className="label mt-4 !text-gold/80">{won ? "Expedição concluída" : "Expedição encerrada"}</div>
        <h2 className={`display mt-1 text-[34px] leading-tight ${won ? "gold-text" : "text-star"}`}>{won ? "O céu reacendeu" : "O Eclipse venceu"}</h2>
        <p className="font-lore mt-1 text-[17px] text-dim italic">{won ? "O Eclipse recuou. As estrelas voltam a brilhar." : "O esquadrão caiu, mas as constelações não se apagam de vez."}</p>
        <div className="glass mt-6 grid w-full max-w-xs grid-cols-2 divide-x divide-star/10 rounded-[20px] py-3">
          <div>
            <div className="label !text-[9.5px]">Fragmentos</div>
            <Fragments value={run.earned} className="mt-1 text-[22px]" />
          </div>
          <div>
            <div className="label !text-[9.5px]">Metas cumpridas</div>
            <div className="mt-1 text-[22px] font-semibold tabular-nums">{run.goalsMet}</div>
          </div>
        </div>
        <Button variant="gold" className="mt-6 h-14 w-full max-w-xs text-[17px]" onClick={closeRun}>
          Voltar ao céu
        </Button>
      </div>
    </>
  );
}
