import { CURRENT_BANNER } from "../data/banners";
import { HEROES, HERO_IDS, MAX_AWAKENING, type HeroId } from "../data/heroes";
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
}

export interface SaveData {
  saveVersion: number;
  seed: string;
  createdAt: string;
  updatedAt: string;
  fragments: number;
  dust: number;
  roster: Partial<Record<HeroId, OwnedHero>>;
  squad: HeroId[];
  gacha: { rng: RngState; pity: Record<string, PityState> };
  run: RunState | null;
  /** Contador de expedições, para cada uma ter semente própria. */
  runCount: number;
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
  for (const id of STARTER_HEROES) roster[id] = { awakening: 0, copies: 1, obtainedAt: iso };
  return {
    saveVersion: SAVE_VERSION,
    seed,
    createdAt: iso,
    updatedAt: iso,
    fragments: STARTER_FRAGMENTS,
    dust: 0,
    roster,
    squad: [...STARTER_HEROES],
    gacha: { rng: seedState(`${seed}:gacha`), pity: { [CURRENT_BANNER.id]: emptyPity() } },
    run: null,
    runCount: 0,
    settings: defaultSettings(),
    stats: { pulls: 0, battlesWon: 0, runsWon: 0, runsLost: 0, bossCleared: false },
    flags: { firstPullDone: false },
  };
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
      roster[id] = {
        awakening: Math.min(MAX_AWAKENING, num(entry.awakening, 0)),
        copies: num(entry.copies, 1, 1),
        obtainedAt: typeof entry.obtainedAt === "string" ? entry.obtainedAt : now.toISOString(),
      };
    }
  }
  if (Object.keys(roster).length === 0) Object.assign(roster, base.roster);

  const squad = (Array.isArray(doc.squad) ? doc.squad : [])
    .filter((id, i, all): id is HeroId => isHero(id) && !!roster[id] && all.indexOf(id) === i)
    .slice(0, SQUAD_SIZE);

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

  return {
    saveVersion: SAVE_VERSION,
    seed,
    createdAt: typeof doc.createdAt === "string" ? doc.createdAt : base.createdAt,
    updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : base.updatedAt,
    fragments: num(doc.fragments, base.fragments),
    dust: num(doc.dust, 0),
    roster,
    squad: squad.length > 0 ? squad : (Object.keys(roster) as HeroId[]).slice(0, SQUAD_SIZE),
    gacha: { rng: isRngState(gachaDoc.rng) ? gachaDoc.rng : base.gacha.rng, pity },
    run,
    runCount: num(doc.runCount, 0),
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
      bossCleared: bool(statsDoc.bossCleared, false),
    },
    flags: { firstPullDone: bool(flagsDoc.firstPullDone, false) },
  };
}

/** Expedições salvas antes dos Despertares especiais não guardavam o nível: vale o da coleção. */
function sanitizeRun(doc: Doc, roster: SaveData["roster"]): RunState {
  const run = doc as unknown as RunState;
  const party = (doc.party as unknown[]).filter(isRecord).map((m) => {
    const member = m as unknown as RunState["party"][number];
    const fallback = isHero(member.heroId) ? (roster[member.heroId]?.awakening ?? 0) : 0;
    return { ...member, awakening: Math.min(MAX_AWAKENING, num(m.awakening, fallback)) };
  });
  return { ...run, party };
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
