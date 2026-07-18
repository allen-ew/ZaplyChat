-- Fase 10 code-review fix 1 (finding #1). El chequeo `auth.role() is null`
-- de 20260709010000 autoriza a CUALQUIER caller sin JWT, no solo al cron de
-- pg_cron.
--
-- Se evaluó (y se descartó) identificar al cron con un rol dedicado
-- (`cron_runner`) vía `UPDATE cron.job SET username = ...` o
-- `cron.alter_job(..., username => ...)`: ambos requieren superusuario real,
-- y Supabase managed no se lo da a `postgres` (permission denied / must be
-- superuser). Tampoco sirve `SET ROLE` dentro del comando agendado:
-- `session_user` no cambia con SET ROLE, y dentro de una función SECURITY
-- DEFINER `current_user` siempre es el dueño de la función (postgres,
-- coincidentemente quien corre el job), nunca el invocador real -- no hay
-- forma de distinguir "es el cron" de "es cualquier otra conexión directa
-- como postgres" desde DENTRO de la función.
--
-- La barrera real ya existe a nivel de GRANT/REVOKE, no de chequeo en
-- runtime: EXECUTE está revocado de `public` (ver migración original) y
-- esta función nunca se expone como RPC de PostgREST (no hay
-- `notify pgrst, 'reload schema'` en ninguna migración de esta función) --
-- ningún `anon`/`authenticated` puede alcanzarla vía supabase.rpc(). Los
-- únicos invocadores posibles son quienes ya tienen conexión directa a
-- Postgres con privilegios (el propio pg_cron corriendo como `postgres`,
-- dueño de la función) o un grant explícito. Se elimina el chequeo
-- `auth.role() is null` sin reemplazarlo por otro proxy de identidad
-- inventado (ej. un GUC de sesión) porque cualquier rol con SQL directo
-- podría setear esa bandera él mismo -- no sería una barrera real, solo
-- documentación con forma de código.
--
-- Importante: NO se agrega un chequeo tipo `is_staff() or service_role`
-- (patrón de append_purchase_history_staff_check) porque el propio cron
-- rompería con él -- pg_cron corre sin JWT, entonces auth.role() es NULL y
-- private.is_staff() (que depende de auth.uid()) da false para su propia
-- invocación legítima. No hay ninguna condición que admita "es el cron" sin
-- admitir también "cualquier conexión directa sin JWT" (el bug original).
-- Se vuelve al diseño de la migración 20260709000000: sin chequeo interno,
-- la única barrera es REVOKE EXECUTE FROM PUBLIC + no-exposición a
-- PostgREST.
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
      mins => coalesce(
        (select clarification_timeout_minutes from public.agent_config where id = 1),
        3
      )
    );
end;
$$;
