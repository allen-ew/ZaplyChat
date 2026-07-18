-- Fase 11: rediseño del catálogo. El Excel de Droguería Turquesa repite el
-- mismo id_producto en varias filas: una fila base (precio real) y filas
-- variante "***" (blister/unidad/caja, con la cantidad de unidades base
-- entre paréntesis en el nombre, P.Venta = 0). catalog_items es plana y
-- hoy se queda con la última fila de cada sku, perdiendo el precio real
-- cuando una variante aparece después de la base. Este schema separa
-- producto (pharmacy.products) de sus presentaciones (pharmacy.presentations)
-- para no perder esa información.
--
-- catalog_items NO se elimina — se mantiene durante la transición.
--
-- Nombre del schema en inglés (convención del proyecto desde Fase 11, ver
-- CLAUDE.md): pharmacy, no drogueria. organization_id queda diferido a
-- Fase 14 (CLAUDE.md exige preguntar antes de introducirlo; el usuario
-- confirmó no agregarlo todavía).

create schema if not exists pharmacy;

grant usage on schema pharmacy to authenticated, service_role;

create table pharmacy.products (
  id              uuid primary key default gen_random_uuid(),
  sku             text not null,
  name            text not null,
  generic_name    text,
  category        text,
  laboratory      text,
  barcode         text,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  last_updated_at timestamptz not null default now()
);

-- Conflict target del upsert de import_catalog (un producto por sku).
create unique index products_sku_idx on pharmacy.products (sku);

create table pharmacy.presentations (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references pharmacy.products (id) on delete cascade,
  unit_type       text not null,
  quantity        integer not null default 1,
  price           numeric(10, 2) not null default 0,
  stock           integer,
  is_base         boolean not null default false,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  last_updated_at timestamptz not null default now()
);

-- Conflict target del upsert de import_catalog. Verificado contra el Excel
-- real (6748 filas, 458 productos con presentaciones múltiples): ningún
-- producto repite unit_type con distinta cantidad, así que (product_id,
-- unit_type) alcanza sin necesitar quantity en el índice.
create unique index presentations_product_unit_idx
  on pharmacy.presentations (product_id, unit_type);

create index presentations_product_id_idx on pharmacy.presentations (product_id);

alter table pharmacy.products enable row level security;
alter table pharmacy.presentations enable row level security;

create policy "staff full access" on pharmacy.products
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on pharmacy.presentations
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- Los GRANTs de 20260702050930_grant_schema_privileges.sql están scoped a
-- "schema public" — un schema nuevo no hereda nada de eso, hay que repetirlo.
grant select, insert, update, delete on all tables in schema pharmacy
  to authenticated, service_role;

grant usage, select on all sequences in schema pharmacy
  to authenticated, service_role;

alter default privileges in schema pharmacy
  grant select, insert, update, delete on tables
  to authenticated, service_role;

alter default privileges in schema pharmacy
  grant usage, select on sequences
  to authenticated, service_role;
