import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

interface SheetProps {
  open: boolean;
  onClose(): void;
  title?: ReactNode;
  /** Nome do diálogo para leitor de tela (e testes), quando a folha não usa `title`. */
  label?: string;
  children: ReactNode;
  /** Altura máxima em fração da tela. */
  maxHeight?: number;
}

/**
 * Folha que sobe de baixo. Fecha arrastando para baixo, tocando fora ou no X. Vai para a camada da
 * interface inteira (por cima da barra de navegação), não só para a área da tela.
 */
export function Sheet({ open, onClose, title, label, children, maxHeight = 0.82 }: SheetProps) {
  const host = typeof document === "undefined" ? null : document.querySelector(".ui-layer");
  const sheet = (
    <AnimatePresence>
      {open && (
        <motion.div className="interactive absolute inset-0 z-40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink-950/70 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="glass safe-bottom absolute inset-x-0 bottom-0 flex flex-col rounded-t-[30px] !border-b-0 px-5 pt-2.5"
            style={{ maxHeight: `${maxHeight * 100}%` }}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
          >
            <div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-star/25" />
            {title && <h2 className="display mb-3 shrink-0 text-[22px] leading-tight">{title}</h2>}
            <div className="no-scrollbar -mx-5 min-h-0 flex-1 overflow-y-auto px-5 pb-4" onPointerDownCapture={(e) => e.stopPropagation()}>
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return host ? createPortal(sheet, host) : sheet;
}
