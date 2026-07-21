# Estado del Proyecto ZaplyChat — Contexto para nuevo chat

> Documento generado para retomar el contexto en un chat nuevo de Claude.
> Última actualización: 21/07/2026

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
- Multi-tenant SaaS: `organizations`, BD de control separada, RLS por tenant — diferido a Fase 15.
- Multi-vertical: schemas `dentistry`, `aesthetics` — diferido a Fase 16.
- Búsqueda semántica: pgvector + embeddings / RAG completo.
- Fidelización avanzada: puntos/recompensas.
- Detección automática de idioma.
- Sanitización de nombres de productos con prefijos raros (***2, +, etc.)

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

### Modelo de datos (schema `public`, 10 tablas + extras, todas con RLS)
```
staff, whatsapp_config (fila única), agent_config (fila única),
catalog_items, catalog_alert_config, catalog_imports,
contacts, conversations, messages, orders,
human_clarification_requests
```

### Modelo de datos (schema `pharmacy`, desde Fase 11, con RLS)
```
pharmacy.products       → producto (sku, name, generic_name, category, laboratory, barcode)
pharmacy.presentations  → presentaciones del producto (unit_type, quantity, price, stock, is_base)
```
Nombre del schema en inglés — convención establecida en Fase 11 para
schemas por vertical de negocio (documentado en CLAUDE.md). `catalog_items`
se mantiene en paralelo durante la transición, no se eliminó.

Campos adicionales agregados durante el desarrollo:
- `conversations.is_open` (boolean) — para índice único parcial de sesión activa
- `catalog_items.barcode` (text) — código de barras del Excel real

### Funciones SQL relevantes (accesibles via RPC)
- `public.resolve_conversation(contact_id, session_hours)` — crea/reutiliza conversación con ventana de 8h. Solo ejecutable por `service_role`.
- `public.search_catalog(query)` — reescrita en Fase 11 para leer `pharmacy.products` + `pharmacy.presentations` (antes leía `catalog_items`). Devuelve las presentaciones agregadas en un jsonb (`is_base` primero). `security invoker` — RLS del caller aplica.
- `public.import_catalog(payload jsonb)` — reescrita en Fase 11: bulk upsert vía `jsonb_array_elements` + `INSERT ... SELECT` en vez de loop plpgsql fila por fila (~10s más rápido sobre el catálogo real). Devuelve `(imported_products, imported_presentations)`.
- `public.append_purchase_history(contact_id, entry)` — UPDATE atómico de jsonb. Ejecutable por `authenticated` + `service_role` con chequeo interno `is_staff() OR role = 'service_role'`.
- `public.timeout_stale_clarifications()` — marca `human_clarification_requests` pendientes como `timeout` pasado `agent_config.clarification_timeout_minutes`. `SECURITY DEFINER`, invocada solo por `pg_cron` cada minuto (`EXECUTE` revocado de `public`).

### Seguridad
- Tokens de WhatsApp cifrados con AES-256-GCM (`lib/crypto.ts`).
- `NEXT_PUBLIC_` solo para `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
- Webhook: firma HMAC-SHA256, 200 inmediato, procesamiento en `after()`.
- Idempotencia por `wa_message_id` (`ON CONFLICT DO NOTHING`).
- Logs: nunca incluir contenido de mensajes ni tokens — solo IDs y latencias.
- Rate limiting por IP en el webhook (Map en memoria, `x-real-ip` primero).
- SKU y estado de stock: datos internos, nunca se revelan al cliente (regla reforzada en Fase 12).

### Patrones establecidos
- **Repository Pattern**: todas las queries en `lib/repositories/` — nunca queries inline.
- **Logger compartido**: `lib/logger.ts` — todos los logs estructurados pasan por aquí.
- **Error handling**: `lib/utils/errors.ts` con `extractErrorMessage()`.
- **Contexto del agente**: el mensaje actual se marca como `[CONSULTA ACTUAL]: ...` al final del array `messages[]` para que el agente sepa qué responder.

---

## Estado actual del proyecto

### Rama activa
`SP_17072026` — todas las fases commiteadas aquí. `master` ya tiene todo
mergeado hasta Fase 12.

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

**Fase 10** — Pulido, timeout de clarificación, tipos y deploy
- Timeout automático de clarificación implementado con `pg_cron`
  (`public.timeout_stale_clarifications()`, corre cada minuto)
- Código de desarrollo marcado con `// TODO: eliminar antes de Fase 10` limpiado
- `agent_config.clarification_timeout_minutes` conectado a un disparador real
  (antes se mostraba en el dashboard pero nada lo ejecutaba)
- Deploy en Vercel con variables de entorno de producción
- README completo del proyecto
- Code-review global de todo el proyecto, con findings resueltos:
  - Duplicación de `formatPrice`/`formatDate` en `/pedidos` y `/catalogo` → centralizado en `lib/utils/format.ts`
  - `OrderNotifier` casi idéntico a `ClarificationNotifier` → deduplicado
  - `getOrders()` sin paginar → paginación agregada
  - Race condition TOCTOU en `sendManualMessage` → guard server-side reforzado
  - Casts sin validar en `get_purchase_history` y `/clientes/[id]` → validados con Zod (`lib/schemas/order-item.ts`)
  - Sin límite de resultados en `get_purchase_history` → acotado a las últimas 15 entradas

**Fase 11** — Rediseño del catálogo: modelo productos + presentaciones
- Schema `pharmacy` con `pharmacy.products` + `pharmacy.presentations`
- Parser agrupa por sku, detecta `***`, extrae quantity, limpia nombres
- Categorías normalizadas con unaccent + upper + trim
- `import_catalog` RPC con bulk insert UNNEST (10s más rápido)
- `search_catalog` reescrito para `pharmacy` con presentaciones en jsonb
- `check_catalog` devuelve precio base + disponibilidad por presentación
- `close_sale` valida contra presentación `is_base`
- `/catalogo` renderiza productos agrupados con presentaciones anidadas
- `catalog_items` se mantiene durante la transición (no eliminada)
- Paso manual pendiente para deploy: Supabase hosted → Settings → API →
  Exposed schemas → agregar `pharmacy` (sin este paso, `supabase.schema("pharmacy")`
  falla en producción aunque `supabase/config.toml` ya lo tenga listado — ese
  archivo solo aplica al stack local)
- Estándar de nomenclatura en inglés para schemas por vertical documentado en CLAUDE.md

**Fase 12** — Nuevas reglas de negocio del agente (flujo consultivo)
- `check_catalog` ahora incluye `laboratory` en el resultado
- `description` de `check_catalog` actualizada con reglas de divulgación
- `system_prompt` actualizado en `agent_config` con flujo consultivo:
  indagar concentración/laboratorio → mostrar opciones sin precio → dar
  precio solo cuando el cliente elige o lo pide
- NUNCA mostrar SKU al cliente (dato interno)
- NUNCA mostrar estado de stock al cliente
- Tono en español neutro latinoamericano (no voseo argentino)

### Fases pendientes

**Fase 13** — Imágenes y audio
- 13a: Imágenes con Claude Haiku 4.5 (sin dependencia nueva)
- 13b: Audio con Whisper de OpenAI (dependencia nueva)

**Fase 14** — Pruebas e2e completas + deploy verificado (parcialmente hecho)
- Golden path completo con WhatsApp real
- Manejo de mensajes no-texto verificado
- Deploy limpio en Vercel

**Fase 15** — Multi-tenant: `organization_id` en todas las tablas

**Fase 16** — Multi-vertical: schemas `dentistry`, `aesthetics`

**Fase 17** — Rediseño visual del dashboard

**Fase 18** — Panel de onboarding de nuevos clientes

---

## Archivos clave del repo

```
CLAUDE.md                                    → reglas del proyecto (leer siempre primero)
docs/prompt-implementacion.md               → plan completo de fases
lib/crypto.ts                               → AES-256-GCM encrypt/decrypt
lib/logger.ts                               → log() compartido
lib/utils/errors.ts                         → extractErrorMessage()
lib/utils/catalog.ts                        → getBasePresentation() helper compartido
lib/utils/format.ts                         → formatCurrency, formatTime centralizados
lib/types/clarification.ts                  → ClarificationStatus union type
lib/schemas/order-item.ts                   → orderItemSchema, purchaseEntrySchema (Zod)
lib/catalog/parse.ts                        → HEADER_MAP + parseCatalogRows (agrupa por sku, detecta ***)
lib/catalog/thresholds.ts                   → resolveThresholds/thresholdFor compartido
lib/whatsapp/config.ts                      → getWhatsappConfig (lee y descifra de BD)
lib/whatsapp/send.ts                        → sendWhatsappText (Graph API v25.0)
lib/agent/tools.ts                          → check_catalog + request_human_clarification + close_sale + get_purchase_history
lib/agent/index.ts                          → runAgent (generateText + tools + [CONSULTA ACTUAL])
lib/agent/run-turn.ts                       → runAgentTurn (turno compartido webhook/dashboard)
lib/agent/sanitize.ts                       → sanitizeMessageContent (extraída para evitar ciclo)
lib/repositories/                           → repositories (queries centralizadas)
lib/repositories/contacts.repository.ts    → listContacts, getContactDetail, PurchaseEntry
lib/supabase/server.ts                      → createClient con sesión (RLS aplica)
lib/supabase/admin.ts                       → createAdminClient (service_role, solo webhook)
app/api/webhooks/whatsapp/route.ts          → GET verificación + POST webhook completo
app/api/catalog/upload/route.ts             → parseo Excel + import_catalog RPC
app/(app)/layout.tsx                        → shell + ClarificationNotifier + OrderNotifier
app/(app)/_components/clarification-notifier.tsx → Realtime clarificaciones
app/(app)/_components/order-notifier.tsx    → Realtime pedidos
app/(app)/_components/alert-banner.tsx      → AlertBanner reutilizable
app/(app)/_components/notification-sound.ts → playTone() compartido
app/(app)/dashboard/page.tsx                → KPIs reales
app/(app)/conversaciones/[id]/page.tsx      → panel de clarificación
app/(app)/conversaciones/actions.ts         → respondClarification Server Action
app/(app)/pedidos/page.tsx                  → lista pedidos con filtros
app/(app)/pedidos/actions.ts               → updateOrderStatusAction
app/(app)/catalogo/page.tsx                → productos agrupados con presentaciones anidadas
app/(app)/configuracion/page.tsx           → edición de agent_config
app/(app)/integraciones/page.tsx           → URL webhook + form credenciales
app/(app)/integraciones/actions.ts         → saveWhatsappConfig Server Action
app/(app)/clientes/page.tsx                → lista de contactos con fidelización
app/(app)/clientes/[id]/page.tsx           → detalle con historial de compras
supabase/migrations/                        → 20+ migraciones aplicadas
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
- **Ramas**: `master` recibe merges desde `SP_FECHA`. Rama activa: `SP_17072026`.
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
| Schema pharmacy (no drogueria) | Estándar en inglés para schemas de verticales |
| Bulk insert UNNEST en import_catalog | 10s más rápido que loop fila por fila |
| Flujo consultivo en system_prompt | Requerimiento del cliente post-MVP |
| SKU y stock como datos internos | Nunca se revelan al cliente |
| Refs opacos en check_catalog (Fase 12.2) | El SKU nunca llega al modelo — el AI SDK vuelca todo lo que devuelve un tool al contexto, así que ocultar un dato es no incluirlo en el retorno, no "no mostrarlo en el texto" |
| status: "available" \| "needs_confirmation" en vez de availability enum (Fase 12.2) | El modelo nunca ve in_stock/low_stock/out_of_stock crudo — solo si puede ofrecer la presentación o necesita confirmación del staff |
| Backstop de disponibilidad en close_sale (Fase 12.2) | La regla vive en código, no solo en el prompt: si la presentación no está in_stock, close_sale bloquea la venta y dispara clarificación aunque el modelo intente cerrarla igual |
| Las migraciones ya no tocan agent_config.system_prompt (Fase 12.2) | El cliente lo edita desde /configuracion — evita el drift que hubo entre la migración de Fase 12 (voseo) y el prompt real en BD (neutro, editado a mano) |

---

## Próximos pasos sugeridos

- Cerrar Fase 14: completar pruebas e2e reales del webhook (mensaje real
  recibido → agente responde por WhatsApp → guardado en BD), pendiente desde
  Fase 5 por no haber número real conectado en dev.
- Confirmar que el paso manual de Fase 11 (exponer schema `pharmacy` en
  Supabase hosted) se aplicó en el proyecto de producción.
- Antes de encarar Fase 15 (multi-tenant): preguntar al usuario según lo
  indicado en CLAUDE.md — no introducir `organization_id` sin confirmación.
