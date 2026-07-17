-- Fase 6 fix: sin esto, dos tool calls concurrentes de
-- request_human_clarification para la misma conversación (el AI SDK ejecuta
-- las tool calls de un mismo step en paralelo) podían crear dos filas
-- 'pending' — mismo patrón que conversations_contact_open_idx.

create unique index human_clarification_requests_pending_idx
  on public.human_clarification_requests (conversation_id)
  where status = 'pending';
