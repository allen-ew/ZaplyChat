-- Fase 13a.1: path del objeto en Storage (bucket privado 'media') para la
-- imagen entrante de un mensaje. Nullable, sin default: solo los mensajes de
-- tipo imagen lo tienen. Guarda el PATH dentro del bucket, no una URL pública.
alter table public.messages
  add column media_url text;
