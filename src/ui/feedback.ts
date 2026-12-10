import type { Rarity } from "../game/core/types";
import { useMeta } from "../store/meta";
import { unlockSynth } from "./audio";

/**
 * Vibração e sons. Os dois respeitam as configurações, e nada aqui lança: no iOS `vibrate` não
 * existe, e o áudio só nasce depois do primeiro toque (exigência dos navegadores).
 */
export type Haptic = "tap" | "select" | "hit" | "heavy" | Rarity;

const PATTERNS: Record<string, number | number[]> = {
  tap: 8,
  select: 12,
  hit: [18, 30, 18],
  heavy: [30, 40, 60],
  3: 15,
  4: [20, 40, 20],
  5: [30, 50, 30, 50, 60],
  6: [40, 60, 40, 60, 40, 60, 120],
};

export function haptic(kind: Haptic): void {
  if (!useMeta.getState().save.settings.haptics) return;
  try {
    navigator.vibrate?.(PATTERNS[String(kind)] ?? 10);
  } catch {
    // Sem suporte: segue em silêncio.
  }
}

/** Parâmetros do ZzFX (volume, aleatoriedade, frequência, ataque, sustentação, relaxamento, …). */
const SOUNDS = {
  tap: [0.4, 0.05, 1100, 0, 0.01, 0.03, 1, 1.8],
  select: [0.5, 0.05, 700, 0.01, 0.02, 0.06, 1, 1.6, 0, 0, 200, 0.03],
  move: [0.35, 0.05, 380, 0.01, 0.03, 0.08, 0, 1.4, -4],
  hit: [0.7, 0.1, 160, 0, 0.03, 0.12, 4, 2.2, -3, 0, 0, 0, 0, 1.2],
  shot: [0.5, 0.05, 900, 0.01, 0.02, 0.12, 0, 1.6, -18],
  heal: [0.5, 0.05, 520, 0.02, 0.08, 0.2, 0, 1.2, 0, 0, 260, 0.05],
  whoosh: [0.6, 0.2, 200, 0.2, 0.3, 0.5, 4, 0, 6, 0, 0, 0, 0, 0.6],
  confirm: [0.6, 0.05, 520, 0.01, 0.06, 0.18, 1, 1.4, 0, 0, 360, 0.06],
  victory: [0.8, 0, 440, 0.02, 0.3, 0.6, 1, 1, 0, 0, 220, 0.12, 0.1],
  defeat: [0.7, 0, 220, 0.05, 0.3, 0.8, 2, 0.8, -1, 0, -60, 0.2],
  error: [0.4, 0.05, 180, 0, 0.04, 0.1, 2, 1.6],
} satisfies Record<string, number[]>;

export type Sound = keyof typeof SOUNDS | `reveal${Rarity}`;

let engine: Promise<typeof import("zzfx")> | null = null;

/** Chamado no primeiro toque: cria o contexto de áudio dentro do gesto, como o iOS pede. */
export function unlockAudio(): void {
  // O sintetizador do Observatório (sinos, acordes) nasce no mesmo gesto.
  unlockSynth();
  engine ??= import("zzfx");
  void engine.then(({ ZZFX }) => {
    ZZFX.volume = 0.35;
    if (ZZFX.audioContext.state === "suspended") void ZZFX.audioContext.resume();
  });
}

export function sfx(name: Sound): void {
  if (!useMeta.getState().save.settings.sound || !engine) return;
  const params = name.startsWith("reveal") ? revealSound(Number(name.slice(6)) as Rarity) : SOUNDS[name as keyof typeof SOUNDS];
  void engine.then(({ zzfx }) => {
    try {
      zzfx(...params);
    } catch {
      // Áudio indisponível: o jogo continua mudo.
    }
  });
}

/** A revelação sobe de tom com a raridade. */
function revealSound(rarity: Rarity): number[] {
  const base = { 3: 520, 4: 660, 5: 880, 6: 1046 }[rarity];
  return [0.8, 0, base, 0.02, 0.25 + (rarity - 3) * 0.12, 0.5 + (rarity - 3) * 0.2, 1, 1, 0, 0, base / 2, 0.08, 0.1, 0, 0, 0, 0.1];
}
