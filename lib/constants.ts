// Prefijo que marca un mensaje entrante como imagen en `messages.content`
// (ver app/api/webhooks/whatsapp/route.ts y message-list.tsx). Vive acá
// (no en lib/whatsapp/media.ts) para poder importarse desde componentes
// cliente sin arrastrar lógica de servidor de WhatsApp.
export const IMAGE_CONTENT_PREFIX = "[imagen]";
