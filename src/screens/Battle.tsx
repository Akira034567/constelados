import {
  Box,
  Check,
  ChevronLeft,
  CircleHelp,
  Crown,
  Footprints,
  Hourglass,
  Info,
  Map as MapIcon,
  RotateCcw,
  Skull,
  Star,
  Swords,
  Repeat,
  Undo2,
  X,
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
  heroes,
  skillLogic,
  threatens,
  type BattleState,
  type SkillSlot,
  type Unit,
} from "../game/core/battle";
import { ENEMIES, type EnemyKind } from "../game/data/enemies";
import { classLabel, HEROES, type HeroId } from "../game/data/heroes";
import { MAX_LEVEL } from "../game/data/progression";
import { TWIN_NAME, twinOf } from "../game/data/twins";
import { boardBridge, isOverHud } from "../game/render/boardBridge";
import {
  beginSkill,
  cancelAim,
  cancelSkill,
  confirmSkill,
  endAim,
  endTurn,
  inspect,
  leaveBattle,
  loadBattle,
  select,
  startAim,
  transformSelected,
  undoMove,
  updateAim,
  useBattle,
} from "../store/battle";
import {
  battleCode,
  battleMode,
  completeTutorial,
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
  unitStatuses,
  type IntentInfo,
} from "../ui/battleInfo";
import {
  Astrolabes,
  Dust,
  Elixirs,
  Fragments,
  LevelPill,
  Stars,
  UltStars,
} from "../ui/bits";
import { Button, IconButton } from "../ui/Button";
import { haptic, sfx, sfxStar } from "../ui/feedback";
import { EnemyPortrait, Portrait } from "../ui/Portrait";
import { Sheet } from "../ui/Sheet";
import { KIND_COLOR, SkillIcon } from "../ui/SkillIcon";
import { setCampaignTrack, setExpeditionView } from "./Expedition";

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

/** Os estados da peça em texto curto, para a linha de números (veneno em verde). */
function StatusText({ unit }: { unit: Unit }) {
  return (
    <>
      {unitStatuses(unit).map((st) => (
        <span
          key={st.key}
          className={st.key === "poison" ? "text-[#9cf26b]" : "text-gold-soft"}
        >
          {" "}
          · {st.label.toLowerCase()}
          {st.turns ? ` ${st.turns}` : ""}
        </span>
      ))}
    </>
  );
}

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
  const go = useNav((s) => s.go);
  const [help, setHelp] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const coach = useCoachStep(state);

  // Sem luta carregada (recarregou a página na tela de batalha): volta ao mapa.
  useEffect(() => {
    if (!state && !outcome) goHome(battleMode(useMeta.getState().save), go, true);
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
        <BattleTopBar state={state} onHelp={() => setHelp(true)} />
        <IntentStrip state={state} />
        {/* A dica da luta guiada entra no topo, e a câmera reenquadra o tabuleiro abaixo dela. */}
        <AnimatePresence initial={false}>
          {coach && !outcome && (
            <Coach key="coach" step={coach} state={state} />
          )}
        </AnimatePresence>
      </div>
      <PhaseBanner phase={state.phase} turn={state.turn} />
      <div className="flex-1" />
      <div ref={bottom}>
        <BottomHud state={state} coach={coach} />
      </div>
      <InspectSheet state={state} />
      <HelpSheet open={help} onClose={() => setHelp(false)} />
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
  if (!guided || !state) return null;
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

const COACH: Record<
  CoachStep,
  { title: string; text: (hero: string) => string }
> = {
  move: {
    title: "Andar",
    text: (h) =>
      `${h} já está escolhido. Arraste-o até uma casa azul (ou toque numa) para andar.`,
  },
  skill: {
    title: "Agir",
    text: () => "Agora toque no ícone da habilidade, no painel lá embaixo.",
  },
  target: {
    title: "Mirar",
    text: () =>
      "As casas douradas são os alvos. Toque numa para ver a prévia do dano.",
  },
  confirm: {
    title: "Usar",
    text: () =>
      "A prévia mostra exatamente o que vai acontecer. Toque de novo no ícone (ou no alvo) para usar.",
  },
  stripes: {
    title: "Perigo",
    text: () =>
      "Casas listradas: onde os inimigos batem no fim do turno. Tire seus heróis delas. O próximo herói já está escolhido.",
  },
  end: {
    title: "Encerrar",
    text: () =>
      "Todos agiram. Toque em Encerrar: os inimigos atacam na ordem dos números.",
  },
  enemy: {
    title: "Vez do Eclipse",
    text: () =>
      "Cada inimigo ataca na ordem. Depois eles se mexem e mostram o próximo ataque.",
  },
  free: {
    title: "É com você",
    text: () =>
      "Vença dentro da meta de turnos e sem perder ninguém para levar as 3 estrelas.",
  },
};

function Coach({ step, state }: { step: CoachStep; state: BattleState }) {
  const selectedId = useBattle((s) => s.selectedId);
  const hero = state.units.find(
    (u) => u.id === selectedId && u.side === "hero",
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

// ------------------------------------------------------------------ barra de cima

function BattleTopBar({
  state,
  onHelp,
}: {
  state: BattleState;
  onHelp(): void;
}) {
  const mode = useMeta((s) => battleMode(s.save));
  const label = useMeta((s) => battleCode(s.save));
  const leave = useLeave();
  const withinGoal = state.turn <= state.turnGoal;
  return (
    <header className="safe-top flex items-center gap-2 px-3">
      <IconButton aria-label={LEAVE_LABEL[mode]} onClick={() => leave(mode)}>
        <ChevronLeft size={22} />
      </IconButton>
      <div className="glass flex h-12 flex-1 items-center justify-center gap-3 rounded-full px-4">
        {label && (
          <span className="shrink-0 text-[11px] font-bold whitespace-nowrap text-dim tabular-nums">
            {label}
          </span>
        )}
        <span className="display shrink-0 text-[20px] leading-none whitespace-nowrap text-star">
          Turno {state.turn}
        </span>
        <span className="h-5 w-px bg-star/15" />
        <span
          className={`flex min-w-0 items-center gap-1.5 text-[11px] font-bold ${withinGoal ? "text-gold" : "text-dim opacity-60"}`}
          aria-label={`Meta: vencer até o turno ${state.turnGoal}${withinGoal ? "" : " (passou)"}`}
        >
          <Hourglass size={12} />
          <span className="flex gap-[3px]">
            {Array.from({ length: state.turnGoal }, (_, i) => (
              <span
                key={i}
                className={`h-[7px] w-[7px] rotate-45 rounded-[1.5px] ${i < state.turn - 1 ? "bg-gold/45" : i === state.turn - 1 ? "bg-gold shadow-[0_0_6px_#edc56b]" : "bg-star/15"}`}
              />
            ))}
          </span>
        </span>
      </div>
      <IconButton aria-label="Como jogar" onClick={onHelp}>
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
        <span className="label !text-[9.5px] !text-danger/85">
          {enemyTurn ? "O Eclipse ataca" : "Ataques no fim do turno"}
        </span>
        <span className="h-px flex-1 bg-gradient-to-r from-danger/30 to-transparent" />
      </div>
      <div className="interactive no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        {queue.length === 0 && (
          <span className="py-1.5 pl-1 text-xs text-dim">
            Nenhum ataque neste turno.
          </span>
        )}
        {queue.map((info) => (
          <IntentChip
            key={info.unit.id}
            info={info}
            selected={selectedId === info.unit.id}
          />
        ))}
      </div>
    </div>
  );
}

function IntentChip({
  info,
  selected,
}: {
  info: IntentInfo;
  selected: boolean;
}) {
  const Icon = INTENT_ICON[info.intent.kind];
  const hit = [...info.heroesHit, ...info.enemiesHit];
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      onClick={() => select(selected ? null : info.unit.id)}
      animate={{ scale: info.current ? 1.06 : 1, opacity: info.done ? 0.4 : 1 }}
      className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full py-1 pr-1.5 pl-1 text-[11px] font-bold ${
        info.current
          ? "bg-danger text-white"
          : selected
            ? "bg-danger/25 ring-1 ring-danger"
            : "glass"
      }`}
      aria-label={`Ataque ${info.order}: ${heroName(info.unit)}, ${intentSentence(info, heroName)}`}
    >
      <span className="relative">
        <EnemyPortrait
          kind={info.unit.kind as EnemyKind}
          className="size-7 rounded-full"
        />
        <span className="absolute -top-1 -left-1 grid size-[15px] place-items-center rounded-full bg-white text-[9px] font-extrabold text-[#3a0f1f] shadow">
          {info.done ? <Check size={9} strokeWidth={3.5} /> : info.order}
        </span>
      </span>
      <Icon
        size={12}
        strokeWidth={2.4}
        className={info.current ? "text-white" : "text-danger"}
      />
      {threatens(info.intent.kind) && (
        <span className="tabular-nums">{info.damage}</span>
      )}
      {hit.length > 0 ? (
        <span className="flex items-center">
          <span
            className={`mr-1 ${info.current ? "text-white/80" : "text-faint"}`}
          >
            →
          </span>
          {hit
            .slice(0, 3)
            .map((u, i) =>
              u.side === "hero" ? (
                <Portrait
                  key={u.id}
                  heroId={u.kind as HeroId}
                  twin={twinOf(u)}
                  className={`size-6 rounded-full ring-[1.5px] ring-danger ${i > 0 ? "-ml-1.5" : ""}`}
                />
              ) : u.side === "neutral" ? (
                <BlockThumb
                  key={u.id}
                  className={`size-6 rounded-full ${i > 0 ? "-ml-1.5" : ""}`}
                />
              ) : (
                <EnemyPortrait
                  key={u.id}
                  kind={u.kind as EnemyKind}
                  className={`size-6 rounded-full ring-[1.5px] ring-violet ${i > 0 ? "-ml-1.5" : ""}`}
                />
              ),
            )}
        </span>
      ) : (
        <span
          className={`pr-1 font-semibold ${info.current ? "text-white/80" : "text-faint"}`}
        >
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
      )}
    </motion.button>
  );
}

/** Aviso rápido de quem joga agora: só o título, sem instrução (o jogador já sabe o que fazer). */
function PhaseBanner({
  phase,
  turn,
}: {
  phase: BattleState["phase"];
  turn: number;
}) {
  const [shown, setShown] = useState<{ title: string; enemy: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (phase !== "player" && phase !== "enemy") return setShown(null);
    setShown(
      phase === "enemy"
        ? { title: "Vez do Eclipse", enemy: true }
        : {
            title: turn === 1 ? "Que comece a luta" : `Turno ${turn}`,
            enemy: false,
          },
    );
    // O aviso do inimigo sai antes: o primeiro ataque dele começa logo depois (`runEnemyPhase`).
    const id = setTimeout(() => setShown(null), phase === "enemy" ? 560 : 950);
    return () => clearTimeout(id);
  }, [phase, turn]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.title + turn}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.24 }}
          className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex flex-col items-center"
        >
          <div className="w-full bg-gradient-to-r from-transparent via-ink-950/90 to-transparent py-4 text-center">
            <div className="flex items-center justify-center gap-3">
              <span
                className={`h-px w-14 bg-gradient-to-r from-transparent ${shown.enemy ? "to-danger/70" : "to-gold/70"}`}
              />
              <span
                className={`display text-[30px] leading-none ${shown.enemy ? "text-[#ff9db0]" : "gold-text"}`}
              >
                {shown.title}
              </span>
              <span
                className={`h-px w-14 bg-gradient-to-l from-transparent ${shown.enemy ? "to-danger/70" : "to-gold/70"}`}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ------------------------------------------------------------------ HUD inferior

function BottomHud({
  state,
  coach,
}: {
  state: BattleState;
  coach: CoachStep | null;
}) {
  const selectedId = useBattle((s) => s.selectedId);
  // Os Gêmeos são duas peças e um cartão só: o de Pólux fica de fora.
  const team = state.units.filter(
    (u) => u.side === "hero" && !u.id.endsWith(":polux"),
  );
  const playerTurn = state.phase === "player";
  const selected = selectedId
    ? state.units.find((u) => u.id === selectedId && u.hp > 0)
    : undefined;

  return (
    <div className="interactive safe-bottom space-y-2 px-3 short:space-y-1.5">
      <ActionDock state={state} selected={selected} coach={coach} />
      <div className="grid grid-cols-4 gap-1.5">
        {team.map((u) => (
          <HeroChip
            key={u.id}
            unit={u}
            selected={u.id === selectedId || (!!u.twin && u.twin === selectedId)}
            playerTurn={playerTurn}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * O painel de ação, de altura fixa (o tabuleiro não pula). Em cima, quem está escolhido; embaixo, as
 * habilidades como ícones grandes (toque arma, toque de novo usa) e o botão de encerrar o turno.
 */
function ActionDock({
  state,
  selected,
  coach,
}: {
  state: BattleState;
  selected: Unit | undefined;
  coach: CoachStep | null;
}) {
  const busy = useBattle((s) => s.busy);
  const undoCount = useBattle((s) => s.undo.length);
  const playerTurn = state.phase === "player";
  const ready = heroes(state).filter((h) => !h.acted).length;
  let head: ReactNode;
  let body: ReactNode;
  let key: string;
  if (state.phase === "enemy") {
    key = "enemy";
    head = <EnemyTurnHead state={state} />;
    body = <EnemyTurnBody state={state} />;
  } else if (selected?.side === "enemy") {
    key = `e:${selected.id}`;
    head = <EnemyHead unit={selected} />;
    body = <EnemyBody state={state} unit={selected} />;
  } else if (selected?.side === "neutral") {
    key = `n:${selected.id}`;
    head = <BlockHead unit={selected} />;
    body = (
      <p className="self-center text-[12px] leading-snug text-dim">
        Barra a passagem e os raios. Não luta por ninguém.
      </p>
    );
  } else if (selected) {
    key = `h:${selected.id}`;
    head = <HeroHead unit={selected} />;
    body = <HeroSkills state={state} unit={selected} coach={coach} />;
  } else {
    key = "none";
    head = (
      <span className="display text-[17px] leading-none text-star/90">
        {ready === 0 && playerTurn ? "Todos agiram" : "Escolha um herói"}
      </span>
    );
    body = (
      <p className="self-center text-[12px] leading-snug text-dim">
        {ready === 0 && playerTurn
          ? "Encerre o turno para os inimigos atacarem."
          : "Toque num herói no tabuleiro ou aqui embaixo."}
      </p>
    );
  }

  return (
    <div className="panel relative h-[148px] overflow-hidden rounded-[24px] short:h-[132px]">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={key}
          className="absolute inset-0 flex flex-col py-2.5 pr-[104px] pl-3 short:py-2"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
        >
          <div className="flex h-8 shrink-0 items-center gap-2">{head}</div>
          <div className="flex min-h-0 flex-1 items-stretch gap-2 pt-1.5">
            {body}
          </div>
        </motion.div>
      </AnimatePresence>
      {/* Encerrar turno: sempre no mesmo lugar, à direita. */}
      <div className="absolute inset-y-2.5 right-2.5 flex w-[88px] flex-col gap-1.5 short:inset-y-2">
        {undoCount > 0 && playerTurn && (
          <Button
            variant="glass"
            aria-label="Desfazer movimento"
            className="!min-h-8 !rounded-xl !px-0 text-[11px]"
            disabled={busy}
            onClick={undoMove}
          >
            <Undo2 size={14} /> Desfazer
          </Button>
        )}
        <EndTurnButton state={state} ready={ready} pulse={coach === "end"} />
      </div>
    </div>
  );
}

function EndTurnButton({
  state,
  ready,
  pulse,
}: {
  state: BattleState;
  ready: number;
  pulse: boolean;
}) {
  const busy = useBattle((s) => s.busy);
  const playerTurn = state.phase === "player";
  const allDone = playerTurn && ready === 0;
  return (
    <Button
      variant={allDone ? "gold" : "glass"}
      className={`min-h-0 flex-1 flex-col !gap-0.5 !rounded-[18px] !px-1 leading-tight ${allDone || pulse ? "pulse-ring" : ""}`}
      disabled={!playerTurn || busy}
      sound="confirm"
      onClick={endTurn}
      aria-label="Encerrar turno"
    >
      <Hourglass size={17} className={allDone ? "" : "text-gold"} />
      <span className="text-[13px] font-extrabold">Encerrar</span>
      <span
        className={`text-[10px] font-semibold ${allDone ? "opacity-75" : "text-dim"}`}
      >
        {!playerTurn
          ? "aguarde"
          : ready > 0
            ? `${ready} ${ready === 1 ? "pronto" : "prontos"}`
            : "turno"}
      </span>
    </Button>
  );
}

function HeroHead({ unit }: { unit: Unit }) {
  const def = HEROES[unit.kind as HeroId];
  const name = unitHeroName(unit);
  // O nome vem antes de tudo: nomes compridos descem um pouco a letra em vez de virar "Capricór…".
  const nameSize = name.length <= 12 ? "text-[17px]" : name.length <= 15 ? "text-[15px]" : "text-[13px]";
  return (
    <>
      {/* O retrato abre a ficha (o mesmo que a passiva ao lado): sem um botão (i) a mais na linha. */}
      <button
        type="button"
        aria-label={`Detalhes de ${name}`}
        onClick={() => inspect(unit.id)}
        className="shrink-0 rounded-full"
      >
        <Portrait
          heroId={unit.kind as HeroId}
          twin={twinOf(unit)}
          className="size-8 rounded-full ring-1 ring-white/15"
        />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={`display truncate leading-none ${nameSize}`}>
            {name}
          </span>
          <Stars rarity={def.rarity} size={7} compact className="shrink-0" />
        </div>
        <div className="mt-0.5 truncate text-[10.5px] text-dim">
          {classLabel(def)} · Nv {unit.level ?? 1} ·{" "}
          <span className="text-heal">{unit.hp}</span>/{unit.maxHp} · ATQ{" "}
          {unit.atk}
          {unit.shield > 0 && (
            <span className="text-cyan"> · ◆{unit.shield}</span>
          )}
          <StatusText unit={unit} />
        </div>
      </div>
      <MoveMeter unit={unit} />
      {def.passive && (
        <button
          type="button"
          aria-label={`Passiva: ${def.passive.name}`}
          onClick={() => inspect(unit.id)}
          className="relative size-8 shrink-0 overflow-hidden rounded-[10px] ring-1 ring-violet/40"
        >
          <SkillIcon
            heroId={unit.kind as HeroId}
            kind="passive"
            className="size-full"
          />
        </button>
      )}
    </>
  );
}

/** "Coice / Redemoinho" do Capricórnio: embaixo do ícone só cabe o nome da forma de agora. */
function formName(name: string, unit: Unit): string {
  const [goat, fish] = name.split(" / ");
  if (!fish) return name;
  return unit.form === "peixe" ? fish : goat!;
}

/** Passos de movimento que restam, em pegadas acesas. */
function MoveMeter({ unit }: { unit: Unit }) {
  const total = Math.max(unit.move, unit.mp);
  return (
    <div
      className="flex flex-col items-end gap-0.5"
      aria-label={`${unit.mp} de ${total} de movimento`}
    >
      <span className="flex items-center gap-1 text-[10px] font-bold text-cyan">
        <Footprints size={11} /> {unit.mp}
      </span>
      <span className="flex gap-[3px]">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-[5px] w-[8px] rounded-full ${i < unit.mp ? "bg-move shadow-[0_0_5px_rgba(106,213,255,0.7)]" : "bg-white/12"}`}
          />
        ))}
      </span>
    </div>
  );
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
    if (ev.type === "pointercancel" || isOverHud(ev.clientX, ev.clientY))
      cancelAim();
    else endAim();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

/** As habilidades do herói escolhido, como ícones, e uma linha do que fazer agora. */
function HeroSkills({
  state,
  unit,
  coach,
}: {
  state: BattleState;
  unit: Unit;
  coach: CoachStep | null;
}) {
  const busy = useBattle((s) => s.busy);
  const mode = useBattle((s) => s.mode);
  const slot = useBattle((s) => s.slot);
  const picks = useBattle((s) => s.picks);
  const def = HEROES[unit.kind as HeroId];
  const playerTurn = state.phase === "player" && !busy;
  const armed = mode !== "idle" ? slot : null;
  const logic = armed ? skillLogic(unit, armed) : null;
  const steps = logic?.steps ?? 1;

  let hint: ReactNode;
  if (mode === "confirm")
    hint = (
      <span className="font-semibold text-gold-soft">
        Toque de novo no ícone (ou no alvo) para usar.
      </span>
    );
  else if (mode === "target")
    hint = (
      <>
        {steps > 1 && (
          <span className="block font-semibold text-gold-soft">
            Alvo {picks.length + 1} de {steps}
          </span>
        )}
        {unit.kind === "cassiopeia" &&
        armed === "ult" &&
        steps === 2 &&
        picks.length === 1
          ? "Toque para onde vai a casa de cima do giro."
          : (unit.kind === "gemeos" || unit.kind === "cancer") &&
              steps === 2 &&
              picks.length === 1
            ? unit.kind === "gemeos"
              ? "Agora o alvo do outro irmão. Sem alvo? Toque no irmão para pular."
              : "Agora a segunda pinça. Sem alvo? Toque no Câncer para pular."
            : logic?.aim === "dir"
            ? "Toque numa casa dourada na direção do tiro, ou arraste do ícone."
            : "Toque numa casa dourada para ver a prévia."}
      </>
    );
  else if (unit.acted) hint = "Já agiu neste turno.";
  else if (!playerTurn) hint = "Aguarde…";
  else
    hint =
      unit.mp > 0
        ? "Toque na habilidade. Para andar, arraste o herói no tabuleiro."
        : "Toque na habilidade para agir.";

  return (
    <>
      <SkillSlotButton
        unit={unit}
        slot="skill"
        enabled={playerTurn && canUse(state, unit.id, "skill")}
        armed={armed === "skill"}
        confirming={mode === "confirm"}
        pulse={coach === "skill" || (coach === "confirm" && armed === "skill")}
      />
      {def.ult && (
        <SkillSlotButton
          unit={unit}
          slot="ult"
          enabled={playerTurn && canUse(state, unit.id, "ult")}
          armed={armed === "ult"}
          confirming={mode === "confirm"}
          pulse={coach === "confirm" && armed === "ult"}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 text-[11px] leading-snug text-dim">
        <p className="line-clamp-3">{hint}</p>
        {!armed && unit.kind === "capricornio" && (
          <button
            type="button"
            onClick={transformSelected}
            disabled={!playerTurn || !canTransform(state, unit.id)}
            className="inline-flex items-center gap-1 self-start rounded-full bg-violet/15 px-2 py-1 text-[10.5px] font-semibold text-star/90 ring-1 ring-violet/40 disabled:opacity-40"
          >
            <Repeat size={11} />
            {(unit.form ?? "cabra") === "cabra"
              ? "Virar Peixe (Místico)"
              : "Virar Cabra (Guardião)"}
          </button>
        )}
        {armed && (
          <button
            type="button"
            onClick={cancelSkill}
            className="inline-flex items-center gap-1 self-start rounded-full bg-star/[0.07] px-2 py-1 text-[10.5px] font-semibold text-star/85 ring-1 ring-star/10"
          >
            <X size={11} /> Cancelar
          </button>
        )}
      </div>
    </>
  );
}

/** Um ícone de habilidade: toque arma; armado, toque de novo usa (ou desiste, se ainda não mirou). */
function SkillSlotButton({
  unit,
  slot,
  enabled,
  armed,
  confirming,
  pulse,
}: {
  unit: Unit;
  slot: SkillSlot;
  enabled: boolean;
  armed: boolean;
  confirming: boolean;
  pulse: boolean;
}) {
  const def = HEROES[unit.kind as HeroId];
  const ult = slot === "ult";
  const ability = ult ? def.ult! : def.skill;
  const charged = !ult || unit.ult >= unit.ultCost;
  const reason = unit.acted
    ? "já agiu"
    : !charged
      ? `${unit.ult}/${unit.ultCost}`
      : "sem alvo";
  const color = KIND_COLOR[slot];
  const charge =
    ult && unit.ultCost > 0 ? Math.min(1, unit.ult / unit.ultCost) : 1;
  const R = 33;
  const C = 2 * Math.PI * R;
  return (
    <div className="flex w-[70px] shrink-0 flex-col items-center short:w-[62px]">
      <motion.button
        type="button"
        whileTap={enabled ? { scale: 0.93 } : undefined}
        animate={{ scale: armed ? 1.06 : 1 }}
        disabled={!enabled && !armed}
        onClick={() => {
          if (armed) {
            if (confirming) return confirmSkill();
            haptic("tap");
            sfx("back");
            return cancelSkill();
          }
          if (!enabled) return;
          haptic("tap");
          beginSkill(slot);
        }}
        onPointerDown={(e) => enabled && dragFromButton(e, slot)}
        className={`relative size-[64px] touch-none rounded-[18px] short:size-[56px] ${pulse ? "pulse-ring" : ""}`}
        aria-label={`${ult ? "Ultimate" : "Habilidade"}: ${ability.name}${armed ? (confirming ? " (toque para usar)" : " (armada)") : enabled ? "" : ` (${reason})`}`}
      >
        <SkillIcon
          heroId={unit.kind as HeroId}
          kind={slot}
          dim={!enabled && !armed}
          className="size-full rounded-[18px]"
        />
        <span
          className="pointer-events-none absolute inset-0 rounded-[18px] transition-shadow"
          style={{
            boxShadow: armed
              ? `inset 0 0 0 2.5px #fbe5a8, 0 0 22px ${color}`
              : enabled
                ? `inset 0 0 0 1.5px ${color}88, 0 6px 16px -6px rgba(0,0,0,0.8)`
                : "inset 0 0 0 1px rgba(255,255,255,0.08)",
          }}
        />
        {/* Carga da ultimate: um anel que enche. */}
        {ult && charge < 1 && (
          <svg
            className="pointer-events-none absolute -inset-[5px] size-[calc(100%+10px)] -rotate-90"
            viewBox="0 0 74 74"
            aria-hidden="true"
          >
            <circle
              cx="37"
              cy="37"
              r={R}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="3"
            />
            <circle
              cx="37"
              cy="37"
              r={R}
              fill="none"
              stroke="#edc56b"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${C * charge} ${C}`}
            />
          </svg>
        )}
        {ult && charge >= 1 && enabled && !armed && (
          <span className="sheen pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]" />
        )}
        {armed && (
          <span
            className={`absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full shadow ${confirming ? "bg-gold text-ink-950" : "bg-ink-950 text-star ring-1 ring-star/30"}`}
          >
            {confirming ? (
              <Check size={12} strokeWidth={3.2} />
            ) : (
              <X size={11} strokeWidth={3} />
            )}
          </span>
        )}
        {!enabled && !armed && (
          <span className="absolute inset-x-1 bottom-1 rounded-full bg-ink-950/85 py-px text-[9px] font-bold text-dim">
            {reason}
          </span>
        )}
      </motion.button>
      <span
        className={`mt-1 w-full truncate text-center text-[10.5px] leading-tight font-bold ${armed ? "text-gold-soft" : enabled ? "text-star/90" : "text-faint"}`}
      >
        {armed ? (confirming ? "Usar" : "Mirando…") : formName(ability.name, unit)}
      </span>
      {ult && (
        <UltStars
          charge={unit.ult}
          cost={unit.ultCost}
          size={7}
          className="mt-0.5 justify-center short:hidden"
        />
      )}
    </div>
  );
}

/** Rosto do herói com vida, carga da ultimate e se ainda pode agir. */
function HeroChip({
  unit,
  selected,
  playerTurn,
}: {
  unit: Unit;
  selected: boolean;
  playerTurn: boolean;
}) {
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
      animate={{ y: selected ? -3 : 0 }}
      disabled={down}
      onClick={() => select(selected ? null : unit.id)}
      className={`relative h-[62px] overflow-hidden rounded-2xl p-[1.5px] text-left short:h-[52px] ${selected ? "bg-gold shadow-[0_0_18px_rgba(237,197,107,0.45)]" : ultReady ? "holo" : "bg-white/10"}`}
      aria-label={`${def.name}, ${unit.hp} de ${unit.maxHp} de HP${acted ? ", já agiu" : ready ? ", pode agir" : ""}${ultReady ? ", ultimate pronta" : ""}`}
    >
      <div
        className={`relative size-full overflow-hidden rounded-[14px] ${down ? "opacity-35 grayscale" : acted ? "grayscale-[0.85] brightness-[0.6]" : ""}`}
      >
        {unit.kind === "gemeos" ? (
          // Uma carta para as duas peças: Castor de um lado, Pólux do outro.
          <div className="absolute inset-0 flex">
            <Portrait heroId="gemeos" twin="castor" className="h-full w-1/2" />
            <Portrait heroId="gemeos" twin="polux" className="h-full w-1/2" />
          </div>
        ) : (
          <Portrait heroId={unit.kind as HeroId} className="absolute inset-0" />
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/85 to-transparent px-1.5 pt-3 pb-1">
          <div className="flex items-center gap-1">
            <span className="text-[10px] leading-none font-extrabold text-star tabular-nums">
              {Math.max(0, unit.hp)}
            </span>
            <div className="h-[4px] flex-1 overflow-hidden rounded-full bg-black/70">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${pct * 100}%`,
                  background:
                    pct > 0.34
                      ? "linear-gradient(90deg,#3fcfa6,#8ff5d6)"
                      : "linear-gradient(90deg,#ff6b6b,#ffb48a)",
                }}
              />
            </div>
          </div>
        </div>
      </div>
      {ready && !selected && (
        <span
          className="absolute top-1.5 right-1.5 size-2 rounded-full bg-gold shadow-[0_0_8px_#edc56b]"
          aria-hidden="true"
        />
      )}
      {acted && (
        <span
          className="absolute top-1 right-1 grid size-[18px] place-items-center rounded-full bg-ink-950/90 ring-1 ring-white/15"
          aria-hidden="true"
        >
          <Check size={11} strokeWidth={3} className="text-dim" />
        </span>
      )}
      {down && (
        <Skull
          size={18}
          className="absolute top-1/3 left-1/2 -translate-x-1/2 text-dim"
          aria-hidden="true"
        />
      )}
    </motion.button>
  );
}

function BlockHead({ unit }: { unit: Unit }) {
  return (
    <>
      <BlockThumb className="size-8 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1">
        <span className="display truncate text-[17px] leading-none">
          Bloco de pedra
        </span>
        <div className="mt-0.5 truncate text-[10.5px] text-dim tabular-nums">
          <span className="text-star">{unit.hp}</span>/{unit.maxHp} HP · do
          Escultor
        </div>
      </div>
    </>
  );
}

function EnemyHead({ unit }: { unit: Unit }) {
  const def = ENEMIES[unit.kind as EnemyKind];
  return (
    <>
      <EnemyPortrait
        kind={unit.kind as EnemyKind}
        className="size-8 shrink-0 rounded-full ring-1 ring-danger/40"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="display truncate text-[17px] leading-none text-[#ffb3c1]">
            {def.name}
          </span>
          <span className="text-[10.5px] font-bold text-dim">
            Nv {unit.level ?? 1}
          </span>
        </div>
        <div className="mt-0.5 truncate text-[10.5px] text-dim tabular-nums">
          <span className="text-danger">{unit.hp}</span>/{unit.maxHp} HP · ATQ{" "}
          {unit.atk}
          <StatusText unit={unit} />
          {unit.immovable && " · não se move"}
        </div>
      </div>
      <button
        type="button"
        aria-label={`Detalhes de ${def.name}`}
        onClick={() => inspect(unit.id)}
        className="-mr-1 grid size-8 shrink-0 place-items-center text-dim"
      >
        <Info size={16} />
      </button>
    </>
  );
}

function EnemyBody({ state, unit }: { state: BattleState; unit: Unit }) {
  const def = ENEMIES[unit.kind as EnemyKind];
  const info = intentQueue(state).find((i) => i.unit.id === unit.id && !i.done);
  const Icon = info ? INTENT_ICON[info.intent.kind] : null;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      {info && Icon ? (
        <div className="flex items-center gap-2 rounded-2xl bg-danger/12 px-2.5 py-1.5 ring-1 ring-danger/35">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-[11px] font-extrabold text-[#3a0f1f]">
            {info.order}
          </span>
          <Icon size={15} className="shrink-0 text-danger" />
          <span className="text-[12px] leading-snug font-semibold text-star">
            {intentSentence(info, heroName)}
          </span>
        </div>
      ) : (
        <div className="well rounded-2xl px-2.5 py-1.5 text-[12px] text-dim">
          Sem ataque neste turno.
        </div>
      )}
      <p className="line-clamp-2 text-[11px] leading-snug text-dim">
        {def.desc} Empurre-o ou gire-o para mudar onde o ataque cai.
      </p>
    </div>
  );
}

function EnemyTurnHead({ state }: { state: BattleState }) {
  const queue = intentQueue(state);
  const done = queue.filter((i) => i.done || i.current).length;
  return (
    <>
      <span className="size-2 animate-pulse rounded-full bg-danger" />
      <span className="display text-[17px] leading-none text-[#ff9db0]">
        Vez do Eclipse
      </span>
      <span className="ml-auto text-[11px] font-bold text-dim tabular-nums">
        {Math.min(done, queue.length)}/{queue.length}
      </span>
    </>
  );
}

function EnemyTurnBody({ state }: { state: BattleState }) {
  const current = intentQueue(state).find((i) => i.current);
  return (
    <div className="flex flex-1 flex-col justify-center">
      <p className="text-[12.5px] leading-snug text-star/85">
        {current
          ? `${heroName(current.unit)} ataca: ${intentSentence(current, heroName)}.`
          : "Os inimigos se reposicionam e mostram os próximos ataques."}
      </p>
    </div>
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
              {hero && <Stars rarity={hero.rarity} size={10} />}
              <div
                className={`display text-[24px] leading-tight ${enemy ? "text-[#ffb3c1]" : ""}`}
              >
                {hero ? unitHeroName(unit) : (enemy?.name ?? "Bloco de pedra")}
              </div>
              <div className="text-xs text-dim">
                {block ? "Obra do Escultor" : `Nv ${unit.level ?? 1}`}
                {hero && ` · ${classLabel(hero)} · ${twinOf(unit) ? hero.name : hero.title}`}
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
            <div className="flex items-center justify-between rounded-xl bg-gold/8 px-3 py-2 ring-1 ring-gold/25">
              <span className="text-xs font-semibold text-gold-soft">
                Carga da ultimate
              </span>
              <UltStars charge={unit.ult} cost={unit.ultCost} size={12} />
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
                "O turno já abre com um herói escolhido. Arraste-o (ou toque numa casa azul). Dá para andar em partes e desfazer antes de agir.",
              ],
              [
                "Agir",
                "Toque no ícone da habilidade, depois numa casa dourada: a prévia mostra o dano exato. Toque de novo no ícone para usar. Também dá para arrastar do ícone até o alvo.",
              ],
              [
                "Encerrar",
                "Depois de agir, o próximo herói pronto é escolhido sozinho. Quando todos agirem, encerre: os inimigos atacam na ordem dos números.",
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
              e ele erra (ou acerta outro inimigo).
            </li>
            <li>
              Empurrar contra outra peça ou contra a borda causa 1 de dano de
              colisão nos dois.
            </li>
            <li>Não há sorte: a prévia é exatamente o que vai acontecer.</li>
            <li>Segure uma peça para ver a ficha dela.</li>
          </ul>
        </section>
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
  const go = useNav((s) => s.go);
  const leave = useLeave();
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
        {outcome.xp.length > 0 && (
          <XpList gains={outcome.xp} delay={rules ? 1.6 : 0.5} />
        )}
        {!won && (
          <p className="mt-4 max-w-xs text-[13px] leading-snug text-dim">
            {nebula
              ? "Derrota aqui não custa nada."
              : "Evolua os heróis com Elixires (ficha → Evoluir) ou troque a formação, e tente de novo."}
          </p>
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
              onClick={() => {
                leaveBattle();
                go("squad");
              }}
            >
              <Crown size={15} /> Esquadrão
            </Button>
          </div>
        </div>
      </div>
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
