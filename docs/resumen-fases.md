# Resumen de fases — ZaplyChat

> Generado a partir del historial real de commits en `SP_30062026` (fases 1-9) y
> `SP_08072026` (fase 10). Cada sección corresponde a un commit de fase.

---

## Fase 1 — Bootstrap Next.js 16 + Supabase Auth

**Commit:** `7bc1d7d` — Phase-01: Se completo la fase 1: Bootstrap next.js 16, supabase auth y migraciones.

### Qué se implementó
- Proyecto Next.js 16 (App Router, TypeScript strict) con TailwindCSS v4.
- Autenticación con Supabase (`login`, `logout`, middleware de sesión).
- Esquema inicial de base de datos: 10 tablas con RLS habilitado desde el día uno.
- `CLAUDE.md` con las reglas de seguridad y alcance del proyecto.

### Archivos principales
- `app/(auth)/login/page.tsx`, `app/(auth)/login/actions.ts`, `app/(auth)/logout/route.ts`
- `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/middleware.ts`
- `supabase/migrations/20260630234143_init_schema.sql`
- `supabase/migrations/20260630234248_rls_and_auth.sql`
- `docs/prompt-implementacion.md` (plan completo de 10 fases)

### Decisiones técnicas relevantes
- RLS habilitado sin excepción en todas las tablas desde la migración inicial.
- Modelo single-tenant, single-sede: sin `organization_id` ni `branch_id`.
- `NEXT_PUBLIC_` reservado únicamente para `SUPABASE_URL` y `SUPABASE_ANON_KEY`.

### Findings de code-review corregidos
- No aplica (commit de bootstrap, sin ciclo de code-review previo documentado).

### Findings diferidos
- Ninguno registrado para esta fase.

---

## Fase 2 — Shell dashboard + sidebar + protección de rutas

**Commit:** `49e61e9` — Phase-02: shell dashboard + sidebar + proteccion de rutas (se hizo code review y se corrigio los errores)

### Qué se implementó
- Layout general del panel (`app/(app)/layout.tsx`) con sidebar de navegación.
- Rutas placeholder para las secciones del dashboard: catálogo, clientes, configuración,
  conversaciones, pedidos, integraciones.
- Protección de rutas reforzada en el middleware de Supabase.

### Archivos principales
- `app/(app)/layout.tsx`, `app/(app)/_components/sidebar.tsx`, `app/(app)/_components/nav-items.ts`
- `lib/supabase/middleware.ts` (endurecido)
- `app/page.tsx` (redirect simplificado)

### Decisiones técnicas relevantes
- Layout de grupo de rutas `(app)` separado de `(auth)` para aplicar protección de forma centralizada.

### Findings de code-review corregidos
- 3 fixes de seguridad en el middleware de protección de rutas (según
  `docs/estado-proyecto-zaplychat-v2.md`; el detalle línea a línea no quedó
  documentado en el mensaje de commit).

### Findings diferidos
- Ninguno registrado para esta fase.

---

## Fase 3 — Webhook de WhatsApp + cifrado AES-256-GCM + integraciones

**Commit:** `2df1482` — fase 3: webhook whatsapp + cifrado AES-256-GCM + form integraciones

### Qué se implementó
- Webhook de WhatsApp Cloud API: verificación GET + recepción POST con validación de
  firma HMAC-SHA256, respuesta 200 inmediata y procesamiento en background (`after()`).
- Cifrado AES-256-GCM para credenciales de WhatsApp (`access_token`, `app_secret`).
- Formulario de integraciones en el dashboard para cargar/rotar credenciales.
- Función `resolve_conversation` (RPC) para manejar sesiones de conversación de 8 horas.

### Archivos principales
- `app/api/webhooks/whatsapp/route.ts`
- `lib/crypto.ts` (encrypt/decrypt AES-256-GCM)
- `lib/supabase/admin.ts` (cliente con `service_role_key`, solo para el webhook)
- `lib/whatsapp/config.ts`
- `app/(app)/integraciones/page.tsx`, `app/(app)/integraciones/actions.ts`,
  `app/(app)/integraciones/_components/integraciones-form.tsx`
- `supabase/migrations/20260702041719_conversation_session_upsert.sql`
- `supabase/migrations/20260702050930_grant_schema_privileges.sql`
- `supabase/migrations/20260702052526_resolve_conversation_to_public_schema.sql`

### Decisiones técnicas relevantes
- `service_role_key` restringida exclusivamente al webhook (sin sesión de usuario, no
  hay forma de que RLS normal aplique ahí).
- Tokens de terceros nunca en texto plano — cifrado en BD, descifrado solo al usarlos.
- Ventana de sesión de conversación de 8 horas resuelta vía función SQL dedicada
  (`resolve_conversation`), ejecutable solo por `service_role`.

### Findings de code-review corregidos
- No documentado explícitamente en el mensaje de commit ni en el estado del proyecto.

### Findings diferidos
- Ninguno registrado para esta fase.

---

## Fase 4 — Carga de catálogo Excel + vista de productos

**Commit:** `15ae706` — Fase 4: Carga de catalogo Excel + vista productos + historial de importacion

### Qué se implementó
- Carga de catálogo desde archivo Excel (parseo + upsert a `catalog_items`).
- Vista de productos en `/catalogo` con badge de stock bajo según configuración de alertas.
- Historial de importaciones (`catalog_imports`).

### Archivos principales
- `lib/catalog/parse.ts` (HEADER_MAP + `parseCatalogRows`)
- `app/api/catalog/upload/route.ts`
- `app/(app)/catalogo/page.tsx`, `app/(app)/catalogo/_components/catalog-upload.tsx`
- `supabase/migrations/20260703044914_catalog_sku_unique_and_imports.sql`

### Decisiones técnicas relevantes
- SheetJS (`xlsx@0.20.3`) cargado desde el CDN oficial en vez del paquete de npm, por
  CVEs conocidos en la distribución de npm.
- Índice único en `sku` para permitir upsert idempotente en cada carga de catálogo.

### Findings de code-review corregidos
- No documentado explícitamente en el mensaje de commit.

### Findings diferidos
- Ninguno registrado para esta fase.

---

## Fase 5 — Agente IA (`check_catalog`) + envío por WhatsApp

**Commit:** `eb86e82` — fase 5: agente IA check_catalog + envio WhatsApp + fixes code-review

### Qué se implementó
- Primer agente IA funcional: `lib/agent/index.ts` con Vercel AI SDK 6 + Claude Haiku 4.5.
- Tool `check_catalog`: búsqueda de productos, devuelve disponibilidad (nunca stock exacto).
- Envío de respuestas del agente por WhatsApp (`lib/whatsapp/send.ts`).
- Integración completa del turno del agente dentro del webhook.

### Archivos principales
- `lib/agent/index.ts`, `lib/agent/tools.ts`
- `lib/catalog/thresholds.ts` (`resolveThresholds` / `thresholdFor`)
- `lib/whatsapp/send.ts`
- `app/api/webhooks/whatsapp/route.ts` (ampliado para invocar al agente)

### Decisiones técnicas relevantes
- Claude Haiku 4.5 elegido sobre Sonnet por costo (4x más barato), suficiente para el MVP.
- `sanitizeMessageContent()` como defensa contra prompt injection antes de meter mensajes
  entrantes en el contexto del agente.
- `check_catalog` nunca devuelve la cantidad exacta de unidades cuando el stock está bajo
  el umbral configurado — solo un estado de disponibilidad (`in_stock` / `low_stock` /
  `out_of_stock` / `unknown`).
- Historial de conversación acotado a 20 mensajes.
- Fallback de desarrollo para error 401 de WhatsApp, marcado explícitamente con
  `// TODO: eliminar antes de Fase 10`.

### Findings de code-review corregidos
- El mensaje de commit indica "fixes code-review" pero el detalle línea a línea no quedó
  documentado por separado; los cambios de seguridad visibles en el diff (sanitización de
  input, ocultamiento de stock exacto) corresponden a esa ronda de correcciones.

### Findings diferidos
- Ninguno registrado explícitamente para esta fase.

---

## Fase 6 — `request_human_clarification` + Realtime + notificaciones

**Commits:** `8b38f61` (fase 6) y `4af4ff6` (fase 6.1, repository pattern)

### Qué se implementó
- Tool `request_human_clarification`: pausa la respuesta al agente y pide ayuda al staff
  cuando el stock es dudoso o está bajo el umbral.
- Patrón event-driven stateless (no bloqueante) para el flujo de clarificación.
- Panel de clarificación en `/conversaciones/[id]` con formulario de respuesta del staff.
- Notificaciones en tiempo real: Supabase Realtime sobre `human_clarification_requests`,
  sonido vía Web Audio API (880Hz) y Notification API del navegador.
- `lib/agent/run-turn.ts`: turno de agente compartido entre el webhook y el resume desde
  el dashboard (cuando el staff responde una clarificación).
- **Fase 6.1** (mismo ciclo): introducción del Repository Pattern — se centralizan todas
  las queries de Supabase en `lib/repositories/` (7 repositories nuevos:
  `whatsapp-config`, `contacts`, `messages`, `conversations`, `catalog`, `clarifications`,
  `agent-config`), refactorizando 12 archivos que antes hacían queries inline.

### Archivos principales
- `app/(app)/conversaciones/[id]/_components/clarification-panel.tsx`
- `app/(app)/_components/clarification-notifier.tsx`
- `app/(app)/conversaciones/actions.ts` (`respondClarification`)
- `lib/agent/run-turn.ts`
- `lib/repositories/*.ts` (paquete completo de repositories)
- `supabase/migrations/20260705120000_realtime_clarification_requests.sql`
- `supabase/migrations/20260705130000_human_clarification_pending_unique.sql`

### Decisiones técnicas relevantes
- Guard explícito: si ya hay una clarificación `pending` para la conversación, el agente
  no responde a nuevos mensajes del cliente hasta que el staff conteste.
- Índice único parcial `(conversation_id) where status='pending'` en
  `human_clarification_requests`: evita condición de carrera si dos tool calls
  concurrentes intentan crear una clarificación pending para la misma conversación — el
  segundo insert choca contra el índice (23505) en vez de depender de un SELECT previo.
- Repository Pattern adoptado como convención fija del proyecto: ninguna query de
  Supabase debe vivir inline fuera de `lib/repositories/`.

### Findings de code-review corregidos
- El mensaje de commit indica "fixes code-review"; el fix más relevante identificable en
  el diff es la protección de condición de carrera vía índice único parcial en
  `human_clarification_requests` (comentario explícito en el código: "sin esto, dos tool
  calls concurrentes...").

### Findings diferidos
- Ninguno registrado explícitamente para esta fase.

---

## Fase 7 — `close_sale` + orders + `/pedidos` + catálogo real de Droguería Turquesa

**Commits:** `c81f109` (fase 7) y `aa6fbc7` (fase 7.2, búsqueda flexible)

### Qué se implementó
- Tool `close_sale`: cierra ventas, valida `delivery_address` cuando aplica, cruza el
  precio contra `catalog_items` (nunca confía en el precio que devuelve el modelo) y
  calcula el total en el servidor.
- `lib/repositories/orders.repository.ts` + tabla `orders` con Realtime.
- `/pedidos`: listado con filtro por estado y fecha (timezone `America/Bogota`), botones
  de transición de estado con validación server-side (no solo en la UI).
- `OrderNotifier` (notificación de pedidos nuevos, tono 587→784Hz, distinto al de
  clarificaciones para diferenciarlos por oído).
- Ajuste del `HEADER_MAP` de importación de catálogo al Excel real de Droguería Turquesa
  (columnas en español: `id_producto`, `Producto`, `P. Venta`, `Existencias`, etc.) y
  columna `barcode` agregada a `catalog_items`.
- **Fase 7.2** (mismo ciclo): búsqueda flexible de catálogo con extensión `unaccent`
  (tolera tildes y tipografía inconsistente del Excel de origen) vía función SQL
  `search_catalog()`, y fix de contexto del agente: el mensaje actual se marca como
  `[CONSULTA ACTUAL]` al final de `messages[]` para que el agente no se quede pegado al
  tema del mensaje anterior.

### Archivos principales
- `lib/agent/tools.ts` (tool `close_sale`)
- `lib/repositories/orders.repository.ts`
- `app/(app)/pedidos/page.tsx`, `app/(app)/pedidos/actions.ts`,
  `app/(app)/pedidos/_components/order-status-buttons.tsx`
- `app/(app)/_components/order-notifier.tsx`, `app/(app)/_components/notification-sound.ts`
- `lib/catalog/parse.ts` (HEADER_MAP actualizado)
- `supabase/migrations/20260706063000_realtime_orders.sql`
- `supabase/migrations/20260706070000_append_purchase_history.sql`
- `supabase/migrations/20260706080000_catalog_add_barcode.sql`
- `supabase/migrations/20260706090000_append_purchase_history_staff_check.sql`
- `supabase/migrations/20260706100000_catalog_unaccent.sql`
- `supabase/migrations/20260706100100_agent_prompt_flexible_search.sql`
- `supabase/migrations/20260706110000_agent_prompt_topic_change.sql`

### Decisiones técnicas relevantes
- El precio de `close_sale` nunca sale de lo que dijo el modelo en el tool call — se
  valida contra `catalog_items` por `sku` antes de calcular el total (riesgo de prompt
  injection o error del LLM).
- `append_purchase_history` implementado como UPDATE atómico en SQL (función
  `SECURITY DEFINER` con chequeo interno `is_staff() OR service_role`) en vez de
  SELECT + push en JS + UPDATE, para evitar condición de carrera bajo pedidos
  concurrentes del mismo contacto.
- `id_producto` elegido como SKU (no `codigo_barras`) por estar siempre presente en todas
  las filas del Excel real.
- `Math.round()` aplicado antes de validar stock negativo (`-0.4 → -0`, y `-0 < 0` es
  `false` en JS — bug de borde detectado y corregido).
- Timezone `America/Bogota` (UTC-5) aplicado explícitamente en los filtros de fecha de
  `/pedidos`.
- Búsqueda de catálogo movida de tres `ilike()` en JS a un único RPC `search_catalog()`
  con `unaccent`, `security invoker` (RLS del caller aplica).

### Findings de code-review corregidos
- El mensaje de commit indica "fixes code-review"; entre los identificables en el código
  y en la documentación: el bug de `Math.round()` en validación de stock negativo, y el
  chequeo interno de autorización agregado a `append_purchase_history` (`is_staff() OR
  service_role`) para que la elevación de privilegios de `SECURITY DEFINER` no sea la
  única barrera.

### Findings diferidos (documentados explícitamente para Fase 10)
- **#6 MEDIUM** — Duplicación de `formatPrice`/`formatDate` en `/pedidos` y `/catalogo`.
- **#7 MEDIUM** — `OrderNotifier` casi idéntico a `ClarificationNotifier` (código duplicado).
- **#8 MEDIUM** — `getOrders()` sin paginar (trae toda la tabla `orders`).
- **#9 LOW** — `router.refresh()` del `OrderNotifier` dispara en cualquier pestaña.

---

## Fase 8 — `/conversaciones` con burbujas, toggle de bot y mensajes manuales

**Commit:** `3fbd294` — fase 8: /conversaciones con burbujas, toggle bot y mensajes manuales

### Qué se implementó
- Vista de lista real de conversaciones: último mensaje, timestamp y badge de "atención
  manual".
- Burbujas de mensaje diferenciadas por color: inbound (slate) / bot (sky) / staff (emerald).
- Toggle `bot_active` por conversación, con resincronización entre pestañas.
- Input de mensaje manual del staff, habilitado solo cuando el bot está desactivado
  (`sendManualMessage` actualiza `last_message_at` en `conversations`).
- Supabase Realtime en `messages` y `conversations`.
- Vista SQL `conversation_list_items` (`security_invoker=true`, `LEFT JOIN LATERAL`) para
  armar la lista sin N+1 queries.

### Archivos principales
- `app/(app)/conversaciones/[id]/_components/bot-toggle.tsx`
- `app/(app)/conversaciones/[id]/_components/manual-message-input.tsx`
- `app/(app)/conversaciones/[id]/_components/message-list.tsx`
- `app/(app)/conversaciones/[id]/_components/messages-realtime.tsx`
- `app/(app)/conversaciones/_components/conversations-realtime.tsx`
- `app/(app)/conversaciones/actions.ts` (ampliado con `setBotActive`, `sendManualMessage`)
- `lib/repositories/conversations.repository.ts`, `lib/repositories/messages.repository.ts`
- `supabase/migrations/20260706120000_conversations_realtime_and_list.sql`

### Decisiones técnicas relevantes
- Filtro de la lista de conversaciones: `WHERE c.is_open = true OR c.bot_active = false`
  (conversaciones activas o en atención manual, aunque la sesión de 8h ya haya cerrado).
- Fix de build: el ícono `ArrowLeft` de `@phosphor-icons/react` importado en un Server
  Component rompía el build (`createContext` no disponible fuera de Client Components) —
  resuelto marcando el componente como cliente donde correspondía.

### Findings de code-review corregidos
- No hay una lista explícita de "corregidos" separada de los diferidos en la
  documentación del proyecto para esta fase.

### Findings diferidos (documentados explícitamente para Fase 10)
- **#3 PLAUSIBLE** — Race condition TOCTOU en `sendManualMessage` (`actions.ts:169`).
- **#5 PLAUSIBLE** — `handleChange` sin `try/catch` ante error de red (`bot-toggle.tsx:20`).
- **#9 PLAUSIBLE** — `run-turn.ts` no actualiza `last_message_at` tras la respuesta del bot.
- **#10 PLAUSIBLE** — El update de `last_message_at` en `sendManualMessage` no loguea error.

---

## Fase 9 — Fidelización: `purchase_history`, saludo personalizado y `/clientes`

**Commit:** `93f1fdb` — fase 9: fidelizacion, get_purchase_history y /clientes

### Qué se implementó
- Saludo cálido diferenciado para clientes recurrentes, gateado por `history.length <= 1`.
- Tool `get_purchase_history`, activada solo cuando el cliente pregunta explícitamente por
  compras anteriores (no se ofrece de forma espontánea).
- `/clientes`: listado con teléfono, nombre, último contacto y conteo de pedidos (calculado
  en JS a partir del largo de `purchase_history`, sin migración adicional).
- `/clientes/[id]`: detalle con historial completo de compras, montos en COP (`es-CO`).
- `sanitizeMessageContent` extraída de `lib/agent/index.ts` a `lib/agent/sanitize.ts` para
  romper un ciclo de imports (`index.ts` → `tools.ts` → `index.ts`).

### Archivos principales
- `app/(app)/clientes/page.tsx`, `app/(app)/clientes/[id]/page.tsx`
- `lib/agent/sanitize.ts` (nuevo)
- `lib/agent/tools.ts` (tool `get_purchase_history`)
- `lib/agent/index.ts` (saludo personalizado)
- `lib/repositories/contacts.repository.ts` (`PurchaseEntry`, `listContacts`, `getContactDetail`)

### Decisiones técnicas relevantes
- Ciclo de imports resuelto extrayendo la función compartida a un módulo neutral
  (`lib/agent/sanitize.ts`) en vez de forzar un import circular.
- Conteo de pedidos en `/clientes` calculado en JS sobre el jsonb existente, evitando una
  migración o columna derivada solo para un contador.

### Findings de code-review corregidos
- No hay una lista explícita de "corregidos" separada de los diferidos en la
  documentación del proyecto para esta fase.

### Findings diferidos (documentados explícitamente para Fase 10)
- **#4 PLAUSIBLE** — Cast sin validar en `get_purchase_history` (`tools.ts:249`).
- **#5 PLAUSIBLE** — Cast sin validar en `/clientes/[id]/page.tsx:31`.
- **#6 PLAUSIBLE** — Sin límite de resultados en `get_purchase_history` (`tools.ts:256`).
- **#7 PLAUSIBLE** — Restricción "solo si el cliente pregunta" documentada únicamente en
  la `description` de la tool (no forzada en código).
- **#8 PLAUSIBLE** — Error de fetch indistinguible de lista vacía en `/clientes`.

> Entre fase 9 y fase 10 se agregó el commit `6d34c8b` (docs: actualizar estado proyecto
> con fases 8-9 completas y findings para fase 10), que consolidó los findings diferidos
> de fases 7-9 en `docs/estado-proyecto-zaplychat-v2.md` como input directo para la
> ronda de fixes de Fase 10.

---

## Fase 10 — Pulido, deuda técnica y prep de deploy

**Commit:** `75e5ba3` — fase 10: pulido, deuda tecnica y prep de deploy

### Qué se implementó
Cierre de los findings diferidos de fases anteriores (principalmente fase 9) más
endurecimiento adicional descubierto en esta ronda de code-review:

1. Timeout automático de clarificaciones vencidas vía `pg_cron`
   (`timeout_stale_clarifications()`, corre cada minuto).
2. `lib/schemas/order-item.ts`: única fuente de verdad para el shape de un item de pedido
   (`orderItemSchema`, `purchaseEntrySchema`), eliminando definiciones Zod duplicadas en
   `tools.ts`, `contacts.repository.ts` y `orders.repository.ts`.
3. `lib/types/clarification.ts`: tipo `ClarificationStatus` compartido, con `switch`
   exhaustivo (`never` en el `default`) en `clarification-panel.tsx`.
4. Botón "Descartar" para clarificaciones vencidas + Server Action
   `dismissClarification` (marca `answered` con `human_response = null`, guardada contra
   `.eq("status", "timeout")`).
5. Log de `discarded_order_ids` (no `discarded_count` solo) en `parsePurchaseHistory`,
   para poder auditar qué entradas del historial de compras quedaron corruptas.
6. `slice(-15)` movido a **antes** de `parsePurchaseHistory` en `get_purchase_history`
   (evita parsear/loguear entradas que de todos modos iban a descartarse por el recorte).
7. Guard `.eq("status", "pending")` en el UPDATE final de `respondClarification`, para no
   pisar un timeout legítimo ocurrido mientras se procesaba la respuesta del staff.
8. Componente `AlertBanner` reutilizable (`role="alert"`), reemplazando 3 copias idénticas
   del mismo markup en `clarification-panel.tsx`, `/clientes/page.tsx` y `/clientes/[id]/page.tsx`.

### Archivos principales
- `supabase/migrations/20260709000000_clarification_timeout_cron.sql`
- `supabase/migrations/20260709010000_clarification_timeout_cron_staff_check_and_default.sql`
- `supabase/migrations/20260709020000_clarification_timeout_cron_runner_role.sql`
- `lib/schemas/order-item.ts` (nuevo)
- `lib/types/clarification.ts` (nuevo)
- `app/(app)/_components/alert-banner.tsx` (nuevo)
- `lib/utils/cors.ts`, `lib/utils/format.ts` (nuevos, utilidades compartidas)
- `app/(app)/conversaciones/[id]/_components/clarification-panel.tsx`
- `app/(app)/conversaciones/actions.ts`
- `lib/repositories/clarifications.repository.ts`, `lib/repositories/contacts.repository.ts`,
  `lib/repositories/orders.repository.ts`
- `lib/agent/tools.ts`, `lib/agent/run-turn.ts`

### Decisiones técnicas relevantes
- **Autorización del cron rediseñada dos veces durante la fase**, por restricciones reales
  de Supabase managed descubiertas en producción (no en desarrollo local):
  - Intento 1 (`current_user != 'cron_runner'`): descartado porque dentro de una función
    `SECURITY DEFINER`, `current_user` siempre es el dueño de la función (el owner),
    nunca el invocador real — el chequeo habría rechazado al propio cron en cada corrida.
  - Intento 2 (`UPDATE cron.job SET username = 'cron_runner'`): falló en producción con
    `permission denied for table job` — el rol `postgres` de Supabase managed no tiene
    UPDATE directo sobre las tablas internas de la extensión `pg_cron`.
  - Intento 3 (`cron.alter_job(..., username => 'cron_runner')`): falló con
    `must be superuser to alter username` — ni la función oficial de pg_cron para
    reasignar el rol de ejecución funciona sin superusuario real, que Supabase managed no
    otorga a `postgres`.
  - **Decisión final**: no es posible distinguir de forma confiable "es el cron" desde
    dentro de la función en este entorno. Se revierte al diseño original (sin chequeo
    interno de identidad) y la única barrera de seguridad queda en
    `REVOKE EXECUTE FROM PUBLIC` + el hecho de que la función nunca se expone como RPC de
    PostgREST (sin `notify pgrst, 'reload schema'`).
- `orderItemSchema` unificado se endureció respecto a una de las definiciones duplicadas
  previas: `qty` pasó a `positive()` y `price` a `nonnegative()` en todos los usos (antes
  `contacts.repository.ts` los validaba solo como `number()` genérico).
- El guard `.eq("status", "pending")` del finding #7 se implementó dentro de
  `updateClarificationAnswered` (capa de repositorio) en lugar de en la Server Action,
  porque es ahí donde vive el UPDATE real que `respondClarification` ejecuta como paso
  final.

### Findings de code-review corregidos
Los 8 findings de la ronda de code-review de fase 10 (numerados como llegaron para su
corrección):
1. Autorización del cron de timeout de clarificaciones (rediseñada, ver decisiones arriba).
2. Esquema Zod duplicado de `OrderItem`/`PurchaseEntry` — unificado en `lib/schemas/order-item.ts`.
3. Tipo `ClarificationStatus` disperso como `string` — centralizado con `switch` exhaustivo.
4. Falta de forma de descartar una clarificación vencida sin responder — botón "Descartar" + `dismissClarification`.
5. Log de descarte de entradas de historial sin incluir qué `order_id` se perdió — se agregó `discarded_order_ids`.
6. Orden incorrecto de `slice(-15)` respecto al parseo en `get_purchase_history`.
7. Falta de guard de concurrencia en el UPDATE final de `respondClarification` contra un timeout ocurrido en paralelo.
8. Markup de banner de error duplicado 3 veces — extraído a `AlertBanner`.

### Findings diferidos
- Ninguno quedó diferido explícitamente de esta ronda — los 8 findings recibidos se
  cerraron en este mismo commit. La deuda técnica pendiente restante (README completo,
  deploy real en Vercel, pruebas end-to-end con número de WhatsApp real conectado,
  generación de tipos de Supabase) sigue abierta como trabajo operativo de cierre de
  fase, no como findings de code-review.
