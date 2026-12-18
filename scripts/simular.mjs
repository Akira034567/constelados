// Simulação de equilíbrio do duelo: joga N duelos IA contra IA (a IA de herói de src/game/core/ai)
// com esquadrões ao acaso de 4 heróis, todos com o mesmo nível, Despertar e Ascensão (mede o herói,
// não a conta), em todas as arenas, alternando quem abre. Mostra no terminal: vitória de quem abre e
// de quem joga em segundo, empates, motivo do fim, duração média e a vitória por herói (marcando quem
// sai de 45–55%). Não muda nada: o ajuste fino é em src/game/data/pvp.ts, por decisão do dono.
//
// Uso: npm run simular -- [--n 2000] [--seed equilibrio] [--nivel 20] [--despertar 0] [--ascensao 0]
//                          [--raridade 5,6] [--processos 12] [--json saida.json]
//                          [--ajuste ECLIPSE_START=8,DUEL_ROUNDS=16]
//
// `--ajuste` troca constantes de src/game/data/pvp.ts só nesta simulação (o arquivo não muda): serve
// para comparar regras antes de escolher uma.
//
// O motor é empacotado com o esbuild (como em scripts/build-motor.mjs) e roda em vários processos
// (worker_threads). Cada duelo sai só da semente e do número dele: o resultado não depende de quantos
// processos rodaram nem da ordem.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** A parte que roda o motor (TypeScript, empacotada a cada execução). */
const ENTRY = `
import { createDuel } from "./src/game/core/pvp/duel";
import { heroAiActivation } from "./src/game/core/ai";
import { heroSetup } from "./src/game/core/party";
import { HERO_IDS, HEROES } from "./src/game/data/heroes";
import { ARENA_IDS } from "./src/game/data/arenas";
import { Rng } from "./src/game/core/rng";

export const heroIds = () => [...HERO_IDS];
export const arenaIds = () => [...ARENA_IDS];
export const rarityOf = (id) => HEROES[id].rarity;
export const nameOf = (id) => HEROES[id].name;

/** O duelo número i: 8 heróis distintos ao acaso (4 de cada lado), formação ao acaso. */
export function playGame(i, opts) {
  const rng = Rng.fromSeed(opts.seed + ":" + i);
  const pool = HERO_IDS.filter((id) => !opts.rarities || opts.rarities.includes(HEROES[id].rarity));
  const picks = rng.shuffle(pool).slice(0, 8);
  const squad = (ids) => rng.shuffle([0, 1, 2, 3]).map((slot, k) =>
    heroSetup({ heroId: ids[k], awakening: opts.awakening, level: opts.level, ascension: opts.ascension, slot }));
  const teams = [squad(picks.slice(0, 4)), squad(picks.slice(4, 8))];
  const arena = ARENA_IDS[i % ARENA_IDS.length];
  const first = Math.floor(i / ARENA_IDS.length) % 2;
  let d = createDuel({ teams, arena, seed: opts.seed + ":" + i, first }).state;
  const t0 = performance.now();
  let activations = 0;
  // Vez: as ativações seguidas de um time, até o outro jogar. Mede o estrago de uma vez só.
  const heroes = (s) => s.battle.units.filter((u) => u.side === "hero" && !(u.twin && u.id.endsWith(":polux")));
  const snapshot = (s) => new Map(heroes(s).map((u) => [u.id, Math.max(0, u.hp) / u.maxHp]));
  let vezTeam = d.turn;
  let vezStart = snapshot(d);
  let handoffs = 0;
  let fullKills = 0; // heróis derrubados de 90%+ de vida numa vez só
  let multiKillVez = 0; // vezes em que caíram 2+ heróis
  const closeVez = (s) => {
    let kills = 0;
    for (const u of heroes(s)) {
      const before = vezStart.get(u.id) ?? 0;
      if (before > 0 && u.hp <= 0) {
        kills++;
        if (before >= 0.9) fullKills++;
      }
    }
    if (kills >= 2) multiKillVez++;
  };
  const used = [new Map(), new Map()];
  while (d.winner === null) {
    // Sem o registro: só pesa nas cópias, e a simulação não precisa dele.
    const team = d.turn;
    const steps = heroAiActivation({ ...d, log: [] }, team);
    const on = steps.find((st) => st.cmd.type === "activate");
    if (on) used[team].set(on.cmd.unitId, (used[team].get(on.cmd.unitId) ?? 0) + 1);
    d = steps[steps.length - 1].state;
    activations++;
    if (d.winner !== null || d.turn !== vezTeam) {
      closeVez(d);
      if (d.winner === null) {
        handoffs++;
        vezTeam = d.turn;
        vezStart = snapshot(d);
      }
    }
  }
  // Concentração: a parte das ativações do time feita pelos 2 heróis que ele mais usou.
  const top2 = used.map((m) => {
    const n = [...m.values()].sort((a, b) => b - a);
    const all = n.reduce((a, b) => a + b, 0);
    return all ? (n[0] + (n[1] ?? 0)) / all : 0;
  });
  return {
    i, arena, first, winner: d.winner, end: d.end, round: d.round, activations, handoffs, fullKills, multiKillVez, top2,
    teams: teams.map((t) => t.map((h) => h.heroId)),
    ms: performance.now() - t0,
  };
}
`;

/** `NOME=valor,NOME=valor` → as constantes de data/pvp.ts trocadas no pacote desta simulação. */
function overridesOf(text) {
  const out = {};
  for (const pair of String(text ?? "").split(",").filter(Boolean)) {
    const [k, v] = pair.split("=");
    if (!/^[A-Z_]+$/.test(k ?? "") || !/^-?[0-9_.]+$/.test(v ?? "")) throw new Error(`--ajuste inválido: ${pair}`);
    out[k] = v;
  }
  return out;
}

async function bundle(overrides = {}) {
  const tweak = {
    name: "ajustes",
    setup(b) {
      b.onLoad({ filter: /[\\/]data[\\/]pvp\.ts$/ }, (args) => {
        let src = readFileSync(args.path, "utf8");
        for (const [k, v] of Object.entries(overrides)) {
          const re = new RegExp(`export const ${k} = [^;]+;`);
          if (!re.test(src)) throw new Error(`constante ${k} não existe em data/pvp.ts`);
          src = src.replace(re, `export const ${k} = ${v};`);
        }
        return { contents: src, loader: "ts" };
      });
    },
  };
  const out = await build({
    plugins: [tweak],
    absWorkingDir: root,
    stdin: { contents: ENTRY, resolveDir: root, loader: "ts", sourcefile: "simular-entrada.ts" },
    bundle: true,
    format: "esm",
    platform: "node",
    target: "es2022",
    write: false,
    logLevel: "warning",
  });
  return out.outputFiles[0].text;
}

const load = (code) => import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

// ------------------------------------------------------------------ principal

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (!a.startsWith("--")) continue;
    const [name, inline] = a.slice(2).split("=");
    out[name] = inline ?? argv[k + 1];
    if (inline === undefined) k++;
  }
  return out;
}

const pct = (x) => `${(100 * x).toFixed(1).replace(".", ",")}%`;
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

async function main() {
  const a = args();
  const n = Number(a.n ?? 400);
  const opts = {
    seed: String(a.seed ?? "equilibrio"),
    level: Number(a.nivel ?? 20),
    awakening: Number(a.despertar ?? 0),
    ascension: Number(a.ascensao ?? 0),
    rarities: a.raridade ? String(a.raridade).split(",").map(Number) : null,
  };
  const workers = Math.max(1, Math.min(n, Number(a.processos ?? Math.max(1, Math.floor(availableParallelism() / 2)))));
  if (!Number.isInteger(n) || n < 1) throw new Error("--n tem de ser um inteiro positivo");

  const t0 = Date.now();
  const overrides = overridesOf(a.ajuste);
  const code = await bundle(overrides);
  const engine = await load(code);
  const arenas = engine.arenaIds();
  console.log(
    `Simulação do duelo: ${n} duelos IA x IA, semente "${opts.seed}", nível ${opts.level}, Despertar ${opts.awakening}, Ascensão ${opts.ascension}` +
      `${opts.rarities ? `, só ★${opts.rarities.join("/★")}` : ""}, ${arenas.length} arenas, ${workers} processos`,
  );
  if (Object.keys(overrides).length) console.log(`Ajustes só nesta simulação: ${Object.entries(overrides).map(([k, v]) => `${k}=${v}`).join(", ")}`);

  // Os duelos repartidos entre os processos (intercalados, para os lentos não caírem todos num só).
  const results = [];
  let lastReport = 0;
  await Promise.all(
    Array.from({ length: workers }, (_, w) => {
      const indices = [];
      for (let i = w; i < n; i += workers) indices.push(i);
      return new Promise((done, fail) => {
        const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { code, opts, indices } });
        worker.on("message", (r) => {
          if (r === null) return done();
          results.push(r);
          const now = Date.now();
          if (process.stdout.isTTY && now - lastReport > 1000) {
            lastReport = now;
            process.stdout.write(`\r  ${results.length}/${n} duelos...`);
          }
        });
        worker.on("error", fail);
        worker.on("exit", (code) => code !== 0 && fail(new Error(`processo saiu com ${code}`)));
      });
    }),
  );
  if (process.stdout.isTTY) process.stdout.write("\r" + " ".repeat(40) + "\r");
  results.sort((x, y) => x.i - y.i);
  report(results, engine, arenas, Date.now() - t0);
  if (a.json) {
    writeFileSync(resolve(process.cwd(), a.json), JSON.stringify({ opts, results }, null, 1));
    console.log(`\nResultados de cada duelo em ${a.json}`);
  }
}

function report(results, engine, arenas, elapsed) {
  const n = results.length;
  const count = (f) => results.filter(f).length;
  const firstWins = count((r) => r.winner === r.first);
  const secondWins = count((r) => r.winner !== "draw" && r.winner !== r.first);
  const draws = count((r) => r.winner === "draw");
  const elimination = count((r) => r.end === "elimination");
  const avgRounds = results.reduce((s, r) => s + r.round, 0) / n;
  const avgMs = results.reduce((s, r) => s + r.ms, 0) / n;
  const avgAct = results.reduce((s, r) => s + r.activations, 0) / n;
  const min = Math.floor(elapsed / 60000);
  const sec = Math.round((elapsed % 60000) / 1000);

  console.log(`Tempo: ${min}min${String(sec).padStart(2, "0")}s (por duelo: ${Math.round(avgMs)} ms, ${avgAct.toFixed(0)} ativações)\n`);
  console.log(`Quem abre:            vence ${pct(firstWins / n)}`);
  console.log(`Quem joga em segundo: vence ${pct(secondWins / n)}`);
  console.log(`Empate:               ${pct(draws / n)}`);
  console.log(`Fim:                  eliminação ${pct(elimination / n)}, pontos na rodada final ${pct((n - elimination) / n)}`);
  console.log(`Duração média:        ${avgRounds.toFixed(1).replace(".", ",")} rodadas`);
  const avg = (f) => results.reduce((s, r) => s + f(r), 0) / n;
  const num = (x, k = 1) => x.toFixed(k).replace(".", ",");
  console.log(`Trocas de vez:        ${num(avg((r) => r.handoffs))} por duelo (${num(avg((r) => r.activations / Math.max(1, r.handoffs + 1)), 2)} ativações por vez)`);
  console.log(`Abate de vida cheia:  ${num(avg((r) => r.fullKills), 2)} por duelo (herói de 90%+ derrubado numa vez só)`);
  console.log(`Vez com 2+ abates:    ${num(avg((r) => r.multiKillVez), 2)} por duelo`);
  console.log(`Concentração:         ${pct(avg((r) => (r.top2[0] + r.top2[1]) / 2))} das ativações de um time nos 2 heróis mais usados`);
  console.log("\nPor arena (abre / segundo / empate, duração):");
  for (const arena of arenas) {
    const rs = results.filter((r) => r.arena === arena);
    if (!rs.length) continue;
    const f = rs.filter((r) => r.winner === r.first).length / rs.length;
    const dr = rs.filter((r) => r.winner === "draw").length / rs.length;
    const rounds = rs.reduce((s, r) => s + r.round, 0) / rs.length;
    console.log(`  ${pad(arena, 14)} ${lpad(pct(f), 6)} / ${lpad(pct(1 - f - dr), 6)} / ${lpad(pct(dr), 5)}  ${rounds.toFixed(1).replace(".", ",")} rodadas  (${rs.length} duelos)`);
  }

  // Por herói: vitória = (vitórias + empates/2) / partidas.
  const stats = new Map();
  for (const r of results)
    r.teams.forEach((team, t) => {
      for (const id of team) {
        const s = stats.get(id) ?? { id, games: 0, wins: 0, draws: 0 };
        s.games++;
        if (r.winner === "draw") s.draws++;
        else if (r.winner === t) s.wins++;
        stats.set(id, s);
      }
    });
  const rows = [...stats.values()].map((s) => ({ ...s, rate: (s.wins + s.draws / 2) / s.games })).sort((x, y) => y.rate - x.rate || y.games - x.games);
  const out = rows.filter((r) => r.rate < 0.45 || r.rate > 0.55).length;
  console.log(`\nPor herói (vitória = (vitórias + empates/2) / partidas; ± é a margem de 95%; * fora de 45–55%: ${out} de ${rows.length}):`);
  const width = Math.max(...rows.map((r) => `${engine.nameOf(r.id)} (${r.id})`.length)) + 2;
  console.log(`  ${pad("#", 5)}${pad("herói", width)}${pad("★", 3)}${lpad("partidas", 9)}${lpad("vitória", 9)}${lpad("±", 7)}`);
  rows.forEach((r, k) => {
    const margin = 1.96 * Math.sqrt((r.rate * (1 - r.rate)) / r.games);
    const flag = r.rate < 0.45 || r.rate > 0.55 ? " *" : "";
    console.log(`  ${pad(k + 1, 5)}${pad(`${engine.nameOf(r.id)} (${r.id})`, width)}${pad(engine.rarityOf(r.id), 3)}${lpad(r.games, 9)}${lpad(pct(r.rate), 9)}${lpad(pct(margin), 7)}${flag}`);
  });

  // Por raridade (para separar o herói da estrela).
  const byRarity = new Map();
  for (const r of rows) {
    const k = engine.rarityOf(r.id);
    const s = byRarity.get(k) ?? { games: 0, score: 0 };
    s.games += r.games;
    s.score += r.wins + r.draws / 2;
    byRarity.set(k, s);
  }
  console.log("\nPor raridade:");
  for (const k of [...byRarity.keys()].sort()) {
    const s = byRarity.get(k);
    console.log(`  ★${k}: ${pct(s.score / s.games)} em ${s.games} partidas`);
  }
}

// ------------------------------------------------------------------ início (no fim: as constantes acima já existem)

if (!isMainThread) {
  // Processo de trabalho: joga os duelos que lhe couberam e devolve um a um.
  const { code, opts, indices } = workerData;
  const engine = await load(code);
  for (const i of indices) parentPort.postMessage(engine.playGame(i, opts));
  parentPort.postMessage(null);
} else {
  await main();
}
