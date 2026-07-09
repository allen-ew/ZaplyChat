// CORS para rutas API llamadas desde el browser (dashboard). El webhook de
// WhatsApp (app/api/webhooks/whatsapp/route.ts) NO usa esto: Meta llama
// server-to-server sin preflight y ya está protegido por firma HMAC.

const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS = "Content-Type, Authorization";

function getAllowedOrigin(): string | undefined {
  return process.env.NEXT_PUBLIC_APP_URL;
}

// Devuelve true si el Origin del request matchea NEXT_PUBLIC_APP_URL.
// Un request sin header Origin (same-origin navigation, curl, o llamadas
// server-side) no es un request cross-origin real, así que no lo bloqueamos
// acá — no es lo que CORS protege.
export function isValidOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowedOrigin = getAllowedOrigin();
  return Boolean(allowedOrigin) && origin === allowedOrigin;
}

// Agrega los headers CORS a una Response cuando el origin del request es
// válido. Si no hay header Origin (mismo caso de arriba) no hace falta
// eco del origin, así que no se agregan headers — el browser no los exige
// para requests same-origin.
export function withCorsHeaders(request: Request, response: Response): Response {
  const origin = request.headers.get("origin");
  const allowedOrigin = getAllowedOrigin();

  if (origin && allowedOrigin && origin === allowedOrigin) {
    response.headers.set("Access-Control-Allow-Origin", allowedOrigin);
    response.headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
    response.headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    response.headers.set("Vary", "Origin");
  }

  return response;
}

// Respuesta estándar para el preflight OPTIONS. Si el origin no matchea,
// devuelve 403 sin headers CORS (el browser bloquea la request real igual).
export function corsPreflightResponse(request: Request): Response {
  if (!isValidOrigin(request)) {
    return new Response(null, { status: 403 });
  }

  return withCorsHeaders(request, new Response(null, { status: 204 }));
}
