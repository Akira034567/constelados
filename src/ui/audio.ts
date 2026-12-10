import { useMeta } from "../store/meta";

/**
 * Sintetizador do Observatório: sinos, harpa, acordes, sopros e batidas feitos na hora com WebAudio,
 * sem arquivos. Tudo passa por um reverb de sala grande (gerado na hora) e por um "barramento" por
 * sequência: pular a cinemática corta o barramento e cala o que já estava agendado.
 *
 * Nada aqui lança: sem áudio (navegador antigo, contexto suspenso, som desligado), segue mudo.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let wet: ConvolverNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

const enabled = () => useMeta.getState().save.settings.sound;

/** Cria o contexto dentro de um gesto do jogador (exigência do iOS) ou o retoma. */
export function unlockSynth(): void {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      // Um limitador suave: acordes grandes não estouram no alto-falante do celular.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      master.connect(limiter).connect(ctx.destination);
      wet = ctx.createConvolver();
      wet.buffer = impulse(ctx, 2.6, 2.4);
      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.42;
      wet.connect(wetGain).connect(master);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Resposta de impulso de uma sala: ruído que decai, um pouco diferente em cada canal. */
function impulse(audio: AudioContext, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(audio.sampleRate * seconds);
  const buffer = audio.createBuffer(2, length, audio.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
  }
  return buffer;
}

// ------------------------------------------------------------------ barramento

export interface Bus {
  readonly node: GainNode | null;
  /** Corta tudo o que passa por aqui (com uma rampa curta, sem estalo). */
  stop(): void;
}

const SILENT: Bus = { node: null, stop() {} };

/** Um barramento novo, ligado ao master e ao reverb. */
export function bus(): Bus {
  if (!ctx || !master || !wet) return SILENT;
  try {
    const node = ctx.createGain();
    node.connect(master);
    const send = ctx.createGain();
    send.gain.value = 1;
    node.connect(send).connect(wet);
    return {
      node,
      stop() {
        try {
          const t = ctx!.currentTime;
          node.gain.cancelScheduledValues(t);
          node.gain.setValueAtTime(node.gain.value, t);
          node.gain.linearRampToValueAtTime(0, t + 0.08);
          setTimeout(() => node.disconnect(), 400);
        } catch {
          // já desligado
        }
      },
    };
  } catch {
    return SILENT;
  }
}

/** Barramento padrão para sons soltos (fora de uma sequência). */
let loose: Bus | null = null;
const out = (b?: Bus) => (b?.node ? b.node : (loose ??= bus()).node);

/** Toca `fn` se houver áudio e som ligado; `at` em segundos a partir de agora. */
function play(b: Bus | undefined, fn: (audio: AudioContext, dest: AudioNode, t: number) => void, at = 0): void {
  if (!ctx || !enabled()) return;
  const dest = out(b);
  if (!dest) return;
  try {
    fn(ctx, dest, ctx.currentTime + Math.max(0, at) + 0.01);
  } catch {
    // Sem áudio: segue mudo.
  }
}

export const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Pentatônica maior a partir de `root` (MIDI): grau → nota. */
export const pentatonic = (root: number, step: number) => root + [0, 2, 4, 7, 9][((step % 5) + 5) % 5]! + 12 * Math.floor(step / 5);

function envelope(audio: AudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

// ------------------------------------------------------------------ vozes

interface Voice {
  at?: number;
  gain?: number;
  bus?: Bus;
}

/** Sino de vidro: parciais inarmônicas que somem em tempos diferentes. */
export function bell(freq: number, { at = 0, gain = 0.22, decay = 2.2, bus: b }: Voice & { decay?: number } = {}): void {
  play(
    b,
    (audio, dest, t) => {
      const partials: [number, number, number][] = [
        [1, 1, 1],
        [2.01, 0.42, 0.6],
        [2.76, 0.28, 0.45],
        [5.4, 0.12, 0.22],
      ];
      for (const [ratio, level, life] of partials) {
        const osc = audio.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq * ratio, t);
        const env = envelope(audio, t, gain * level, 0.004, decay * life);
        osc.connect(env).connect(dest);
        osc.start(t);
        osc.stop(t + decay * life + 0.1);
      }
    },
    at,
  );
}

/** Corda de harpa: triângulo com filtro que fecha. */
export function harp(freq: number, { at = 0, gain = 0.2, bus: b }: Voice = {}): void {
  play(
    b,
    (audio, dest, t) => {
      const osc = audio.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      const filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(freq * 8, t);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.9);
      const env = envelope(audio, t, gain, 0.003, 1.4);
      osc.connect(filter).connect(env).connect(dest);
      osc.start(t);
      osc.stop(t + 1.6);
    },
    at,
  );
}

/** Acorde que cresce: serras desafinadas atrás de um passa-baixa que abre. */
export function pad(notes: number[], { at = 0, gain = 0.07, attack = 0.8, hold = 1.2, release = 1.8, bright = 2400, bus: b }: Voice & { attack?: number; hold?: number; release?: number; bright?: number } = {}): void {
  play(
    b,
    (audio, dest, t) => {
      const filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.7;
      filter.frequency.setValueAtTime(300, t);
      filter.frequency.exponentialRampToValueAtTime(bright, t + attack);
      filter.frequency.exponentialRampToValueAtTime(500, t + attack + hold + release);
      const env = audio.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain, t + attack);
      env.gain.setValueAtTime(gain, t + attack + hold);
      env.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
      filter.connect(env).connect(dest);
      const end = t + attack + hold + release + 0.1;
      for (const note of notes) {
        for (const detune of [-7, 0, 7]) {
          const osc = audio.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(midi(note), t);
          osc.detune.setValueAtTime(detune, t);
          osc.connect(filter);
          osc.start(t);
          osc.stop(end);
        }
      }
    },
    at,
  );
}

function noise(audio: AudioContext, t: number, duration: number): AudioBufferSourceNode {
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  src.start(t, Math.random());
  src.stop(t + duration + 0.05);
  return src;
}

/** Sopro de vento: ruído num passa-banda que varre de `from` a `to` Hz. */
export function whoosh({ at = 0, gain = 0.18, duration = 0.9, from = 300, to = 2400, bus: b }: Voice & { duration?: number; from?: number; to?: number } = {}): void {
  play(
    b,
    (audio, dest, t) => {
      if (!noiseBuffer) return;
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(from, t);
      filter.frequency.exponentialRampToValueAtTime(to, t + duration);
      const env = audio.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain, t + duration * 0.55);
      env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      noise(audio, t, duration).connect(filter).connect(env).connect(dest);
    },
    at,
  );
}

/** Pancada grave (pouso, supernova): seno que despenca e um estalo de ruído. */
export function boom({ at = 0, gain = 0.5, bus: b }: Voice = {}): void {
  play(
    b,
    (audio, dest, t) => {
      const osc = audio.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(130, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.5);
      const env = envelope(audio, t, gain, 0.005, 0.9);
      osc.connect(env).connect(dest);
      osc.start(t);
      osc.stop(t + 1);
      if (noiseBuffer) {
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 900;
        const crack = envelope(audio, t, gain * 0.5, 0.002, 0.25);
        noise(audio, t, 0.3).connect(filter).connect(crack).connect(dest);
      }
    },
    at,
  );
}

/** Coração batendo: "tum-tum" grave. */
export function heartbeat({ at = 0, gain = 0.55, bus: b }: Voice = {}): void {
  for (const [offset, level] of [
    [0, 1],
    [0.2, 0.7],
  ] as const) {
    play(
      b,
      (audio, dest, t) => {
        const osc = audio.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(82, t);
        osc.frequency.exponentialRampToValueAtTime(46, t + 0.16);
        const env = envelope(audio, t, gain * level, 0.006, 0.22);
        osc.connect(env).connect(dest);
        osc.start(t);
        osc.stop(t + 0.3);
      },
      at + offset,
    );
  }
}

/** Purpurina: sininhos agudos e rápidos, aleatórios numa pentatônica. */
export function sparkle({ at = 0, gain = 0.06, count = 8, spread = 0.6, root = 96, bus: b }: Voice & { count?: number; spread?: number; root?: number } = {}): void {
  for (let i = 0; i < count; i++) {
    const step = Math.floor(Math.random() * 8);
    bell(midi(pentatonic(root, step)), { at: at + (i / count) * spread + Math.random() * 0.04, gain, decay: 0.7, bus: b });
  }
}

/** Clique de engrenagem (o telescópio subindo um dente). */
export function tick(step: number, { at = 0, gain = 0.12, bus: b }: Voice = {}): void {
  play(
    b,
    (audio, dest, t) => {
      const osc = audio.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(midi(pentatonic(72, step)), t);
      const filter = audio.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 600;
      const env = envelope(audio, t, gain, 0.002, 0.07);
      osc.connect(filter).connect(env).connect(dest);
      osc.start(t);
      osc.stop(t + 0.1);
    },
    at,
  );
}

/** Subida de tensão: ruído com filtro que abre e um tom que sobe. */
export function riser({ at = 0, gain = 0.14, duration = 1, bus: b }: Voice & { duration?: number } = {}): void {
  whoosh({ at, gain, duration, from: 200, to: 6000, bus: b });
  play(
    b,
    (audio, dest, t) => {
      const osc = audio.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + duration);
      const env = audio.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain * 0.5, t + duration * 0.9);
      env.gain.exponentialRampToValueAtTime(0.0001, t + duration + 0.05);
      osc.connect(env).connect(dest);
      osc.start(t);
      osc.stop(t + duration + 0.1);
    },
    at,
  );
}

/** Ronco grave que dura (o céu apagando antes da ★6). */
export function rumble({ at = 0, gain = 0.2, duration = 1, bus: b }: Voice & { duration?: number } = {}): void {
  play(
    b,
    (audio, dest, t) => {
      if (!noiseBuffer) return;
      const filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 140;
      const env = audio.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain, t + 0.15);
      env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      noise(audio, t, duration).connect(filter).connect(env).connect(dest);
    },
    at,
  );
}

/** Notas em sequência (arpejo) com sino ou harpa. */
export function arpeggio(notes: number[], { at = 0, step = 0.09, gain = 0.18, voice = "bell", bus: b }: Voice & { step?: number; voice?: "bell" | "harp" } = {}): void {
  notes.forEach((n, i) => (voice === "harp" ? harp : bell)(midi(n), { at: at + i * step, gain, bus: b }));
}
