-- Fila do ranqueado com pareamento atômico (ver docs/MULTIJOGADOR.md, "Rotas", `duelo.fila`).
--
-- O app repete `duelo.fila` enquanto espera (a cada ~3 s); cada chamada roda `parear_fila`, que põe
-- (ou mantém) o jogador na fila e tenta achar um oponente dentro da janela de rating. A janela alarga
-- com a espera; vale a maior das duas (a de quem chama e a de quem espera), então quem espera há mais
-- tempo puxa os outros para si. `for update skip locked`: duas chamadas simultâneas nunca pegam o
-- mesmo oponente, e nenhuma fica esperando a outra.

-- Janela de rating (pontos) para quem espera há `p_espera_s` segundos: 100 na hora, +5 por segundo,
-- até 400 (aos 60 s). A mesma fórmula está em src/server/fila.ts (`janelaFila`).
create or replace function public.janela_fila(p_espera_s double precision)
returns double precision
language sql
immutable
as $$ select least(400, 100 + 5 * greatest(0, p_espera_s)) $$;

-- Devolve a partida (nova ou a que alguém já abriu com ele) ou nulo, se ainda espera.
create or replace function public.parear_fila(
  p_usuario uuid,
  p_modo text,
  p_rating double precision,
  p_temporada integer,
  p_agora timestamptz default now()
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_entrou timestamptz;
  v_janela double precision;
  v_outro uuid;
  v_partida uuid;
  v_jogadores uuid[];
begin
  -- Entra na fila (ou renova a presença). O upsert trava a própria linha até o fim da transação.
  insert into fila as f (usuario, modo, rating, entrou_em, visto_em)
  values (p_usuario, p_modo, p_rating, p_agora, p_agora)
  on conflict (usuario) do update
    set modo = excluded.modo, rating = excluded.rating, visto_em = excluded.visto_em
  returning f.entrou_em into v_entrou;

  -- Outra chamada já o pareou (e a transação dela acabou enquanto esta esperava a trava da linha):
  -- sai da fila e devolve a partida.
  select p.id into v_partida
    from partidas p
   where p.modo = p_modo and p.status <> 'fim' and p_usuario = any (p.jogadores)
   order by p.criada_em desc
   limit 1;
  if v_partida is not null then
    delete from fila where usuario = p_usuario;
    return v_partida;
  end if;

  v_janela := janela_fila(extract(epoch from (p_agora - v_entrou)));

  select f.usuario into v_outro
    from fila f
   where f.modo = p_modo
     and f.usuario <> p_usuario
     and f.visto_em > p_agora - interval '20 seconds'
     and abs(f.rating - p_rating) <= greatest(v_janela, janela_fila(extract(epoch from (p_agora - f.entrou_em))))
   order by abs(f.rating - p_rating), f.entrou_em
   limit 1
   for update skip locked;

  if v_outro is null then
    return null;
  end if;

  delete from fila where usuario in (p_usuario, v_outro);
  -- Os lados (time 0 e 1) saem no sorteio; quem começa é outro sorteio, no início do duelo.
  v_jogadores := case when random() < 0.5 then array[p_usuario, v_outro] else array[v_outro, p_usuario] end;
  -- 90 s para a escolha secreta (ESCOLHA_MS em src/server/duelo.ts).
  insert into partidas (modo, jogadores, status, seq, prazo, temporada, criada_em)
  values (p_modo, v_jogadores, 'escolha', 1, p_agora + interval '90 seconds', p_temporada, p_agora)
  returning id into v_partida;
  insert into partida_comandos (partida, seq, jogador, comando, criado_em)
  values (v_partida, 1, null, jsonb_build_object('t', 'pareado', 'jogadores', to_jsonb(v_jogadores)), p_agora);
  return v_partida;
end
$$;

-- Só a função `api` (papel postgres) chama: o app não tem como entrar na fila por outra pessoa.
revoke execute on function public.janela_fila(double precision) from public, anon, authenticated;
revoke execute on function public.parear_fila(uuid, text, double precision, integer, timestamptz) from public, anon, authenticated;
