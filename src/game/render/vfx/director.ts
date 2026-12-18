import * as THREE from "three";
import type { BattleEvent, BattleState, Unit } from "../../core/battle";
import { DIR_VEC, type Pos } from "../../core/types";
import type { FxItem } from "../../../store/battle";
import { BOARD_H, BOARD_W } from "../boardArt";
import type { Cell } from "./atlas";
import { ULT_LEAP_MS, ULT_RELEASE_MS, ULT_WINDUP_MS, leapLift, vfxBridge } from "./bridge";
import { MeshFx } from "./meshes";
import { ParticleLayer } from "./particles";
import { DARK_CORE, profileOf, type VfxProfile } from "./profiles";

/**
 * O diretor dos efeitos: lê a linha do tempo da luta (`fx` do store) e, no instante de cada evento,
 * monta o efeito dele com as peças (partículas, cortes, raios...). As cores e os desenhos saem da
 * assinatura de quem age (`profiles.ts`); a ultimate desenha a constelação do herói no céu.
 */

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const toWorld = (x: number, y: number, size = 1) => V(x + (size - 1) / 2 - (BOARD_W - 1) / 2, 0, y + (size - 1) / 2 - (BOARD_H - 1) / 2);

const colors = new Map<string, THREE.Color>();
/** Cor linear (cacheada); `k` acima de 1 brilha no bloom. */
function col(hex: string, k = 1): THREE.Color {
  const key = `${hex}:${k}`;
  let c = colors.get(key);
  if (!c) {
    c = new THREE.Color(hex).multiplyScalar(k);
    colors.set(key, c);
  }
  return c;
}

function randomDir(up = 0): V3 {
  const v = V(rand(-1, 1), rand(-1, 1) + up, rand(-1, 1));
  return v.lengthSq() < 1e-4 ? v.set(0, 1, 0) : v.normalize();
}

/** Espalha `dir` num cone (`spread` em radianos, aproximado). */
function jitter(dir: V3, spread: number): V3 {
  return dir
    .clone()
    .add(V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spread))
    .normalize();
}

const HEAL = "#7dffc8";
const GOLD = "#ffd36b";
const POISON: VfxProfile = { color: "#9cf26b", accent: "#e6ffd0", motif: "bubble", weapon: "blunt" };
const PLAIN: VfxProfile = { color: "#ffe1b0", accent: "#ffffff", motif: "spark", weapon: "blunt" };
/** Quem atira: na ultimate a distância, uma estrela da constelação cai em cada alvo. */
const RAINS = new Set<VfxProfile["weapon"]>(["arrow", "orb"]);
/** Exceções de quem bate de perto mas faz chover estrelas (Sirius é a estrela mais brilhante). */
const RAIN_HEROES = new Set(["cao_maior"]);
const DUST = "#a49ac8";

interface Caster {
  id: string;
  at: number;
  profile: VfxProfile;
  dark: boolean;
  ult: boolean;
}

type ProjectileKind = "arrow" | "orb" | "mote" | "star" | "meteor" | "comet";

interface Projectile {
  path: V3[];
  lengths: number[];
  total: number;
  start: number;
  end: number;
  profile: VfxProfile;
  kind: ProjectileKind;
  scale: number;
  arc: number;
  bend: V3 | null;
  last: V3 | null;
  carry: number;
}

type Ev<T extends BattleEvent["t"]> = Extract<BattleEvent, { t: T }>;

export class VfxDirector {
  readonly root = new THREE.Group();
  /** Escurecimento da tela (0–1) para a ultimate; quem desenha é o componente. */
  dim = 0;
  /** O clarão de tela do golpe da ultimate (0–1) e a cor dele; quem desenha é o componente. */
  glare = 0;
  readonly glareColor = new THREE.Color("#ffffff");
  /** Quantos golpes a ultimate de cada herói já acertou (o primeiro é o maior). */
  private readonly ultHits = new Map<string, number>();
  /** As estrelas da constelação no céu, da ultimate em curso: dali caem os golpes a distância. */
  private ultSky: V3[] = [];
  private readonly over: ParticleLayer;
  private readonly world: ParticleLayer;
  private readonly meshes: MeshFx;
  private readonly done = new Set<number>();
  private readonly queue: { at: number; run: () => void }[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly ultUntil = new Map<string, number>();
  private caster: Caster | null = null;
  private state: BattleState | null = null;
  private now = 0;
  private dimUntil = 0;
  private started = false;
  private budget: number;
  private calm: boolean;

  constructor(camera: () => THREE.Camera, budget = 1, calm = false) {
    this.budget = budget;
    this.calm = calm;
    this.over = new ParticleLayer(2200, false);
    this.world = new ParticleLayer(700, true);
    this.meshes = new MeshFx(camera);
    this.root.add(this.world.mesh, this.meshes.group, this.over.mesh);
  }

  /** `budget`: fração das partículas (qualidade baixa usa menos); `calm`: sem tremor nem escurecer. */
  configure(budget: number, calm: boolean): void {
    this.budget = budget;
    this.calm = calm;
  }

  dispose(): void {
    vfxBridge.hot.length = 0;
    vfxBridge.dim = 0;
    vfxBridge.punch = 0;
    vfxBridge.kicks.clear();
    this.over.dispose();
    this.world.dispose();
    this.meshes.dispose();
  }

  frame(items: FxItem[], state: BattleState | null, now: number, dt: number, flashDt = dt): void {
    this.now = now;
    this.state = state;
    if (!this.started) {
      // Ao montar a cena, o que já passou não toca de novo.
      for (const item of items) if (item.at < now) this.done.add(item.seq);
      this.started = true;
    }
    for (let k = 0; k < items.length; k++) {
      const item = items[k]!;
      if (item.at > now || this.done.has(item.seq)) continue;
      this.done.add(item.seq);
      // Aba escondida: efeitos atrasados não acumulam na volta.
      if (now - item.at > 700) continue;
      try {
        this.handle(item, items, k);
      } catch (err) {
        if (import.meta.env.DEV) console.warn("efeito falhou", item.event, err);
      }
    }
    if (this.done.size > 600) {
      const live = new Set(items.map((i) => i.seq));
      for (const seq of this.done) if (!live.has(seq)) this.done.delete(seq);
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i]!;
      if (q.at > now) continue;
      this.queue.splice(i, 1);
      q.run();
    }
    this.updateProjectiles(dt);
    this.world.update(dt);
    this.over.update(dt);
    this.meshes.update(now);
    const goal = !this.calm && now < this.dimUntil ? 0.45 : 0;
    this.dim += (goal - this.dim) * (1 - Math.exp(-dt * (goal > this.dim ? 12 : 4)));
    vfxBridge.dim = this.dim;
    vfxBridge.shake *= Math.exp(-dt * 7);
    // O clarão pisca e some mesmo na pausa do impacto (senão lava a tela de cinza); o soco da câmera
    // segura na pausa e solta junto com a cena.
    this.glare *= Math.exp(-flashDt * 16);
    if (this.glare < 0.004) this.glare = 0;
    vfxBridge.punch *= Math.exp(-dt * 6);
    if (vfxBridge.punch < 1e-4) vfxBridge.punch = 0;
    for (const [id, kick] of vfxBridge.kicks) if (now - kick.at > 600) vfxBridge.kicks.delete(id);
    const hot = vfxBridge.hot;
    for (let i = hot.length - 1; i >= 0; i--) if (hot[i]!.until <= now) hot.splice(i, 1);
  }

  /** Marca onde há efeito tocando por `ms`: a plaquinha de vida que cobrir o ponto esmaece. */
  private heat(p: V3, r: number, ms: number, owner?: string): void {
    vfxBridge.hot.push({ x: p.x, y: p.y, z: p.z, r, until: this.now + ms, owner });
  }

  /** Marca o caminho entre dois pontos (sem as pontas), onde voam projéteis e raios. */
  private heatPath(a: V3, b: V3, r: number, ms: number): void {
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.45));
    for (let i = 1; i < n; i++) this.heat(a.clone().lerp(b, i / n), r, ms);
  }

  // ---------------------------------------------------------------- consultas

  private unit(id: string): Unit | undefined {
    return this.state?.units.find((u) => u.id === id);
  }

  private unitOn(p: Pos): Unit | undefined {
    return this.state?.units.find((u) => u.hp > 0 && p.x >= u.x && p.x < u.x + u.size && p.y >= u.y && p.y < u.y + u.size);
  }

  private feet(u: Unit): V3 {
    const drawn = vfxBridge.units.get(u.id);
    return drawn ? V(drawn.x, 0, drawn.z) : toWorld(u.x, u.y, u.size);
  }

  private bodyY(u: Unit): number {
    if (u.size === 2) return 0.95;
    if (u.side === "hero") return 0.62;
    return u.side === "neutral" ? 0.35 : 0.55;
  }

  private body(u: Unit): V3 {
    return this.feet(u).setY(this.bodyY(u));
  }

  private cell(p: Pos, y = 0.55): V3 {
    return toWorld(p.x, p.y).setY(y);
  }

  private n(count: number): number {
    return Math.max(1, Math.round(count * this.budget));
  }

  private later(ms: number, run: () => void): void {
    this.queue.push({ at: this.now + ms, run });
  }

  private shake(k: number): void {
    if (!this.calm) vfxBridge.shake = Math.min(1.2, vfxBridge.shake + k);
  }

  /** Clarão na tela inteira (só a ultimate). Sem ele no movimento reduzido. */
  private screenFlash(color: THREE.Color, level: number): void {
    if (this.calm || level <= this.glare) return;
    this.glare = level;
    this.glareColor.copy(color);
  }

  /** A câmera dá um soco para dentro (fração do zoom) e volta. */
  private punch(k: number): void {
    if (!this.calm) vfxBridge.punch = Math.min(0.14, vfxBridge.punch + k);
  }

  /** A peça é jogada para trás (no chão, na direção `dir`) e volta com mola. */
  private kick(u: Unit, dir: V3, power: number): void {
    if (this.calm) return;
    vfxBridge.kicks.set(u.id, { at: this.now, dx: dir.x, dz: dir.z, power: power / u.size });
  }

  /** Quem acabou de agir (para pintar o impacto com a cor de quem bateu). A ultimate vale até acabar. */
  private recentCaster(): Caster | null {
    const c = this.caster;
    if (!c) return null;
    if (this.now - c.at < 1300) return c;
    return c.ult && (this.ultUntil.get(c.id) ?? 0) > this.now ? c : null;
  }

  private ultOn(id: string): boolean {
    return (this.ultUntil.get(id) ?? 0) > this.now;
  }

  // ---------------------------------------------------------------- peças

  private flash(at: V3, color: THREE.Color, size: number, life = 0.18, delay = 0): void {
    this.over.spawn({ x: at.x, y: at.y, z: at.z, life, size: size * 0.55, sizeEnd: size, color, cell: "glow", hot: 1, fadeIn: 0, fadeOut: 0.15, delay });
  }

  private flare(at: V3, color: THREE.Color, size: number, life = 0.24, delay = 0): void {
    this.over.spawn({ x: at.x, y: at.y, z: at.z, life, size: size * 0.4, sizeEnd: size, color, cell: "flare", rot: rand(0, Math.PI), spin: rand(-2, 2), hot: 1, fadeIn: 0, fadeOut: 0.2, delay });
  }

  private sparks(
    at: V3,
    color: THREE.Color,
    count: number,
    o: { speed?: [number, number]; dir?: V3; spread?: number; up?: number; life?: [number, number]; size?: number; length?: number; gravity?: number; delay?: number; cell?: Cell } = {},
  ): void {
    const [s0, s1] = o.speed ?? [2.5, 5];
    const [l0, l1] = o.life ?? [0.22, 0.42];
    const size = o.size ?? (o.cell ? 0.12 : 0.05);
    for (let i = 0; i < this.n(count); i++) {
      const d = o.dir ? jitter(o.dir, o.spread ?? 0.6) : randomDir(o.up ?? 0.3);
      const speed = rand(s0, s1);
      this.over.spawn({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: d.x * speed,
        vy: d.y * speed,
        vz: d.z * speed,
        life: rand(l0, l1),
        size,
        sizeEnd: size * 0.5,
        color,
        cell: o.cell ?? "glow",
        length: o.cell ? undefined : (o.length ?? 0.34) * rand(0.7, 1.2),
        rot: rand(0, 6),
        hot: 1,
        drag: 2.2,
        gravity: o.gravity ?? 5,
        fadeIn: 0,
        fadeOut: 0.3,
        delay: o.delay,
      });
    }
  }

  /** O desenho da assinatura (penas, notas, gotas...) voando para fora. */
  private motif(
    at: V3,
    profile: VfxProfile,
    count: number,
    o: { speed?: [number, number]; up?: number; life?: [number, number]; size?: number; gravity?: number; delay?: number; color?: THREE.Color; dir?: V3; spread?: number } = {},
  ): void {
    const [s0, s1] = o.speed ?? [1, 2.4];
    const [l0, l1] = o.life ?? [0.55, 0.85];
    const heavy = profile.motif === "rock" || profile.motif === "drop" || profile.motif === "splat";
    const floaty = profile.motif === "feather" || profile.motif === "petal" || profile.motif === "leaf" || profile.motif === "smoke" || profile.motif === "note";
    for (let i = 0; i < this.n(count); i++) {
      const d = o.dir ? jitter(o.dir, o.spread ?? 0.8) : randomDir(o.up ?? 0.6);
      const speed = rand(s0, s1);
      const size = (o.size ?? 0.2) * rand(0.75, 1.25);
      const color = o.color ?? (i % 3 === 2 ? col(profile.accent, 1.2) : col(profile.color, 1.25));
      this.over.spawn({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: d.x * speed,
        vy: d.y * speed,
        vz: d.z * speed,
        life: rand(l0, l1),
        size,
        sizeEnd: size * (floaty ? 0.9 : 0.5),
        color,
        cell: profile.motif,
        rot: rand(0, Math.PI * 2),
        spin: rand(-4, 4) * (floaty ? 0.6 : 1),
        hot: profile.motif === "smoke" ? 0 : 0.45,
        drag: floaty ? 3.2 : 1.6,
        gravity: o.gravity ?? (heavy ? 6 : floaty ? 0.6 : 2.5),
        fadeIn: 0.05,
        fadeOut: 0.45,
        delay: o.delay,
        additive: profile.motif !== "smoke",
        alpha: profile.motif === "smoke" ? 0.55 : 1,
      });
    }
  }

  /** Fumaça e poeira (cobrem em vez de brilhar). */
  private smoke(at: V3, color: THREE.Color, count: number, o: { size?: number; life?: number; rise?: number; spread?: number; alpha?: number; delay?: number; dir?: V3 } = {}): void {
    for (let i = 0; i < this.n(count); i++) {
      const d = o.dir ? jitter(o.dir, 0.7) : randomDir(0.2).setY(0).normalize();
      const speed = rand(0.3, 1) * (o.spread ?? 1);
      const size = (o.size ?? 0.45) * rand(0.7, 1.2);
      this.world.spawn({
        x: at.x + rand(-0.1, 0.1),
        y: at.y,
        z: at.z + rand(-0.1, 0.1),
        vx: d.x * speed,
        vy: (o.rise ?? 0.4) * rand(0.6, 1.3),
        vz: d.z * speed,
        life: (o.life ?? 0.75) * rand(0.8, 1.2),
        size: size * 0.6,
        sizeEnd: size * 1.5,
        color,
        cell: "smoke",
        rot: rand(0, Math.PI * 2),
        spin: rand(-0.8, 0.8),
        drag: 2.4,
        additive: false,
        alpha: o.alpha ?? 0.5,
        fadeIn: 0.12,
        fadeOut: 0.3,
        delay: o.delay,
      });
    }
  }

  /** Lascas de pedra que voam e caem. */
  private rocks(at: V3, color: THREE.Color, count: number, delay = 0): void {
    for (let i = 0; i < this.n(count); i++) {
      const d = randomDir(1.2);
      const speed = rand(1.8, 3.6);
      const size = rand(0.07, 0.13);
      this.world.spawn({
        x: at.x,
        y: 0.12,
        z: at.z,
        vx: d.x * speed,
        vy: Math.abs(d.y) * speed + 1.2,
        vz: d.z * speed,
        life: rand(0.45, 0.7),
        size,
        color,
        cell: "rock",
        rot: rand(0, 6),
        spin: rand(-9, 9),
        gravity: 11,
        additive: false,
        fadeIn: 0,
        fadeOut: 0.7,
        delay,
      });
    }
  }

  /** Brilhos que sobem girando em volta de um ponto do chão. */
  private swirl(feet: V3, color: THREE.Color, count: number, o: { radius?: number; rise?: number; life?: number; size?: number; delay?: number; cell?: Cell } = {}): void {
    for (let i = 0; i < this.n(count); i++) {
      this.over.spawn({
        x: feet.x,
        y: rand(0.05, 0.3),
        z: feet.z,
        vy: (o.rise ?? 1.3) * rand(0.7, 1.3),
        life: (o.life ?? 0.8) * rand(0.8, 1.2),
        size: (o.size ?? 0.07) * rand(0.7, 1.3),
        color,
        cell: o.cell ?? "glow",
        hot: 1,
        orbit: { r: (o.radius ?? 0.45) * rand(0.8, 1.15), w: rand(4, 7) * (i % 2 ? 1 : -1), rEnd: 0.1 },
        fadeIn: 0.15,
        fadeOut: 0.5,
        delay: (o.delay ?? 0) + i * 0.012,
      });
    }
  }

  private impact(at: V3, profile: VfxProfile, amount: number, scale: number, dark: boolean): void {
    const k = Math.min(1.7, 0.85 + amount * 0.09) * scale;
    this.flash(at, col(profile.color, 1.3), 0.7 * k, 0.12);
    this.flare(at, col(profile.accent, 1.5), 1.3 * k, 0.22);
    this.sparks(at, col(profile.accent, 1.5), 8 + Math.min(amount, 8) * 2, { speed: [2.6, 5.6], up: 0.5, size: 0.05 * Math.sqrt(k), length: 0.36 * k });
    this.motif(at, profile, 3 + Math.min(amount, 6), { speed: [1.2, 2.6], up: 0.9 });
    this.meshes.ring({ at: this.now, center: at, color: col(profile.color, 1.2), radius: 0.6 * k, width: 0.09, duration: 380, alpha: 0.85 });
    if (dark) this.smoke(at.clone().setY(at.y - 0.1), col(DARK_CORE), 3, { size: 0.5, life: 0.6, rise: 0.6, alpha: 0.55 });
    this.shake(0.07 + Math.min(amount, 8) * 0.035 * scale);
  }

  // ---------------------------------------------------------------- projéteis

  private launch(o: { path: V3[]; start: number; end: number; profile: VfxProfile; kind: ProjectileKind; scale?: number; arc?: number; bend?: V3 | null }): void {
    const lengths: number[] = [];
    let total = 0;
    for (let i = 0; i < o.path.length - 1; i++) {
      const len = o.path[i]!.distanceTo(o.path[i + 1]!);
      lengths.push(len);
      total += len;
    }
    if (total < 1e-3) return;
    this.projectiles.push({ ...o, scale: o.scale ?? 1, arc: o.arc ?? 0, bend: o.bend ?? null, lengths, total, last: null, carry: 0 });
  }

  private pointAt(p: Projectile, t: number, out: V3): V3 {
    let d = t * p.total;
    for (let i = 0; i < p.lengths.length; i++) {
      const len = p.lengths[i]!;
      if (d <= len || i === p.lengths.length - 1) {
        out.copy(p.path[i]!).lerp(p.path[i + 1]!, len > 0 ? Math.min(1, d / len) : 1);
        break;
      }
      d -= len;
    }
    const lift = Math.sin(Math.PI * t);
    out.y += lift * p.arc;
    if (p.bend) out.addScaledVector(p.bend, lift);
    return out;
  }

  private updateProjectiles(dt: number): void {
    const pos = V();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      const t = (this.now - p.start) / Math.max(1, p.end - p.start);
      if (t < 0) continue;
      const done = t >= 1;
      this.pointAt(p, Math.min(1, t), pos);
      const from = p.last ?? this.pointAt(p, Math.max(0, Math.min(1, t) - 0.02), V());
      const move = pos.clone().sub(from);
      const vel = move.clone().divideScalar(Math.max(dt, 1 / 120));
      this.projectileHead(p, pos, vel, dt);
      // Rastro: uma partícula a cada pedacinho do caminho percorrido neste quadro.
      const step = p.kind === "arrow" || p.kind === "comet" ? 0.05 : p.kind === "mote" ? 0.06 : 0.07;
      const length = move.length();
      let d = p.carry;
      while (d < length) {
        this.projectileTrail(p, from.clone().addScaledVector(move, d / Math.max(length, 1e-4)), vel);
        d += step;
      }
      p.carry = d - length;
      p.last = pos.clone();
      if (done) {
        this.projectileEnd(p, pos);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private projectileHead(p: Projectile, at: V3, vel: V3, dt: number): void {
    const s = p.scale;
    const c = col(p.profile.color, 1.4);
    const a = col(p.profile.accent, 1.6);
    // Vive um quadro só: a cabeça é redesenhada a cada quadro, esticada no sentido do voo.
    const base = { x: at.x, y: at.y, z: at.z, vx: vel.x, vy: vel.y, vz: vel.z, life: dt * 1.5, fadeIn: 0, fadeOut: 1 } as const;
    const still = { ...base, vx: 0, vy: 0, vz: 0 };
    switch (p.kind) {
      case "arrow":
        this.over.spawn({ ...base, size: 0.26 * s, length: 1.1 * s, cell: "glow", color: c, alpha: 0.8 });
        this.over.spawn({ ...base, size: 0.09 * s, length: 0.8 * s, cell: "glow", color: a, hot: 1 });
        break;
      case "orb":
        this.over.spawn({ ...still, size: 0.55 * s, cell: "glow", color: c, hot: 1 });
        this.over.spawn({ ...base, size: 0.3 * s, length: 0.7 * s, cell: "glow", color: c, alpha: 0.7 });
        this.over.spawn({ ...still, size: 0.3 * s, cell: p.profile.motif === "smoke" ? "spark" : p.profile.motif, rot: this.now * 0.008, color: a, hot: 0.6 });
        break;
      case "mote":
        this.over.spawn({ ...still, size: 0.2 * s, cell: "glow", color: c, hot: 1 });
        break;
      case "star":
        this.over.spawn({ ...still, size: 0.8 * s, cell: "spark", rot: this.now * 0.004, color: a, hot: 1 });
        this.over.spawn({ ...base, size: 0.4 * s, length: 1.4 * s, cell: "glow", color: c, hot: 1 });
        break;
      case "comet":
        // Estrela cadente: risco fino e longo, miolo claro e uma estrelinha de quatro pontas na ponta.
        this.over.spawn({ ...base, size: 0.13 * s, length: 1.7 * s, cell: "glow", color: c, hot: 1, alpha: 0.9 });
        this.over.spawn({ ...base, size: 0.05 * s, length: 1.2 * s, cell: "glow", color: a, hot: 1 });
        this.over.spawn({ ...still, size: 0.36 * s, cell: "spark", rot: this.now * 0.006, color: a, hot: 1 });
        break;
      case "meteor":
        this.over.spawn({ ...base, size: 0.55 * s, length: 1.2 * s, cell: "glow", color: c, hot: 1 });
        this.over.spawn({ ...still, size: 0.3 * s, cell: "rock", rot: this.now * 0.01, color: col("#3a2030"), additive: false });
        break;
    }
  }

  private projectileTrail(p: Projectile, at: V3, vel: V3): void {
    const s = p.scale;
    const c = col(p.profile.color, 1.2);
    const dir = vel.clone().normalize();
    switch (p.kind) {
      case "arrow":
        this.over.spawn({ x: at.x, y: at.y, z: at.z, vx: dir.x, vy: dir.y, vz: dir.z, life: 0.22, size: 0.06 * s, sizeEnd: 0.015, length: 0.26 * s, cell: "glow", color: c, hot: 0.6, fadeIn: 0, fadeOut: 0.15, drag: 4 });
        if (Math.random() < 0.15) this.motif(at, p.profile, 1, { speed: [0.2, 0.6], size: 0.13 * s, life: [0.35, 0.5] });
        break;
      case "orb":
        this.over.spawn({ x: at.x, y: at.y, z: at.z, life: 0.32, size: 0.22 * s, sizeEnd: 0.04, cell: "glow", color: c, hot: 0.4, fadeIn: 0, fadeOut: 0.2 });
        if (Math.random() < 0.3) this.motif(at, p.profile, 1, { speed: [0.3, 0.9], size: 0.16 * s, life: [0.4, 0.65] });
        break;
      case "mote":
        this.over.spawn({ x: at.x, y: at.y, z: at.z, life: 0.22, size: 0.07 * s, sizeEnd: 0.01, cell: "glow", color: c, hot: 0.8, fadeIn: 0, fadeOut: 0.2 });
        break;
      case "comet":
        this.over.spawn({ x: at.x, y: at.y, z: at.z, life: 0.26, size: 0.05 * s, sizeEnd: 0.01, cell: "glow", color: c, hot: 0.9, fadeIn: 0, fadeOut: 0.2 });
        if (Math.random() < 0.12) this.over.spawn({ x: at.x, y: at.y, z: at.z, vx: rand(-0.4, 0.4), vy: rand(-0.2, 0.4), vz: rand(-0.4, 0.4), life: 0.4, size: 0.1 * s, sizeEnd: 0.02, cell: "spark", rot: rand(0, 6), color: col(p.profile.accent, 1.5), hot: 1, fadeIn: 0, fadeOut: 0.3 });
        break;
      case "star":
      case "meteor": {
        const back = vel.clone().multiplyScalar(-0.08);
        this.over.spawn({ x: at.x, y: at.y, z: at.z, vx: back.x, vy: back.y, vz: back.z, life: 0.36, size: 0.3 * s, sizeEnd: 0.06, cell: p.kind === "meteor" ? "ember" : "glow", rot: rand(0, 6), color: c, hot: 0.7, fadeIn: 0, fadeOut: 0.25 });
        if (p.kind === "meteor" && Math.random() < 0.5) this.smoke(at, col("#2a1830"), 1, { size: 0.35, life: 0.5, rise: 0.2, alpha: 0.5, spread: 0.2 });
        break;
      }
    }
  }

  private projectileEnd(p: Projectile, at: V3): void {
    const c = col(p.profile.color, 1.3);
    if (p.kind === "mote") return;
    this.flash(at, c, (p.kind === "arrow" || p.kind === "comet" ? 0.5 : 0.75) * p.scale, 0.14);
    if (p.kind === "star" || p.kind === "meteor") {
      this.meshes.ring({ at: this.now, center: at, color: c, radius: 1.0 * p.scale, width: 0.14, duration: 460 });
      this.sparks(at, col(p.profile.accent, 1.5), 14, { speed: [3, 6], up: 0.8 });
      if (p.kind === "meteor") {
        this.rocks(at, col("#6a4a5a"), 8);
        this.smoke(at.clone().setY(0.15), col("#3a2838"), 5, { size: 0.55, life: 0.8, alpha: 0.55 });
      }
      this.shake(0.3);
    }
  }

  // ---------------------------------------------------------------- eventos

  private handle(item: FxItem, items: FxItem[], k: number): void {
    const e = item.event;
    switch (e.t) {
      case "attack":
        return this.onAttack(e, items, k);
      case "beam":
        return this.onBeam(e);
      case "damage":
        return this.onDamage(e);
      case "heal":
        return this.onHeal(e);
      case "push":
        return this.onPush(e);
      case "bump":
        return this.onBump(e);
      case "teleport":
        return this.onTeleport(e);
      case "death":
        return this.onDeath(e);
      case "poison":
        return this.onPoison(e);
      case "buff":
        return this.onBuff(e);
      case "ult":
        return this.onUlt(e, items, k);
      case "awaken":
        return this.onAwaken(e);
      case "stun":
        return this.onStun(e);
      case "status":
        return this.onStatus(e);
      case "taunt":
        return this.onTaunt(e);
      case "spawn":
        return this.onSpawn(e);
      case "bossPhase":
        return this.onBossPhase(e);
      case "supernova":
        return this.onSupernova(e);
      case "collapse":
        return this.onCollapse(e);
      case "revive":
        return this.onRevive(e);
      case "summon":
        return this.onSummon(e);
      case "field":
        return this.onField(e);
      case "form":
        return this.onForm(e);
      case "immune":
        return this.onImmune(e);
      case "refund":
        return this.onRefund(e);
      case "rotate":
        return this.onRotate(e);
      case "move":
        return this.onMove(e);
      default:
        return;
    }
  }

  /** O que vem logo depois do ataque: os feixes e o instante do primeiro acerto. */
  private lookahead(items: FxItem[], k: number): { beams: Ev<"beam">[]; hitAt: number | null } {
    const beams: Ev<"beam">[] = [];
    let hitAt: number | null = null;
    const start = items[k]!.at;
    for (let j = k + 1; j < items.length; j++) {
      const it = items[j]!;
      const ev = it.event;
      if (it.at - start > 1500 || ev.t === "attack" || ev.t === "move" || ev.t === "phase" || ev.t === "ult") break;
      if (ev.t === "beam") {
        if (hitAt === null) beams.push(ev);
        continue;
      }
      if (hitAt === null && (ev.t === "damage" || ev.t === "heal" || ev.t === "immune" || ev.t === "buff" || ev.t === "status" || ev.t === "poison" || ev.t === "push")) hitAt = it.at;
    }
    return { beams, hitAt };
  }

  /** Casa onde a unidade vai parar logo depois da ultimate (salto, avanço ou empurrão), se ela se mexer. */
  private landing(u: Unit, items: FxItem[], k: number): V3 | null {
    const start = items[k]!.at;
    for (let j = k + 1; j < items.length; j++) {
      const it = items[j]!;
      const ev = it.event;
      if (it.at - start > 1200 || ev.t === "ult" || ev.t === "phase") break;
      if (!("id" in ev) || ev.id !== u.id) continue;
      const to = ev.t === "teleport" || ev.t === "push" ? ev.to : ev.t === "move" ? ev.path[ev.path.length - 1] : undefined;
      if (to) return toWorld(to.x, to.y, u.size);
    }
    return null;
  }

  private onAttack(e: Ev<"attack">, items: FxItem[], k: number): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const dark = u.side === "enemy";
    const ult = (this.ultUntil.get(u.id) ?? 0) > this.now;
    this.caster = { id: u.id, at: this.now, profile, dark, ult };
    const scale = ult ? 1.45 : 1;
    const from = this.body(u);
    const feet = this.feet(u);
    const self = e.to.x === u.x && e.to.y === u.y;
    const target = this.unitOn(e.to);
    const to = target && !self ? this.body(target) : this.cell(e.to);
    const plan = this.lookahead(items, k);
    const arrive = plan.hitAt ?? this.now + 210;
    // Quem bate, o caminho do golpe e onde ele cai: as plaquinhas de vida por cima saem da frente.
    const span = Math.max(0, arrive - this.now) + 450;
    this.heat(from, self ? 0.7 : 0.45, span, u.id);
    const stops = plan.beams.length > 0 ? plan.beams.map((b) => this.cell(b.to)) : self ? [] : [to];
    let prev = from;
    for (const stop of stops) {
      this.heatPath(prev, stop, 0.35, span);
      this.heat(stop, 0.6, span);
      prev = stop;
    }
    if (dark) return this.enemyAttack(u, profile, plan, from, to, self, arrive);

    const dir = to.clone().sub(from).setY(0);
    if (dir.lengthSq() > 1e-4) dir.normalize();
    this.flash(from.clone().addScaledVector(dir, 0.25), col(profile.color, 1.3), 0.6 * scale, 0.16);
    // Na ultimate a runa já girou na preparação: o golpe sai limpo.
    if (!ult && (e.style === "magic" || e.style === "gold" || e.style === "beam")) {
      this.meshes.rune({ at: this.now, center: feet, color: col(e.style === "gold" ? GOLD : profile.color, 1.3), size: 1.15 * scale, duration: 700 });
    }
    if (self) {
      this.selfCast(u, profile, scale);
      if (ult) this.ultNova(u, profile);
      return;
    }
    if (plan.beams.length > 0) {
      if (e.style === "shot" || e.style === "magic") {
        const path = [from, ...plan.beams.map((b) => this.cell(b.to))];
        // O último trecho termina no corpo do alvo, não no chão da casa.
        if (target && plan.beams.length === 1) path[path.length - 1] = to;
        this.launch({ path, start: this.now + 40, end: Math.max(this.now + 120, arrive - 5), profile, kind: profile.weapon === "arrow" && e.style === "shot" ? "arrow" : "orb", scale });
      }
      // Raios de luz e de ouro: quem desenha é o evento do feixe.
      return;
    }
    if (target && target.side === "hero") return this.stream(from, to, profile, arrive, scale);
    const reach = Math.abs(e.to.x - u.x) + Math.abs(e.to.y - u.y);
    if (reach <= 1) return this.melee(profile, from, to, dir, scale, e.style === "gold" && !ult);
    if (e.style === "gold") {
      // Na ultimate, cada alvo é acertado na hora do seu dano: quem atira faz cair uma estrela da
      // constelação; quem bate manda uma onda rasgando o chão (o Touro, a Hidra).
      const targets = ult ? this.ultTargets(items, k) : [];
      if (targets.length > 0) {
        if (RAINS.has(profile.weapon) || RAIN_HEROES.has(u.kind)) return this.ultRain(targets, profile);
        return this.ultWave(u, targets, profile);
      }
      this.launch({ path: [to.clone().add(V(0.6, 3.4, -1)), to], start: this.now + 20, end: Math.max(this.now + 200, arrive), profile, kind: "star", scale });
      return;
    }
    this.launch({
      path: [from, to],
      start: this.now + 40,
      end: Math.max(this.now + 140, arrive - 5),
      profile,
      kind: profile.weapon === "arrow" && e.style === "shot" ? "arrow" : "orb",
      scale,
      arc: profile.weapon === "arrow" ? 0.1 : 0.35,
    });
  }

  private selfCast(u: Unit, profile: VfxProfile, scale: number): void {
    const feet = this.feet(u);
    const body = this.body(u);
    this.meshes.rune({ at: this.now, center: feet, color: col(profile.color, 1.3), size: 1.3 * scale, duration: 850 });
    this.swirl(feet, col(profile.accent, 1.4), 12 * scale, { radius: 0.48 });
    this.motif(body, profile, 6 * scale, { speed: [0.8, 1.6], up: 1.4, gravity: -0.4, life: [0.7, 1] });
    this.flash(body, col(profile.color, 1.2), 0.9 * scale);
  }

  /** Ultimate em si mesmo (Peixes, Plêiades...): uma onda de poder abre em roda. */
  private ultNova(u: Unit, profile: VfxProfile): void {
    const feet = this.feet(u);
    const body = this.body(u);
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    this.meshes.burst({ at: this.now + 60, center: body, color: c, core: col("#ffffff", 1.6), size: 2.2, duration: 340, spikes: 16 });
    this.meshes.shock({ at: this.now + 60, center: body, color: a, radius: 2.4, width: 0.03, duration: 480 });
    this.meshes.ring({ at: this.now + 60, center: feet, color: c, radius: 2.8, width: 0.2, duration: 650, fill: 0.12 });
    this.motif(body, profile, 18, { speed: [2, 4.5], up: 0.6, delay: 0.06 });
    this.screenFlash(col(profile.accent), 0.3);
    this.punch(0.035);
    this.shake(0.4);
  }

  /** Cura ou apoio a distância: luzinhas em arco do herói até o aliado. */
  private stream(from: V3, to: V3, profile: VfxProfile, arrive: number, scale: number): void {
    const side = to.clone().sub(from).setY(0);
    side.set(-side.z, 0, side.x).normalize();
    const count = this.n(7);
    for (let i = 0; i < count; i++) {
      const lag = (count - 1 - i) * 14;
      this.launch({
        path: [from, to],
        start: this.now + 30 + i * 16,
        end: Math.max(this.now + 150 + i * 16, arrive - lag),
        profile,
        kind: "mote",
        scale,
        arc: rand(0.3, 0.8),
        bend: side.clone().multiplyScalar(rand(-0.45, 0.45)),
      });
    }
  }

  private melee(profile: VfxProfile, from: V3, to: V3, dir: V3, scale: number, gold: boolean): void {
    const c = col(profile.color, 1.3);
    const core = col(profile.accent, 1.5);
    const hit = to.clone().addScaledVector(dir, -0.12);
    const side = V(-dir.z, 0, dir.x);
    switch (profile.weapon) {
      case "blade": {
        const flip = Math.random() < 0.5;
        const tilt = rand(0.35, 0.7) * (flip ? -1 : 1);
        this.meshes.slash({ at: this.now + 55, center: hit, dir, color: c, core, shape: "blade", scale: 1.45 * scale, tilt, flip, duration: 250 });
        this.meshes.slash({ at: this.now + 115, center: hit, dir, color: col(profile.accent, 1.2), core, shape: "blade", scale: 1.15 * scale, tilt: -tilt * 0.8, flip: !flip, duration: 230 });
        this.sparks(hit, core, 7 * scale, { dir: side.clone().multiplyScalar(flip ? -1 : 1).add(V(0, 0.4, 0)), spread: 0.8, delay: 0.12 });
        break;
      }
      case "claw": {
        const tilt = rand(0.5, 0.8) * (Math.random() < 0.5 ? -1 : 1);
        for (let i = 0; i < 3; i++) {
          this.meshes.slash({ at: this.now + 55 + i * 30, center: hit, dir, color: c, core, shape: "claw", scale: 0.85 * scale, tilt, offset: (i - 1) * 0.2 * scale, duration: 240 });
        }
        this.sparks(hit, core, 6 * scale, { up: 0.6, delay: 0.12 });
        break;
      }
      case "pierce":
      case "arrow": {
        const start = from.clone().addScaledVector(dir, 0.15);
        const v = dir.clone().multiplyScalar(7);
        this.over.spawn({ x: start.x, y: start.y, z: start.z, vx: v.x, vy: 0, vz: v.z, life: 0.15, size: 0.22 * scale, length: 1.1 * scale, color: c, cell: "glow", hot: 0.4, alpha: 0.85, fadeIn: 0, fadeOut: 0.5, delay: 0.05 });
        this.over.spawn({ x: start.x, y: start.y, z: start.z, vx: v.x, vy: 0, vz: v.z, life: 0.15, size: 0.08 * scale, length: 1.2 * scale, color: core, cell: "glow", hot: 1, fadeIn: 0, fadeOut: 0.5, delay: 0.05 });
        this.flare(hit, c, 1.1 * scale, 0.22, 0.13);
        this.sparks(to, core, 10 * scale, { dir, spread: 0.5, speed: [3, 6.5], delay: 0.13, life: [0.16, 0.3] });
        break;
      }
      case "blunt": {
        const ground = to.clone().setY(0);
        this.meshes.ring({ at: this.now + 95, center: ground, color: c, radius: 0.9 * scale, width: 0.15, duration: 420 });
        this.flash(to.clone().setY(0.3), c, 0.75 * scale, 0.13, 0.095);
        this.flare(to.clone().setY(0.3), core, 1.0 * scale, 0.2, 0.095);
        this.rocks(ground, col(profile.color, 0.5), 6 * scale, 0.095);
        this.smoke(ground.setY(0.15), col("#8f86b0", 0.6), 4 * scale, { delay: 0.095, size: 0.5, life: 0.7, alpha: 0.4 });
        this.later(95, () => this.shake(0.22 * scale));
        break;
      }
      case "orb": {
        this.flash(to, c, 1.0 * scale, 0.22, 0.08);
        this.motif(to, profile, 7 * scale, { speed: [1.4, 3], up: 0.5, delay: 0.08 });
        this.meshes.ring({ at: this.now + 80, center: to.clone().setY(0), color: c, radius: 0.7 * scale, width: 0.1, duration: 380 });
        break;
      }
    }
    if (gold) {
      this.flare(to, col(GOLD, 1.5), 1.2 * scale, 0.3, 0.12);
      this.sparks(to, col(GOLD, 1.6), 8, { up: 1, delay: 0.12 });
    }
  }

  private onBeam(e: Ev<"beam">): void {
    if (e.style === "shot" || e.style === "magic") return;
    const caster = this.recentCaster();
    const profile = caster?.profile ?? (e.style === "dark" ? profileOf("lente", "enemy") : PLAIN);
    const scale = caster?.ult ? 1.35 : 1;
    const from = this.cell(e.from);
    const to = this.cell(e.to);
    const dir = to.clone().sub(from);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();
    // O raio vai até a borda da última casa; do lado de quem dispara, sai da frente da peça.
    const end = to.clone().addScaledVector(dir, 0.45);
    const start = from.clone().addScaledVector(dir, 0.3);
    const length = start.distanceTo(end);
    this.heatPath(start, end, 0.4, 600);
    this.heat(end, 0.55, 600);
    if (e.style === "dark") {
      this.meshes.beam({ at: this.now, from: start, to: end, color: col(profile.color, 1.6), width: 0.46, duration: 430, dark: col(DARK_CORE) });
      this.flash(start, col(profile.color, 1.4), 0.9, 0.2);
      this.flare(end, col(profile.accent, 1.3), 0.8, 0.25);
      for (let i = 0; i < this.n(10); i++) {
        const at = start.clone().addScaledVector(dir, rand(0, length));
        this.sparks(at, col(profile.color, 1.5), 1, { dir, spread: 0.3, speed: [2, 5], up: 0 });
      }
      this.smoke(end.clone().setY(0.25), col(DARK_CORE), 3, { size: 0.45, life: 0.6, alpha: 0.5 });
      this.shake(0.15);
      return;
    }
    const gold = e.style === "gold";
    const c = col(gold ? GOLD : profile.color, 1.5);
    this.meshes.beam({ at: this.now, from: start, to: end, color: c, width: 0.36 * scale, duration: 420 });
    this.flare(start, col(profile.accent, 1.5), 0.85 * scale, 0.25);
    this.flare(end, c, 1.0 * scale, 0.3);
    for (let i = 0; i < this.n(14 * scale); i++) {
      const at = start.clone().addScaledVector(dir, rand(0, length));
      this.sparks(at, col(profile.accent, 1.5), 1, { dir, spread: 0.25, speed: [3, 6], up: 0, delay: rand(0, 0.15) });
    }
    for (let i = 0; i < this.n(4 * scale); i++) {
      this.motif(start.clone().addScaledVector(dir, rand(0.2, 1) * length), profile, 1, { speed: [0.4, 1.2], up: 1, delay: rand(0, 0.2) });
    }
    if (caster?.ult && !caster.dark) {
      // O tiro da ultimate: estoura na saída e o chão abre em ondas ao longo do raio.
      this.meshes.burst({ at: this.now, center: start, color: c, core: col("#ffffff", 1.6), size: 1.4, duration: 240, spikes: 10 });
      const steps = Math.max(1, Math.round(length / 0.8));
      for (let i = 1; i <= steps; i++) {
        const p = start.clone().addScaledVector(dir, (i / steps) * length).setY(0);
        this.meshes.ring({ at: this.now + i * 28, center: p, color: c, radius: 0.55, width: 0.12, duration: 380 });
        this.smoke(p.clone().setY(0.12), col(DUST, 0.5), 1, { size: 0.45, life: 0.6, alpha: 0.35, delay: i * 0.028 });
      }
      this.punch(0.02);
    }
    this.shake(0.12 * scale);
  }

  private onDamage(e: Ev<"damage">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const body = this.body(u);
    const caster = this.recentCaster();
    const usable = caster && caster.id !== u.id ? caster : null;
    const profile = usable?.profile ?? (u.poison > 0 ? POISON : PLAIN);
    this.heat(body, 0.55, 450);
    // O golpe da ultimate tem impacto próprio (o comum, por cima, só embolava em branco).
    if (e.amount > 0 && usable?.ult && !usable.dark) this.ultImpact(u, usable, e.amount);
    else if (e.amount > 0) this.impact(body, profile, e.amount, usable?.ult ? 1.35 : 1, usable?.dark ?? false);
    if (e.blocked > 0) this.clink(body, u);
  }

  /** Dano segurado pelo escudo ou pela armadura. */
  private clink(at: V3, u: Unit): void {
    this.meshes.dome({ at: this.now, center: this.feet(u).setY(this.bodyY(u) * 0.8), color: col("#8fe6ff", 1.2), radius: u.size === 2 ? 1.1 : 0.62, duration: 450 });
    this.sparks(at, col("#e6faff", 1.5), 6, { speed: [2, 4], up: 0.6 });
    this.over.spawn({ x: at.x, y: at.y, z: at.z, life: 0.35, size: 0.3, sizeEnd: 0.45, color: col("#8fe6ff", 1.4), cell: "hex", hot: 0.6, fadeIn: 0, fadeOut: 0.3 });
  }

  private onHeal(e: Ev<"heal">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const caster = this.recentCaster();
    const profile = caster && !caster.dark ? caster.profile : { ...PLAIN, color: HEAL, motif: "plus" as Cell };
    const feet = this.feet(u);
    const body = this.body(u);
    this.heat(body, 0.5, 700);
    this.meshes.pillar({ at: this.now, center: feet, color: col(profile.color, 1.1), radius: 0.32, height: 1.5, duration: 680, alpha: 0.42 });
    this.meshes.ring({ at: this.now, center: feet, color: col(HEAL, 1.1), radius: 0.62, width: 0.1, duration: 520, fill: 0.25 });
    this.swirl(feet, col(profile.color, 1.4), 10, { radius: 0.42, rise: 1.5 });
    for (let i = 0; i < this.n(3); i++) {
      this.over.spawn({ x: body.x + rand(-0.25, 0.25), y: body.y - 0.1, z: body.z + rand(-0.15, 0.15), vy: rand(0.7, 1.1), life: rand(0.8, 1), size: rand(0.16, 0.22), color: col(HEAL, 1.3), cell: "plus", hot: 0.5, fadeIn: 0.15, fadeOut: 0.5, delay: i * 0.08 });
    }
    if (profile.motif !== "plus") this.motif(body, profile, 4, { speed: [0.5, 1.2], up: 1.6, gravity: -0.3, life: [0.7, 1] });
    this.flash(body, col(HEAL, 1.1), 0.8, 0.22);
    if (caster?.ult && !caster.dark) {
      // A cura da ultimate desce como uma coluna de luz e abre em onda.
      this.meshes.burst({ at: this.now, center: body, color: col(profile.color, 1.4), core: col(HEAL, 1.6), size: 1.7, duration: 320, spikes: 10 });
      this.meshes.shock({ at: this.now, center: body, color: col(HEAL, 1.4), radius: 1.2, width: 0.04, duration: 380 });
      this.meshes.pillar({ at: this.now, center: feet, color: col(HEAL, 1.3), radius: 0.45, height: 3, duration: 800, alpha: 0.6 });
      this.swirl(feet, col(HEAL, 1.5), 14, { radius: 0.6, rise: 2, life: 1.1, cell: "plus", size: 0.12 });
    }
  }

  private onPush(e: Ev<"push">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const from = this.cell(e.from, 0.1);
    const dir = this.cell(e.to, 0.1).sub(from);
    if (dir.lengthSq() < 1e-4) return;
    dir.normalize();
    this.smoke(from, col("#9a90c0", 0.6), 3, { size: 0.4, life: 0.6, rise: 0.25, alpha: 0.35, dir: dir.clone().negate() });
    const body = from.clone().setY(this.bodyY(u));
    this.heat(body, 0.5, 400);
    this.heat(this.cell(e.to, this.bodyY(u)), 0.5, 400);
    const side = V(-dir.z, 0, dir.x);
    for (let i = 0; i < this.n(4); i++) {
      const at = body.clone().addScaledVector(side, rand(-0.3, 0.3)).setY(body.y + rand(-0.25, 0.25));
      const v = dir.clone().multiplyScalar(rand(4, 6));
      this.over.spawn({ x: at.x, y: at.y, z: at.z, vx: v.x, vy: 0, vz: v.z, life: 0.2, size: 0.035, length: 0.45, color: col("#ffffff", 0.9), cell: "glow", alpha: 0.6, fadeIn: 0, fadeOut: 0.3, delay: i * 0.02 });
    }
    const caster = this.recentCaster();
    if (caster?.ult && !caster.dark) {
      // Arremessado pela ultimate: arrasta poeira pelo caminho, lasca o chão e risca o ar na cor do golpe.
      const to = this.cell(e.to, 0.1);
      const c = col(caster.profile.color, 1.5);
      this.rocks(from, col("#5d5672"), 5);
      for (let i = 0; i < this.n(5); i++) {
        this.smoke(from.clone().lerp(to, i / 4), col(DUST, 0.55), 1, { size: 0.5, life: 0.7, rise: 0.25, alpha: 0.4, delay: i * 0.035, dir: dir.clone().negate() });
      }
      for (let i = 0; i < this.n(8); i++) {
        const at = body.clone().addScaledVector(side, rand(-0.35, 0.35)).setY(body.y + rand(-0.3, 0.3));
        const v = dir.clone().multiplyScalar(rand(5, 8));
        this.over.spawn({ x: at.x, y: at.y, z: at.z, vx: v.x, vy: 0, vz: v.z, life: 0.24, size: 0.05, length: 0.7, color: c, cell: "glow", hot: 1, fadeIn: 0, fadeOut: 0.3, delay: i * 0.015 });
      }
      this.later(170, () => this.meshes.ring({ at: this.now, center: to.clone().setY(0), color: c, radius: 0.8, width: 0.12, duration: 380 }));
    }
  }

  private onBump(e: Ev<"bump">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const d = DIR_VEC[e.dir];
    const at = this.body(u).add(V(d.x * 0.45, -0.1, d.y * 0.45));
    this.flare(at, col("#ffd6a0", 1.5), 1.0, 0.22);
    this.flash(at, col("#ff9a5c", 1.2), 0.8, 0.16);
    this.sparks(at, col("#fff0d0", 1.5), 10, { speed: [2.5, 5], up: 0.6 });
    this.shake(0.22);
    const caster = this.recentCaster();
    if (caster?.ult && !caster.dark) {
      this.meshes.burst({ at: this.now, center: at, color: col(caster.profile.color, 1.5), size: 1.6, duration: 260, spikes: 10 });
      this.meshes.shock({ at: this.now, center: at, color: col(caster.profile.accent, 1.6), radius: 1.2, width: 0.04, duration: 320 });
      this.rocks(at.clone().setY(0), col("#5d5672"), 6);
      this.kick(u, V(-d.x, 0, -d.y), 0.2);
      this.punch(0.03);
      this.shake(0.35);
    }
  }

  private onTeleport(e: Ev<"teleport">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const from = this.cell(e.from, 0.1);
    const to = this.cell(e.to, 0.1);
    if (this.ultOn(u.id)) return this.leap(u, profile, from, to);
    const c = col(profile.color, 1.4);
    this.heat(to.clone().setY(0.6), 0.5, 500);
    for (let i = 0; i < this.n(12); i++) {
      this.over.spawn({ x: from.x + rand(-0.25, 0.25), y: rand(0.1, 0.8), z: from.z + rand(-0.25, 0.25), vy: rand(3, 6), life: rand(0.25, 0.4), size: 0.045, length: 0.45, color: c, cell: "glow", hot: 1, fadeIn: 0, fadeOut: 0.3 });
    }
    this.flash(from.clone().setY(0.5), c, 0.9, 0.18);
    this.meshes.pillar({ at: this.now + 80, center: to, color: c, radius: 0.32, height: 2, duration: 360 });
    this.meshes.ring({ at: this.now + 90, center: to, color: c, radius: 0.7, width: 0.1, duration: 380 });
    this.motif(to.clone().setY(0.5), profile, 6, { speed: [1, 2.2], up: 0.6, delay: 0.09 });
  }

  /**
   * O salto da ultimate: impulso com poeira, rastro de luz pelo arco (o mesmo que a peça faz, em
   * `ULT_LEAP_MS`) e o pouso que racha o chão.
   */
  private leap(u: Unit, profile: VfxProfile, from: V3, to: V3): void {
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    const dist = from.distanceTo(to);
    const y = this.bodyY(u);
    this.heat(to.clone().setY(0.6), 0.8, ULT_LEAP_MS + 600);
    this.smoke(from.clone().setY(0.12), col(DUST, 0.55), 6, { size: 0.55, life: 0.7, rise: 0.25, spread: 2, alpha: 0.4 });
    this.rocks(from, col("#5d5672"), 6);
    this.meshes.ring({ at: this.now, center: from.clone().setY(0), color: c, radius: 1.1, width: 0.14, duration: 380 });
    this.flash(from.clone().setY(0.4), a, 1.0, 0.16);
    const steps = this.n(16);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = from.clone().lerp(to, t).setY(y + leapLift(t, dist));
      const delay = (t * ULT_LEAP_MS) / 1000;
      this.over.spawn({ x: p.x, y: p.y, z: p.z, life: 0.32, size: 0.42, sizeEnd: 0.08, color: c, cell: "glow", hot: 0.8, alpha: 0.8, fadeIn: 0, fadeOut: 0.2, delay });
      this.over.spawn({ x: p.x, y: p.y, z: p.z, life: 0.22, size: 0.16, sizeEnd: 0.04, color: a, cell: "glow", hot: 1, fadeIn: 0, fadeOut: 0.3, delay });
      if (i % 3 === 0) this.motif(p, profile, 1, { speed: [0.3, 0.9], size: 0.16, delay });
    }
    this.later(ULT_LEAP_MS, () => this.slam(to.clone().setY(0), profile));
  }

  private onDeath(e: Ev<"death">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const feet = this.feet(u);
    const body = this.body(u);
    const big = u.size === 2 ? 1.8 : 1;
    this.heat(body, 0.6 * big, 750);
    this.later(230, () => {
      if (u.side === "enemy") {
        this.flash(body, col(profile.color, 1.4), 1.4 * big, 0.25);
        this.flare(body, col(profile.accent, 1.3), 1.5 * big, 0.3);
        this.smoke(body.clone().setY(body.y - 0.2), col(DARK_CORE), 7 * big, { size: 0.6 * big, life: 0.9, rise: 0.7, alpha: 0.6, spread: 1.4 });
        for (let i = 0; i < this.n(10 * big); i++) {
          const d = randomDir(0.8);
          const speed = rand(2, 4.5);
          this.over.spawn({ x: body.x, y: body.y, z: body.z, vx: d.x * speed, vy: d.y * speed + 1, vz: d.z * speed, life: rand(0.5, 0.8), size: rand(0.1, 0.18), sizeEnd: 0.03, color: col(profile.color, 1.3), cell: "shard", rot: rand(0, 6), spin: rand(-10, 10), gravity: 7, hot: 0.4, fadeIn: 0, fadeOut: 0.5 });
        }
        this.meshes.ring({ at: this.now, center: feet, color: col(profile.color, 1.2), radius: 1.0 * big, width: 0.12, duration: 520 });
        this.shake(0.2 * big);
        return;
      }
      // Herói caído: vira poeira de estrela que sobe.
      this.flash(body, col(profile.color, 1.2), 1.0, 0.25);
      this.swirl(feet, col(profile.color, 1.4), 22, { radius: 0.5, rise: 1.1, life: 1.2, cell: "spark", size: 0.1 });
      this.meshes.ring({ at: this.now, center: feet, color: col(profile.color, 1.1), radius: 0.8, width: 0.1, duration: 600 });
    });
  }

  private onPoison(e: Ev<"poison">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const body = this.body(u);
    for (let i = 0; i < this.n(7); i++) {
      this.over.spawn({ x: body.x + rand(-0.25, 0.25), y: body.y - 0.2, z: body.z + rand(-0.2, 0.2), vy: rand(0.5, 1.1), life: rand(0.6, 0.9), size: rand(0.08, 0.15), color: col(POISON.color, 1.2), cell: "bubble", hot: 0.3, fadeIn: 0.1, fadeOut: 0.5, delay: i * 0.05 });
    }
    this.flash(body, col(POISON.color, 1.1), 0.7, 0.2);
  }

  private onBuff(e: Ev<"buff">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const feet = this.feet(u);
    const body = this.body(u);
    if (/escudo/i.test(e.label)) {
      this.meshes.dome({ at: this.now, center: feet.clone().setY(this.bodyY(u) * 0.8), color: col("#7fe8ff", 1.2), radius: u.size === 2 ? 1.1 : 0.62, duration: 700 });
      this.swirl(feet, col("#bff4ff", 1.3), 8, { radius: 0.55, rise: 0.9, cell: "hex", size: 0.12 });
      return;
    }
    for (let i = 0; i < this.n(3); i++) {
      this.over.spawn({ x: body.x + (i - 1) * 0.2, y: body.y - 0.2, z: body.z, vy: 1.1, life: 0.75, size: 0.17, color: col(GOLD, 1.3), cell: "chevron", hot: 0.5, fadeIn: 0.15, fadeOut: 0.5, delay: i * 0.07 });
    }
    this.meshes.ring({ at: this.now, center: feet, color: col(GOLD, 1.1), radius: 0.6, width: 0.08, duration: 450 });
  }

  /**
   * Ultimate: a tela escurece e a constelação do herói se desenha no céu; a energia em volta é sugada
   * para ele (um anel se fecha no chão, o miolo acende), a luz da estrela mais brilhante desce, o poder
   * explode na liberação e só então o golpe sai. O golpe em si é `ultImpact`, no dano.
   */
  private onUlt(e: Ev<"ult">, items: FxItem[], k: number): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const release = ULT_WINDUP_MS - ULT_RELEASE_MS;
    this.ultUntil.set(u.id, this.now + ULT_WINDUP_MS + 2000);
    this.ultHits.set(u.id, 0);
    // Os raios da ultimate (Órion, Perseu) saem sem evento de ataque: a cor e o peso vêm daqui.
    this.caster = { id: u.id, at: this.now, profile, dark: u.side === "enemy", ult: true };
    this.dimUntil = this.now + ULT_WINDUP_MS + 700;
    const feet = this.feet(u);
    const here = this.body(u);
    // Ultimate que salta (Leão) ou avança: a coluna sobe onde o herói vai cair.
    const land = this.landing(u, items, k);
    const landFeet = land ?? feet;
    this.heat(here, 0.9, ULT_WINDUP_MS + 300);
    if (land) this.heat(landFeet.clone().setY(this.bodyY(u)), 0.9, ULT_WINDUP_MS + 900);
    const c = col(profile.color, 1.4);
    const a = col(profile.accent, 1.6);

    const center = V(0, 2.1, -1.1);
    const sky = ULT_WINDUP_MS + 1300;
    const stars = this.meshes.sigil({ at: this.now, heroId: u.kind, center, size: 2.7, color: c, duration: sky, reveal: 560 });
    this.ultSky = stars.length > 0 ? stars : [center];
    stars.forEach((s, i) => {
      const size = Math.max(0.12, 0.32 - i * 0.012);
      const delay = Math.min(0.5, i * 0.035);
      this.over.spawn({ x: s.x, y: s.y, z: s.z, life: sky / 1000 - delay, size: size * 0.4, sizeEnd: size, color: a, cell: "spark", rot: rand(0, 1), spin: 0.4, hot: 1, fadeIn: 0.06, fadeOut: 0.75, delay });
      this.over.spawn({ x: s.x, y: s.y, z: s.z, life: sky / 1000 - 0.1 - delay, size: size * 1.5, color: col(profile.color, 1), alpha: 0.35, cell: "glow", fadeIn: 0.1, fadeOut: 0.6, delay });
    });
    const top = stars[0] ?? center;

    // Carregando: a runa gira aos pés até a liberação (some quando ele salta).
    this.meshes.rune({ at: this.now, center: feet, color: c, size: 1.8, duration: release + 260, spin: 2.6 });
    this.swirl(feet, a, 18, { radius: 0.6, rise: 1.6, life: 1 });
    this.charge(here, feet, profile, release);
    this.meshes.beam({ at: this.now + release - 140, from: top, to: here, color: a, width: 0.26, duration: 460 });
    this.meshes.pillar({ at: this.now + release, center: landFeet, color: col(profile.color, 1.3), radius: 0.52, height: 3, duration: 900 });
    this.later(release, () => {
      const body = this.body(u);
      this.meshes.burst({ at: this.now, center: body, color: c, core: col("#ffffff", 1.5), size: 1.8, duration: 260, spikes: 16 });
      this.meshes.shock({ at: this.now, center: body, color: a, radius: 1.5, width: 0.04, duration: 360, alpha: 0.85 });
      this.meshes.ring({ at: this.now, center: this.feet(u), color: c, radius: 1.6, width: 0.14, duration: 560 });
      this.flash(body, a, 1.1, 0.2);
      this.motif(body, profile, 14, { speed: [1.8, 3.4], up: 0.8 });
      this.sparks(body, a, 16, { speed: [3, 7], up: 0.4 });
      this.screenFlash(col(profile.accent), 0.2);
      this.punch(0.03);
      this.shake(0.4);
    });
  }

  /**
   * A energia sendo sugada até `ms`: rastros puxados de toda a volta em três ondas, um anel de faíscas
   * que se fecha no chão e o miolo que acende no peito.
   */
  private charge(body: V3, feet: V3, profile: VfxProfile, ms: number): void {
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    const s = ms / 1000;
    for (let w = 0; w < 3; w++) {
      for (let i = 0; i < this.n(14); i++) {
        const d = randomDir(0.15).multiplyScalar(rand(1.5, 2.3));
        this.over.spawn({ x: body.x + d.x, y: Math.max(0.1, body.y + d.y * 0.7), z: body.z + d.z, life: 0.32, size: 0.05, stretch: 0.08, color: i % 3 ? c : a, cell: "glow", hot: 1, pull: { x: body.x, y: body.y, z: body.z, k: 48 }, drag: 1.5, fadeIn: 0.3, fadeOut: 0.55, delay: w * s * 0.27 + rand(0, 0.08) });
      }
    }
    const ring = this.n(28);
    for (let i = 0; i < ring; i++) {
      this.over.spawn({ x: feet.x, y: 0.06, z: feet.z, life: s * 0.92, size: 0.09, color: i % 2 ? c : a, cell: "glow", hot: 1, orbit: { r: 1.7, w: 2.4, a: (i / ring) * Math.PI * 2, rEnd: 0.12 }, fadeIn: 0.15, fadeOut: 0.8 });
    }
    this.over.spawn({ x: body.x, y: body.y, z: body.z, life: s, size: 0.2, sizeEnd: 0.85, color: c, cell: "glow", hot: 1, alpha: 0.85, fadeIn: 0.85, fadeOut: 0.95 });
    this.over.spawn({ x: body.x, y: body.y, z: body.z, life: s, size: 0.1, sizeEnd: 0.55, color: col("#ffffff", 1.5), cell: "flare", spin: 3, hot: 1, fadeIn: 0.85, fadeOut: 0.95 });
  }

  /**
   * O golpe da ultimate acertando alguém: clarão em estrela, ondas de choque, o chão racha em brasa,
   * pedras e poeira voam, faíscas espirram para longe de quem bateu, brasas ficam no ar, e a peça é
   * jogada para trás. O primeiro acerto é o maior: ganha o clarão de tela e o soco da câmera.
   */
  private ultImpact(u: Unit, caster: Caster, amount: number): void {
    const hits = this.ultHits.get(caster.id) ?? 0;
    this.ultHits.set(caster.id, hits + 1);
    const first = hits === 0;
    const k = (first ? 1 : 0.74) * Math.min(1.2, 0.85 + amount * 0.05);
    const big = u.size === 2 ? 1.5 : 1;
    const profile = caster.profile;
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    const feet = this.feet(u);
    const body = feet.clone().setY(this.bodyY(u));
    const src = this.unit(caster.id);
    const dir = src && src.id !== u.id ? feet.clone().sub(this.feet(src)).setY(0) : V();
    if (dir.lengthSq() < 1e-4) dir.set(rand(-1, 1), 0, rand(-1, 1));
    dir.normalize();

    this.meshes.burst({ at: this.now, center: body, color: c, core: col("#ffffff", 1.6), size: 1.25 * k * big, duration: 190, spikes: 14 });
    if (first) this.meshes.shock({ at: this.now, center: body, color: a, radius: 1.3 * big, width: 0.035, duration: 300, alpha: 0.9 });
    this.meshes.crack({ at: this.now, center: feet, color: c, radius: (first ? 1.1 : 0.8) * big, duration: 1800 });
    this.rocks(feet, col("#5d5672"), (first ? 12 : 7) * big);
    this.smoke(feet.clone().setY(0.14), col(DUST, 0.55), first ? 9 : 5, { size: 0.65 * big, life: 0.95, rise: 0.3, spread: 2.4, alpha: 0.42 });
    // Faíscas longas espirrando para longe de quem bateu.
    this.sparks(body, a, first ? 24 : 12, { dir: dir.clone().add(V(0, 0.35, 0)), spread: 0.75, speed: [5, 11], size: 0.06, length: 0.7, life: [0.22, 0.42], gravity: 6 });
    this.sparks(body, col("#ffffff", 1.6), first ? 10 : 5, { speed: [3, 7], up: 0.6, size: 0.05, length: 0.4 });
    // Brasas que ficam boiando e sobem devagar.
    for (let i = 0; i < this.n(first ? 12 : 6); i++) {
      const d = randomDir(0.4);
      this.over.spawn({ x: body.x + d.x * 0.4, y: body.y + d.y * 0.3, z: body.z + d.z * 0.4, vx: d.x * 0.8, vy: rand(0.4, 1.1), vz: d.z * 0.8, life: rand(0.9, 1.5), size: rand(0.05, 0.1), sizeEnd: 0.02, color: i % 2 ? c : a, cell: "ember", rot: rand(0, 6), spin: rand(-3, 3), hot: 1, drag: 1.8, gravity: -0.4, fadeIn: 0.05, fadeOut: 0.4 });
    }
    this.motif(body, profile, first ? 10 : 5, { speed: [2, 4.5], up: 0.7 });
    this.kick(u, dir, first ? 0.34 : 0.24);
    if (first) {
      this.screenFlash(col(profile.accent), 0.26);
      this.punch(0.06);
    } else this.punch(0.025);
    this.shake(first ? 0.95 : 0.5);
    this.heat(body, 0.9 * big, 800);
  }

  /** O pouso da ultimate que salta: o chão afunda e racha, a poeira abre em roda e a câmera treme. */
  private slam(feet: V3, profile: VfxProfile): void {
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    const body = feet.clone().setY(0.45);
    this.meshes.crack({ at: this.now, center: feet, color: c, radius: 1.35, duration: 1900 });
    this.meshes.shock({ at: this.now, center: body, color: a, radius: 1.4, width: 0.035, duration: 300, alpha: 0.8 });
    this.meshes.ring({ at: this.now, center: feet, color: c, radius: 1.5, width: 0.12, duration: 460 });
    this.flash(body, a, 0.8, 0.1);
    this.rocks(feet, col("#5d5672"), 14);
    for (let i = 0; i < this.n(14); i++) {
      const ang = (i / 14) * Math.PI * 2;
      const d = V(Math.cos(ang), 0, Math.sin(ang));
      this.smoke(feet.clone().addScaledVector(d, 0.3).setY(0.12), col(DUST, 0.55), 1, { size: 0.6, life: 0.9, rise: 0.2, spread: 2.6, alpha: 0.45, dir: d });
    }
    this.sparks(body, a, 14, { speed: [3, 7], up: 0.2, gravity: 8 });
    this.punch(0.035);
    this.shake(0.7);
    this.heat(body, 1.2, 600);
  }

  /** Alvos da ultimate a distância (com a hora do acerto de cada um): de cada um cai uma estrela. */
  private ultTargets(items: FxItem[], k: number): { u: Unit; at: number }[] {
    const out: { u: Unit; at: number }[] = [];
    const seen = new Set<string>();
    const start = items[k]!.at;
    for (let j = k + 1; j < items.length; j++) {
      const it = items[j]!;
      const ev = it.event;
      if (it.at - start > 1800 || ev.t === "attack" || ev.t === "ult" || ev.t === "phase") break;
      if ((ev.t !== "damage" && ev.t !== "stun") || seen.has(ev.id)) continue;
      const u = this.unit(ev.id);
      if (!u || u.side === "hero") continue;
      seen.add(ev.id);
      out.push({ u, at: it.at });
    }
    return out;
  }

  /** A ultimate a distância: uma estrela da constelação despenca sobre cada alvo, na hora do acerto. */
  private ultRain(targets: { u: Unit; at: number }[], profile: VfxProfile): void {
    const sky = this.ultSky.length > 0 ? this.ultSky : [V(0, 2.1, -1.1)];
    targets.forEach((t, i) => {
      const from = sky[(i * 2 + 1) % sky.length]!.clone();
      const to = this.body(t.u);
      const end = Math.max(this.now + 120, t.at);
      // Estrela cadente: um risco fino e claro (o rastro grosso da "star" estourava em branco).
      this.launch({ path: [from, to], start: Math.max(this.now + 10, end - 240), end, profile, kind: "comet", scale: 1 });
      this.heatPath(from, to, 0.35, end - this.now + 300);
    });
  }

  /**
   * A ultimate de quem bate e acerta longe: uma onda rasga o chão de quem bate até cada alvo, um
   * atrás do outro, chegando na hora de cada acerto (faísca rente ao chão, poeira, lascas, anéis).
   */
  private ultWave(u: Unit, targets: { u: Unit; at: number }[], profile: VfxProfile): void {
    const c = col(profile.color, 1.5);
    const a = col(profile.accent, 1.7);
    let from = this.feet(u);
    let start = this.now;
    for (const t of targets) {
      const to = this.feet(t.u);
      const span = Math.max(60, t.at - start);
      const steps = Math.max(2, Math.ceil(from.distanceTo(to) / 0.3));
      this.heatPath(from.clone().setY(0.3), to.clone().setY(0.3), 0.35, t.at - this.now + 300);
      for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        const p = from.clone().lerp(to, f);
        const when = start + span * f;
        const delay = (when - this.now) / 1000;
        this.over.spawn({ x: p.x, y: 0.16, z: p.z, life: 0.22, size: 0.34, sizeEnd: 0.06, color: c, cell: "glow", hot: 0.9, fadeIn: 0, fadeOut: 0.2, delay });
        this.over.spawn({ x: p.x + rand(-0.12, 0.12), y: 0.1, z: p.z + rand(-0.12, 0.12), vy: rand(1.6, 3.2), life: 0.32, size: 0.05, length: 0.32, color: a, cell: "glow", hot: 1, gravity: 7, fadeIn: 0, fadeOut: 0.3, delay });
        if (i % 2 === 0) {
          this.smoke(p.clone().setY(0.1), col(DUST, 0.55), 1, { size: 0.42, life: 0.6, rise: 0.3, alpha: 0.35, delay });
          this.rocks(p, col("#5d5672"), 1, delay);
          this.meshes.ring({ at: when, center: p, color: c, radius: 0.38, width: 0.12, duration: 300 });
        }
      }
      from = to;
      start = t.at;
    }
  }

  private onAwaken(e: Ev<"awaken">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const body = this.body(u);
    this.flare(body, col(GOLD, 1.6), 1.5, 0.35);
    for (let i = 0; i < this.n(12); i++) {
      const a = (i / 12) * Math.PI * 2;
      this.over.spawn({ x: body.x, y: body.y, z: body.z, vx: Math.cos(a) * 3, vy: rand(-0.3, 0.6), vz: Math.sin(a) * 3, life: 0.4, size: 0.05, length: 0.4, color: col(GOLD, 1.6), cell: "glow", hot: 1, drag: 3, fadeIn: 0, fadeOut: 0.3 });
    }
    this.meshes.ring({ at: this.now, center: this.feet(u), color: col(GOLD, 1.2), radius: 0.8, width: 0.1, duration: 500 });
  }

  private onStun(e: Ev<"stun">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const top = this.body(u);
    top.y += u.size === 2 ? 0.9 : 0.55;
    for (let i = 0; i < 3; i++) {
      this.over.spawn({ x: top.x, y: top.y, z: top.z, life: 1.4, size: 0.14, color: col("#d8c8ff", 1.4), cell: "star", hot: 0.6, spin: 3, orbit: { r: 0.3, w: 5, a: (i / 3) * Math.PI * 2 }, fadeIn: 0.1, fadeOut: 0.7 });
    }
    this.flash(top, col("#c4b5fd", 1.2), 0.6, 0.2);
    const caster = this.recentCaster();
    if (caster?.ult && !caster.dark) {
      const body = this.body(u);
      this.meshes.burst({ at: this.now, center: body, color: col(caster.profile.color, 1.4), size: 1.4, duration: 260, spikes: 10 });
      this.meshes.shock({ at: this.now, center: body, color: col(caster.profile.accent, 1.6), radius: 1.1, width: 0.04, duration: 340 });
      this.shake(0.3);
    }
  }

  private onStatus(e: Ev<"status">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const feet = this.feet(u);
    const body = this.body(u);
    switch (e.status) {
      case "rooted":
        this.meshes.ring({ at: this.now, center: feet, color: col("#a6d96b", 1.1), radius: 0.6, width: 0.12, duration: 600, fill: 0.2 });
        for (let i = 0; i < this.n(6); i++) {
          const a = (i / 6) * Math.PI * 2;
          this.over.spawn({ x: feet.x + Math.cos(a) * 0.35, y: 0.05, z: feet.z + Math.sin(a) * 0.35, vy: 2.2, life: 0.5, size: 0.14, color: col("#a6d96b", 1.2), cell: "leaf", rot: a, gravity: 6, hot: 0.3, fadeIn: 0, fadeOut: 0.5 });
        }
        break;
      case "marked":
        this.over.spawn({ x: body.x, y: body.y, z: body.z, life: 0.5, size: 1.3, sizeEnd: 0.55, color: col("#ff5f6b", 1.4), cell: "ring", hot: 0.5, fadeIn: 0.1, fadeOut: 0.6 });
        this.over.spawn({ x: body.x, y: body.y, z: body.z, life: 0.5, size: 0.9, sizeEnd: 0.35, color: col("#ff8f9a", 1.4), cell: "spark", spin: 4, hot: 1, fadeIn: 0.1, fadeOut: 0.6 });
        break;
      case "weak":
        for (let i = 0; i < this.n(3); i++) {
          this.over.spawn({ x: body.x + (i - 1) * 0.2, y: body.y + 0.3, z: body.z, vy: -0.8, life: 0.7, size: 0.16, color: col("#b48cff", 1.3), cell: "chevron", rot: Math.PI, hot: 0.4, fadeIn: 0.15, fadeOut: 0.5, delay: i * 0.07 });
        }
        break;
      case "cleanse":
        this.sparks(body, col("#ffffff", 1.4), 12, { up: 1.5, speed: [1.5, 3], gravity: -1, cell: "spark", life: [0.4, 0.6] });
        break;
      case "stunned":
        break;
    }
  }

  private onTaunt(e: Ev<"taunt">): void {
    const u = this.unit(e.id);
    if (!u) return;
    this.meshes.ring({ at: this.now, center: this.feet(u), color: col("#ff5f6b", 1.3), radius: 0.7, width: 0.1, duration: 450 });
    this.flash(this.body(u), col("#ff5f6b", 1.2), 0.6, 0.18);
  }

  private onSpawn(e: Ev<"spawn">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const feet = this.feet(u);
    this.heat(feet.clone().setY(0.6), 0.6, 650);
    this.meshes.ring({ at: this.now, center: feet, color: col(profile.color, 1.3), radius: 0.8, width: 0.12, duration: 450, fill: 0.3 });
    this.smoke(feet.clone().setY(0.2), col(DARK_CORE), 4, { size: 0.5, life: 0.7, rise: 0.8, alpha: 0.55 });
    this.swirl(feet, col(profile.color, 1.4), 10, { radius: 0.4, rise: 1.4 });
  }

  private onBossPhase(e: Ev<"bossPhase">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const body = this.body(u);
    this.dimUntil = this.now + 700;
    this.heat(body, 2, 900);
    this.flash(body, col(profile.color, 1.5), 2.4, 0.35);
    this.meshes.ring({ at: this.now, center: this.feet(u), color: col(profile.color, 1.4), radius: 2, width: 0.2, duration: 650 });
    this.smoke(body, col(DARK_CORE), 10, { size: 0.8, life: 1, rise: 0.9, alpha: 0.6, spread: 2 });
    this.sparks(body, col(profile.accent, 1.5), 20, { speed: [3, 7], up: 0.6 });
    this.shake(0.7);
  }

  private onSupernova(e: Ev<"supernova">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const body = this.body(u);
    const feet = this.feet(u);
    this.dimUntil = this.now + 900;
    this.heat(body, 2.4, 1000);
    this.flash(body, col("#ffb36b", 1.7), 3.6, 0.4);
    this.flare(body, col("#fff0d0", 1.8), 3, 0.45);
    this.meshes.ring({ at: this.now, center: feet, color: col("#ffb36b", 1.5), radius: 2.4, width: 0.25, duration: 700 });
    this.meshes.ring({ at: this.now + 120, center: feet, color: col("#ffe7a3", 1.4), radius: 3.2, width: 0.15, duration: 800 });
    this.motif(body, { color: "#ff8f3a", accent: "#ffe7a3", motif: "ember", weapon: "blunt" }, 36, { speed: [2.5, 6], up: 0.6 });
    this.sparks(body, col("#fff0d0", 1.7), 30, { speed: [4, 9], up: 0.5 });
    this.shake(1);
  }

  private onCollapse(e: Ev<"collapse">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const body = this.body(u);
    const feet = this.feet(u);
    this.heat(body, 1.6, 900);
    for (let i = 0; i < this.n(22); i++) {
      const d = randomDir(0.3).multiplyScalar(rand(1.1, 1.7));
      this.over.spawn({ x: body.x + d.x, y: body.y + d.y * 0.5, z: body.z + d.z, life: 0.34, size: 0.05, stretch: 0.06, color: col("#ff6b4a", 1.5), cell: "glow", hot: 1, pull: { x: body.x, y: body.y, z: body.z, k: 60 }, drag: 4, fadeIn: 0.2, fadeOut: 0.8 });
    }
    this.later(320, () => {
      this.flash(body, col("#ff6b4a", 1.6), 2.6, 0.35);
      this.meshes.ring({ at: this.now, center: feet, color: col("#ff6b4a", 1.4), radius: 1.8, width: 0.22, duration: 600 });
      this.motif(body, { color: "#ff5a3c", accent: "#ffb36b", motif: "ember", weapon: "blunt" }, 24, { speed: [2, 5], up: 0.6 });
      this.shake(0.7);
    });
  }

  private onRevive(e: Ev<"revive">): void {
    const u = this.unit(e.id);
    const profile = u ? profileOf(u.kind, u.side) : PLAIN;
    const feet = this.cell(e.at, 0);
    this.heat(feet.clone().setY(0.7), 0.7, 900);
    this.meshes.pillar({ at: this.now, center: feet, color: col(GOLD, 1.4), radius: 0.5, height: 3.2, duration: 900 });
    this.meshes.ring({ at: this.now, center: feet, color: col(GOLD, 1.3), radius: 1.1, width: 0.14, duration: 650, fill: 0.2 });
    this.swirl(feet, col(profile.accent, 1.5), 18, { radius: 0.5, rise: 1.6, life: 1.1 });
    this.motif(feet.clone().setY(0.6), profile, 10, { speed: [1, 2.2], up: 1.5, gravity: -0.3 });
    this.flash(feet.clone().setY(0.6), col(GOLD, 1.5), 1.6, 0.3);
  }

  private onSummon(e: Ev<"summon">): void {
    const at = this.cell(e.at, 0);
    this.heat(at.clone().setY(0.4), 0.5, 500);
    this.rocks(at, col("#8d8a9e"), 8);
    this.smoke(at.clone().setY(0.15), col("#9a90c0", 0.6), 5, { size: 0.5, life: 0.7, alpha: 0.4 });
    this.meshes.ring({ at: this.now, center: at, color: col("#d8d0ff", 1.1), radius: 0.8, width: 0.12, duration: 420 });
    this.shake(0.2);
  }

  private onField(e: Ev<"field">): void {
    for (const p of e.cells.slice(0, 12)) {
      const at = this.cell(p, 0.15);
      switch (e.kind) {
        case "breu":
          this.smoke(at, col("#120a24"), 3, { size: 0.65, life: 1, rise: 0.4, alpha: 0.7 });
          this.sparks(at, col("#8a70ff", 1.3), 2, { up: 1, speed: [0.8, 1.6], gravity: -0.5 });
          break;
        case "nevoa":
          this.smoke(at, col("#d6c8ff", 0.8), 3, { size: 0.7, life: 1.1, rise: 0.3, alpha: 0.35 });
          break;
        case "fonte":
          this.motif(at, { color: "#5fdcff", accent: "#e0fbff", motif: "drop", weapon: "orb" }, 4, { up: 3, speed: [1.5, 2.5], size: 0.14 });
          break;
        case "tela":
          this.motif(at, { color: "#ff5fcb", accent: "#5fdcff", motif: "splat", weapon: "orb" }, 3, { up: 1.5, speed: [0.8, 1.6], size: 0.18 });
          break;
        case "eixo":
          this.sparks(at, col("#c3b0ff", 1.4), 3, { up: 2, speed: [1, 2], cell: "spark", gravity: -0.5, life: [0.5, 0.8] });
          this.meshes.ring({ at: this.now, center: at, color: col("#c3b0ff", 1.1), radius: 0.45, width: 0.08, duration: 500 });
          break;
      }
    }
  }

  private onForm(e: Ev<"form">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const profile = profileOf(u.kind, u.side);
    const feet = this.feet(u);
    this.swirl(feet, col(e.form === "peixe" ? "#5fdcff" : GOLD, 1.4), 16, { radius: 0.55, rise: 1.2 });
    this.flash(this.body(u), col(profile.color, 1.3), 1.1, 0.25);
    this.meshes.ring({ at: this.now, center: feet, color: col(profile.color, 1.2), radius: 0.8, width: 0.1, duration: 450 });
  }

  private onImmune(e: Ev<"immune">): void {
    const u = this.unit(e.id);
    if (!u) return;
    this.clink(this.body(u), u);
  }

  private onRefund(e: Ev<"refund">): void {
    const u = this.unit(e.id);
    if (!u) return;
    this.swirl(this.feet(u), col(GOLD, 1.5), 12, { radius: 0.45, rise: 1.6, cell: "spark", size: 0.1 });
  }

  private onRotate(e: Ev<"rotate">): void {
    const center = this.cell(e.center, 0);
    this.meshes.rune({ at: this.now, center, color: col("#c3b0ff", 1.2), size: 2.6, duration: 600, spin: e.turns === 3 ? -3 : 3 });
    this.swirl(center, col("#e0d6ff", 1.3), 14, { radius: 1.1, rise: 0.6 });
  }

  /** Cada pulinho pousa com um sopro de poeira; o Cometa deixa rastro de gelo. */
  private onMove(e: Ev<"move">): void {
    const u = this.unit(e.id);
    if (!u) return;
    const comet = u.kind === "cometa";
    // Avanço da ultimate (Touro, Áries): a corrida levanta poeira e lasca o chão a cada passo.
    const charge = this.ultOn(u.id) ? profileOf(u.kind, u.side) : null;
    for (let i = 1; i < e.path.length; i++) {
      const at = this.cell(e.path[i]!, 0.05);
      const last = i === e.path.length - 1;
      this.later(110 * i - 10, () => {
        this.smoke(at, col("#9a90c0", 0.5), 2, { size: 0.28, life: 0.45, rise: 0.15, alpha: 0.28, spread: 0.8 });
        if (comet) this.motif(at.clone().setY(0.5), profileOf("cometa", "enemy"), 3, { speed: [0.3, 0.8], up: 0.5, size: 0.14 });
        if (charge) {
          this.smoke(at.clone().setY(0.12), col(DUST, 0.55), 3, { size: 0.55, life: 0.7, rise: 0.25, spread: 1.6, alpha: 0.4 });
          this.rocks(at, col("#5d5672"), 3);
          this.meshes.ring({ at: this.now, center: at.clone().setY(0), color: col(charge.color, 1.4), radius: last ? 1.3 : 0.6, width: 0.12, duration: 360 });
          if (last) this.shake(0.3);
        }
      });
    }
  }

  // ---------------------------------------------------------------- inimigos

  private enemyAttack(u: Unit, profile: VfxProfile, plan: { beams: Ev<"beam">[]; hitAt: number | null }, from: V3, to: V3, self: boolean, arrive: number): void {
    const c = col(profile.color, 1.4);
    const feet = this.feet(u);
    const dir = to.clone().sub(from).setY(0);
    if (dir.lengthSq() > 1e-4) dir.normalize();
    else dir.set(0, 0, 1);
    // Carga: a energia se junta antes de sair.
    for (let i = 0; i < this.n(8); i++) {
      const d = randomDir(0.2).multiplyScalar(0.7);
      this.over.spawn({ x: from.x + d.x, y: from.y + d.y * 0.5, z: from.z + d.z, life: 0.18, size: 0.04, stretch: 0.05, color: c, cell: "glow", hot: 1, pull: { x: from.x, y: from.y, z: from.z, k: 120 }, fadeIn: 0.3, fadeOut: 0.8 });
    }
    this.flash(from, c, 0.7, 0.18);
    if (plan.beams.length > 0) return;
    switch (u.kind) {
      case "buraco": {
        // Puxão: tudo gira para dentro do buraco.
        for (let i = 0; i < this.n(26); i++) {
          this.over.spawn({ x: feet.x, y: rand(0.15, 0.7), z: feet.z, life: 0.6, size: rand(0.05, 0.1), color: i % 2 ? c : col(profile.accent, 1.2), cell: "glow", stretch: i % 3 ? 0 : 0.05, hot: 0.8, orbit: { r: rand(1.6, 2.6), w: rand(5, 8), rEnd: 0.1 }, fadeIn: 0.2, fadeOut: 0.6 });
        }
        this.smoke(feet.clone().setY(0.3), col(DARK_CORE), 5, { size: 0.6, life: 0.7, rise: 0.2, alpha: 0.6 });
        this.meshes.rune({ at: this.now, center: feet, color: c, size: 2.2, duration: 600, spin: -5 });
        return;
      }
      case "magnetar":
        for (let i = 0; i < 3; i++) this.meshes.ring({ at: this.now + i * 90, center: feet, color: i % 2 ? col(profile.accent, 1.3) : c, radius: 2.6, width: 0.1, duration: 480 });
        this.sparks(from, c, 14, { speed: [3, 6], up: 0 });
        this.shake(0.2);
        return;
      case "ana_branca":
        this.meshes.ring({ at: this.now, center: feet, color: c, radius: 1.3, width: 0.12, duration: 520, fill: 0.15 });
        this.swirl(feet, col(profile.accent, 1.3), 10, { radius: 0.5, cell: "hex", size: 0.12 });
        return;
      case "eclipse":
        if (self) {
          // Corona: anel de fogo em volta.
          this.meshes.ring({ at: this.now + 60, center: feet, color: c, radius: 1.6, width: 0.22, duration: 520, fill: 0.2 });
          for (let i = 0; i < this.n(24); i++) {
            const a = (i / 24) * Math.PI * 2;
            this.over.spawn({ x: feet.x + Math.cos(a) * 0.9, y: 0.4, z: feet.z + Math.sin(a) * 0.9, vx: Math.cos(a) * 2, vy: rand(0.5, 1.5), vz: Math.sin(a) * 2, life: 0.5, size: 0.22, sizeEnd: 0.05, color: i % 2 ? c : col(profile.accent, 1.4), cell: "ember", hot: 0.6, drag: 2, delay: 0.06, fadeIn: 0, fadeOut: 0.4 });
          }
          this.shake(0.3);
          return;
        }
        break;
      case "meteoro":
        this.launch({ path: [from.clone().add(V(0, 0.4, 0)), to.clone().setY(0.3)], start: this.now + 30, end: Math.max(this.now + 200, arrive), profile, kind: "meteor", arc: 2.2 });
        return;
      case "labareda": {
        for (let i = 0; i < this.n(30); i++) {
          const d = jitter(dir, 0.55);
          const speed = rand(3, 5.5);
          this.over.spawn({ x: from.x + dir.x * 0.25, y: from.y - 0.05, z: from.z + dir.z * 0.25, vx: d.x * speed, vy: d.y * speed * 0.3 + 0.4, vz: d.z * speed, life: rand(0.3, 0.45), size: rand(0.14, 0.24), sizeEnd: 0.4, color: i % 3 ? c : col(profile.accent, 1.5), cell: "ember", rot: Math.atan2(d.x, d.z), hot: 0.7, drag: 2.5, fadeIn: 0, fadeOut: 0.35, delay: i * 0.004 });
        }
        this.smoke(to.clone().setY(0.3), col("#3a2030"), 3, { size: 0.5, life: 0.6, alpha: 0.45, delay: 0.12 });
        return;
      }
      case "gigante":
      case "asteroide":
      case "cometa": {
        const ground = to.clone().setY(0);
        this.meshes.ring({ at: this.now + 90, center: ground, color: c, radius: 0.9, width: 0.15, duration: 420 });
        this.rocks(ground, col(u.kind === "cometa" ? "#9ad6ff" : "#6a4a5a"), 6, 0.09);
        this.flash(to, c, 1.0, 0.18, 0.09);
        this.later(90, () => this.shake(0.25));
        return;
      }
      default:
        break;
    }
    // Golpe padrão (Fragmento, Espectro, Umbra sem raio): corte escuro.
    const hit = to.clone().addScaledVector(dir, -0.12);
    if (profile.weapon === "claw") {
      const tilt = rand(0.5, 0.8) * (Math.random() < 0.5 ? -1 : 1);
      for (let i = 0; i < 3; i++) {
        this.meshes.slash({ at: this.now + 60 + i * 30, center: hit, dir, color: c, core: col(profile.accent, 1.4), shape: "claw", scale: 0.85, tilt, offset: (i - 1) * 0.2, duration: 240 });
      }
    } else {
      const flip = Math.random() < 0.5;
      this.meshes.slash({ at: this.now + 60, center: hit, dir, color: c, core: col(profile.accent, 1.4), shape: "blade", scale: 1.35, tilt: rand(0.35, 0.7) * (flip ? -1 : 1), flip, duration: 250 });
    }
    this.smoke(hit, col(DARK_CORE), 2, { size: 0.45, life: 0.5, alpha: 0.5, delay: 0.1 });
  }
}
