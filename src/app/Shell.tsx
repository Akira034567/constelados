import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect } from "react";
import { ArenaHub } from "../screens/ArenaHub";
import { Battle } from "../screens/Battle";
import { MatchScreen } from "../screens/MatchScreen";
import { Collection } from "../screens/Collection";
import { EventScreen } from "../screens/Event";
import { Expedition } from "../screens/Expedition";
import { HeroDetail } from "../screens/HeroDetail";
import { Home } from "../screens/Home";
import { InviteSheet } from "../screens/InviteSheet";
import { Intro } from "../screens/Intro";
import { Nebulae } from "../screens/Nebulae";
import { Observatory } from "../screens/Observatory";
import { Shop } from "../screens/Shop";
import { onlineConfigured } from "../online/config";
import { useInvite } from "../online/invite";
import { leaveBattle } from "../store/battle";
import { useMeta } from "../store/meta";
import { useSummon } from "../store/summon";
import { SvgDefs } from "../ui/bits";
import { Button } from "../ui/Button";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { unlockAudio } from "../ui/feedback";
import { BottomNav } from "./BottomNav";
import { useNav, type Screen } from "./nav";

// O 3D chega num pedaço separado: a casca pinta primeiro e o canvas entra logo depois.
const Stage = lazy(() => import("../game/render/Stage"));

const SCREENS: Record<Screen, () => React.ReactNode> = {
  home: Home,
  observatory: Observatory,
  collection: Collection,
  hero: HeroDetail,
  expedition: Expedition,
  nebulae: Nebulae,
  event: EventScreen,
  shop: Shop,
  battle: Battle,
  arena: ArenaHub,
  match: MatchScreen,
};

/** Uma tela quebrou: o resto do app (céu, barra de baixo, save) continua de pé. */
function ScreenError({ onRetry }: { onRetry(): void }) {
  return (
    <div className="interactive m-auto flex max-w-72 flex-col items-center gap-4 px-6 text-center">
      <p className="font-display text-2xl text-star">Uma estrela tropeçou</p>
      <p className="text-sm text-dim">Esta tela não abriu direito. Seu progresso está salvo.</p>
      <Button
        variant="gold"
        onClick={() => {
          leaveBattle();
          useNav.getState().go("home");
          onRetry();
        }}
      >
        Voltar ao início
      </Button>
    </div>
  );
}

export function Shell() {
  const screen = useNav((s) => s.screen);
  const heroId = useNav((s) => s.heroId);
  const summoning = useSummon(
    (s) => s.phase !== "idle" && s.phase !== "summary",
  );
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const intro = useMeta((s) => !s.save.tutorial.intro);
  const invited = useInvite((s) => onlineConfigured && !!s.invite);
  const Current = SCREENS[screen];
  const showNav = screen !== "battle" && screen !== "match" && screen !== "hero" && !summoning;

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduced);
  }, [reduced]);

  useEffect(() => {
    // O áudio só pode nascer dentro de um gesto do jogador.
    const unlock = () => {
      unlockAudio();
      window.removeEventListener("pointerdown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    const target = new URLSearchParams(location.search).get("screen");
    if (target && target in SCREENS && target !== "hero" && target !== "battle" && target !== "match")
      useNav.getState().go(target as Screen);
  }, []);

  return (
    <div className="app-frame">
      <SvgDefs />
      {/* Sem WebGL (bloqueado ou perdido de vez), o jogo segue sem o 3D em vez de apagar tudo. */}
      <ErrorBoundary>
        <Suspense fallback={null}>
          <Stage />
        </Suspense>
      </ErrorBoundary>
      <div className="vignette" />
      <div className="ui-layer flex flex-col">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${screen}:${heroId ?? ""}`}
            className="relative flex min-h-0 flex-1 flex-col"
            initial={{ opacity: 0, y: reduced ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -6 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            <ErrorBoundary resetKey={`${screen}:${heroId ?? ""}`} fallback={(reset) => <ScreenError onRetry={reset} />}>
              <Current />
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {showNav && <BottomNav />}
        </AnimatePresence>
        <AnimatePresence>
          {/* Com um convite na fila (ou já na partida dele), a abertura espera: o duelo vem antes. */}
          {intro && !invited && screen !== "battle" && screen !== "match" && !summoning && <Intro key="intro" />}
        </AnimatePresence>
        {/* Abriu por um link de convite: entra na sala do duelo (ou do cooperativo) sozinho. */}
        {onlineConfigured && <InviteSheet />}
      </div>
    </div>
  );
}
