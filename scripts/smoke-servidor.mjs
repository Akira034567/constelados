// Smoke do servidor contra um Supabase de verdade (o local, por padrão): Auth, função `api`, Postgres,
// RLS e tempo real, do jeito que o app usa (supabase-js + functions.invoke).
//
// Pré-requisitos (local):
//   npx supabase start && npx supabase db reset
//   npm run motor && npx supabase functions serve api   (em outro terminal)
//   npm run smoke:servidor
// Outro projeto: SUPABASE_URL e SUPABASE_ANON_KEY no ambiente (cria usuários de teste lá!).
import { createClient } from "@supabase/supabase-js";
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ------------------------------------------------------------------ onde está o servidor

function credenciais() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)
    return { url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY, correio: process.env.SUPABASE_MAILPIT_URL ?? null };
  const out = execSync("npx supabase status -o json", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const json = JSON.parse(out.slice(out.indexOf("{")));
  return { url: json.API_URL, anon: json.ANON_KEY, correio: json.MAILPIT_URL ?? json.INBUCKET_URL ?? null };
}

/**
 * O código de login que chegou para `endereco` depois de `desde` (ms), lido no Mailpit do Supabase local,
 * que captura os e-mails em vez de mandá-los.
 */
async function codigoDoEmail(correio, endereco, desde) {
  if (!correio) throw new Error("sem o Mailpit do Supabase local (MAILPIT_URL), não dá para ler o código");
  for (let i = 0; i < 60; i++) {
    const busca = await (await fetch(`${correio}/api/v1/search?query=${encodeURIComponent(`to:"${endereco}"`)}&limit=1`)).json();
    const m = busca.messages?.[0];
    if (m && new Date(m.Created).getTime() >= desde - 2000) {
      const msg = await (await fetch(`${correio}/api/v1/message/${m.ID}`)).json();
      const codigo = /\b(\d{6})\b/.exec(msg.Text || msg.HTML || "")?.[1];
      if (codigo) return codigo;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`nenhum código chegou para ${endereco}`);
}

// ------------------------------------------------------------------ o motor, para jogar como o app

/** Empacota na hora o pedaço do motor que o robô usa (o mesmo código do app). */
async function carregarMotor() {
  const dir = mkdtempSync(join(tmpdir(), "constelados-smoke-"));
  const file = join(dir, "motor-smoke.mjs");
  const result = await build({
    stdin: {
      contents: `export { advanceEnemyPhase, applyCommand, moveOptions, skillTargets, heroes } from "./src/game/core/battle";
                 export { activatable } from "./src/game/core/pvp";
                 export { createMirrorBattle, mirrorHeroes } from "./src/server/espelhado";`,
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

/** O robô das lutas de teste: anda o que dá e usa a habilidade no primeiro alvo. */
function jogarAteOFim(m, initial, maxTurns = 30) {
  let s = initial;
  while ((s.phase === "player" || s.phase === "enemy") && s.turn <= maxTurns) {
    if (s.phase === "enemy") {
      s = m.advanceEnemyPhase(s).state;
      continue;
    }
    for (const h of m.heroes(s)) {
      const moves = [...m.moveOptions(s, h.id).values()];
      const step = moves[moves.length - 1];
      if (step && step.length > 1) s = m.applyCommand(s, { type: "move", unitId: h.id, to: step[step.length - 1] }).state;
      if (s.phase !== "player") break;
      const target = m.skillTargets(s, h.id, "skill")[0];
      if (target) {
        try {
          s = m.applyCommand(s, { type: "skill", unitId: h.id, slot: "skill", picks: [target] }).state;
        } catch {
          // habilidade de dois passos: o robô não usa
        }
      }
      if (s.phase !== "player") break;
    }
    if (s.phase === "player") s = m.applyCommand(s, { type: "endTurn" }).state;
  }
  return s;
}

// ------------------------------------------------------------------ verificação

let falhas = 0;
const passos = [];
function confere(cond, texto, detalhe) {
  passos.push(`${cond ? "ok  " : "FALHOU"} ${texto}${!cond && detalhe !== undefined ? ` -> ${JSON.stringify(detalhe).slice(0, 400)}` : ""}`);
  console.log(passos.at(-1));
  if (!cond) falhas++;
  return cond;
}

/** Chama a função como o app: `functions.invoke("api", { body: { rota, ...dados } })`. */
async function api(client, rota, dados = {}) {
  const { data, error } = await client.functions.invoke("api", { body: { rota, ...dados } });
  if (!error) return { status: 200, body: data };
  const res = error.context;
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = { erro: String(error.message) };
  }
  return { status: res?.status ?? 0, body };
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, ms = 8000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (cond()) return true;
    await esperar(100);
  }
  return cond();
}

// ------------------------------------------------------------------ roteiro

const { url, anon, correio } = credenciais();
console.log(`servidor: ${url}`);
const novoCliente = () => createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const motor = await carregarMotor();
const canais = [];

try {
  // 1. Convidado (login anônimo) abre a conta.
  const A = novoCliente();
  const { data: sa, error: ea } = await A.auth.signInAnonymously();
  confere(!ea && sa.user?.is_anonymous === true, "convidado A entrou (anônimo)", ea);
  let r = await api(A, "conta.abrir");
  confere(r.status === 200 && r.body.rev === 1, "conta.abrir cria a conta", r.body);
  confere(JSON.stringify(r.body.save?.gacha?.rng) === "[0,0,0,0]", "o save vem sem o sorteio do gacha");
  confere(/^Viajante \d+$/.test(r.body.perfil?.nome ?? ""), "perfil com nome livre", r.body.perfil);
  let { save, rev } = r.body;

  // 2. Ações de conta: formação e nível.
  const lince = save.roster.lince;
  const lote = { rev, acoes: [{ t: "setSquad", squad: ["lince", "corvo", "flecha", null] }, { t: "levelUp", heroId: "lince", target: lince.level + 1 }] };
  r = await api(A, "conta.acoes", lote);
  confere(r.status === 200 && r.body.rev === rev + 1 && r.body.save.roster.lince.level === lince.level + 1, "conta.acoes: formação e nível aplicados", r.body);
  ({ save, rev } = r.body);
  r = await api(A, "conta.acoes", lote);
  confere(r.status === 200 && r.body.repetido === true && r.body.rev === rev, "o mesmo lote reenviado não aplica de novo", r.body);

  // 3. Invocação: só o servidor sorteia.
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "pull", slot: "featured", count: 10 }] });
  confere(r.status === 200 && r.body.resultados?.[0]?.results?.length === 10, "invocação x10 no servidor", r.body);
  confere(r.body.save?.fragments === save.fragments - 1000 && JSON.stringify(r.body.save.gacha.rng) === "[0,0,0,0]", "gastou 1000 Fragmentos e o sorteio segue secreto");
  ({ save, rev } = r.body);

  // 4. Luta de estágio: o app joga sozinho, manda o log, o servidor refaz e paga.
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "startFight", ref: { mode: "stage", index: 0 } }] });
  confere(r.status === 200 && r.body.resultados?.[0]?.phase === "player", "startFight cria a luta no servidor", r.body);
  ({ save, rev } = r.body);
  const final = jogarAteOFim(motor, r.body.resultados[0]);
  confere(final.phase === "won", `o robô venceu o estágio 1-1 em ${final.turn} turnos (${final.log.length} comandos)`, final.phase);
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "finishFight", log: final.log, final }] });
  confere(r.status === 200 && r.body.save.campaign.cleared === 1 && r.body.save.fragments > save.fragments, "finishFight: o servidor refez a luta e pagou", r.body);
  ({ save, rev } = r.body);

  // 5. Vitória forjada: começa de novo e manda um log que não termina a luta.
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "startFight", ref: { mode: "stage", index: 0 } }] });
  ({ save, rev } = r.body);
  const forjada = { ...final, phase: "won" };
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "finishFight", log: final.log.slice(0, 2), final: forjada }] });
  confere(r.status === 400 && r.body.codigo === "acao_recusada", "vitória forjada recusada (400)", r.body);
  r = await api(A, "conta.abrir");
  confere(r.body.rev === rev && r.body.save.fragments === save.fragments, "e não pagou nada");
  r = await api(A, "conta.acoes", { rev, acoes: [{ t: "abandonFight" }] });
  ({ save, rev } = r.body);

  // 6. Perfil.
  const nome = `Smoke ${Math.floor(Math.random() * 1e6)}`;
  r = await api(A, "perfil.salvar", { nome, avatar: "lince", vitrine: ["lince", "corvo"] });
  confere(r.status === 200 && r.body.perfil.nome === nome, "perfil.salvar", r.body);
  // A invocação x10 lá em cima pode ter trazido qualquer herói: o avatar recusado é um que a conta não tem.
  const semEle = ["orion", "cassiopeia", "escorpiao", "cisne", "lira", "dourado", "eridano", "girafa"].find((h) => !save.roster[h]);
  r = await api(A, "perfil.salvar", { avatar: semEle });
  confere(r.status === 400, `avatar de herói que a conta não tem é recusado (${semEle})`, r.body);

  // 7. RLS: o app não escreve em nada e só lê o que é público ou dele.
  const contas = await A.from("contas").select("id");
  confere(!!contas.error, "contas: sem leitura pelo app", contas.error?.message ?? contas.data);
  const perfis = await A.from("perfis").select("nome").eq("nome", nome);
  confere(!perfis.error && perfis.data?.length === 1, "perfis: leitura pública", perfis.error);
  const insere = await A.from("perfis").insert({ id: sa.user.id, nome: "Invasor" });
  confere(!!insere.error, "perfis: sem escrita pelo app", insere.error?.message);
  const comLog = await A.from("espelhado_entradas").select("*");
  const semLog = await A.from("espelhado_entradas").select("semana,usuario,turnos,hp_pct");
  confere(!!comLog.error && !semLog.error, "espelhado_entradas: placar público, o log não", { comLog: comLog.error?.message, semLog: semLog.error?.message });
  const rpc = await A.rpc("parear_fila", { p_usuario: sa.user.id, p_modo: "duelo", p_rating: 1500, p_temporada: 1 });
  confere(!!rpc.error, "parear_fila: o app não chama direto", rpc.error?.message);

  // 8. Desafio Espelhado.
  r = await api(A, "espelhado.semana");
  confere(r.status === 200 && typeof r.body.semana?.encontro === "string", `espelhado.semana: ${r.body.semana?.encontro}, nível ${r.body.semana?.nivel}`, r.body);
  const semana = r.body.semana;
  const luta = jogarAteOFim(motor, motor.createMirrorBattle(semana, motor.mirrorHeroes(save, save.squad)), 40);
  r = await api(A, "espelhado.enviar", { esquadrao: save.squad, log: luta.log });
  // O robô daqui é simples e o esquadrão sai da invocação ao acaso: se a luta não fechou no limite,
  // o servidor tem de recusá-la (a luta do PvE não tem limite de turnos).
  if (luta.phase === "won" || luta.phase === "lost")
    confere(r.status === 200 && r.body.resultado.venceu === (luta.phase === "won") && r.body.resultado.turnos === luta.turn, `espelhado.enviar: o servidor refez (${luta.phase}, ${luta.turn} turnos)`, r.body);
  else confere(r.status === 400 && r.body.codigo === "luta_inacabada", `espelhado.enviar: luta sem fim em ${luta.turn} turnos é recusada`, r.body);

  // 9. Sala amistosa entre dois convidados, com o canal em tempo real.
  const B = novoCliente();
  const { data: sb } = await B.auth.signInAnonymously();
  await api(B, "conta.abrir");
  r = await api(A, "duelo.sala");
  confere(r.status === 200 && /^[A-Z0-9]{6}$/.test(r.body.codigo ?? ""), `duelo.sala: código ${r.body.codigo}`, r.body);
  const partida = r.body.partida.id;
  const recebidos = [];
  let assinou = false;
  const canal = A.channel(`partida-${partida}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "partida_comandos", filter: `partida=eq.${partida}` }, (msg) => recebidos.push(msg.new))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") assinou = true;
    });
  canais.push(canal);
  confere(await ate(() => assinou), "A assinou o canal da partida (tempo real)");
  // O Realtime avisa SUBSCRIBED um pouco antes de a assinatura de postgres_changes valer: o app deve
  // assinar o canal logo ao abrir/entrar na sala e, ao assinar, buscar o que já tem no canal (select).
  await esperar(2500);
  r = await api(B, "duelo.entrar", { codigo: r.body.codigo });
  confere(r.status === 200 && r.body.partida.jogadores.length === 2, "B entrou pelo código", r.body);
  confere(await ate(() => recebidos.some((c) => c.comando?.t === "entrou")), "A recebeu o `entrou` em tempo real", recebidos);

  const C = novoCliente();
  await C.auth.signInAnonymously();
  const deFora = await C.from("partida_comandos").select("seq").eq("partida", partida);
  const deDentro = await B.from("partida_comandos").select("seq").eq("partida", partida);
  confere(!deFora.error && deFora.data.length === 0 && deDentro.data?.length >= 2, "RLS: só os participantes leem o canal", { fora: deFora.data, dentro: deDentro.data });

  const recebidosB = [];
  let assinouB = false;
  canais.push(
    B.channel(`partida-${partida}-b`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "partida_comandos", filter: `partida=eq.${partida}` }, (msg) => recebidosB.push(msg.new))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") assinouB = true;
      }),
  );
  await ate(() => assinouB);
  await esperar(2500);
  r = await api(A, "duelo.escolher", { partida, esquadrao: ["lince", "corvo", "flecha", null] });
  confere(r.status === 200 && r.body.comecou === false, "A escolheu (às escondidas)", r.body);
  r = await api(B, "duelo.escolher", { partida, esquadrao: ["lince", "corvo", "flecha", null] });
  confere(r.status === 200 && r.body.comecou === true, "B escolheu: o duelo começou", r.body);
  confere(await ate(() => recebidos.some((c) => c.comando?.t === "inicio")), "A recebeu o `inicio` em tempo real");
  // Três ativações: quem tem a vez ativa um herói e encerra; o outro vê pelo canal.
  for (let i = 0; i < 3; i++) {
    const { data: p } = await A.from("partidas").select("estado, seq, jogadores").eq("id", partida).single();
    const time = p.estado.turn;
    const [quem, nome_, outros] = p.jogadores[time] === sa.user.id ? [A, "A", recebidosB] : [B, "B", recebidos];
    const heroi = motor.activatable(p.estado, time)[0];
    r = await api(quem, "duelo.comando", { partida, seq: p.seq + 1, comando: { type: "activate", unitId: heroi } });
    const ok1 = r.status === 200 && r.body.seq === p.seq + 1;
    r = await api(quem, "duelo.comando", { partida, seq: p.seq + 2, comando: { type: "finish" } });
    confere(ok1 && r.status === 200, `duelo.comando: ${nome_} ativou ${heroi} e encerrou`, r.body);
    confere(await ate(() => outros.some((c) => c.seq === p.seq + 2 && c.comando?.type === "finish")), "o outro recebeu os comandos em tempo real");
  }
  const { data: pAtual } = await A.from("partidas").select("estado, seq, jogadores").eq("id", partida).single();
  const foraDaVez = pAtual.jogadores[pAtual.estado.turn] === sa.user.id ? B : A;
  r = await api(foraDaVez, "duelo.comando", { partida, seq: pAtual.seq + 1, comando: { type: "pass" } });
  confere(r.status === 409 && r.body.codigo === "fora_da_vez", "comando fora da vez: 409", r.body);
  r = await api(B, "duelo.desistir", { partida });
  confere(r.status === 200 && r.body.partida.status === "fim" && r.body.partida.vencedor === sa.user.id, "B desistiu: A vence", r.body);
  confere(await ate(() => recebidos.some((c) => c.comando?.t === "fim")), "A recebeu o `fim` em tempo real");

  // 10. Ranqueado: convidado fica de fora; vinculado entra (ou 501 sem o motor).
  r = await api(B, "duelo.fila");
  confere(r.status === 403 && r.body.codigo === "convidado", "convidado fora do ranqueado (403)", r.body);
  // Conta por código no e-mail (sem senha), como o app: A (convidado) vincula; D cria a conta.
  const email = `smoke-${Date.now()}@exemplo.test`;
  let desde = Date.now();
  const { error: ep } = await A.auth.updateUser({ email });
  confere(!ep, "A pediu o código para vincular o e-mail", ep?.message);
  const { error: errado } = await A.auth.verifyOtp({ email, token: "000000", type: "email_change" });
  confere(!!errado, "código errado não vincula", errado);
  const { data: vinc, error: ev } = await A.auth.verifyOtp({ email, token: await codigoDoEmail(correio, email, desde), type: "email_change" });
  confere(!ev && vinc.user?.id === sa.user.id && vinc.user?.is_anonymous === false, "A vinculou o e-mail pelo código, mesmo id", ev?.message ?? vinc.user);
  const D = novoCliente();
  const emailD = `smoke-d-${Date.now()}@exemplo.test`;
  desde = Date.now();
  const { error: eo } = await D.auth.signInWithOtp({ email: emailD, options: { shouldCreateUser: true } });
  confere(!eo, "D pediu o código de conta nova", eo?.message);
  const { data: sd, error: ed } = await D.auth.verifyOtp({ email: emailD, token: await codigoDoEmail(correio, emailD, desde), type: "email" });
  confere(!ed && !!sd.session && sd.user?.is_anonymous === false, "D criou a conta pelo código", ed?.message ?? sd);
  await api(D, "conta.abrir");
  r = await api(A, "duelo.fila");
  confere(r.status === 200 && r.body.partida === null && typeof r.body.janela === "number", `A na fila (janela ${r.body.janela})`, r.body);
  r = await api(D, "duelo.fila");
  const ranqueada = r.body.partida?.id;
  confere(r.status === 200 && !!ranqueada && r.body.partida.modo === "duelo", "D pareou com A na fila", r.body);
  r = await api(A, "duelo.fila");
  confere(r.status === 200 && r.body.partida?.id === ranqueada, "A acha a partida na próxima consulta da fila", r.body);
  await api(A, "duelo.escolher", { partida: ranqueada, esquadrao: ["lince", "corvo", null, null] });
  r = await api(D, "duelo.escolher", { partida: ranqueada, esquadrao: ["lince", "corvo", null, null] });
  confere(r.status === 200 && r.body.comecou === true, "ranqueada: o duelo começou", r.body);
  r = await api(A, "duelo.desistir", { partida: ranqueada });
  confere(r.status === 200 && r.body.partida.vencedor === sd.user.id, "A desistiu da ranqueada: D vence", r.body);
  const { data: rts } = await D.from("ratings").select("usuario, rating, rd, jogos, vitorias, derrotas").eq("modo", "duelo").in("usuario", [sa.user.id, sd.user.id]);
  const rA = rts?.find((x) => x.usuario === sa.user.id);
  const rD = rts?.find((x) => x.usuario === sd.user.id);
  confere(rA?.rating < 1500 && rD?.rating > 1500 && rA?.derrotas === 1 && rD?.vitorias === 1, `ratings gravados (A ${rA?.rating?.toFixed?.(1)}, D ${rD?.rating?.toFixed?.(1)})`, rts);
  r = await api(A, "arena.oponentes");
  confere(r.status === 200 && Array.isArray(r.body.oponentes), "arena.oponentes (vinculado)", r.body);

  // 10b. Expedição a dois (A venceu o 1-1; B é convidado): escolha, Pronto dos dois, desistência.
  r = await api(A, "coop.sala", { modo: "expedicao", ref: { mode: "stage", index: 0 } });
  const coopId = r.body.partida?.id;
  confere(r.status === 200 && !!coopId, "coop.sala da Expedição a dois", r.body);
  await api(B, "coop.entrar", { codigo: r.body.codigo });
  await api(A, "coop.escolher", { partida: coopId, herois: ["lince", "corvo"] });
  r = await api(B, "coop.escolher", { partida: coopId, herois: ["flecha"] });
  confere(r.status === 200 && r.body.comecou === true, "coop: a luta começou", r.body);
  await api(A, "coop.comando", { partida: coopId, seq: 0, comando: { type: "ready" } });
  r = await api(B, "coop.comando", { partida: coopId, seq: 0, comando: { type: "ready" } });
  const { data: pc } = await B.from("partidas").select("estado").eq("id", coopId).single();
  confere(r.status === 200 && pc?.estado?.battle?.turn === 2, "coop: os dois prontos, o Eclipse jogou e veio o turno 2", { r: r.body, turno: pc?.estado?.battle?.turn });
  r = await api(B, "coop.desistir", { partida: coopId });
  confere(r.status === 200 && r.body.partida.status === "fim", "coop.desistir encerra", r.body);

  // 11. Ranking.
  r = await api(A, "ranking", { modo: "duelo" });
  confere(r.status === 200 && Array.isArray(r.body.top) && r.body.temporada?.id >= 1, `ranking: temporada ${r.body.temporada?.nome}, ${r.body.top?.length} no topo`, r.body);
  r = await api(B, "perfil.ver", { usuario: sa.user.id });
  confere(r.status === 200 && r.body.perfil.nome === nome && r.body.ratings.duelo.liga.provisional === true, "perfil.ver de outro jogador", r.body);
  void sb;
} catch (err) {
  confere(false, "o roteiro quebrou", String(err?.stack ?? err));
} finally {
  for (const c of canais) await c.unsubscribe();
}

console.log(`\n${passos.length - falhas} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
