-- Fase 11: import_catalog reemplaza el upsert directo sobre catalog_items.
-- Recibe el catálogo ya agrupado por producto (lib/catalog/parse.ts arma
-- ParsedProduct[] con sus presentations[] a partir de las filas del Excel) y
-- hace el upsert de products + presentations en una sola transacción
-- plpgsql, para no dejar un producto sin sus presentaciones si algo falla a
-- mitad de camino. security invoker: corre con el rol de quien sube el
-- Excel (staff autenticado desde el dashboard), así que las políticas RLS
-- "staff full access" de pharmacy.products/presentations siguen aplicando.
--
-- Limitación conocida (aceptada para Fase 11): es un upsert sin poda. Si una
-- presentación deja de aparecer en un Excel más nuevo, la fila vieja queda
-- en BD (mismo comportamiento que tenía el upsert de catalog_items). No se
-- resuelve acá — ver comentario equivalente en
-- lib/repositories/catalog.repository.ts (importCatalog).
create or replace function public.import_catalog(payload jsonb)
returns table (imported_products integer, imported_presentations integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  product_record jsonb;
  presentation_record jsonb;
  v_product_id uuid;
  v_products_count integer := 0;
  v_presentations_count integer := 0;
begin
  for product_record in select * from jsonb_array_elements(payload)
  loop
    insert into pharmacy.products (
      sku, name, generic_name, category, laboratory, barcode, active, last_updated_at
    )
    values (
      product_record ->> 'sku',
      product_record ->> 'name',
      product_record ->> 'generic_name',
      product_record ->> 'category',
      product_record ->> 'laboratory',
      product_record ->> 'barcode',
      coalesce((product_record ->> 'active')::boolean, true),
      now()
    )
    on conflict (sku) do update set
      name            = excluded.name,
      generic_name    = excluded.generic_name,
      category        = excluded.category,
      laboratory      = excluded.laboratory,
      barcode         = excluded.barcode,
      active          = excluded.active,
      last_updated_at = now()
    returning id into v_product_id;

    v_products_count := v_products_count + 1;

    for presentation_record in
      select * from jsonb_array_elements(coalesce(product_record -> 'presentations', '[]'::jsonb))
    loop
      insert into pharmacy.presentations (
        product_id, unit_type, quantity, price, stock, is_base, active, last_updated_at
      )
      values (
        v_product_id,
        presentation_record ->> 'unit_type',
        coalesce((presentation_record ->> 'quantity')::integer, 1),
        coalesce((presentation_record ->> 'price')::numeric, 0),
        (presentation_record ->> 'stock')::integer,
        coalesce((presentation_record ->> 'is_base')::boolean, false),
        coalesce((presentation_record ->> 'active')::boolean, true),
        now()
      )
      on conflict (product_id, unit_type) do update set
        quantity        = excluded.quantity,
        price           = excluded.price,
        stock           = excluded.stock,
        is_base         = excluded.is_base,
        active          = excluded.active,
        last_updated_at = now();

      v_presentations_count := v_presentations_count + 1;
    end loop;
  end loop;

  return query select v_products_count, v_presentations_count;
end;
$$;
