"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { updateAgentConfig } from "@/lib/repositories/agent-config.repository";

export type SaveAgentConfigState = { error?: string; success?: boolean };

export async function saveAgentConfig(
  formData: FormData
): Promise<SaveAgentConfigState> {
  const systemPrompt = formData.get("system_prompt") as string;
  const tone = formData.get("tone") as string;
  const handoffMessage = formData.get("handoff_message") as string;
  const waitMessage = formData.get("wait_message") as string;
  const timeoutRaw = formData.get("clarification_timeout_minutes") as string;
  const businessInfoRaw = formData.get("business_info") as string;

  if (!systemPrompt?.trim() || !tone?.trim() || !handoffMessage?.trim() || !waitMessage?.trim()) {
    return { error: "Completá todos los campos de texto." };
  }

  const clarificationTimeoutMinutes = Number(timeoutRaw);
  if (!Number.isFinite(clarificationTimeoutMinutes) || clarificationTimeoutMinutes <= 0) {
    return { error: "El timeout de clarificación debe ser un número mayor a 0." };
  }

  let businessInfo: unknown;
  try {
    businessInfo = businessInfoRaw?.trim() ? JSON.parse(businessInfoRaw) : {};
  } catch {
    return { error: "La información del negocio debe ser un JSON válido." };
  }

  const supabase = await createClient();

  const { error } = await updateAgentConfig(supabase, {
    systemPrompt,
    tone,
    handoffMessage,
    waitMessage,
    clarificationTimeoutMinutes,
    businessInfo,
  });

  if (error) {
    console.error("saveAgentConfig: fallo el update de agent_config", {
      message: error.message,
      details: error.details,
      hint: error.hint,
      code: error.code,
    });
    return { error: "No se pudo guardar la configuración." };
  }

  revalidatePath("/configuracion");
  return { success: true };
}
