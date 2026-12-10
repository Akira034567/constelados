import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect } from "react";
import { Battle } from "../screens/Battle";
import { Collection } from "../screens/Collection";
import { Expedition } from "../screens/Expedition";
import { HeroDetail } from "../screens/HeroDetail";
import { Home } from "../screens/Home";
import { Intro } from "../screens/Intro";
import { Nebulae } from "../screens/Nebulae";
import { Observatory } from "../screens/Observatory";
import { Squad } from "../screens/Squad";
import { useMeta } from "../store/meta";
import { useSummon } from "../store/summon";
import { SvgDefs } from "../ui/bits";
import { unlockAudio } from "../ui/feedback";
import { BottomNav } from "./BottomNav";
import { useNav, type Screen } from "./nav";

// O 3D chega num pedaço separado: a casca pinta primeiro e o canvas entra logo depois.
const Stage = lazy(() => import("../game/render/Stage"));

const SCREENS: Record<Screen, () => React.ReactNode> = {
  home: Home,
  squad: Squad,
  observatory: Observatory,
  collection: Collection,
  hero: HeroDetail,
  expedition: Expedition,
  nebulae: Nebulae,
  battle: Battle,
};

export function Shell() {
  const screen = useNav((s) => s.screen);
  const heroId = useNav((s) => s.heroId);
  const summoning = useSummon(
    (s) => s.phase !== "idle" && s.phase !== "summary",
  );
  const reduced = useMeta((s) => s.save.settings.reducedMotion);
  const intro = useMeta((s) => !s.save.tutorial.intro);
  const Current = SCREENS[screen];
  const showNav = screen !== "battle" && screen !== "hero" && !summoning;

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
    if (target && target in SCREENS && target !== "hero" && target !== "battle")
      useNav.getState().go(target as Screen);
  }, []);

  return (
    <div className="app-frame">
      <SvgDefs />
      <Suspense fallback={null}>
        <Stage />
      </Suspense>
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
            <Current />
          </motion.div>
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {showNav && <BottomNav />}
        </AnimatePresence>
        <AnimatePresence>
          {intro && screen !== "battle" && !summoning && <Intro key="intro" />}
        </AnimatePresence>
      </div>
    </div>
  );
}
