import {
  Anchor,
  Box,
  Flag,
  Check,
  ChevronRight,
  CircleHelp,
  Crown,
  FastForward,
  Footprints,
  Hourglass,
  Info,
  Map as MapIcon,
  Minimize2,
  Pause,
  Play,
  Pointer,
  Repeat,
  RotateCcw,
  Skull,
  Star,
  Swords,
  Undo2,
  X,
  Users,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNav } from "../app/nav";
import {
  canTransform,
  canUse,
  cells,
  heroes,
  intentCells,
  skillLogic,
  threatens,
  type BattleState,
  type BattleSummary,
  type SkillSlot,
  type Unit,
} from "../game/core/battle";
import { ENEMIES, type EnemyKind } from "../game/data/enemies";
import { classLabel, HEROES, type HeroId } from "../game/data/heroes";
import { MAX_LEVEL } from "../game/data/progression";
import { TWIN_NAME, twinOf } from "../game/data/twins";
import { boardBridge, isOverHud } from "../game/render/boardBridge";
import { isZoomed, resetBoardView, useBoardView } from "../game/render/boardView";
import {
  beginSkill,
  cancelAim,
  cancelSkill,
  confirmSkill,
  endAim,
  endTurn,
  focusReady,
  inspect,
  leaveBattle,
  loadBattle,
  previewSeen,
  select,
  setEnemySpeed,
  startAim,
  transformSelected,
  undoMove,
  updateAim,
  useBattle,
} from "../store/battle";
import { BATTLE_SPEEDS } from "../store/battleClock";
import {
  battleCode,
  battleMode,
  completeTutorial,
  dismissTip,
  dropUnplayed,
  startFight,
  useMeta,
  type BattleMode,
  type BattleReport,
  type FightRef,
} from "../store/meta";
import {
  INTENT_ICON,
  intentQueue,
  intentSentence,
  skillTags,
  unitStatuses,
  type IntentInfo,
} from "../ui/battleInfo";
import {
  Astrolabes,
  Dust,
  Elixirs,
  familyLabel,
  Fragments,
  HeroTags,
  LevelPill,
  Stars,
  UltStars,
} from "../ui/bits";
import { Button } from "../ui/Button";
import { haptic, sfx, sfxStar, type Sound } from "../ui/feedback";
import { FormationSheet } from "../ui/Formation";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { Tip } from "../ui/Tip";
import { KIND_COLOR, SkillIcon } from "../ui/SkillIcon";
import { setCampaignTrack, setExpeditionView } from "./Expedition";
import { LiveHud, PartnerChip } from "./LiveHud";
import { controls, isMine, myTurnNow, spentThisTurn } from "../game/render/viewer";

/** Nome da peça; cada irmão dos Gêmeos pelo nome dele. */
const unitHeroName = (u: Unit) => {
  const twin = twinOf(u);
  return twin ? TWIN_NAME[twin] : HEROES[u.kind as HeroId].name;
};

const heroName = (u: Unit) =>
  u.side === "hero"
    ? unitHeroName(u)
    : u.side === "neutral"
      ? "Bloco de pedra"
      : ENEMIES[u.kind as EnemyKind].name;

/** O bloco de pedra do Escultor não tem retrato: um ícone no lugar. */
function BlockThumb({ className = "" }: { className?: string }) {
  return (
    <div
      className={`grid place-items-center bg-white/[0.06] text-dim ring-1 ring-white/15 ${className}`}
    >
      <Box size={16} />
    </div>
  );
}

/**
 * Sai da luta para a aba de onde ela veio. A luta fica salva para voltar depois, menos se o jogador
 * ainda não fez nada nela: aí é como se não tivesse entrado.
 */
function useLeave() {
  const go = useNav((s) => s.go);
  return (mode: BattleMode) => {
    leaveBattle();
    dropUnplayed();
    goHome(mode, go);
  };
}

/** A tela de onde vem cada modo de luta: o mapa (normal ou Elite), as Nebulosas ou o Evento. */
function goHome(mode: BattleMode, go: ReturnType<typeof useNav.getState>["go"], replace = false) {
  if (mode === "event") return go("event", { replace });
  setExpeditionView(mode === "nebula" ? "nebulae" : "campaign");
  if (mode !== "nebula") setCampaignTrack(mode === "elite" ? "elite" : "normal");
  go("expedition", { replace });
}

/** Volta para onde a luta veio. */
const LEAVE_LABEL: Record<BattleMode, string> = {
  stage: "Voltar ao mapa",
  elite: "Voltar à Elite",
  nebula: "Voltar às Nebulosas",
  event: "Voltar ao Evento",
};

export function Battle() {
  const state = useBattle((s) => s.state);
  const outcome = useBattle((s) => s.outcome);
  const online = useBattle((s) => !!s.online);
  const go = useNav((s) => s.go);
  const [help, setHelp] = useState(false);
  const [paused, setPaused] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const coach = useCoachStep(state);

  // Sem luta carregada (recarregou a página na tela de batalha): volta ao mapa.
  useEffect(() => {
    if (!state && !outcome && !useBattle.getState().online) goHome(battleMode(useMeta.getState().save), go, true);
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
    for (const el of [top.current, bottom.current, top.current?.parentElement])
      if (el) observer.observe(el);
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
        <BattleTopBar state={state} onPause={() => setPaused(true)} />
        <IntentStrip state={state} />
        {/* A dica da luta guiada entra no topo, e a câmera reenquadra o tabuleiro abaixo dela. */}
        <AnimatePresence initial={false}>
          {coach && !outcome && (
            <Coach key="coach" step={coach} state={state} />
          )}
        </AnimatePresence>
        {online && <PartnerChip />}
        {!coach && !outcome && state.w >= 9 && <PinchTip />}
      </div>
      <PhaseBanner phase={state.phase} turn={state.turn} />
      <div className="relative flex-1">
        <ViewReset />
      </div>
      <div ref={bottom}>
        <BottomHud state={state} coach={coach} />
      </div>
      <InspectSheet state={state} />
      <PauseSheet
        open={paused}
        onClose={() => setPaused(false)}
        onHelp={() => {
          setPaused(false);
          setHelp(true);
        }}
      />
      <HelpSheet open={help} onClose={() => setHelp(false)} />
      {online && <LiveHud />}
      {/* O resultado vai por prop: na animação de saída (Próximo, Repetir) a loja já está sem ele. */}
      <AnimatePresence>{outcome && <ResultOverlay outcome={outcome} />}</AnimatePresence>
    </>
  );
}

// ------------------------------------------------------------------ primeira luta guiada

type CoachStep =
  | "move"
  | "skill"
  | "target"
  | "confirm"
  | "stripes"
  | "end"
  | "enemy"
  | "free";

/** Em que passo da primeira luta o jogador está (só no estágio 1-1, até concluir o tutorial). */
function useCoachStep(state: BattleState | null): CoachStep | null {
  const guided = useMeta(
    (s) =>
      s.save.tutorial.intro &&
      !s.save.tutorial.battle &&
      s.save.stage?.stageIndex === 0,
  );
  const mode = useBattle((s) => s.mode);
  const moved = useBattle((s) => s.undo.length > 0);
  const online = useBattle((s) => !!s.online);
  if (!guided || !state || online) return null;
  if (state.phase === "enemy") return state.turn === 1 ? "enemy" : null;
  if (state.phase !== "player") return null;
  const team = heroes(state);
  const acted = team.filter((h) => h.acted).length;
  if (state.turn >= 2)
    return state.turn === 2 && acted === 0 && mode === "idle" ? "free" : null;
  if (acted === team.length) return "end";
  if (mode === "confirm") return "confirm";
  if (mode === "target") return "target";
  if (acted === 0) return moved ? "skill" : "move";
  return acted === 1 ? "stripes" : null;
}

const COACH: Record<CoachStep, { title: string; text: (hero: string) => string }> = {
  move: { title: "Andar", text: (h) => `Arraste ${h} até uma casa azul.` },
  skill: { title: "Agir", text: () => "Toque na habilidade: a prévia já aparece no melhor alvo." },
  target: { title: "Mirar", text: () => "Toque numa casa dourada para ver a prévia." },
  confirm: { title: "Usar", text: () => "Confira a prévia e toque de novo para usar. Outra casa dourada troca o alvo." },
  stripes: { title: "Perigo", text: () => "Casas listradas: onde o Eclipse vai bater. Fique fora delas." },
  end: { title: "Encerrar", text: () => "Todos agiram. Encerre o turno." },
  enemy: { title: "Vez do Eclipse", text: () => "Os inimigos atacam na ordem dos números." },
  free: { title: "É com você", text: () => "Vença na meta de turnos e sem perder ninguém para levar 3 estrelas." },
};

function Coach({ step, state }: { step: CoachStep; state: BattleState }) {
  const selectedId = useBattle((s) => s.selectedId);
  const hero = state.units.find(
    (u) => u.id === selectedId && isMine(u),
  );
  const info = COACH[step];

  // A luta guiada termina no 3º turno ou no fim da luta.
  useEffect(() => {
    if (state.turn >= 3 || state.phase === "won" || state.phase === "lost")
      completeTutorial("battle");
  }, [state.turn, state.phase]);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="interactive overflow-hidden px-3"
    >
      <div className="tip mt-2 flex h-[60px] items-center gap-2.5 rounded-[16px] pr-2 pl-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold text-[11px] font-extrabold text-ink-950">
          !
        </span>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={step}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="min-w-0 flex-1"
          >
            <span className="label block !text-[9px] !text-gold">
              Primeira luta · {info.title}
            </span>
            <span className="line-clamp-2 block text-[12px] leading-snug text-star">
              {info.text(hero ? HEROES[hero.kind as HeroId].name : "O herói")}
            </span>
          </motion.span>
        </AnimatePresence>
        <button
          type="button"
          onClick={() => completeTutorial("battle")}
          className="shrink-0 px-1.5 py-1 text-[10.5px] font-semibold text-dim underline underline-offset-2"
        >
          Pular
        </button>
      </div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ peças do HUD

/**
 * Toque longo num botão (ficha, descrição da habilidade). O clique que vem junto com ele não vale
 * como toque: `consumed()` diz que foi engolido.
 */
function useLongPress(onLong: () => void, ms = 420) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const origin = useRef({ x: 0, y: 0 });
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      fired.current = false;
      origin.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = setTimeout(() => {
        fired.current = true;
        haptic("select");
        onLong();
      }, ms);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const consumed = () => {
    const was = fired.current;
    fired.current = false;
    return was;
  };
  return { handlers, consumed };
}

/** Botão redondo de ícone do HUD (pausa, desfazer, cancelar). O nome vai só para o leitor de tela. */
function RoundButton({
  label,
  onClick,
  children,
  disabled = false,
  small = false,
  tone = "glass",
  sound = "tap",
}: {
  label: string;
  onClick(): void;
  children: ReactNode;
  disabled?: boolean;
  small?: boolean;
  tone?: "glass" | "violet";
  sound?: Sound | null;
}) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.88 }}
      onClick={() => {
        if (disabled) return;
        haptic("tap");
        if (sound) sfx(sound);
        onClick();
      }}
      className={`grid shrink-0 place-items-center rounded-full text-star/90 transition-opacity disabled:opacity-35 ${small ? "size-9" : "size-11"} ${
        tone === "violet" ? "bg-violet/15 ring-1 ring-violet/45" : "glass"
      }`}
    >
      {children}
    </motion.button>
  );
}

/**
 * Com o tabuleiro aproximado (pinça), volta ao campo inteiro. Some quando não há zoom. Fica no alto do
 * vão, sobre a fileira de trás: embaixo ele cobria a vida dos heróis.
 */
function ViewReset() {
  const zoomed = useBoardView(isZoomed);
  return (
    <AnimatePresence>
      {zoomed && (
        <motion.div
          key="view-reset"
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.7 }}
          className="interactive absolute top-1.5 right-3"
        >
          <RoundButton label="Ver o campo inteiro" small onClick={() => resetBoardView(true)}>
            <Minimize2 size={16} strokeWidth={2.4} />
          </RoundButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Numerozinho branco da ordem do ataque inimigo (o mesmo selo do tabuleiro). */
function OrderBadge({ n, done = false, className = "" }: { n: number; done?: boolean; className?: string }) {
  return (
    <span className={`grid size-[17px] shrink-0 place-items-center rounded-full bg-white text-[10px] leading-none font-extrabold text-[#3a0f1f] shadow ${className}`}>
      {done ? <Check size={10} strokeWidth={3.5} /> : n}
    </span>
  );
}

/** Rostos de quem o ataque acerta, sobrepostos; sem ninguém, uma palavra curta do que ele faz. */
function HitFaces({ info, size = "size-6", light = false }: { info: IntentInfo; size?: string; light?: boolean }) {
  const hit = [...info.heroesHit, ...info.enemiesHit];
  if (hit.length === 0)
    return (
      <span className={`text-[10.5px] font-semibold ${light ? "text-white/80" : "text-faint"}`}>
        {info.intent.kind === "pull"
          ? "puxa"
          : info.intent.kind === "repel"
            ? "empurra"
            : info.intent.kind === "shield"
              ? "sem aliado"
              : info.scattered.length > 0
                ? "espalha"
                : "sem alvo"}
      </span>
    );
  return (
    <span className="flex items-center">
      {hit.slice(0, 3).map((u, i) =>
        u.side === "hero" ? (
          <Portrait key={u.id} heroId={u.kind as HeroId} twin={twinOf(u)} zoom={1.7} className={`${size} rounded-full ring-[1.5px] ring-danger ${i > 0 ? "-ml-1.5" : ""}`} />
        ) : u.side === "neutral" ? (
          <BlockThumb key={u.id} className={`${size} rounded-full ${i > 0 ? "-ml-1.5" : ""}`} />
        ) : (
          <EnemyPortrait key={u.id} kind={u.kind as EnemyKind} className={`${size} rounded-full ring-[1.5px] ring-violet ${i > 0 ? "-ml-1.5" : ""}`} />
        ),
      )}
    </span>
  );
}

/** Barra de vida do painel: número, barra com um traço a cada 5 de HP (como no tabuleiro) e escudo. */
function HpBar({ unit, enemy = false, className = "" }: { unit: Unit; enemy?: boolean; className?: string }) {
  const hp = Math.max(0, unit.hp);
  const pct = unit.maxHp > 0 ? Math.min(1, hp / unit.maxHp) : 0;
  const fill = enemy
    ? "linear-gradient(90deg,#e8445f,#ff9db0)"
    : pct <= 0.34
      ? "linear-gradient(90deg,#ff6b6b,#ffb48a)"
      : "linear-gradient(90deg,#3fcfa6,#8ff5d6)";
  const ticks = Math.max(0, Math.floor((unit.maxHp - 1) / 5));
  return (
    <div
      className={`flex items-center gap-1.5 ${className}`}
      role="img"
      aria-label={`${hp} de ${unit.maxHp} de vida${unit.shield > 0 ? `, ${unit.shield} de escudo` : ""}`}
    >
      <span className="min-w-[18px] text-[14px] leading-none font-extrabold tabular-nums">{hp}</span>
      <div className="relative h-[7px] min-w-0 flex-1 overflow-hidden rounded-full bg-black/60 ring-1 ring-white/10">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct * 100}%`, background: fill }} />
        {Array.from({ length: ticks }, (_, i) => (
          <span key={i} className="absolute inset-y-0 w-[1.5px] bg-ink-950/70" style={{ left: `${(((i + 1) * 5) / unit.maxHp) * 100}%` }} />
        ))}
      </div>
      {unit.shield > 0 && <span className="text-[12px] leading-none font-extrabold text-cyan tabular-nums">◆{unit.shield}</span>}
    </div>
  );
}

/** Um número com ícone (ataque, movimento, estados): o lugar das frases do painel antigo. */
function StatChip({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className={`inline-flex h-[21px] shrink-0 items-center gap-1 rounded-[7px] bg-white/[0.06] px-1.5 text-[11.5px] leading-none font-bold text-star/90 tabular-nums ring-1 ring-white/[0.07] ${className}`}
    >
      {children}
    </span>
  );
}

/** Ataque, passos que restam e os estados da peça, em ícones. */
function UnitChips({ unit }: { unit: Unit }) {
  const total = Math.max(unit.move, unit.mp);
  return (
    <div className="flex min-w-0 items-center gap-1 overflow-hidden">
      <StatChip label={`Ataque ${unit.atk}`}>
        <Swords size={11} className="text-gold" strokeWidth={2.4} />
        {unit.atk}
      </StatChip>
      {unit.side === "hero" && total > 0 && (
        <StatChip label={`${unit.mp} de ${total} de movimento`}>
          <Footprints size={11} className="text-cyan" strokeWidth={2.4} />
          <span className="flex gap-[2px]">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={`h-[6px] w-[5px] rounded-full ${i < unit.mp ? "bg-move shadow-[0_0_5px_rgba(106,213,255,0.7)]" : "bg-white/15"}`} />
            ))}
          </span>
        </StatChip>
      )}
      {unit.immovable && (
        <StatChip label="Não se move">
          <Anchor size={11} className="text-dim" />
        </StatChip>
      )}
      {unitStatuses(unit).map((st) => (
        <StatChip key={st.key} label={`${st.label}${st.turns ? `, ${st.turns} rodadas` : ""}`} className={st.key === "poison" ? "!text-[#9cf26b]" : "!text-gold-soft"}>
          {st.icon}
          {st.turns ? <span className="text-[10px]">{st.turns}</span> : null}
        </StatChip>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ barra de cima

/** Acima disto os losangos da meta não cabem ao lado do turno: vira "até N" (em tela estreita, acima de 4). */
const GOAL_DOTS_MAX = 6;
const GOAL_DOTS_NARROW = 4;

function TurnGoal({ turn, goal }: { turn: number; goal: number }) {
  const withinGoal = turn <= goal;
  const dots = goal <= GOAL_DOTS_MAX;
  const dotsNarrow = goal <= GOAL_DOTS_NARROW;
  return (
    <span
      className={`flex items-center gap-1.5 ${withinGoal ? "text-gold" : "text-dim opacity-60"}`}
      role="img"
      aria-label={`Meta: vencer até o turno ${goal}${withinGoal ? "" : " (passou)"}`}
    >
      <Hourglass size={12} />
      {dots && (
        <span className={`flex gap-[3px] ${dotsNarrow ? "" : "max-[360px]:hidden"}`}>
          {Array.from({ length: goal }, (_, i) => (
            <span
              key={i}
              className={`h-[7px] w-[7px] rotate-45 rounded-[1.5px] ${i < turn - 1 ? "bg-gold/45" : i === turn - 1 ? "bg-gold shadow-[0_0_6px_#edc56b]" : "bg-star/15"}`}
            />
          ))}
        </span>
      )}
      {!dotsNarrow && (
        <span className={`text-[12px] font-bold whitespace-nowrap tabular-nums ${dots ? "hidden max-[360px]:inline" : ""}`}>até {goal}</span>
      )}
    </span>
  );
}

/**
 * Pausa à esquerda, o turno no meio e o Encerrar no canto oposto, longe das habilidades: o botão
 * que entrega a vez ao Eclipse não fica onde o polegar descansa.
 */
function BattleTopBar({ state, onPause }: { state: BattleState; onPause(): void }) {
  const code = useMeta((s) => battleCode(s.save));
  const online = useBattle((s) => s.online);
  const label = online ? online.title : code;
  return (
    // Em tela estreita (iPhone SE) tudo aperta um pouco, para a meta de turnos caber ao lado do turno.
    <header className="safe-top flex items-center gap-2 px-3 max-[360px]:gap-1.5 max-[360px]:px-2">
      <RoundButton label="Pausa" onClick={onPause}>
        <Pause size={17} fill="currentColor" strokeWidth={0} />
      </RoundButton>
      <div className="glass flex h-11 min-w-0 items-center gap-2.5 rounded-full px-3.5 max-[360px]:gap-1.5 max-[360px]:px-2.5">
        {label && <span className="shrink-0 text-[10.5px] font-bold whitespace-nowrap text-faint tabular-nums max-[360px]:hidden">{label}</span>}
        <span className="display shrink-0 text-[18px] leading-none whitespace-nowrap text-star max-[360px]:text-[16px]">
          {online?.turnWord ?? "Turno"} {state.turn}
        </span>
        <TurnGoal turn={state.turn} goal={state.turnGoal} />
      </div>
      <div className="flex-1" />
      {online && !online.pve ? <OnlineEndButton /> : <EndTurnButton state={state} />}
    </header>
  );
}

const CONFIRM_MS = 2800;

/**
 * Encerrar o turno. Com herói ainda pronto, o primeiro toque só pede confirmação (o botão fica
 * vermelho e uma barrinha corre); o segundo encerra. Com todos tendo agido, um toque basta.
 */
function EndTurnButton({ state }: { state: BattleState }) {
  const busy = useBattle((s) => s.busy);
  const playerTurn = state.phase === "player";
  const ready = heroes(state).filter((h) => !h.acted).length;
  const allDone = playerTurn && ready === 0;
  const [arming, setArming] = useState(false);
  useEffect(() => {
    if (!arming) return;
    const id = setTimeout(() => setArming(false), CONFIRM_MS);
    return () => clearTimeout(id);
  }, [arming]);
  useEffect(() => setArming(false), [state.turn, state.phase, ready]);
  const off = !playerTurn || busy;
  return (
    <motion.button
      type="button"
      layout
      transition={{ type: "spring", stiffness: 600, damping: 38 }}
      whileTap={off ? undefined : { scale: 0.93 }}
      disabled={off}
      onClick={() => {
        if (off) return;
        if (allDone || arming) {
          setArming(false);
          haptic("select");
          sfx("confirm");
          endTurn();
          return;
        }
        haptic("tap");
        sfx("select");
        setArming(true);
      }}
      aria-label={arming ? "Confirmar encerrar turno" : "Encerrar turno"}
      className={`relative flex h-11 shrink-0 items-center gap-1.5 overflow-hidden rounded-full pr-3 pl-3 text-[13px] font-extrabold whitespace-nowrap disabled:opacity-40 max-[360px]:pr-2.5 max-[360px]:pl-2.5 ${
        arming
          ? "bg-danger text-white shadow-[0_8px_22px_-6px_rgba(255,95,120,0.6)]"
          : allDone
            ? "btn-gold"
            : "glass text-star"
      }`}
    >
      {arming ? (
        <>
          <Check size={16} strokeWidth={3} />
          Confirmar
          <motion.span
            className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-white/75"
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: CONFIRM_MS / 1000, ease: "linear" }}
          />
        </>
      ) : (
        <>
          <Hourglass size={15} className={`max-[360px]:hidden ${allDone ? "" : "text-gold"}`} />
          Encerrar
          {playerTurn && ready > 0 && (
            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-white/12 px-1 text-[10.5px] text-gold tabular-nums" aria-hidden="true">
              {ready}
            </span>
          )}
        </>
      )}
    </motion.button>
  );
}

/** O encerrar da luta online: Concluir / Passar no Duelo, Pronto no cooperativo. */
function OnlineEndButton() {
  const busy = useBattle((s) => s.busy);
  const end = useBattle((s) => s.online?.end ?? null);
  if (!end) return null;
  const off = !end.enabled || busy;
  return (
    <motion.button
      type="button"
      layout
      transition={{ type: "spring", stiffness: 600, damping: 38 }}
      whileTap={off ? undefined : { scale: 0.93 }}
      disabled={off}
      onClick={() => {
        if (off) return;
        haptic("select");
        sfx("confirm");
        endTurn();
      }}
      className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-extrabold whitespace-nowrap disabled:opacity-40 ${end.gold ? "btn-gold" : "glass text-star"}`}
    >
      <Hourglass size={15} className={end.gold ? "" : "text-gold"} />
      {end.label}
    </motion.button>
  );
}

/**
 * A fila dos ataques inimigos, na ordem em que acontecem no fim do turno: quem ataca, como, quanto e
 * em quem. Na vez do Eclipse, acende o ataque acontecendo agora. Tocar mostra o inimigo no painel.
 */
function IntentStrip({ state }: { state: BattleState }) {
  const queue = intentQueue(state);
  const selectedId = useBattle((s) => s.selectedId);
  return (
    <div
      className="interactive no-scrollbar mt-2 flex h-9 gap-1.5 overflow-x-auto px-3 short:mt-1.5"
      role="list"
      aria-label="Ataques do Eclipse no fim do turno"
    >
      {queue.map((info) => (
        <IntentChip key={info.unit.id} info={info} selected={selectedId === info.unit.id} />
      ))}
    </div>
  );
}

function IntentChip({ info, selected }: { info: IntentInfo; selected: boolean }) {
  const Icon = INTENT_ICON[info.intent.kind];
  return (
    <motion.button
      type="button"
      role="listitem"
      whileTap={{ scale: 0.94 }}
      onClick={() => {
        // Com zoom, a vista vai até o inimigo e as casas que ele vai acertar.
        const state = useBattle.getState().state;
        if (!selected && state) boardBridge.focus?.([...cells(info.unit), ...intentCells(state, info.intent)]);
        if (selected) focusReady();
        else select(info.unit.id);
      }}
      animate={{ scale: info.current ? 1.06 : 1, opacity: info.done ? 0.4 : 1 }}
      className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full py-1 pr-2 pl-1 text-[12px] font-extrabold ${
        info.current ? "bg-danger text-white" : selected ? "bg-danger/25 ring-1 ring-danger" : "glass"
      }`}
      aria-label={`Ataque ${info.order}: ${heroName(info.unit)}, ${intentSentence(info, heroName)}`}
    >
      <span className="relative">
        <EnemyPortrait kind={info.unit.kind as EnemyKind} className="size-7 rounded-full" />
        <OrderBadge n={info.order} done={info.done} className="absolute -top-1 -left-1 !size-[15px] !text-[9px]" />
      </span>
      <Icon size={12} strokeWidth={2.4} className={info.current ? "text-white" : "text-danger"} />
      {threatens(info.intent.kind) && <span className="tabular-nums">{info.damage}</span>}
      <ChevronRight size={12} className={info.current ? "text-white/70" : "text-faint"} />
      <HitFaces info={info} light={info.current} />
    </motion.button>
  );
}

/** Aviso rápido de quem joga agora: só o título, sem instrução (o jogador já sabe o que fazer). */
function PhaseBanner({ phase, turn }: { phase: BattleState["phase"]; turn: number }) {
  const [shown, setShown] = useState<{ title: string; enemy: boolean } | null>(null);
  // Na vez do Eclipse em 2× ou 3×, o aviso também sai mais cedo (os ataques começam antes).
  const speed = useMeta((s) => s.save.settings.battleSpeed);
  useEffect(() => {
    if (phase !== "player" && phase !== "enemy") return setShown(null);
    setShown(
      phase === "enemy"
        ? { title: "Vez do Eclipse", enemy: true }
        : { title: turn === 1 ? "Que comece a luta" : `Turno ${turn}`, enemy: false },
    );
    // O aviso do inimigo sai antes: o primeiro ataque dele começa logo depois (`runEnemyPhase`).
    const id = setTimeout(() => setShown(null), phase === "enemy" ? 560 / speed : 950);
    return () => clearTimeout(id);
  }, [phase, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.title + turn}
          initial={{ opacity: 0, scaleX: 0.6 }}
          animate={{ opacity: 1, scaleX: 1 }}
          exit={{ opacity: 0, scaleX: 1.05 }}
          transition={{ duration: 0.24 }}
          className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex flex-col items-center"
        >
          <div
            className={`relative w-full py-4 text-center ${shown.enemy ? "bg-gradient-to-r from-transparent via-[#3a0f1f]/90 to-transparent" : "bg-gradient-to-r from-transparent via-ink-950/90 to-transparent"}`}
          >
            <span className={`absolute inset-x-[12%] top-0 h-px bg-gradient-to-r from-transparent ${shown.enemy ? "via-danger/80" : "via-gold/80"} to-transparent`} />
            <span className={`absolute inset-x-[12%] bottom-0 h-px bg-gradient-to-r from-transparent ${shown.enemy ? "via-danger/80" : "via-gold/80"} to-transparent`} />
            <span className={`display text-[32px] leading-none tracking-[0.06em] uppercase ${shown.enemy ? "text-[#ff9db0]" : "gold-text"}`}>{shown.title}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ------------------------------------------------------------------ HUD inferior

function BottomHud({ state, coach }: { state: BattleState; coach: CoachStep | null }) {
  const selectedId = useBattle((s) => s.selectedId);
  // Os Gêmeos são duas peças e um cartão só: o de Pólux fica de fora.
  const team = state.units.filter((u) => isMine(u) && !u.id.endsWith(":polux"));
  // No Duelo, a vez é do duelo (a fase da luta fica sempre "player") e quem já ativou nesta vez
  // aparece como quem já agiu.
  const playerTurn = myTurnNow(state.phase === "player");
  const selected = selectedId ? state.units.find((u) => u.id === selectedId && u.hp > 0) : undefined;

  return (
    <div className="interactive safe-bottom space-y-2 px-3 short:space-y-1.5">
      <ActionDock state={state} selected={selected} coach={coach} />
      <div className="grid grid-cols-4 gap-1.5">
        {team.map((u) => (
          <HeroChip
            key={u.id}
            unit={spentThisTurn(u) && !u.acted ? { ...u, acted: true } : u}
            selected={u.id === selectedId || (!!u.twin && u.twin === selectedId)}
            playerTurn={playerTurn}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * O painel de ação, de altura fixa (o tabuleiro não pula). Herói: quem é, a vida em barra, os
 * números em ícones e as habilidades grandes à direita, onde o polegar alcança. Inimigo: o ataque
 * dele. Vez do Eclipse: o ataque em curso. Todos agiram: o Encerrar grande.
 */
function ActionDock({ state, selected, coach }: { state: BattleState; selected: Unit | undefined; coach: CoachStep | null }) {
  const online = useBattle((s) => s.online);
  const playerTurn = state.phase === "player";
  const ready = heroes(state).filter((h) => !h.acted).length;
  const [peek, setPeek] = useState<SkillSlot | null>(null);

  // A descrição do toque longo some quando o dedo sai da tela, onde quer que ele esteja.
  useEffect(() => {
    if (!peek) return;
    const close = () => setPeek(null);
    window.addEventListener("pointerup", close);
    window.addEventListener("pointercancel", close);
    return () => {
      window.removeEventListener("pointerup", close);
      window.removeEventListener("pointercancel", close);
    };
  }, [peek]);

  let key: string;
  let body: ReactNode;
  if (state.phase === "enemy") {
    key = "enemy-turn";
    body = <EnemyTurnDock state={state} />;
  } else if (selected?.side === "enemy") {
    key = `e:${selected.id}`;
    body = <EnemyDock state={state} unit={selected} />;
  } else if (selected?.side === "neutral") {
    key = `n:${selected.id}`;
    body = <BlockDock unit={selected} />;
  } else if (selected) {
    key = `h:${selected.id}`;
    body = <HeroDock state={state} unit={selected} coach={coach} onPeek={setPeek} />;
  } else {
    const allDone = online && !online.pve ? !!online.end?.gold : playerTurn && ready === 0;
    key = allDone ? "done" : `none:${online?.idle ?? ""}`;
    body = <IdleDock allDone={allDone} />;
  }
  const peekUnit = peek && selected && controls(selected) ? selected : null;

  return (
    <div className="relative">
      <AnimatePresence>{peekUnit && peek && <SkillPeek key={peek} unit={peekUnit} slot={peek} />}</AnimatePresence>
      {selected && controls(selected) && !peek && <StepHint unit={selected} />}
      <div className="dock relative h-[94px] overflow-hidden rounded-[22px] short:h-[84px]">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={key}
            className="absolute inset-0"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {body}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Sem ninguém na mão: com todos tendo agido, o Encerrar grande; senão, o convite curto. */
function IdleDock({ allDone }: { allDone: boolean }) {
  const busy = useBattle((s) => s.busy);
  const undoCount = useBattle((s) => s.undo.length);
  const online = useBattle((s) => s.online);
  if (allDone && online?.end && !online.pve)
    return (
      <div className="flex h-full items-center gap-2.5 px-2.5">
        {undoCount > 0 && online.undo && (
          <RoundButton label="Desfazer" onClick={undoMove} disabled={busy}>
            <Undo2 size={18} />
          </RoundButton>
        )}
        <Button variant="gold" sound="confirm" disabled={busy || !online.end.enabled} onClick={endTurn} className="sheen h-[64px] flex-1 !rounded-[18px] text-[18px] short:h-[58px]">
          <Hourglass size={19} /> {online.end.label}
        </Button>
      </div>
    );
  if (online && !online.pve)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[13px] font-semibold text-dim">
        <Pointer size={15} className="text-gold" /> {online.idle}
      </div>
    );
  if (allDone)
    return (
      <div className="flex h-full items-center gap-2.5 px-2.5">
        {undoCount > 0 && (
          <RoundButton label="Desfazer movimento" onClick={undoMove} disabled={busy}>
            <Undo2 size={18} />
          </RoundButton>
        )}
        <Button
          variant="gold"
          sound="confirm"
          disabled={busy}
          onClick={endTurn}
          className="sheen h-[64px] flex-1 !rounded-[18px] text-[18px] short:h-[58px]"
          aria-label="Todos agiram: encerrar turno"
        >
          <Hourglass size={19} /> Encerrar turno
        </Button>
      </div>
    );
  return (
    <div className="flex h-full items-center justify-center gap-2 text-[13px] font-semibold text-dim">
      <Pointer size={15} className="text-gold" /> Escolha um herói
    </div>
  );
}

function HeroDock({
  state,
  unit,
  coach,
  onPeek,
}: {
  state: BattleState;
  unit: Unit;
  coach: CoachStep | null;
  onPeek(slot: SkillSlot): void;
}) {
  const busy = useBattle((s) => s.busy);
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const undoCount = useBattle((s) => s.undo.length);
  const def = HEROES[unit.kind as HeroId];
  // No online, a vez é de quem comanda a peça (o herói do rival, ou um já ativado, só se olha).
  const playerTurn = state.phase === "player" && controls(unit);
  const armed = mode !== "idle" ? slot : null;
  const steps = armed ? (skillLogic(unit, armed)?.steps ?? 1) : 1;
  const goat = (unit.form ?? "cabra") === "cabra";

  return (
    <div className="flex h-full items-center gap-2.5 pr-3 pl-3.5">
      <HeroInfo unit={unit} />
      {/* Ações de apoio, pequenas e à parte: desfazer o passo, trocar de forma ou desistir da mira. */}
      <div className="flex flex-col gap-1.5">
        {armed ? (
          <RoundButton label="Cancelar" onClick={cancelSkill} small sound="back">
            <X size={16} />
          </RoundButton>
        ) : (
          <>
            {undoCount > 0 && playerTurn && (
              <RoundButton label="Desfazer movimento" onClick={undoMove} disabled={busy} small>
                <Undo2 size={16} />
              </RoundButton>
            )}
            {unit.kind === "capricornio" && (
              <RoundButton
                label={goat ? "Virar Peixe (Místico)" : "Virar Cabra (Guardião)"}
                onClick={transformSelected}
                disabled={!playerTurn || busy || !canTransform(state, unit.id)}
                small
                tone="violet"
                sound={null}
              >
                <Repeat size={15} />
              </RoundButton>
            )}
          </>
        )}
      </div>
      <SkillSlotButton
        unit={unit}
        slot="skill"
        enabled={playerTurn && canUse(state, unit.id, "skill")}
        armed={armed === "skill"}
        confirming={mode === "confirm"}
        step={armed === "skill" && steps > 1 ? `${picks.length + 1}/${steps}` : null}
        pulse={coach === "skill" || (coach === "confirm" && armed === "skill")}
        onPeek={onPeek}
      />
      {def.ult && (
        <SkillSlotButton
          unit={unit}
          slot="ult"
          enabled={playerTurn && canUse(state, unit.id, "ult")}
          armed={armed === "ult"}
          confirming={mode === "confirm"}
          step={armed === "ult" && steps > 1 ? `${picks.length + 1}/${steps}` : null}
          pulse={coach === "confirm" && armed === "ult"}
          onPeek={onPeek}
        />
      )}
    </div>
  );
}

/** Nome (que abre a ficha), vida e os números do herói. */
function HeroInfo({ unit }: { unit: Unit }) {
  const def = HEROES[unit.kind as HeroId];
  const name = unitHeroName(unit);
  // O nome vem antes de tudo: nomes compridos descem um pouco a letra em vez de virar "Capricór…".
  const nameSize = name.length <= 11 ? "text-[17px]" : name.length <= 15 ? "text-[15px]" : "text-[13px]";
  return (
    <div className="min-w-0 flex-1">
      <button type="button" onClick={() => inspect(unit.id)} aria-label={`Detalhes de ${name}`} className="flex max-w-full items-center gap-1.5 py-0.5 text-left">
        <span className={`display truncate leading-none ${nameSize}`}>{name}</span>
        <Stars rarity={def.rarity} size={7} compact className="shrink-0" />
        <Info size={13} className="shrink-0 text-faint" />
      </button>
      <HpBar unit={unit} className="mt-1.5" />
      <div className="mt-2 short:mt-1.5">
        <UnitChips unit={unit} />
      </div>
    </div>
  );
}

/** "Coice / Redemoinho" do Capricórnio: só o nome da forma de agora. */
function formName(name: string, unit: Unit): string {
  const [goat, fish] = name.split(" / ");
  if (!fish) return name;
  return unit.form === "peixe" ? fish : goat!;
}

/**
 * Arrastar a partir do ícone da habilidade: arma e já sai mirando a partir do herói; soltar no
 * tabuleiro dispara, soltar de volta no HUD desiste. Um toque simples só arma.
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

/** "falta 1" / "faltam 3": quanto falta para a ultimate encher. */
const faltam = (n: number) => (n === 1 ? "falta 1" : `faltam ${n}`);

/** Anel da carga da ultimate em volta do ícone: um gomo por ponto, aceso até onde já carregou. */
function UltRing({ charge, cost }: { charge: number; cost: number }) {
  const R = 34;
  const C = 2 * Math.PI * R;
  const step = C / cost;
  const gap = cost > 1 ? 6 : 0;
  return (
    <svg className="pointer-events-none absolute -inset-[7px] size-[calc(100%+14px)] -rotate-90" viewBox="0 0 76 76" aria-hidden="true">
      {Array.from({ length: cost }, (_, i) => {
        const lit = i < charge;
        return (
          <circle
            key={i}
            cx="38"
            cy="38"
            r={R}
            fill="none"
            stroke={lit ? "#edc56b" : "rgba(255,255,255,0.16)"}
            strokeWidth={lit ? 4 : 3}
            strokeDasharray={`${step - gap} ${C - step + gap}`}
            strokeDashoffset={-(i * step + gap / 2)}
            style={lit ? { filter: "drop-shadow(0 0 3px rgba(237,197,107,0.8))" } : undefined}
          />
        );
      })}
    </svg>
  );
}

/**
 * Um ícone de habilidade. Tocar arma e a prévia já aparece no melhor alvo; com a prévia na tela, o
 * ícone ganha a faixa "USAR" e o toque seguinte usa. Toque longo: o que a habilidade faz.
 */
function SkillSlotButton({
  unit,
  slot,
  enabled,
  armed,
  confirming,
  step,
  pulse,
  onPeek,
}: {
  unit: Unit;
  slot: SkillSlot;
  enabled: boolean;
  armed: boolean;
  confirming: boolean;
  step: string | null;
  pulse: boolean;
  onPeek(slot: SkillSlot): void;
}) {
  const busy = useBattle((s) => s.busy);
  const def = HEROES[unit.kind as HeroId];
  const ult = slot === "ult";
  const ability = ult ? def.ult! : def.skill;
  const charged = !ult || unit.ult >= unit.ultCost;
  const color = KIND_COLOR[slot];
  const live = enabled || armed;
  const press = useLongPress(() => onPeek(slot));
  const ready = armed && confirming;
  const left = ult ? Math.max(0, unit.ultCost - unit.ult) : 0;
  const status = unit.acted ? "já agiu" : !charged ? `carga ${unit.ult} de ${unit.ultCost}, ${faltam(left)}` : !enabled ? "sem alvo" : "";
  return (
    <motion.button
      type="button"
      whileTap={live ? { scale: 0.92 } : undefined}
      animate={{ scale: armed ? 1.08 : 1, y: armed ? -3 : 0 }}
      transition={{ type: "spring", stiffness: 600, damping: 28 }}
      aria-disabled={!live}
      {...press.handlers}
      onPointerDown={(e) => {
        press.handlers.onPointerDown(e);
        if (enabled && !busy) dragFromButton(e, slot);
      }}
      onClick={() => {
        if (press.consumed()) return;
        if (armed) {
          if (!confirming) {
            // Mira de vários passos ainda no meio: tocar de novo desiste.
            haptic("tap");
            sfx("back");
            return cancelSkill();
          }
          if (previewSeen()) confirmSkill();
          return;
        }
        if (!enabled) {
          haptic("tap");
          return;
        }
        haptic("tap");
        beginSkill(slot);
      }}
      className={`relative size-[62px] shrink-0 touch-none rounded-[18px] short:size-[56px] ${pulse ? "pulse-ring" : ""}`}
      aria-label={`${ult ? "Ultimate" : "Habilidade"}: ${formName(ability.name, unit)}${ready ? " (toque para usar)" : armed ? " (mirando)" : status ? ` (${status})` : ""}`}
    >
      {/* Moldura: ciano na habilidade, ouro na ultimate; armada, ouro aceso. */}
      <span
        className="pointer-events-none absolute -inset-[2px] rounded-[20px] transition-[background,box-shadow] duration-200"
        style={{
          background: armed
            ? "linear-gradient(160deg,#fff6d8,#edc56b 45%,#b98a35)"
            : live
              ? `linear-gradient(160deg, ${color}, ${color}55 60%, ${color}aa)`
              : "rgba(255,255,255,0.09)",
          boxShadow: armed ? "0 0 24px rgba(237,197,107,0.75)" : live ? `0 8px 18px -8px ${color}99` : "none",
        }}
      />
      <SkillIcon heroId={unit.kind as HeroId} kind={slot} dim={!live} className="absolute inset-0 size-full rounded-[16px]" />
      <span className="pointer-events-none absolute inset-0 rounded-[16px] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-12px_16px_-10px_rgba(0,0,0,0.75)]" />
      {/* Carga da ultimate: um gomo do anel por ponto, o número no meio e quanto falta embaixo. */}
      {ult && !charged && (
        <>
          <UltRing charge={unit.ult} cost={unit.ultCost} />
          {!unit.acted && (
            <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-[16px] bg-ink-950/45">
              <span className="text-[21px] leading-none font-extrabold text-gold-soft tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] short:text-[19px]">
                {unit.ult}
                <span className="text-[13px] text-star/70">/{unit.ultCost}</span>
              </span>
            </span>
          )}
          <span className="pointer-events-none absolute inset-x-1 bottom-1 z-[1] rounded-full bg-ink-950/90 py-px text-center text-[9px] font-bold text-gold-soft">
            {faltam(left)}
          </span>
        </>
      )}
      {ult && charged && enabled && !armed && (
        <>
          <span className="sheen pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]" />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-[16px] bg-gradient-to-b from-[#fbe5a8] to-[#d9a94c] pt-[3px] pb-[2px] text-center text-[9.5px] leading-none font-extrabold tracking-[0.12em] text-[#2a1a04]">
            PRONTA
          </span>
        </>
      )}
      <AnimatePresence>
        {ready && (
          <motion.span
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-[16px] bg-gradient-to-b from-[#fbe5a8] to-[#d9a94c] pt-[3px] pb-[2px] text-center text-[10.5px] leading-none font-extrabold tracking-[0.16em] text-[#2a1a04]"
          >
            USAR
          </motion.span>
        )}
      </AnimatePresence>
      {step && (
        <span className="pointer-events-none absolute -top-2 -right-2 rounded-full bg-ink-950 px-1.5 py-0.5 text-[10px] font-extrabold text-gold ring-1 ring-gold/50">{step}</span>
      )}
      {unit.acted && !armed && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-[16px] bg-ink-950/55">
          <Check size={22} strokeWidth={3} className="text-dim" />
        </span>
      )}
      {!unit.acted && charged && !enabled && !armed && (
        <span className="pointer-events-none absolute inset-x-1 bottom-1 rounded-full bg-ink-950/85 py-px text-center text-[9px] font-bold text-dim">sem alvo</span>
      )}
    </motion.button>
  );
}

/** O que a habilidade faz, no toque longo do ícone (some ao soltar). */
function SkillPeek({ unit, slot }: { unit: Unit; slot: SkillSlot }) {
  const def = HEROES[unit.kind as HeroId];
  const ability = slot === "ult" ? def.ult : def.skill;
  if (!ability) return null;
  const tags = skillTags(unit.kind as HeroId, slot, unit);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.14 }}
      className="panel pointer-events-none absolute inset-x-0 bottom-full z-10 mb-2 rounded-[18px] px-3.5 py-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="display text-[18px] leading-tight">{formName(ability.name, unit)}</span>
        <span className="label !text-[9px]" style={{ color: KIND_COLOR[slot] }}>
          {slot === "ult" ? "Ultimate" : "Habilidade"}
        </span>
      </div>
      {tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] font-semibold text-star/90">
              {t}
            </span>
          ))}
        </div>
      )}
      <p className="mt-1.5 text-[12.5px] leading-snug text-dim">{ability.desc}</p>
      {slot === "ult" && unit.ultCost > 0 && (
        <div className="mt-2 rounded-xl bg-gold/8 px-2.5 py-1.5 ring-1 ring-gold/25">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-gold-soft">
              {unit.ult >= unit.ultCost ? "Pronta para usar" : `Carga ${unit.ult} de ${unit.ultCost} · ${faltam(unit.ultCost - unit.ult)}`}
            </span>
            <UltStars charge={unit.ult} cost={unit.ultCost} size={11} />
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-dim">Carrega +1 ao usar a habilidade e +1 a cada golpe que tira HP.</p>
        </div>
      )}
    </motion.div>
  );
}

/**
 * Mira de dois passos (Gêmeos, Câncer, o giro da Cassiopeia): o único caso em que uma linha de texto
 * ajuda, porque o segundo passo não é óbvio. Flutua acima do painel e some ao terminar.
 */
function StepHint({ unit }: { unit: Unit }) {
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const steps = mode === "target" ? (skillLogic(unit, slot)?.steps ?? 1) : 1;
  const text =
    steps < 2 || picks.length === 0
      ? null
      : unit.kind === "cassiopeia" && slot === "ult"
        ? "Toque para onde vai a casa de cima do giro"
        : unit.kind === "gemeos"
          ? "Alvo do outro irmão · toque nele para pular"
          : unit.kind === "cancer"
            ? "Segunda pinça · toque no Câncer para pular"
            : `Alvo ${picks.length + 1} de ${steps}`;
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          key={text}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-full z-10 mb-2 flex justify-center"
        >
          <span className="tip rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-gold-soft">{text}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Carta do herói na bandeja: o rosto em close em cima (quem é, de relance), a vida numa faixa logo
 * abaixo dele e o nome com o HP numa tarja; nada cobre o rosto além da carga da ultimate, num canto.
 * Mostra também se ainda pode agir. Toque escolhe; toque longo, a ficha.
 */
function HeroChip({ unit, selected, playerTurn }: { unit: Unit; selected: boolean; playerTurn: boolean }) {
  const down = unit.hp <= 0;
  const def = HEROES[unit.kind as HeroId];
  const acted = playerTurn && unit.acted && !down;
  const ready = playerTurn && !unit.acted && !down;
  const ultReady = unit.ultCost > 0 && unit.ult >= unit.ultCost;
  const pct = Math.max(0, unit.hp / unit.maxHp);
  const press = useLongPress(() => inspect(unit.id));
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.93 }}
      animate={{ y: selected ? -4 : 0 }}
      disabled={down}
      {...press.handlers}
      onClick={() => {
        if (press.consumed() || selected) return;
        select(unit.id);
      }}
      className={`relative h-[64px] overflow-hidden rounded-2xl p-[1.5px] text-left [--face-y:46%] [--zoom:1.9] short:h-[54px] short:[--zoom:1.75] ${
        selected ? "bg-gradient-to-b from-[#fff3cf] via-gold to-gold-deep shadow-[0_0_18px_rgba(237,197,107,0.5)]" : ultReady ? "holo" : "bg-white/10"
      }`}
      aria-label={`${def.name}, ${unit.hp} de ${unit.maxHp} de HP${acted ? ", já agiu" : ready ? ", pode agir" : ""}${ultReady ? ", ultimate pronta" : ""}`}
    >
      <div className={`flex size-full flex-col overflow-hidden rounded-[14px] bg-ink-950 ${down ? "opacity-35 grayscale" : acted ? "grayscale-[0.85] brightness-[0.6]" : ""}`}>
        <div className="relative min-h-0 flex-1">
          {unit.kind === "gemeos" ? (
            // Uma carta para as duas peças: Castor de um lado, Pólux do outro. Cada metade tem metade da
            // largura, então o close é maior, para o rosto sair do tamanho dos outros.
            <div className="absolute inset-0 flex gap-px [--zoom:2.6] short:[--zoom:2.4]">
              <Portrait heroId="gemeos" twin="castor" zoom="css" className="h-full flex-1" />
              <Portrait heroId="gemeos" twin="polux" zoom="css" className="h-full flex-1" />
            </div>
          ) : (
            <Portrait heroId={unit.kind as HeroId} zoom="css" className="absolute inset-0" />
          )}
          {unit.ultCost > 0 && (
            <UltStars
              charge={unit.ult}
              cost={unit.ultCost}
              size={7}
              className="absolute top-[3px] left-[3px] rounded-full bg-ink-950/70 px-[3px] py-[2px]"
            />
          )}
        </div>
        <div className="h-[3px] shrink-0 bg-black/80">
          <div
            className="h-full transition-[width] duration-500"
            style={{
              width: `${pct * 100}%`,
              background: pct > 0.34 ? "linear-gradient(90deg,#3fcfa6,#8ff5d6)" : "linear-gradient(90deg,#ff6b6b,#ffb48a)",
            }}
          />
        </div>
        <div className="flex h-[14px] shrink-0 items-center gap-1 px-1.5 short:h-[13px]">
          <span className="min-w-0 flex-1 truncate text-[9.5px] leading-none font-bold text-star/85">{def.name}</span>
          <span className="text-[10.5px] leading-none font-extrabold text-star tabular-nums">{Math.max(0, unit.hp)}</span>
        </div>
      </div>
      {ready && !selected && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-gold shadow-[0_0_8px_#edc56b]" aria-hidden="true" />}
      {acted && (
        <span className="absolute top-1 right-1 grid size-[18px] place-items-center rounded-full bg-ink-950/90 ring-1 ring-white/15" aria-hidden="true">
          <Check size={11} strokeWidth={3} className="text-dim" />
        </span>
      )}
      {down && <Skull size={18} className="absolute top-[30%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-dim" aria-hidden="true" />}
    </motion.button>
  );
}

function BlockDock({ unit }: { unit: Unit }) {
  return (
    <div className="flex h-full items-center gap-3 px-3.5">
      <BlockThumb className="size-[52px] shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1">
        <span className="display text-[17px] leading-none">Bloco de pedra</span>
        <HpBar unit={unit} className="mt-2" />
      </div>
    </div>
  );
}

/** O inimigo escolhido: retrato, vida, números e o ataque que ele vai dar. */
function EnemyDock({ state, unit }: { state: BattleState; unit: Unit }) {
  const def = ENEMIES[unit.kind as EnemyKind];
  const info = intentQueue(state).find((i) => i.unit.id === unit.id && !i.done);
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-3">
      <button type="button" aria-label={`Detalhes de ${def.name}`} onClick={() => inspect(unit.id)} className="relative shrink-0">
        <EnemyPortrait kind={unit.kind as EnemyKind} className="size-[58px] rounded-2xl ring-1 ring-danger/50 short:size-[52px]" />
        <LevelPill level={unit.level ?? 1} compact className="absolute -bottom-1 left-1/2 -translate-x-1/2" />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => inspect(unit.id)} aria-label={`Ficha de ${def.name}`} className="flex max-w-full items-center gap-1.5 py-0.5 text-left">
          <span className="display truncate text-[17px] leading-none text-[#ffb3c1]">{def.name}</span>
          <Info size={13} className="shrink-0 text-faint" />
        </button>
        <HpBar unit={unit} enemy className="mt-1.5" />
        <div className="mt-2 short:mt-1.5">
          <UnitChips unit={unit} />
        </div>
      </div>
      {info ? <IntentCard info={info} /> : null}
    </div>
  );
}

/** O ataque de um inimigo em ícones: ordem, tipo (com a direção), dano e em quem cai. */
function IntentCard({ info, live = false }: { info: IntentInfo; live?: boolean }) {
  const Icon = INTENT_ICON[info.intent.kind];
  return (
    <div
      role="img"
      aria-label={`Ataque ${info.order}: ${intentSentence(info, heroName)}`}
      className={`flex h-[66px] w-[86px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl short:h-[60px] ${live ? "bg-danger text-white" : "bg-danger/12 ring-1 ring-danger/40"}`}
    >
      <div className="flex items-center gap-1">
        <OrderBadge n={info.order} />
        <Icon size={15} strokeWidth={2.4} className={live ? "text-white" : "text-danger"} />
        {threatens(info.intent.kind) && <span className="text-[17px] leading-none font-extrabold tabular-nums">{info.damage}</span>}
      </div>
      <HitFaces info={info} light={live} />
    </div>
  );
}

/** A vez do Eclipse: quem ataca agora, o ataque em ícones e quantos já foram. */
function EnemyTurnDock({ state }: { state: BattleState }) {
  const queue = intentQueue(state);
  const current = queue.find((i) => i.current);
  return (
    <div className="flex h-full items-center gap-3 px-3.5">
      {current ? (
        <EnemyPortrait kind={current.unit.kind as EnemyKind} className="size-[54px] shrink-0 rounded-2xl ring-2 ring-danger" />
      ) : (
        <span className="grid size-[54px] shrink-0 place-items-center rounded-2xl bg-danger/10 ring-1 ring-danger/30">
          <span className="size-2.5 animate-pulse rounded-full bg-danger" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="display text-[18px] leading-none text-[#ff9db0]">Vez do Eclipse</div>
        <div className="mt-2.5 flex gap-1" aria-hidden="true">
          {queue.map((i) => (
            <span key={i.unit.id} className={`h-1.5 flex-1 rounded-full ${i.done ? "bg-danger/45" : i.current ? "bg-danger shadow-[0_0_8px_#ff5f78]" : "bg-white/10"}`} />
          ))}
        </div>
      </div>
      {current && <IntentCard info={current} live />}
      <SpeedButton />
    </div>
  );
}

/**
 * A velocidade da vez do Eclipse: 1×, 2× e 3×, um toque passa para a seguinte e fica guardada. Tocar
 * no campo durante a vez do Eclipse apressa só o ataque em curso.
 */
function SpeedButton() {
  const speed = useMeta((s) => s.save.settings.battleSpeed);
  const next = BATTLE_SPEEDS[(BATTLE_SPEEDS.indexOf(speed) + 1) % BATTLE_SPEEDS.length]!;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.88 }}
      onClick={() => {
        haptic("tap");
        sfx("tap");
        setEnemySpeed(next);
      }}
      aria-label={`Velocidade da vez do Eclipse: ${speed}×. Tocar muda para ${next}×`}
      className={`flex h-11 shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[14px] font-extrabold tabular-nums ring-1 ${
        speed > 1 ? "bg-danger/15 text-[#ffc2cd] ring-danger/40" : "well text-dim ring-white/10"
      }`}
    >
      <FastForward size={15} className={speed > 1 ? "fill-current" : ""} />
      {speed}×
    </motion.button>
  );
}

// ------------------------------------------------------------------ ficha, ajuda e resultado

function InspectSheet({ state }: { state: BattleState }) {
  const inspectId = useBattle((s) => s.inspectId);
  const unit = inspectId
    ? state.units.find((u) => u.id === inspectId)
    : undefined;
  const hero = unit?.side === "hero" ? HEROES[unit.kind as HeroId] : null;
  const enemy = unit?.side === "enemy" ? ENEMIES[unit.kind as EnemyKind] : null;
  const block = unit?.side === "neutral";
  const info =
    unit && enemy
      ? intentQueue(state).find((i) => i.unit.id === unit.id && !i.done)
      : undefined;
  const stats = unit
    ? [
        ["HP", `${unit.hp}/${unit.maxHp}`],
        ["Ataque", unit.atk],
        ["Movimento", unit.move],
        ...(unit.armor > 0 ? [["Armadura", unit.armor]] : []),
        ...(unit.shield > 0 ? [["Escudo", unit.shield]] : []),
      ]
    : [];
  return (
    <Sheet open={!!unit} onClose={() => inspect(null)} maxHeight={0.66}>
      {unit && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3">
            {hero ? (
              <Portrait
                heroId={unit.kind as HeroId}
                twin={twinOf(unit)}
                className="size-16 shrink-0 rounded-2xl ring-1 ring-white/15"
              />
            ) : block ? (
              <BlockThumb className="size-16 shrink-0 rounded-2xl" />
            ) : (
              <EnemyPortrait
                kind={unit.kind as EnemyKind}
                className="size-16 shrink-0 rounded-2xl ring-1 ring-danger/40"
              />
            )}
            <div className="min-w-0">
              {hero && (
                <span className="flex items-center gap-1.5">
                  <Stars rarity={hero.rarity} size={10} />
                  <HeroTags heroId={unit.kind as HeroId} size={10} />
                </span>
              )}
              <div
                className={`display text-[24px] leading-tight ${enemy ? "text-[#ffb3c1]" : ""}`}
              >
                {hero ? unitHeroName(unit) : (enemy?.name ?? "Bloco de pedra")}
              </div>
              <div className="text-xs text-dim">
                {block ? "Obra do Escultor" : `Nv ${unit.level ?? 1}`}
                {hero && ` · ${classLabel(hero)} · ${familyLabel(unit.kind as HeroId)} · ${twinOf(unit) ? hero.name : hero.title}`}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {stats.map(([label, value]) => (
              <div
                key={label as string}
                className="well rounded-xl px-2 py-1.5 text-center"
              >
                <div className="text-[15px] font-extrabold tabular-nums">
                  {value}
                </div>
                <div className="label !text-[8.5px]">{label}</div>
              </div>
            ))}
          </div>
          {unitStatuses(unit).map((st) => (
            <div
              key={st.key}
              className="well flex items-baseline gap-2 rounded-xl px-3 py-1.5"
            >
              <span className="font-bold">
                {st.icon} {st.label}
                {st.turns ? ` · ${st.turns} rod.` : ""}
              </span>
              <span className="text-[12.5px] leading-snug text-dim">
                {st.desc}
              </span>
            </div>
          ))}
          {block && (
            <p className="leading-snug text-dim">
              Pedra erguida pelo Escultor. Barra a passagem e os raios, e não
              luta por ninguém.
            </p>
          )}
          {hero && unit.ultCost > 0 && (
            <div className="rounded-xl bg-gold/8 px-3 py-2 ring-1 ring-gold/25">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gold-soft">
                  {unit.ult >= unit.ultCost
                    ? "Ultimate pronta"
                    : `Ultimate: ${unit.ult} de ${unit.ultCost} · ${faltam(unit.ultCost - unit.ult)}`}
                </span>
                <UltStars charge={unit.ult} cost={unit.ultCost} size={12} />
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-dim">
                Carrega +1 ao usar a habilidade e +1 a cada golpe que tira HP.
              </p>
            </div>
          )}
          {hero &&
            (
              [
                ["Habilidade", hero.skill, "skill"],
                ["Passiva", hero.passive, "passive"],
                ["Ultimate", hero.ult, "ult"],
              ] as const
            ).map(([label, ability, kind]) =>
              ability ? (
                <div key={label} className="well flex gap-3 rounded-2xl p-2.5">
                  <SkillIcon
                    heroId={unit.kind as HeroId}
                    kind={kind}
                    className="size-12 shrink-0 rounded-[12px] ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold">{ability.name}</span>
                      <span
                        className="label !text-[9px]"
                        style={{ color: KIND_COLOR[kind] }}
                      >
                        {label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] leading-snug text-dim">
                      {ability.desc}
                    </p>
                  </div>
                </div>
              ) : null,
            )}
          {enemy && (
            <>
              {info && (
                <p className="rounded-2xl bg-danger/12 px-3 py-2 font-semibold text-star ring-1 ring-danger/35">
                  Próximo ({info.order}º): {intentSentence(info, heroName)}
                </p>
              )}
              <p className="leading-snug text-dim">{enemy.desc}</p>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Swatch({
  className = "",
  style,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  children?: ReactNode;
}) {
  return (
    <span
      className={`grid size-8 shrink-0 place-items-center rounded-lg ${className}`}
      style={style}
    >
      {children}
    </span>
  );
}

const STRIPES =
  "repeating-linear-gradient(135deg, rgba(255,120,145,0.85) 0 4px, rgba(255,80,110,0.25) 4px 9px)";

function HelpSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const legend: { swatch: ReactNode; title: string; text: string }[] = [
    {
      swatch: <Swatch className="bg-move/35 ring-2 ring-move" />,
      title: "Casas azuis",
      text: "Para onde o herói selecionado pode andar. Os pontos mostram o caminho.",
    },
    {
      swatch: <Swatch className="bg-gold/30 ring-2 ring-gold" />,
      title: "Casas douradas",
      text: "Alvos válidos da habilidade armada.",
    },
    {
      swatch: (
        <Swatch
          style={{ background: STRIPES }}
          className="ring-2 ring-danger"
        />
      ),
      title: "Casas listradas",
      text: "Onde os inimigos vão atacar quando você encerrar o turno. Saia delas.",
    },
    {
      swatch: (
        <Swatch className="bg-[#3a0f1f]">
          <span className="grid size-4 place-items-center rounded-full bg-white text-[10px] font-extrabold text-[#3a0f1f]">
            1
          </span>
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
      title: "Anel da ultimate",
      text: "Enche +1 por habilidade usada e por dano recebido. Cheio: a ultimate brilha e pode ser usada.",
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
          <h3 className="label mb-2">Seu turno</h3>
          <ol className="space-y-1.5">
            {[
              [
                "Andar",
                "O turno abre com um herói escolhido. Arraste-o (ou toque numa casa azul). Dá para andar em partes e desfazer (↶) antes de agir.",
              ],
              [
                "Agir",
                "Toque na habilidade: a prévia já aparece no melhor alvo. Toque de novo (no ícone ou no alvo) para usar, ou noutra casa dourada para trocar o alvo. Tocar num inimigo ao alcance também mira nele. Segure o ícone para ler o que a habilidade faz.",
              ],
              [
                "Encerrar",
                "Depois de agir, o próximo herói pronto é escolhido sozinho. Quando todos agirem, o Encerrar aparece grande no painel. O do canto de cima pede confirmação se ainda houver herói pronto.",
              ],
            ].map(([title, text], i) => (
              <li key={title} className="well flex gap-2.5 rounded-2xl p-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold text-xs font-extrabold text-ink-950">
                  {i + 1}
                </span>
                <span>
                  <strong className="text-star">{title}.</strong>{" "}
                  <span className="text-dim">{text}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2.5 flex items-start gap-2 px-1 text-[13px] leading-snug text-dim">
            <Minimize2 size={15} className="mt-0.5 shrink-0 text-faint" />
            <span>
              <strong className="text-star">Ver de perto.</strong> Pinça com dois dedos aproxima o tabuleiro; com zoom, arraste o
              campo vazio para mover a vista. O botão no canto volta ao campo inteiro.
            </span>
          </p>
        </section>
        <section>
          <h3 className="label mb-2">Lendo o tabuleiro</h3>
          <ul className="space-y-2">
            {legend.map((item) => (
              <li key={item.title} className="flex items-center gap-3">
                {item.swatch}
                <span className="leading-snug">
                  <strong className="text-star">{item.title}.</strong>{" "}
                  <span className="text-dim">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="label mb-2">Dicas</h3>
          <ul className="list-disc space-y-1 pl-5 text-dim">
            <li>
              O ataque do inimigo é preso à posição dele: empurre, puxe ou gire
              e ele erra.
            </li>
            <li>
              Empurrar contra outra peça ou contra a borda causa 1 de dano de
              colisão. Sem fogo amigo: ninguém fere o próprio lado.
            </li>
            <li>Não há sorte: a prévia é exatamente o que vai acontecer.</li>
            <li>Segure uma peça (ou um rosto do esquadrão) para ver a ficha dela.</li>
          </ul>
        </section>
      </div>
    </Sheet>
  );
}

/** Pausa: continuar, como jogar e sair (a luta fica salva). Sair não fica mais a um toque do polegar. */
function PauseSheet({ open, onClose, onHelp }: { open: boolean; onClose(): void; onHelp(): void }) {
  const mode = useMeta((s) => battleMode(s.save));
  const code = useMeta((s) => battleCode(s.save));
  const online = useBattle((s) => s.online);
  const label = online ? online.title : code;
  const leave = useLeave();
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!open) setSure(false);
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={label ? `Pausa · ${label}` : "Pausa"} maxHeight={0.6}>
      <div className="grid gap-2 pb-1">
        <Button variant="gold" className="h-14 text-[16px]" sound="confirm" onClick={onClose}>
          <Play size={17} fill="currentColor" strokeWidth={0} /> Continuar
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="glass" className="text-[14px]" onClick={onHelp}>
            <CircleHelp size={17} /> Como jogar
          </Button>
          {online ? (
            <Button
              variant="glass"
              className={`text-[14px] ${sure ? "!bg-danger !text-white" : ""}`}
              sound="back"
              onClick={() => {
                if (!sure) return setSure(true);
                onClose();
                online.leave.run();
              }}
            >
              <Flag size={16} /> {sure ? "Confirmar" : online.leave.label}
            </Button>
          ) : (
            <Button
              variant="glass"
              className="text-[14px]"
              sound="back"
              onClick={() => {
                onClose();
                leave(mode);
              }}
            >
              <MapIcon size={16} /> {LEAVE_LABEL[mode]}
            </Button>
          )}
        </div>
        <p className="mt-1 text-center text-[11.5px] text-faint">
          {online ? "A partida segue no servidor: o relógio não para na pausa." : "A luta fica salva para continuar depois."}
        </p>
      </div>
    </Sheet>
  );
}

/** A frase embaixo de "Vitória", por modo (o argumento diz se caiu o chefe do capítulo). */
const WON_LINE: Record<BattleMode, (boss: boolean) => string> = {
  stage: (boss) =>
    boss
      ? "O Eclipse recuou: o capítulo está livre."
      : "O céu se acende um pouco mais.",
  elite: (boss) =>
    boss
      ? "A Sombra se desfez: o capítulo Elite está vencido."
      : "A Distorção cede um pouco mais.",
  nebula: () => "A nebulosa se acalma.",
  event: () => "A estrela respondeu ao chamado.",
};

const LOST_LINE: Record<BattleMode, string> = {
  stage: "O esquadrão caiu.",
  elite: "A Distorção venceu desta vez.",
  nebula: "A nebulosa venceu desta vez.",
  event: "A Prova resistiu.",
};

/** O botão de voltar do resultado. */
const BACK_SHORT: Record<BattleMode, string> = {
  stage: "Mapa",
  elite: "Elite",
  nebula: "Nebulosas",
  event: "Evento",
};

function ResultOverlay({ outcome }: { outcome: BattleReport }) {
  const leave = useLeave();
  /** O menu de formação, aberto pelo "Formação": dá para trocar de time e já lutar dali. */
  const [formation, setFormation] = useState(false);
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const levelTaught = useMeta((s) => s.save.tutorial.level);
  const mode = outcome.mode;
  const nebula = mode === "nebula";
  const won = outcome.won;
  const rules = outcome.rules;
  const next = outcome.next;
  const hasReward =
    outcome.fragments > 0 ||
    outcome.elixirs > 0 ||
    outcome.dust > 0 ||
    outcome.astrolabes > 0;

  // As estrelas acendem uma a uma, cada uma com a sua nota.
  useEffect(() => {
    if (nebula || !won) return;
    const timers = Array.from({ length: outcome.stars }, (_, i) =>
      setTimeout(() => sfxStar(i), 650 + i * 280),
    );
    if (outcome.elixirs > 0)
      timers.push(
        setTimeout(() => sfx("elixir"), 650 + outcome.stars * 280 + 250),
      );
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (ref: FightRef | null) => {
    if (!ref) return;
    haptic("select");
    try {
      loadBattle(startFight(ref));
    } catch {
      // A luta fechou enquanto o resultado estava aberto (o Evento trocou): volta para a tela dela.
      leave(mode);
    }
  };

  return (
    <motion.div
      className="interactive no-scrollbar absolute inset-0 z-40 flex flex-col overflow-y-auto bg-ink-950/80 px-6 py-8 text-center backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* m-auto centraliza quando cabe e deixa rolar desde o topo quando não cabe. */}
      <div className="m-auto flex w-full flex-col items-center">
        {outcome.title && (
          <div className="label !text-[10px]">{outcome.title}</div>
        )}
        <motion.h2
          initial={
            reduced
              ? { opacity: 0 }
              : { scale: 0.7, opacity: 0, filter: "blur(8px)" }
          }
          animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
          transition={{ type: "spring", stiffness: 220, damping: 18 }}
          className={`display mt-1 text-[54px] leading-none ${won ? "gold-text [filter:drop-shadow(0_0_24px_rgba(237,197,107,0.45))]" : "text-[#ff9db0]"}`}
        >
          {won ? "Vitória" : "Derrota"}
        </motion.h2>
        <p className="font-lore mt-1 text-[16px] text-dim italic">
          {won ? WON_LINE[mode](outcome.bossCleared) : LOST_LINE[mode]}
        </p>

        {/* Três estrelas, com o que cada uma pedia. */}
        {rules && (
          <div className="mt-4 w-full max-w-xs">
            <div className="flex items-end justify-center gap-3">
              {[0, 1, 2].map((i) => {
                const lit = i < outcome.stars;
                return (
                  <motion.span
                    key={i}
                    initial={
                      lit && !reduced
                        ? { scale: 0, rotate: -40, opacity: 0 }
                        : { opacity: 0 }
                    }
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    transition={
                      lit
                        ? {
                            delay: 0.65 + i * 0.28,
                            type: "spring",
                            stiffness: 320,
                            damping: 14,
                          }
                        : { delay: 0.3 }
                    }
                    className={i === 1 ? "-translate-y-2" : ""}
                  >
                    <Star
                      size={i === 1 ? 50 : 42}
                      className={
                        lit
                          ? "fill-gold text-gold drop-shadow-[0_0_14px_rgba(237,197,107,0.85)]"
                          : "fill-ink-950/60 text-star/20"
                      }
                    />
                  </motion.span>
                );
              })}
            </div>
            <ul className="mt-2 space-y-0.5 text-[11.5px]">
              {rules.map(({ label, met }, i) => (
                <li
                  key={label}
                  className={`flex items-center justify-center gap-1.5 ${met ? "text-star/85" : "text-faint"}`}
                >
                  {met ? (
                    <Check size={12} className="text-gold" />
                  ) : (
                    <X size={12} />
                  )}{" "}
                  {label}
                  {outcome.newStars.includes(i + 1) && (
                    <span className="font-bold text-gold">nova!</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {won && hasReward && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: rules ? 1.4 : 0.35 }}
              className="panel mt-4 w-full max-w-xs rounded-[22px] px-4 py-3"
            >
              <div className="label !text-[9px]">Recompensa</div>
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[20px] font-bold">
                {outcome.fragments > 0 && (
                  <Fragments value={outcome.fragments} />
                )}
                {outcome.astrolabes > 0 && (
                  <Astrolabes value={outcome.astrolabes} />
                )}
                {outcome.elixirs > 0 && (
                  <Elixirs value={outcome.elixirs} size={18} />
                )}
                {outcome.dust > 0 && <Dust value={outcome.dust} />}
              </div>
              {outcome.milestones.length > 0 && (
                <p className="mt-1 text-xs font-bold text-gold">
                  Marco do Evento: {outcome.milestones.join(" · ")}
                </p>
              )}
              {nebula && (
                <p
                  className={`mt-1 text-xs font-semibold ${outcome.goalMet ? "text-gold" : "text-dim"}`}
                >
                  {outcome.goalMet
                    ? "Meta de turnos cumprida: +50%."
                    : "Fora da meta de turnos: sem bônus."}
                </p>
              )}
              {outcome.unlocked && (
                <p className="mt-1 text-xs font-bold text-violet">
                  Aberto: {outcome.unlocked}
                </p>
              )}
              {outcome.elixirs > 0 && !levelTaught && (
                <p className="mt-1.5 text-[11.5px] leading-snug text-heal">
                  Use os Elixires na ficha do herói, aba Evoluir, para subir de
                  nível.
                </p>
              )}
            </motion.div>
          )}
        {!won && <DefeatAdvice summary={outcome.summary} nebula={nebula} />}
        {outcome.xp.length > 0 && (
          <XpList gains={outcome.xp} delay={rules ? 1.6 : 0.5} />
        )}
        {outcome.summary && outcome.summary.heroes.length > 0 && (
          <SummaryPanel
            summary={outcome.summary}
            delay={won ? (rules ? 1.8 : 0.7) : 0.4}
          />
        )}

        <div className="mt-6 flex w-full max-w-xs shrink-0 flex-col gap-2">
          {won && next ? (
            <Button
              variant="gold"
              className="h-14 text-[17px]"
              sound="confirm"
              onClick={() => play(next)}
            >
              <Swords size={18} /> Próximo: {next.label}
            </Button>
          ) : (
            <Button
              variant="gold"
              className="h-14 text-[17px]"
              sound="confirm"
              onClick={() => play(outcome.again)}
            >
              <RotateCcw size={18} /> {won ? "Lutar de novo" : "Tentar de novo"}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="glass"
              className="text-[13px]"
              onClick={() => leave(mode)}
            >
              <MapIcon size={15} /> {BACK_SHORT[mode]}
            </Button>
            <Button
              variant="glass"
              className="text-[13px]"
              onClick={() => setFormation(true)}
            >
              <Users size={15} /> Formação
            </Button>
          </div>
        </div>
      </div>
      <FormationSheet
        open={formation}
        onClose={() => setFormation(false)}
        title={won && next ? `Próximo: ${next.label}` : outcome.title || undefined}
        fightLabel={won && next ? "Lutar" : won ? "Lutar de novo" : "Tentar de novo"}
        onFight={
          (won && next) || outcome.again
            ? () => {
                setFormation(false);
                play(won && next ? next : outcome.again);
              }
            : undefined
        }
      />
    </motion.div>
  );
}

/**
 * Primeira luta num campo grande: ensina a pinça. Some quando o jogador fecha ou quando ele mesmo
 * aproxima o campo (aprendeu).
 */
function PinchTip() {
  const zoomed = useBoardView(isZoomed);
  useEffect(() => {
    if (zoomed) dismissTip("pinch");
  }, [zoomed]);
  return (
    <Tip id="pinch" className="mx-3 mt-1.5">
      Campo grande: <strong>pince</strong> (ou a roda do mouse) para aproximar e arraste para andar.
    </Tip>
  );
}

/** "o Pulsar", "a Lente": o artigo de cada inimigo, para a frase da derrota. */
const FEMININE_ENEMIES = new Set<string>(["lente", "ana_branca", "labareda", "gigante"]);
const enemyWithArticle = (kind: string) =>
  `${FEMININE_ENEMIES.has(kind) ? "pela" : "pelo"} ${ENEMIES[kind as EnemyKind]?.name ?? kind}`;

/**
 * O que deu errado e o que fazer: quem caiu primeiro (e quando, e por quem), e uma dica pela
 * distância de nível — se o time está atrás, Elixires; se está no nível, posição e formação.
 */
function DefeatAdvice({
  summary,
  nebula,
}: {
  summary: BattleSummary | null;
  nebula: boolean;
}) {
  const fall = summary?.fall;
  const gap = summary?.levelGap ?? 0;
  const cause = fall
    ? `${HEROES[fall.kind as HeroId]?.name ?? fall.kind} caiu primeiro, no turno ${fall.turn}${fall.by ? `, ${enemyWithArticle(fall.by)}` : ""}.`
    : null;
  const levels = Math.round(gap);
  const tip = nebula
    ? "Derrota aqui não custa nada."
    : !summary
      ? "Evolua os heróis com Elixires (ficha → Evoluir) ou troque a formação, e tente de novo."
      : gap > 4
        ? `Os inimigos estão ${levels} níveis acima do time: evolua os heróis com Elixires (ficha → Evoluir) antes de tentar de novo.`
        : gap > 1
          ? `Os inimigos estão ${levels} níveis acima: um ou dois níveis a mais com Elixires já mudam a luta.`
          : "O time tem o nível da luta: fique fora das casas listradas, onde o Eclipse vai bater, ou troque a formação.";
  return (
    <div className="mt-4 max-w-xs text-[13px] leading-snug">
      {cause && (
        <p className="flex items-start justify-center gap-1.5 font-semibold text-[#ff9db0]">
          <Skull size={14} className="mt-[2px] shrink-0" /> {cause}
        </p>
      )}
      <p className={`text-dim ${cause ? "mt-1" : ""}`}>{tip}</p>
    </div>
  );
}

/** Quem fez o quê: dano causado, sofrido e cura de cada herói, com a coroa para quem mais pesou. */
function SummaryPanel({
  summary,
  delay,
}: {
  summary: BattleSummary;
  delay: number;
}) {
  const healing = summary.heroes.some((h) => h.healed > 0);
  const crown = summary.heroes.length > 1 ? summary.mvp : null;
  const cols = healing ? "grid-cols-[1fr_44px_44px_44px]" : "grid-cols-[1fr_48px_48px]";
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="panel mt-3 w-full max-w-xs rounded-[22px] px-3 py-2.5"
      data-testid="battle-summary"
    >
      <div className={`grid ${cols} items-end gap-x-1 px-1 text-[9.5px] font-bold tracking-wide text-faint uppercase`}>
        <span className="label !text-[9px] truncate text-left">Resumo</span>
        <span>Causou</span>
        <span>Sofreu</span>
        {healing && <span>Curou</span>}
      </div>
      <ul className="mt-1.5 space-y-1">
        {summary.heroes.map((h) => {
          const mvp = h.id === crown;
          return (
            <li
              key={h.id}
              className={`grid ${cols} items-center gap-x-1 rounded-[14px] px-1 py-1 ${mvp ? "bg-gold/[0.08] ring-1 ring-gold/25" : ""}`}
            >
              <span className="flex min-w-0 items-center gap-2 text-left">
                <span className="relative shrink-0">
                  <Portrait
                    heroId={h.kind as HeroId}
                    className={`size-8 rounded-[10px] ${h.fell ? "opacity-45 grayscale" : ""}`}
                  />
                  {mvp && (
                    <Crown
                      size={14}
                      aria-label="Destaque da luta"
                      className="absolute -top-2 -left-1.5 -rotate-12 fill-gold text-gold drop-shadow-[0_0_6px_rgba(237,197,107,0.8)]"
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-[12.5px] font-semibold ${mvp ? "text-gold" : "text-star/90"}`}>
                    {HEROES[h.kind as HeroId]?.name ?? h.kind}
                  </span>
                  {(h.kills > 0 || h.fell) && (
                    <span className="block truncate text-[10px] text-faint">
                      {[
                        h.kills > 0 && `${h.kills} ${h.kills === 1 ? "abate" : "abates"}`,
                        h.fell && "caiu",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
              </span>
              <span className="text-[13px] font-bold text-gold-soft tabular-nums">{h.dealt || "–"}</span>
              <span className="text-[13px] font-bold text-[#ff9db0] tabular-nums">{h.taken || "–"}</span>
              {healing && (
                <span className="text-[13px] font-bold text-heal tabular-nums">{h.healed || "–"}</span>
              )}
            </li>
          );
        })}
      </ul>
    </motion.div>
  );
}

/** Experiência de cada herói (pouca: o nível vem dos Elixires), com destaque para quem subiu. */
function XpList({
  gains,
  delay,
}: {
  gains: {
    heroId: HeroId;
    amount: number;
    from: number;
    to: number;
    capped: boolean;
  }[];
  delay: number;
}) {
  const roster = useMeta((s) => s.save.roster);
  return (
    <motion.ul
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay }}
      className="mt-3 flex w-full max-w-xs justify-center gap-2"
    >
      {gains.map((g) => {
        const up = g.to > g.from;
        return (
          <li key={g.heroId} className="flex w-[64px] flex-col items-center">
            <span
              className={`relative rounded-[14px] p-[1.5px] ${up ? "bg-gold" : "bg-white/10"}`}
            >
              <Portrait
                heroId={g.heroId}
                className="size-12 rounded-[12.5px]"
              />
              <LevelPill
                level={g.to}
                ascension={roster[g.heroId]?.ascension}
                compact
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2"
              />
            </span>
            <span
              className={`mt-2 text-[10.5px] font-semibold ${up ? "text-gold" : g.capped ? "text-violet" : "text-dim"}`}
            >
              {up
                ? `Nv ${g.from}→${g.to}`
                : g.to >= MAX_LEVEL
                  ? "máximo"
                  : g.capped
                    ? "no teto"
                    : `+${g.amount} XP`}
            </span>
          </li>
        );
      })}
    </motion.ul>
  );
}
