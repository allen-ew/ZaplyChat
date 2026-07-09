"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { runAgentTurn } from "@/lib/agent/run-turn";
import { extractErrorMessage } from "@/lib/utils/errors";
import {
  dismissClarification as dismissClarificationRepo,
  getClarificationById,
  getConversationWithContact,
  updateClarificationAnswered,
} from "@/lib/repositories/clarifications.repository";
import type { ClarificationStatus } from "@/lib/types/clarification";
import {
  getConversationDetail,
  updateBotActive,
} from "@/lib/repositories/conversations.repository";
import { insertOutboundMessage } from "@/lib/repositories/messages.repository";
import { getWhatsappConfig } from "@/lib/whatsapp/config";
import { sendWhatsappText } from "@/lib/whatsapp/send";

export type RespondClarificationState = { error?: string; success?: boolean };
export type SendManualMessageState = { error?: string; success?: boolean };

export async function respondClarification(
  clarificationId: string,
  humanResponse: string
): Promise<RespondClarificationState> {
  if (!humanResponse.trim()) {
    return { error: "Escribí una respuesta." };
  }

  const supabase = await createClient();

  const { data: clarification, error: fetchError } = await getClarificationById(
    supabase,
    clarificationId
  );

  if (fetchError || !clarification) {
    console.error("respondClarification: fallo al leer human_clarification_requests", {
      message: fetchError?.message,
      details: fetchError?.details,
      hint: fetchError?.hint,
      code: fetchError?.code,
    });
    return { error: "No se pudo guardar la respuesta." };
  }

  // El cron de pg_cron puede haber marcado la fila 'timeout' entre que se
  // renderizó el formulario y que el staff envió la respuesta. Se chequea
  // el status explícitamente en vez de dejar que el flujo siga y falle más
  // abajo con un error genérico.
  const status = clarification.status as ClarificationStatus;
  if (status === "timeout") {
    return {
      error: "Esta solicitud venció, el tiempo de espera se cumplió. Podés retomar la conversación manualmente.",
    };
  }
  if (status === "answered") {
    return { error: "Esta solicitud ya fue respondida." };
  }
  if (status !== "pending") {
    console.error("respondClarification: status inesperado en human_clarification_requests", {
      status: clarification.status,
    });
    return { error: "No se pudo guardar la respuesta." };
  }

  const { data: conversation, error: conversationError } = await getConversationWithContact(
    supabase,
    clarification.conversation_id
  );

  // Sin tipos generados de Supabase, el embed de una FK to-one se tipa como
  // array aunque en runtime sea un solo objeto — se toma el primero.
  const contact = Array.isArray(conversation?.contacts)
    ? conversation.contacts[0]
    : conversation?.contacts;

  if (conversationError || !contact) {
    console.error("respondClarification: fallo al leer la conversación o el contacto", {
      message: conversationError?.message,
    });
    return { error: "No se pudo retomar la conversación." };
  }

  // La fila se marca 'answered' recién si runAgentTurn termina bien — si
  // falla (ej. el envío por WhatsApp), la fila sigue 'pending' y el staff
  // puede reintentar el mismo formulario en vez de quedar sin forma de
  // recuperarse.
  try {
    await runAgentTurn({
      supabase,
      conversationId: clarification.conversation_id,
      to: contact.wa_phone,
      contact: { id: contact.id, purchase_history: contact.purchase_history },
      incomingMessage: `[Respuesta del staff]: ${humanResponse}`,
      resumeContext: {
        productQuery: clarification.product_query,
        humanResponse,
      },
      resolvingClarificationId: clarificationId,
    });
  } catch (err) {
    console.error("respondClarification: fallo al retomar el agente", {
      message: extractErrorMessage(err),
    });
    return { error: "No se pudo enviar la respuesta al cliente. Volvé a intentar." };
  }

  const { error: updateError } = await updateClarificationAnswered(supabase, {
    clarificationId,
    humanResponse,
  });

  if (updateError) {
    console.error("respondClarification: fallo al marcar la clarificación como answered", {
      message: updateError.message,
      details: updateError.details,
      hint: updateError.hint,
      code: updateError.code,
    });
    return { error: "Se envió la respuesta al cliente, pero no se pudo actualizar el estado." };
  }

  revalidatePath(`/conversaciones/${clarification.conversation_id}`);
  return { success: true };
}

export type DismissClarificationState = { error?: string; success?: boolean };

/**
 * Descarta una clarificación vencida sin responder al cliente. Solo aplica
 * a filas 'timeout' (guard .eq("status", "timeout") en el repositorio) —
 * si el staff llega a responder justo antes de descartar, el update no
 * afecta ninguna fila y se lo tratamos como error para que no piense que
 * se descartó cuando en realidad ya fue respondida.
 */
export async function dismissClarification(
  clarificationId: string,
  conversationId: string
): Promise<DismissClarificationState> {
  const supabase = await createClient();

  const { data, error } = await dismissClarificationRepo(supabase, clarificationId);

  if (error) {
    console.error("dismissClarification: fallo al descartar la clarificación", {
      message: error.message,
      details: error.details,
      hint: error.hint,
      code: error.code,
    });
    return { error: "No se pudo descartar la consulta." };
  }

  if (!data || data.length === 0) {
    return { error: "Esta consulta ya no está vencida — revisá la conversación." };
  }

  revalidatePath(`/conversaciones/${conversationId}`);
  return { success: true };
}

export async function setBotActive(
  conversationId: string,
  active: boolean
): Promise<{ error?: string; success?: boolean }> {
  const supabase = await createClient();

  const { error } = await updateBotActive(supabase, conversationId, active);

  if (error) {
    console.error("setBotActive: fallo al actualizar bot_active", {
      message: error.message,
      details: error.details,
      hint: error.hint,
      code: error.code,
    });
    return { error: "No se pudo actualizar el estado del bot." };
  }

  revalidatePath(`/conversaciones/${conversationId}`);
  revalidatePath("/conversaciones");
  return { success: true };
}

export async function sendManualMessage(
  conversationId: string,
  content: string
): Promise<SendManualMessageState> {
  if (!content.trim()) {
    return { error: "Escribí un mensaje." };
  }

  const supabase = await createClient();

  const whatsappConfig = await getWhatsappConfig(supabase);
  if (!whatsappConfig) {
    return { error: "WhatsApp no está configurado." };
  }

  const { data: conversation, error: conversationError } = await getConversationDetail(
    supabase,
    conversationId
  );

  // Sin tipos generados de Supabase, el embed de una FK to-one se tipa como
  // array aunque en runtime sea un solo objeto — se toma el primero.
  const contact = Array.isArray(conversation?.contacts)
    ? conversation.contacts[0]
    : conversation?.contacts;

  if (conversationError || !contact) {
    console.error("sendManualMessage: fallo al leer la conversación o el contacto", {
      message: conversationError?.message,
    });
    return { error: "No se pudo retomar la conversación." };
  }

  // Guarda del lado servidor: el input manual solo se muestra en la UI
  // cuando el bot está desactivado, pero esa es una restricción de cliente.
  // Se revalida acá para evitar mensajes manuales concurrentes con el agente
  // si la action se invoca directamente o hay una condición de carrera.
  if (conversation?.bot_active) {
    return { error: "Desactivá el bot antes de escribir manualmente." };
  }

  let waMessageId: string;
  let raw: unknown;

  try {
    const sent = await sendWhatsappText({
      phoneNumberId: whatsappConfig.phoneNumberId,
      accessToken: whatsappConfig.accessToken,
      to: contact.wa_phone,
      body: content,
    });
    waMessageId = sent.waMessageId;
    raw = sent.raw;
  } catch (err) {
    console.error("sendManualMessage: fallo al enviar por WhatsApp", {
      message: extractErrorMessage(err),
    });
    return { error: "No se pudo enviar el mensaje por WhatsApp." };
  }

  const { error: outboundError } = await insertOutboundMessage(supabase, {
    conversationId,
    waMessageId,
    content,
    raw,
    sender: "human",
  });

  if (outboundError) {
    console.error("sendManualMessage: fallo al guardar el mensaje saliente", {
      message: outboundError.message,
      details: outboundError.details,
      hint: outboundError.hint,
      code: outboundError.code,
    });
    return { error: "El mensaje se envió pero no se pudo guardar." };
  }

  const { error: lastMessageAtError } = await supabase
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversationId);

  if (lastMessageAtError) {
    console.error("sendManualMessage: fallo al actualizar last_message_at", {
      message: lastMessageAtError.message,
      details: lastMessageAtError.details,
      hint: lastMessageAtError.hint,
      code: lastMessageAtError.code,
    });
  }

  revalidatePath(`/conversaciones/${conversationId}`);
  return { success: true };
}
