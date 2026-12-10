import { motion, type HTMLMotionProps } from "motion/react";
import { haptic, sfx, type Sound } from "./feedback";

type Variant = "gold" | "violet" | "glass" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  gold: "btn-gold font-bold",
  violet: "btn-violet font-bold",
  glass: "glass text-star font-semibold",
  ghost: "bg-transparent text-dim font-semibold",
  danger: "bg-danger/90 text-white font-bold shadow-[0_8px_22px_-6px_rgba(255,95,120,0.5)]",
};

export interface ButtonProps extends HTMLMotionProps<"button"> {
  variant?: Variant;
  sound?: Sound | null;
}

/** Botão com mola no toque, vibração curta e som. Alvo mínimo de 48 px. */
export function Button({ variant = "glass", sound = "tap", className = "", onClick, disabled, ...rest }: ButtonProps) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.95 }}
      transition={{ type: "spring", stiffness: 700, damping: 30 }}
      disabled={disabled}
      onClick={(event) => {
        if (disabled) return;
        haptic("tap");
        if (sound) sfx(sound);
        onClick?.(event);
      }}
      className={`interactive inline-flex min-h-12 items-center justify-center gap-2 rounded-[16px] px-5 tracking-[0.01em] transition-opacity disabled:opacity-35 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

export function IconButton({ className = "", ...rest }: ButtonProps) {
  return <Button variant="glass" className={`!min-h-12 !w-12 !rounded-full !px-0 ${className}`} {...rest} />;
}
