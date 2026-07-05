import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt } from "@/lib/crypto";

export type WhatsappConfig = {
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
};

/**
 * Lee whatsapp_config desde BD en cada llamada (sin cache indefinido) para
 * que la rotación de credenciales desde el dashboard tenga efecto inmediato.
 * Acepta el cliente Supabase como parámetro: el webhook pasa el admin client
 * (sin sesión), el resume desde el dashboard pasa el cliente de sesión del
 * staff (RLS ya permite leer whatsapp_config) — nunca cachea `service_role`
 * fuera del webhook.
 */
export async function getWhatsappConfig(
  supabase: SupabaseClient
): Promise<WhatsappConfig | null> {
  const { data, error } = await supabase
    .from("whatsapp_config")
    .select(
      "phone_number_id, waba_id, access_token_encrypted, app_secret_encrypted, verify_token"
    )
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  try {
    return {
      phoneNumberId: data.phone_number_id,
      wabaId: data.waba_id,
      accessToken: decrypt(data.access_token_encrypted),
      appSecret: decrypt(data.app_secret_encrypted),
      verifyToken: data.verify_token,
    };
  } catch (err) {
    // No exponer el ciphertext en el log — solo el motivo del fallo.
    console.error(
      JSON.stringify({
        event: "whatsapp_config_decrypt_error",
        error: err instanceof Error ? err.message : "unknown",
        ts: new Date().toISOString(),
      })
    );
    return null;
  }
}
