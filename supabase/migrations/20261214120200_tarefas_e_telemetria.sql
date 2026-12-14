-- Tarefa agendada que encerra partida abandonada, e as views de telemetria do equilíbrio.

-- ------------------------------------------------------------------ partida abandonada (pg_cron)

-- Os prazos são conferidos a cada chamada da função `api` (tempo estourado passa a vez; três seguidos
-- ou 60 s sem conexão na vez é derrota, e o oponente reivindica). Esta tarefa só recolhe o que
-- ninguém mais tocou: partida com o prazo vencido há mais de 5 minutos (os dois sumiram) é cancelada,
-- sem mexer no rating, e o canal recebe o `fim`. Também limpa a fila de quem parou de chamar.
create or replace function public.encerrar_abandonadas(p_agora timestamptz default now())
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_fechadas integer;
begin
  delete from fila where visto_em < p_agora - interval '2 minutes';

  with fechadas as (
    update partidas p
       set status = 'fim',
           resultado = 'cancelada',
           motivo = 'abandono',
           encerrada_em = p_agora,
           prazo = null,
           rev = p.rev + 1,
           seq = p.seq + 1
     where p.status <> 'fim'
       and p.prazo is not null
       and p.prazo < p_agora - interval '5 minutes'
    returning p.id, p.seq
  )
  insert into partida_comandos (partida, seq, jogador, comando, criado_em)
  select id, seq, null, jsonb_build_object('t', 'fim', 'resultado', 'cancelada', 'motivo', 'abandono'), p_agora
    from fechadas;
  get diagnostics v_fechadas = row_count;
  return v_fechadas;
end
$$;

revoke execute on function public.encerrar_abandonadas(timestamptz) from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;

-- A cada minuto. `cron.schedule` com nome substitui a tarefa de mesmo nome (reaplicar não duplica).
select cron.schedule('constelados-encerrar-abandonadas', '* * * * *', 'select public.encerrar_abandonadas()');

-- ------------------------------------------------------------------ telemetria do PvP

-- Escolha e vitória por herói, nos duelos encerrados (ranqueado e amistoso, separados).
-- `telemetria`: `{ esquadroes: [[heroi...], [heroi...]], primeiro: 0|1, vencedor: 0|1|null }`.
create view public.pvp_herois with (security_invoker = true) as
select
  p.modo,
  h.heroi,
  count(*)::integer as escolhas,
  (count(*) filter (where (p.telemetria ->> 'vencedor')::integer = t.idx - 1))::integer as vitorias,
  (count(*) filter (where p.resultado = 'empate'))::integer as empates,
  round(100.0 * count(*) filter (where (p.telemetria ->> 'vencedor')::integer = t.idx - 1) / count(*), 1) as taxa_vitoria
from public.partidas p
cross join lateral jsonb_array_elements(p.telemetria -> 'esquadroes') with ordinality as t (esquadrao, idx)
cross join lateral jsonb_array_elements_text(t.esquadrao) as h (heroi)
where p.modo in ('duelo', 'amistoso')
  and p.status = 'fim'
  and p.resultado in ('vitoria', 'empate')
  and p.telemetria is not null
group by p.modo, h.heroi;

-- Vitória de quem começa (o +1 de carga na ultimate de quem joga em segundo compensa?).
create view public.pvp_primeiro with (security_invoker = true) as
select
  p.modo,
  count(*)::integer as partidas,
  (count(*) filter (where (p.telemetria ->> 'vencedor')::integer = (p.telemetria ->> 'primeiro')::integer))::integer as vitorias_de_quem_comeca,
  (count(*) filter (where p.resultado = 'empate'))::integer as empates,
  round(
    100.0 * count(*) filter (where (p.telemetria ->> 'vencedor')::integer = (p.telemetria ->> 'primeiro')::integer) / count(*),
    1
  ) as taxa_de_quem_comeca
from public.partidas p
where p.modo in ('duelo', 'amistoso')
  and p.status = 'fim'
  and p.resultado in ('vitoria', 'empate')
  and p.telemetria is not null
group by p.modo;

-- Para o dono (painel/SQL), não para o app.
revoke all on public.pvp_herois, public.pvp_primeiro from anon, authenticated;
