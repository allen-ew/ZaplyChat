// Los errores de Supabase (PostgrestError) son objetos planos
// { message, details, hint, code }, no instancias de Error — sin este
// fallback, `err instanceof Error` da false y el mensaje real queda
// oculto detrás de "unknown"/"[object Object]".
export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return "unknown";
}
