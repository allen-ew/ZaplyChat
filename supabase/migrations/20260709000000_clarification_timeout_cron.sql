-- Fase 10 (Tier 4, fix 4.2): agent_config.clarification_timeout_minutes se
-- muestra en el dashboard pero nada lo dispara todavía — las solicitudes de
-- aclaración humana (human_clarification_requests) quedan 'pending' para
-- siempre si el staff nunca responde. Se resuelve con un job de pg_cron que
-- las marca 'timeout' pasado el umbral configurado.

create extension if not exists pg_cron;

-- SECURITY DEFINER: el job de pg_cron corre sin sesión de usuario (no hay
-- auth.uid()), así que necesita bypasear RLS para hacer el UPDATE sobre
-- human_clarification_requests. search_path = '' evita search_path
-- hijacking (requisito de seguridad de Postgres para funciones DEFINER).
-- No hace falta un chequeo de private.is_staff() acá como en otras
-- funciones DEFINER de este proyecto: esta función no la puede invocar un
-- usuario arbitrario vía RPC, solo el scheduler de pg_cron.
create or replace function public.timeout_stale_clarifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.human_clarification_requests
  set status = 'timeout'
  where status = 'pending'
    and created_at < now() - make_interval(
      mins => (select clarification_timeout_minutes from public.agent_config where id = 1)
    );
end;
$$;

-- Se revoca EXECUTE de `public` porque la función bypasea RLS: nadie debería
-- poder invocarla vía supabase.rpc() con un JWT de `authenticated`/`anon`.
-- No se otorga a ningún rol explícitamente porque el único caller legítimo
-- es el job de pg_cron.schedule de abajo, que la ejecuta con los privilegios
-- del dueño de la función (definidos por SECURITY DEFINER), no vía un
-- grant de rol de PostgREST.
revoke execute on function public.timeout_stale_clarifications() from public;

-- Corre cada minuto: un timeout medido en minutos no necesita más
-- granularidad, y las filas 'pending' ya tienen un índice parcial
-- (human_clarification_requests_pending_idx) que mantiene el UPDATE barato.
-- No se agrega `notify pgrst, 'reload schema'`: esta función solo la invoca
-- el scheduler de pg_cron, no se expone como RPC de PostgREST.
select cron.schedule(
  'timeout-stale-clarifications',
  '* * * * *',
  $$select public.timeout_stale_clarifications();$$
);
