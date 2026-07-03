-- resolve_conversation vivía en el schema `private`, pero PostgREST solo
-- expone funciones del schema `public` (u otros listados explícitamente en
-- "Exposed schemas"), así que supabase.rpc() nunca la encontraba:
-- "Could not find the function public.resolve_conversation(...) in the
-- schema cache". Se recrea en `public`, pero se restringe el EXECUTE solo
-- a service_role (el webhook es el único llamador) para no exponerla a
-- anon/authenticated vía la API.

drop function if exists private.resolve_conversation(uuid, integer);

create or replace function public.resolve_conversation(
  p_contact_id uuid,
  p_session_hours integer default 8
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.conversations
  set is_open = false
  where contact_id = p_contact_id
    and is_open
    and last_message_at <= now() - make_interval(hours => p_session_hours);

  insert into public.conversations (contact_id, last_message_at, is_open)
  values (p_contact_id, now(), true)
  on conflict (contact_id) where is_open
  do update set last_message_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.resolve_conversation(uuid, integer) from public;
grant execute on function public.resolve_conversation(uuid, integer) to service_role;

-- Fuerza a PostgREST a refrescar su cache de schema para que la nueva
-- función quede disponible sin esperar al próximo reload automático.
notify pgrst, 'reload schema';
