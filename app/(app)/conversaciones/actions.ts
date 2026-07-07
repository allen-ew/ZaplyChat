"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { runAgentTurn } from "@/lib/agent/run-turn";
import { extractErrorMessage } from "@/lib/utils/errors";
import {
  getClarificationById,
  getConversationWithContact,
  updateClarificationAnswered,
} from "@/lib/repositories/clarifications.repository";

export type RespondClarificationState = { error?: string; success?: boolean };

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
