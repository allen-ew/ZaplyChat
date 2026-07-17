-- Fase 11 (perf, finding #6 del code-review): import_catalog pasa de un loop
-- plpgsql fila por fila (~9000 INSERTs secuenciales para el catálogo real de
-- ~2200 productos con presentaciones) a dos upserts bulk vía
-- jsonb_array_elements + INSERT ... SELECT, reduciendo la importación a 2
-- statements set-based en vez de miles de round-trips dentro del loop.
--
-- Mismo payload jsonb y misma firma (returns table (imported_products,
-- imported_presentations)) que la versión anterior — el código TypeScript
-- (lib/repositories/catalog.repository.ts, importCatalog) no cambia.
--
-- Trade-off aceptado: a diferencia del loop anterior, si el payload trae dos
-- presentaciones del mismo producto con el mismo unit_type, Postgres
-- rechaza el INSERT completo con "ON CONFLICT DO UPDATE command cannot
-- affect row a second time" en vez de sobreescribir en silencio fila por
-- fila. Es el comportamiento correcto (falla ruidoso en vez de pérdida
-- silenciosa de datos) pero es un cambio de comportamiento respecto al loop.
-- No debería dispararse en la práctica: parse.ts ya garantiza sku único por
-- payload y, desde el fix del finding #2, unit_type por defecto distinto
-- para fila base ("und") vs variante ("unidad") evita la colisión más común.
create or replace function public.import_catalog(payload jsonb)
returns table (imported_products integer, imported_presentations integer)
language sql
security invoker
set search_path = ''
as $$
  with input_products as (
    select
      (elem ->> 'sku') as sku,
      (elem ->> 'name') as name,
      (elem ->> 'generic_name') as generic_name,
      (elem ->> 'category') as category,
      (elem ->> 'laboratory') as laboratory,
      (elem ->> 'barcode') as barcode,
      coalesce((elem ->> 'active')::boolean, true) as active,
      coalesce(elem -> 'presentations', '[]'::jsonb) as presentations
    from jsonb_array_elements(coalesce(payload, '[]'::jsonb)) as elem
  ),
  upserted_products as (
    insert into pharmacy.products (
      sku, name, generic_name, category, laboratory, barcode, active, last_updated_at
    )
    select sku, name, generic_name, category, laboratory, barcode, active, now()
    from input_products
    on conflict (sku) do update set
      name            = excluded.name,
      generic_name    = excluded.generic_name,
      category        = excluded.category,
      laboratory      = excluded.laboratory,
      barcode         = excluded.barcode,
      active          = excluded.active,
      last_updated_at = now()
    returning id, sku
  ),
  input_presentations as (
    select
      up.id as product_id,
      (pres ->> 'unit_type') as unit_type,
      coalesce((pres ->> 'quantity')::integer, 1) as quantity,
      coalesce((pres ->> 'price')::numeric, 0) as price,
      (pres ->> 'stock')::integer as stock,
      coalesce((pres ->> 'is_base')::boolean, false) as is_base,
      coalesce((pres ->> 'active')::boolean, true) as active
    from input_products ip
    join upserted_products up on up.sku = ip.sku
    cross join lateral jsonb_array_elements(ip.presentations) as pres
  ),
  upserted_presentations as (
    insert into pharmacy.presentations (
      product_id, unit_type, quantity, price, stock, is_base, active, last_updated_at
    )
    select product_id, unit_type, quantity, price, stock, is_base, active, now()
    from input_presentations
    on conflict (product_id, unit_type) do update set
      quantity        = excluded.quantity,
      price           = excluded.price,
      stock           = excluded.stock,
      is_base         = excluded.is_base,
      active          = excluded.active,
      last_updated_at = now()
    returning 1
  )
  select
    (select count(*)::integer from upserted_products),
    (select count(*)::integer from upserted_presentations);
$$;
