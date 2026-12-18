import type { BattleEvent, FxStyle } from "../game/core/battle";
import type { Rarity } from "../game/core/types";
import { useMeta } from "../store/meta";
import { audioNow, audioTimeOf, fx, midi, pentatonic, silenceFx, unlockSynth, type FxGroup, type Kit } from "./audio";
import { ULT_RELEASE_MS, ULT_WINDUP_MS } from "../game/render/vfx/bridge";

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

// ------------------------------------------------------------------ sons

/**
 * Os sons do jogo, sintetizados na hora (sem arquivos) pelo mesmo motor do Observatório: vidro,
 * sinos, sopros e pancadas com corpo. A interface fica seca e baixa; a batalha, mais cheia; vitória e
 * ultimate, os maiores. Cada som varia um pouco de afinação a cada toque para não soar robótico.
 */
export type Sound =
  // interface
  | "tap"
  | "select"
  | "confirm"
  | "back"
  | "error"
  | "tab"
  | "toggle"
  | "pick"
  | "drop"
  | "whoosh"
  // batalha
  | "move"
  | "hit"
  | "shot"
  | "beam"
  | "magic"
  | "dark"
  | "heal"
  | "shield"
  | "bump"
  | "death"
  | "ult"
  | "turn"
  | "enemyTurn"
  // resultado e progresso
  | "victory"
  | "defeat"
  | "star"
  | "reward"
  | "levelUp"
  | "elixir"
  | "unlock"
  | `reveal${Rarity}`;

/** Camadas que só a batalha usa (`battleSfx`). */
type Cue =
  | "step"
  | "swing"
  | "gold"
  | "darkBeam"
  | "pierce"
  | "burst"
  | "block"
  | "push"
  | "teleport"
  | "poison"
  | "buff"
  | "awaken"
  | "refund"
  | "taunt"
  | "spawn"
  | "bossPhase"
  | "rotate"
  | "stun"
  | "nova"
  | "ultRise"
  | "ultHit";

interface Recipe {
  /** Duração da parte densa do som (s), sem a cauda do reverb: conta para o limite de vozes. */
  len: number;
  /**
   * O fader da mixagem, acertado por medição (RMS de 50 ms na saída): interface ≈ -31 a -28 dBFS,
   * golpes da batalha ≈ -26 a -19 (pelo peso), ultimate, vitória e ★6 ≈ -20 a -17. Nenhum som
   * sozinho passa de -9 dBFS de pico.
   */
  gain: number;
  /** Envio padrão para o reverb. */
  wet: number;
  /** Variação aleatória de afinação (fração: 0.01 ≈ 17 cents). */
  vary?: number;
  /** Com a batalha lotada: positivo passa do limite, negativo cede primeiro. */
  prio?: number;
  /** `x`: intensidade (0–1) ou índice, conforme o som; `v`: multiplicador de afinação sorteado. */
  play(k: Kit, x: number, v: number): void;
}

const hz = midi;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Purpurina: sininhos de vidro numa pentatônica, espalhados no tempo e no espaço. */
function glitter(k: Kit, { at = 0, count = 5, spread = 0.4, root = 98, gain = 0.02, decay = 0.5 } = {}): void {
  for (let i = 0; i < count; i++) {
    const note = pentatonic(root, Math.floor(rand(0, 7)));
    k.glass(hz(note), { at: at + (i / count) * spread + rand(0, 0.03), gain, decay, pan: rand(-0.6, 0.6), wet: 0.6 });
  }
}

/** Corda dedilhada: triângulo com o filtro fechando. */
function pluck(k: Kit, freq: number, at: number, gain: number, decay = 0.7, pan?: number): void {
  k.tone({ at, freq, type: "triangle", lowpass: freq * 7, lowpassTo: freq * 1.4, attack: 0.003, decay, gain, pan });
}

/** Trompa suave (fanfarra celeste): triângulo + seno uma oitava acima, filtro que abre no ataque. */
function horn(k: Kit, freq: number, at: number, hold: number, gain: number, decay = 0.6): void {
  k.tone({ at, freq, type: "triangle", lowpass: freq * 1.5, lowpassTo: freq * 5, lowpassTime: 0.08, attack: 0.03, hold, decay, gain });
  k.tone({ at, freq: freq * 2, type: "sine", detune: 4, attack: 0.04, hold, decay: decay * 0.8, gain: gain * 0.35 });
}

/**
 * Pancada com corpo (o golpe): estalo, corpo que despenca e um grave; `w` = peso (0–1), `tone`
 * abaixa a afinação, `level` o volume.
 */
function impact(k: Kit, w: number, v: number, { tone = 1, at = 0, level = 1 } = {}): void {
  const g = (0.65 + 0.35 * w) * level;
  const low = (1 - 0.22 * w) * tone;
  k.noise({ at, filter: "bandpass", freq: 1900 * v * low, q: 0.9, attack: 0.001, decay: 0.07 + 0.06 * w, gain: 0.5 * g });
  k.noise({ at, filter: "highpass", freq: 4200, attack: 0.001, decay: 0.025, gain: 0.18 * g });
  k.tone({ at, freq: 330 * v * low, to: 95 * v, glide: 0.11, attack: 0.001, decay: 0.16 + 0.1 * w, gain: 0.55 * g, drive: 2.2 });
  // O grave entra 4 ms depois: os picos não se somam, o corpo continua o mesmo.
  k.tone({ at: at + 0.004, freq: 105 * low, to: 46, glide: 0.2, attack: 0.002, decay: 0.24 + 0.16 * w, gain: 0.35 * (0.45 + w) * level });
  if (w > 0.55) k.noise({ at, filter: "lowpass", freq: 520, attack: 0.003, decay: 0.32, gain: 0.3 * w * level });
}

/** Gongo grave em FM: fundamental com parciais inarmônicas e uma batida de maço. */
function gong(k: Kit, freq: number, at: number, gain: number, decay = 1.8): void {
  k.fm({ at, freq, ratio: 1.4, index: 2.6, indexDecay: decay * 0.45, attack: 0.008, decay, gain });
  k.fm({ at, freq: freq * 2.76, ratio: 1.4, index: 1.2, attack: 0.004, decay: decay * 0.5, gain: gain * 0.3 });
  k.tone({ at, freq: freq * 4.1, attack: 0.002, decay: decay * 0.25, gain: gain * 0.12 });
  k.noise({ at, filter: "lowpass", freq: 380, attack: 0.002, decay: 0.12, gain: gain * 0.6 });
}

/** Revelação de raridade: sobe de tom, cresce e brilha mais a cada estrela. */
function reveal(rarity: Rarity): Recipe {
  const root = { 3: 76, 4: 74, 5: 79, 6: 81 }[rarity];
  const level = rarity - 3;
  return {
    len: 0.5 + level * 0.3,
    gain: [1.46, 1.37, 1.62, 1.6][level]!,
    wet: 0.4 + level * 0.05,
    vary: 0.003,
    play(k, _x, v) {
      const lead = level >= 3 ? 0.22 : 0;
      if (level >= 3) {
        k.noise({ filter: "bandpass", freq: 300, to: 6000, sweep: lead, q: 1.2, attack: lead - 0.02, decay: 0.05, gain: 0.08 });
        impact(k, 0.3, 1, { tone: 0.5, at: lead, level: 0.35 });
      }
      const notes = [0, 2, 4, 5, 7, 9].slice(0, 2 + level).map((s) => hz(pentatonic(root, s)) * v);
      notes.forEach((f, i) => k.glass(f, { at: lead + i * (0.085 - level * 0.01), decay: 1.1 + level * 0.2, gain: 0.1, pan: (i / Math.max(1, notes.length - 1) - 0.5) * 0.5 }));
      pluck(k, hz(root - 12) * v, lead, 0.09, 0.9);
      if (level >= 1) k.tone({ at: lead, freq: hz(root - 24) * v, type: "sine", attack: 0.12, hold: 0.2 * level, decay: 0.9, gain: 0.05 + level * 0.015 });
      if (level >= 2) k.tone({ at: lead, freq: hz(root - 17) * v, type: "sine", attack: 0.15, hold: 0.25, decay: 0.9, gain: 0.04 });
      glitter(k, { at: lead + 0.12, count: 3 + level * 3, spread: 0.3 + level * 0.25, root: 96, gain: 0.025 });
    },
  };
}

const RECIPES: Record<Sound | Cue, Recipe> = {
  // ------------------------------------------------------------ interface (curtos, secos, baixos)

  /** Toque leve: um pingo de vidro. */
  tap: {
    len: 0.08,
    gain: 2.62,
    wet: 0.06,
    vary: 0.01,
    play(k, _x, v) {
      k.tone({ freq: hz(95) * v, attack: 0.0015, decay: 0.07, gain: 0.07 });
      k.tone({ freq: hz(83) * v, type: "triangle", lowpass: 2600, attack: 0.002, decay: 0.045, gain: 0.05 });
      k.noise({ filter: "bandpass", freq: 4200, q: 1.2, attack: 0.001, decay: 0.018, gain: 0.05 });
    },
  },

  /** Escolher: um dedilhado de vidro com corpo. */
  select: {
    len: 0.25,
    gain: 1.56,
    wet: 0.14,
    vary: 0.006,
    play(k, _x, v) {
      k.fm({ freq: hz(86) * v, ratio: 3.5, index: 1.1, indexDecay: 0.06, attack: 0.002, decay: 0.32, gain: 0.07 });
      k.tone({ freq: hz(74) * v, attack: 0.004, decay: 0.18, gain: 0.07 });
      k.noise({ filter: "bandpass", freq: 3000, q: 0.8, attack: 0.001, decay: 0.02, gain: 0.03 });
    },
  },

  /** Ação principal: quinta ascendente de sinos, com um corpo quente embaixo. */
  confirm: {
    len: 0.35,
    gain: 1.24,
    wet: 0.28,
    vary: 0.004,
    play(k, _x, v) {
      k.glass(hz(86) * v, { decay: 0.7, gain: 0.075 });
      k.glass(hz(93) * v, { at: 0.07, decay: 0.95, gain: 0.08 });
      k.tone({ freq: hz(62) * v, type: "triangle", lowpass: 900, attack: 0.006, decay: 0.3, gain: 0.08, wet: 0.1 });
      k.noise({ filter: "highpass", freq: 5000, attack: 0.002, decay: 0.05, gain: 0.02 });
    },
  },

  /** Fechar/voltar: duas notas que descem, abafadas. */
  back: {
    len: 0.2,
    gain: 2.61,
    wet: 0.08,
    vary: 0.006,
    play(k, _x, v) {
      k.tone({ freq: hz(81) * v, type: "triangle", lowpass: 2400, attack: 0.003, decay: 0.12, gain: 0.07 });
      k.tone({ at: 0.06, freq: hz(76) * v, type: "triangle", lowpass: 1800, attack: 0.003, decay: 0.17, gain: 0.07 });
      k.noise({ filter: "bandpass", freq: 2000, to: 700, q: 0.9, attack: 0.01, decay: 0.08, gain: 0.02 });
    },
  },

  /** Não pode: duas notas graves e macias, de marimba abafada ("hã-hã"), nada de buzina. */
  error: {
    len: 0.3,
    gain: 1.47,
    wet: 0.05,
    vary: 0.004,
    play(k, _x, v) {
      for (const [at, note] of [
        [0, 64],
        [0.11, 60],
      ] as const) {
        const f = hz(note) * v;
        k.tone({ at, freq: f * 1.01, to: f, glide: 0.04, attack: 0.004, decay: 0.2, gain: 0.11 });
        k.tone({ at, freq: f * 3.9, attack: 0.002, decay: 0.045, gain: 0.02 });
        k.noise({ at, filter: "lowpass", freq: 700, attack: 0.001, decay: 0.02, gain: 0.03 });
      }
    },
  },

  /** Trocar de aba: um virar de página e um pingo. */
  tab: {
    len: 0.12,
    gain: 3.28,
    wet: 0.08,
    vary: 0.008,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 1800, to: 5200, sweep: 0.07, q: 0.9, attack: 0.025, decay: 0.06, gain: 0.05 });
      k.tone({ at: 0.028, freq: hz(88) * v, attack: 0.002, decay: 0.08, gain: 0.055 });
    },
  },

  /** Interruptor: clique-claque com um rabinho afinado. */
  toggle: {
    len: 0.12,
    gain: 3.48,
    wet: 0.05,
    vary: 0.01,
    play(k, _x, v) {
      k.tone({ freq: 2400 * v, type: "triangle", attack: 0.001, decay: 0.025, gain: 0.05 });
      k.noise({ filter: "bandpass", freq: 3600, q: 2, attack: 0.001, decay: 0.012, gain: 0.05 });
      k.tone({ at: 0.045, freq: 1600 * v, type: "triangle", attack: 0.001, decay: 0.03, gain: 0.05 });
      k.noise({ at: 0.045, filter: "bandpass", freq: 2500, q: 2, attack: 0.001, decay: 0.015, gain: 0.05 });
      k.tone({ at: 0.045, freq: hz(79) * v, attack: 0.003, decay: 0.12, gain: 0.04 });
    },
  },

  /** Pegar uma carta: um "fuip" que sobe. */
  pick: {
    len: 0.14,
    gain: 2.88,
    wet: 0.08,
    vary: 0.01,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 700, to: 3200, sweep: 0.09, q: 1.5, attack: 0.04, decay: 0.06, gain: 0.08 });
      k.tone({ freq: hz(76) * v, to: hz(83) * v, glide: 0.07, attack: 0.01, decay: 0.1, gain: 0.05 });
    },
  },

  /** Carta encaixada: um "toc" de feltro e um tilim de vidro. */
  drop: {
    len: 0.2,
    gain: 1.41,
    wet: 0.12,
    vary: 0.015,
    play(k, _x, v) {
      k.tone({ freq: 250 * v, to: 140 * v, glide: 0.06, attack: 0.002, decay: 0.12, gain: 0.14 });
      k.noise({ filter: "lowpass", freq: 1500, attack: 0.001, decay: 0.03, gain: 0.08 });
      k.glass(hz(93) * v, { at: 0.015, decay: 0.4, gain: 0.03 });
    },
  },

  /** Sopro de ar. */
  whoosh: {
    len: 0.5,
    gain: 4.26,
    wet: 0.25,
    vary: 0.05,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 350 * v, to: 2600 * v, sweep: 0.42, q: 1.1, attack: 0.24, decay: 0.22, gain: 0.16, pan: -0.2 });
      k.noise({ filter: "bandpass", freq: 600 * v, to: 4200 * v, sweep: 0.42, q: 2.5, attack: 0.26, decay: 0.2, gain: 0.08, pan: 0.25 });
    },
  },

  // ------------------------------------------------------------ batalha

  /** Andar (solto): um sopro curto e a peça pousando. */
  move: {
    len: 0.2,
    gain: 2.04,
    wet: 0.08,
    vary: 0.03,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 500 * v, to: 1500 * v, q: 1.2, attack: 0.05, decay: 0.06, gain: 0.07 });
      step(k, 1, v, 0.1);
    },
  },

  /** Golpe corpo a corpo. `x` = peso. */
  hit: { len: 0.25, gain: 0.56, wet: 0.1, vary: 0.05, play: (k, x, v) => impact(k, x, v) },

  /** Disparo (flecha, projétil): estalo de corda, sopro rápido e um "zing" brilhante. */
  shot: {
    len: 0.25,
    gain: 1.69,
    wet: 0.14,
    vary: 0.04,
    play(k, _x, v) {
      k.tone({ freq: 190 * v, type: "triangle", lowpass: 1600, lowpassTo: 300, attack: 0.001, decay: 0.14, gain: 0.2 });
      k.tone({ freq: 380 * v, type: "sawtooth", lowpass: 2200, attack: 0.001, decay: 0.05, gain: 0.04 });
      k.noise({ filter: "bandpass", freq: 2400 * v, to: 7500 * v, sweep: 0.12, q: 2.8, attack: 0.012, decay: 0.15, gain: 0.32 });
      k.fm({ freq: 2600 * v, to: 1500 * v, glide: 0.16, ratio: 1.5, index: 0.6, attack: 0.004, decay: 0.22, gain: 0.07 });
    },
  },

  /** Feixe de luz: ignição, um tom puro com tremor e um chiado de faísca. */
  beam: {
    len: 0.45,
    gain: 1.08,
    wet: 0.32,
    vary: 0.01,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 900, to: 3200, sweep: 0.08, q: 1, attack: 0.002, decay: 0.09, gain: 0.2 });
      k.tone({ freq: hz(81) * v, to: hz(93) * v, glide: 0.05, type: "sawtooth", lowpass: 3200, lowpassTo: 1000, attack: 0.005, hold: 0.1, decay: 0.3, gain: 0.08, vibrato: 32, depth: 25 });
      k.tone({ freq: hz(93) * v, attack: 0.01, hold: 0.1, decay: 0.5, gain: 0.12, vibrato: 7, depth: 12 });
      k.tone({ freq: hz(100) * v, detune: 8, attack: 0.02, hold: 0.08, decay: 0.42, gain: 0.05, pan: 0.3 });
      k.noise({ filter: "highpass", freq: 5200, attack: 0.005, hold: 0.08, decay: 0.26, gain: 0.08 });
    },
  },

  /** Feitiço: um punhado de sinos FM (acorde lídio), ar que sobe e purpurina. */
  magic: {
    len: 0.6,
    gain: 2.15,
    wet: 0.5,
    vary: 0.006,
    play(k, _x, v) {
      [86, 90, 92, 97].forEach((note, i) =>
        k.fm({ at: i * 0.035, freq: hz(note) * v, ratio: 2, index: 2.2, indexDecay: 0.18, attack: 0.003, decay: 0.85, gain: 0.07, pan: (i - 1.5) * 0.25 }),
      );
      k.tone({ freq: hz(62) * v, type: "triangle", lowpass: 800, attack: 0.04, decay: 0.45, gain: 0.1, wet: 0.2 });
      k.noise({ filter: "bandpass", freq: 3000, to: 9000, sweep: 0.35, q: 2, attack: 0.12, decay: 0.3, gain: 0.07 });
      glitter(k, { at: 0.08, count: 5, spread: 0.3, root: 98, gain: 0.025 });
    },
  },

  /** Ataque sombrio (inimigo): um rosnado grave e dissonante e um sopro que despenca. */
  dark: {
    len: 0.5,
    gain: 1.12,
    wet: 0.3,
    vary: 0.03,
    play(k, _x, v) {
      k.tone({ freq: hz(43) * v, type: "sawtooth", lowpass: 1100, lowpassTo: 220, attack: 0.03, decay: 0.5, gain: 0.16, detune: -12 });
      k.tone({ freq: hz(44) * v, type: "sawtooth", lowpass: 1100, lowpassTo: 220, attack: 0.03, decay: 0.5, gain: 0.13, detune: 9 });
      k.fm({ freq: hz(55) * v, ratio: 1.07, index: 3, attack: 0.02, decay: 0.5, gain: 0.07 });
      k.noise({ filter: "bandpass", freq: 2600 * v, to: 260 * v, sweep: 0.32, q: 1.6, attack: 0.05, decay: 0.3, gain: 0.26 });
      k.tone({ freq: 72, to: 40, glide: 0.3, attack: 0.01, decay: 0.38, gain: 0.2 });
    },
  },

  /** Cura: arpejo de harpa subindo, um sino no topo e um sopro de ar quente. */
  heal: {
    len: 0.7,
    gain: 2.34,
    wet: 0.48,
    vary: 0.004,
    play(k, _x, v) {
      [74, 78, 81, 86, 90].forEach((note, i) => pluck(k, hz(note) * v, i * 0.055, 0.075, 0.65, (i - 2) * 0.15));
      k.glass(hz(98) * v, { at: 0.24, decay: 0.9, gain: 0.035 });
      k.tone({ freq: hz(74) * v, attack: 0.18, hold: 0.12, decay: 0.55, gain: 0.05 });
      k.tone({ freq: hz(81) * v, detune: 6, attack: 0.2, hold: 0.12, decay: 0.55, gain: 0.04 });
      k.noise({ filter: "bandpass", freq: 2500, to: 6000, q: 0.7, attack: 0.25, decay: 0.4, gain: 0.03 });
    },
  },

  /** Escudo: uma barreira de cristal se formando ("vuuum" ressonante) e um tilim no fim. */
  shield: {
    len: 0.5,
    gain: 2.17,
    wet: 0.34,
    vary: 0.006,
    play(k, _x, v) {
      k.tone({ freq: hz(57) * v, to: hz(64) * v, glide: 0.2, type: "sawtooth", lowpass: 380, lowpassTo: 2400, lowpassTime: 0.22, q: 6, attack: 0.08, hold: 0.06, decay: 0.35, gain: 0.07, vibrato: 14, depth: 15 });
      k.fm({ freq: hz(81) * v, ratio: 1.41, index: 1.4, attack: 0.12, decay: 0.55, gain: 0.05 });
      k.glass(hz(88) * v, { at: 0.16, decay: 0.85, gain: 0.08 });
      k.glass(hz(95) * v, { at: 0.19, decay: 0.7, gain: 0.045, pan: 0.3 });
    },
  },

  /** Colisão (empurrado contra algo): um "tum" de pedra, sem estalo agudo. */
  bump: {
    len: 0.2,
    gain: 0.72,
    wet: 0.08,
    vary: 0.05,
    play(k, _x, v) {
      k.tone({ freq: 150 * v, to: 68 * v, glide: 0.09, attack: 0.002, decay: 0.18, gain: 0.42 });
      k.noise({ filter: "lowpass", freq: 700, attack: 0.001, decay: 0.06, gain: 0.3 });
      k.noise({ filter: "bandpass", freq: 420 * v, q: 6, attack: 0.001, decay: 0.1, gain: 0.3 });
    },
  },

  /** Derrota de uma peça: estilhaços de vidro caindo, um acorde que desce e um grave que afunda. */
  death: {
    len: 0.6,
    gain: 0.92,
    wet: 0.34,
    vary: 0.03,
    prio: 2,
    play(k, _x, v) {
      for (let i = 0; i < 10; i++) {
        k.fm({ at: i * 0.028 + rand(0, 0.015), freq: 5200 * (1 - i / 14) * rand(0.85, 1.15) * v, ratio: 2.76, index: 0.8, attack: 0.001, decay: rand(0.16, 0.28), gain: 0.04, pan: rand(-0.5, 0.5) });
      }
      k.noise({ filter: "highpass", freq: 2600, attack: 0.001, decay: 0.32, gain: 0.16 });
      k.noise({ filter: "bandpass", freq: 5000, to: 1400, sweep: 0.4, q: 1, attack: 0.002, decay: 0.4, gain: 0.08 });
      [95, 91, 88, 86, 81].forEach((note, i) => k.glass(hz(note) * v, { at: 0.05 + i * 0.065, decay: 0.6, gain: 0.035 }));
      k.tone({ freq: 240 * v, to: 85, glide: 0.2, attack: 0.001, decay: 0.22, gain: 0.2, drive: 2 });
      k.tone({ freq: 110, to: 36, glide: 0.45, attack: 0.002, decay: 0.55, gain: 0.32 });
    },
  },

  /** Ultimate: uma subida curta que explode num acorde de sinos, metais suaves e purpurina. */
  ult: {
    len: 1.1,
    gain: 1.06,
    wet: 0.5,
    vary: 0.003,
    prio: 3,
    play(k, _x, v) {
      const T = 0.24;
      k.noise({ filter: "bandpass", freq: 400, to: 7000, sweep: T, q: 1.2, attack: T - 0.02, decay: 0.05, gain: 0.12 });
      k.tone({ freq: hz(62), to: hz(86), glide: T, attack: T - 0.04, decay: 0.06, gain: 0.04 });
      k.tone({ at: T, freq: 150, to: 40, glide: 0.5, attack: 0.002, decay: 0.85, gain: 0.34, wet: 0.15 });
      k.noise({ at: T, filter: "lowpass", freq: 1400, attack: 0.002, decay: 0.3, gain: 0.2, wet: 0.2 });
      [74, 81, 86, 88, 90, 93].forEach((note, i) => k.glass(hz(note) * v, { at: T + i * 0.012, decay: 1.7, gain: 0.05, pan: (i / 5 - 0.5) * 0.6 }));
      for (const note of [62, 69, 74]) horn(k, hz(note) * v, T, 0.3, 0.035, 1);
      glitter(k, { at: T + 0.1, count: 9, spread: 0.6, root: 98, gain: 0.022 });
    },
  },

  /** Turno do jogador: três sinos subindo, curtos e luminosos. */
  turn: {
    len: 0.4,
    gain: 2.08,
    wet: 0.38,
    vary: 0.003,
    prio: 2,
    play(k, _x, v) {
      [81, 86, 90].forEach((note, i) => k.glass(hz(note) * v, { at: i * 0.075, decay: 0.95, gain: 0.08 }));
      pluck(k, hz(74) * v, 0, 0.06, 0.6);
      k.noise({ filter: "bandpass", freq: 1500, to: 5000, sweep: 0.2, q: 0.8, attack: 0.1, decay: 0.15, gain: 0.03 });
    },
  },

  /** Turno inimigo: um gongo grave, com um trítono ao fundo. */
  enemyTurn: {
    len: 0.9,
    gain: 0.95,
    wet: 0.42,
    vary: 0.004,
    prio: 2,
    play(k, _x, v) {
      gong(k, 98 * v, 0, 0.2);
      k.tone({ freq: 98 * Math.SQRT2 * v, attack: 0.25, decay: 1.2, gain: 0.04 });
      k.tone({ freq: 49 * v, attack: 0.05, decay: 1.2, gain: 0.08 });
    },
  },

  // ------------------------------------------------------------ resultado e progresso

  /** Vitória: "tã-tã-tãã" de trompas e sinos, um tímpano e uma cascata de estrelas (~2 s). */
  victory: {
    len: 1.6,
    gain: 1.22,
    wet: 0.42,
    play(k) {
      horn(k, hz(69), 0, 0.06, 0.07, 0.35);
      k.glass(hz(81), { at: 0, decay: 0.7, gain: 0.05 });
      horn(k, hz(74), 0.13, 0.06, 0.07, 0.35);
      k.glass(hz(86), { at: 0.13, decay: 0.7, gain: 0.05 });
      const T = 0.27;
      for (const note of [62, 66, 69, 74]) horn(k, hz(note), T, 0.55, 0.04, 0.9);
      [86, 90, 93].forEach((note, i) => k.glass(hz(note), { at: T + i * 0.01, decay: 1.7, gain: 0.065, pan: (i - 1) * 0.3 }));
      k.tone({ at: T, freq: 78, to: 62, glide: 0.3, attack: 0.002, decay: 0.75, gain: 0.3, wet: 0.2 });
      k.noise({ at: T, filter: "lowpass", freq: 420, attack: 0.002, decay: 0.12, gain: 0.12 });
      [93, 95, 98, 100, 102, 105].forEach((note, i) => k.glass(hz(note), { at: 0.95 + i * 0.065, decay: 0.9, gain: 0.03, pan: (i / 5 - 0.5) * 0.8 }));
      k.glass(hz(98), { at: 1.4, decay: 1.6, gain: 0.05 });
      glitter(k, { at: 1.0, count: 8, spread: 0.8, root: 98, gain: 0.018 });
    },
  },

  /** Derrota: três notas menores descendo sobre um acorde escuro e um gongo abafado (~2 s). */
  defeat: {
    len: 1.6,
    gain: 1.58,
    wet: 0.42,
    play(k) {
      [69, 65, 62].forEach((note, i) => k.tone({ at: i * 0.36, freq: hz(note), type: "triangle", lowpass: 1500, lowpassTo: 600, attack: 0.02, hold: 0.15, decay: 0.95, gain: 0.12 }));
      for (const [note, detune] of [
        [50, -6],
        [53, 5],
        [57, -3],
      ] as const) {
        k.tone({ freq: hz(note), type: "sawtooth", detune, lowpass: 520, lowpassTo: 260, attack: 0.35, hold: 0.8, decay: 1.0, gain: 0.03 });
      }
      gong(k, 73, 0.72, 0.13, 1.5);
      k.glass(hz(74), { at: 0.72, decay: 1.6, gain: 0.03 });
    },
  },

  /** Estrela do resultado: um "pop" e um sino; `x` = índice (0, 1, 2…) sobe a nota. */
  star: {
    len: 0.3,
    gain: 1.89,
    wet: 0.35,
    play(k, x) {
      const i = Math.max(0, Math.min(3, Math.round(x)));
      const note = [86, 90, 93, 98][i]!;
      k.noise({ filter: "bandpass", freq: 1400 + 300 * i, q: 1.5, attack: 0.001, decay: 0.03, gain: 0.1 });
      k.tone({ freq: 420 * (1 + 0.12 * i), to: 950 * (1 + 0.12 * i), glide: 0.04, attack: 0.001, decay: 0.07, gain: 0.08 });
      k.glass(hz(note), { at: 0.02, decay: 1.0, gain: 0.09 });
      k.glass(hz(note + 12), { at: 0.02, decay: 0.5, gain: 0.025 });
      if (i >= 2) glitter(k, { at: 0.08, count: 5, spread: 0.35, root: 98, gain: 0.022 });
    },
  },

  /** Moeda/poeira estelar ganha: "plim-plim" metálico e macio. */
  reward: {
    len: 0.35,
    gain: 2.31,
    wet: 0.3,
    vary: 0.005,
    play(k, _x, v) {
      k.fm({ freq: hz(95) * v, ratio: 3.01, index: 1.2, indexDecay: 0.08, attack: 0.001, decay: 0.35, gain: 0.07 });
      k.noise({ filter: "highpass", freq: 6000, attack: 0.001, decay: 0.035, gain: 0.04 });
      k.fm({ at: 0.075, freq: hz(100) * v, ratio: 3.01, index: 1.2, indexDecay: 0.08, attack: 0.001, decay: 0.65, gain: 0.08 });
      k.noise({ at: 0.075, filter: "highpass", freq: 6000, attack: 0.001, decay: 0.035, gain: 0.04 });
      glitter(k, { at: 0.14, count: 3, spread: 0.2, root: 100, gain: 0.018 });
    },
  },

  /** Subir de nível: arpejo de harpa rápido, uma subida de ar e um acorde de sinos no topo. */
  levelUp: {
    len: 0.9,
    gain: 1.73,
    wet: 0.45,
    vary: 0.003,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 300, to: 5000, sweep: 0.36, q: 1, attack: 0.32, decay: 0.12, gain: 0.07 });
      [74, 78, 81, 86, 90, 93].forEach((note, i) => pluck(k, hz(note) * v, i * 0.05, 0.07, 0.6, (i / 5 - 0.5) * 0.5));
      const T = 0.32;
      [86, 93, 98].forEach((note, i) => k.glass(hz(note) * v, { at: T + i * 0.015, decay: 1.4, gain: 0.07 }));
      k.tone({ at: T, freq: hz(62) * v, type: "triangle", lowpass: 1200, attack: 0.02, decay: 0.9, gain: 0.08, wet: 0.2 });
      glitter(k, { at: T + 0.08, count: 7, spread: 0.6, root: 98, gain: 0.02 });
    },
  },

  /** Elixir: bolhas que sobem, um gole de líquido e um brilho que cresce. */
  elixir: {
    len: 0.8,
    gain: 3.55,
    wet: 0.34,
    vary: 0.02,
    play(k, _x, v) {
      for (let i = 0; i < 7; i++) {
        const f = rand(380, 680) * (1 + i * 0.07) * v;
        k.tone({ at: i * 0.055 + rand(0, 0.02), freq: f, to: f * 1.9, glide: 0.04, attack: 0.004, decay: 0.05, gain: 0.09, pan: rand(-0.3, 0.3), wet: 0.15 });
      }
      k.noise({ filter: "bandpass", freq: 900, q: 0.8, attack: 0.05, hold: 0.2, decay: 0.15, gain: 0.025 });
      k.tone({ at: 0.35, freq: hz(81) * v, to: hz(93) * v, glide: 0.25, attack: 0.1, decay: 0.45, gain: 0.05 });
      glitter(k, { at: 0.38, count: 6, spread: 0.35, root: 98, gain: 0.022 });
    },
  },

  /** Fase liberada: uma trava que gira (dois cliques e um "toc") e uma abertura de luz. */
  unlock: {
    len: 0.8,
    gain: 2.34,
    wet: 0.38,
    vary: 0.004,
    play(k, _x, v) {
      k.fm({ freq: 1800 * v, ratio: 1.41, index: 1, attack: 0.001, decay: 0.07, gain: 0.05, wet: 0.05 });
      k.noise({ filter: "bandpass", freq: 3000, q: 2, attack: 0.001, decay: 0.015, gain: 0.05 });
      k.fm({ at: 0.09, freq: 1350 * v, ratio: 1.41, index: 1, attack: 0.001, decay: 0.08, gain: 0.05, wet: 0.05 });
      k.noise({ at: 0.09, filter: "bandpass", freq: 2400, q: 2, attack: 0.001, decay: 0.015, gain: 0.05 });
      k.tone({ at: 0.09, freq: 210 * v, to: 120 * v, glide: 0.05, attack: 0.002, decay: 0.09, gain: 0.12, wet: 0.05 });
      k.noise({ at: 0.12, filter: "bandpass", freq: 500, to: 4200, sweep: 0.3, q: 1, attack: 0.22, decay: 0.2, gain: 0.06 });
      [86, 93, 100].forEach((note, i) => k.glass(hz(note) * v, { at: 0.3 + i * 0.045, decay: 1.3, gain: 0.06 }));
      pluck(k, hz(74) * v, 0.3, 0.06, 0.9);
    },
  },

  reveal3: reveal(3),
  reveal4: reveal(4),
  reveal5: reveal(5),
  reveal6: reveal(6),

  // ------------------------------------------------------------ camadas só da batalha

  /** A peça pousando numa casa do tabuleiro (um por pulinho do movimento). `x` = força. */
  step: { len: 0.08, gain: 1.88, wet: 0.06, vary: 0.04, prio: -2, play: (k, x, v) => step(k, x, v, 0) },

  /** Investida corpo a corpo: o ar cortado antes do golpe. */
  swing: {
    len: 0.15,
    gain: 4.09,
    wet: 0.1,
    vary: 0.06,
    prio: -1,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 500 * v, to: 2600 * v, sweep: 0.12, q: 2.2, attack: 0.08, decay: 0.07, gain: 0.2 });
      k.tone({ freq: 700 * v, to: 1300 * v, glide: 0.12, attack: 0.06, decay: 0.06, gain: 0.02 });
    },
  },

  /** Raio dourado: um "plim" metálico radiante e um sopro brilhante. */
  gold: {
    len: 0.35,
    gain: 2.21,
    wet: 0.34,
    vary: 0.006,
    play(k, _x, v) {
      k.fm({ freq: hz(91) * v, ratio: 1.41, index: 2.6, indexDecay: 0.1, attack: 0.002, decay: 0.6, gain: 0.08 });
      k.fm({ at: 0.04, freq: hz(98) * v, ratio: 1.41, index: 1.8, attack: 0.002, decay: 0.5, gain: 0.05, pan: 0.3 });
      k.noise({ filter: "bandpass", freq: 1200, to: 6000, sweep: 0.15, q: 1.5, attack: 0.02, decay: 0.15, gain: 0.14 });
      k.tone({ freq: hz(67) * v, type: "triangle", lowpass: 1500, attack: 0.005, decay: 0.3, gain: 0.1 });
    },
  },

  /** Raio sombrio: um zumbido grave que treme e um chiado escuro. */
  darkBeam: {
    len: 0.45,
    gain: 0.89,
    wet: 0.3,
    vary: 0.03,
    play(k, _x, v) {
      k.tone({ freq: hz(50) * v, to: hz(43) * v, type: "sawtooth", lowpass: 1400, lowpassTo: 300, attack: 0.01, hold: 0.12, decay: 0.3, gain: 0.12, vibrato: 24, depth: 40 });
      k.tone({ freq: hz(51) * v, to: hz(44) * v, type: "sawtooth", lowpass: 1400, lowpassTo: 300, attack: 0.01, hold: 0.12, decay: 0.3, gain: 0.1 });
      k.noise({ filter: "bandpass", freq: 1500, to: 400, q: 1.4, attack: 0.01, hold: 0.1, decay: 0.25, gain: 0.18 });
      k.tone({ freq: 62, attack: 0.02, hold: 0.1, decay: 0.3, gain: 0.16 });
    },
  },

  /** Flecha cravando: ponta que estala e um "toc" de madeira. `x` = peso. */
  pierce: {
    len: 0.15,
    gain: 0.95,
    wet: 0.08,
    vary: 0.05,
    play(k, x, v) {
      const g = 0.7 + 0.3 * x;
      k.noise({ filter: "bandpass", freq: 2800 * v, q: 1.5, attack: 0.001, decay: 0.045, gain: 0.4 * g });
      k.tone({ freq: 440 * v, to: 250 * v, glide: 0.04, type: "triangle", attack: 0.001, decay: 0.09, gain: 0.35 * g });
      k.tone({ freq: 125 * v, to: 60, glide: 0.1, attack: 0.002, decay: 0.16 + 0.1 * x, gain: 0.3 * (0.5 + x) });
    },
  },

  /** Impacto de energia (feixe, magia, ouro): pancada com chiado e cristais. `x` = peso. */
  burst: {
    len: 0.3,
    gain: 0.68,
    wet: 0.22,
    vary: 0.04,
    play(k, x, v) {
      const g = 0.7 + 0.3 * x;
      k.tone({ freq: 270 * v, to: 80, glide: 0.12, attack: 0.001, decay: 0.2 + 0.1 * x, gain: 0.42 * g, drive: 1.8 });
      k.tone({ freq: 100, to: 45, glide: 0.2, attack: 0.002, decay: 0.25 + 0.15 * x, gain: 0.25 * (0.5 + x) });
      k.noise({ filter: "highpass", freq: 2600, attack: 0.001, decay: 0.14, gain: 0.25 * g });
      k.fm({ freq: 1500 * v, ratio: 2.76, index: 2, attack: 0.001, decay: 0.28, gain: 0.07 * g });
    },
  },

  /** Golpe parado pelo escudo: um "tim" metálico. */
  block: {
    len: 0.2,
    gain: 1.2,
    wet: 0.2,
    vary: 0.03,
    play(k, _x, v) {
      k.fm({ freq: 2100 * v, ratio: 1.41, index: 2, indexDecay: 0.05, attack: 0.001, decay: 0.38, gain: 0.12 });
      k.fm({ freq: 3170 * v, ratio: 2.76, index: 1, attack: 0.001, decay: 0.25, gain: 0.06 });
      k.noise({ filter: "highpass", freq: 3000, attack: 0.001, decay: 0.03, gain: 0.16 });
      k.tone({ freq: 300 * v, to: 180, glide: 0.05, attack: 0.001, decay: 0.09, gain: 0.2 });
    },
  },

  /** Empurrão: a peça desliza (sopro grave) e assenta. */
  push: {
    len: 0.25,
    gain: 1.03,
    wet: 0.08,
    vary: 0.05,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 250 * v, to: 900 * v, sweep: 0.12, q: 1.2, attack: 0.06, decay: 0.07, gain: 0.24 });
      k.tone({ at: 0.12, freq: 130 * v, to: 72, glide: 0.07, attack: 0.002, decay: 0.13, gain: 0.3 });
      k.noise({ at: 0.12, filter: "lowpass", freq: 600, attack: 0.001, decay: 0.05, gain: 0.18 });
    },
  },

  /** Teletransporte: um deslize de vidro que sobe e um "plop" de chegada. */
  teleport: {
    len: 0.3,
    gain: 2.49,
    wet: 0.35,
    vary: 0.02,
    play(k, _x, v) {
      k.tone({ freq: 300 * v, to: 2400 * v, glide: 0.14, attack: 0.01, decay: 0.16, gain: 0.07, vibrato: 18, depth: 40 });
      k.noise({ filter: "bandpass", freq: 800, to: 6000, sweep: 0.14, q: 4, attack: 0.08, decay: 0.08, gain: 0.12 });
      k.glass(hz(93) * v, { at: 0.13, decay: 0.6, gain: 0.07 });
      k.tone({ at: 0.13, freq: 1200 * v, to: 600 * v, glide: 0.05, attack: 0.001, decay: 0.06, gain: 0.06 });
    },
  },

  /** Veneno: chiado e bolhas graves com um tom azedo. */
  poison: {
    len: 0.4,
    gain: 1.62,
    wet: 0.2,
    vary: 0.04,
    play(k, _x, v) {
      k.noise({ filter: "highpass", freq: 3500, attack: 0.03, hold: 0.1, decay: 0.3, gain: 0.08 });
      for (let i = 0; i < 5; i++) {
        const f = rand(180, 320) * v;
        k.tone({ at: i * 0.06 + rand(0, 0.02), freq: f, to: f * 1.6, glide: 0.05, lowpass: 1200, attack: 0.004, decay: 0.07, gain: 0.12 });
      }
      k.fm({ freq: hz(58) * v, ratio: 1.07, index: 1, attack: 0.02, decay: 0.45, gain: 0.05 });
    },
  },

  /** Bônus: três sininhos que sobem e um brilho de ar. */
  buff: {
    len: 0.35,
    gain: 2.5,
    wet: 0.4,
    vary: 0.004,
    play(k, _x, v) {
      [86, 90, 95].forEach((note, i) => k.glass(hz(note) * v, { at: i * 0.045, decay: 0.7, gain: 0.05 }));
      k.noise({ filter: "bandpass", freq: 2000, to: 7000, sweep: 0.2, q: 1, attack: 0.1, decay: 0.15, gain: 0.04 });
    },
  },

  /** Poder de Despertar: o brilho do bônus com um acorde e purpurina. */
  awaken: {
    len: 0.7,
    gain: 2.09,
    wet: 0.45,
    vary: 0.003,
    prio: 1,
    play(k, _x, v) {
      [79, 83, 86, 91].forEach((note, i) => k.glass(hz(note) * v, { at: i * 0.05, decay: 1.1, gain: 0.06 }));
      k.tone({ freq: hz(67) * v, attack: 0.1, hold: 0.15, decay: 0.7, gain: 0.05 });
      k.noise({ filter: "bandpass", freq: 1500, to: 8000, sweep: 0.35, q: 1, attack: 0.2, decay: 0.2, gain: 0.05 });
      glitter(k, { at: 0.2, count: 6, spread: 0.5, root: 98, gain: 0.02 });
    },
  },

  /** Ação devolvida (Caçada): um "tlim-tlim" de recarga. */
  refund: {
    len: 0.3,
    gain: 2.07,
    wet: 0.25,
    vary: 0.004,
    play(k, _x, v) {
      k.fm({ freq: hz(88) * v, ratio: 2, index: 0.8, attack: 0.002, decay: 0.3, gain: 0.07 });
      k.fm({ at: 0.06, freq: hz(93) * v, ratio: 2, index: 0.8, attack: 0.002, decay: 0.5, gain: 0.08 });
      k.noise({ filter: "bandpass", freq: 2500, to: 5000, q: 1, attack: 0.02, decay: 0.08, gain: 0.03 });
    },
  },

  /** Provocação: um sopro de trompa grave e um "clang" de escudo. */
  taunt: {
    len: 0.4,
    gain: 1.66,
    wet: 0.2,
    vary: 0.02,
    play(k, _x, v) {
      for (const detune of [-10, 10]) {
        k.tone({ freq: hz(55) * v, detune, type: "sawtooth", lowpass: 450, lowpassTo: 1600, lowpassTime: 0.08, attack: 0.03, hold: 0.12, decay: 0.22, gain: 0.06, vibrato: 6, depth: 18 });
      }
      k.fm({ freq: 520 * v, ratio: 1.41, index: 2.5, attack: 0.001, decay: 0.32, gain: 0.08 });
      k.noise({ filter: "bandpass", freq: 1800, q: 1.5, attack: 0.001, decay: 0.03, gain: 0.08 });
    },
  },

  /** Inimigo surgindo: um inchaço sombrio que pousa com um baque. */
  spawn: {
    len: 0.45,
    gain: 0.94,
    wet: 0.3,
    vary: 0.03,
    play(k, _x, v) {
      k.noise({ filter: "lowpass", freq: 200, to: 1800, sweep: 0.25, attack: 0.22, decay: 0.15, gain: 0.2 });
      k.tone({ freq: hz(38) * v, to: hz(50) * v, glide: 0.25, type: "sawtooth", lowpass: 420, attack: 0.2, decay: 0.3, gain: 0.08 });
      k.tone({ at: 0.24, freq: 120 * v, to: 50, glide: 0.2, attack: 0.002, decay: 0.3, gain: 0.3 });
      k.noise({ at: 0.24, filter: "lowpass", freq: 900, attack: 0.002, decay: 0.15, gain: 0.16 });
    },
  },

  /** Chefe mudando de fase: gongo, um sopro sombrio que sobe e um baque com cluster dissonante. */
  bossPhase: {
    len: 1.2,
    gain: 1.11,
    wet: 0.42,
    vary: 0.004,
    prio: 3,
    play(k, _x, v) {
      k.noise({ filter: "bandpass", freq: 150, to: 2500, sweep: 0.35, q: 1.2, attack: 0.33, decay: 0.05, gain: 0.12 });
      for (const note of [38, 39, 45]) k.tone({ freq: hz(note) * v, type: "sawtooth", lowpass: 300, lowpassTo: 900, attack: 0.3, hold: 0.3, decay: 0.8, gain: 0.05 });
      gong(k, 82 * v, 0.35, 0.18, 2);
      k.tone({ at: 0.35, freq: 120, to: 38, glide: 0.5, attack: 0.002, decay: 0.8, gain: 0.3, wet: 0.15 });
    },
  },

  /** Giro do tabuleiro: catraca de engrenagem e pedra arrastando. */
  rotate: {
    len: 0.35,
    gain: 1.69,
    wet: 0.15,
    vary: 0.03,
    play(k, _x, v) {
      for (let i = 0; i < 6; i++) {
        k.tone({ at: i * 0.055, freq: 900 * (1 - i * 0.04) * v, type: "square", lowpass: 2400, attack: 0.001, decay: 0.03, gain: 0.03 });
        k.noise({ at: i * 0.055, filter: "bandpass", freq: 2600, q: 3, attack: 0.001, decay: 0.015, gain: 0.06 });
      }
      k.noise({ filter: "bandpass", freq: 300, to: 1100, sweep: 0.3, q: 1.2, attack: 0.15, decay: 0.17, gain: 0.12 });
      k.tone({ freq: 70, to: 92, glide: 0.3, type: "triangle", attack: 0.1, decay: 0.25, gain: 0.12 });
    },
  },

  /** Atordoado: um "bonk" e passarinhos tontos. */
  stun: {
    len: 0.35,
    gain: 1.61,
    wet: 0.2,
    vary: 0.03,
    play(k, _x, v) {
      k.tone({ freq: 170 * v, to: 95, glide: 0.08, attack: 0.001, decay: 0.12, gain: 0.2 });
      k.tone({ freq: 680 * v, to: 520 * v, glide: 0.05, type: "triangle", attack: 0.001, decay: 0.07, gain: 0.06 });
      for (let i = 0; i < 3; i++) {
        const f = 2600 * (1 - i * 0.06) * v;
        k.tone({ at: 0.07 + i * 0.09, freq: f, to: f * 0.78, glide: 0.06, attack: 0.005, decay: 0.07, gain: 0.04, vibrato: 40, depth: 60, pan: (i - 1) * 0.4 });
      }
    },
  },

  /** Supernova do Órion: a ultimate com um estrondo e um ronco que se arrastam. */
  nova: {
    len: 1.4,
    gain: 1.06,
    wet: 0.5,
    prio: 3,
    play(k, x, v) {
      RECIPES.ult.play(k, x, v);
      k.tone({ at: 0.24, freq: 90, to: 30, glide: 0.9, attack: 0.003, decay: 1.4, gain: 0.2, wet: 0.1 });
      k.noise({ at: 0.24, filter: "lowpass", freq: 170, attack: 0.05, decay: 1.4, gain: 0.3, wet: 0.1 });
      glitter(k, { at: 0.5, count: 8, spread: 0.8, root: 103, gain: 0.018 });
    },
  },

  /** A energia da ultimate sendo sugada: um sopro que sobe e aperta até a liberação, sobre um grave. */
  ultRise: {
    len: 0.55,
    gain: 0.9,
    wet: 0.4,
    vary: 0.01,
    prio: 2,
    play(k, _x, v) {
      const T = 0.48;
      k.noise({ filter: "bandpass", freq: 250, to: 5200, sweep: T, q: 1.6, attack: T - 0.03, decay: 0.06, gain: 0.14 });
      k.tone({ freq: hz(45) * v, to: hz(69) * v, glide: T, type: "sawtooth", lowpass: 300, lowpassTo: 2600, lowpassTime: T, attack: T - 0.05, decay: 0.08, gain: 0.05 });
      k.tone({ freq: hz(33) * v, attack: 0.2, hold: 0.2, decay: 0.15, gain: 0.12 });
    },
  },

  /**
   * O primeiro golpe da ultimate: estrondo de cinema. Estalo seco, um grave que despenca, a cauda de
   * pedra rolando e sinos por cima.
   */
  ultHit: {
    len: 0.9,
    gain: 1,
    wet: 0.35,
    vary: 0.02,
    prio: 3,
    play(k, _x, v) {
      impact(k, 1, v, { tone: 0.85, level: 0.9 });
      k.noise({ filter: "highpass", freq: 3000, attack: 0.001, decay: 0.05, gain: 0.25 });
      k.tone({ freq: 95 * v, to: 28, glide: 0.7, attack: 0.002, decay: 1, gain: 0.42, drive: 1.6, wet: 0.1 });
      k.noise({ filter: "lowpass", freq: 260, to: 90, sweep: 0.8, attack: 0.004, decay: 0.85, gain: 0.34, wet: 0.2 });
      k.noise({ at: 0.03, filter: "bandpass", freq: 900, to: 300, sweep: 0.5, q: 0.8, attack: 0.01, decay: 0.5, gain: 0.12 });
      [86, 93, 98].forEach((note, i) => k.glass(hz(note) * v, { at: 0.02 + i * 0.015, decay: 1.1, gain: 0.035, pan: (i - 1) * 0.4 }));
    },
  },
};

/** A peça pousando: corpo de pedra-vidro, um "tum" e um clique. */
function step(k: Kit, x: number, v: number, at: number): void {
  const g = 0.55 + 0.45 * clamp01(x);
  k.tone({ at, freq: 540 * v, to: 380 * v, glide: 0.03, attack: 0.001, decay: 0.06, gain: 0.07 * g });
  k.tone({ at, freq: 165 * v, to: 110 * v, glide: 0.05, attack: 0.002, decay: 0.08, gain: 0.12 * g });
  k.noise({ at, filter: "bandpass", freq: 2200 * v, q: 1.4, attack: 0.001, decay: 0.02, gain: 0.05 * g });
}

function play(key: Sound | Cue, x: number, opts: { when?: number; group: FxGroup; gain?: number }): void {
  const recipe = RECIPES[key];
  const v = 1 + (Math.random() * 2 - 1) * (recipe.vary ?? 0);
  fx((k) => recipe.play(k, x, v), { when: opts.when, gain: recipe.gain * (opts.gain ?? 1), wet: recipe.wet, group: opts.group });
}

const soundOn = () => useMeta.getState().save.settings.sound;

/** Chamado no primeiro toque: cria o contexto de áudio dentro do gesto, como o iOS pede. */
export function unlockAudio(): void {
  unlockSynth();
}

/** Último disparo de cada som da interface: dois toques no mesmo instante tocam uma vez só. */
const lastUi = new Map<string, number>();
/** Estrelas seguidas sobem de nota sozinhas. */
const starRun = { index: -1, at: 0 };

/**
 * Toca um som. `index` vale para "star" (0, 1, 2… sobe a nota) e "hit" (peso 0–1); sem ele, as
 * estrelas tocadas em sequência (até 1,5 s entre uma e outra) sobem sozinhas.
 */
export function sfx(name: Sound, index?: number): void {
  if (!soundOn()) return;
  try {
    const now = performance.now();
    const id = index === undefined ? name : `${name}:${index}`;
    if (now - (lastUi.get(id) ?? -Infinity) < 40) return;
    lastUi.set(id, now);
    let x = index ?? 0.5;
    if (name === "star") {
      starRun.index = index ?? (now - starRun.at < 1500 ? starRun.index + 1 : 0);
      starRun.at = now;
      x = starRun.index;
    }
    play(name, x, { group: "ui" });
  } catch {
    // Áudio indisponível: o jogo continua mudo.
  }
}

/** Estrela `i` do resultado (0, 1, 2…): cada uma uma nota acima. */
export function sfxStar(i: number): void {
  sfx("star", i);
}

// ------------------------------------------------------------------ batalha

interface Voice {
  key: Sound | Cue;
  start: number;
  end: number;
}

/** Vozes da batalha agendadas (no relógio do áudio). */
let voices: Voice[] = [];
/** O mesmo som no máximo 2 vezes dentro de 60 ms; no máximo 5 vozes densas ao mesmo tempo. */
const SAME_WINDOW = 0.06;
const SAME_MAX = 2;
const MAX_VOICES = 5;

function cue(key: Sound | Cue, when: number, x = 0.5): void {
  const recipe = RECIPES[key];
  voices = voices.filter((voice) => voice.end > audioNow());
  const same = voices.filter((voice) => voice.key === key && Math.abs(voice.start - when) < SAME_WINDOW).length;
  if (same >= SAME_MAX) return;
  const busy = voices.filter((voice) => voice.start <= when + 0.01 && voice.end > when).length;
  if (busy >= MAX_VOICES + (recipe.prio ?? 0)) return;
  voices.push({ key, start: when, end: when + recipe.len });
  // A segunda cópia do mesmo som no mesmo instante entra mais baixa, e cada voz já soando abaixa
  // a nova um pouco: a mistura soma sem estourar.
  play(key, x, { when, group: "battle", gain: (same ? 0.6 : 1) * Math.pow(0.88, busy) });
}

const ATTACK: Record<FxStyle, Sound | Cue> = {
  melee: "swing",
  shot: "shot",
  beam: "beam",
  magic: "magic",
  gold: "gold",
  dark: "dark",
};

/** O impacto do dano segue o estilo do ataque que o causou. */
const IMPACT: Record<FxStyle, Sound | Cue> = {
  melee: "hit",
  dark: "hit",
  shot: "pierce",
  beam: "burst",
  magic: "burst",
  gold: "burst",
};

/**
 * Sons de uma leva de eventos da batalha, cada um agendado no instante em que a animação dele começa
 * (`at`, em `performance.now()`), para o som andar junto com a cena.
 */
/** `at` já na hora da página; `rate`: a velocidade da batalha (os passos de um movimento se aproximam). */
export function battleSfx(items: { at: number; event: BattleEvent }[], rate = 1): void {
  if (!soundOn()) return;
  try {
    let style: FxStyle | null = null;
    let styleAt = -Infinity;
    // O primeiro dano depois da ultimate ganha o estrondo dela.
    let ultHit = false;
    for (const { at, event } of items) {
      const when = audioTimeOf(at);
      switch (event.t) {
        case "move":
          // Um "toc" por casa, no pouso de cada pulinho (110 ms por casa, como a cena).
          for (let i = 1; i < event.path.length; i++) cue("step", audioTimeOf(at + (110 * i) / rate), i === event.path.length - 1 ? 1 : 0.5);
          break;
        case "attack":
          style = event.style;
          styleAt = at;
          cue(ATTACK[event.style], when);
          break;
        case "beam":
          style = event.style;
          styleAt = at;
          // A flecha já soou no disparo; os outros feixes têm som próprio.
          if (event.style !== "shot") cue(event.style === "dark" ? "darkBeam" : "beam", when);
          break;
        case "damage": {
          const recent = style && at - styleAt < 1500 ? style : null;
          if (event.blocked > 0) cue("block", when);
          if (event.amount > 0) cue(recent ? IMPACT[recent] : "hit", when, clamp01((event.amount - 1) / 5) * (event.blocked > 0 ? 0.6 : 1));
          if (event.amount > 0 && ultHit) {
            cue("ultHit", when);
            ultHit = false;
          }
          break;
        }
        case "heal":
          cue("heal", when);
          break;
        case "push":
          cue("push", when);
          break;
        case "bump":
          cue("bump", when);
          break;
        case "teleport":
          cue("teleport", when);
          break;
        case "death":
          cue("death", when);
          break;
        case "poison":
          cue("poison", when);
          break;
        case "buff":
          cue(/escudo/i.test(event.label) ? "shield" : "buff", when);
          break;
        case "awaken":
          cue("awaken", when);
          break;
        case "ult":
          cue("ult", when);
          // O sopro sobe até a liberação, que vem `ULT_RELEASE_MS` antes do golpe.
          cue("ultRise", audioTimeOf(at + (ULT_WINDUP_MS - ULT_RELEASE_MS - 500) / rate));
          ultHit = true;
          break;
        case "supernova":
        case "collapse":
          cue("nova", when);
          break;
        case "refund":
          cue("refund", when);
          break;
        case "taunt":
          cue("taunt", when);
          break;
        case "spawn":
          cue("spawn", when);
          break;
        case "bossPhase":
          cue("bossPhase", when);
          break;
        case "rotate":
          cue("rotate", when);
          break;
        case "stun":
          cue("stun", when);
          break;
        case "phase":
          // Vitória e derrota tocam no resultado (`sfx`); aqui só a virada de turno.
          if (event.phase === "player") cue("turn", when);
          else if (event.phase === "enemy") cue("enemyTurn", when);
          break;
        case "intent":
          break;
      }
    }
  } catch {
    // Áudio indisponível: a batalha continua muda.
  }
}

/** Cala os sons da batalha já agendados (ao sair da luta). */
export function stopBattleSfx(): void {
  voices = [];
  silenceFx("battle");
}
