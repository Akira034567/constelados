import { House, LayoutGrid, Map as MapIcon, Telescope, Users, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useMeta } from "../store/meta";
import { haptic, sfx } from "../ui/feedback";
import { useNav, type Screen } from "./nav";

const TABS: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "home", label: "Início", icon: House },
  { screen: "squad", label: "Esquadrão", icon: Users },
  { screen: "observatory", label: "Observatório", icon: Telescope },
  { screen: "collection", label: "Coleção", icon: LayoutGrid },
  { screen: "expedition", label: "Expedição", icon: MapIcon },
];

export function BottomNav() {
  const screen = useNav((s) => s.screen);
  const go = useNav((s) => s.go);
  const canPull = useMeta((s) => s.save.fragments >= 100);
  const runActive = useMeta((s) => s.save.run?.status === "active");

  return (
    <motion.nav
      className="glass safe-bottom interactive relative z-30 mx-2 mb-2 grid grid-cols-5 items-end rounded-[26px] px-1 pt-1.5"
      initial={{ y: "160%" }}
      animate={{ y: 0 }}
      exit={{ y: "160%", transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      aria-label="Navegação principal"
    >
      {TABS.map(({ screen: target, label, icon: Icon }) => {
        // As Nebulosas ficam "dentro" da aba Expedição.
        const active = screen === target || (target === "expedition" && screen === "nebulae");
        const center = target === "observatory";
        const dot = (target === "observatory" && canPull) || (target === "expedition" && runActive);
        return (
          <motion.button
            key={target}
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              if (screen === target) return;
              haptic("tap");
              sfx("tap");
              go(target);
            }}
            className="relative flex min-h-12 flex-col items-center justify-end gap-0.5 pb-1"
            aria-current={active ? "page" : undefined}
          >
            {center ? (
              <span
                className={`-mt-6 grid size-14 place-items-center rounded-full border-4 border-ink-900 ${active ? "btn-gold" : "btn-violet"}`}
                style={{ boxShadow: active ? "0 0 24px rgba(245,192,74,0.6)" : "0 0 18px rgba(139,92,246,0.5)" }}
              >
                <Icon size={24} />
              </span>
            ) : (
              <span className="relative grid h-8 w-12 place-items-center">
                {active && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-star/12" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <Icon size={21} className={active ? "text-gold" : "text-dim"} />
              </span>
            )}
            <span className={`text-[10px] font-semibold ${active ? "text-star" : "text-dim"}`}>{label}</span>
            {dot && <span className="absolute top-0.5 right-3 size-2 rounded-full bg-gold shadow-[0_0_8px_#f5c04a]" />}
          </motion.button>
        );
      })}
    </motion.nav>
  );
}
