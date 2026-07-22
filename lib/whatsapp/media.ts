import { GRAPH_API_VERSION } from "@/lib/whatsapp/send";

const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

export async function getMediaUrl(
  mediaId: string,
  accessToken: string
): Promise<{ url: string; mimeType: string }> {
  const response = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const raw = await response.json();

  if (!response.ok) {
    // No exponer el access_token en el error/log.
    throw new Error(`WhatsApp Graph API respondió ${response.status} al resolver el media.`);
  }

  const url = raw?.url;
  const mimeType = raw?.mime_type;
  if (!url || !mimeType) {
    throw new Error("WhatsApp Graph API no devolvió url/mime_type para el media.");
  }

  return { url, mimeType };
}

export async function downloadMedia(url: string, accessToken: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    // No exponer el access_token en el error/log.
    throw new Error(`WhatsApp Graph API respondió ${response.status} al descargar el media.`);
  }

  const buffer = await response.arrayBuffer();

  if (buffer.byteLength > MAX_MEDIA_BYTES) {
    throw new Error("Media descargado excede el tamaño máximo permitido (5MB).");
  }

  return Buffer.from(buffer).toString("base64");
}
