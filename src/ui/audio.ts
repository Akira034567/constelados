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

/** Parciais do sino de vidro: razão de frequência, nível e quanto dura (fração do decaimento). */
const GLASS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [2.01, 0.42, 0.6],
  [2.76, 0.28, 0.45],
  [5.4, 0.12, 0.22],
];

/** Sino de vidro: parciais inarmônicas que somem em tempos diferentes. */
export function bell(freq: number, { at = 0, gain = 0.22, decay = 2.2, bus: b }: Voice & { decay?: number } = {}): void {
  play(
    b,
    (audio, dest, t) => {
      for (const [ratio, level, life] of GLASS) {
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

// ------------------------------------------------------------------ efeitos (interface e batalha)

/**
 * Efeitos curtos, desenhados em camadas: cada camada é um tom (com deslize, filtro, vibrato,
 * saturação), uma FM (sinos, metal, vidro), um ruído filtrado (sopros, estalos) ou um sino de vidro,
 * com envelope próprio. Os efeitos saem por grupos ("ui" e "battle"), cada um com o seu envio para o
 * reverb; o grupo da batalha pode ser calado de uma vez (sair da luta corta o que estava agendado).
 */
export type FxGroup = "ui" | "battle";

interface Route {
  dry: GainNode;
  send: GainNode;
}

const groups = new Map<FxGroup, Route>();
let fxBus: GainNode | null = null;

/** Faixa (em unidades do barramento) que o clipador cobre; acima disso, satura no teto. */
const SAFETY_RANGE = 4;
/** Até aqui o clipador é transparente (≈ -8 dBFS na saída, acima do pico de qualquer efeito sozinho). */
const SAFETY_KNEE = 0.7;

/** Curva do clipador: identidade até o joelho, depois uma saturação suave (tanh) até o teto 1. */
function safetyCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(8193);
  for (let i = 0; i < curve.length; i++) {
    const a = ((i / (curve.length - 1)) * 2 - 1) * SAFETY_RANGE;
    const m = Math.abs(a);
    const y = m <= SAFETY_KNEE ? m : SAFETY_KNEE + (1 - SAFETY_KNEE) * Math.tanh((m - SAFETY_KNEE) / (1 - SAFETY_KNEE));
    curve[i] = (Math.sign(a) * y) / SAFETY_RANGE;
  }
  return curve;
}

/**
 * Entrada comum dos efeitos, com um clipador suave de segurança: só age quando muitos sons se somam
 * (o limitador do master é macio e deixa picos passarem). O Observatório não passa por aqui.
 */
function fxInput(): GainNode | null {
  if (!ctx || !master) return null;
  if (!fxBus) {
    fxBus = ctx.createGain();
    const down = ctx.createGain();
    down.gain.value = 1 / SAFETY_RANGE;
    const shaper = ctx.createWaveShaper();
    shaper.curve = safetyCurve();
    shaper.oversample = "2x";
    const up = ctx.createGain();
    up.gain.value = SAFETY_RANGE;
    fxBus.connect(down).connect(shaper).connect(up).connect(master);
  }
  return fxBus;
}

function route(name: FxGroup): Route | null {
  const input = fxInput();
  if (!ctx || !input || !wet) return null;
  let r = groups.get(name);
  if (!r) {
    const dry = ctx.createGain();
    dry.connect(input);
    const send = ctx.createGain();
    send.connect(wet);
    r = { dry, send };
    groups.set(name, r);
  }
  return r;
}

/** Cala um grupo (com uma rampa curta, sem estalo), inclusive o que já estava agendado. */
export function silenceFx(name: FxGroup): void {
  const r = groups.get(name);
  if (!r || !ctx) return;
  groups.delete(name);
  try {
    const t = ctx.currentTime;
    for (const node of [r.dry, r.send]) {
      node.gain.cancelScheduledValues(t);
      node.gain.setValueAtTime(node.gain.value, t);
      node.gain.linearRampToValueAtTime(0, t + 0.06);
    }
    setTimeout(() => {
      r.dry.disconnect();
      r.send.disconnect();
    }, 300);
  } catch {
    // já desligado
  }
}

/** Relógio do áudio agora, em segundos (0 sem áudio). */
export const audioNow = (): number => ctx?.currentTime ?? 0;

/**
 * Converte um instante de `performance.now()` (ms) para o relógio do áudio. Usa o carimbo de saída
 * quando existe: o som agendado ali sai do alto-falante junto com o quadro daquele instante.
 */
export function audioTimeOf(perfMs: number): number {
  if (!ctx) return 0;
  const now = ctx.currentTime;
  let base = now;
  let perf = performance.now();
  try {
    const stamp = ctx.state === "running" ? ctx.getOutputTimestamp?.() : undefined;
    if (stamp?.performanceTime && stamp.contextTime !== undefined && Math.abs(stamp.contextTime - now) < 1) {
      base = stamp.contextTime;
      perf = stamp.performanceTime;
    }
  } catch {
    // sem carimbo: vale o relógio atual
  }
  return Math.max(now, base + (perfMs - perf) / 1000);
}

interface Layer {
  /** Atraso desde o início do efeito, em segundos. */
  at?: number;
  /** Pico do envelope. */
  gain: number;
  attack?: number;
  hold?: number;
  /** Queda até -60 dB, em segundos. */
  decay: number;
  /** -1 (esquerda) a 1 (direita). */
  pan?: number;
  /** Envio para o reverb (0–1); sem valor, vale o do efeito. */
  wet?: number;
}

export interface ToneLayer extends Layer {
  freq: number;
  /** Desliza até `to` Hz em `glide` segundos (padrão: a vida toda da camada). */
  to?: number;
  glide?: number;
  type?: OscillatorType;
  /** Desafinação em cents. */
  detune?: number;
  /** Passa-baixa (Hz) que vai até `lowpassTo` em `lowpassTime` segundos. */
  lowpass?: number;
  lowpassTo?: number;
  lowpassTime?: number;
  q?: number;
  /** Vibrato: velocidade (Hz) e profundidade (cents). */
  vibrato?: number;
  depth?: number;
  /** Saturação suave (acima de 1 encorpa o som). */
  drive?: number;
}

export interface FmLayer extends Layer {
  freq: number;
  to?: number;
  glide?: number;
  /** Modulador = freq × ratio. Razões inarmônicas (1.41, 2.76…) soam como metal e vidro. */
  ratio: number;
  /** Índice de modulação no ataque (brilho); cai a 10% em `indexDecay` segundos. */
  index: number;
  indexDecay?: number;
}

export interface NoiseLayer extends Layer {
  filter?: BiquadFilterType;
  freq: number;
  /** Varre o filtro até `to` Hz em `sweep` segundos. */
  to?: number;
  sweep?: number;
  q?: number;
}

export type GlassLayer = Omit<Layer, "decay"> & { decay?: number };

/** As ferramentas de um efeito: cada chamada é uma camada que começa em `at` segundos. */
export interface Kit {
  tone(o: ToneLayer): void;
  fm(o: FmLayer): void;
  noise(o: NoiseLayer): void;
  /** Sino de vidro (as parciais do `bell`). */
  glass(freq: number, o: GlassLayer): void;
}

export interface FxOptions {
  /** Início no relógio do áudio (ver `audioTimeOf`); sem valor, agora. */
  when?: number;
  /** Volume do efeito inteiro. */
  gain?: number;
  /** Envio padrão das camadas para o reverb. */
  wet?: number;
  group?: FxGroup;
}

const lifeOf = (o: Layer) => Math.max(0.001, o.attack ?? 0.004) + (o.hold ?? 0) + Math.max(0.01, o.decay);

/** Envelope: sobe reto até o pico, segura e cai exponencialmente até -60 dB. Devolve o fim. */
function shape(param: AudioParam, t: number, o: Layer): number {
  const attack = Math.max(0.001, o.attack ?? 0.004);
  const hold = o.hold ?? 0;
  const peak = Math.max(1e-5, o.gain);
  const end = t + attack + hold + Math.max(0.01, o.decay);
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + attack);
  if (hold > 0) param.setValueAtTime(peak, t + attack + hold);
  param.exponentialRampToValueAtTime(peak * 0.001, end);
  param.linearRampToValueAtTime(0, end + 0.01);
  return end + 0.02;
}

function slide(param: AudioParam, t: number, from: number, to: number | undefined, over: number): void {
  param.setValueAtTime(from, t);
  if (to !== undefined && to > 0 && to !== from) param.exponentialRampToValueAtTime(to, t + Math.max(0.005, over));
}

const curves = new Map<number, Float32Array<ArrayBuffer>>();

/** Curva de saturação (tanh), normalizada para o pico continuar o mesmo. */
function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  let curve = curves.get(amount);
  if (!curve) {
    curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
    }
    curves.set(amount, curve);
  }
  return curve;
}

/** Toca um efeito em camadas. Nada lança: sem áudio ou com o som desligado, não faz nada. */
export function fx(build: (k: Kit) => void, { when, gain = 1, wet: wetDefault = 0.15, group = "ui" }: FxOptions = {}): void {
  if (!ctx || !enabled()) return;
  const r = route(group);
  if (!r) return;
  try {
    const audio = ctx;
    const t0 = Math.max(audio.currentTime + 0.005, when ?? 0);
    const dry = audio.createGain();
    dry.gain.value = gain;
    dry.connect(r.dry);
    let wetIn: GainNode | null = null;

    const out = (node: AudioNode, o: Layer) => {
      let tail = node;
      if (o.pan && audio.createStereoPanner) {
        const panner = audio.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, o.pan));
        tail = tail.connect(panner);
      }
      tail.connect(dry);
      const amount = o.wet ?? wetDefault;
      if (amount > 0) {
        if (!wetIn) {
          wetIn = audio.createGain();
          wetIn.gain.value = gain;
          wetIn.connect(r.send);
        }
        const send = audio.createGain();
        send.gain.value = amount;
        tail.connect(send).connect(wetIn);
      }
    };

    const kit: Kit = {
      tone(o) {
        const t = t0 + (o.at ?? 0);
        const life = lifeOf(o);
        const osc = audio.createOscillator();
        osc.type = o.type ?? "sine";
        slide(osc.frequency, t, o.freq, o.to, o.glide ?? life);
        if (o.detune) osc.detune.setValueAtTime(o.detune, t);
        const env = audio.createGain();
        const end = shape(env.gain, t, o);
        if (o.vibrato) {
          const lfo = audio.createOscillator();
          lfo.frequency.value = o.vibrato;
          const depth = audio.createGain();
          depth.gain.value = o.depth ?? 10;
          lfo.connect(depth).connect(osc.detune);
          lfo.start(t);
          lfo.stop(end);
        }
        let node: AudioNode = osc;
        if (o.lowpass) {
          const filter = audio.createBiquadFilter();
          filter.type = "lowpass";
          filter.Q.value = o.q ?? 0.7;
          slide(filter.frequency, t, o.lowpass, o.lowpassTo, o.lowpassTime ?? life);
          node = node.connect(filter);
        }
        if (o.drive && o.drive > 1) {
          const shaper = audio.createWaveShaper();
          shaper.curve = driveCurve(o.drive);
          node = node.connect(shaper);
        }
        node.connect(env);
        out(env, o);
        osc.start(t);
        osc.stop(end);
      },

      fm(o) {
        const t = t0 + (o.at ?? 0);
        const life = lifeOf(o);
        const carrier = audio.createOscillator();
        slide(carrier.frequency, t, o.freq, o.to, o.glide ?? life);
        const mod = audio.createOscillator();
        slide(mod.frequency, t, o.freq * o.ratio, o.to ? o.to * o.ratio : undefined, o.glide ?? life);
        const depth = audio.createGain();
        const peak = Math.max(1e-3, o.index * o.freq * o.ratio);
        depth.gain.setValueAtTime(peak, t);
        depth.gain.exponentialRampToValueAtTime(peak * 0.1, t + Math.max(0.01, o.indexDecay ?? life * 0.6));
        mod.connect(depth).connect(carrier.frequency);
        const env = audio.createGain();
        const end = shape(env.gain, t, o);
        carrier.connect(env);
        out(env, o);
        carrier.start(t);
        mod.start(t);
        carrier.stop(end);
        mod.stop(end);
      },

      noise(o) {
        if (!noiseBuffer) return;
        const t = t0 + (o.at ?? 0);
        const life = lifeOf(o);
        const filter = audio.createBiquadFilter();
        filter.type = o.filter ?? "bandpass";
        filter.Q.value = o.q ?? 1;
        slide(filter.frequency, t, o.freq, o.to, o.sweep ?? life);
        const env = audio.createGain();
        shape(env.gain, t, o);
        noise(audio, t, life).connect(filter).connect(env);
        out(env, o);
      },

      glass(freq, o) {
        const t = t0 + (o.at ?? 0);
        const decay = o.decay ?? 1.2;
        const sum = audio.createGain();
        out(sum, { ...o, decay });
        for (const [ratio, level, life] of GLASS) {
          if (freq * ratio > 18000) continue;
          const osc = audio.createOscillator();
          osc.frequency.setValueAtTime(freq * ratio, t);
          const env = audio.createGain();
          const end = shape(env.gain, t, { gain: o.gain * level, attack: o.attack ?? 0.003, decay: decay * life });
          osc.connect(env).connect(sum);
          osc.start(t);
          osc.stop(end);
        }
      },
    };

    build(kit);
  } catch {
    // Sem áudio: segue mudo.
  }
}
