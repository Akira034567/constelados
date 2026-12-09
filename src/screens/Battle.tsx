import { ChevronLeft, Hourglass, Skull, Sparkles, Undo2, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNav } from "../app/nav";
import { canUse, enemies, heroes, intentDamage, skillLogic, type BattleState, type Intent, type SkillSlot, type Unit } from "../game/core/battle";
import { boardBridge, isOverHud } from "../game/render/boardBridge";
import { ENEMIES, type EnemyKind } from "../game/data/enemies";
import { CLASS_LABEL, HEROES, type HeroId } from "../game/data/heroes";
import { MAX_LEVEL } from "../game/data/progression";
import {
  beginSkill,
  cancelAim,
  cancelSkill,
  confirmSkill,
  endAim,
  endTurn,
  inspect,
  leaveBattle,
  select,
  startAim,
  undoMove,
  updateAim,
  useBattle,
} from "../store/battle";
import { battleMode, useMeta } from "../store/meta";
import { Bar, CLASS_ICON, Dust, Fragments, LevelPill, Stars } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { ConstellationArt } from "../ui/ConstellationArt";
import { Sheet } from "../ui/Sheet";

const ARROW = ["↑", "→", "↓", "←"];
const INTENT_LABEL: Record<Intent["kind"], string> = {
  strike: "Golpe",
  beam: "Laser",
  pull: "Atração",
  umbra: "Umbra",
  corona: "Corona",
};

function intentText(state: BattleState, unit: Unit): string | null {
  const intent = state.intents.find((i) => i.unitId === unit.id);
  if (!intent) return null;
  const dir = intent.kind === "strike" || intent.kind === "beam" ? ` ${ARROW[intent.dir]}` : "";
  return `${INTENT_LABEL[intent.kind]}${dir} · ${intentDamage(state, unit)} de dano`;
}

export function Battle() {
  const state = useBattle((s) => s.state);
  const outcome = useBattle((s) => s.outcome);
  const go = useNav((s) => s.go);

  // Sem luta carregada (recarregou a página na tela de batalha): volta ao mapa.
  useEffect(() => {
    if (!state && !outcome) go(battleMode(useMeta.getState().save) === "nebula" ? "nebulae" : "expedition", { replace: true });
  }, [state, outcome, go]);
  if (!state) return null;

  return (
    <>
      <BattleTopBar state={state} />
      <PhaseBanner phase={state.phase} turn={state.turn} />
      <FirstBattleTip />
      <div className="flex-1" />
      <BottomHud state={state} />
      <InspectSheet state={state} />
      <AnimatePresence>{outcome && <ResultOverlay />}</AnimatePresence>
    </>
  );
}

function BattleTopBar({ state }: { state: BattleState }) {
  const go = useNav((s) => s.go);
  const nebula = useMeta((s) => battleMode(s.save) === "nebula");
  const withinGoal = state.turn <= state.turnGoal;
  return (
    <header className="safe-top flex items-center gap-2 px-3">
      <IconButton
        aria-label={nebula ? "Voltar às Nebulosas" : "Voltar ao mapa"}
        onClick={() => {
          leaveBattle();
          go(nebula ? "nebulae" : "expedition");
        }}
      >
        <ChevronLeft size={22} />
      </IconButton>
      <div className="glass flex-1 rounded-full px-4 py-2 text-center">
        <span className="font-extrabold">Turno {state.turn}</span>
        <span className={`ml-2 text-xs font-semibold ${withinGoal ? "text-gold" : "text-dim"}`}>
          <Hourglass size={11} className="mb-0.5 inline" /> meta {state.turnGoal}
        </span>
      </div>
      <div className="glass flex h-12 items-center gap-1 rounded-full px-3.5 text-sm font-bold">
        <Skull size={15} className="text-danger" /> {enemies(state).length}
      </div>
    </header>
  );
}

function PhaseBanner({ phase, turn }: { phase: BattleState["phase"]; turn: number }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (phase !== "player" && phase !== "enemy") return setShown(null);
    setShown(phase === "enemy" ? "Vez do Eclipse" : `Seu turno · ${turn}`);
    const id = setTimeout(() => setShown(null), 1100);
    return () => clearTimeout(id);
  }, [phase, turn]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.05 }}
          className="pointer-events-none absolute inset-x-0 top-[28%] z-20 text-center"
        >
          <span className={`inline-block rounded-full px-6 py-2 text-xl font-extrabold tracking-wide shadow-xl ${phase === "enemy" ? "bg-danger/90 text-white" : "btn-gold"}`}>{shown}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Dica da primeira luta: curta, e some assim que o jogador faz a primeira coisa. */
function FirstBattleTip() {
  const firstTime = useMeta((s) => s.save.stats.battlesWon === 0);
  const turn = useBattle((s) => s.state?.turn ?? 0);
  const acted = useBattle((s) => s.selectedId !== null || s.undo.length > 0);
  const [closed, setClosed] = useState(false);
  if (!firstTime || closed || turn > 1 || acted) return null;
  return (
    <div className="glass interactive mx-3 mt-2 flex items-start gap-2 rounded-2xl px-3 py-2 text-[12px] leading-snug">
      <Sparkles size={15} className="mt-0.5 shrink-0 text-gold" />
      <p className="flex-1 text-dim">
        <strong className="text-star">Arraste</strong> um herói para mover. Casas <strong className="text-danger">listradas</strong> levam o ataque inimigo ao
        encerrar o turno. <strong className="text-star">Segure</strong> uma peça para detalhes.
      </p>
      <button type="button" aria-label="Fechar dica" className="grid size-8 shrink-0 place-items-center" onClick={() => setClosed(true)}>
        <X size={16} />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ HUD inferior

function BottomHud({ state }: { state: BattleState }) {
  const selectedId = useBattle((s) => s.selectedId);
  const mode = useBattle((s) => s.mode);
  const busy = useBattle((s) => s.busy);
  const undoCount = useBattle((s) => s.undo.length);
  const selected = selectedId ? state.units.find((u) => u.id === selectedId && u.hp > 0) : undefined;
  const team = state.units.filter((u) => u.side === "hero");
  const ready = heroes(state).filter((h) => !h.acted).length;
  const playerTurn = state.phase === "player";

  return (
    <div className="safe-bottom space-y-2 px-3">
      <AnimatePresence mode="popLayout">
        {mode !== "idle" && selected ? (
          <TargetBar key="target" unit={selected} />
        ) : selected ? (
          <UnitPanel key={selected.id} state={state} unit={selected} />
        ) : null}
      </AnimatePresence>

      <div className="flex items-stretch gap-2">
        <div className="grid flex-1 grid-cols-4 gap-1.5">
          {team.map((u) => (
            <HeroChip key={u.id} unit={u} selected={u.id === selectedId} />
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {undoCount > 0 && playerTurn && (
            <IconButton aria-label="Desfazer movimento" className="!h-10 !min-h-10 !w-full" disabled={busy} onClick={undoMove}>
              <Undo2 size={18} />
            </IconButton>
          )}
          <Button variant="gold" className="h-full min-h-14 flex-col !gap-0 !px-3 text-sm leading-tight" disabled={!playerTurn || busy} sound="confirm" onClick={endTurn}>
            <span className="font-extrabold">Encerrar</span>
            <span className="text-[11px] font-semibold opacity-80">{ready > 0 ? `${ready} pode agir` : "turno"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function HeroChip({ unit, selected }: { unit: Unit; selected: boolean }) {
  const down = unit.hp <= 0;
  const ultReady = unit.ultCost > 0 && unit.ult >= unit.ultCost;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.93 }}
      disabled={down}
      onClick={() => select(unit.id)}
      className={`relative overflow-hidden rounded-2xl border-2 bg-ink-900/90 text-left ${selected ? "border-gold" : "border-transparent"} ${down ? "opacity-30" : unit.acted ? "opacity-55" : ""}`}
      aria-label={`${HEROES[unit.kind as HeroId].name}, ${unit.hp} de HP`}
    >
      <ConstellationArt heroId={unit.kind as HeroId} className="block aspect-[4/3] w-full" />
      {ultReady && <span className="absolute top-1 right-1 rounded-full bg-gold px-1 text-[9px] font-extrabold text-ink-950">ULT</span>}
      <div className="px-1.5 pt-0.5 pb-1">
        <div className="truncate text-[10px] font-bold">{HEROES[unit.kind as HeroId].name}</div>
        <Bar value={unit.hp} max={unit.maxHp} color={unit.hp / unit.maxHp > 0.4 ? "#5eead4" : "#ff5d73"} />
      </div>
    </motion.button>
  );
}

/**
 * Arrastar a partir do botão da habilidade: arma e já sai mirando a partir do herói; soltar no
 * tabuleiro dispara, soltar de volta no HUD desiste. Um toque simples só arma, como antes.
 */
function dragFromButton(e: React.PointerEvent, slot: SkillSlot): void {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const start = { x: e.clientX, y: e.clientY };
  let aiming = false;
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
  };
  const move = (ev: PointerEvent) => {
    if (!aiming) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 14) return;
      const { mode, slot: armed } = useBattle.getState();
      if (mode === "idle" || armed !== slot) beginSkill(slot);
      aiming = startAim();
      if (!aiming) return stop();
    }
    const p = boardBridge.screenToBoard?.(ev.clientX, ev.clientY);
    if (p) updateAim(p);
  };
  const up = (ev: PointerEvent) => {
    stop();
    if (!aiming) return;
    if (ev.type === "pointercancel" || isOverHud(ev.clientX, ev.clientY)) cancelAim();
    else endAim();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function UnitPanel({ state, unit }: { state: BattleState; unit: Unit }) {
  const busy = useBattle((s) => s.busy);
  if (unit.side === "enemy") {
    const def = ENEMIES[unit.kind as EnemyKind];
    const intent = intentText(state, unit);
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass interactive rounded-3xl p-3">
        <div className="flex items-baseline justify-between">
          <span className="font-extrabold text-danger">
            {def.name} <span className="text-xs font-bold text-dim">Nv {unit.level ?? 1}</span>
          </span>
          <span className="text-sm font-bold tabular-nums">
            {unit.hp}/{unit.maxHp} HP
          </span>
        </div>
        {intent && <div className="mt-0.5 text-sm font-semibold text-gold-soft">Próximo: {intent}</div>}
        <p className="mt-0.5 text-xs text-dim">{def.desc}</p>
      </motion.div>
    );
  }

  const def = HEROES[unit.kind as HeroId];
  const Icon = CLASS_ICON[def.cls];
  const skillOk = state.phase === "player" && !busy && canUse(state, unit.id, "skill");
  const ultOk = state.phase === "player" && !busy && canUse(state, unit.id, "ult");
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass interactive rounded-3xl p-3">
      <div className="flex items-center gap-2">
        <Icon size={16} className="text-dim" />
        <span className="font-extrabold">{def.name}</span>
        <Stars rarity={def.rarity} size={9} />
        <span className="text-[11px] font-bold text-dim">Nv {unit.level ?? 1}</span>
        <span className="ml-auto text-xs text-dim tabular-nums">
          {unit.acted ? "já agiu" : `${unit.mp} mov`} · {unit.hp}/{unit.maxHp} HP{unit.shield > 0 ? ` · ◆${unit.shield}` : ""}
        </span>
      </div>
      <div className={`mt-2 grid gap-2 ${def.ult ? "grid-cols-2" : "grid-cols-1"}`}>
        <Button
          className="!min-h-12 touch-none flex-col !items-start !gap-0 !px-3 text-left"
          disabled={!skillOk}
          sound="select"
          onClick={() => beginSkill("skill")}
          onPointerDown={(e) => skillOk && dragFromButton(e, "skill")}
        >
          <span className="text-sm font-extrabold">{def.skill.name}</span>
          <span className="line-clamp-1 text-[10px] font-medium text-dim">{def.skill.desc}</span>
        </Button>
        {def.ult && (
          <Button
            variant={ultOk ? "violet" : "glass"}
            className="!min-h-12 touch-none flex-col !items-start !gap-0 !px-3 text-left"
            disabled={!ultOk}
            sound="select"
            onClick={() => beginSkill("ult")}
            onPointerDown={(e) => ultOk && dragFromButton(e, "ult")}
          >
            <span className="flex items-center gap-1 text-sm font-extrabold">
              <Zap size={13} /> {def.ult.name}
            </span>
            <span className="text-[10px] font-medium opacity-80">
              Carga {unit.ult}/{unit.ultCost}
            </span>
          </Button>
        )}
      </div>
    </motion.div>
  );
}

function targetHint(unit: Unit, slot: SkillSlot, picked: number, steps: number, aim: "dir" | "cell"): string {
  // Coroa Completa: o segundo passo do Trono é o sentido do giro.
  if (unit.kind === "cassiopeia" && slot === "ult" && steps === 2 && picked === 1) return "Sentido: arraste para onde vai a casa de cima e solte";
  const how = aim === "dir" ? "Arraste para uma direção e solte" : "Arraste até um alvo e solte";
  return steps > 1 ? `Alvo ${picked + 1} de ${steps} · ${how.toLowerCase()}, ou toque` : `${how}, ou toque numa casa dourada`;
}

function TargetBar({ unit }: { unit: Unit }) {
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const def = HEROES[unit.kind as HeroId];
  const ability = slot === "ult" ? def.ult! : def.skill;
  const logic = skillLogic(unit, slot);
  const steps = logic?.steps ?? 1;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass interactive rounded-3xl p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-gold">{ability.name}</div>
          <div className="text-xs text-dim">
            {mode === "confirm" ? "Confira a prévia. Toque de novo no alvo ou em Confirmar." : targetHint(unit, slot, picks.length, steps, logic?.aim ?? "cell")}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <Button variant="glass" className="!px-3 text-sm" onClick={cancelSkill}>
            Cancelar
          </Button>
          {mode === "confirm" && (
            <Button variant="gold" className="!px-4 text-sm" sound={null} onClick={confirmSkill}>
              Confirmar
            </Button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ ficha e resultado

function InspectSheet({ state }: { state: BattleState }) {
  const inspectId = useBattle((s) => s.inspectId);
  const unit = inspectId ? state.units.find((u) => u.id === inspectId) : undefined;
  const hero = unit?.side === "hero" ? HEROES[unit.kind as HeroId] : null;
  const enemy = unit?.side === "enemy" ? ENEMIES[unit.kind as EnemyKind] : null;
  return (
    <Sheet open={!!unit} onClose={() => inspect(null)} title={hero?.name ?? enemy?.name} maxHeight={0.6}>
      {unit && hero && (
        <div className="space-y-2 text-sm">
          <p className="text-dim">
            Nv {unit.level ?? 1} · {CLASS_LABEL[hero.cls]} · HP {unit.hp}/{unit.maxHp} · ATQ {unit.atk} · MOV {unit.move}
            {unit.armor > 0 && ` · Armadura ${unit.armor}`}
            {unit.shield > 0 && ` · Escudo ${unit.shield}`}
          </p>
          {[
            ["Habilidade", hero.skill],
            ["Passiva", hero.passive],
            ["Ultimate", hero.ult],
          ].map(([label, ability]) =>
            ability && typeof ability !== "string" ? (
              <div key={label as string} className="rounded-2xl bg-ink-950/55 p-3">
                <div className="font-bold">
                  {ability.name} <span className="text-[10px] font-bold tracking-widest text-dim uppercase">{label as string}</span>
                </div>
                <p className="text-dim">{ability.desc}</p>
              </div>
            ) : null,
          )}
        </div>
      )}
      {unit && enemy && (
        <div className="space-y-2 text-sm">
          <p className="text-dim">
            Nv {unit.level ?? 1} · HP {unit.hp}/{unit.maxHp} · ATQ {unit.atk} · MOV {unit.move}
            {unit.poison > 0 && ` · Envenenado (${unit.poison})`}
          </p>
          {intentText(state, unit) && <p className="font-semibold text-gold-soft">Próximo: {intentText(state, unit)}</p>}
          <p className="text-dim">{enemy.desc}</p>
        </div>
      )}
    </Sheet>
  );
}

function ResultOverlay() {
  const outcome = useBattle((s) => s.outcome)!;
  const go = useNav((s) => s.go);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const runStatus = useMeta((s) => s.save.run?.status);
  const nebula = outcome.mode === "nebula";
  return (
    <motion.div
      className="interactive no-scrollbar absolute inset-0 z-40 flex flex-col items-center justify-center overflow-y-auto bg-ink-950/75 px-6 py-8 text-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.h2
        initial={reduced ? { opacity: 0 } : { scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 16 }}
        className={`text-5xl font-extrabold ${outcome.won ? "text-gold-soft [text-shadow:0_0_30px_rgba(245,192,74,0.7)]" : "text-danger"}`}
      >
        {outcome.won ? "Vitória!" : "Derrota"}
      </motion.h2>
      {outcome.won && (
        <div className="mt-4 space-y-2">
          <div className="glass inline-flex items-center gap-2 rounded-full px-5 py-2 text-xl">
            {nebula ? <Dust value={outcome.dust} /> : <Fragments value={outcome.fragments} />}
          </div>
          <p className={`text-sm font-semibold ${outcome.goalMet ? "text-gold" : "text-dim"}`}>
            {outcome.goalMet ? "Meta de turnos cumprida: bônus incluído!" : "Fora da meta de turnos: sem bônus desta vez."}
          </p>
          {outcome.bossCleared && <p className="text-sm font-bold text-cyan">O Eclipse caiu! A expedição está completa.</p>}
          {outcome.unlocked && <p className="text-sm font-bold text-violet">Novo destino aberto: {outcome.unlocked}</p>}
        </div>
      )}
      {outcome.xp.length > 0 && <XpList gains={outcome.xp} />}
      {!outcome.won && <p className="mt-2 text-dim">{nebula ? "A nebulosa venceu desta vez. Tente de novo quando quiser." : "O esquadrão caiu. A expedição termina aqui."}</p>}
      <Button
        variant="gold"
        className="mt-8 h-14 w-full max-w-xs shrink-0 text-lg"
        onClick={() => {
          leaveBattle();
          go(nebula ? "nebulae" : "expedition");
        }}
      >
        {nebula ? "Voltar às Nebulosas" : runStatus === "active" ? "Seguir viagem" : "Continuar"}
      </Button>
    </motion.div>
  );
}

/** Experiência de cada herói, com destaque para quem subiu de nível ou bateu no teto. */
function XpList({ gains }: { gains: { heroId: HeroId; amount: number; from: number; to: number; capped: boolean }[] }) {
  const roster = useMeta((s) => s.save.roster);
  return (
    <ul className="mt-4 grid w-full max-w-xs grid-cols-2 gap-1.5 text-left">
      {gains.map((g, i) => {
        const up = g.to > g.from;
        return (
          <motion.li
            key={g.heroId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 + i * 0.08 }}
            className={`glass rounded-2xl px-2.5 py-1.5 ${up ? "ring-1 ring-gold/60" : ""}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-xs font-bold">{HEROES[g.heroId].name}</span>
              <LevelPill level={g.to} ascension={roster[g.heroId]?.ascension} />
            </div>
            <div className={`text-[11px] font-semibold ${up ? "text-gold" : g.capped ? "text-violet" : "text-dim"}`}>
              {up ? `Subiu! Nv ${g.from} → ${g.to}` : g.to >= MAX_LEVEL ? "Nível máximo" : g.capped ? "No teto: ascenda" : `+${g.amount} XP`}
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}
