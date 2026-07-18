-- Fase 11: search_catalog pasa a leer pharmacy.products + pharmacy.presentations
-- en vez de la catalog_items plana. Devuelve el producto con sus presentaciones
-- agregadas en un jsonb (is_base primero) para que check_catalog pueda mostrar
-- el precio base y la disponibilidad de cada presentación sin una segunda
-- query. Se mantiene security invoker + search_path = '' + referencias
-- calificadas, misma convención que la versión anterior sobre catalog_items.

-- Postgres no permite cambiar el tipo de retorno de una función existente
-- con CREATE OR REPLACE (42P13) — la versión anterior devolvía columnas de
-- catalog_items, esta devuelve una forma distinta (product_id, ..., jsonb),
-- así que hay que eliminarla primero.
drop function if exists public.search_catalog(text);

create or replace function public.search_catalog(query text)
returns table (
  product_id    uuid,
  sku           text,
  name          text,
  generic_name  text,
  category      text,
  laboratory    text,
  presentations jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p.id,
    p.sku,
    p.name,
    p.generic_name,
    p.category,
    p.laboratory,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'unit_type', pr.unit_type,
          'quantity', pr.quantity,
          'price', pr.price,
          'stock', pr.stock,
          'is_base', pr.is_base
        )
        order by pr.is_base desc
      ) filter (where pr.active),
      '[]'::jsonb
    ) as presentations
  from pharmacy.products p
  left join pharmacy.presentations pr on pr.product_id = p.id
  where p.active
    and (
      extensions.unaccent(p.name) ilike extensions.unaccent('%' || query || '%')
      or extensions.unaccent(p.generic_name) ilike extensions.unaccent('%' || query || '%')
      or extensions.unaccent(p.category) ilike extensions.unaccent('%' || query || '%')
    )
  group by p.id
  limit 10;
$$;
