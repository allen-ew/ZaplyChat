-- Los GRANTs base de Postgres (distintos de las políticas RLS) no estaban
-- aplicados en este proyecto: cualquier INSERT/UPDATE fallaba con
-- "permission denied for schema public" (42501) *antes* de que RLS llegara
-- a evaluarse, sin importar la política. RLS sigue siendo la barrera real
-- de acceso por fila; estos GRANTs solo habilitan la operación a nivel de
-- schema/tabla.
--
-- Se excluye deliberadamente el rol anon: ninguna política de este
-- proyecto usa "to anon" (todas son "to authenticated"), así que hoy no lo
-- necesita, y otorgarle GRANT igual dejaría una segunda capa de riesgo si
-- alguna migración futura deshabilita RLS en una tabla por error.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public
  to authenticated, service_role;

grant usage, select on all sequences in schema public
  to authenticated, service_role;

-- Para que las tablas creadas por migraciones futuras hereden los mismos
-- privilegios sin tener que repetir este GRANT cada vez.
alter default privileges in schema public
  grant select, insert, update, delete on tables
  to authenticated, service_role;

alter default privileges in schema public
  grant usage, select on sequences
  to authenticated, service_role;
