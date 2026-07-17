-- Fase 8: /conversaciones necesita (a) Realtime en messages/conversations para
-- refrescar la bandeja y el detalle en vivo, y (b) una vista que arme el
-- listado (contacto + último mensaje) sin repetir ese join en cada query.
--
-- conversations.is_open fue agregada en 20260702041719_conversation_session_upsert.sql
-- y marca la sesión activa por contacto (resolve_conversation cierra la anterior
-- al abrir una nueva). La bandeja de /conversaciones muestra la sesión abierta
-- por contacto, más cualquier conversación en atención manual (bot_active=false)
-- aunque su sesión ya se haya cerrado por timeout — el staff necesita seguir
-- viéndola hasta que reactive el bot.

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversations;

create view public.conversation_list_items
with (security_invoker = true) as
select
  c.id,
  c.bot_active,
  c.last_message_at,
  ct.full_name,
  ct.wa_phone,
  lm.content as last_message_content,
  lm.direction as last_message_direction
from public.conversations c
join public.contacts ct on ct.id = c.contact_id
left join lateral (
  select content, direction
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
where c.is_open = true or c.bot_active = false
order by c.last_message_at desc;
