-- Búsqueda flexible en el catálogo. El Excel de Droguería Turquesa trae
-- categorías inconsistentes (VITAMINA vs VITAMINAS, tildes distintas) y el
-- cliente escribe con plurales y acentos variables. unaccent normaliza los
-- acentos de ambos lados de la comparación para que, por ejemplo,
-- "vitaminas" matchee la categoría "VITAMINA".

-- Supabase instala las extensiones en el schema `extensions` (no en public);
-- por eso el schema se fija acá y la función referencia extensions.unaccent.
create extension if not exists unaccent with schema extensions;

-- search_catalog: reemplaza los 3 .ilike() encadenados del repositorio
-- (lib/repositories/catalog.repository.ts) por una sola pasada con OR sobre
-- name/generic_name/category, comparando sin acentos. security invoker para
-- que el RLS del llamador siga aplicando (el webhook usa service_role y ve
-- todo el catálogo; el dashboard usa la sesión del staff). search_path = '' +
-- referencias calificadas, siguiendo la convención de private.resolve_conversation.
create or replace function public.search_catalog(query text)
returns setof public.catalog_items
language sql
stable
security invoker
set search_path = ''
as $$
  select *
  from public.catalog_items
  where extensions.unaccent(name) ilike extensions.unaccent('%' || query || '%')
     or extensions.unaccent(generic_name) ilike extensions.unaccent('%' || query || '%')
     or extensions.unaccent(category) ilike extensions.unaccent('%' || query || '%')
  limit 10;
$$;
