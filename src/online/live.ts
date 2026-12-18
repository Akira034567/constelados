import type { RealtimeChannel } from "@supabase/supabase-js";
import { create } from "zustand";
import { useNav } from "../app/nav";
import type { CoopReward } from "../game/core/account";
import type { BattleEvent, BattleState, Command, StepResult } from "../game/core/battle";
import { coopCommand, type CoopCommand, type CoopState } from "../game/core/coop";
import { actionsLeft, activatable, duelCommand, duelView, viewEvents, type DuelCommand, type DuelEvent, type DuelState } from "../game/core/pvp";
import type { HeroId } from "../game/data/heroes";
import { DUEL_TURN_MS } from "../game/data/pvp";
import { resetViewer, setViewer } from "../game/render/viewer";
import { animatingEnemy, applyRemote, leaveBattle, loadBattle, replaceBattle, setDriver, setOnlineHud, useBattle, type BattleDriver, type OnlineHud } from "../store/battle";
import { haptic, sfx } from "../ui/feedback";
import { ApiError } from "./api";
import { sameCommand } from "./canon";
import { supabase } from "./client";
import { clearMatch } from "./match";
import {
  leaveCoop,
  pickCoopHeroes,
  pickDuelSquad,
  pingMatch,
  resignDuel,
  sendCoopCommand,
  sendDuelCommand,
  type Clocks,
  type Formation,
  type MatchMode,
  type MatchSummary,
  type PublicRating,
} from "./modes";
import { myUserId, reloadAccount } from "./session";

/*
 * A partida online no aparelho (Duelo e cooperativo). O servidor é quem decide: ele aplica cada
 * comando no motor e grava no canal da partida (`partida_comandos`, em ordem de `seq`). O aparelho
 * refaz a partida com os mesmos comandos, no mesmo motor puro, e chega ao mesmo estado.
 *
 * Para não esperar a volta do servidor a cada toque, o comando do jogador vale na hora no aparelho
 * (`pending`) e sobe em fila (`outbox`). Quando ele volta pelo canal, só confirma. Se o canal trouxer
 * antes um comando do outro (no cooperativo os dois jogam juntos), a previsão é refeita em cima do
 * que chegou. Recusa do servidor: a previsão cai, e vale o canal.
 */

type Row = { seq: number; jogador: number | null; comando: unknown };
type Kind = "duel" | "coop";
type Game = DuelState | CoopState;
type Cmd = DuelCommand | CoopCommand;

export type LivePhase = "conectando" | "escolha" | "jogando" | "fim" | "erro";
export type LiveOutcome = "vitoria" | "derrota" | "empate" | "cancelada";

export interface LiveEnd {
  mine: LiveOutcome;
  motivo: string | null;
  /** O rating novo de quem joga aqui (ranqueado). */
  rating: PublicRating | null;
  /** O que o servidor pagou a quem joga aqui (cooperativo). */
  reward: CoopReward | null;
  /** Já veio do servidor (o `fim`); antes disso, é o que o motor do aparelho viu. */
  confirmed: boolean;
  /** Uma linha a mais (o placar do Desafio Espelhado). */
  detail?: string;
}

export interface LiveNotice {
  text: string;
  tone: "gold" | "red" | "plain";
  at: number;
}

/** Quem joga, como o perfil público mostra (para o sorteio de quem começa). */
export interface LivePerson {
  nome: string;
  avatar: HeroId | null;
}

interface LiveStore {
  id: string | null;
  kind: Kind | null;
  mode: MatchMode | null;
  /** Índice de quem joga aqui (o time, no Duelo). */
  me: 0 | 1;
  phase: LivePhase;
  code: string | null;
  ref: unknown;
  players: number;
  picked: [boolean, boolean];
  pickSent: boolean;
  /** Prazo da fase (escolha, inatividade). */
  deadline: string | null;
  clocks: Clocks | null;
  /** Quando (relógio do aparelho) começou a vez em curso. */
  clockAt: number;
  duel: DuelState | null;
  coop: CoopState | null;
  end: LiveEnd | null;
  notice: LiveNotice | null;
  error: string | null;
  /** O sorteio de quem abre o duelo, enquanto a animação do começo está na tela. */
  toss: { first: 0 | 1; at: number } | null;
  /** Os dois jogadores (na ordem dos times), quando o perfil chega. */
  people: [LivePerson | null, LivePerson | null];
}

const EMPTY: LiveStore = {
  id: null,
  kind: null,
  mode: null,
  me: 0,
  phase: "conectando",
  code: null,
  ref: null,
  players: 1,
  picked: [false, false],
  pickSent: false,
  deadline: null,
  clocks: null,
  clockAt: 0,
  duel: null,
  coop: null,
  end: null,
  notice: null,
  error: null,
  toss: null,
  people: [null, null],
};

/** Partidas cujo sorteio já passou na tela (reabrir a mesma partida não mostra de novo). */
const tossed = new Set<string>();

export const useLive = create<LiveStore>(() => ({ ...EMPTY }));
const set = useLive.setState;

// ------------------------------------------------------------------ regras por modo

interface Rules {
  apply(s: Game, who: 0 | 1, cmd: Cmd): Game;
  /** Aplica e diz o que mostrar: o passo na vista de quem joga aqui e os avisos do Duelo. */
  show(s: Game, who: 0 | 1, cmd: Cmd): { full: Game; step: StepResult; notes: DuelEvent[] };
  view(s: Game): BattleState;
}

const DUEL_ONLY = new Set<string>(["activate", "finish", "pass", "timeout", "undo", "turn", "round", "end"]);

function duelRules(me: 0 | 1): Rules {
  return {
    apply: (s, who, cmd) => duelCommand(s as DuelState, who, cmd as DuelCommand).state,
    show(s, who, cmd) {
      const r = duelCommand(s as DuelState, who, cmd as DuelCommand);
      const events = viewEvents(r.state, me, r.events);
      return {
        full: r.state,
        step: { state: duelView(r.state, me), events: events.filter((e) => !DUEL_ONLY.has(e.t)) as BattleEvent[] },
        notes: events.filter((e) => DUEL_ONLY.has(e.t)),
      };
    },
    view: (s) => duelView(s as DuelState, me),
  };
}

const coopRules: Rules = {
  apply: (s, who, cmd) => coopCommand(s as CoopState, who, cmd as CoopCommand).state,
  show(s, who, cmd) {
    // Com os dois prontos, a vez do Eclipse fica para a tela animar ataque a ataque (`step`); o
    // estado de verdade é o com a vez inteira (o mesmo do servidor).
    const stepped = coopCommand(s as CoopState, who, cmd as CoopCommand, { step: true });
    const full = stepped.state.battle.phase === "enemy" ? coopCommand(s as CoopState, who, cmd as CoopCommand).state : stepped.state;
    return { full, step: { state: stepped.state.battle, events: stepped.events }, notes: [] };
  },
  view: (s) => (s as CoopState).battle,
};


/** A peça principal de um herói (o Castor, para o Pólux). */
const leadId = (u: { id: string; twin?: string }) => (u.twin && u.id.endsWith(":polux") ? u.twin : u.id);

const PING_MS = { suaVez: 10_000, outro: 5_000, sala: 5_000, coop: 15_000 };

// ------------------------------------------------------------------ a partida

class LiveMatch {
  private me: 0 | 1 = 0;
  private kind: Kind = "duel";
  private rules: Rules = coopRules;
  private lastSeq = 0;
  private playerIds: string[] = [];
  private buffer = new Map<number, Row>();
  private confirmed: Game | null = null;
  private display: Game | null = null;
  /** Comandos daqui já aplicados na previsão e ainda não vistos no canal. */
  private pending: Cmd[] = [];
  /** Os que ainda não subiram. */
  private outbox: Cmd[] = [];
  private sentSeq = 0;
  private flying = false;
  private retries = 0;
  private channel: RealtimeChannel | null = null;
  private live = false;
  private ready = false;
  private loaded = false;
  private closed = false;
  private catching = false;
  private held: ({ step: StepResult } | { replace: BattleState })[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly id: string) {}

  async open(): Promise<void> {
    const uid = myUserId();
    if (!uid) throw new Error("entre na conta para jogar online");
    const sb = await supabase();
    const { data, error } = await sb
      .from("partidas")
      .select("id, modo, codigo, jogadores, status, seq, prazo, relogios, resultado, vencedor, motivo, ref")
      .eq("id", this.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("partida não encontrada");
    const row = data as MatchSummary & { ref: unknown };
    const me = row.jogadores.indexOf(uid);
    if (me !== 0 && me !== 1) throw new Error("você não está nesta partida");
    this.me = me;
    this.playerIds = [...row.jogadores];
    this.kind = row.modo === "duelo" || row.modo === "amistoso" ? "duel" : "coop";
    this.rules = this.kind === "duel" ? duelRules(me) : coopRules;
    set({ ...EMPTY, id: this.id, kind: this.kind, mode: row.modo, me, code: row.codigo, ref: row.ref, phase: row.status === "fim" ? "fim" : "conectando" });
    this.summary(row);

    this.channel = sb
      .channel(`partida:${this.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "partida_comandos", filter: `partida=eq.${this.id}` }, (payload) =>
        this.receive(payload.new as Row),
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "partidas", filter: `id=eq.${this.id}` }, (payload) =>
        this.summary(payload.new as MatchSummary),
      )
      .subscribe((status) => {
        this.live = status === "SUBSCRIBED";
        // A assinatura só vale de fato um pouco depois do SUBSCRIBED: busca o que já está lá.
        if (this.live) {
          void this.catchUp();
          setTimeout(() => void this.catchUp(), 1500);
        }
      });

    await this.catchUp();
    this.ready = true;
    if (this.confirmed && !this.loaded) this.start();
    else if (useLive.getState().phase === "conectando") set({ phase: "escolha" });
    this.tick();
  }

  // ---------------------------------------------------------------- canal

  private async catchUp(): Promise<void> {
    if (this.catching || this.closed) return;
    this.catching = true;
    try {
      const sb = await supabase();
      const { data, error } = await sb
        .from("partida_comandos")
        .select("seq, jogador, comando")
        .eq("partida", this.id)
        .gt("seq", this.lastSeq)
        .order("seq")
        .limit(1000);
      if (error) throw new Error(error.message);
      for (const row of (data ?? []) as Row[]) this.receive(row);
    } catch {
      // sem rede: a próxima batida tenta de novo
    } finally {
      this.catching = false;
    }
  }

  private receive(row: Row): void {
    if (this.closed || row.seq <= this.lastSeq) return;
    this.buffer.set(row.seq, row);
    for (let next = this.buffer.get(this.lastSeq + 1); next; next = this.buffer.get(this.lastSeq + 1)) {
      this.buffer.delete(next.seq);
      this.lastSeq = next.seq;
      try {
        this.handle(next);
      } catch (err) {
        console.error("partida: o canal não confere com o motor", err);
        void this.rebuild();
        return;
      }
    }
    // Buraco no meio (um evento chegou antes do anterior): busca o que falta.
    if (this.buffer.size > 0) void this.catchUp();
  }

  /** Refaz a partida inteira do canal (o aparelho se perdeu do servidor). */
  private async rebuild(): Promise<void> {
    this.lastSeq = 0;
    this.buffer.clear();
    this.confirmed = null;
    this.display = null;
    this.pending = [];
    this.outbox = [];
    const wasLoaded = this.loaded;
    this.loaded = false;
    await this.catchUp();
    this.loaded = wasLoaded;
    if (this.display) {
      if (this.loaded) this.show({ replace: this.rules.view(this.display) });
      else this.start();
    }
    this.refresh();
  }

  private handle(row: Row): void {
    const c = row.comando as { t?: string } & Record<string, unknown>;
    if (row.jogador !== null) return this.command(row.jogador as 0 | 1, row.comando as Cmd);
    switch (c.t) {
      case "sala":
        set({ code: c.codigo as string });
        break;
      case "pareado":
      case "entrou":
        set({ players: 2 });
        if (this.ready) sfx("select");
        break;
      case "escolheu": {
        const picked = [...useLive.getState().picked] as [boolean, boolean];
        picked[c.jogador as 0 | 1] = true;
        set({ picked });
        break;
      }
      case "inicio":
        this.confirmed = c.estado as Game;
        this.display = this.confirmed;
        this.pending = [];
        this.outbox = [];
        set({ phase: "jogando", players: 2 });
        if (this.ready) this.start();
        break;
      case "tempo":
        // O relógio do time acabou: o servidor encerrou a vez dele.
        if (this.kind === "duel") this.command(c.time as 0 | 1, { type: "timeout" });
        break;
      case "fim":
        this.over(c);
        break;
    }
  }

  private command(who: 0 | 1, cmd: Cmd): void {
    if (!this.confirmed) throw new Error("comando antes do início");
    if (this.pending.length === 0) {
      const r = this.rules.show(this.confirmed, who, cmd);
      this.confirmed = r.full;
      this.display = r.full;
      this.show({ step: r.step });
      this.notes(r.notes);
    } else {
      this.confirmed = this.rules.apply(this.confirmed, who, cmd);
      if (who === this.me && sameCommand(this.pending[0], cmd)) {
        this.pending.shift();
      } else {
        // Chegou outro comando antes dos daqui: refaz a previsão em cima dele.
        let d = this.confirmed;
        const kept: Cmd[] = [];
        for (const p of this.pending) {
          try {
            d = this.rules.apply(d, this.me, p);
            kept.push(p);
          } catch {
            break;
          }
        }
        this.pending = kept;
        this.display = d;
        this.show({ replace: this.rules.view(d) });
      }
    }
    this.refresh();
  }

  // ---------------------------------------------------------------- jogadas daqui

  private local(cmds: Cmd[]): StepResult {
    if (!this.display || useLive.getState().phase !== "jogando") throw new Error("a partida não está em jogo");
    let d = this.display;
    let state: BattleState | null = null;
    const events: BattleEvent[] = [];
    const notes: DuelEvent[] = [];
    for (const cmd of cmds) {
      const r = this.rules.show(d, this.me, cmd);
      d = r.full;
      state = r.step.state;
      events.push(...r.step.events);
      notes.push(...r.notes);
    }
    this.display = d;
    this.pending.push(...cmds);
    this.outbox.push(...cmds);
    void this.pump();
    this.notes(notes);
    this.refresh();
    return { state: state!, events };
  }

  private async pump(): Promise<void> {
    if (this.flying || this.closed || this.outbox.length === 0) return;
    this.flying = true;
    const cmd = this.outbox[0]!;
    try {
      const seq = Math.max(this.lastSeq, this.sentSeq) + 1;
      const reply = this.kind === "duel" ? await sendDuelCommand(this.id, seq, cmd) : await sendCoopCommand(this.id, seq, cmd);
      this.sentSeq = reply.seq;
      this.outbox.shift();
      this.retries = 0;
      this.summary(reply.partida);
    } catch (err) {
      if (err instanceof ApiError && err.code === "fora_de_ordem") {
        // O canal andou e o aparelho não viu (um evento do servidor, ou este comando mesmo, que entrou
        // num envio cujo retorno se perdeu): busca, e o que já entrou sai da fila sem reenviar. A fila
        // segue travada (`flying`) até o `finally`, para nada subir no meio da busca.
        await this.catchUp();
        const applied = this.outbox.length - this.pending.length;
        if (applied > 0) this.outbox.splice(0, applied);
        this.retries++;
        setTimeout(() => void this.pump(), Math.min(2000, 150 * this.retries));
        return;
      }
      if (err instanceof ApiError && err.refused) this.refused(err);
      else {
        this.retries++;
        this.flying = false;
        setTimeout(() => void this.pump(), Math.min(8000, 400 * 2 ** this.retries));
        return;
      }
    } finally {
      this.flying = false;
    }
    if (this.outbox.length) void this.pump();
  }

  /** O servidor recusou um comando daqui: a previsão cai, e vale o canal. */
  private refused(err: ApiError): void {
    this.outbox = [];
    this.pending = [];
    if (this.confirmed) {
      this.display = this.confirmed;
      this.show({ replace: this.rules.view(this.confirmed) });
    }
    this.notice(err.message, "red");
    void this.catchUp();
    this.refresh();
  }

  // ---------------------------------------------------------------- tela da luta

  private start(): void {
    if (this.loaded || !this.display || this.closed) return;
    this.loaded = true;
    if (this.kind === "duel")
      setViewer({
        team: this.me,
        canCommand: (u) => {
          const d = this.display as DuelState | null;
          if (!d || d.winner !== null || d.turn !== this.me) return false;
          const lead = leadId(u);
          return d.active ? d.active === lead : activatable(d, this.me).includes(lead);
        },
        myTurn: () => {
          const d = this.display as DuelState | null;
          return !!d && d.winner === null && d.turn === this.me;
        },
        spent: (u) => {
          const d = this.display as DuelState | null;
          if (!d || d.winner !== null || d.turn !== this.me) return false;
          const lead = leadId(u);
          return d.active !== lead && (d.used.includes(lead) || actionsLeft(d, this.me) === 0);
        },
      });
    else setViewer({ player: this.me });
    const driver: BattleDriver = {
      persist: false,
      command: (cmd) => this.playerCommand(cmd),
      endTurn: () => this.endTurn(),
      undo: this.kind === "duel" ? () => this.undo() : undefined,
      finish: (state) => this.engineEnded(state),
      settled: () => this.settled(),
    };
    setDriver(driver, this.hud());
    loadBattle(this.rules.view(this.display));
    if (this.kind === "duel") {
      // O sorteio de quem começa aparece uma vez, no começo de verdade (sem comando nenhum ainda).
      const d = this.display as DuelState;
      if (d.log.length === 0 && !tossed.has(this.id)) {
        tossed.add(this.id);
        set({ toss: { first: d.first, at: Date.now() } });
      }
      void this.loadPeople();
    }
    this.refresh();
    useNav.getState().go("battle", { replace: true });
  }

  /** Nome e avatar dos dois (a tabela `perfis` é de leitura pública). Sem rede, fica "Você" e "Rival". */
  private async loadPeople(): Promise<void> {
    const ids = this.playerIds;
    if (ids.length < 2) return;
    try {
      const sb = await supabase();
      const { data, error } = await sb.from("perfis").select("id, nome, avatar").in("id", ids);
      if (error || this.closed) return;
      const rows = (data ?? []) as { id: string; nome: string; avatar: HeroId | null }[];
      const of = (id: string): LivePerson | null => {
        const p = rows.find((r) => r.id === id);
        return p ? { nome: p.nome, avatar: p.avatar ?? null } : null;
      };
      set({ people: [of(ids[0]!), of(ids[1]!)] });
    } catch {
      // sem rede: os rótulos genéricos bastam
    }
  }

  private show(item: { step: StepResult } | { replace: BattleState }): void {
    if (!this.loaded) return;
    // No cooperativo, o que chega durante a vez do Eclipse espera a animação dela acabar.
    if (this.kind === "coop" && animatingEnemy()) {
      this.held.push(item);
      return;
    }
    if ("step" in item) applyRemote(item.step);
    else replaceBattle(item.replace);
  }

  private settled(): void {
    const held = this.held;
    this.held = [];
    for (const item of held) this.show(item);
  }

  private playerCommand(cmd: Command): StepResult {
    if (cmd.type === "endTurn") throw new Error("use o botão de encerrar");
    if (this.kind === "duel") {
      const d = this.display as DuelState;
      // O primeiro gesto com um herói já é a ativação dele.
      const list: DuelCommand[] = d.active ? [cmd] : [{ type: "activate", unitId: cmd.unitId }, cmd];
      return this.local(list);
    }
    return this.local([cmd]);
  }

  private endTurn(): StepResult | null {
    if (this.kind === "duel") {
      const d = this.display as DuelState;
      if (d.turn !== this.me || d.winner !== null) return null;
      if (d.active) return this.local([{ type: "finish" }]);
      return actionsLeft(d, this.me) > 0 ? this.local([{ type: "pass" }]) : null;
    }
    const c = this.display as CoopState;
    if (c.battle.phase !== "player") return null;
    return this.local([{ type: c.ready[this.me] ? "unready" : "ready" }]);
  }

  private undo(): StepResult | null {
    const d = this.display as DuelState;
    return d.active && d.undo ? this.local([{ type: "undo" }]) : null;
  }

  /** A luta acabou no motor do aparelho (cooperativo): mostra já; o `fim` do servidor confirma. */
  private engineEnded(state: BattleState): void {
    if (useLive.getState().end) return;
    set({ end: { mine: state.phase === "won" ? "vitoria" : "derrota", motivo: null, rating: null, reward: null, confirmed: false } });
  }

  // ---------------------------------------------------------------- o que a interface mostra

  private hud(): OnlineHud {
    const mode = useLive.getState().mode;
    const leave = { label: this.kind === "duel" ? "Desistir" : "Sair da partida", run: () => void leaveLive() };
    if (this.kind === "duel") {
      const d = this.display as DuelState | null;
      const myTurn = !!d && d.turn === this.me && d.winner === null;
      const active = d?.active ? d.battle.units.find((u) => u.id === d.active) : undefined;
      let end: OnlineHud["end"] = { label: "Vez do rival", enabled: false, gold: false };
      if (myTurn && d)
        end = d.active
          ? { label: "Concluir", enabled: true, gold: !!active?.acted }
          : actionsLeft(d, this.me) > 0
            ? { label: "Passar", enabled: true, gold: false }
            : null;
      const left = d ? actionsLeft(d, this.me) : 0;
      return {
        title: mode === "duelo" ? "Ranqueado" : "Amistoso",
        turnWord: "Rodada",
        end,
        idle: !myTurn ? "Vez do adversário" : d?.active ? "Conclua a ativação" : `Escolha quem ativar · ${actionsText(left)}`,
        leave,
        undo: true,
      };
    }
    const c = this.display as CoopState | null;
    const ready = !!c?.ready[this.me];
    const partner = !!c?.ready[this.me === 0 ? 1 : 0];
    const mine = c?.battle.units.filter((u) => u.side === "hero" && u.player === this.me && u.hp > 0) ?? [];
    return {
      title: mode === "raide" ? "Raide do Eclipse" : "Expedição a dois",
      turnWord: "Turno",
      end:
        c?.battle.phase === "player"
          ? ready
            ? { label: "Cancelar pronto", enabled: true, gold: false }
            : { label: partner ? "Pronto · o parceiro espera" : "Pronto", enabled: true, gold: mine.every((u) => u.acted) }
          : null,
      idle: ready ? "Esperando o parceiro" : "Escolha um herói",
      leave,
      undo: false,
    };
  }

  private refresh(): void {
    if (this.kind === "duel") {
      const d = this.display as DuelState | null;
      set({ duel: d });
      if (d && d.winner !== null && !useLive.getState().end)
        set({
          end: { mine: d.winner === "draw" ? "empate" : d.winner === this.me ? "vitoria" : "derrota", motivo: d.end, rating: null, reward: null, confirmed: false },
        });
    } else set({ coop: this.display as CoopState | null });
    if (this.loaded) setOnlineHud(this.hud());
  }

  private notes(notes: DuelEvent[]): void {
    for (const e of notes) {
      if (e.t === "turn") {
        if (e.team === this.me) {
          this.notice(`Sua vez · ${actionsText(e.actions)}`, "gold");
          haptic("select");
        }
      } else if (e.t === "round") this.notice(e.eclipse > 0 ? `Rodada ${e.round} · o Eclipse avança` : `Rodada ${e.round}`, e.eclipse > 0 ? "red" : "plain");
      else if (e.t === "timeout") this.notice(e.team === this.me ? "Seu tempo acabou" : "O tempo do adversário acabou", e.team === this.me ? "red" : "plain");
      else if (e.t === "pass" && e.team !== this.me) this.notice("O adversário passou a vez", "plain");
    }
  }

  private notice(text: string, tone: LiveNotice["tone"]): void {
    set({ notice: { text, tone, at: Date.now() } });
  }

  private summary(p: Partial<MatchSummary>): void {
    const st = useLive.getState();
    const patch: Partial<LiveStore> = {};
    if (p.prazo !== undefined) patch.deadline = p.prazo;
    if (p.codigo) patch.code = p.codigo;
    if (p.jogadores) {
      patch.players = p.jogadores.length;
      this.playerIds = [...p.jogadores];
    }
    if (p.relogios !== undefined) {
      const r = p.relogios;
      patch.clocks = r;
      if (r && r.ativacao !== st.clocks?.ativacao) {
        // A vez começou quando o servidor diz, mas no relógio daqui (sem passar de agora).
        const since = Date.parse(r.desde);
        patch.clockAt = Number.isFinite(since) ? Math.min(Date.now(), Math.max(since, Date.now() - DUEL_TURN_MS - r.reserva[r.vez])) : Date.now();
      }
    }
    set(patch);
  }

  private over(c: Record<string, unknown>): void {
    const resultado = c.resultado as string;
    const vencedor = c.vencedor as 0 | 1 | null;
    const mine: LiveOutcome =
      resultado === "vitoria" ? (this.kind === "duel" ? (vencedor === this.me ? "vitoria" : "derrota") : "vitoria") : (resultado as LiveOutcome);
    const ratings = c.ratings as PublicRating[] | undefined;
    const rewards = c.recompensas as (CoopReward | null)[] | undefined;
    const reward = rewards?.[this.me] ?? null;
    set({ phase: "fim", end: { mine, motivo: (c.motivo as string) ?? null, rating: ratings?.[this.me] ?? null, reward, confirmed: true } });
    if (this.ready) {
      sfx(mine === "vitoria" ? "victory" : mine === "derrota" ? "defeat" : "tap");
      haptic(mine === "vitoria" ? 5 : "heavy");
    }
    if (reward) void reloadAccount();
    this.stopTimer();
  }

  // ---------------------------------------------------------------- presença e prazos

  /** Bate no servidor de tempos em tempos: presença, e o tempo esgotado de quem sumiu. */
  private tick(): void {
    this.stopTimer();
    if (this.closed || useLive.getState().phase === "fim") return;
    const st = useLive.getState();
    const d = this.display as DuelState | null;
    const ms =
      st.phase !== "jogando" ? PING_MS.sala : this.kind === "coop" ? PING_MS.coop : d && d.turn === this.me ? PING_MS.suaVez : PING_MS.outro;
    this.timer = setTimeout(() => {
      void pingMatch(this.id)
        .then((r) => this.summary(r.partida))
        .catch(() => {})
        .finally(() => {
          // Sem o tempo real, o canal chega pela busca.
          void this.catchUp();
          this.tick();
        });
    }, ms);
  }

  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async pick(formation: Formation): Promise<void> {
    const reply = this.kind === "duel" ? await pickDuelSquad(this.id, formation) : await pickCoopHeroes(this.id, formation);
    set({ pickSent: true });
    this.summary(reply.partida);
    const picked = [...useLive.getState().picked] as [boolean, boolean];
    picked[this.me] = true;
    set({ picked });
    void this.catchUp();
  }

  async resign(): Promise<void> {
    if (useLive.getState().phase === "fim") return;
    if (this.kind === "duel") await resignDuel(this.id);
    else await leaveCoop(this.id);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopTimer();
    const channel = this.channel;
    this.channel = null;
    if (channel) void supabase().then((sb) => sb.removeChannel(channel));
    if (this.loaded) {
      setDriver(null);
      resetViewer();
      leaveBattle();
    }
  }
}

// ------------------------------------------------------------------ API para as telas

let current: LiveMatch | null = null;

/** Abre (ou reabre) a partida `id`: conecta ao canal e refaz o que já aconteceu. */
export async function openLive(id: string): Promise<void> {
  if (current?.id === id) return;
  current?.close();
  const match = new LiveMatch(id);
  current = match;
  set({ ...EMPTY, id });
  try {
    await match.open();
  } catch (err) {
    if (current === match) set({ phase: "erro", error: err instanceof Error ? err.message : "não deu para abrir a partida" });
  }
}

/** Manda a escolha secreta do esquadrão. */
export async function pickLive(formation: Formation): Promise<void> {
  if (!current) throw new Error("nenhuma partida aberta");
  await current.pick(formation);
}

/** Fecha a partida neste aparelho (sem desistir) e volta à Arena. */
export function closeLive(): void {
  // Sai da tela da luta antes de desmontá-la (sem luta e sem online, ela voltaria ao mapa).
  useNav.getState().go("arena", { replace: true });
  current?.close();
  current = null;
  if (useBattle.getState().online) {
    setDriver(null);
    resetViewer();
    leaveBattle();
  }
  set({ ...EMPTY });
  clearMatch();
}

/** Desiste (Duelo: derrota; cooperativo: a partida acaba para os dois) e volta à Arena. */
export async function leaveLive(): Promise<void> {
  try {
    await current?.resign();
  } catch {
    // sem rede: o prazo do servidor encerra do mesmo jeito
  }
  closeLive();
}

/** O tempo que sobra a quem está na vez: o da vez (40 s, em `activation`) e o da reserva. */
export function clockLeft(clocks: Clocks, clockAt: number, now = Date.now()): { team: 0 | 1; activation: number; reserve: number[] } {
  const used = Math.max(0, now - clockAt);
  const reserve = [...clocks.reserva];
  reserve[clocks.vez] = Math.max(0, clocks.reserva[clocks.vez]! - Math.max(0, used - DUEL_TURN_MS));
  return { team: clocks.vez, activation: Math.max(0, DUEL_TURN_MS - used), reserve };
}

/** "1 ação", "2 ações". */
export const actionsText = (n: number): string => `${n} ${n === 1 ? "ação" : "ações"}`;

/** Fim da animação do sorteio: some, e quem começa ganha o aviso da vez. */
export function finishToss(): void {
  const { toss, me, duel } = useLive.getState();
  if (!toss) return;
  set({ toss: null });
  if (toss.first === me && duel && duel.winner === null && duel.turn === me) {
    set({ notice: { text: `Sua vez · ${actionsText(actionsLeft(duel, me))}`, tone: "gold", at: Date.now() } });
    haptic("select");
  }
}
