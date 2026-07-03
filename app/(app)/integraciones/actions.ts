"use server";

import { revalidatePath } from "next/cache";
import { encrypt } from "@/lib/crypto";
import { createClient } from "@/lib/supabase/server";

export type SaveWhatsappConfigState = { error?: string; success?: boolean };

export async function saveWhatsappConfig(
  formData: FormData
): Promise<SaveWhatsappConfigState> {
  const phoneNumberId = formData.get("phone_number_id") as string;
  const wabaId = formData.get("waba_id") as string;
  const accessToken = formData.get("access_token") as string;
  const appSecret = formData.get("app_secret") as string;
  const verifyToken = formData.get("verify_token") as string;

  if (!phoneNumberId || !wabaId || !accessToken || !appSecret || !verifyToken) {
    return { error: "Completá todos los campos." };
  }

  let accessTokenEncrypted: string;
  let appSecretEncrypted: string;
  try {
    accessTokenEncrypted = encrypt(accessToken);
    appSecretEncrypted = encrypt(appSecret);
  } catch (err) {
    console.error("saveWhatsappConfig: fallo al cifrar credenciales", {
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return { error: "No se pudo guardar la configuración." };
  }

  const supabase = await createClient();

  try {
    const { error } = await supabase.from("whatsapp_config").upsert({
      id: 1,
      phone_number_id: phoneNumberId,
      waba_id: wabaId,
      access_token_encrypted: accessTokenEncrypted,
      app_secret_encrypted: appSecretEncrypted,
      verify_token: verifyToken,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error("saveWhatsappConfig: fallo el upsert a whatsapp_config", {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
      });
      return { error: "No se pudo guardar la configuración." };
    }
  } catch (err) {
    console.error("saveWhatsappConfig: excepción al hacer upsert a whatsapp_config", {
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return { error: "No se pudo guardar la configuración." };
  }

  revalidatePath("/integraciones");
  return { success: true };
}
