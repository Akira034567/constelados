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
  const runActive = useMeta((s) => !!(s.save.stage || s.save.nebula || s.save.challenge));

  return (
    <motion.nav
      className="glass safe-bottom interactive relative z-30 mx-3 mb-2 grid grid-cols-5 items-end rounded-[26px] px-1 pt-2"
      initial={{ y: "160%" }}
      animate={{ y: 0 }}
      exit={{ y: "160%", transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      aria-label="Navegação principal"
    >
      {TABS.map(({ screen: target, label, icon: Icon }) => {
        // As Nebulosas ficam "dentro" da aba Expedição; o Evento e a Loja, dentro do Início.
        const active =
          screen === target ||
          (target === "expedition" && screen === "nebulae") ||
          (target === "home" && (screen === "event" || screen === "shop"));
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
            className="relative flex min-h-12 flex-col items-center justify-end gap-1 pb-1"
            aria-current={active ? "page" : undefined}
          >
            {center ? (
              <span className="relative -mt-7 grid size-[58px] place-items-center rounded-full p-[1.5px]" style={{ background: "linear-gradient(160deg,#fbe5a8,#b98a35 60%,#fbe5a8)" }}>
                <span
                  className={`grid size-full place-items-center rounded-full ${active ? "btn-gold" : "bg-ink-900"}`}
                  style={{ boxShadow: active ? "0 0 26px rgba(237,197,107,0.55)" : "0 0 22px rgba(237,197,107,0.22), inset 0 1px 0 rgba(255,255,255,0.08)" }}
                >
                  <Icon size={24} className={active ? "text-[#241703]" : "text-gold"} strokeWidth={1.8} />
                </span>
                {dot && <span className="absolute top-0.5 right-0.5 size-2.5 rounded-full border-2 border-ink-900 bg-gold" />}
              </span>
            ) : (
              <span className="relative grid h-7 w-12 place-items-center">
                {active && (
                  <motion.span
                    layoutId="tab-glow"
                    className="absolute -top-2 h-[3px] w-6 rounded-full bg-gold shadow-[0_0_10px_rgba(237,197,107,0.9)]"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                  />
                )}
                <Icon size={21} strokeWidth={active ? 2 : 1.7} className={active ? "text-gold" : "text-dim"} />
                {dot && <span className="absolute top-0 right-2 size-2 rounded-full bg-gold shadow-[0_0_8px_#edc56b]" />}
              </span>
            )}
            <span className={`text-[10px] font-semibold tracking-wide ${active ? "text-star" : "text-faint"}`}>{label}</span>
          </motion.button>
        );
      })}
    </motion.nav>
  );
}
