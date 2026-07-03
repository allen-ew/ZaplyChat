-- Arregla la condición de carrera en la resolución de conversación por
-- sesión: dos entregas concurrentes del webhook para el mismo contacto
-- podían crear dos conversaciones abiertas a la vez (select→insert no
-- atómico). Se agrega is_open + índice único parcial (como máximo una
-- conversación abierta por contacto) y una función que resuelve la sesión
-- de forma atómica vía UPDATE + INSERT ... ON CONFLICT.

alter table public.conversations
  add column is_open boolean not null default true;

-- Único solo entre conversaciones abiertas: preserva múltiples
-- conversaciones (sesiones) por contacto a lo largo del tiempo.
create unique index conversations_contact_open_idx
  on public.conversations (contact_id)
  where is_open;

create or replace function private.resolve_conversation(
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
  -- Cerrar la sesión abierta si expiró, liberando el índice único parcial
  -- para que la siguiente sentencia pueda abrir una nueva.
  update public.conversations
  set is_open = false
  where contact_id = p_contact_id
    and is_open
    and last_message_at <= now() - make_interval(hours => p_session_hours);

  -- Reutiliza la sesión abierta vigente (conflicto en el índice único
  -- parcial) o crea una nueva si no quedó ninguna abierta.
  insert into public.conversations (contact_id, last_message_at, is_open)
  values (p_contact_id, now(), true)
  on conflict (contact_id) where is_open
  do update set last_message_at = now()
  returning id into v_id;

  return v_id;
end;
$$;
