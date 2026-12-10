import { Flag, Swords } from "lucide-react";
import { motion } from "motion/react";
import { useNav } from "../app/nav";
import { STAGES } from "../game/data/campaign";
import { nebulaById } from "../game/data/nebulae";
import { loadBattle } from "../store/battle";
import { abandonBattle, ongoingBattle, useMeta } from "../store/meta";
import { Button } from "./Button";
import "../screens/meta.css";

/** Nome da luta em andamento ("Estágio 1-3 · Arcturus", "Nebulosa da Lagoa"), ou null. */
export function useOngoingLabel(): string | null {
  return useMeta((s) => {
    if (s.save.nebula)
      return nebulaById(s.save.nebula.nebulaId)?.name ?? "Nebulosa";
    if (s.save.stage) {
      const stage = STAGES[s.save.stage.stageIndex];
      return stage ? `Estágio ${stage.code} · ${stage.name}` : "Estágio";
    }
    return null;
  });
}

/** Cartão "luta em andamento": voltar para ela ou desistir. Some quando não há luta. */
export function OngoingBattle({ className = "" }: { className?: string }) {
  const go = useNav((s) => s.go);
  const label = useOngoingLabel();
  const battle = useMeta((s) => ongoingBattle(s.save));
  if (!label || !battle) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`panel flex items-center gap-3 rounded-[20px] p-3 ${className}`}
    >
      <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-gold/15 text-gold ring-1 ring-gold/35">
        <Swords size={18} />
        <span className="map-ping absolute inset-0 rounded-full ring-2 ring-gold/50" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="label block !text-[9.5px] !text-gold">
          Luta em andamento
        </span>
        <span className="block truncate text-[14px] font-semibold">
          {label}
        </span>
      </span>
      <Button
        variant="ghost"
        className="!min-h-10 !px-2.5 text-[12px] text-dim"
        aria-label="Desistir da luta"
        onClick={abandonBattle}
      >
        <Flag size={14} />
      </Button>
      <Button
        variant="gold"
        className="!min-h-10 !rounded-full !px-4 text-[13px]"
        sound="confirm"
        onClick={() => {
          loadBattle(battle);
          go("battle");
        }}
      >
        Voltar
      </Button>
    </motion.div>
  );
}
