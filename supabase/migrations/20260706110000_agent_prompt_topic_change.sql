-- Agrega al system prompt del agente la instrucción de responder siempre al
-- mensaje marcado [CONSULTA ACTUAL] (Fase 6.2, lib/agent/index.ts
-- toModelMessages) en vez de quedarse pegado al tema del mensaje anterior.
--
-- Mismo patrón APPEND idempotente que las migraciones de prompt anteriores
-- (20260706100100_agent_prompt_flexible_search.sql): preserva cualquier
-- personalización que el staff haya hecho desde el dashboard y no duplica la
-- instrucción si la migración corre más de una vez.
update public.agent_config
set system_prompt = system_prompt || E'\n\n' ||
      'Responde siempre al mensaje marcado como [CONSULTA ACTUAL]. Cada ' ||
      'consulta puede ser sobre un tema distinto al anterior — usa ' ||
      'check_catalog con el término exacto del mensaje actual.',
    updated_at = now()
where id = 1
  and system_prompt not like '%CONSULTA ACTUAL%';
