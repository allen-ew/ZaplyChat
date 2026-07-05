-- Fase 6: el dashboard escucha INSERT en human_clarification_requests para
-- notificar al staff en tiempo real (sonido + Notification API). La tabla,
-- RLS e índice ya existen desde la Fase 1 — solo falta sumarla a la
-- publicación de Realtime.

alter publication supabase_realtime add table public.human_clarification_requests;
