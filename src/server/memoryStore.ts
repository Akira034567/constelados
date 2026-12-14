/**
 * Armazenamento em memória, para os testes: faz o que o Postgres faz (rev, nome único, pareamento da
 * fila, placar), sem rede. A transação é uma cópia do estado que volta se a função lançar.
 */
import { DEFAULT_RATING } from "../game/core/rating/glicko2";
import { FILA_PRESENCA_MS, janelaFila } from "./fila";
import type { Db, NovaPartida, NovoComando, Store } from "./store";
import type {
  ArenaDefesa,
  ArenaLuta,
  Comando,
  Conta,
  Escolha,
  EspelhadoEntrada,
  EspelhadoSemana,
  Partida,
  Perfil,
  RatingRow,
  Temporada,
} from "./types";

interface FilaRow {
  usuario: string;
  modo: string;
  rating: number;
  entrou_em: string;
  visto_em: string;
}

export interface MemoryData {
  config: Record<string, unknown>;
  contas: Map<string, Conta>;
  perfis: Map<string, Perfil>;
  temporadas: Map<number, Temporada>;
  ratings: Map<string, RatingRow>;
  partidas: Map<string, Partida>;
  comandos: Comando[];
  escolhas: Escolha[];
  fila: Map<string, FilaRow>;
  espelhadoSemanas: Map<number, EspelhadoSemana>;
  espelhadoEntradas: Map<string, EspelhadoEntrada>;
  arenaDefesas: Map<string, ArenaDefesa>;
  arenaLutas: Map<string, ArenaLuta>;
}

const clone = <T>(v: T): T => structuredClone(v);
const ms = (iso: string) => new Date(iso).getTime();
let counter = 0;
const newId = () => `00000000-0000-4000-8000-${(++counter).toString(16).padStart(12, "0")}`;

/** A temporada 1, como a migration cria. */
export const TEMPORADA_1: Temporada = {
  id: 1,
  nome: "Temporada 1",
  inicio: "2026-12-14T03:00:00.000Z",
  fim: new Date(Date.parse("2026-12-14T03:00:00.000Z") + 8 * 7 * 86_400_000).toISOString(),
};

export function emptyData(): MemoryData {
  return {
    config: { permitir_importacao: true },
    contas: new Map(),
    perfis: new Map(),
    temporadas: new Map([[1, clone(TEMPORADA_1)]]),
    ratings: new Map(),
    partidas: new Map(),
    comandos: [],
    escolhas: [],
    fila: new Map(),
    espelhadoSemanas: new Map(),
    espelhadoEntradas: new Map(),
    arenaDefesas: new Map(),
    arenaLutas: new Map(),
  };
}

const ratingKey = (usuario: string, temporada: number, modo: string) => `${usuario}|${temporada}|${modo}`;
const entradaKey = (semana: number, usuario: string) => `${semana}|${usuario}`;

export class MemoryStore implements Store {
  data: MemoryData;
  /** Gancho dos testes: roda antes de cada gravação de conta/partida (para simular outro escritor). */
  beforeWrite: (() => void) | null = null;

  constructor(data = emptyData()) {
    this.data = data;
  }

  async tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    const snapshot = clone(this.data);
    try {
      return await fn(this);
    } catch (err) {
      this.data = snapshot;
      throw err;
    }
  }

  async config(chave: string) {
    return clone(this.data.config[chave]);
  }

  // ---------------------------------------------------------------- contas

  async conta(id: string) {
    const c = this.data.contas.get(id);
    return c ? clone(c) : null;
  }

  async criarConta(conta: Conta) {
    if (this.data.contas.has(conta.id)) return false;
    this.data.contas.set(conta.id, clone(conta));
    return true;
  }

  async gravarConta(id: string, revEsperada: number, dados: Pick<Conta, "save" | "segredo" | "ultimo_lote">, agora: string) {
    this.beforeWrite?.();
    const c = this.data.contas.get(id);
    if (!c || c.rev !== revEsperada) return false;
    this.data.contas.set(id, { ...c, ...clone(dados), rev: c.rev + 1, atualizado_em: agora });
    return true;
  }

  // ---------------------------------------------------------------- perfis

  async perfil(id: string) {
    const p = this.data.perfis.get(id);
    return p ? clone(p) : null;
  }

  async perfis(ids: readonly string[]) {
    return ids.flatMap((id) => {
      const p = this.data.perfis.get(id);
      return p ? [clone(p)] : [];
    });
  }

  async perfilPorNome(nome: string) {
    const lower = nome.toLowerCase();
    const p = [...this.data.perfis.values()].find((x) => x.nome.toLowerCase() === lower);
    return p ? clone(p) : null;
  }

  private nomeLivre(nome: string, dono: string) {
    const lower = nome.toLowerCase();
    return ![...this.data.perfis.values()].some((x) => x.id !== dono && x.nome.toLowerCase() === lower);
  }

  async criarPerfil(perfil: Perfil) {
    if (this.data.perfis.has(perfil.id) || !this.nomeLivre(perfil.nome, perfil.id)) return false;
    this.data.perfis.set(perfil.id, clone(perfil));
    return true;
  }

  async atualizarPerfil(id: string, dados: Partial<Omit<Perfil, "id" | "criado_em">>) {
    const p = this.data.perfis.get(id);
    if (!p) return false;
    if (dados.nome !== undefined && !this.nomeLivre(dados.nome, id)) return false;
    this.data.perfis.set(id, { ...p, ...clone(dados) });
    return true;
  }

  // ---------------------------------------------------------------- temporadas e ratings

  async temporadaEm(agora: string) {
    const t = [...this.data.temporadas.values()].find((x) => ms(x.inicio) <= ms(agora) && ms(agora) < ms(x.fim));
    return t ? clone(t) : null;
  }

  async ultimaTemporada() {
    const all = [...this.data.temporadas.values()].sort((a, b) => b.id - a.id);
    return all[0] ? clone(all[0]) : null;
  }

  async criarTemporada(temporada: Temporada) {
    if (!this.data.temporadas.has(temporada.id)) this.data.temporadas.set(temporada.id, clone(temporada));
  }

  async rating(usuario: string, temporada: number, modo: RatingRow["modo"]) {
    const r = this.data.ratings.get(ratingKey(usuario, temporada, modo));
    return r ? clone(r) : null;
  }

  async gravarRating(rating: RatingRow) {
    this.data.ratings.set(ratingKey(rating.usuario, rating.temporada, rating.modo), clone(rating));
  }

  private ratingsDe(temporada: number, modo: RatingRow["modo"]) {
    return [...this.data.ratings.values()].filter((r) => r.temporada === temporada && r.modo === modo && r.jogos > 0);
  }

  async ranking(temporada: number, modo: RatingRow["modo"], limite: number) {
    return clone(this.ratingsDe(temporada, modo).sort((a, b) => b.rating - a.rating).slice(0, limite));
  }

  async acimaDe(temporada: number, modo: RatingRow["modo"], rating: number) {
    return this.ratingsDe(temporada, modo).filter((r) => r.rating > rating).length;
  }

  // ---------------------------------------------------------------- fila

  async parearFila(usuario: string, modo: "duelo", rating: number, temporada: number, agora: string) {
    const now = ms(agora);
    const atual = this.data.fila.get(usuario);
    const entrou = atual?.entrou_em ?? agora;
    this.data.fila.set(usuario, { usuario, modo, rating, entrou_em: entrou, visto_em: agora });
    const aberta = [...this.data.partidas.values()].find((p) => p.modo === modo && p.status !== "fim" && p.jogadores.includes(usuario));
    if (aberta) {
      this.data.fila.delete(usuario);
      return aberta.id;
    }
    const minha = janelaFila((now - ms(entrou)) / 1000);
    const outro = [...this.data.fila.values()]
      .filter((f) => f.modo === modo && f.usuario !== usuario && ms(f.visto_em) > now - FILA_PRESENCA_MS)
      .filter((f) => Math.abs(f.rating - rating) <= Math.max(minha, janelaFila((now - ms(f.entrou_em)) / 1000)))
      .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating) || ms(a.entrou_em) - ms(b.entrou_em))[0];
    if (!outro) return null;
    this.data.fila.delete(usuario);
    this.data.fila.delete(outro.usuario);
    const jogadores = [outro.usuario, usuario];
    const partida = await this.criarPartida(
      {
        modo,
        codigo: null,
        jogadores,
        status: "escolha",
        estado: null,
        seq: 1,
        prazo: new Date(now + 90_000).toISOString(),
        relogios: null,
        vencedor: null,
        resultado: null,
        motivo: null,
        ref: null,
        telemetria: null,
        criada_em: agora,
        encerrada_em: null,
        temporada,
      },
      [{ seq: 1, jogador: null, comando: { t: "pareado", jogadores } }],
    );
    return partida!.id;
  }

  async sairFila(usuario: string) {
    this.data.fila.delete(usuario);
  }

  async naFila(usuario: string) {
    const f = this.data.fila.get(usuario);
    return f ? { entrou_em: f.entrou_em } : null;
  }

  // ---------------------------------------------------------------- partidas

  async partida(id: string) {
    const p = this.data.partidas.get(id);
    return p ? clone(p) : null;
  }

  async partidaPorCodigo(codigo: string) {
    const p = [...this.data.partidas.values()].find((x) => x.codigo === codigo && x.status !== "fim");
    return p ? clone(p) : null;
  }

  async partidaAbertaDe(usuario: string) {
    const p = [...this.data.partidas.values()]
      .filter((x) => x.status !== "fim" && x.jogadores.includes(usuario))
      .sort((a, b) => ms(b.criada_em) - ms(a.criada_em))[0];
    return p ? clone(p) : null;
  }

  async criarPartida(nova: NovaPartida, comandos: readonly NovoComando[]) {
    if (nova.codigo && [...this.data.partidas.values()].some((p) => p.codigo === nova.codigo && p.status !== "fim")) return null;
    const criada = nova.criada_em ?? new Date().toISOString();
    const partida: Partida = { ...clone(nova), id: newId(), rev: 1, criada_em: criada };
    this.data.partidas.set(partida.id, partida);
    for (const c of comandos) this.data.comandos.push({ ...clone(c), partida: partida.id, criado_em: criada });
    return clone(partida);
  }

  async gravarPartida(partida: Partida, revEsperada: number, comandos: readonly NovoComando[]) {
    this.beforeWrite?.();
    const atual = this.data.partidas.get(partida.id);
    if (!atual || atual.rev !== revEsperada) return false;
    for (const c of comandos) {
      if (this.data.comandos.some((x) => x.partida === partida.id && x.seq === c.seq)) throw new Error(`seq ${c.seq} repetido`);
    }
    this.data.partidas.set(partida.id, { ...clone(partida), rev: revEsperada + 1 });
    const agora = new Date().toISOString();
    for (const c of comandos) this.data.comandos.push({ ...clone(c), partida: partida.id, criado_em: agora });
    return true;
  }

  async comandos(partida: string, desdeSeq: number) {
    return clone(this.data.comandos.filter((c) => c.partida === partida && c.seq > desdeSeq).sort((a, b) => a.seq - b.seq));
  }

  async escolhas(partida: string) {
    return clone(this.data.escolhas.filter((e) => e.partida === partida));
  }

  async gravarEscolha(escolha: Escolha) {
    this.data.escolhas = this.data.escolhas.filter((e) => !(e.partida === escolha.partida && e.jogador === escolha.jogador));
    this.data.escolhas.push(clone(escolha));
  }

  async raideVencido(usuario: string, semana: number, exceto: string) {
    return [...this.data.partidas.values()].some(
      (p) =>
        p.id !== exceto &&
        p.modo === "raide" &&
        p.resultado === "vitoria" &&
        p.jogadores.includes(usuario) &&
        (p.ref as { semana?: number } | null)?.semana === semana,
    );
  }

  // ---------------------------------------------------------------- Espelhado

  async espelhadoSemana(semana: number) {
    const s = this.data.espelhadoSemanas.get(semana);
    return s ? clone(s) : null;
  }

  async criarEspelhadoSemana(semana: EspelhadoSemana) {
    if (!this.data.espelhadoSemanas.has(semana.semana)) this.data.espelhadoSemanas.set(semana.semana, clone(semana));
  }

  async espelhadoEntrada(semana: number, usuario: string) {
    const e = this.data.espelhadoEntradas.get(entradaKey(semana, usuario));
    return e ? clone(e) : null;
  }

  async gravarEspelhadoEntrada(entrada: EspelhadoEntrada) {
    this.data.espelhadoEntradas.set(entradaKey(entrada.semana, entrada.usuario), clone(entrada));
  }

  private vitorias(semana: number) {
    return [...this.data.espelhadoEntradas.values()]
      .filter((e) => e.semana === semana && e.venceu)
      .sort((a, b) => a.turnos - b.turnos || b.hp_pct - a.hp_pct || ms(a.enviado_em) - ms(b.enviado_em));
  }

  async espelhadoPlacar(semana: number, limite: number) {
    return this.vitorias(semana)
      .slice(0, limite)
      .map(({ log: _log, ...rest }) => clone(rest));
  }

  async espelhadoAFrente(semana: number, e: Pick<EspelhadoEntrada, "turnos" | "hp_pct" | "enviado_em">) {
    return this.vitorias(semana).filter(
      (x) => x.turnos < e.turnos || (x.turnos === e.turnos && (x.hp_pct > e.hp_pct || (x.hp_pct === e.hp_pct && ms(x.enviado_em) < ms(e.enviado_em)))),
    ).length;
  }

  // ---------------------------------------------------------------- Arena

  async arenaDefesa(usuario: string) {
    const d = this.data.arenaDefesas.get(usuario);
    return d ? clone(d) : null;
  }

  async gravarArenaDefesa(defesa: ArenaDefesa) {
    this.data.arenaDefesas.set(defesa.usuario, clone(defesa));
  }

  async arenaCandidatos(temporada: number, rating: number, exceto: string, limite: number) {
    return [...this.data.arenaDefesas.values()]
      .filter((d) => d.usuario !== exceto)
      .map((d) => ({ defesa: clone(d), rating: this.data.ratings.get(ratingKey(d.usuario, temporada, "arena"))?.rating ?? DEFAULT_RATING }))
      .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
      .slice(0, limite);
  }

  async arenaLuta(id: string) {
    const l = this.data.arenaLutas.get(id);
    return l ? clone(l) : null;
  }

  async arenaLutasAbertas(atacante: string) {
    return clone([...this.data.arenaLutas.values()].filter((l) => l.atacante === atacante && l.status === "aberta"));
  }

  async criarArenaLuta(luta: Omit<ArenaLuta, "id">) {
    const row: ArenaLuta = { ...clone(luta), id: newId() };
    this.data.arenaLutas.set(row.id, row);
    return clone(row);
  }

  async fecharArenaLuta(luta: ArenaLuta) {
    const atual = this.data.arenaLutas.get(luta.id);
    if (!atual || atual.status !== "aberta") return false;
    this.data.arenaLutas.set(luta.id, clone(luta));
    return true;
  }
}
