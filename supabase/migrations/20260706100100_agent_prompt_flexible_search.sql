-- Agrega al system prompt del agente la instrucción de reintentar la búsqueda
-- con la raíz de la palabra cuando check_catalog no devuelve resultados
-- exactos (complementa la búsqueda unaccent de search_catalog).
--
-- Se hace APPEND (no overwrite) para preservar cualquier personalización que el
-- staff haya hecho del prompt desde el dashboard, y se guarda por idempotencia
-- (guard en el WHERE) para no duplicar la instrucción si la migración corre más
-- de una vez.
update public.agent_config
set system_prompt = system_prompt || E'\n\n' ||
      'Si check_catalog no devuelve resultados con el término exacto, intentá ' ||
      'con la raíz de la palabra o un término más general. Por ejemplo, si ' ||
      '"vitaminas" no encuentra nada, intentá "vitamina".',
    updated_at = now()
where id = 1
  and system_prompt not like '%la raíz de la palabra o un término más general%';
