import { Check, ChevronLeft, CircleHelp, Footprints, Hourglass, Info, Skull, Sparkles, Swords, Undo2, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNav } from "../app/nav";
import { canUse, heroes, skillLogic, type BattleState, type SkillSlot, type Unit } from "../game/core/battle";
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
import { INTENT_ICON, intentQueue, intentSentence, skillTags, type IntentInfo } from "../ui/battleInfo";
import { CLASS_ICON, Dust, Fragments, LevelPill, Stars, UltStars } from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { haptic, sfx } from "../ui/feedback";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";

const heroName = (u: Unit) => (u.side === "hero" ? HEROES[u.kind as HeroId].name : ENEMIES[u.kind as EnemyKind].name);

export function Battle() {
  const state = useBattle((s) => s.state);
  const outcome = useBattle((s) => s.outcome);
  const go = useNav((s) => s.go);
  const [help, setHelp] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // Sem luta carregada (recarregou a página na tela de batalha): volta ao mapa.
  useEffect(() => {
    if (!state && !outcome) go(battleMode(useMeta.getState().save) === "nebula" ? "nebulae" : "expedition", { replace: true });
  }, [state, outcome, go]);

  // Quanto a interface cobre em cima e embaixo: a câmera enquadra o tabuleiro no vão livre.
  useLayoutEffect(() => {
    const measure = () => {
      const frame = top.current?.closest(".app-frame")?.getBoundingClientRect();
      if (!frame || !top.current || !bottom.current) return;
      boardBridge.insets = {
        top: top.current.getBoundingClientRect().bottom - frame.top + 4,
        bottom: frame.bottom - bottom.current.getBoundingClientRect().top + 6,
      };
    };
    measure();
    // A tela entra deslizando e a barra de navegação sai animando: o HUD muda de lugar sem mudar
    // de tamanho. Observa também a tela inteira e mede de novo quando a transição acaba.
    const observer = new ResizeObserver(measure);
    for (const el of [top.current, bottom.current, top.current?.parentElement]) if (el) observer.observe(el);
    const timers = [250, 600, 1200].map((ms) => setTimeout(measure, ms));
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", measure);
    };
  }, [!!state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return null;

  return (
    <>
      <div ref={top}>
        <BattleTopBar state={state} onHelp={() => setHelp(true)} />
        <IntentStrip state={state} />
      </div>
      <PhaseBanner phase={state.phase} turn={state.turn} />
      <div className="flex-1" />
      <div ref={bottom}>
        <BottomHud state={state} onHelp={() => setHelp(true)} />
      </div>
      <InspectSheet state={state} />
      <HelpSheet open={help} onClose={() => setHelp(false)} />
      <AnimatePresence>{outcome && <ResultOverlay />}</AnimatePresence>
    </>
  );
}

// ------------------------------------------------------------------ barra de cima

function BattleTopBar({ state, onHelp }: { state: BattleState; onHelp(): void }) {
  const go = useNav((s) => s.go);
  const nebula = useMeta((s) => battleMode(s.save) === "nebula");
  const firstTime = useMeta((s) => s.save.stats.battlesWon === 0);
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
      <div className="glass flex h-12 flex-1 items-center justify-center gap-3 rounded-full px-4">
        <span className="display text-[20px] leading-none text-star">Turno {state.turn}</span>
        <span className="h-5 w-px bg-star/15" />
        <span className={`flex items-center gap-1.5 text-[11px] font-bold ${withinGoal ? "text-gold" : "text-dim"}`} aria-label={`Meta: vencer até o turno ${state.turnGoal}`}>
          <Hourglass size={12} />
          <span className="flex gap-[3px]">
            {Array.from({ length: state.turnGoal }, (_, i) => (
              <span
                key={i}
                className={`h-[7px] w-[7px] rotate-45 rounded-[1.5px] ${i < state.turn - 1 ? "bg-gold/45" : i === state.turn - 1 ? "bg-gold shadow-[0_0_6px_#edc56b]" : "bg-star/15"}`}
              />
            ))}
          </span>
          {!withinGoal && <span>meta passou</span>}
        </span>
      </div>
      <IconButton aria-label="Como jogar" onClick={onHelp} className={firstTime && state.turn === 1 ? "pulse-ring" : ""}>
        <CircleHelp size={20} />
      </IconButton>
    </header>
  );
}

/**
 * A fila dos ataques inimigos, na ordem em que acontecem no fim do turno: quem ataca, como, quanto e
 * em quem. Na vez do Eclipse, acende o ataque acontecendo agora. Tocar seleciona o inimigo.
 */
function IntentStrip({ state }: { state: BattleState }) {
  const queue = intentQueue(state);
  const selectedId = useBattle((s) => s.selectedId);
  const enemyTurn = state.phase === "enemy";
  return (
    <div className="mt-2 px-3 short:mt-1.5">
      <div className="mb-1 flex items-center gap-2 px-1">
        <span className="label !text-[9.5px] !text-danger/85">{enemyTurn ? "O Eclipse ataca" : "Ataques no fim do turno"}</span>
        <span className="h-px flex-1 bg-gradient-to-r from-danger/30 to-transparent" />
      </div>
      <div className="interactive no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        {queue.length === 0 && <span className="py-1.5 pl-1 text-xs text-dim">Nenhum ataque neste turno.</span>}
        {queue.map((info) => (
          <IntentChip key={info.unit.id} info={info} selected={selectedId === info.unit.id} />
        ))}
      </div>
    </div>
  );
}

function IntentChip({ info, selected }: { info: IntentInfo; selected: boolean }) {
  const Icon = INTENT_ICON[info.intent.kind];
  const hit = [...info.heroesHit, ...info.enemiesHit];
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={() => select(selected ? null : info.unit.id)}
      animate={{ scale: info.current ? 1.06 : 1, opacity: info.done ? 0.4 : 1 }}
      className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full py-1 pr-1.5 pl-1 text-[11px] font-bold ${
        info.current ? "bg-danger text-white" : selected ? "bg-danger/25 ring-1 ring-danger" : "glass"
      }`}
      aria-label={`Ataque ${info.order}: ${heroName(info.unit)}, ${intentSentence(info, heroName)}`}
    >
      <span className="relative">
        <EnemyPortrait kind={info.unit.kind as EnemyKind} className="size-7 rounded-full" />
        <span className="absolute -top-1 -left-1 grid size-[15px] place-items-center rounded-full bg-white text-[9px] font-extrabold text-[#3a0f1f] shadow">
          {info.done ? <Check size={9} strokeWidth={3.5} /> : info.order}
        </span>
      </span>
      <Icon size={12} strokeWidth={2.4} className={info.current ? "text-white" : "text-danger"} />
      {info.intent.kind !== "pull" && <span className="tabular-nums">{info.damage}</span>}
      {hit.length > 0 ? (
        <span className="flex items-center">
          <span className={`mr-1 ${info.current ? "text-white/80" : "text-faint"}`}>→</span>
          {hit.slice(0, 3).map((u, i) =>
            u.side === "hero" ? (
              <Portrait key={u.id} heroId={u.kind as HeroId} className={`size-6 rounded-full ring-[1.5px] ring-danger ${i > 0 ? "-ml-1.5" : ""}`} />
            ) : (
              <EnemyPortrait key={u.id} kind={u.kind as EnemyKind} className={`size-6 rounded-full ring-[1.5px] ring-violet ${i > 0 ? "-ml-1.5" : ""}`} />
            ),
          )}
        </span>
      ) : (
        <span className={`pr-1 font-semibold ${info.current ? "text-white/80" : "text-faint"}`}>{info.intent.kind === "pull" ? "puxa" : "sem alvo"}</span>
      )}
    </motion.button>
  );
}

function PhaseBanner({ phase, turn }: { phase: BattleState["phase"]; turn: number }) {
  const [shown, setShown] = useState<{ title: string; sub: string; enemy: boolean } | null>(null);
  useEffect(() => {
    if (phase !== "player" && phase !== "enemy") return setShown(null);
    setShown(phase === "enemy" ? { title: "Vez do Eclipse", sub: "Os ataques vêm na ordem dos números", enemy: true } : { title: "Seu turno", sub: "Mover · Agir · Encerrar", enemy: false });
    const id = setTimeout(() => setShown(null), 1250);
    return () => clearTimeout(id);
  }, [phase, turn]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.title + turn}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.28 }}
          className="pointer-events-none absolute inset-x-0 top-[34%] z-20 flex flex-col items-center"
        >
          <div className="w-full bg-gradient-to-r from-transparent via-ink-950/95 to-transparent py-5 text-center backdrop-blur-[2px]">
            <div className="flex items-center justify-center gap-3">
              <span className={`h-px w-14 bg-gradient-to-r from-transparent ${shown.enemy ? "to-danger/70" : "to-gold/70"}`} />
              <span className={`display text-[34px] leading-none ${shown.enemy ? "text-[#ff9db0]" : "gold-text"}`}>{shown.title}</span>
              <span className={`h-px w-14 bg-gradient-to-l from-transparent ${shown.enemy ? "to-danger/70" : "to-gold/70"}`} />
            </div>
            <div className="label mt-1.5 !tracking-[0.22em]">{shown.sub}</div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ------------------------------------------------------------------ HUD inferior

function BottomHud({ state, onHelp }: { state: BattleState; onHelp(): void }) {
  const selectedId = useBattle((s) => s.selectedId);
  const busy = useBattle((s) => s.busy);
  const undoCount = useBattle((s) => s.undo.length);
  const team = state.units.filter((u) => u.side === "hero");
  const ready = heroes(state).filter((h) => !h.acted).length;
  const playerTurn = state.phase === "player";
  const allDone = playerTurn && ready === 0;

  return (
    <div className="safe-bottom space-y-2 px-3 short:space-y-1.5">
      <ActionPanel state={state} onHelp={onHelp} />
      <div className="flex items-stretch gap-2">
        <div className="grid flex-1 grid-cols-4 gap-1.5">
          {team.map((u) => (
            <HeroChip key={u.id} unit={u} selected={u.id === selectedId} playerTurn={playerTurn} />
          ))}
        </div>
        <div className="flex w-[86px] shrink-0 flex-col gap-1.5">
          {undoCount > 0 && playerTurn && (
            <Button variant="glass" aria-label="Desfazer movimento" className="!min-h-9 !rounded-xl !px-0 text-[11px]" disabled={busy} onClick={undoMove}>
              <Undo2 size={15} /> Desfazer
            </Button>
          )}
          <Button
            variant={allDone ? "gold" : "glass"}
            className={`min-h-0 flex-1 flex-col !gap-0 !rounded-2xl !px-1 leading-tight ${allDone ? "pulse-ring" : "!text-gold"}`}
            disabled={!playerTurn || busy}
            sound="confirm"
            onClick={endTurn}
          >
            <span className="text-[14px] font-extrabold">Encerrar</span>
            <span className={`text-[10px] font-semibold ${allDone ? "opacity-80" : "text-dim"}`}>{!playerTurn ? "aguarde" : ready > 0 ? `${ready} ${ready === 1 ? "pronto" : "prontos"}` : "turno"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Rosto do herói com vida, carga da ultimate e se ainda pode agir. */
function HeroChip({ unit, selected, playerTurn }: { unit: Unit; selected: boolean; playerTurn: boolean }) {
  const down = unit.hp <= 0;
  const def = HEROES[unit.kind as HeroId];
  const acted = playerTurn && unit.acted && !down;
  const ready = playerTurn && !unit.acted && !down;
  const ultReady = unit.ultCost > 0 && unit.ult >= unit.ultCost;
  const pct = Math.max(0, unit.hp / unit.maxHp);
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.93 }}
      animate={{ y: selected ? -4 : 0 }}
      disabled={down}
      onClick={() => select(selected ? null : unit.id)}
      className={`relative h-[78px] overflow-hidden short:h-[62px] rounded-2xl p-[1.5px] text-left ${selected ? "bg-gold shadow-[0_0_18px_rgba(237,197,107,0.45)]" : ultReady ? "holo" : "bg-white/10"}`}
      aria-label={`${def.name}, ${unit.hp} de ${unit.maxHp} de HP${acted ? ", já agiu" : ready ? ", pode agir" : ""}${ultReady ? ", ultimate pronta" : ""}`}
    >
      <div className={`relative size-full overflow-hidden rounded-[14px] ${down ? "opacity-35 grayscale" : acted ? "grayscale-[0.85] brightness-[0.6]" : ""}`}>
        <Portrait heroId={unit.kind as HeroId} className="absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/85 to-transparent px-1.5 pt-4 pb-1">
          <div className="flex items-center gap-1">
            <span className="text-[10px] leading-none font-extrabold text-star tabular-nums">{Math.max(0, unit.hp)}</span>
            <div className="h-[4px] flex-1 overflow-hidden rounded-full bg-black/70">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${pct * 100}%`, background: pct > 0.34 ? "linear-gradient(90deg,#3fcfa6,#8ff5d6)" : "linear-gradient(90deg,#ff6b6b,#ffb48a)" }}
              />
            </div>
          </div>
          {unit.ultCost > 0 && <UltStars charge={unit.ult} cost={unit.ultCost} size={8} className="mt-[3px]" />}
        </div>
      </div>
      {ready && !selected && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-gold shadow-[0_0_8px_#edc56b]" aria-hidden="true" />}
      {acted && (
        <span className="absolute top-1 right-1 grid size-[18px] place-items-center rounded-full bg-ink-950/90 ring-1 ring-white/15" aria-hidden="true">
          <Check size={11} strokeWidth={3} className="text-dim" />
        </span>
      )}
      {down && <Skull size={18} className="absolute top-1/3 left-1/2 -translate-x-1/2 text-dim" aria-hidden="true" />}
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

/** Painel de altura fixa (o tabuleiro não pula): mostra o que fazer agora, conforme o momento. */
function ActionPanel({ state, onHelp }: { state: BattleState; onHelp(): void }) {
  const selectedId = useBattle((s) => s.selectedId);
  const mode = useBattle((s) => s.mode);
  const selected = selectedId ? state.units.find((u) => u.id === selectedId && u.hp > 0) : undefined;
  let body: ReactNode;
  let key: string;
  if (state.phase === "enemy") {
    key = "enemy";
    body = <EnemyTurnPanel state={state} />;
  } else if (selected && selected.side === "enemy") {
    key = `e:${selected.id}`;
    body = <EnemyPanel state={state} unit={selected} />;
  } else if (selected && mode !== "idle") {
    key = `t:${selected.id}`;
    body = <TargetPanel unit={selected} />;
  } else if (selected) {
    key = `h:${selected.id}`;
    body = <HeroPanel state={state} unit={selected} />;
  } else {
    key = "guide";
    body = <GuidePanel state={state} onHelp={onHelp} />;
  }
  return (
    <div className="glass interactive relative h-[150px] overflow-hidden rounded-[24px] short:h-[134px]">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={key} className="absolute inset-0 flex flex-col p-3 short:p-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
          {body}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Nada selecionado: os três passos do turno, com o passo da vez aceso. */
function GuidePanel({ state, onHelp }: { state: BattleState; onHelp(): void }) {
  const ready = heroes(state).filter((h) => !h.acted).length;
  const moved = useBattle((s) => s.undo.length > 0);
  const step = ready === 0 ? 2 : moved ? 1 : 0;
  const steps = [
    { icon: Footprints, title: "Mover", text: "Arraste um herói pelas casas azuis" },
    { icon: Swords, title: "Agir", text: "Toque nele e escolha a habilidade" },
    { icon: Hourglass, title: "Encerrar", text: "Os inimigos atacam as casas listradas" },
  ];
  return (
    <>
      <div className="flex items-baseline justify-between">
        <span className="display text-[19px] leading-none">Seu turno</span>
        <button type="button" onClick={onHelp} className="-my-2 inline-flex min-h-9 items-center gap-1 px-1 text-[11px] font-semibold text-dim">
          <Info size={13} /> Como jogar
        </button>
      </div>
      <div className="mt-2.5 grid flex-1 grid-cols-3 gap-1.5">
        {steps.map((s, i) => {
          const Icon = s.icon;
          const now = i === step;
          return (
            <div key={s.title} className={`flex flex-col rounded-2xl px-2 py-1.5 ${now ? "bg-gold/12 ring-1 ring-gold/50" : "well"}`}>
              <div className="flex items-center gap-1.5">
                <span className={`grid size-5 place-items-center rounded-full text-[10px] font-extrabold ${now ? "bg-gold text-ink-950" : "bg-white/10 text-dim"}`}>{i + 1}</span>
                <Icon size={13} className={now ? "text-gold" : "text-dim"} />
                <span className={`text-[12px] font-bold ${now ? "text-star" : "text-dim"}`}>{s.title}</span>
              </div>
              <p className={`mt-1 text-[10.5px] leading-snug ${now ? "text-star/85" : "text-faint"}`}>{s.text}</p>
            </div>
          );
        })}
      </div>
    </>
  );
}

function coachLine(unit: Unit): string {
  if (unit.acted) return `${HEROES[unit.kind as HeroId].name} já agiu neste turno. Escolha outro herói ou encerre.`;
  if (unit.mp > 0) return "Arraste até uma casa azul para andar, ou use a habilidade.";
  return "Sem movimento. Use uma habilidade ou encerre o turno.";
}

function HeroPanel({ state, unit }: { state: BattleState; unit: Unit }) {
  const busy = useBattle((s) => s.busy);
  const def = HEROES[unit.kind as HeroId];
  const Icon = CLASS_ICON[def.cls];
  const playerTurn = state.phase === "player" && !busy;
  const skillOk = playerTurn && canUse(state, unit.id, "skill");
  const ultOk = playerTurn && canUse(state, unit.id, "ult");
  return (
    <>
      <div className="flex items-center gap-2">
        <Portrait heroId={unit.kind as HeroId} className="size-8 shrink-0 rounded-full ring-1 ring-white/15" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="display truncate text-[18px] leading-none">{def.name}</span>
            <Stars rarity={def.rarity} size={8} />
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-dim">
            <Icon size={11} /> {CLASS_LABEL[def.cls]} · Nv {unit.level ?? 1} · ATQ {unit.atk}
            {unit.shield > 0 && <span className="text-cyan">· ◆{unit.shield}</span>}
          </div>
        </div>
        <MoveMeter unit={unit} />
        <button type="button" aria-label={`Detalhes de ${def.name}`} onClick={() => inspect(unit.id)} className="-mr-1 grid size-9 shrink-0 place-items-center text-dim">
          <Info size={17} />
        </button>
      </div>
      <div className={`mt-2 grid flex-1 gap-1.5 ${def.ult ? "grid-cols-2" : "grid-cols-1"}`}>
        <SkillButton unit={unit} slot="skill" enabled={skillOk} />
        {def.ult && <SkillButton unit={unit} slot="ult" enabled={ultOk} />}
      </div>
      <p className="mt-1.5 truncate text-[10.5px] text-dim short:hidden">{coachLine(unit)}</p>
    </>
  );
}

/** Passos de movimento que restam, em pegadas acesas. */
function MoveMeter({ unit }: { unit: Unit }) {
  const total = Math.max(unit.move, unit.mp);
  return (
    <div className="flex flex-col items-end gap-0.5" aria-label={`${unit.mp} de ${total} de movimento`}>
      <span className="flex items-center gap-1 text-[10px] font-bold text-cyan">
        <Footprints size={11} /> {unit.mp}
      </span>
      <span className="flex gap-[3px]">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-[5px] w-[9px] rounded-full ${i < unit.mp ? "bg-move shadow-[0_0_5px_rgba(106,213,255,0.7)]" : "bg-white/12"}`} />
        ))}
      </span>
    </div>
  );
}

function SkillButton({ unit, slot, enabled }: { unit: Unit; slot: SkillSlot; enabled: boolean }) {
  const def = HEROES[unit.kind as HeroId];
  const ability = slot === "ult" ? def.ult! : def.skill;
  const ult = slot === "ult";
  const charged = ult && unit.ult >= unit.ultCost;
  const Icon = ult ? Zap : CLASS_ICON[def.cls];
  const reason = unit.acted ? "já agiu" : ult && !charged ? `carga ${unit.ult}/${unit.ultCost}` : "sem alvo ao alcance";
  return (
    <motion.button
      type="button"
      whileTap={enabled ? { scale: 0.96 } : undefined}
      disabled={!enabled}
      onClick={() => {
        if (!enabled) return;
        haptic("tap");
        sfx("select");
        beginSkill(slot);
      }}
      onPointerDown={(e) => enabled && dragFromButton(e, slot)}
      className={`relative flex touch-none flex-col items-start justify-center overflow-hidden rounded-2xl px-2.5 py-1.5 text-left transition-opacity ${
        enabled ? (ult ? "sheen bg-gradient-to-br from-[#3b2a10] to-[#1a1430] ring-1 ring-gold/70" : "bg-white/[0.07] ring-1 ring-white/15") : "well opacity-55"
      }`}
      aria-label={`${ult ? "Ultimate" : "Habilidade"}: ${ability.name}${enabled ? "" : ` (${reason})`}`}
    >
      <span className="flex w-full items-center gap-1.5">
        <Icon size={14} className={ult ? "text-gold" : "text-gold/90"} />
        <span className="truncate text-[13.5px] font-extrabold">{ability.name}</span>
        {ult && <UltStars charge={unit.ult} cost={unit.ultCost} size={8} className="ml-auto shrink-0" />}
      </span>
      <span className="mt-1 flex w-full flex-wrap gap-1 overflow-hidden" style={{ maxHeight: 18 }}>
        {enabled ? (
          skillTags(unit.kind as HeroId, slot, unit).map((t) => (
            <span key={t} className="rounded-full bg-white/[0.08] px-1.5 py-[1px] text-[9.5px] font-semibold whitespace-nowrap text-dim">
              {t}
            </span>
          ))
        ) : (
          <span className="text-[10px] font-semibold text-faint">{reason}</span>
        )}
      </span>
    </motion.button>
  );
}

function targetHint(unit: Unit, slot: SkillSlot, picked: number, steps: number, aim: "dir" | "cell"): string {
  // Coroa Completa: o segundo passo do Trono é o sentido do giro.
  if (unit.kind === "cassiopeia" && slot === "ult" && steps === 2 && picked === 1) return "Sentido do giro: arraste para onde vai a casa de cima e solte.";
  const how = aim === "dir" ? "Arraste do herói para uma direção e solte para disparar" : "Arraste até uma casa dourada e solte, ou toque nela";
  return steps > 1 ? `Alvo ${picked + 1} de ${steps}. ${how}.` : `${how}.`;
}

function TargetPanel({ unit }: { unit: Unit }) {
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const def = HEROES[unit.kind as HeroId];
  const ability = slot === "ult" ? def.ult! : def.skill;
  const logic = skillLogic(unit, slot);
  const steps = logic?.steps ?? 1;
  const Icon = slot === "ult" ? Zap : CLASS_ICON[def.cls];
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold/15 ring-1 ring-gold/50 short:size-7">
          <Icon size={16} className="text-gold" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="label !text-[9px] !text-gold/80 short:hidden">{slot === "ult" ? "Ultimate" : "Habilidade"} · {def.name}</div>
          <div className="display truncate text-[18px] leading-tight">{ability.name}</div>
        </div>
        {steps > 1 && (
          <span className="flex gap-1" aria-label={`Alvo ${Math.min(picks.length + 1, steps)} de ${steps}`}>
            {Array.from({ length: steps }, (_, i) => (
              <span key={i} className={`size-2 rounded-full ${i < picks.length ? "bg-gold" : "bg-white/15"}`} />
            ))}
          </span>
        )}
      </div>
      <p className={`mt-1.5 line-clamp-2 text-[12px] leading-snug ${mode === "confirm" ? "font-semibold text-gold-soft" : "text-star/85"}`}>
        {mode === "confirm" ? "Confira a prévia no tabuleiro. Toque de novo no alvo ou em Confirmar." : targetHint(unit, slot, picks.length, steps, logic?.aim ?? "cell")}
      </p>
      <div className="mt-auto grid grid-cols-2 gap-2">
        <Button variant="glass" className="!min-h-11 text-sm short:!min-h-10" onClick={cancelSkill}>
          <X size={16} /> Cancelar
        </Button>
        <Button variant="gold" className="!min-h-11 text-sm short:!min-h-10" sound={null} disabled={mode !== "confirm"} onClick={confirmSkill}>
          <Check size={16} /> Confirmar
        </Button>
      </div>
    </>
  );
}

function EnemyPanel({ state, unit }: { state: BattleState; unit: Unit }) {
  const def = ENEMIES[unit.kind as EnemyKind];
  const info = intentQueue(state).find((i) => i.unit.id === unit.id && !i.done);
  const Icon = info ? INTENT_ICON[info.intent.kind] : null;
  return (
    <>
      <div className="flex items-center gap-2">
        <EnemyPortrait kind={unit.kind as EnemyKind} className="size-9 shrink-0 rounded-full ring-1 ring-danger/40" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="display truncate text-[18px] leading-none text-[#ffb3c1]">{def.name}</span>
            <span className="text-[10.5px] font-bold text-dim">Nv {unit.level ?? 1}</span>
          </div>
          <div className="mt-0.5 text-[10.5px] text-dim tabular-nums">
            {unit.hp}/{unit.maxHp} HP · ATQ {unit.atk}
            {unit.poison > 0 && <span className="text-[#9cf26b]"> · envenenado ({unit.poison})</span>}
            {unit.immovable && " · não se move"}
          </div>
        </div>
        <button type="button" aria-label={`Detalhes de ${def.name}`} onClick={() => inspect(unit.id)} className="-mr-1 grid size-9 shrink-0 place-items-center text-dim">
          <Info size={17} />
        </button>
      </div>
      {info && Icon ? (
        <div className="mt-2 flex items-center gap-2 rounded-2xl bg-danger/12 px-2.5 py-1.5 ring-1 ring-danger/35">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-[11px] font-extrabold text-[#3a0f1f]">{info.order}</span>
          <Icon size={15} className="shrink-0 text-danger" />
          <span className="text-[12px] leading-snug font-semibold text-star">{intentSentence(info, heroName)}</span>
        </div>
      ) : (
        <div className="well mt-2 rounded-2xl px-2.5 py-1.5 text-[12px] text-dim">Sem ataque neste turno.</div>
      )}
      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-dim">{def.desc} Empurre-o ou gire-o para mudar onde o ataque cai.</p>
    </>
  );
}

function EnemyTurnPanel({ state }: { state: BattleState }) {
  const queue = intentQueue(state);
  const current = queue.find((i) => i.current);
  const done = queue.filter((i) => i.done || i.current).length;
  return (
    <div className="flex flex-1 flex-col justify-center">
      <div className="flex items-center gap-2">
        <span className="size-2 animate-pulse rounded-full bg-danger" />
        <span className="display text-[19px] leading-none text-[#ff9db0]">Vez do Eclipse</span>
        <span className="ml-auto text-[11px] font-bold text-dim tabular-nums">
          {Math.min(done, queue.length)}/{queue.length}
        </span>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-star/85">
        {current ? `${heroName(current.unit)} ataca: ${intentSentence(current, heroName)}.` : "Os inimigos se reposicionam e mostram os próximos ataques."}
      </p>
      <p className="mt-1 text-[11px] text-dim">Depois, o turno volta para você.</p>
    </div>
  );
}

// ------------------------------------------------------------------ ficha, ajuda e resultado

function InspectSheet({ state }: { state: BattleState }) {
  const inspectId = useBattle((s) => s.inspectId);
  const unit = inspectId ? state.units.find((u) => u.id === inspectId) : undefined;
  const hero = unit?.side === "hero" ? HEROES[unit.kind as HeroId] : null;
  const enemy = unit?.side === "enemy" ? ENEMIES[unit.kind as EnemyKind] : null;
  const info = unit && enemy ? intentQueue(state).find((i) => i.unit.id === unit.id && !i.done) : undefined;
  const stats = unit
    ? [
        ["HP", `${unit.hp}/${unit.maxHp}`],
        ["Ataque", unit.atk],
        ["Movimento", unit.move],
        ...(unit.armor > 0 ? [["Armadura", unit.armor]] : []),
        ...(unit.shield > 0 ? [["Escudo", unit.shield]] : []),
        ...(unit.poison > 0 ? [["Veneno", `${unit.poison} rod.`]] : []),
      ]
    : [];
  return (
    <Sheet open={!!unit} onClose={() => inspect(null)} maxHeight={0.66}>
      {unit && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3">
            {hero ? (
              <Portrait heroId={unit.kind as HeroId} className="size-16 shrink-0 rounded-2xl ring-1 ring-white/15" />
            ) : (
              <EnemyPortrait kind={unit.kind as EnemyKind} className="size-16 shrink-0 rounded-2xl ring-1 ring-danger/40" />
            )}
            <div className="min-w-0">
              {hero && <Stars rarity={hero.rarity} size={10} />}
              <div className={`display text-[24px] leading-tight ${enemy ? "text-[#ffb3c1]" : ""}`}>{hero?.name ?? enemy?.name}</div>
              <div className="text-xs text-dim">
                Nv {unit.level ?? 1}
                {hero && ` · ${CLASS_LABEL[hero.cls]} · ${hero.title}`}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {stats.map(([label, value]) => (
              <div key={label as string} className="well rounded-xl px-2 py-1.5 text-center">
                <div className="text-[15px] font-extrabold tabular-nums">{value}</div>
                <div className="label !text-[8.5px]">{label}</div>
              </div>
            ))}
          </div>
          {hero && unit.ultCost > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-gold/8 px-3 py-2 ring-1 ring-gold/25">
              <span className="text-xs font-semibold text-gold-soft">Carga da ultimate</span>
              <UltStars charge={unit.ult} cost={unit.ultCost} size={12} />
            </div>
          )}
          {hero &&
            (
              [
                ["Habilidade", hero.skill],
                ["Passiva", hero.passive],
                ["Ultimate", hero.ult],
              ] as const
            ).map(([label, ability]) =>
              ability ? (
                <div key={label} className="well rounded-2xl p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-bold">{ability.name}</span>
                    <span className="label !text-[9px]">{label}</span>
                  </div>
                  <p className="mt-0.5 leading-snug text-dim">{ability.desc}</p>
                </div>
              ) : null,
            )}
          {enemy && (
            <>
              {info && <p className="rounded-2xl bg-danger/12 px-3 py-2 font-semibold text-star ring-1 ring-danger/35">Próximo ({info.order}º): {intentSentence(info, heroName)}</p>}
              <p className="leading-snug text-dim">{enemy.desc}</p>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Swatch({ className = "", style, children }: { className?: string; style?: React.CSSProperties; children?: ReactNode }) {
  return (
    <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${className}`} style={style}>
      {children}
    </span>
  );
}

const STRIPES = "repeating-linear-gradient(135deg, rgba(255,120,145,0.85) 0 4px, rgba(255,80,110,0.25) 4px 9px)";

function HelpSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const legend: { swatch: ReactNode; title: string; text: string }[] = [
    { swatch: <Swatch className="bg-move/35 ring-2 ring-move" />, title: "Casas azuis", text: "Para onde o herói selecionado pode andar. Os pontos mostram o caminho." },
    { swatch: <Swatch className="bg-gold/30 ring-2 ring-gold" />, title: "Casas douradas", text: "Alvos válidos da habilidade armada." },
    { swatch: <Swatch style={{ background: STRIPES }} className="ring-2 ring-danger" />, title: "Casas listradas", text: "Onde os inimigos vão atacar quando você encerrar o turno. Saia delas." },
    {
      swatch: (
        <Swatch className="bg-[#3a0f1f]">
          <span className="grid size-4 place-items-center rounded-full bg-white text-[10px] font-extrabold text-[#3a0f1f]">1</span>
        </Swatch>
      ),
      title: "Números nos inimigos",
      text: "A ordem dos ataques, com o tipo e o dano. A fila lá em cima diz quem cada um vai acertar.",
    },
    {
      swatch: (
        <Swatch className="bg-danger">
          <span className="text-[11px] font-extrabold text-white">−4</span>
        </Swatch>
      ),
      title: "Selo vermelho no herói",
      text: "Quanto de dano ele vai levar se ficar onde está.",
    },
    {
      swatch: (
        <Swatch className="well">
          <UltStars charge={2} cost={3} size={8} />
        </Swatch>
      ),
      title: "Estrelas sob a vida",
      text: "Carga da ultimate: +1 por habilidade usada e por dano recebido. Todas acesas: pronta.",
    },
    {
      swatch: (
        <Swatch className="well">
          <span className="size-2.5 rounded-full bg-gold shadow-[0_0_8px_#edc56b]" />
        </Swatch>
      ),
      title: "Halo dourado no chão",
      text: "Herói que ainda pode agir neste turno.",
    },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Como jogar" maxHeight={0.86}>
      <div className="space-y-4 text-sm">
        <section>
          <h3 className="label mb-2">Seu turno em 3 passos</h3>
          <ol className="space-y-1.5">
            {[
              ["Mover", "Arraste o herói (ou toque nele e depois numa casa azul). Dá para andar em partes e desfazer antes de agir."],
              ["Agir", "Toque numa habilidade e arraste a mira até o alvo: a prévia mostra o dano exato. Agir encerra o movimento do herói."],
              ["Encerrar", "Os inimigos atacam na ordem dos números. Depois eles se reposicionam e mostram os próximos ataques."],
            ].map(([title, text], i) => (
              <li key={title} className="well flex gap-2.5 rounded-2xl p-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold text-xs font-extrabold text-ink-950">{i + 1}</span>
                <span>
                  <strong className="text-star">{title}.</strong> <span className="text-dim">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className="label mb-2">Lendo o tabuleiro</h3>
          <ul className="space-y-2">
            {legend.map((item) => (
              <li key={item.title} className="flex items-center gap-3">
                {item.swatch}
                <span className="leading-snug">
                  <strong className="text-star">{item.title}.</strong> <span className="text-dim">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="label mb-2">Dicas</h3>
          <ul className="list-disc space-y-1 pl-5 text-dim">
            <li>O ataque do inimigo é preso à posição dele: empurre, puxe ou gire e ele erra (ou acerta outro inimigo).</li>
            <li>Empurrar contra outra peça ou contra a borda causa 1 de dano de colisão nos dois.</li>
            <li>Não há sorte: a prévia é exatamente o que vai acontecer.</li>
            <li>Segure uma peça para ver a ficha dela.</li>
          </ul>
        </section>
      </div>
    </Sheet>
  );
}

function ResultOverlay() {
  const outcome = useBattle((s) => s.outcome)!;
  const go = useNav((s) => s.go);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const runStatus = useMeta((s) => s.save.run?.status);
  const nebula = outcome.mode === "nebula";
  const won = outcome.won;
  return (
    <motion.div
      className="interactive no-scrollbar absolute inset-0 z-40 flex flex-col items-center justify-center overflow-y-auto bg-ink-950/80 px-6 py-8 text-center backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div initial={{ opacity: 0, scaleX: 0.3 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.6 }} className="flex w-full max-w-xs items-center gap-3">
        <span className={`h-px flex-1 ${won ? "bg-gradient-to-r from-transparent to-gold/70" : "bg-gradient-to-r from-transparent to-danger/50"}`} />
        <Sparkles size={14} className={won ? "text-gold" : "text-danger/70"} />
        <span className={`h-px flex-1 ${won ? "bg-gradient-to-l from-transparent to-gold/70" : "bg-gradient-to-l from-transparent to-danger/50"}`} />
      </motion.div>
      <motion.h2
        initial={reduced ? { opacity: 0 } : { scale: 0.7, opacity: 0, filter: "blur(8px)" }}
        animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
        transition={{ type: "spring", stiffness: 220, damping: 18 }}
        className={`display mt-3 text-[56px] leading-none ${won ? "gold-text [filter:drop-shadow(0_0_24px_rgba(237,197,107,0.45))]" : "text-[#ff9db0]"}`}
      >
        {won ? "Vitória" : "Derrota"}
      </motion.h2>
      <p className="label mt-3">{won ? (outcome.bossCleared ? "O Eclipse caiu" : nebula ? "A nebulosa se acalma" : "O céu se acende um pouco mais") : nebula ? "A nebulosa venceu desta vez" : "O esquadrão caiu"}</p>

      {won && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="glass mt-5 w-full max-w-xs rounded-3xl px-4 py-3">
          <div className="label !text-[9px]">Recompensa</div>
          <div className="mt-1 text-[28px] leading-tight">{nebula ? <Dust value={outcome.dust} /> : <Fragments value={outcome.fragments} />}</div>
          <p className={`mt-1 text-xs font-semibold ${outcome.goalMet ? "text-gold" : "text-dim"}`}>
            {outcome.goalMet ? "Meta de turnos cumprida: bônus incluído." : "Fora da meta de turnos: sem bônus desta vez."}
          </p>
          {outcome.bossCleared && <p className="mt-1 text-xs font-bold text-cyan">A expedição está completa.</p>}
          {outcome.unlocked && <p className="mt-1 text-xs font-bold text-violet">Novo destino aberto: {outcome.unlocked}</p>}
        </motion.div>
      )}
      {outcome.xp.length > 0 && <XpList gains={outcome.xp} />}
      {!won && <p className="mt-3 text-sm text-dim">{nebula ? "Tente de novo quando quiser; derrota aqui não custa nada." : "A expedição termina aqui, mas a experiência fica."}</p>}
      <Button
        variant="gold"
        className="mt-7 h-14 w-full max-w-xs shrink-0 text-lg"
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
    <ul className="mt-3 w-full max-w-xs space-y-1.5 text-left">
      {gains.map((g, i) => {
        const up = g.to > g.from;
        return (
          <motion.li
            key={g.heroId}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.35 + i * 0.08 }}
            className={`glass flex items-center gap-2.5 rounded-2xl py-1.5 pr-3 pl-1.5 ${up ? "ring-1 ring-gold/60" : ""}`}
          >
            <Portrait heroId={g.heroId} className="size-9 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[13px] font-bold">{HEROES[g.heroId].name}</span>
                <LevelPill level={g.to} ascension={roster[g.heroId]?.ascension} />
              </div>
              <div className={`text-[11px] font-semibold ${up ? "text-gold" : g.capped ? "text-violet" : "text-dim"}`}>
                {up ? `Subiu de nível! ${g.from} → ${g.to}` : g.to >= MAX_LEVEL ? "Nível máximo" : g.capped ? "No teto: ascenda para crescer" : `+${g.amount} XP`}
              </div>
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}
