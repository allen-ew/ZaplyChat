-- append_purchase_history es SECURITY DEFINER y corre con los privilegios
-- del dueño, saltándose la policy "staff full access" de contacts (que
-- valida private.is_staff()). Se le otorgó EXECUTE a `authenticated` además
-- de `service_role` porque close_sale corre tanto desde el webhook (admin
-- client) como desde el resume del dashboard (cliente de sesión del staff —
-- ver lib/agent/run-turn.ts), así que no se puede restringir el grant a
-- service_role sin romper ese segundo flujo.
--
-- Se agrega el mismo chequeo que ya hacen las policies RLS explícitamente
-- dentro de la función, para que la elevación de privilegios de
-- SECURITY DEFINER no sea la única barrera: hoy todo authenticated es staff
-- (ver handle_new_user()), pero si en el futuro existe un rol authenticated
-- no-staff, esta función ya no le da acceso de escritura libre a contacts.

create or replace function public.append_purchase_history(
  p_contact_id uuid,
  p_entry jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- El webhook llama con el admin client (service_role_key estático, sin JWT
  -- de usuario), así que auth.uid() es null y private.is_staff() da false
  -- para ese caller legítimo — se permite explícitamente vía auth.role().
  if not (private.is_staff() or auth.role() = 'service_role') then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  update public.contacts
  set purchase_history = coalesce(purchase_history, '[]'::jsonb) || jsonb_build_array(p_entry)
  where id = p_contact_id;
end;
$$;

notify pgrst, 'reload schema';
