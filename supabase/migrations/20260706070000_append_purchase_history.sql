-- Corrige una condición de carrera en el historial de compras: close_sale
-- (lib/agent/tools.ts) hacía SELECT purchase_history -> push en JS -> UPDATE,
-- así que dos pedidos concurrentes del mismo contacto podían pisarse entre
-- sí (el segundo UPDATE sobreescribía el array leído antes de que el primero
-- terminara, perdiendo esa entrada). Se reemplaza por un único UPDATE atómico
-- que concatena la entrada directamente en la DB con el operador jsonb `||`.
--
-- Se expone en `public` (no `private`) por el mismo motivo que
-- resolve_conversation (ver 20260702052526_resolve_conversation_to_public_schema.sql):
-- PostgREST/supabase.rpc() solo ve funciones del schema expuesto. El EXECUTE
-- se otorga a `authenticated` y `service_role` porque close_sale corre tanto
-- desde el webhook (admin client) como desde el resume del dashboard (cliente
-- de sesión del staff — ver lib/agent/run-turn.ts).

create or replace function public.append_purchase_history(
  p_contact_id uuid,
  p_entry jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.contacts
  set purchase_history = coalesce(purchase_history, '[]'::jsonb) || jsonb_build_array(p_entry)
  where id = p_contact_id;
end;
$$;

revoke execute on function public.append_purchase_history(uuid, jsonb) from public;
grant execute on function public.append_purchase_history(uuid, jsonb) to authenticated, service_role;

-- Fuerza a PostgREST a refrescar su cache de schema para que la nueva
-- función quede disponible sin esperar al próximo reload automático.
notify pgrst, 'reload schema';
