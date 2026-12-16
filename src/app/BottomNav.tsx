import { House, LayoutGrid, Map as MapIcon, Telescope, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useMeta } from "../store/meta";
import { haptic, sfx } from "../ui/feedback";
import { useNav, type Screen } from "./nav";

const TABS: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "home", label: "Início", icon: House },
  { screen: "collection", label: "Coleção", icon: LayoutGrid },
  { screen: "observatory", label: "Observatório", icon: Telescope },
  { screen: "expedition", label: "Expedição", icon: MapIcon },
];

/**
 * Barra de baixo com as quatro abas em colunas iguais. Sem botão elevado: com quatro abas não há
 * coluna do meio, e o botão alto ficava torto e por cima do botão da campanha. A aba ativa ganha
 * uma pílula dourada que desliza de uma aba para a outra.
 */
export function BottomNav() {
  const screen = useNav((s) => s.screen);
  const go = useNav((s) => s.go);
  const canPull = useMeta((s) => s.save.fragments >= 100);
  const runActive = useMeta((s) => !!(s.save.stage || s.save.nebula || s.save.challenge));

  return (
    <motion.nav
      className="glass safe-bottom interactive relative z-30 mx-3 mb-2 grid grid-cols-4 rounded-[24px] px-1.5 pt-1.5"
      initial={{ y: "160%" }}
      animate={{ y: 0 }}
      exit={{ y: "160%", transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
      aria-label="Navegação principal"
    >
      {TABS.map(({ screen: target, label, icon: Icon }) => {
        // As Nebulosas ficam "dentro" da aba Expedição; o Evento, a Loja e a Arena, dentro do Início.
        const active =
          screen === target ||
          (target === "expedition" && screen === "nebulae") ||
          (target === "home" && (screen === "event" || screen === "shop" || screen === "arena"));
        const dot = (target === "observatory" && canPull) || (target === "expedition" && runActive);
        return (
          <motion.button
            key={target}
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              if (screen === target) return;
              haptic("tap");
              sfx("tap");
              go(target);
            }}
            className="relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 pb-0.5"
            aria-current={active ? "page" : undefined}
          >
            <span className="relative grid h-8 w-14 place-items-center">
              {active && (
                <motion.span
                  layoutId="tab-pill"
                  className="absolute inset-0 rounded-full bg-gradient-to-b from-gold/25 to-gold/10 ring-1 ring-gold/40 shadow-[0_0_16px_rgba(237,197,107,0.28)]"
                  transition={{ type: "spring", stiffness: 520, damping: 38 }}
                />
              )}
              <Icon
                size={20}
                strokeWidth={active ? 2.1 : 1.7}
                className={`relative ${active ? "text-gold" : "text-dim"}`}
              />
              {dot && (
                <span className="absolute top-0.5 right-2.5 size-2 rounded-full bg-gold ring-2 ring-ink-950 shadow-[0_0_8px_#edc56b]" />
              )}
            </span>
            <span className={`text-[10px] font-semibold tracking-wide ${active ? "text-star" : "text-faint"}`}>{label}</span>
          </motion.button>
        );
      })}
    </motion.nav>
  );
}
