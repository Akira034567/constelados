import { bannerById } from "../data/banners";
import { CHAPTERS, STAGES } from "../data/campaign";
import { ELITE_PER_CHAPTER, ELITE_STAGES } from "../data/elite";
import { EVENT_MILESTONES, PROVA_COUNT } from "../data/events";
import { WELCOME_GIFTS } from "../data/gifts";
import { HEROES, HERO_IDS, MAX_AWAKENING, type HeroId } from "../data/heroes";
import { nebulaById } from "../data/nebulae";
import { levelCap, MAX_ASCENSION, STARTER_ELIXIRS, xpToNext } from "../data/progression";
import type { BattleState } from "./battle";
import type { StageBattle } from "./campaign";
import { emptyPity, GUARANTEE_4_EVERY, HARD_PITY, STARTER_PULLS, type PityState } from "./gacha";
import { randomSeed, seedState, type RngState } from "./rng";

export const SAVE_VERSION = 6;
export const SAVE_KEY = "constelados.save";
export const STARTER_HEROES: HeroId[] = ["lince", "flecha", "corvo"];
export const STARTER_FRAGMENTS = 2000;
export const SQUAD_SIZE = 4;
/** Quantos times o jogador pode deixar montados (escolhe um antes de cada luta). */
export const TEAM_COUNT = 5;

export type Quality = "low" | "medium" | "high";

export interface Settings {
  quality: Quality;
  reducedMotion: boolean;
  sound: boolean;
  haptics: boolean;
  /** Velocidade das animações na vez do Eclipse (1×, 2× ou 3×). */
  battleSpeed: 1 | 2 | 3;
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
  /** O jogador já fez alguma coisa nesta luta (ver `dropUnplayedBattle`). */
  played: boolean;
}

/**
 * Luta da Elite ou de uma Prova do Evento, guardada para sobreviver ao fechar o app. A Prova lembra
 * o Evento em que começou e a Magnitude do esquadrão que entrou (a 3ª estrela).
 */
export type ChallengeBattle =
  | { kind: "elite"; index: number; battle: BattleState; played: boolean }
  | { kind: "event"; eventKey: string; prova: number; magnitude: number; battle: BattleState; played: boolean };

/** Elite: estágios vencidos em cada capítulo (0 a 5) e as estrelas de cada estágio, pelo índice. */
export interface EliteProgress {
  cleared: number[];
  stars: number[];
}

/** Evento: de qual janela é o progresso, as estrelas de cada Prova e os marcos já pagos. */
export interface EventProgress {
  key: string;
  stars: number[];
  /** Índices de `EVENT_MILESTONES` já entregues. */
  claimed: number[];
}

/** Loja: a semana do estoque e quanto já se comprou de cada item nela. */
export interface ShopState {
  week: number;
  bought: Record<string, number>;
}

/** Login diário: o dia (de Brasília, ver `dayNumber`) do último presente e quantos já recebeu. */
export interface DailyLogin {
  /** −1: nunca recebeu. */
  lastDay: number;
  count: number;
}

/** Varreduras da Carta Celeste: o dia (de Brasília) e quantas já foram feitas nele. */
export interface SweepLog {
  /** −1: nunca varreu. */
  day: number;
  used: number;
}

/** Boas-vindas: quantos dos dez presentes já recebeu e o dia do último. */
export interface WelcomeProgress {
  claimed: number;
  /** −1: nunca recebeu. */
  lastDay: number;
}

/** Já há uma luta em andamento (uma por vez, de qualquer modo). */
export const battleInProgress = (save: SaveData) => !!(save.stage || save.nebula || save.challenge);

/**
 * Luta em que o jogador ainda não fez nada não conta como salva: some como se ele nunca tivesse
 * entrado, e ele fica livre para trocar o esquadrão ou escolher outra luta. O contador volta junto,
 * então entrar de novo no mesmo lugar dá a mesma luta (sair e entrar não sorteia outra). Muta o save
 * e devolve se havia uma luta assim.
 */
export function dropUnplayedBattle(save: SaveData): boolean {
  if (save.nebula && !save.nebula.played) {
    save.nebula = null;
    save.nebulaCount = Math.max(0, save.nebulaCount - 1);
    return true;
  }
  if (save.stage && !save.stage.played) {
    save.stage = null;
    save.stageCount = Math.max(0, save.stageCount - 1);
    return true;
  }
  if (save.challenge && !save.challenge.played) {
    save.challenge = null;
    save.challengeCount = Math.max(0, save.challengeCount - 1);
    return true;
  }
  return false;
}

export const newHero = (now: Date): OwnedHero => ({ awakening: 0, copies: 1, obtainedAt: now.toISOString(), level: 1, xp: 0, ascension: 0 });

/** Os heróis da formação com a vaga de cada um, na ordem das vagas. */
export const squadMembers = (squad: Squad): { heroId: HeroId; slot: number }[] =>
  squad.flatMap((heroId, slot) => (heroId ? [{ heroId, slot }] : []));

/** Só os heróis da formação, na ordem das vagas. */
export const squadIds = (squad: Squad): HeroId[] => squad.filter((id): id is HeroId => !!id);

/** Até onde o jogador chegou na Carta Celeste. */
export interface CampaignProgress {
  /** Quantos estágios já foram vencidos (o próximo a jogar é este índice). */
  cleared: number;
  /** Melhor resultado (0–3 estrelas) de cada estágio, pelo índice. */
  stars: number[];
}

/** Passos do tutorial já vistos. */
export interface TutorialFlags {
  /** A abertura (história e o que fazer). */
  intro: boolean;
  /** A primeira luta guiada. */
  battle: boolean;
  /** Evoluir um herói com Elixir. */
  level: boolean;
}

export interface GachaSave {
  rng: RngState;
  /** Um contador só, para todos os banners: o que se puxou num conta no seguinte. */
  pity: PityState;
  /** Faísca de cada banner da rotação (pelo id do banner). */
  spark: Record<string, number>;
  /** Estreia: o banner que a conta escolheu (`null` até escolher) e quantas puxadas já fez nele. */
  starter: { bannerId: HeroId | null; pulls: number };
}

export interface SaveData {
  saveVersion: number;
  seed: string;
  createdAt: string;
  updatedAt: string;
  fragments: number;
  dust: number;
  /** Elixires Estelares: a experiência que o jogador gasta para subir o nível dos heróis. */
  elixirs: number;
  /** Astrolábios: a moeda da Loja, ganha na Elite e nos Eventos. */
  astrolabes: number;
  roster: Partial<Record<HeroId, OwnedHero>>;
  /** A formação da vez: a do time escolhido (`teams[team]`), a que entra na próxima luta. Nunca vazia. */
  squad: Squad;
  /** Os TEAM_COUNT times montados pelo jogador. Time que ainda não foi montado fica com as vagas vazias. */
  teams: Squad[];
  /** O time escolhido por último (o índice em `teams`). */
  team: number;
  gacha: GachaSave;
  campaign: CampaignProgress;
  /** Luta de estágio em andamento. */
  stage: StageBattle | null;
  /** Contador de lutas de estágio (semente de cada uma). */
  stageCount: number;
  nebula: NebulaBattle | null;
  /** Contador de lutas nas Nebulosas (semente de cada uma). */
  nebulaCount: number;
  /** Quantas Nebulosas já foram vencidas, na ordem. */
  progress: { nebulaCleared: number };
  elite: EliteProgress;
  event: EventProgress;
  shop: ShopState;
  /** Luta da Elite ou do Evento em andamento. */
  challenge: ChallengeBattle | null;
  daily: DailyLogin;
  welcome: WelcomeProgress;
  sweeps: SweepLog;
  /** Contador de lutas da Elite e do Evento (semente de cada uma). */
  challengeCount: number;
  settings: Settings;
  stats: { pulls: number; battlesWon: number; bossCleared: boolean };
  tutorial: TutorialFlags;
  /** `tips`: dicas de primeira visita já fechadas (por id). */
  flags: { firstPullDone: boolean; tips: string[] };
}

export function defaultSettings(): Settings {
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { quality: "medium", reducedMotion: reduced, sound: true, haptics: true, battleSpeed: 1 };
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
    elixirs: STARTER_ELIXIRS,
    astrolabes: 0,
    roster,
    squad: padSquad([...STARTER_HEROES]),
    teams: [padSquad([...STARTER_HEROES]), ...emptyTeams(TEAM_COUNT - 1)],
    team: 0,
    gacha: { rng: seedState(`${seed}:gacha`), pity: emptyPity(), spark: {}, starter: { bannerId: null, pulls: 0 } },
    campaign: { cleared: 0, stars: [] },
    stage: null,
    stageCount: 0,
    nebula: null,
    nebulaCount: 0,
    progress: { nebulaCleared: 0 },
    elite: { cleared: CHAPTERS.map(() => 0), stars: [] },
    event: { key: "", stars: [], claimed: [] },
    shop: { week: -1, bought: {} },
    challenge: null,
    challengeCount: 0,
    daily: { lastDay: -1, count: 0 },
    welcome: { claimed: 0, lastDay: -1 },
    sweeps: { day: -1, used: 0 },
    settings: defaultSettings(),
    stats: { pulls: 0, battlesWon: 0, bossCleared: false },
    tutorial: { intro: false, battle: false, level: false },
    flags: { firstPullDone: false, tips: [] },
  };
}

/** `n` times ainda não montados (todas as vagas vazias). */
export const emptyTeams = (n: number): Squad[] => Array.from({ length: n }, () => padSquad([]));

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
/** Cada migração leva o documento da versão N para N+1. */
const MIGRATIONS: Record<number, (doc: Doc) => Doc> = {
  /**
   * v1 → v2: a expedição em roguelite virou a Carta Celeste. Cada Céu vencido vale o capítulo
   * inteiro (com uma estrela por estágio); a expedição em andamento se perde, e a conta ganha os
   * Elixires iniciais, já que as lutas agora dão bem menos experiência.
   */
  1: (doc) => {
    const progress = isRecord(doc.progress) ? doc.progress : {};
    const stats = isRecord(doc.stats) ? doc.stats : {};
    const skies = num(progress.skyCleared, bool(stats.bossCleared, false) ? 1 : 0);
    const cleared = Math.min(STAGES.length, skies * 10);
    const rest = { ...doc };
    delete rest.run;
    delete rest.runCount;
    return {
      ...rest,
      saveVersion: 2,
      elixirs: num(doc.elixirs, STARTER_ELIXIRS),
      campaign: { cleared, stars: Array.from({ length: cleared }, () => 1) },
      progress: { nebulaCleared: num(progress.nebulaCleared, 0) },
    };
  },

  /**
   * v2 → v3: cada banner tinha os próprios contadores; agora o pity é um só e vale para todos.
   * Fica o mais adiantado. A garantia de ★5 virou de ★4 (o contador recomeça) e o 50/50 acabou.
   * O banner do Órion trocou de id ("cacador" → "orion") e leva a Faísca junto. Quem já jogava
   * também ganha a Estreia.
   */
  2: (doc) => {
    const gacha = isRecord(doc.gacha) ? doc.gacha : {};
    const old = isRecord(gacha.pity) ? gacha.pity : {};
    let since6 = 0;
    const spark: Record<string, number> = {};
    for (const [id, entry] of Object.entries(old)) {
      if (!isRecord(entry)) continue;
      since6 = Math.max(since6, num(entry.since6, 0));
      spark[id === "cacador" ? "orion" : id] = num(entry.spark, 0);
    }
    return {
      ...doc,
      saveVersion: 3,
      gacha: { rng: gacha.rng, pity: { since6, since4: 0 }, spark, starter: { bannerId: null, pulls: 0 } },
    };
  },

  /** v3 → v4: chegam a Elite, os Eventos e a Loja; tudo começa do zero (o saneamento preenche). */
  3: (doc) => ({ ...doc, saveVersion: 4 }),

  /**
   * v4 → v5: chegam o Login diário e as Boas-vindas, do zero (o saneamento preenche). Quem já jogava
   * também ganha as Boas-vindas inteiras: a conta mais velha tem poucos dias.
   */
  4: (doc) => ({ ...doc, saveVersion: 5 }),

  /**
   * v5 → v6: a tela de Esquadrão virou o menu de antes da luta, com até TEAM_COUNT times. A formação
   * que o jogador tinha vira o Time 1 (o saneamento preenche os outros, vazios).
   */
  5: (doc) => ({ ...doc, saveVersion: 6, teams: [Array.isArray(doc.squad) ? doc.squad : []], team: 0 }),
};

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
  const active = squadIds(squad).length > 0 ? squad : padSquad(Object.keys(roster) as HeroId[]);
  const teamsDoc = Array.isArray(doc.teams) ? doc.teams : [];
  const teams = Array.from({ length: TEAM_COUNT }, (_, i) => cleanSquad(Array.isArray(teamsDoc[i]) ? teamsDoc[i] : [], roster));
  const team = Math.min(TEAM_COUNT - 1, num(doc.team, 0));
  // A formação da vez manda: o time escolhido é sempre ela.
  teams[team] = active;

  const gachaDoc = isRecord(doc.gacha) ? doc.gacha : {};
  const pityDoc = isRecord(gachaDoc.pity) ? gachaDoc.pity : {};
  const pity: PityState = {
    since6: Math.min(HARD_PITY - 1, num(pityDoc.since6, 0)),
    since4: Math.min(GUARANTEE_4_EVERY - 1, num(pityDoc.since4, 0)),
  };
  const spark: Record<string, number> = {};
  if (isRecord(gachaDoc.spark)) {
    for (const [bannerId, value] of Object.entries(gachaDoc.spark)) if (bannerById(bannerId)) spark[bannerId] = num(value, 0);
  }
  const starterDoc = isRecord(gachaDoc.starter) ? gachaDoc.starter : {};
  const starter = {
    bannerId: typeof starterDoc.bannerId === "string" && bannerById(starterDoc.bannerId) ? (starterDoc.bannerId as HeroId) : null,
    pulls: Math.min(STARTER_PULLS, num(starterDoc.pulls, 0)),
  };

  const settingsDoc = isRecord(doc.settings) ? doc.settings : {};
  const quality = settingsDoc.quality === "low" || settingsDoc.quality === "high" || settingsDoc.quality === "medium" ? settingsDoc.quality : base.settings.quality;
  const statsDoc = isRecord(doc.stats) ? doc.stats : {};
  const flagsDoc = isRecord(doc.flags) ? doc.flags : {};
  const tutorialDoc = isRecord(doc.tutorial) ? doc.tutorial : {};
  const nebulaDoc = isRecord(doc.nebula) ? doc.nebula : null;
  const nebula =
    nebulaDoc && typeof nebulaDoc.nebulaId === "string" && nebulaById(nebulaDoc.nebulaId) && isRecord(nebulaDoc.battle) && Array.isArray(nebulaDoc.battle.units)
      ? { nebulaId: nebulaDoc.nebulaId, battle: nebulaDoc.battle as unknown as BattleState, played: bool(nebulaDoc.played, true) }
      : null;
  const campaignDoc = isRecord(doc.campaign) ? doc.campaign : {};
  const cleared = Math.min(STAGES.length, num(campaignDoc.cleared, 0));
  const stars = (Array.isArray(campaignDoc.stars) ? campaignDoc.stars : []).slice(0, STAGES.length).map((n) => Math.min(3, num(n, 0)));
  const stageDoc = isRecord(doc.stage) ? doc.stage : null;
  const stageIndex = stageDoc ? num(stageDoc.stageIndex, -1, -1) : -1;
  // Uma luta por vez: se houver as duas (save mexido à mão), fica a da Nebulosa.
  const stage =
    !nebula && stageDoc && stageIndex >= 0 && stageIndex <= cleared && STAGES[stageIndex] && isRecord(stageDoc.battle) && Array.isArray(stageDoc.battle.units)
      ? { stageIndex, battle: stageDoc.battle as unknown as BattleState, played: bool(stageDoc.played, true) }
      : null;
  const progressDoc = isRecord(doc.progress) ? doc.progress : {};
  const bossCleared = bool(statsDoc.bossCleared, false);

  const eliteDoc = isRecord(doc.elite) ? doc.elite : {};
  const eliteCleared = CHAPTERS.map((_, c) => Math.min(ELITE_PER_CHAPTER, num(Array.isArray(eliteDoc.cleared) ? eliteDoc.cleared[c] : 0, 0)));
  const eliteStars = (Array.isArray(eliteDoc.stars) ? eliteDoc.stars : []).slice(0, ELITE_STAGES.length).map((n) => Math.min(3, num(n, 0)));
  const eventDoc = isRecord(doc.event) ? doc.event : {};
  const eventProgress = {
    key: typeof eventDoc.key === "string" ? eventDoc.key : "",
    stars: (Array.isArray(eventDoc.stars) ? eventDoc.stars : []).slice(0, PROVA_COUNT).map((n) => Math.min(3, num(n, 0))),
    claimed: [...new Set((Array.isArray(eventDoc.claimed) ? eventDoc.claimed : []).map((n) => num(n, -1, -1)))].filter((i) => i >= 0 && i < EVENT_MILESTONES.length),
  };
  const dailyDoc = isRecord(doc.daily) ? doc.daily : {};
  const sweepsDoc = isRecord(doc.sweeps) ? doc.sweeps : {};
  const welcomeDoc = isRecord(doc.welcome) ? doc.welcome : {};
  const shopDoc = isRecord(doc.shop) ? doc.shop : {};
  const bought: Record<string, number> = {};
  if (isRecord(shopDoc.bought)) for (const [id, n] of Object.entries(shopDoc.bought)) bought[id] = num(n, 0);
  const challengeDoc = isRecord(doc.challenge) ? doc.challenge : null;
  const challengeBattle = challengeDoc && isRecord(challengeDoc.battle) && Array.isArray(challengeDoc.battle.units) ? (challengeDoc.battle as unknown as BattleState) : null;
  const played = bool(challengeDoc?.played, true);
  // Uma luta por vez: a da Elite ou do Evento só fica se não houver outra.
  let challenge: ChallengeBattle | null = null;
  if (!nebula && !stage && challengeDoc && challengeBattle) {
    const index = num(challengeDoc.index, -1, -1);
    const prova = num(challengeDoc.prova, -1, -1);
    if (challengeDoc.kind === "elite" && ELITE_STAGES[index]) challenge = { kind: "elite", index, battle: challengeBattle, played };
    else if (challengeDoc.kind === "event" && typeof challengeDoc.eventKey === "string" && prova >= 0 && prova < PROVA_COUNT)
      challenge = { kind: "event", eventKey: challengeDoc.eventKey, prova, magnitude: num(challengeDoc.magnitude, 0), battle: challengeBattle, played };
  }

  const save: SaveData = {
    saveVersion: SAVE_VERSION,
    seed,
    createdAt: typeof doc.createdAt === "string" ? doc.createdAt : base.createdAt,
    updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : base.updatedAt,
    fragments: num(doc.fragments, base.fragments),
    dust: num(doc.dust, 0),
    elixirs: num(doc.elixirs, base.elixirs),
    astrolabes: num(doc.astrolabes, 0),
    roster,
    squad: active,
    teams,
    team,
    gacha: { rng: isRngState(gachaDoc.rng) ? gachaDoc.rng : base.gacha.rng, pity, spark, starter },
    campaign: { cleared, stars },
    stage,
    stageCount: num(doc.stageCount, 0),
    nebula,
    nebulaCount: num(doc.nebulaCount, 0),
    progress: { nebulaCleared: num(progressDoc.nebulaCleared, 0) },
    elite: { cleared: eliteCleared, stars: eliteStars },
    event: eventProgress,
    shop: { week: num(shopDoc.week, -1, -1), bought },
    challenge,
    challengeCount: num(doc.challengeCount, 0),
    daily: { lastDay: num(dailyDoc.lastDay, -1, -1), count: num(dailyDoc.count, 0) },
    welcome: { claimed: Math.min(WELCOME_GIFTS.length, num(welcomeDoc.claimed, 0)), lastDay: num(welcomeDoc.lastDay, -1, -1) },
    sweeps: { day: num(sweepsDoc.day, -1, -1), used: num(sweepsDoc.used, 0) },
    settings: {
      quality,
      reducedMotion: bool(settingsDoc.reducedMotion, base.settings.reducedMotion),
      sound: bool(settingsDoc.sound, true),
      haptics: bool(settingsDoc.haptics, true),
      battleSpeed: settingsDoc.battleSpeed === 2 || settingsDoc.battleSpeed === 3 ? settingsDoc.battleSpeed : 1,
    },
    stats: {
      pulls: num(statsDoc.pulls, 0),
      battlesWon: num(statsDoc.battlesWon, 0),
      bossCleared,
    },
    tutorial: {
      intro: bool(tutorialDoc.intro, false),
      battle: bool(tutorialDoc.battle, false),
      level: bool(tutorialDoc.level, false),
    },
    flags: {
      firstPullDone: bool(flagsDoc.firstPullDone, false),
      tips: Array.isArray(flagsDoc.tips) ? flagsDoc.tips.filter((t): t is string => typeof t === "string").slice(0, 50) : [],
    },
  };
  // Fechou o app logo depois de entrar, sem jogar: a luta não ficou salva. Lutas guardadas antes
  // desta regra (sem a marca) contam como jogadas.
  dropUnplayedBattle(save);
  return save;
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

/** Código copiável: JSON em base64 (UTF-8), sem a luta em andamento para ficar curto. */
export function exportCode(save: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...save, stage: null, nebula: null, challenge: null }));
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
