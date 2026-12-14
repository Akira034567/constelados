-- Constelados: multijogador. Tabelas, acesso e tempo real (ver docs/MULTIJOGADOR.md, "Servidor").
--
-- Regra de acesso: o app NÃO escreve em tabela nenhuma. Toda escrita passa pela função `api`, que se
-- conecta como `postgres` (dona das tabelas, fora do RLS). Os papéis do app (`anon` e
-- `authenticated`) perdem todo privilégio e só ganham SELECT onde o desenho diz:
--   - leitura pública: perfis, ratings, espelhado_semanas, espelhado_entradas (sem o `log`);
--   - leitura dos participantes, em tempo real: partidas e partida_comandos.
-- O resto (contas com o segredo do gacha, fila, escolhas secretas, arena, config, temporadas) não
-- tem leitura nenhuma pelo app.

-- ------------------------------------------------------------------ config

create table public.config (
  chave text primary key,
  valor jsonb not null
);

insert into public.config (chave, valor) values
  -- Subir o save do aparelho na primeira abertura da conta online (uma vez por conta).
  ('permitir_importacao', 'true'::jsonb);

-- ------------------------------------------------------------------ perfis

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 3 and 20),
  -- Herói (HeroId) que a conta tem.
  avatar text,
  titulo text check (titulo is null or char_length(titulo) <= 32),
  -- Até 4 heróis da conta, na ordem.
  vitrine text[] not null default '{}' check (cardinality(vitrine) <= 4),
  importado_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Nome único sem diferença de maiúscula.
create unique index perfis_nome_unico on public.perfis (lower(nome));

-- ------------------------------------------------------------------ contas

create table public.contas (
  id uuid primary key references auth.users (id) on delete cascade,
  -- O save que o app recebe: `gacha.rng` vai zerado.
  save jsonb not null,
  -- O que só o servidor vê: `{ gachaRng }`.
  segredo jsonb not null,
  -- Concorrência: toda escrita confere a rev lida (`where rev = $esperada`).
  rev integer not null default 1,
  -- Último lote de ações aplicado: `{ base, hash, resultados }`. Repetir o mesmo lote (resposta que
  -- se perdeu na rede) devolve o mesmo resultado em vez de aplicar duas vezes.
  ultimo_lote jsonb,
  atualizado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ temporadas e ratings

create table public.temporadas (
  id integer primary key,
  nome text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  check (fim > inicio)
);

-- Temporada 1: segunda, 14/12/2026, 0h de Brasília, por 8 semanas. As seguintes o servidor cria
-- sozinho, encostadas na anterior, quando a data passa do fim.
insert into public.temporadas (id, nome, inicio, fim) values
  (1, 'Temporada 1', '2026-12-14T03:00:00Z', '2026-12-14T03:00:00Z'::timestamptz + interval '8 weeks');

create table public.ratings (
  usuario uuid not null references auth.users (id) on delete cascade,
  temporada integer not null references public.temporadas (id),
  modo text not null check (modo in ('duelo', 'arena')),
  rating double precision not null default 1500,
  rd double precision not null default 350,
  volatilidade double precision not null default 0.06,
  jogos integer not null default 0,
  vitorias integer not null default 0,
  derrotas integer not null default 0,
  empates integer not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (usuario, temporada, modo)
);

create index ratings_ranking on public.ratings (temporada, modo, rating desc);

-- ------------------------------------------------------------------ partidas (duelo e cooperativo)

create table public.partidas (
  id uuid primary key default gen_random_uuid(),
  modo text not null check (modo in ('duelo', 'amistoso', 'expedicao', 'raide')),
  -- Sala por código (amistoso e cooperativo).
  codigo text,
  -- Na ordem dos times/jogadores (índice 0 e 1). Sala aberta tem só o anfitrião.
  jogadores uuid[] not null check (cardinality(jogadores) between 1 and 2),
  status text not null default 'escolha' check (status in ('escolha', 'jogando', 'fim')),
  -- Estado do motor (só existe depois da escolha: as escolhas secretas ficam em partida_escolhas).
  estado jsonb,
  rev integer not null default 1,
  -- Último `seq` gravado em partida_comandos.
  seq integer not null default 0,
  -- Quando a vez (ou a escolha, ou a sala) vence.
  prazo timestamptz,
  -- `{ vez, desde, reserva: [ms, ms], estouros: [n, n], visto: [iso, iso] }`.
  relogios jsonb,
  -- Quem venceu (duelo); nulo no empate, no cooperativo e na partida cancelada.
  vencedor uuid references auth.users (id) on delete set null,
  resultado text check (resultado in ('vitoria', 'empate', 'derrota', 'cancelada')),
  motivo text,
  -- Cooperativo: o estágio/Nebulosa da Expedição ou a semana do Raide.
  ref jsonb,
  -- Equilíbrio: `{ esquadroes: [[heroi...], [heroi...]], primeiro, vencedor }` (índices de time).
  telemetria jsonb,
  criada_em timestamptz not null default now(),
  encerrada_em timestamptz,
  temporada integer references public.temporadas (id)
);

create unique index partidas_codigo_aberto on public.partidas (codigo) where status <> 'fim' and codigo is not null;
create index partidas_jogadores on public.partidas using gin (jogadores);
create index partidas_abertas on public.partidas (prazo) where status <> 'fim';

-- Escolha secreta dos heróis e da formação: o app nunca lê (a do outro só aparece no `inicio`).
create table public.partida_escolhas (
  partida uuid not null references public.partidas (id) on delete cascade,
  jogador smallint not null check (jogador in (0, 1)),
  usuario uuid not null references auth.users (id) on delete cascade,
  escolha jsonb not null,
  criado_em timestamptz not null default now(),
  primary key (partida, jogador)
);

-- O canal da partida: o app recebe cada linha em tempo real e aplica o comando no próprio motor.
-- `jogador` nulo: evento do servidor (entrou, início, tempo estourado, fim).
create table public.partida_comandos (
  partida uuid not null references public.partidas (id) on delete cascade,
  seq integer not null,
  jogador smallint,
  comando jsonb not null,
  criado_em timestamptz not null default now(),
  primary key (partida, seq)
);

-- ------------------------------------------------------------------ fila do ranqueado

create table public.fila (
  usuario uuid primary key references auth.users (id) on delete cascade,
  modo text not null default 'duelo' check (modo in ('duelo')),
  rating double precision not null,
  entrou_em timestamptz not null default now(),
  -- O app repete `duelo.fila` enquanto espera; quem some sai da fila.
  visto_em timestamptz not null default now()
);

create index fila_modo on public.fila (modo, rating);

-- ------------------------------------------------------------------ Desafio Espelhado

create table public.espelhado_semanas (
  semana integer primary key,
  -- Estágio da Carta Celeste que dá o encontro, o nível e o reforço.
  estagio integer not null,
  encontro text not null,
  semente text not null,
  nivel integer not null,
  meta_turnos integer not null,
  inicio timestamptz not null,
  fim timestamptz not null
);

create table public.espelhado_entradas (
  semana integer not null references public.espelhado_semanas (semana),
  usuario uuid not null references auth.users (id) on delete cascade,
  venceu boolean not null,
  turnos integer not null,
  hp_pct double precision not null,
  herois text[] not null,
  -- Os comandos da melhor tentativa (o servidor refez a luta com eles). Não é público.
  log jsonb not null,
  tentativas integer not null default 1,
  enviado_em timestamptz not null default now(),
  primary key (semana, usuario)
);

create index espelhado_placar on public.espelhado_entradas (semana, venceu desc, turnos, hp_pct desc, enviado_em);

-- ------------------------------------------------------------------ Arena

create table public.arena_defesas (
  usuario uuid primary key references auth.users (id) on delete cascade,
  -- Instantâneo dos heróis (nível, Despertares, Ascensão) e da formação.
  herois jsonb not null,
  -- Soma das Magnitudes, para mostrar.
  poder integer not null default 0,
  atualizado_em timestamptz not null default now()
);

create table public.arena_lutas (
  id uuid primary key default gen_random_uuid(),
  atacante uuid not null references auth.users (id) on delete cascade,
  defensor uuid not null references auth.users (id) on delete cascade,
  semente text not null,
  status text not null default 'aberta' check (status in ('aberta', 'fim')),
  -- Do ponto de vista do atacante.
  resultado text check (resultado in ('vitoria', 'derrota', 'empate')),
  log jsonb,
  -- Os dois lados como estavam ao abrir a luta (a defesa pode mudar depois).
  ataque jsonb not null,
  defesa jsonb not null,
  temporada integer references public.temporadas (id),
  criada_em timestamptz not null default now(),
  encerrada_em timestamptz
);

create index arena_lutas_atacante on public.arena_lutas (atacante, criada_em desc);

-- ------------------------------------------------------------------ acesso

alter table public.config enable row level security;
alter table public.perfis enable row level security;
alter table public.contas enable row level security;
alter table public.temporadas enable row level security;
alter table public.ratings enable row level security;
alter table public.partidas enable row level security;
alter table public.partida_escolhas enable row level security;
alter table public.partida_comandos enable row level security;
alter table public.fila enable row level security;
alter table public.espelhado_semanas enable row level security;
alter table public.espelhado_entradas enable row level security;
alter table public.arena_defesas enable row level security;
alter table public.arena_lutas enable row level security;

-- O Supabase dá todos os privilégios aos papéis do app por padrão: tira tudo, e devolve só leitura.
revoke all on
  public.config, public.perfis, public.contas, public.temporadas, public.ratings, public.partidas,
  public.partida_escolhas, public.partida_comandos, public.fila, public.espelhado_semanas,
  public.espelhado_entradas, public.arena_defesas, public.arena_lutas
from anon, authenticated;

-- Leitura pública.
grant select on public.perfis, public.ratings, public.espelhado_semanas to anon, authenticated;
create policy "perfis: leitura publica" on public.perfis for select to anon, authenticated using (true);
create policy "ratings: leitura publica" on public.ratings for select to anon, authenticated using (true);
create policy "espelhado_semanas: leitura publica" on public.espelhado_semanas for select to anon, authenticated using (true);

-- O placar do Espelhado é público, o `log` não (privilégio por coluna).
grant select (semana, usuario, venceu, turnos, hp_pct, herois, tentativas, enviado_em) on public.espelhado_entradas to anon, authenticated;
create policy "espelhado_entradas: placar publico" on public.espelhado_entradas for select to anon, authenticated using (true);

-- Partidas e comandos: só os participantes (inclusive pelo tempo real, que aplica o RLS a cada linha).
grant select on public.partidas, public.partida_comandos to authenticated;
create policy "partidas: participantes" on public.partidas for select to authenticated
  using ((select auth.uid()) = any (jogadores));
create policy "partida_comandos: participantes" on public.partida_comandos for select to authenticated
  using (exists (select 1 from public.partidas p where p.id = partida and (select auth.uid()) = any (p.jogadores)));

-- Tempo real: o app assina INSERT em partida_comandos (o canal) e em partidas (pareamento da fila).
alter publication supabase_realtime add table public.partidas, public.partida_comandos;
