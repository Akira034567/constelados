import { SERVER_ONLY, type AccountAction, type ActionResults } from "../game/core/account";
import type { SaveData } from "../game/core/save";
import { applyServerSave, type RemoteAccount } from "../store/meta";
import { ApiError, call } from "./api";

/** Ação na fila de saída, com o número dela (o servidor responde na mesma ordem). */
interface QueuedAction {
  seq: number;
  action: AccountAction;
}

interface StoredQueue {
  rev: number;
  seq: number;
  items: QueuedAction[];
}

/** Resposta de `conta.acoes` e de `conta.abrir`. */
export interface AccountReply {
  save: SaveData;
  rev: number;
  resultados?: unknown[];
}

export type SyncState =
  | { kind: "ok" }
  | { kind: "pending"; count: number }
  | { kind: "offline"; count: number }
  /** O servidor recusou uma ação (ou outro aparelho mexeu na conta): o save foi corrigido. */
  | { kind: "corrected"; message: string };

/** Lote máximo por chamada (uma luta longa já é uma ação só). */
const BATCH = 40;
const queueKey = (userId: string) => `constelados.fila.${userId}`;
export const cacheKey = (userId: string) => `constelados.conta.${userId}`;

/**
 * A fila de saída da conta online: a ação vale na hora no aparelho e sobe em ordem para o servidor,
 * que devolve o save que vale. Sobrevive a fechar o app (fica no aparelho) e a ficar sem conexão
 * (tenta de novo, cada vez mais espaçado). Ver docs/MULTIJOGADOR.md, "O servidor é o dono do save".
 */
export class AccountSync implements RemoteAccount {
  private items: QueuedAction[];
  private rev: number;
  private seq: number;
  private flying = false;
  private stopped = false;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private waiters = new Map<number, { resolve(value: unknown): void; reject(error: unknown): void }>();

  constructor(
    readonly userId: string,
    rev: number,
    private readonly onState: (state: SyncState) => void,
  ) {
    const stored = readQueue(userId);
    // Fila guardada de uma revisão antiga ainda vale: o servidor confere ação por ação.
    this.items = stored?.items ?? [];
    this.seq = stored?.seq ?? 0;
    this.rev = rev;
    if (typeof window !== "undefined") window.addEventListener("online", this.wake);
    if (this.items.length) this.schedule(0);
  }

  enqueue(action: AccountAction): void {
    if (SERVER_ONLY.has(action.t)) throw new Error(`${action.t} é só do servidor: use ask`);
    this.push(action);
    this.schedule(40);
  }

  ask<A extends AccountAction>(action: A): Promise<ActionResults[A["t"]]> {
    return new Promise((resolve, reject) => {
      const seq = this.push(action);
      this.waiters.set(seq, { resolve: resolve as (v: unknown) => void, reject });
      this.schedule(0);
    });
  }

  cache(save: SaveData): void {
    try {
      localStorage.setItem(cacheKey(this.userId), JSON.stringify(save));
    } catch {
      // armazenamento cheio ou bloqueado: o servidor continua tendo o save
    }
  }

  /** Revisão do save no servidor que esta fila conhece. */
  get revision(): number {
    return this.rev;
  }

  /** Para de sincronizar (saiu da conta). A fila fica guardada para a próxima vez. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (typeof window !== "undefined") window.removeEventListener("online", this.wake);
    for (const w of this.waiters.values()) w.reject(new Error("saiu da conta"));
    this.waiters.clear();
  }

  /** Espera a fila esvaziar (antes de entrar numa partida, por exemplo). */
  async drain(): Promise<void> {
    for (let i = 0; i < 200 && (this.items.length || this.flying) && !this.stopped; i++) {
      this.schedule(0);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  private wake = () => this.schedule(0);

  private push(action: AccountAction): number {
    // A luta final só serve ao aparelho: o servidor refaz pelo registro.
    const clean = action.t === "finishFight" ? { t: action.t, log: action.log } : action;
    const seq = ++this.seq;
    this.items.push({ seq, action: structuredClone(clean) as AccountAction });
    this.persist();
    this.report();
    return seq;
  }

  private persist(): void {
    try {
      const stored: StoredQueue = { rev: this.rev, seq: this.seq, items: this.items };
      localStorage.setItem(queueKey(this.userId), JSON.stringify(stored));
    } catch {
      // sem armazenamento: a fila vive só na memória
    }
  }

  private schedule(ms: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private report(state?: SyncState): void {
    if (state) return this.onState(state);
    if (this.items.length === 0) return this.onState({ kind: "ok" });
    this.onState(this.retries > 0 ? { kind: "offline", count: this.items.length } : { kind: "pending", count: this.items.length });
  }

  private async flush(): Promise<void> {
    if (this.flying || this.stopped || this.items.length === 0) return;
    this.flying = true;
    const batch = this.items.slice(0, BATCH);
    try {
      const reply = await call<AccountReply>("conta.acoes", { rev: this.rev, acoes: batch.map((i) => i.action) });
      this.retries = 0;
      this.rev = reply.rev;
      this.items = this.items.slice(batch.length);
      this.persist();
      batch.forEach((item, i) => this.settle(item.seq, reply.resultados?.[i]));
      // Com mais ações na fila, o save do servidor já está velho: a previsão segue até a fila acabar.
      if (this.items.length === 0 && !this.stopped) applyServerSave(reply.save);
      this.report();
    } catch (error) {
      if (error instanceof ApiError && error.refused) {
        // Ação recusada ou conta mexida em outro aparelho: vale o servidor, e a fila se desfaz.
        const dropped = this.items;
        this.items = [];
        this.persist();
        for (const item of dropped) this.fail(item.seq, error);
        await this.reload();
        this.report({ kind: "corrected", message: error.message });
      } else {
        this.retries++;
        this.report();
        this.flying = false;
        this.schedule(Math.min(30_000, 1000 * 2 ** Math.min(this.retries, 5)));
        return;
      }
    } finally {
      this.flying = false;
    }
    if (this.items.length) this.schedule(0);
  }

  /** Busca o save do servidor de novo e o aplica. */
  async reload(): Promise<void> {
    try {
      const reply = await call<AccountReply>("conta.abrir");
      this.rev = reply.rev;
      this.persist();
      if (!this.stopped) applyServerSave(reply.save);
    } catch {
      this.schedule(5000);
    }
  }

  private settle(seq: number, value: unknown): void {
    this.waiters.get(seq)?.resolve(value);
    this.waiters.delete(seq);
  }

  private fail(seq: number, error: unknown): void {
    this.waiters.get(seq)?.reject(error);
    this.waiters.delete(seq);
  }
}

function readQueue(userId: string): StoredQueue | null {
  try {
    const raw = localStorage.getItem(queueKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredQueue;
    return Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}

/** O save desta conta guardado no aparelho (abre o jogo na hora, antes do servidor responder). */
export function cachedSave(userId: string): SaveData | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as SaveData) : null;
  } catch {
    return null;
  }
}
