# ZaplyChat

Plataforma de atención al cliente vía WhatsApp con agente IA. Construida para **Droguería Turquesa** (farmacia en Colombia) como MVP single-tenant.

El agente atiende clientes en WhatsApp con tono cálido, consulta precio y disponibilidad de medicamentos, cierra ventas (domicilio o recogida en tienda), reconoce clientes recurrentes, y pausa para pedir ayuda al staff cuando hay dudas de stock. El staff gestiona todo desde un dashboard web.

---

## Features

- **Agente IA en WhatsApp** — responde consultas, busca productos en el catálogo y cierra ventas automáticamente
- **Clarificación humana** — cuando el stock es incierto, el agente pausa y le pregunta al staff en tiempo real antes de responder al cliente
- **Dashboard de conversaciones** — vista de chat con burbujas, toggle para apagar el bot y tomar el hilo manualmente
- **Cierre de ventas** — el agente recopila productos, cantidad y tipo de entrega, y crea el pedido; el precio siempre se valida contra el catálogo (nunca se confía en el modelo)
- **Catálogo desde Excel** — el staff sube un `.xlsx` y el sistema actualiza el inventario; alertas visuales de stock bajo
- **Fidelización básica** — el agente reconoce clientes recurrentes en el saludo; puede consultar historial de compras si el cliente pregunta
- **Notificaciones en tiempo real** — sonido y alerta de navegador cuando llega un pedido nuevo o el agente necesita ayuda
- **Gestión de pedidos** — lista con filtros por estado y fecha, transiciones de estado con validación server-side

---

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 16.2.6 (App Router, TypeScript strict) |
| Estilos | TailwindCSS v4 |
| Iconos | Phosphor Icons |
| Base de datos | Supabase (Postgres + Auth + RLS + Realtime) |
| IA / agente | Vercel AI SDK 6 + Claude Haiku 4.5 |
| WhatsApp | Meta Cloud API (Graph API v25.0) |
| Catálogo | SheetJS (CDN oficial) |
| Deploy | Vercel |

---

## Arquitectura

```
[Cliente WhatsApp] → [Meta Cloud API] → [POST /api/webhooks/whatsapp]
                                              │
                                              ├─ Verifica firma HMAC-SHA256
                                              ├─ Responde 200 inmediatamente
                                              └─ after(): procesa en background
                                                    ├─ upsert contact / conversation
                                                    ├─ insert message (idempotente por wa_message_id)
                                                    └─ Si bot_active=true: Agente IA
                                                          ├─ tool: check_catalog
                                                          ├─ tool: request_human_clarification
                                                          ├─ tool: close_sale
                                                          ├─ tool: get_purchase_history
                                                          └─ tool: request_human_handoff

[Staff] → [Dashboard Next.js] → [Supabase Auth + Postgres + Realtime]
```

### Modelo de datos

```
staff                         → extiende auth.users
whatsapp_config               → credenciales cifradas (fila única)
agent_config                  → personalización del agente (fila única)
catalog_items                 → productos con stock y precio
catalog_alert_config          → umbrales de stock bajo
catalog_imports               → historial de cargas de Excel
contacts                      → clientes de WhatsApp + purchase_history (jsonb)
conversations                 → hilo por contacto, sesión de 8h
messages                      → mensajes inbound/outbound (contact/bot/human)
orders                        → pedidos cerrados por el agente
human_clarification_requests  → loop humano-agente para dudas de stock
```

RLS habilitado en todas las tablas. Tokens de WhatsApp cifrados con AES-256-GCM.

---

## Correr localmente

### Requisitos

- Node.js 20+
- pnpm
- Cuenta en [Supabase](https://supabase.com)
- Cuenta en [Anthropic](https://console.anthropic.com)
- Cuenta de Meta for Developers con WhatsApp Cloud API configurada

### 1. Clonar e instalar

```bash
git clone https://github.com/tu-usuario/zaplychat.git
cd zaplychat
pnpm install
```

### 2. Variables de entorno

Copiá `.env.example` a `.env.local` y completá los valores:

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=         # URL de tu proyecto Supabase
NEXT_PUBLIC_SUPABASE_ANON_KEY=    # Anon key de Supabase
SUPABASE_SERVICE_ROLE_KEY=        # Service role key (solo para el webhook)
ANTHROPIC_API_KEY=                # API key de Anthropic
ENCRYPTION_KEY=                   # 32 bytes en base64 para cifrar tokens de WhatsApp
NEXT_PUBLIC_APP_URL=              # URL pública de la app (ej. https://tu-app.vercel.app)
```

Para generar `ENCRYPTION_KEY`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 3. Migraciones de base de datos

```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase db push
```

### 4. Correr en desarrollo

```bash
pnpm dev
```

La app queda en `http://localhost:3000`.

### 5. Configurar WhatsApp

1. Entrá a `/integraciones` en el dashboard
2. Completá las credenciales de Meta for Developers (Phone Number ID, WABA ID, Access Token, App Secret, Verify Token)
3. Copiá la URL del webhook que aparece en la página
4. Configurá esa URL en tu app de Meta for Developers

---

## Estructura del proyecto

```
app/
  (auth)/login/          → autenticación
  (app)/
    dashboard/           → KPIs y últimas conversaciones
    conversaciones/      → bandeja de atención con chat en tiempo real
    pedidos/             → gestión de pedidos
    catalogo/            → carga de Excel y vista de productos
    clientes/            → historial de compras y fidelización
    configuracion/       → personalización del agente
    integraciones/       → configuración de WhatsApp
  api/
    webhooks/whatsapp/   → GET verificación + POST webhook
    catalog/upload/      → parseo y carga de Excel

lib/
  agent/                 → runAgent, tools, system prompt
  repositories/          → todas las queries (Repository Pattern)
  whatsapp/              → config cifrada + envío de mensajes
  crypto.ts              → AES-256-GCM
  logger.ts              → logs estructurados

supabase/migrations/     → historial completo de migraciones SQL
```

---

## Decisiones técnicas relevantes

- **Claude Haiku 4.5** en vez de Sonnet — 4x más barato, suficiente para el volumen del MVP
- **SheetJS desde CDN oficial** — el paquete npm tiene CVEs conocidos
- **Repository Pattern** — todas las queries en `lib/repositories/`, nunca inline
- **Event-driven stateless** para clarificaciones — no bloquea `after()` en Vercel serverless
- **Precio cruzado con catálogo en `close_sale`** — el modelo nunca determina el precio final
- **`unaccent` en búsqueda de catálogo** — maneja tildes y categorías inconsistentes del Excel real
- **Sesión de conversación de 8h** — `resolve_conversation()` reutiliza la conversación activa o crea una nueva

---

## Seguridad

- Tokens de WhatsApp cifrados con AES-256-GCM en BD, nunca en texto plano
- Firma HMAC-SHA256 verificada en cada request al webhook
- `service_role_key` usada solo en el webhook (no tiene sesión de usuario)
- Rate limiting por IP en el webhook
- Logs sin contenido de mensajes ni datos personales — solo IDs y latencias
- Sanitización de mensajes del cliente antes de incluirlos en el contexto del agente

---

## Licencia

MIT
