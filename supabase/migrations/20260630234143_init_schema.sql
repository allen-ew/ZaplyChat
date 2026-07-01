-- Esquema inicial Droguería Turquesa (MVP single-tenant, single-sede).
-- No incluye organization_id ni branch_id: ver CLAUDE.md / docs/prompt-implementacion.md.

-- staff: extiende auth.users, sin organization_id ni branch_id (single-tenant)
create table public.staff (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  role        text not null default 'staff' check (role in ('owner', 'staff')),
  created_at  timestamptz not null default now()
);

-- whatsapp_config: credenciales únicas del negocio (fila única, no hay multi-tenant)
create table public.whatsapp_config (
  id                      int primary key default 1 check (id = 1),
  phone_number_id         text not null,
  waba_id                 text not null,
  access_token_encrypted  text not null,
  verify_token            text not null,
  app_secret_encrypted    text not null,
  updated_at              timestamptz not null default now()
);

-- agent_config: personalización del agente (fila única)
create table public.agent_config (
  id                              int primary key default 1 check (id = 1),
  system_prompt                   text not null,
  tone                            text not null default 'amable y profesional',
  business_info                   jsonb not null default '{}'::jsonb,
  handoff_message                 text default 'Dame un momento, te comunico con uno de nuestros asesores.',
  wait_message                    text default 'Estamos verificando la información, en breve te respondemos.',
  clarification_timeout_minutes   integer not null default 3,
  updated_at                      timestamptz not null default now()
);

-- catalog_items: catálogo único de productos (sin branch_id en este MVP)
create table public.catalog_items (
  id              uuid primary key default gen_random_uuid(),
  sku             text,
  name            text not null,
  generic_name    text,
  category        text,
  laboratory      text,
  presentation    text,
  stock           integer,
  price           numeric(10, 2) not null,
  last_updated_at timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

-- catalog_alert_config: umbral de stock bajo (fila única o por categoría)
create table public.catalog_alert_config (
  id          uuid primary key default gen_random_uuid(),
  category    text,
  threshold   integer not null default 5,
  created_at  timestamptz not null default now()
);

-- contacts: clientes que han escrito por WhatsApp
create table public.contacts (
  id                  uuid primary key default gen_random_uuid(),
  wa_phone            text not null unique,
  full_name           text,
  delivery_address    text,
  purchase_history    jsonb not null default '[]'::jsonb,
  last_interaction_at timestamptz,
  created_at          timestamptz not null default now()
);

-- conversations: hilo por contacto
create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  contact_id      uuid references public.contacts (id) on delete cascade,
  bot_active      boolean not null default true,
  handoff_reason  text,
  last_message_at timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

-- messages: cada mensaje (entrante o saliente)
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.conversations (id) on delete cascade,
  wa_message_id   text unique,
  direction       text not null check (direction in ('inbound', 'outbound')),
  sender          text not null check (sender in ('contact', 'bot', 'human')),
  content         text,
  raw             jsonb,
  created_at      timestamptz not null default now()
);

-- orders: pedidos cerrados por el agente
create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  contact_id       uuid references public.contacts (id) on delete cascade,
  conversation_id  uuid references public.conversations (id),
  items            jsonb not null,
  total            numeric(10, 2),
  delivery_type    text check (delivery_type in ('pickup', 'delivery')),
  delivery_address text,
  status           text not null default 'pending' check (status in ('pending', 'dispatched', 'completed', 'cancelled')),
  notes            text,
  created_at       timestamptz not null default now()
);

-- human_clarification_requests: loop humano-agente para dudas de stock/precio
create table public.human_clarification_requests (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.conversations (id) on delete cascade,
  product_query   text not null,
  human_response  text,
  status          text not null default 'pending' check (status in ('pending', 'answered', 'timeout')),
  created_at      timestamptz not null default now(),
  answered_at     timestamptz
);

create index messages_conversation_id_idx on public.messages (conversation_id);
create index conversations_contact_id_idx on public.conversations (contact_id);
create index orders_contact_id_idx on public.orders (contact_id);
create index human_clarification_requests_conversation_id_idx on public.human_clarification_requests (conversation_id);
create index catalog_items_sku_idx on public.catalog_items (sku);
