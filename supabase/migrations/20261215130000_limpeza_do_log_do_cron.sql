-- Limpeza diária do log do pg_cron.
--
-- O pg_cron grava uma linha em `cron.job_run_details` a cada execução. Com
-- `constelados-encerrar-abandonadas` rodando a cada minuto, são ~1.440 linhas por dia, que comem os
-- 500 MB do banco do plano grátis. Esta tarefa apaga o que tem mais de 7 dias, todo dia às 12:00 UTC
-- (09:00 em Brasília).
--
-- Nasceu pelo botão "Enable cleanup" do painel (Integrations > Cron), em 14/12/2026, e veio para cá
-- com o mesmo nome, horário e comando: assim um projeto recriado pelas migrations já nasce com ela.
-- `cron.schedule` com nome substitui a tarefa de mesmo nome, então aplicar em cima da do painel não
-- duplica.
select cron.schedule(
  'delete-job-run-details',
  '0 12 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';$$
);
