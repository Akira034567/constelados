/**
 * Armazenamento em Postgres. Não depende de driver: recebe um `Sql` mínimo (consulta com parâmetros
 * e transação), que a função Deno monta com o postgres.js sobre `SUPABASE_DB_URL`. Por que o banco
 * direto e não o supabase-js: as rotas precisam de transação (fim do duelo + dois ratings; recompensa
 * dos dois jogadores do cooperativo; escolha secreta + partida) e de `update ... where rev = $n`, e o
 * PostgREST não tem transação entre tabelas.
 *
 * Todo parâmetro tem tipo explícito (`$1::uuid`...): o Postgres converte. JSON sobe já serializado e
 * como texto (`$1::text::jsonb`): se o parâmetro fosse `jsonb`, o postgres.js serializaria de novo e
 * gravaria uma string JSON. Listas sobem como JSON e arrays descem como JSON (`to_jsonb(...)`), para
 * não depender de como o driver trata array.
 */
import type { Db, NovaPartida, NovoComando, Store } from "./store";
import type {
  ArenaDefesa,
  ArenaLuta,
  Comando,
  Conta,
  Escolha,
  EspelhadoEntrada,
  EspelhadoSemana,
  ModoRating,
  Partida,
  Perfil,
  RatingRow,
  Temporada,
} from "./types";

export type Row = Record<string, unknown>;

export interface Sql {
  query<T = Row>(text: string, params?: readonly unknown[]): Promise<T[]>;
  /** Transação (dentro de outra, vira savepoint). */
  begin<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string) => UUID.test(v);
const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));

function ts(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return new Date(String(v)).toISOString();
}
const tsOrNull = (v: unknown) => (v === null || v === undefined ? null : ts(v));
const num = (v: unknown) => Number(v);

/** Erro de unicidade do Postgres (nome em uso, código de sala repetido). */
const isUniqueViolation = (err: unknown) => typeof err === "object" && err !== null && (err as { code?: string }).code === "23505";

const PERFIL_COLS = "id, nome, avatar, titulo, to_jsonb(vitrine) as vitrine, importado_em, criado_em";
const mapPerfil = (r: Row): Perfil => ({
  id: String(r.id),
  nome: String(r.nome),
  avatar: (r.avatar as string | null) ?? null,
  titulo: (r.titulo as string | null) ?? null,
  vitrine: (r.vitrine as string[]) ?? [],
  importado_em: tsOrNull(r.importado_em),
  criado_em: ts(r.criado_em),
});

const mapConta = (r: Row): Conta => ({
  id: String(r.id),
  save: r.save as Conta["save"],
  segredo: r.segredo as Conta["segredo"],
  rev: num(r.rev),
  ultimo_lote: (r.ultimo_lote as Conta["ultimo_lote"]) ?? null,
  atualizado_em: ts(r.atualizado_em),
});

const mapTemporada = (r: Row): Temporada => ({ id: num(r.id), nome: String(r.nome), inicio: ts(r.inicio), fim: ts(r.fim) });

const mapRating = (r: Row): RatingRow => ({
  usuario: String(r.usuario),
  temporada: num(r.temporada),
  modo: r.modo as ModoRating,
  rating: num(r.rating),
  rd: num(r.rd),
  volatilidade: num(r.volatilidade),
  jogos: num(r.jogos),
  vitorias: num(r.vitorias),
  derrotas: num(r.derrotas),
  empates: num(r.empates),
  atualizado_em: ts(r.atualizado_em),
});

const PARTIDA_COLS =
  "id, modo, codigo, to_jsonb(jogadores) as jogadores, status, estado, rev, seq, prazo, relogios, vencedor, resultado, motivo, ref, telemetria, criada_em, encerrada_em, temporada";
const mapPartida = (r: Row): Partida => ({
  id: String(r.id),
  modo: r.modo as Partida["modo"],
  codigo: (r.codigo as string | null) ?? null,
  jogadores: (r.jogadores as string[]) ?? [],
  status: r.status as Partida["status"],
  estado: r.estado ?? null,
  rev: num(r.rev),
  seq: num(r.seq),
  prazo: tsOrNull(r.prazo),
  relogios: (r.relogios as Partida["relogios"]) ?? null,
  vencedor: (r.vencedor as string | null) ?? null,
  resultado: (r.resultado as Partida["resultado"]) ?? null,
  motivo: (r.motivo as string | null) ?? null,
  ref: r.ref ?? null,
  telemetria: (r.telemetria as Partida["telemetria"]) ?? null,
  criada_em: ts(r.criada_em),
  encerrada_em: tsOrNull(r.encerrada_em),
  temporada: r.temporada === null || r.temporada === undefined ? null : num(r.temporada),
});

const mapComando = (r: Row): Comando => ({
  partida: String(r.partida),
  seq: num(r.seq),
  jogador: r.jogador === null || r.jogador === undefined ? null : num(r.jogador),
  comando: r.comando,
  criado_em: ts(r.criado_em),
});

const mapEscolha = (r: Row): Escolha => ({
  partida: String(r.partida),
  jogador: num(r.jogador) as 0 | 1,
  usuario: String(r.usuario),
  escolha: r.escolha,
  criado_em: ts(r.criado_em),
});

const mapSemana = (r: Row): EspelhadoSemana => ({
  semana: num(r.semana),
  estagio: num(r.estagio),
  encontro: String(r.encontro),
  semente: String(r.semente),
  nivel: num(r.nivel),
  meta_turnos: num(r.meta_turnos),
  inicio: ts(r.inicio),
  fim: ts(r.fim),
});

const ENTRADA_COLS = "semana, usuario, venceu, turnos, hp_pct, to_jsonb(herois) as herois, tentativas, enviado_em";
const mapEntrada = (r: Row): Omit<EspelhadoEntrada, "log"> & { log?: unknown } => ({
  semana: num(r.semana),
  usuario: String(r.usuario),
  venceu: Boolean(r.venceu),
  turnos: num(r.turnos),
  hp_pct: num(r.hp_pct),
  herois: (r.herois as string[]) ?? [],
  ...(r.log !== undefined ? { log: r.log } : {}),
  tentativas: num(r.tentativas),
  enviado_em: ts(r.enviado_em),
});

const mapDefesa = (r: Row): ArenaDefesa => ({ usuario: String(r.usuario), herois: r.herois, poder: num(r.poder), atualizado_em: ts(r.atualizado_em) });

const mapLuta = (r: Row): ArenaLuta => ({
  id: String(r.id),
  atacante: String(r.atacante),
  defensor: String(r.defensor),
  semente: String(r.semente),
  status: r.status as ArenaLuta["status"],
  resultado: (r.resultado as ArenaLuta["resultado"]) ?? null,
  log: r.log ?? null,
  ataque: r.ataque,
  defesa: r.defesa,
  temporada: r.temporada === null || r.temporada === undefined ? null : num(r.temporada),
  criada_em: ts(r.criada_em),
  encerrada_em: tsOrNull(r.encerrada_em),
});

/** Lista de uuids que sobe como JSON e vira `uuid[]` no SQL. */
const UUIDS = (n: number) => `array(select (jsonb_array_elements_text($${n}::text::jsonb))::uuid)`;
const TEXTS = (n: number) => `array(select jsonb_array_elements_text($${n}::text::jsonb))`;

class PgDb implements Db {
  constructor(protected readonly sql: Sql) {}

  async config(chave: string) {
    const rows = await this.sql.query("select valor from public.config where chave = $1::text", [chave]);
    return rows[0]?.valor;
  }

  // ---------------------------------------------------------------- contas

  async conta(id: string) {
    if (!isUuid(id)) return null;
    const rows = await this.sql.query("select id, save, segredo, rev, ultimo_lote, atualizado_em from public.contas where id = $1::uuid", [id]);
    return rows[0] ? mapConta(rows[0]) : null;
  }

  async criarConta(c: Conta) {
    const rows = await this.sql.query(
      `insert into public.contas (id, save, segredo, rev, ultimo_lote, atualizado_em)
       values ($1::uuid, $2::text::jsonb, $3::text::jsonb, $4::integer, $5::text::jsonb, $6::timestamptz)
       on conflict (id) do nothing returning id`,
      [c.id, json(c.save), json(c.segredo), c.rev, json(c.ultimo_lote), c.atualizado_em],
    );
    return rows.length > 0;
  }

  async gravarConta(id: string, revEsperada: number, d: Pick<Conta, "save" | "segredo" | "ultimo_lote">, agora: string) {
    const rows = await this.sql.query(
      `update public.contas set save = $3::text::jsonb, segredo = $4::text::jsonb, ultimo_lote = $5::text::jsonb, rev = rev + 1, atualizado_em = $6::timestamptz
       where id = $1::uuid and rev = $2::integer returning rev`,
      [id, revEsperada, json(d.save), json(d.segredo), json(d.ultimo_lote), agora],
    );
    return rows.length > 0;
  }

  // ---------------------------------------------------------------- perfis

  async perfil(id: string) {
    if (!isUuid(id)) return null;
    const rows = await this.sql.query(`select ${PERFIL_COLS} from public.perfis where id = $1::uuid`, [id]);
    return rows[0] ? mapPerfil(rows[0]) : null;
  }

  async perfis(ids: readonly string[]) {
    const validos = ids.filter(isUuid);
    if (validos.length === 0) return [];
    const rows = await this.sql.query(`select ${PERFIL_COLS} from public.perfis where id = any(${UUIDS(1)})`, [json(validos)]);
    return rows.map(mapPerfil);
  }

  async perfilPorNome(nome: string) {
    const rows = await this.sql.query(`select ${PERFIL_COLS} from public.perfis where lower(nome) = lower($1::text)`, [nome]);
    return rows[0] ? mapPerfil(rows[0]) : null;
  }

  async criarPerfil(p: Perfil) {
    const rows = await this.sql.query(
      `insert into public.perfis (id, nome, avatar, titulo, vitrine, importado_em, criado_em)
       values ($1::uuid, $2::text, $3::text, $4::text, ${TEXTS(5)}, $6::timestamptz, $7::timestamptz)
       on conflict do nothing returning id`,
      [p.id, p.nome, p.avatar, p.titulo, json(p.vitrine), p.importado_em, p.criado_em],
    );
    return rows.length > 0;
  }

  async atualizarPerfil(id: string, dados: Partial<Omit<Perfil, "id" | "criado_em">>) {
    const sets: string[] = [];
    const params: unknown[] = [id];
    const add = (col: string, cast: string, v: unknown) => {
      params.push(v);
      sets.push(cast === "text[]" ? `${col} = ${TEXTS(params.length)}` : `${col} = $${params.length}::${cast}`);
    };
    if (dados.nome !== undefined) add("nome", "text", dados.nome);
    if (dados.avatar !== undefined) add("avatar", "text", dados.avatar);
    if (dados.titulo !== undefined) add("titulo", "text", dados.titulo);
    if (dados.vitrine !== undefined) add("vitrine", "text[]", json(dados.vitrine));
    if (dados.importado_em !== undefined) add("importado_em", "timestamptz", dados.importado_em);
    if (sets.length === 0) return true;
    try {
      const rows = await this.sql.query(`update public.perfis set ${sets.join(", ")} where id = $1::uuid returning id`, params);
      return rows.length > 0;
    } catch (err) {
      if (isUniqueViolation(err)) return false;
      throw err;
    }
  }

  // ---------------------------------------------------------------- temporadas e ratings

  async temporadaEm(agora: string) {
    const rows = await this.sql.query(
      "select id, nome, inicio, fim from public.temporadas where inicio <= $1::timestamptz and fim > $1::timestamptz order by id desc limit 1",
      [agora],
    );
    return rows[0] ? mapTemporada(rows[0]) : null;
  }

  async ultimaTemporada() {
    const rows = await this.sql.query("select id, nome, inicio, fim from public.temporadas order by id desc limit 1");
    return rows[0] ? mapTemporada(rows[0]) : null;
  }

  async criarTemporada(t: Temporada) {
    await this.sql.query(
      "insert into public.temporadas (id, nome, inicio, fim) values ($1::integer, $2::text, $3::timestamptz, $4::timestamptz) on conflict (id) do nothing",
      [t.id, t.nome, t.inicio, t.fim],
    );
  }

  async rating(usuario: string, temporada: number, modo: ModoRating) {
    if (!isUuid(usuario)) return null;
    const rows = await this.sql.query("select * from public.ratings where usuario = $1::uuid and temporada = $2::integer and modo = $3::text", [usuario, temporada, modo]);
    return rows[0] ? mapRating(rows[0]) : null;
  }

  async gravarRating(r: RatingRow) {
    await this.sql.query(
      `insert into public.ratings (usuario, temporada, modo, rating, rd, volatilidade, jogos, vitorias, derrotas, empates, atualizado_em)
       values ($1::uuid, $2::integer, $3::text, $4::float8, $5::float8, $6::float8, $7::integer, $8::integer, $9::integer, $10::integer, $11::timestamptz)
       on conflict (usuario, temporada, modo) do update set
         rating = excluded.rating, rd = excluded.rd, volatilidade = excluded.volatilidade, jogos = excluded.jogos,
         vitorias = excluded.vitorias, derrotas = excluded.derrotas, empates = excluded.empates, atualizado_em = excluded.atualizado_em`,
      [r.usuario, r.temporada, r.modo, r.rating, r.rd, r.volatilidade, r.jogos, r.vitorias, r.derrotas, r.empates, r.atualizado_em],
    );
  }

  async ranking(temporada: number, modo: ModoRating, limite: number) {
    const rows = await this.sql.query(
      "select * from public.ratings where temporada = $1::integer and modo = $2::text and jogos > 0 order by rating desc, usuario limit $3::integer",
      [temporada, modo, limite],
    );
    return rows.map(mapRating);
  }

  async acimaDe(temporada: number, modo: ModoRating, rating: number) {
    const rows = await this.sql.query(
      "select count(*)::integer as n from public.ratings where temporada = $1::integer and modo = $2::text and jogos > 0 and rating > $3::float8",
      [temporada, modo, rating],
    );
    return num(rows[0]?.n ?? 0);
  }

  // ---------------------------------------------------------------- fila

  async parearFila(usuario: string, modo: "duelo", rating: number, temporada: number, agora: string) {
    const rows = await this.sql.query("select public.parear_fila($1::uuid, $2::text, $3::float8, $4::integer, $5::timestamptz) as id", [
      usuario,
      modo,
      rating,
      temporada,
      agora,
    ]);
    const id = rows[0]?.id;
    return id ? String(id) : null;
  }

  async sairFila(usuario: string) {
    await this.sql.query("delete from public.fila where usuario = $1::uuid", [usuario]);
  }

  async naFila(usuario: string) {
    const rows = await this.sql.query("select entrou_em from public.fila where usuario = $1::uuid", [usuario]);
    return rows[0] ? { entrou_em: ts(rows[0].entrou_em) } : null;
  }

  // ---------------------------------------------------------------- partidas

  async partida(id: string) {
    if (!isUuid(id)) return null;
    const rows = await this.sql.query(`select ${PARTIDA_COLS} from public.partidas where id = $1::uuid`, [id]);
    return rows[0] ? mapPartida(rows[0]) : null;
  }

  async partidaPorCodigo(codigo: string) {
    const rows = await this.sql.query(`select ${PARTIDA_COLS} from public.partidas where codigo = $1::text and status <> 'fim'`, [codigo]);
    return rows[0] ? mapPartida(rows[0]) : null;
  }

  async partidaAbertaDe(usuario: string) {
    const rows = await this.sql.query(
      `select ${PARTIDA_COLS} from public.partidas where status <> 'fim' and $1::uuid = any (jogadores) order by criada_em desc limit 1`,
      [usuario],
    );
    return rows[0] ? mapPartida(rows[0]) : null;
  }

  private async inserirComandos(sql: Sql, partida: string, comandos: readonly NovoComando[]) {
    for (const c of comandos) {
      await sql.query("insert into public.partida_comandos (partida, seq, jogador, comando) values ($1::uuid, $2::integer, $3::smallint, $4::text::jsonb)", [
        partida,
        c.seq,
        c.jogador,
        json(c.comando),
      ]);
    }
  }

  async criarPartida(p: NovaPartida, comandos: readonly NovoComando[]) {
    return this.sql.begin(async (sql) => {
      const rows = await sql.query(
        `insert into public.partidas (modo, codigo, jogadores, status, estado, seq, prazo, relogios, vencedor, resultado, motivo, ref, telemetria, criada_em, encerrada_em, temporada)
         values ($1::text, $2::text, ${UUIDS(3)}, $4::text, $5::text::jsonb, $6::integer, $7::timestamptz, $8::text::jsonb, $9::uuid, $10::text, $11::text, $12::text::jsonb, $13::text::jsonb,
                 coalesce($14::timestamptz, now()), $15::timestamptz, $16::integer)
         on conflict do nothing
         returning ${PARTIDA_COLS}`,
        [
          p.modo,
          p.codigo,
          json(p.jogadores),
          p.status,
          json(p.estado),
          p.seq,
          p.prazo,
          json(p.relogios),
          p.vencedor,
          p.resultado,
          p.motivo,
          json(p.ref),
          json(p.telemetria),
          p.criada_em ?? null,
          p.encerrada_em,
          p.temporada,
        ],
      );
      if (!rows[0]) return null;
      const partida = mapPartida(rows[0]);
      await this.inserirComandos(sql, partida.id, comandos);
      return partida;
    });
  }

  async gravarPartida(p: Partida, revEsperada: number, comandos: readonly NovoComando[]) {
    return this.sql.begin(async (sql) => {
      const rows = await sql.query(
        `update public.partidas set
           jogadores = ${UUIDS(3)}, status = $4::text, estado = $5::text::jsonb, rev = rev + 1, seq = $6::integer, prazo = $7::timestamptz,
           relogios = $8::text::jsonb, vencedor = $9::uuid, resultado = $10::text, motivo = $11::text, ref = $12::text::jsonb, telemetria = $13::text::jsonb,
           encerrada_em = $14::timestamptz, temporada = $15::integer
         where id = $1::uuid and rev = $2::integer
         returning id`,
        [
          p.id,
          revEsperada,
          json(p.jogadores),
          p.status,
          json(p.estado),
          p.seq,
          p.prazo,
          json(p.relogios),
          p.vencedor,
          p.resultado,
          p.motivo,
          json(p.ref),
          json(p.telemetria),
          p.encerrada_em,
          p.temporada,
        ],
      );
      if (rows.length === 0) return false;
      await this.inserirComandos(sql, p.id, comandos);
      return true;
    });
  }

  async comandos(partida: string, desdeSeq: number) {
    if (!isUuid(partida)) return [];
    const rows = await this.sql.query(
      "select partida, seq, jogador, comando, criado_em from public.partida_comandos where partida = $1::uuid and seq > $2::integer order by seq",
      [partida, desdeSeq],
    );
    return rows.map(mapComando);
  }

  async escolhas(partida: string) {
    if (!isUuid(partida)) return [];
    const rows = await this.sql.query("select partida, jogador, usuario, escolha, criado_em from public.partida_escolhas where partida = $1::uuid order by jogador", [partida]);
    return rows.map(mapEscolha);
  }

  async gravarEscolha(e: Escolha) {
    await this.sql.query(
      `insert into public.partida_escolhas (partida, jogador, usuario, escolha, criado_em) values ($1::uuid, $2::smallint, $3::uuid, $4::text::jsonb, $5::timestamptz)
       on conflict (partida, jogador) do update set usuario = excluded.usuario, escolha = excluded.escolha, criado_em = excluded.criado_em`,
      [e.partida, e.jogador, e.usuario, json(e.escolha), e.criado_em],
    );
  }

  async raideVencido(usuario: string, semana: number, exceto: string) {
    const rows = await this.sql.query(
      `select exists (
         select 1 from public.partidas
          where modo = 'raide' and resultado = 'vitoria' and $1::uuid = any (jogadores)
            and (ref ->> 'semana')::integer = $2::integer and id <> $3::uuid
       ) as e`,
      [usuario, semana, exceto],
    );
    return Boolean(rows[0]?.e);
  }

  // ---------------------------------------------------------------- Espelhado

  async espelhadoSemana(semana: number) {
    const rows = await this.sql.query("select * from public.espelhado_semanas where semana = $1::integer", [semana]);
    return rows[0] ? mapSemana(rows[0]) : null;
  }

  async criarEspelhadoSemana(s: EspelhadoSemana) {
    await this.sql.query(
      `insert into public.espelhado_semanas (semana, estagio, encontro, semente, nivel, meta_turnos, inicio, fim)
       values ($1::integer, $2::integer, $3::text, $4::text, $5::integer, $6::integer, $7::timestamptz, $8::timestamptz)
       on conflict (semana) do nothing`,
      [s.semana, s.estagio, s.encontro, s.semente, s.nivel, s.meta_turnos, s.inicio, s.fim],
    );
  }

  async espelhadoEntrada(semana: number, usuario: string) {
    if (!isUuid(usuario)) return null;
    const rows = await this.sql.query(`select ${ENTRADA_COLS}, log from public.espelhado_entradas where semana = $1::integer and usuario = $2::uuid`, [semana, usuario]);
    return rows[0] ? (mapEntrada(rows[0]) as EspelhadoEntrada) : null;
  }

  async gravarEspelhadoEntrada(e: EspelhadoEntrada) {
    await this.sql.query(
      `insert into public.espelhado_entradas (semana, usuario, venceu, turnos, hp_pct, herois, log, tentativas, enviado_em)
       values ($1::integer, $2::uuid, $3::boolean, $4::integer, $5::float8, ${TEXTS(6)}, $7::text::jsonb, $8::integer, $9::timestamptz)
       on conflict (semana, usuario) do update set
         venceu = excluded.venceu, turnos = excluded.turnos, hp_pct = excluded.hp_pct, herois = excluded.herois,
         log = excluded.log, tentativas = excluded.tentativas, enviado_em = excluded.enviado_em`,
      [e.semana, e.usuario, e.venceu, e.turnos, e.hp_pct, json(e.herois), json(e.log), e.tentativas, e.enviado_em],
    );
  }

  async espelhadoPlacar(semana: number, limite: number) {
    const rows = await this.sql.query(
      `select ${ENTRADA_COLS} from public.espelhado_entradas where semana = $1::integer and venceu
       order by turnos, hp_pct desc, enviado_em limit $2::integer`,
      [semana, limite],
    );
    return rows.map(mapEntrada);
  }

  async espelhadoAFrente(semana: number, e: Pick<EspelhadoEntrada, "turnos" | "hp_pct" | "enviado_em">) {
    const rows = await this.sql.query(
      `select count(*)::integer as n from public.espelhado_entradas
        where semana = $1::integer and venceu
          and (turnos < $2::integer or (turnos = $2::integer and (hp_pct > $3::float8 or (hp_pct = $3::float8 and enviado_em < $4::timestamptz))))`,
      [semana, e.turnos, e.hp_pct, e.enviado_em],
    );
    return num(rows[0]?.n ?? 0);
  }

  // ---------------------------------------------------------------- Arena

  async arenaDefesa(usuario: string) {
    if (!isUuid(usuario)) return null;
    const rows = await this.sql.query("select * from public.arena_defesas where usuario = $1::uuid", [usuario]);
    return rows[0] ? mapDefesa(rows[0]) : null;
  }

  async gravarArenaDefesa(d: ArenaDefesa) {
    await this.sql.query(
      `insert into public.arena_defesas (usuario, herois, poder, atualizado_em) values ($1::uuid, $2::text::jsonb, $3::integer, $4::timestamptz)
       on conflict (usuario) do update set herois = excluded.herois, poder = excluded.poder, atualizado_em = excluded.atualizado_em`,
      [d.usuario, json(d.herois), d.poder, d.atualizado_em],
    );
  }

  async arenaCandidatos(temporada: number, rating: number, exceto: string, limite: number) {
    const rows = await this.sql.query(
      `select d.usuario, d.herois, d.poder, d.atualizado_em, coalesce(r.rating, 1500) as rating
         from public.arena_defesas d
         left join public.ratings r on r.usuario = d.usuario and r.temporada = $1::integer and r.modo = 'arena'
        where d.usuario <> $3::uuid
        order by abs(coalesce(r.rating, 1500) - $2::float8), d.atualizado_em desc
        limit $4::integer`,
      [temporada, rating, exceto, limite],
    );
    return rows.map((r) => ({ defesa: mapDefesa(r), rating: num(r.rating) }));
  }

  async arenaLuta(id: string) {
    if (!isUuid(id)) return null;
    const rows = await this.sql.query("select * from public.arena_lutas where id = $1::uuid", [id]);
    return rows[0] ? mapLuta(rows[0]) : null;
  }

  async arenaLutasAbertas(atacante: string) {
    const rows = await this.sql.query("select * from public.arena_lutas where atacante = $1::uuid and status = 'aberta' order by criada_em", [atacante]);
    return rows.map(mapLuta);
  }

  async criarArenaLuta(l: Omit<ArenaLuta, "id">) {
    const rows = await this.sql.query(
      `insert into public.arena_lutas (atacante, defensor, semente, status, resultado, log, ataque, defesa, temporada, criada_em, encerrada_em)
       values ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text::jsonb, $7::text::jsonb, $8::text::jsonb, $9::integer, $10::timestamptz, $11::timestamptz)
       returning *`,
      [l.atacante, l.defensor, l.semente, l.status, l.resultado, json(l.log), json(l.ataque), json(l.defesa), l.temporada, l.criada_em, l.encerrada_em],
    );
    return mapLuta(rows[0]!);
  }

  async fecharArenaLuta(l: ArenaLuta) {
    const rows = await this.sql.query(
      `update public.arena_lutas set status = $2::text, resultado = $3::text, log = $4::text::jsonb, encerrada_em = $5::timestamptz
        where id = $1::uuid and status = 'aberta' returning id`,
      [l.id, l.status, l.resultado, json(l.log), l.encerrada_em],
    );
    return rows.length > 0;
  }
}

export class PgStore extends PgDb implements Store {
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    return this.sql.begin((sql) => fn(new PgDb(sql)));
  }
}

export const createPgStore = (sql: Sql): Store => new PgStore(sql);
