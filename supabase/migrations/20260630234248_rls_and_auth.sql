-- RLS, helper de pertenencia a staff y alta automática de staff al crear un usuario.

create schema if not exists private;

-- is_staff(): evita la recursión de RLS al chequear pertenencia desde las
-- políticas de las demás tablas. SECURITY DEFINER en schema privado (no
-- expuesto vía Data API) con chequeo de auth.uid() adentro.
create or replace function private.is_staff()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.staff where id = (select auth.uid())
  );
$$;

-- handle_new_user(): da de alta automáticamente en staff a todo usuario
-- creado en Supabase Auth. No hay registro público en este MVP, así que
-- cualquier usuario creado en Auth es staff.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.staff (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- RLS habilitado en todas las tablas, sin excepción.
alter table public.staff enable row level security;
alter table public.whatsapp_config enable row level security;
alter table public.agent_config enable row level security;
alter table public.catalog_items enable row level security;
alter table public.catalog_alert_config enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.orders enable row level security;
alter table public.human_clarification_requests enable row level security;

-- staff: cada usuario ve y edita únicamente su propia fila (sin recursión).
create policy "staff select own row"
  on public.staff for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "staff update own row"
  on public.staff for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Resto de tablas: cualquier usuario autenticado que pertenezca a staff
-- puede leer/escribir. No hay aislamiento multi-tenant en este MVP.
create policy "staff full access" on public.whatsapp_config
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.agent_config
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.catalog_items
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.catalog_alert_config
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.contacts
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.conversations
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.messages
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.orders
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "staff full access" on public.human_clarification_requests
  for all to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- Seed mínimo: configuración default del agente y umbral global de alerta.
-- whatsapp_config no se seedea (sus credenciales son not null y se cargan
-- desde Integraciones en una fase posterior).
insert into public.agent_config (id, system_prompt)
values (
  1,
  'Sos el asistente de atención al cliente de Droguería Turquesa. Tono cálido, profesional y cercano.'
)
on conflict (id) do nothing;

insert into public.catalog_alert_config (category, threshold)
values (null, 5);
