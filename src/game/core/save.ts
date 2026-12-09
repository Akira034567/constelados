import { CURRENT_BANNER } from "../data/banners";
import { HEROES, HERO_IDS, MAX_AWAKENING, type HeroId } from "../data/heroes";
import { nebulaById } from "../data/nebulae";
import { levelCap, MAX_ASCENSION, xpToNext } from "../data/progression";
import { SKIES } from "../data/skies";
import type { BattleState } from "./battle";
import { emptyPity, type PityState } from "./gacha";
import { randomSeed, seedState, type RngState } from "./rng";
import type { RunState } from "./run";

export const SAVE_VERSION = 1;
export const SAVE_KEY = "constelados.save";
export const STARTER_HEROES: HeroId[] = ["lince", "flecha", "corvo"];
export const STARTER_FRAGMENTS = 2000;
export const SQUAD_SIZE = 4;

export type Quality = "low" | "medium" | "high";

export interface Settings {
  quality: Quality;
  reducedMotion: boolean;
  sound: boolean;
  haptics: boolean;
}

export interface OwnedHero {
  awakening: number;
  copies: number;
  obtainedAt: string;
  /** 1–40, travado no teto da Ascensão. */
  level: number;
  /** Experiência dentro do nível atual. */
  xp: number;
  /** Ascensão Estelar, 0–3. */
  ascension: number;
}

/**
 * Formação: a posição N é a vaga N, que vira a casa DEPLOY[N] na batalha. Vaga vazia é `null`;
 * sempre há SQUAD_SIZE posições.
 */
export type Squad = (HeroId | null)[];

/** Luta avulsa numa Nebulosa, guardada para sobreviver ao fechar o app. */
export interface NebulaBattle {
  nebulaId: string;
  battle: BattleState;
}

export const newHero = (now: Date): OwnedHero => ({ awakening: 0, copies: 1, obtainedAt: now.toISOString(), level: 1, xp: 0, ascension: 0 });

/** Os heróis da formação com a vaga de cada um, na ordem das vagas. */
export const squadMembers = (squad: Squad): { heroId: HeroId; slot: number }[] =>
  squad.flatMap((heroId, slot) => (heroId ? [{ heroId, slot }] : []));

/** Só os heróis da formação, na ordem das vagas. */
export const squadIds = (squad: Squad): HeroId[] => squad.filter((id): id is HeroId => !!id);

export interface SaveData {
  saveVersion: number;
  seed: string;
  createdAt: string;
  updatedAt: string;
  fragments: number;
  dust: number;
  roster: Partial<Record<HeroId, OwnedHero>>;
  squad: Squad;
  gacha: { rng: RngState; pity: Record<string, PityState> };
  run: RunState | null;
  /** Contador de expedições, para cada uma ter semente própria. */
  runCount: number;
  nebula: NebulaBattle | null;
  /** Contador de lutas nas Nebulosas (semente de cada uma). */
  nebulaCount: number;
  /** Maior Céu vencido (0 = nenhum) e quantas Nebulosas já foram vencidas, na ordem. */
  progress: { skyCleared: number; nebulaCleared: number };
  settings: Settings;
  stats: { pulls: number; battlesWon: number; runsWon: number; runsLost: number; bossCleared: boolean };
  flags: { firstPullDone: boolean };
}

export function defaultSettings(): Settings {
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { quality: "medium", reducedMotion: reduced, sound: true, haptics: true };
}

export function createDefaultSave(seed = randomSeed(), now = new Date()): SaveData {
  const iso = now.toISOString();
  const roster: SaveData["roster"] = {};
  for (const id of STARTER_HEROES) roster[id] = newHero(now);
  return {
    saveVersion: SAVE_VERSION,
    seed,
    createdAt: iso,
    updatedAt: iso,
    fragments: STARTER_FRAGMENTS,
    dust: 0,
    roster,
    squad: padSquad([...STARTER_HEROES]),
    gacha: { rng: seedState(`${seed}:gacha`), pity: { [CURRENT_BANNER.id]: emptyPity() } },
    run: null,
    runCount: 0,
    nebula: null,
    nebulaCount: 0,
    progress: { skyCleared: 0, nebulaCleared: 0 },
    settings: defaultSettings(),
    stats: { pulls: 0, battlesWon: 0, runsWon: 0, runsLost: 0, bossCleared: false },
    flags: { firstPullDone: false },
  };
}

/** Completa com vagas vazias até SQUAD_SIZE (ou corta o excesso). */
export function padSquad(list: (HeroId | null)[]): Squad {
  return Array.from({ length: SQUAD_SIZE }, (_, i) => list[i] ?? null);
}

/**
 * Formação válida: só heróis possuídos, sem repetir (a repetição vira vaga vazia), SQUAD_SIZE
 * posições. Saves antigos guardavam a lista corrida, sem vagas vazias: vale como vagas 1, 2, 3...
 */
export function cleanSquad(list: unknown[], roster: SaveData["roster"]): Squad {
  const seen = new Set<HeroId>();
  return padSquad(
    list.slice(0, SQUAD_SIZE).map((id) => {
      if (!isHero(id) || !roster[id] || seen.has(id)) return null;
      seen.add(id);
      return id;
    }),
  );
}

// ------------------------------------------------------------------ migrações e saneamento

type Doc = Record<string, unknown>;
/** Cada migração leva o documento da versão N para N+1. A v1 é a primeira: ainda não há nenhuma. */
const MIGRATIONS: Record<number, (doc: Doc) => Doc> = {};

export function migrate(doc: Doc, from: number, to = SAVE_VERSION): Doc {
  let current = doc;
  for (let v = from; v < to; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`sem migração da v${v}`);
    current = step(current);
  }
  return current;
}

const isRecord = (value: unknown): value is Doc => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback: number, min = 0) => (typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.floor(value)) : fallback);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const isHero = (value: unknown): value is HeroId => typeof value === "string" && value in HEROES;
const isRngState = (value: unknown): value is RngState => Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === "number");

/**
 * Confere tudo o que veio do disco (ou de um código importado): campo faltando volta ao padrão,
 * herói desconhecido some, número negativo vira zero. Nunca lança.
 */
export function sanitizeSave(raw: unknown, now = new Date()): SaveData {
  const doc = isRecord(raw) ? raw : {};
  const seed = typeof doc.seed === "string" && doc.seed ? doc.seed : randomSeed();
  const base = createDefaultSave(seed, now);

  const roster: SaveData["roster"] = {};
  if (isRecord(doc.roster)) {
    for (const [id, entry] of Object.entries(doc.roster)) {
      if (!isHero(id) || !isRecord(entry)) continue;
      const ascension = Math.min(MAX_ASCENSION, num(entry.ascension, 0));
      const level = Math.min(levelCap(ascension), num(entry.level, 1, 1));
      roster[id] = {
        awakening: Math.min(MAX_AWAKENING, num(entry.awakening, 0)),
        copies: num(entry.copies, 1, 1),
        obtainedAt: typeof entry.obtainedAt === "string" ? entry.obtainedAt : now.toISOString(),
        level,
        // No teto a experiência não acumula.
        xp: level >= levelCap(ascension) ? 0 : Math.min(xpToNext(level) - 1, num(entry.xp, 0)),
        ascension,
      };
    }
  }
  if (Object.keys(roster).length === 0) Object.assign(roster, base.roster);

  const squad = cleanSquad(Array.isArray(doc.squad) ? doc.squad : [], roster);

  const gachaDoc = isRecord(doc.gacha) ? doc.gacha : {};
  const pity: Record<string, PityState> = { ...base.gacha.pity };
  if (isRecord(gachaDoc.pity)) {
    for (const [bannerId, entry] of Object.entries(gachaDoc.pity)) {
      if (!isRecord(entry)) continue;
      pity[bannerId] = {
        since6: num(entry.since6, 0),
        since5: num(entry.since5, 0),
        guaranteed6: bool(entry.guaranteed6, false),
        spark: num(entry.spark, 0),
        total: num(entry.total, 0),
      };
    }
  }

  const settingsDoc = isRecord(doc.settings) ? doc.settings : {};
  const quality = settingsDoc.quality === "low" || settingsDoc.quality === "high" || settingsDoc.quality === "medium" ? settingsDoc.quality : base.settings.quality;
  const statsDoc = isRecord(doc.stats) ? doc.stats : {};
  const flagsDoc = isRecord(doc.flags) ? doc.flags : {};
  const run = isRecord(doc.run) && Array.isArray(doc.run.nodes) && Array.isArray(doc.run.party) ? sanitizeRun(doc.run, roster) : null;
  const nebulaDoc = isRecord(doc.nebula) ? doc.nebula : null;
  const nebula =
    nebulaDoc && typeof nebulaDoc.nebulaId === "string" && nebulaById(nebulaDoc.nebulaId) && isRecord(nebulaDoc.battle) && Array.isArray(nebulaDoc.battle.units)
      ? { nebulaId: nebulaDoc.nebulaId, battle: nebulaDoc.battle as unknown as BattleState }
      : null;
  const progressDoc = isRecord(doc.progress) ? doc.progress : {};
  const bossCleared = bool(statsDoc.bossCleared, false);

  return {
    saveVersion: SAVE_VERSION,
    seed,
    createdAt: typeof doc.createdAt === "string" ? doc.createdAt : base.createdAt,
    updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : base.updatedAt,
    fragments: num(doc.fragments, base.fragments),
    dust: num(doc.dust, 0),
    roster,
    squad: squadIds(squad).length > 0 ? squad : padSquad(Object.keys(roster) as HeroId[]),
    gacha: { rng: isRngState(gachaDoc.rng) ? gachaDoc.rng : base.gacha.rng, pity },
    run,
    runCount: num(doc.runCount, 0),
    nebula,
    nebulaCount: num(doc.nebulaCount, 0),
    progress: {
      // Saves de antes dos Céus: quem já venceu o Eclipse venceu o Céu I.
      skyCleared: Math.min(SKIES.length, num(progressDoc.skyCleared, bossCleared ? 1 : 0)),
      nebulaCleared: num(progressDoc.nebulaCleared, 0),
    },
    settings: {
      quality,
      reducedMotion: bool(settingsDoc.reducedMotion, base.settings.reducedMotion),
      sound: bool(settingsDoc.sound, true),
      haptics: bool(settingsDoc.haptics, true),
    },
    stats: {
      pulls: num(statsDoc.pulls, 0),
      battlesWon: num(statsDoc.battlesWon, 0),
      runsWon: num(statsDoc.runsWon, 0),
      runsLost: num(statsDoc.runsLost, 0),
      bossCleared,
    },
    flags: { firstPullDone: bool(flagsDoc.firstPullDone, false) },
  };
}

/**
 * Expedições salvas antes dos Despertares especiais não guardavam o Despertar; antes dos níveis,
 * nem nível, Ascensão, vaga ou Céu. O que falta vem da coleção (ou da ordem da lista).
 */
function sanitizeRun(doc: Doc, roster: SaveData["roster"]): RunState {
  const run = doc as unknown as RunState;
  const party = (doc.party as unknown[]).filter(isRecord).map((m, i) => {
    const member = m as unknown as RunState["party"][number];
    const owned = isHero(member.heroId) ? roster[member.heroId] : undefined;
    return {
      ...member,
      awakening: Math.min(MAX_AWAKENING, num(m.awakening, owned?.awakening ?? 0)),
      level: num(m.level, 1, 1),
      ascension: Math.min(MAX_ASCENSION, num(m.ascension, 0)),
      shield: num(m.shield, 0),
      slot: Math.min(SQUAD_SIZE - 1, num(m.slot, i)),
    };
  });
  const sky = Math.min(SKIES.length, num(doc.sky, 1, 1));
  return { ...run, party, sky, enemyLevel: num(doc.enemyLevel, SKIES[sky - 1]!.enemyLevel, 1) };
}

// ------------------------------------------------------------------ persistência

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadSave(storage: SaveStorage | null, opts: { seed?: string; now?: Date } = {}): { save: SaveData; corrupted: boolean } {
  const now = opts.now ?? new Date();
  let raw: string | null = null;
  try {
    raw = storage?.getItem(SAVE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === null) return { save: createDefaultSave(opts.seed, now), corrupted: false };
  try {
    const parsed = JSON.parse(raw) as Doc;
    const version = typeof parsed.saveVersion === "number" ? parsed.saveVersion : 1;
    const migrated = version < SAVE_VERSION ? migrate(parsed, version) : parsed;
    return { save: sanitizeSave(migrated, now), corrupted: false };
  } catch {
    return { save: createDefaultSave(opts.seed, now), corrupted: true };
  }
}

export function writeSave(storage: SaveStorage | null, save: SaveData): void {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Modo privado ou cota cheia: o jogo segue em memória.
  }
}

// ------------------------------------------------------------------ código de exportação

/** Código copiável: JSON em base64 (UTF-8), sem a expedição em andamento para ficar curto. */
export function exportCode(save: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...save, run: null }));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function importCode(code: string, now = new Date()): SaveData {
  const binary = atob(code.trim());
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Doc;
  if (!isRecord(parsed) || !isRecord(parsed.roster)) throw new Error("código inválido");
  const version = typeof parsed.saveVersion === "number" ? parsed.saveVersion : 1;
  return sanitizeSave(version < SAVE_VERSION ? migrate(parsed, version) : parsed, now);
}

export const ownedHeroIds = (save: SaveData) => HERO_IDS.filter((id) => save.roster[id]);
