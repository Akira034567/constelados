// Robô adversário para testar o multijogador sozinho: entra numa sala pelo código e joga contra você,
// pelo servidor de verdade (a mesma função `api` e o mesmo canal em tempo real que o app usa).
//
//   npm run robo -- ABC123            (Duelo amistoso ou Expedição a dois: o código que o app mostra)
//
// Servidor: o Supabase local (npx supabase start + functions serve api), ou SUPABASE_URL e
// SUPABASE_ANON_KEY no ambiente. O robô entra como convidado, com a conta nova de sempre.
import { createClient } from "@supabase/supabase-js";
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const codigo = (process.argv[2] ?? "").trim().toUpperCase();
if (!codigo) {
  console.error("uso: npm run robo -- CODIGO");
  process.exit(1);
}

function credenciais() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) return { url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY };
  const out = execSync("npx supabase status -o json", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const json = JSON.parse(out.slice(out.indexOf("{")));
  return { url: json.API_URL, anon: json.ANON_KEY };
}

async function carregarMotor() {
  const dir = mkdtempSync(join(tmpdir(), "constelados-robo-"));
  const file = join(dir, "motor-robo.mjs");
  const result = await build({
    stdin: {
      contents: `export { moveOptions, skillTargets, byId } from "./src/game/core/battle";
                 export { activatable, duelCommand, duelView } from "./src/game/core/pvp";
                 export { coopCommand } from "./src/game/core/coop";`,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    write: false,
    logLevel: "error",
  });
  writeFileSync(file, result.outputFiles[0].text);
  const mod = await import(pathToFileURL(file).href);
  rmSync(dir, { recursive: true, force: true });
  return mod;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const { url, anon } = credenciais();
const m = await carregarMotor();
const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

async function api(rota, dados = {}) {
  // Com prazo: um pedido perdido (o servidor reciclou o worker) não pode travar o robô.
  const { data, error } = await sb.functions.invoke("api", { body: { rota, ...dados }, timeout: 15_000 });
  if (!error) return data;
  let body = {};
  try {
    body = await error.context.json();
  } catch {
    // sem corpo
  }
  const err = new Error(body.erro ?? error.message);
  err.codigo = body.codigo;
  throw err;
}

const { error: authError } = await sb.auth.signInAnonymously();
if (authError) throw authError;
const { save } = await api("conta.abrir");
await api("perfil.salvar", { nome: `Robô ${Math.floor(Math.random() * 1000)}` }).catch(() => {});

// Entra na sala: tenta como duelo e, se não for, como cooperativo.
let sala;
let coop = false;
try {
  sala = await api("duelo.entrar", { codigo });
} catch (err) {
  if (err.codigo !== "sala_inexistente") throw err;
  sala = await api("coop.entrar", { codigo });
  coop = true;
}
const id = sala.partida.id;
const eu = sala.time;
console.log(`robô: entrou na sala ${codigo} (${coop ? "cooperativo" : "duelo"}), jogador ${eu}`);

const ids = Object.keys(save.roster);
const formacao = (save.squad.some(Boolean) ? save.squad : ids).filter(Boolean).slice(0, coop && sala.partida.modo === "expedicao" ? 2 : 4);
await api(coop ? "coop.escolher" : "duelo.escolher", coop ? { partida: id, herois: formacao } : { partida: id, esquadrao: formacao });
console.log(`robô: escolheu ${formacao.join(", ")}`);

// Canal: tempo real e, por garantia, busca a cada batida.
let ultimo = 0;
let estado = null;
let fim = null;
const fila = new Map();
function aplicar(linha) {
  if (linha.seq <= ultimo) return;
  fila.set(linha.seq, linha);
  for (let l = fila.get(ultimo + 1); l; l = fila.get(ultimo + 1)) {
    fila.delete(l.seq);
    ultimo = l.seq;
    const c = l.comando;
    if (l.jogador === null) {
      if (c.t === "inicio") estado = c.estado;
      else if (c.t === "tempo" && !coop) estado = m.duelCommand(estado, c.time, { type: "timeout" }).state;
      else if (c.t === "fim") fim = c;
    } else estado = coop ? m.coopCommand(estado, l.jogador, c).state : m.duelCommand(estado, l.jogador, c).state;
  }
}
async function buscar() {
  const { data } = await sb.from("partida_comandos").select("seq, jogador, comando").eq("partida", id).gt("seq", ultimo).order("seq");
  for (const l of data ?? []) aplicar(l);
}
sb.channel(`robo:${id}`)
  .on("postgres_changes", { event: "INSERT", schema: "public", table: "partida_comandos", filter: `partida=eq.${id}` }, (p) => aplicar(p.new))
  .subscribe();

async function mandar(comando) {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    await buscar();
    try {
      await api(coop ? "coop.comando" : "duelo.comando", { partida: id, seq: ultimo + 1, comando });
      // Espera o próprio comando voltar pelo canal antes do próximo.
      const alvo = ultimo + 1;
      for (let i = 0; i < 50 && ultimo < alvo; i++) {
        await esperar(100);
        if (i % 10 === 9) await buscar();
      }
      return true;
    } catch (err) {
      // Fora de ordem: busca e tenta de novo. Sem código (prazo, rede): também tenta de novo.
      if (err.codigo === "fora_de_ordem" || !err.codigo) continue;
      console.log(`robô: comando recusado (${err.message})`);
      return false;
    }
  }
  return false;
}

/** Uma jogada do herói ativo, na vista do robô: habilidade no primeiro alvo, senão anda para frente. */
function jogada(vista, unitId) {
  for (const slot of ["ult", "skill"]) {
    const alvos = m.skillTargets(vista, unitId, slot);
    if (alvos.length) return { type: "skill", unitId, slot, picks: [alvos[0]] };
  }
  const opcoes = [...m.moveOptions(vista, unitId).values()].map((caminho) => caminho[caminho.length - 1]);
  // Anda para cima (na vista, o adversário está em cima): a casa de menor y.
  const melhor = opcoes.sort((a, b) => a.y - b.y)[0];
  const u = m.byId(vista, unitId);
  return melhor && u && melhor.y < u.y ? { type: "move", unitId, to: melhor } : null;
}

async function turnoDoDuelo() {
  const d = estado;
  if (!d.active) {
    const opcoes = m.activatable(d, eu);
    return mandar(opcoes.length ? { type: "activate", unitId: opcoes[0] } : { type: "pass" });
  }
  const vista = m.duelView(d, eu);
  const ativo = m.byId(vista, d.active);
  if (!ativo.acted) {
    const j = jogada(vista, d.active);
    if (j) {
      const ok = await mandar(j);
      if (ok && j.type === "move" && estado.active) {
        const depois = jogada(m.duelView(estado, eu), estado.active);
        if (depois?.type === "skill") await mandar(depois);
      }
      if (estado.active) await mandar({ type: "finish" });
      return true;
    }
  }
  return mandar({ type: "finish" });
}

async function turnoDoCoop() {
  const c = estado;
  if (c.battle.phase !== "player" || c.ready[eu]) return;
  for (const u of c.battle.units.filter((x) => x.side === "hero" && x.player === eu && x.hp > 0 && !x.acted)) {
    const j = jogada(estado.battle, u.id);
    if (j) await mandar(j);
  }
  await mandar({ type: "ready" });
}

let batida = 0;
while (!fim) {
  await esperar(400);
  if (++batida % 10 === 0) {
    await buscar();
    await api("partida.ping", { partida: id }).catch(() => {});
  }
  if (!estado || fim) continue;
  try {
    if (!coop && estado.turn === eu && estado.winner === null) await esperar(700), await turnoDoDuelo();
    else if (coop) await turnoDoCoop();
  } catch (err) {
    console.log(`robô: ${err.message}`);
    await buscar();
  }
}
console.log(`robô: fim (${fim.resultado}, vencedor ${fim.vencedor}, ${fim.motivo})`);
process.exit(0);
