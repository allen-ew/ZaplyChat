-- Fase 7: el dashboard escucha INSERT en orders para notificar al staff en
-- tiempo real (sonido distinto al de clarificaciones + Notification API).
-- La tabla, RLS e índices ya existen desde la Fase 1 — solo falta sumarla a
-- la publicación de Realtime.

alter publication supabase_realtime add table public.orders;
