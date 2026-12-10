import { Lightbulb, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { dismissTip, useMeta } from "../store/meta";

/**
 * Dica de primeira visita: aparece até o jogador fechar, uma vez por conta. Some sozinha enquanto a
 * abertura do tutorial não foi vista (uma coisa de cada vez).
 */
export function Tip({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  const seen = useMeta((s) => s.save.flags.tips.includes(id) || !s.save.tutorial.intro);
  return (
    <AnimatePresence initial={false}>
      {!seen && (
        <motion.div
          initial={{ opacity: 0, y: -6, height: 0 }}
          animate={{ opacity: 1, y: 0, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className={`interactive overflow-hidden ${className}`}
        >
          <div className="tip flex items-start gap-2.5 rounded-[18px] py-2.5 pr-2 pl-3">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-gold" />
            <p className="min-w-0 flex-1 text-[12px] leading-snug text-star/90">{children}</p>
            <button type="button" aria-label="Entendi" onClick={() => dismissTip(id)} className="-my-1 grid size-8 shrink-0 place-items-center rounded-full text-dim">
              <X size={15} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
