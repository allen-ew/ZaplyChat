# Estado del Proyecto ZaplyChat — Contexto para nuevo chat

> Documento generado para retomar el contexto en un chat nuevo de Claude.
> Última actualización: 08/07/2026

---

## ¿Qué es ZaplyChat?

Plataforma SaaS de atención al cliente vía WhatsApp con agente IA, construida
inicialmente para **Droguería Turquesa** (cliente real, farmacia en Colombia).

El agente IA:
- Atiende clientes con tono cálido y profesional
- Consulta precio y disponibilidad de medicamentos
- Cierra ventas (domicilio o recogida en tienda)
- Reconoce clientes recurrentes (fidelización básica)
- Pausa y pide ayuda al staff cuando hay dudas de stock (clarificación humana)

El staff gestiona todo desde un **dashboard web** (Next.js).

---

## Decisiones de arquitectura tomadas

### Alcance del MVP (single-tenant, single-sede)
- Solo para Droguería Turquesa — sin multi-tenant ni multi-sede todavía.
- Sin `organization_id` ni `branch_id` en ninguna tabla.
- RLS filtra por "usuario autenticado pertenece a `staff`".
- Catálogo único, sin separación por sede.

### Lo que se dejó para Fase 2 futura (no implementar todavía)
- Multi-sede: agregar `branches` + `branch_id` en tablas relevantes.
- Multi-tenant SaaS: `organizations`, BD de control separada, RLS por tenant.
- Búsqueda semántica: pgvector + embeddings / RAG completo.
- Fidelización avanzada: puntos/recompensas.
- Detección automática de idioma.
- Sanitización de nombres de productos con prefijos raros (***2, +, etc.)
- Timeout automático de clarificación (pg_cron / Vercel Cron) — diferido a Fase 10.
- Tipos generados de Supabase (`supabase gen types typescript`) — diferido a Fase 10.
- Paginación de `getOrders()` — diferido a Fase 9.

### Stack tecnológico (pinneado, no cambiar sin justificación)
- Next.js **16.2.6** (App Router, TypeScript strict)
- TailwindCSS v4
- Phosphor Icons (`@phosphor-icons/react`)
- Supabase (Postgres + Auth + RLS + Realtime)
- Vercel AI SDK 6 (`ai@6.0.219` + `@ai-sdk/anthropic@3.0.92`)
- **Claude Haiku 4.5** (`claude-haiku-4-5-20251001`) — elegido por costo (4x más barato que Sonnet)
- WhatsApp Cloud API de Meta (Graph API v25.0)
- SheetJS (`xlsx@0.20.3` desde CDN oficial — no npm por CVEs)
- Deploy en Vercel

### Modelo de datos (10 tablas + extras, todas con RLS)
```
staff, whatsapp_config (fila única), agent_config (fila única),
catalog_items, catalog_alert_config, catalog_imports,
contacts, conversations, messages, orders,
human_clarification_requests
```

Campos adicionales agregados durante el desarrollo:
- `conversations.is_open` (boolean) — para índice único parcial de sesión activa
- `catalog_items.barcode` (text) — código de barras del Excel real

### Funciones SQL relevantes (schema public, accesibles via RPC)
- `public.resolve_conversation(contact_id, session_hours)` — crea/reutiliza conversación con ventana de 8h. Solo ejecutable por `service_role`.
- `public.search_catalog(query)` — búsqueda con `unaccent` en name/generic_name/category. `security invoker` — RLS del caller aplica.
- `public.append_purchase_history(contact_id, entry)` — UPDATE atómico de jsonb. Ejecutable por `authenticated` + `service_role` con chequeo interno `is_staff() OR role = 'service_role'`.

### Seguridad
- Tokens de WhatsApp cifrados con AES-256-GCM (`lib/crypto.ts`).
- `NEXT_PUBLIC_` solo para `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
- Webhook: firma HMAC-SHA256, 200 inmediato, procesamiento en `after()`.
- Idempotencia por `wa_message_id` (`ON CONFLICT DO NOTHING`).
- Logs: nunca incluir contenido de mensajes ni tokens — solo IDs y latencias.
- Rate limiting por IP en el webhook (Map en memoria, `x-real-ip` primero).

### Patrones establecidos
- **Repository Pattern**: todas las queries en `lib/repositories/` — nunca queries inline.
- **Logger compartido**: `lib/logger.ts` — todos los logs estructurados pasan por aquí.
- **Error handling**: `lib/utils/errors.ts` con `extractErrorMessage()`.
- **Contexto del agente**: el mensaje actual se marca como `[CONSULTA ACTUAL]: ...` al final del array `messages[]` para que el agente sepa qué responder.
- **TODO pattern**: código de desarrollo marcado con `// TODO: eliminar antes de Fase 10`.

---

## Estado actual del proyecto

### Rama activa
`SP_30062026` — todas las fases commiteadas aquí. Merges semanales a `master`.

### Fases completadas ✅

**Fase 1** — Bootstrap Next.js 16 + Supabase Auth + 10 tablas con RLS

**Fase 2** — Shell dashboard + sidebar + protección de rutas (3 fixes de seguridad en middleware)

**Fase 3** — Webhook WhatsApp + cifrado AES-256-GCM + formulario de integraciones
- `lib/crypto.ts`, `lib/supabase/admin.ts`, `lib/whatsapp/config.ts`
- `app/api/webhooks/whatsapp/route.ts` (GET verificación + POST con HMAC + after())
- Sesión de 8h implementada via `resolve_conversation` RPC

**Fase 4** — Carga catálogo Excel + vista productos + historial de importación
- SheetJS desde CDN oficial
- Índice único en `sku` para upsert
- `catalog_imports` para historial
- Badge de stock bajo según `catalog_alert_config`

**Fase 5** — Agente IA con `check_catalog` + envío WhatsApp
- Claude Haiku 4.5 via Vercel AI SDK 6
- Tool `check_catalog` con búsqueda ilike
- 20 mensajes de historial de conversación
- Fallback de desarrollo para 401 de WhatsApp (marcado con TODO)

**Fase 6** — `request_human_clarification` + Realtime + notificaciones
- Patrón event-driven stateless (no bloqueante)
- Panel de clarificación en `/conversaciones/[id]`
- Supabase Realtime en `human_clarification_requests`
- Web Audio API (880Hz) + Notification API del navegador
- Guard: si hay pending, el agente no responde mensajes nuevos del cliente
- `lib/agent/run-turn.ts` — turno compartido entre webhook y dashboard

**Fase 6.1** — Repository Pattern
- 7 repositories en `lib/repositories/`:
  `whatsapp-config`, `contacts`, `messages`, `conversations`,
  `catalog`, `clarifications`, `agent-config`
- 12 archivos actualizados para usar repositories

**Fase 7** — `close_sale` + orders + `/pedidos`
- Tool `close_sale`: valida delivery_address, precio cruzado con catalog_items (no confía en el modelo), total server-side
- `lib/repositories/orders.repository.ts`
- UPDATE atómico en `append_purchase_history` (sin race condition)
- Supabase Realtime en `orders` (587→784Hz, distinto al de clarificaciones)
- `/pedidos` con filtro por estado/fecha (timezone America/Bogota), botones de transición
- Validación de transiciones de estado en el server (no solo en UI)
- HEADER_MAP actualizado con Excel real de Droguería Turquesa:
  `id_producto→sku`, `Producto→name`, `P. Venta→price`,
  `Existencias→stock`, `Categoria→category`, `Marca→laboratory`,
  `Referencia→generic_name`, `Unidad de Medida→presentation`,
  `codigo_barras→barcode`
- Columna `barcode` agregada a `catalog_items`

**Fase 7.2** — Búsqueda flexible con unaccent
- Extensión `unaccent` en Supabase
- Función `search_catalog` con unaccent en ambos lados
- Instrucción en system prompt para búsqueda por raíz de palabra
- `[CONSULTA ACTUAL]` al final del array messages[] para cambio de tema

**Fase 8** — `/conversaciones` con burbujas, toggle bot y mensajes manuales
- Vista de lista real con último mensaje, timestamp y badge "atención manual"
- Burbujas diferenciadas por color: inbound (slate) / bot (sky) / staff (emerald)
- Toggle `bot_active` por conversación con resincronización entre pestañas (useEffect)
- Input de mensaje manual del staff (activo solo con bot OFF)
- `sendManualMessage` actualiza `last_message_at` en `conversations`
- Supabase Realtime en `messages` y `conversations` (migración de publicación)
- Vista `conversation_list_items` con `security_invoker=true` y `LEFT JOIN LATERAL`
- Filtro: `WHERE c.is_open = true OR c.bot_active = false`
- Fix: `ArrowLeft` de `@phosphor-icons/react` en Server Component rompía build (`createContext`)

**Fase 9** — Fidelización: `purchase_history`, saludo personalizado y `/clientes`
- Saludo cálido para clientes recurrentes gateado por `history.length <= 1`
- Tool `get_purchase_history` activada solo cuando el cliente pregunta explícitamente
- `sanitizeMessageContent` extraída a `lib/agent/sanitize.ts` (evita ciclo de imports
  `index.ts` → `tools.ts` → `index.ts`)
- `/clientes` lista con teléfono, nombre, último contacto y conteo de pedidos (largo
  de `purchase_history` en JS, sin migración)
- `/clientes/[id]` detalle con historial completo en COP (`es-CO`)
- `PurchaseEntry` type centralizado en `contacts.repository.ts`

### Fases pendientes

**Fase 10** — Pulido, README, deploy en Vercel

---

## Archivos clave del repo

```
CLAUDE.md                                    → reglas del proyecto (leer siempre primero)
docs/prompt-implementacion.md               → plan completo de 10 fases
lib/crypto.ts                               → AES-256-GCM encrypt/decrypt
lib/logger.ts                               → log() compartido
lib/utils/errors.ts                         → extractErrorMessage()
lib/catalog/parse.ts                        → HEADER_MAP + parseCatalogRows
lib/catalog/thresholds.ts                   → resolveThresholds/thresholdFor compartido
lib/whatsapp/config.ts                      → getWhatsappConfig (lee y descifra de BD)
lib/whatsapp/send.ts                        → sendWhatsappText (Graph API v25.0)
lib/agent/tools.ts                          → check_catalog + request_human_clarification + close_sale
lib/agent/index.ts                          → runAgent (generateText + tools + [CONSULTA ACTUAL])
lib/agent/run-turn.ts                       → runAgentTurn (turno compartido webhook/dashboard)
lib/repositories/                           → 7 repositories (queries centralizadas)
lib/supabase/server.ts                      → createClient con sesión (RLS aplica)
lib/supabase/admin.ts                       → createAdminClient (service_role, solo webhook)
app/api/webhooks/whatsapp/route.ts          → GET verificación + POST webhook completo
app/api/catalog/upload/route.ts             → parseo Excel + upsert catalog_items
app/(app)/layout.tsx                        → shell + ClarificationNotifier + OrderNotifier
app/(app)/_components/clarification-notifier.tsx → Realtime clarificaciones
app/(app)/_components/order-notifier.tsx    → Realtime pedidos
app/(app)/_components/notification-sound.ts → playTone() compartido
app/(app)/conversaciones/[id]/page.tsx      → panel de clarificación
app/(app)/conversaciones/actions.ts         → respondClarification Server Action
app/(app)/pedidos/page.tsx                  → lista pedidos con filtros
app/(app)/pedidos/actions.ts               → updateOrderStatusAction
app/(app)/catalogo/page.tsx                → vista catálogo + badge stock bajo
app/(app)/integraciones/page.tsx           → URL webhook + form credenciales
app/(app)/integraciones/actions.ts         → saveWhatsappConfig Server Action
lib/agent/sanitize.ts                       → sanitizeMessageContent (extraída para evitar ciclo)
lib/repositories/contacts.repository.ts    → listContacts, getContactDetail, PurchaseEntry
app/(app)/conversaciones/_components/message-list.tsx
app/(app)/conversaciones/_components/messages-realtime.tsx
app/(app)/conversaciones/_components/bot-toggle.tsx
app/(app)/conversaciones/_components/manual-message-input.tsx
app/(app)/clientes/page.tsx                → lista de contactos con fidelización
app/(app)/clientes/[id]/page.tsx           → detalle con historial de compras
supabase/migrations/                        → 10+ migraciones aplicadas
scripts/                                    → scripts de prueba (ignorados en .gitignore)
```

---

## Variables de entorno necesarias

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
ENCRYPTION_KEY=                    # 32 bytes base64
NEXT_PUBLIC_APP_URL=
```

---

## Flujo de trabajo establecido

- **Claude Code**: Plan Mode con Opus (high effort) para planear, Sonnet (medium) para ejecutar, Sonnet (high) para code-review.
- **Engram**: memoria persistente activa (requiere excepción en Smart App Control de Windows para `engram.exe`).
- **Por fase**: plan → revisión aquí → aprobación → ejecución → code-review → fixes → commit.
- **Ramas**: `master` recibe merges desde `SP_FECHA`. Rama activa: `SP_30062026`.
- **Code review**: `/code-review` con Sonnet high antes de cada commit.

---

## Decisiones técnicas clave tomadas

| Decisión | Razón |
|---|---|
| Claude Haiku 4.5 (no Sonnet) | 4x más barato, suficiente para MVP |
| Vercel AI SDK 6 (no v7) | Stack documentado, estable |
| SheetJS desde CDN oficial | CVEs en paquete npm |
| Repository Pattern en lib/repositories/ | Queries centralizadas, mantenibles |
| Event-driven stateless para clarificaciones | No bloquea after() en Vercel serverless |
| unaccent para búsqueda de catálogo | Categorías inconsistentes en Excel de origen |
| [CONSULTA ACTUAL] en messages[] | Agente cambia de tema correctamente |
| id_producto como SKU (no codigo_barras) | Siempre presente en todas las filas |
| Math.round() antes de validar stock negativo | -0.4 → -0, -0 < 0 es false en JS |
| UPDATE atómico para purchase_history | Evita race condition en jsonb |
| Precio cruzado con catalog_items en close_sale | No confiar en precio del modelo |
| timezone America/Bogota en /pedidos | UTC vs Colombia (UTC-5) |

---

## Pendientes documentados para Fase 10

### Findings diferidos para Fase 10

De Fase 7:
- #6 MEDIUM — Duplicación de formatPrice/formatDate en /pedidos y /catalogo
- #7 MEDIUM — OrderNotifier casi idéntico a ClarificationNotifier (código duplicado)
- #8 MEDIUM — getOrders() sin paginar (trae toda la tabla orders)
- #9 LOW — router.refresh() del OrderNotifier dispara en cualquier pestaña

De Fase 8:
- #3 PLAUSIBLE — Race condition TOCTOU en sendManualMessage (actions.ts:169)
- #5 PLAUSIBLE — handleChange sin try/catch en network error (bot-toggle.tsx:20)
- #9 PLAUSIBLE — run-turn.ts no actualiza last_message_at tras respuesta del bot
- #10 PLAUSIBLE — update de last_message_at en sendManualMessage no loguea error

De Fase 9:
- #4 PLAUSIBLE — Cast sin validar en get_purchase_history (tools.ts:249)
- #5 PLAUSIBLE — Cast sin validar en /clientes/[id]/page.tsx:31
- #6 PLAUSIBLE — Sin límite de resultados en get_purchase_history (tools.ts:256)
- #7 PLAUSIBLE — Restricción "solo si el cliente pregunta" solo en description
- #8 PLAUSIBLE — Error de fetch indistinguible de lista vacía en /clientes

### Otras tareas para Fase 10

- Eliminar código marcado con `// TODO: eliminar antes de Fase 10`
- Configurar timeout automático de clarificación (Vercel Cron)
- Generar tipos de Supabase (`supabase gen types typescript`)
- Verificar que no hay SKUs duplicados en BD antes de migración
- Conectar número real de WhatsApp en Meta for Developers
  - Nota: las pruebas end-to-end reales del webhook (mensaje real recibido →
    agente responde por WhatsApp → guardado en BD) quedaron pendientes desde
    Fase 5 por el mismo motivo — no hay número real conectado en dev, así que
    no se pueden completar hasta resolver este punto.
- Deploy en Vercel con variables de entorno de producción
- README completo del proyecto
- Code-review global de todo el proyecto

---

## Fase 11 — Rediseño del catálogo: modelo productos + presentaciones

Reemplaza la tabla plana `catalog_items` por `pharmacy.products` +
`pharmacy.presentations` (nuevo schema `pharmacy`, nombrado en inglés —
convención del proyecto desde esta fase, ver CLAUDE.md). El Excel de
Droguería Turquesa repite el mismo `id_producto` en varias filas: una fila
base (precio real) y filas `***` (presentaciones blister/unidad/caja, con
la cantidad entre paréntesis en el nombre, `P.Venta = 0`). El parser ahora
agrupa por sku en vez de quedarse con la última fila (que antes perdía el
precio real cuando la variante aparecía después de la base).

- `catalog_items` **no se eliminó** — queda durante la transición.
- `organization_id` **diferido a Fase 14** (CLAUDE.md exige preguntar antes
  de introducirlo; no se agregó todavía).
- `close_sale` valida el precio contra la presentación `is_base` (único
  precio real; las `***` traen 0).
- Verificación previa sobre el Excel real (`export (5).xlsx`, 6748 filas,
  458 productos con presentaciones múltiples): **0 casos** de un mismo
  producto repitiendo `unit_type` con distinta cantidad — el índice único
  `(product_id, unit_type)` en `pharmacy.presentations` es seguro sin
  agregar `quantity`.
- Limitación conocida y aceptada: `import_catalog` (RPC) hace upsert sin
  poda — si una presentación deja de aparecer en un Excel más nuevo, la
  fila vieja queda en BD (mismo comportamiento que tenía el upsert de
  `catalog_items`).

### Paso operativo pendiente para Fase 13 (deploy)

En Supabase hosted, **Settings → API → Exposed schemas → agregar
`pharmacy`**. Sin este paso manual, `supabase.schema("pharmacy")` falla en
producción aunque `supabase/config.toml` ya lo tenga listado (ese archivo
solo aplica al stack local).
