import type { SupabaseClient } from "@supabase/supabase-js";

export type WhatsappConfigRow = {
  phone_number_id: string;
  waba_id: string;
  access_token_encrypted: string;
  app_secret_encrypted: string;
  verify_token: string;
};

export type UpsertWhatsappConfigInput = {
  phoneNumberId: string;
  wabaId: string;
  accessTokenEncrypted: string;
  appSecretEncrypted: string;
  verifyToken: string;
};

export async function getWhatsappConfigRow(supabase: SupabaseClient) {
  return supabase
    .from("whatsapp_config")
    .select(
      "phone_number_id, waba_id, access_token_encrypted, app_secret_encrypted, verify_token"
    )
    .eq("id", 1)
    .maybeSingle();
}

export async function getWhatsappConfigExists(supabase: SupabaseClient) {
  return supabase.from("whatsapp_config").select("id").eq("id", 1).maybeSingle();
}

export async function upsertWhatsappConfig(
  supabase: SupabaseClient,
  input: UpsertWhatsappConfigInput
) {
  return supabase.from("whatsapp_config").upsert({
    id: 1,
    phone_number_id: input.phoneNumberId,
    waba_id: input.wabaId,
    access_token_encrypted: input.accessTokenEncrypted,
    app_secret_encrypted: input.appSecretEncrypted,
    verify_token: input.verifyToken,
    updated_at: new Date().toISOString(),
  });
}
