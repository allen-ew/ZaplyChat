-- Carga de catálogo por Excel: catalog_items.sku necesita ser único para
-- poder hacer upsert onConflict('sku') (hoy es nullable y solo tiene un
-- índice no-único). catalog_imports guarda el historial de cargas.

drop index if exists public.catalog_items_sku_idx;

create unique index catalog_items_sku_idx
  on public.catalog_items (sku);

create table public.catalog_imports (
  id              uuid primary key default gen_random_uuid(),
  filename        text not null,
  imported_count  integer not null,
  error_count     integer not null default 0,
  created_at      timestamptz not null default now()
);

alter table public.catalog_imports enable row level security;

create policy "staff full access" on public.catalog_imports
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));
