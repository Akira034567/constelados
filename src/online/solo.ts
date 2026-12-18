import { useNav } from "../app/nav";
import type { AiStep } from "../game/core/ai";
import type { BattleEvent, BattleState, Command, HeroSetup, StepResult } from "../game/core/battle";
import { createMirrorBattle, type MirrorChallenge } from "../game/core/mirror";
import { heroSetup } from "../game/core/party";
import { actionsLeft, activatable, duelCommand, duelView, type DuelCommand, type DuelEvent } from "../game/core/pvp";
import { ARENA_ATTACK, arenaCommand, arenaResult, attackerLog, type ArenaState } from "../game/core/pvp/arena";
import { resetViewer, setViewer } from "../game/render/viewer";
import { applyRemote, fxPending, loadBattle, setDriver, setOnlineHud, type OnlineHud } from "../store/battle";
import { battleWait } from "../store/battleClock";
import { useMeta } from "../store/meta";
import { haptic } from "../ui/feedback";
import { ApiError } from "./api";
import { actionsText, closeLive, useLive } from "./live";
import { startArena, submitArena, submitMirror, type ArenaOpponent, type Formation } from "./modes";
import { flushAccount } from "./session";

/*
 * Lutas online jogadas sozinho no aparelho: o Desafio Espelhado e a Arena. Nenhuma entra no save da
 * campanha: no fim, o registro dos comandos sobe e o servidor refaz a luta para pontuar.
 *
 * - Espelhado: a luta do PvE (o mesmo motor, a mesma vez do Eclipse), com os heróis da conta.
 * - Arena: um duelo contra a defesa de outro jogador, jogada pela IA de herói aqui mesmo (o servidor
 *   refaz a luta com a mesma semente e a IA joga igual lá).
 */

/**
 * Envia o resultado de novo quando a falha foi da rede ou do servidor (o registro está aqui, e perder
 * a luta por um pedido que caiu é pior que esperar uns segundos). Recusa (4xx) não se repete.
 */
async function persistent<T>(send: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await send();
    } catch (err) {
      const transient = !(err instanceof ApiError) || err.status === 0 || err.status >= 500;
      if (!transient || i >= attempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (i - 1)));
    }
  }
}

/** Os heróis da conta numa formação, como o servidor monta (`heroisDaFormacao`): a vaga é a posição. */
function heroesOf(formation: Formation): HeroSetup[] {
  const roster = useMeta.getState().save.roster;
  const heroes: HeroSetup[] = [];
  formation.forEach((id, slot) => {
    const owned = id ? roster[id] : undefined;
    if (!id || !owned) return;
    heroes.push(heroSetup({ heroId: id, awakening: owned.awakening, level: owned.level, ascension: owned.ascension, slot }));
  });
  return heroes;
}

/** Joga a luta da semana com o esquadrão de agora. */
export async function playMirror(week: MirrorChallenge): Promise<void> {
  // O servidor monta a luta com o save dele: as mudanças da conta sobem antes.
  await flushAccount();
  const formation = [...useMeta.getState().save.squad];
  const heroes = heroesOf(formation);
  if (heroes.length === 0) throw new Error("monte o esquadrão antes");
  const battle = createMirrorBattle(week, heroes);
  useLive.setState({ id: null, kind: null, mode: null, phase: "jogando", end: null, notice: null, error: null });
  resetViewer();
  setDriver(
    { persist: false, finish: (state) => void finishMirror(formation, state) },
    { title: "Desafio Espelhado", turnWord: "Turno", end: null, idle: "", leave: { label: "Desistir", run: closeLive }, undo: true, pve: true },
  );
  loadBattle(battle);
  useNav.getState().go("battle");
}

async function finishMirror(formation: Formation, state: BattleState): Promise<void> {
  const won = state.phase === "won";
  useLive.setState({ end: { mine: won ? "vitoria" : "derrota", motivo: null, rating: null, reward: null, confirmed: false } });
  try {
    const reply = await persistent(() => submitMirror(formation, state.log ?? []));
    const r = reply.resultado;
    const parts = [r.venceu ? `${r.turnos} turnos` : "sem vitória", `${r.hp_pct}% de vida`];
    if (reply.eu?.posicao) parts.push(`${reply.eu.posicao}º lugar`);
    if (reply.melhor) parts.push("seu melhor");
    useLive.setState({ end: { mine: r.venceu ? "vitoria" : "derrota", motivo: null, rating: null, reward: null, confirmed: true, detail: parts.join(" · ") } });
  } catch (err) {
    useLive.setState({
      end: { mine: won ? "vitoria" : "derrota", motivo: null, rating: null, reward: null, confirmed: true, detail: `Não deu para enviar: ${err instanceof Error ? err.message : "erro"}` },
    });
  }
}

// ------------------------------------------------------------------ Arena

const DUEL_ONLY = new Set<string>(["activate", "finish", "pass", "timeout", "undo", "turn", "round", "end"]);
const battleEvents = (events: DuelEvent[]): BattleEvent[] => events.filter((e) => !DUEL_ONLY.has(e.t)) as BattleEvent[];
const leadId = (u: { id: string; twin?: string }) => (u.twin && u.id.endsWith(":polux") ? u.twin : u.id);
/** Respiro entre dois passos da defesa, para dar tempo de ler quem agiu. */
const AI_BEAT_MS = 380;

let fight: ArenaFight | null = null;

/**
 * Uma luta da Arena no aparelho. `truth` é a luta de verdade (com a resposta da defesa já jogada pelo
 * motor); `shown` é o que a tela mostra, que anda passo a passo com a animação da defesa. O jogador só
 * comanda quando os dois se encontram (a fila de passos da IA vazia).
 */
class ArenaFight {
  private truth: ArenaState;
  private shown: ArenaState;
  private queue: AiStep[] = [];
  private playing = false;
  private sent = false;

  constructor(
    private readonly luta: string,
    start: ArenaState,
    private readonly rival: string,
  ) {
    this.truth = start;
    this.shown = start;
  }

  private get alive(): boolean {
    return fight === this && useLive.getState().phase === "jogando";
  }

  begin(): void {
    useLive.setState({ id: null, kind: null, mode: null, phase: "jogando", end: null, notice: null, error: null });
    setViewer({
      team: ARENA_ATTACK,
      canCommand: (u) => this.canCommand(u),
      myTurn: () => this.shown.turn === ARENA_ATTACK && this.shown.winner === null && !this.playing && !this.queue.length,
      spent: (u) => {
        const d = this.shown;
        if (d.turn !== ARENA_ATTACK || d.winner !== null) return false;
        const lead = leadId(u);
        return d.active !== lead && (d.used.includes(lead) || actionsLeft(d, ARENA_ATTACK) === 0);
      },
    });
    setDriver(
      {
        persist: false,
        command: (cmd) => this.command(cmd),
        endTurn: () => this.endTurn(),
        undo: () => this.undo(),
      },
      this.hud(),
    );
    loadBattle(duelView(this.truth, ARENA_ATTACK));
    useNav.getState().go("battle");
  }

  private canCommand(u: { id: string; twin?: string }): boolean {
    const d = this.shown;
    if (this.playing || this.queue.length || d.winner !== null || d.turn !== ARENA_ATTACK) return false;
    const lead = leadId(u);
    return d.active ? d.active === lead : activatable(d, ARENA_ATTACK).includes(lead);
  }

  /** Aplica os comandos do jogador; a defesa responde no motor e a tela a anima depois. */
  private apply(cmds: DuelCommand[]): StepResult {
    if (this.playing || this.queue.length || this.truth.winner !== null) throw new Error("espere a defesa");
    let d = this.truth;
    let mine = d;
    const events: BattleEvent[] = [];
    const notes: DuelEvent[] = [];
    const ai: AiStep[] = [];
    for (const cmd of cmds) {
      const r = arenaCommand(d, cmd);
      // Com a vez passando à defesa, a tela mostra primeiro só o comando (a defesa vem animada).
      const own = r.aiSteps.length ? duelCommand(d, ARENA_ATTACK, cmd) : r;
      mine = own.state;
      events.push(...battleEvents(own.events));
      notes.push(...own.events.filter((e) => DUEL_ONLY.has(e.t)));
      ai.push(...r.aiSteps);
      d = r.state;
    }
    this.truth = d;
    this.shown = mine;
    this.queue.push(...ai);
    this.notes(notes);
    setOnlineHud(this.hud());
    if (ai.length) void this.playDefense();
    else if (d.winner !== null) void this.over();
    return { state: duelView(mine, ARENA_ATTACK), events };
  }

  private command(cmd: Command): StepResult {
    if (cmd.type === "endTurn") throw new Error("use o botão de encerrar");
    // O primeiro gesto com um herói já é a ativação dele.
    const list: DuelCommand[] = this.truth.active ? [cmd as DuelCommand] : [{ type: "activate", unitId: cmd.unitId }, cmd as DuelCommand];
    return this.apply(list);
  }

  private endTurn(): StepResult | null {
    const d = this.truth;
    if (d.turn !== ARENA_ATTACK || d.winner !== null || this.queue.length) return null;
    if (d.active) return this.apply([{ type: "finish" }]);
    return actionsLeft(d, ARENA_ATTACK) > 0 ? this.apply([{ type: "pass" }]) : null;
  }

  private undo(): StepResult | null {
    const d = this.truth;
    return d.active && d.undo && !this.queue.length ? this.apply([{ type: "undo" }]) : null;
  }

  /** Anima a vez da defesa, um passo da IA por vez, depois do que o jogador fez. */
  private async playDefense(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    setOnlineHud(this.hud());
    while (this.queue.length && this.alive) {
      // Espera o que está animando (o comando do jogador, o passo anterior) e dá um respiro. A
      // primeira espera também deixa a loja receber o comando do jogador (`apply` volta antes).
      await battleWait(AI_BEAT_MS);
      await battleWait(fxPending());
      if (!this.alive) break;
      const step = this.queue.shift()!;
      this.shown = step.state;
      this.notes(step.events.filter((e) => DUEL_ONLY.has(e.t)));
      applyRemote({ state: duelView(step.state, ARENA_ATTACK), events: battleEvents(step.events) });
      setOnlineHud(this.hud());
    }
    await battleWait(fxPending());
    this.playing = false;
    if (!this.alive) return;
    this.shown = this.truth;
    setOnlineHud(this.hud());
    if (this.truth.winner !== null) void this.over();
    else {
      useLive.setState({ notice: { text: `Sua vez · ${actionsText(actionsLeft(this.truth, ARENA_ATTACK))}`, tone: "gold", at: Date.now() } });
      haptic("select");
    }
  }

  private notes(events: DuelEvent[]): void {
    for (const e of events)
      if (e.t === "round")
        useLive.setState({
          notice: { text: e.eclipse > 0 ? `Rodada ${e.round} · o Eclipse avança` : `Rodada ${e.round}`, tone: e.eclipse > 0 ? "red" : "plain", at: Date.now() },
        });
      else if (e.t === "pass" && e.team !== ARENA_ATTACK) useLive.setState({ notice: { text: "A defesa passou a vez", tone: "plain", at: Date.now() } });
  }

  private hud(): OnlineHud {
    const d = this.shown;
    const myTurn = d.turn === ARENA_ATTACK && d.winner === null && !this.playing && !this.queue.length;
    const active = d.active ? d.battle.units.find((u) => u.id === d.active) : undefined;
    let end: OnlineHud["end"] = { label: "Vez da defesa", enabled: false, gold: false };
    if (myTurn)
      end = d.active
        ? { label: "Concluir", enabled: true, gold: !!active?.acted }
        : actionsLeft(d, ARENA_ATTACK) > 0
          ? { label: "Passar", enabled: true, gold: false }
          : null;
    return {
      title: "Arena",
      turnWord: "Rodada",
      end,
      idle: !myTurn
        ? `A defesa de ${this.rival} está jogando`
        : d.active
          ? "Conclua a ativação"
          : `Escolha quem ativar · ${actionsText(actionsLeft(d, ARENA_ATTACK))}`,
      leave: { label: "Desistir", run: () => void this.resign() },
      undo: true,
    };
  }

  /** Desistir conta como derrota: o comando sobe no registro, e o servidor fecha a luta. */
  private async resign(): Promise<void> {
    if (this.truth.winner === null && !this.sent) {
      try {
        this.truth = arenaCommand(this.truth, { type: "resign" }).state;
        await this.submit();
      } catch {
        // Sem rede, a luta fica aberta e vira derrota no prazo.
      }
    }
    closeLive();
  }

  private async over(): Promise<void> {
    const result = arenaResult(this.truth);
    if (!result || this.sent) return;
    useLive.setState({ end: { mine: result, motivo: this.truth.end, rating: null, reward: null, confirmed: false } });
    await this.submit();
  }

  private async submit(): Promise<void> {
    if (this.sent) return;
    this.sent = true;
    const result = arenaResult(this.truth) ?? "derrota";
    try {
      const reply = await persistent(() => submitArena(this.luta, attackerLog(this.truth)));
      if (fight !== this) return;
      useLive.setState({ end: { mine: reply.resultado, motivo: this.truth.end, rating: reply.rating, reward: null, confirmed: true } });
    } catch (err) {
      if (fight !== this) return;
      // Um envio anterior entrou e só a resposta se perdeu: a luta já está fechada com o resultado.
      const closed = err instanceof ApiError && err.code === "luta_fechada" ? (err.detail as { resultado?: unknown }).resultado : undefined;
      if (closed === "vitoria" || closed === "derrota" || closed === "empate") {
        useLive.setState({ end: { mine: closed, motivo: this.truth.end, rating: null, reward: null, confirmed: true } });
        return;
      }
      useLive.setState({
        end: { mine: result, motivo: this.truth.end, rating: null, reward: null, confirmed: true, detail: `Não deu para enviar: ${err instanceof Error ? err.message : "erro"}` },
      });
    }
  }
}

/** Ataca a defesa de outro jogador na Arena com o esquadrão de agora (a defesa é jogada pela IA). */
export async function playArena(opponent: ArenaOpponent): Promise<void> {
  await flushAccount();
  const formation = [...useMeta.getState().save.squad];
  if (!formation.some(Boolean)) throw new Error("monte o esquadrão antes");
  const reply = await startArena(opponent.usuario, formation);
  fight = new ArenaFight(reply.luta.id, reply.estado as ArenaState, opponent.nome);
  fight.begin();
}
