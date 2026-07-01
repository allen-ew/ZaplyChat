# Droguería Turquesa — Prompt de Implementación (MVP funcional)

> **Versión:** 1.0-MVP — single-tenant, single-sede
> **Base:** Recorte del prompt v3.0 (Ruta B) para tener algo funcional rápido; lo no incluido aquí queda documentado al final como "Fase 2"
> **Estado:** Listo para desarrollo

---

## Contexto del negocio

**Droguería Turquesa** atiende clientes vía WhatsApp con un agente de IA. Para este MVP se construye **una sola sede/catálogo** (aunque el negocio real tenga 4, se centraliza todo en un único inventario por ahora — ver nota de Fase 2).

El agente cubre cuatro funciones:
1. **Atención al cliente** — que la persona se sienta bien atendida, resolver dudas con calidez.
2. **Información de producto** — precio y disponibilidad de medicamentos consultados.
3. **Cierre de venta** — domicilio o recogida en tienda.
4. **Fidelización (básica)** — el agente reconoce si el cliente ya ha comprado antes y usa ese historial para personalizar el trato (sin puntos ni recompensas todavía).

---

## Decisión de arquitectura para este MVP

> ⚠️ Importante para el desarrollador: este prompt **simplifica intencionalmente** el prompt v3.0 original. No construyas multi-sede, no construyas la BD de control SaaS separada, no implementes pgvector/embeddings, no implementes el campo `vertical`. Todo eso se documenta al final en "Fase 2 — no implementar todavía" para que el código de hoy no tenga que romperse después, pero **no debe consumir tiempo de esta fase**.

- **Single-tenant:** este sistema es para Droguería Turquesa, punto. No se modela `organization_id` multi-cliente ni RLS por tenant. Si en el futuro se vende a otro negocio, se hace una migración aparte.
- **Single-sede / catálogo único:** una sola tabla de productos, sin `branch_id`. Si después se necesitan las 4 sedes, se agrega `branch_id` a `catalog_items`, `orders` y `conversations` sin tocar el resto del modelo.
- **Catálogo vía Excel:** carga manual semanal/quincenal de un archivo Excel con SKU, nombre, precio y stock. Sin búsqueda semántica (pgvector) en esta fase — búsqueda por texto (`ilike` / `unaccent` en Postgres) es suficiente para el volumen inicial.
- **Fidelización mínima:** se guarda `purchase_history` en el contacto. El agente, antes de responder, revisa si el contacto tiene compras previas y ajusta el saludo/tono ("Qué gusto verte de nuevo"), pero no hay lógica de puntos.
- **Clarificación humana en tiempo real:** SÍ se incluye desde el MVP — es el mecanismo que evita que el agente prometa stock que no existe. Cuando el agente no tiene certeza sobre disponibilidad exacta, pausa la conversación, le pregunta al staff por el dashboard, y retoma con la respuesta real.

---

## Stack tecnológico (obligatorio)

- **Framework:** Next.js **16.2.6** con App Router y TypeScript en modo `strict`
- **Estilos:** TailwindCSS (v4)
- **Iconos:** Phosphor Icons (`@phosphor-icons/react`)
- **Base de datos + Auth:** Supabase (Postgres + Auth + Row Level Security)
- **IA / orquestación del agente:** Vercel AI SDK 6 (`ai` + `@ai-sdk/anthropic`)
- **Modelo LLM:** Claude Sonnet 4.6 — model string exacto: `claude-sonnet-4-6`
- **WhatsApp:** WhatsApp Cloud API oficial de Meta (Graph API v25.0)
- **Carga de catálogo:** SheetJS (`xlsx`) para parsear el Excel
- **Deploy:** Vercel (serverless / fluid compute, runtime Node.js para webhooks)

### Notas sobre el stack

1. **Next.js 16.2.6**: Server Components por defecto; `"use client"` solo donde haga falta interactividad. El caché ya no es implícito.
2. **WhatsApp Cloud API**: endpoints contra `https://graph.facebook.com/v25.0/{PHONE_NUMBER_ID}/messages`, centralizado en constante `GRAPH_API_VERSION`. Webhook con:
   - `GET /api/webhooks/whatsapp` — verificación.
   - `POST /api/webhooks/whatsapp` — responde **200 inmediatamente**, procesa en background con `after()`.
   - Verificación de firma `X-Hub-Signature-256` (HMAC-SHA256, `APP_SECRET`).
   - Idempotencia por `wa_message_id` (`ON CONFLICT DO NOTHING`).
3. **Vercel AI SDK 6**: `generateText`/`streamText` con `tools` vía `tool({ inputSchema: z.object({...}), execute: ... })`, loop con `stopWhen: stepCountIs(N)`.
4. **Modelo:** `anthropic('claude-sonnet-4-6')`, sin alias.

---

## Arquitectura general

```
[Cliente WhatsApp] ──> [Meta Cloud API] ──webhook──> [Next.js /api/webhooks/whatsapp]
                                                       │
                                                       ├─> Verifica firma HMAC
                                                       ├─> Responde 200 inmediatamente
                                                       └─> after(): procesa en background
                                                             ├─> upsert contact (wa_phone)
                                                             ├─> upsert conversation
                                                             ├─> insert message (idempotente)
                                                             ├─> Si bot_active=true: Agente IA
                                                             │     ├─ tool: check_catalog(query)
                                                             │     ├─ tool: request_human_clarification()
                                                             │     ├─ tool: close_sale()
                                                             │     └─ tool: request_human_handoff()
                                                             └─> Envía respuesta vía Graph API v25.0

[Staff Droguería] ──> [Dashboard Next.js] ──> [Supabase Auth + Postgres]
                       └─ módulos: dashboard, conversaciones, pedidos, catálogo, clientes, configuración
```

---

## Esquema de base de datos (Supabase / Postgres)

Migraciones SQL en `/supabase/migrations/`. RLS habilitado en todas las tablas (políticas simples: cualquier usuario autenticado del staff puede leer/escribir — no hay aislamiento multi-tenant en este MVP).

```sql
-- staff: extiende auth.users, sin organization_id ni branch_id (single-tenant)
staff (
  id          uuid pk references auth.users(id) on delete cascade,
  full_name   text,
  role        text check (role in ('owner','staff')) default 'staff',
  created_at  timestamptz default now()
)

-- whatsapp_config: credenciales únicas (fila única, no hay multi-tenant)
whatsapp_config (
  id                      int pk default 1 check (id = 1),  -- garantiza una sola fila
  phone_number_id         text not null,
  waba_id                 text not null,
  access_token_encrypted  text not null,   -- AES-256-GCM via /lib/crypto.ts
  verify_token            text not null,
  app_secret_encrypted    text not null,
  updated_at              timestamptz default now()
)

-- agent_config: personalización del agente (fila única)
agent_config (
  id               int pk default 1 check (id = 1),
  system_prompt    text not null,
  tone             text not null default 'amable y profesional',
  business_info    jsonb not null default '{}'::jsonb,  -- horarios, dirección, FAQ
  handoff_message  text default 'Dame un momento, te comunico con uno de nuestros asesores.',
  wait_message     text default 'Estamos verificando la información, en breve te respondemos.',
  clarification_timeout_minutes integer not null default 3,
  updated_at       timestamptz default now()
)

-- catalog_items: catálogo único de productos (sin branch_id en este MVP)
catalog_items (
  id              uuid pk default gen_random_uuid(),
  sku             text,
  name            text not null,
  generic_name    text,              -- principio activo
  category        text,              -- analgésico, antibiótico, cosmético, etc.
  laboratory      text,
  presentation    text,              -- '400mg x10 tabletas'
  stock           integer,
  price           numeric(10,2) not null,
  last_updated_at timestamptz default now(),
  created_at      timestamptz default now()
)

-- catalog_alert_config: umbral de stock bajo (fila única o por categoría)
catalog_alert_config (
  id          uuid pk default gen_random_uuid(),
  category    text,       -- null = aplica a todos los items
  threshold   integer not null default 5,
  created_at  timestamptz default now()
)

-- contacts: clientes que han escrito por WhatsApp
contacts (
  id                  uuid pk default gen_random_uuid(),
  wa_phone            text not null unique,    -- E.164: +573001234567
  full_name           text,
  delivery_address    text,                     -- guardada en primer pedido a domicilio
  purchase_history    jsonb default '[]'::jsonb, -- [{order_id, date, items, total}], base de fidelización
  last_interaction_at timestamptz,
  created_at          timestamptz default now()
)

-- conversations: hilo por contacto
conversations (
  id              uuid pk default gen_random_uuid(),
  contact_id      uuid references contacts(id) on delete cascade,
  bot_active      boolean default true,
  handoff_reason  text,
  last_message_at timestamptz default now(),
  created_at      timestamptz default now()
)

-- messages: cada mensaje (entrante o saliente)
messages (
  id              uuid pk default gen_random_uuid(),
  conversation_id uuid references conversations(id) on delete cascade,
  wa_message_id   text unique,
  direction       text check (direction in ('inbound','outbound')) not null,
  sender          text check (sender in ('contact','bot','human')) not null,
  content         text,
  raw             jsonb,
  created_at      timestamptz default now()
)

-- orders: pedidos cerrados por el agente
orders (
  id               uuid pk default gen_random_uuid(),
  contact_id       uuid references contacts(id) on delete cascade,
  conversation_id  uuid references conversations(id),
  items            jsonb not null,   -- [{sku, name, qty, price}]
  total            numeric(10,2),
  delivery_type    text check (delivery_type in ('pickup','delivery')),
  delivery_address text,             -- requerida si delivery_type='delivery'
  status           text check (status in ('pending','dispatched','completed','cancelled')) default 'pending',
  notes            text,
  created_at       timestamptz default now()
)

-- human_clarification_requests: loop humano-agente para dudas de stock/precio
human_clarification_requests (
  id              uuid pk default gen_random_uuid(),
  conversation_id uuid references conversations(id) on delete cascade,
  product_query   text not null,    -- qué pregunta el agente al humano
  human_response  text,
  status          text check (status in ('pending','answered','timeout')) default 'pending',
  created_at      timestamptz default now(),
  answered_at     timestamptz
)
```

---

## Tools del agente (Vercel AI SDK)

- **`check_catalog(query: string)`** — busca en `catalog_items` por nombre/principio activo/categoría (texto, `ilike`/`unaccent`). Devuelve nombre, presentación, precio y una bandera de disponibilidad (`in_stock` / `low_stock` / `out_of_stock` / `unknown`) — **nunca el número exacto de unidades** al cliente.
- **`request_human_clarification(product_query: string)`** — se invoca cuando el stock está por debajo del umbral configurado o el dato no es confiable. Crea una fila en `human_clarification_requests`, envía el `wait_message` al cliente, y pausa la respuesta del agente hasta que el staff conteste desde el dashboard o se cumpla el `clarification_timeout_minutes` (en cuyo caso se reintenta el mensaje de espera o se ofrece handoff).
- **`close_sale(items, delivery_type, delivery_address?)`** — valida que estén todos los datos necesarios, crea el `order`, actualiza `purchase_history` del contacto.
- **`request_human_handoff(reason: string)`** — desactiva `bot_active` en la conversación y notifica al staff.

### Reglas de comportamiento del agente

- Tono cálido, profesional, cercano — el cliente debe sentirse atendido por una persona competente, no por un bot genérico.
- Antes de responder, el agente recibe en el contexto si el contacto tiene `purchase_history` previo; si lo tiene, ajusta el saludo reconociendo que es cliente recurrente (sin exponer datos sensibles de compras pasadas a menos que el cliente pregunte).
- Nunca revela cantidades exactas de stock bajo — siempre dispara `request_human_clarification`.
- No inventa precios ni disponibilidad: si `check_catalog` no encuentra el producto, lo dice claramente y ofrece escalar a un humano.
- Recopila todos los datos necesarios (productos, cantidades, tipo de entrega, dirección si aplica) antes de invocar `close_sale`.

---

## App web (Next.js 16.2.6)

### Estructura de rutas

```
/app
  /(auth)
    /login/page.tsx
  /(app)
    /layout.tsx                     → shell con sidebar
    /dashboard/page.tsx
    /conversaciones/page.tsx
    /conversaciones/[id]/page.tsx
    /pedidos/page.tsx
    /catalogo/page.tsx              → carga de Excel + umbrales
    /clientes/page.tsx              → historial de compras (fidelización)
    /configuracion/page.tsx         → agente, tono, mensajes
    /integraciones/page.tsx         → conectar WhatsApp
  /api
    /webhooks/whatsapp/route.ts
    /catalog/upload/route.ts
```

### Dashboard (`/dashboard`)
KPIs simples: conversaciones de los últimos 30 días, pedidos del período, pedidos pendientes de despacho. Lista de últimas 5 conversaciones.

### Conversaciones (`/conversaciones`)
Lista + detalle tipo chat (Supabase Realtime). Panel de clarificación cuando hay un `human_clarification_requests` pendiente, con campo para que el staff responda. Toggle "Bot activo" por conversación. Input para que el staff escriba como humano.

### Pedidos (`/pedidos`)
Lista de pedidos con filtro por estado y fecha. Botones para cambiar status (`dispatched`, `completed`, `cancelled`).

### Catálogo (`/catalogo`)
Botón para subir Excel (parseo con SheetJS → upsert en `catalog_items` por `sku`). Vista de productos con filtro por categoría y alerta visual de stock bajo. Editor de umbrales (`catalog_alert_config`). Historial de cargas.

### Clientes (`/clientes`)
Lista de contactos con teléfono, nombre, último contacto. Detalle con `purchase_history` — esto **es** la fidelización del MVP: visibilidad de quién ha comprado qué, para que el staff (y el agente) lo tengan en cuenta.

### Configuración (`/configuracion`)
Edita `agent_config`: system prompt, tono, mensajes de handoff/espera, timeout de clarificación, datos del negocio (horarios, dirección). Botón "Probar agente" (sandbox de chat).

### Integraciones (`/integraciones`)
Formulario de credenciales de WhatsApp + botón "Probar conexión" + URL del webhook a copiar.

---

## Notificaciones en tiempo real (dashboard)

Supabase Realtime + Web Audio API, dos canales:
- `orders` INSERT → sonido + notificación de "Nuevo pedido".
- `human_clarification_requests` INSERT → sonido distinto + notificación de "El agente necesita tu ayuda".

Usar Notification API del navegador (con permiso del usuario) para que las alertas se vean aunque la pestaña no esté activa.

---

## Variables de entorno

```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Anthropic
ANTHROPIC_API_KEY=

# Cifrado de tokens en BD
ENCRYPTION_KEY=     # 32 bytes base64, para AES-256-GCM en /lib/crypto.ts

# App
NEXT_PUBLIC_APP_URL=
```

---

## Seguridad y producción

- RLS habilitado en todas las tablas (políticas: solo usuarios autenticados de `staff`).
- Tokens de WhatsApp cifrados con AES-256-GCM (`/lib/crypto.ts`).
- El webhook usa `service_role_key` (no hay sesión de usuario en esa ruta).
- Logs estructurados (JSON) con `wa_message_id`, latencia, errores — nunca contenido de mensajes ni tokens.
- El webhook responde 200 incluso si el procesamiento posterior falla.

---

## Endpoint del webhook de WhatsApp

`/app/api/webhooks/whatsapp/route.ts`, `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`.

```
// GET: verificación estándar (hub.mode, hub.verify_token, hub.challenge)

// POST:
// 1. Leer raw body sin parsear, verificar firma X-Hub-Signature-256
// 2. Responder 200 inmediatamente
// 3. En after():
//    a. Parsear payload, extraer wa_phone, wa_message_id, content
//    b. UPSERT contact por wa_phone
//    c. UPSERT conversation
//    d. INSERT message (ON CONFLICT DO NOTHING por wa_message_id)
//    e. Si bot_active: invocar agente IA con tools
//    f. Enviar respuesta vía Graph API v25.0
//    g. INSERT message outbound
//    h. Log estructurado
```

---

## Plan de implementación sugerido

| Fase | Tareas | Criterio de salida |
|---|---|---|
| 1 | Bootstrap Next.js 16 + Tailwind + Supabase. Migraciones SQL. Auth. | Login funciona |
| 2 | Shell del app, middleware, rutas vacías. | Dashboard navega entre módulos |
| 3 | Integraciones + Webhook GET/POST (solo recibir y guardar). | Mensajes de prueba llegan a BD |
| 4 | Carga de Excel → `catalog_items`. | Subir Excel y ver productos |
| 5 | Agente con `check_catalog` + system prompt base. | Agente responde consultas de precio/disponibilidad |
| 6 | `request_human_clarification` + Realtime/sonido en dashboard + timeout. | Staff responde y el agente retoma |
| 7 | `close_sale` + tabla `orders` + alerta sonora + `/pedidos`. | Pedido se cierra y aparece con alerta |
| 8 | `/conversaciones` con burbujas, toggle bot, mensajes manuales. | Staff puede intervenir manualmente |
| 9 | Fidelización: `purchase_history`, saludo personalizado a recurrentes, `/clientes`. | Segunda consulta del mismo cliente se siente reconocida |
| 10 | Pulido, README, deploy en Vercel. | Sistema desplegado y documentado |

---

## Criterios de aceptación

- Un mensaje de WhatsApp recibe respuesta del agente en menos de 5 segundos en condiciones normales.
- El agente nunca revela el número exacto de unidades cuando hay stock bajo; dispara clarificación humana.
- Si el staff no responde en el timeout configurado, se envía el mensaje de espera automáticamente.
- El pedido aparece en `/pedidos` con alerta sonora en el dashboard.
- Si el staff desactiva el bot en una conversación, el agente deja de responder y los mensajes del cliente se ven en tiempo real en `/conversaciones/[id]`.
- Cambiar el prompt en `/configuracion` afecta la siguiente respuesta del agente.
- Un cliente que ya compró antes recibe un trato distinto (reconocimiento) en su siguiente conversación.

---

## Fase 2 — no implementar todavía (queda documentado para no romper nada después)

Esto es lo que se recorta del prompt v3.0 original y se retoma cuando el MVP esté validado con el cliente real:

- **Multi-sede:** agregar tabla `branches`, columna `branch_id` en `catalog_items`, `orders`, `conversations`, `human_clarification_requests`. El agente preguntaría primero por la sede.
- **Multi-tenant SaaS real:** agregar `organizations` (con `organization_id` en todas las tablas + RLS por tenant), BD de control SaaS separada (`saas_tenants`, `billing`, `plans`), y el campo `vertical` para soportar otros negocios además de droguerías.
- **Búsqueda semántica (pgvector):** embeddings de productos para recomendaciones tipo "no tengo X pero te puedo ofrecer Y" basadas en similitud semántica, no solo texto exacto.
- **Fidelización avanzada:** sistema de puntos/recompensas acumulables, no solo historial visible.
- **Detección de idioma automática** (`detect_language`) si el negocio empieza a atender clientes que no hablan español.

Recomendación: cuando se aborde Fase 2, usar `/mnt/.../drogueria_turquesa_prompt.md` (la versión v3.0 completa) como referencia, ya que ahí está resuelto el modelo de datos multi-sede y multi-tenant en detalle.
