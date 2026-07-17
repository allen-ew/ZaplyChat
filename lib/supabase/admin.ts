import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente con service_role_key: bypasea RLS.
 * Uso exclusivo del webhook de WhatsApp (sin sesión de usuario).
 * No usar en ninguna otra ruta de la app.
 */
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}
