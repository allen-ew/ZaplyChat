-- Fase 10 code-review fixes 6 y 7. Las migraciones son inmutables, así que
-- esto reemplaza (create or replace) la función en vez de editar
-- 20260709000000_clarification_timeout_cron.sql.
--
-- Fix 6: timeout_stale_clarifications() es SECURITY DEFINER pero, a
-- diferencia de append_purchase_history (ver
-- 20260706090000_append_purchase_history_staff_check.sql), no tenía el
-- chequeo interno de autorización — se agrega el mismo patrón acá.
--
-- Ojo con el invocador legítimo: el job de pg_cron corre sin sesión de
-- usuario (no hay JWT), así que ni private.is_staff() (depende de
-- auth.uid()) ni auth.role() = 'service_role' (depende de un claim JWT de
-- rol) matchean ese caller. auth.role() en ausencia total de JWT devuelve
-- NULL, no 'service_role' — por eso se agrega `or auth.role() is null` al
-- chequeo, distinto del patrón de append_purchase_history. Esto sigue
-- bloqueando cualquier invocación con un JWT de un rol no autorizado
-- (ej. 'anon' o 'authenticated' no-staff), que si trae claim de rol no
-- daría NULL.
--
-- Fix 7: si la fila de agent_config (id=1) faltara, el select interno
-- devuelve NULL y make_interval(mins => NULL) desactiva el cron
-- silenciosamente (nunca hace match en el where). Se agrega coalesce con
-- 3 minutos como default seguro.
create or replace function public.timeout_stale_clarifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.is_staff() or auth.role() = 'service_role' or auth.role() is null) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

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
