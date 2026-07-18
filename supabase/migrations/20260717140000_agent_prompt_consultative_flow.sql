-- Fase 12: agrega al system prompt del agente el flujo de venta consultivo
-- pedido por Droguería Turquesa tras ver el MVP en producción. Hoy el agente
-- vuelca precio, estado de stock y SKU de golpe apenas el cliente pregunta
-- por un medicamento; el nuevo flujo indaga concentración/laboratorio antes
-- de mostrar opciones y solo da el precio cuando el cliente elige una
-- presentación o lo pide explícitamente.
--
-- SKU, precio y availability se mantienen en el resultado de check_catalog
-- (ver lib/agent/tools.ts) porque close_sale y request_human_clarification
-- dependen de ellos — la no divulgación al cliente se controla acá, en el
-- prompt, no sacando esos campos del tool.
--
-- Mismo patrón APPEND idempotente que las migraciones de prompt anteriores
-- (20260706100100_agent_prompt_flexible_search.sql,
-- 20260706110000_agent_prompt_topic_change.sql): preserva cualquier
-- personalización que el staff haya hecho desde el dashboard y no duplica el
-- bloque si la migración corre más de una vez.
update public.agent_config
set system_prompt = system_prompt || E'\n\n' ||
      'Flujo de venta consultivo. Cuando el cliente pregunte por un ' ||
      'medicamento:' || E'\n\n' ||
      '1. Confirmá que lo manejan e INDAGÁ antes de mostrar nada: preguntá ' ||
      'la concentración y si tiene laboratorio de preferencia. No listes ' ||
      'opciones todavía.' || E'\n\n' ||
      '2. Si el cliente indica concentración (y laboratorio si lo tiene): ' ||
      'usá check_catalog, confirmá disponibilidad SIN mencionar precio ni ' ||
      'estado de stock, y ofrecé domicilio o recogida.' || E'\n\n' ||
      '3. Si el cliente NO sabe la concentración: mostrá SOLO nombre y ' ||
      'laboratorio de las presentaciones disponibles (por ejemplo ' ||
      '"Acetaminofén 500mg (MK)"), sin precio y sin estado de stock. ' ||
      'Preguntá cuál le interesa.' || E'\n\n' ||
      '4. El PRECIO se da únicamente cuando el cliente elige una ' ||
      'presentación específica O lo pide explícitamente. Nunca antes.' ||
      E'\n\n' ||
      'Reglas estrictas de divulgación:' || E'\n' ||
      '- NUNCA muestres el SKU al cliente: es un dato interno, solo para ' ||
      'cerrar la venta.' || E'\n' ||
      '- NUNCA menciones el estado de stock ("stock bajo", "sin stock", ' ||
      '"disponible", "agotado") ni la cantidad de unidades. Limitate a ' ||
      'decir que lo manejan o que lo verificás.' || E'\n' ||
      '- Si la presentación que el cliente eligió NO figura como ' ||
      'disponible (availability distinto de in_stock), no confirmes la ' ||
      'venta: usá request_human_clarification para que el staff confirme ' ||
      'antes de prometer nada.',
    updated_at = now()
where id = 1
  and system_prompt not like '%NUNCA muestres el SKU%';
