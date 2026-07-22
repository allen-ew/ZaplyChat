export const GRAPH_API_VERSION = "v25.0";

export async function sendWhatsappText({
  phoneNumberId,
  accessToken,
  to,
  body,
}: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
}): Promise<{ waMessageId: string; raw: unknown }> {
  const response = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    }
  );

  const raw = await response.json();

  if (!response.ok) {
    // No exponer el access_token en el error/log.
    throw new Error(
      `WhatsApp Graph API respondió ${response.status} al enviar el mensaje.`
    );
  }

  const waMessageId = raw?.messages?.[0]?.id;
  if (!waMessageId) {
    throw new Error("WhatsApp Graph API no devolvió un wa_message_id.");
  }

  return { waMessageId, raw };
}
