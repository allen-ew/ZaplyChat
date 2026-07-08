const MAX_MESSAGE_LENGTH = 2000;

// Defensa contra prompt injection: recorta longitud y quita caracteres de
// control antes de que texto de origen incierto (mensajes entrantes, o datos
// guardados que se reintroducen al contexto vía tool results) entre a
// messages[]. Vive en su propio módulo para que lib/agent/tools.ts pueda
// importarla sin crear un ciclo con lib/agent/index.ts.
export function sanitizeMessageContent(content: string): string {
  let out = "";
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    if (code >= 32 && code !== 127) out += content[i];
  }
  return out.trim().slice(0, MAX_MESSAGE_LENGTH);
}
