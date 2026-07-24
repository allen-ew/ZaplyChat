import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { corsPreflightResponse, isValidOrigin, withCorsHeaders } from "@/lib/utils/cors";
import { log } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEDIA_BUCKET = "media";
const SIGNED_URL_TTL_SECONDS = 60;

export async function OPTIONS(request: NextRequest) {
  return corsPreflightResponse(request);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }

  const { path } = await params;
  const objectPath = (path ?? []).join("/");
  if (!objectPath) {
    return withCorsHeaders(
      request,
      NextResponse.json({ error: "Falta el path." }, { status: 400 })
    );
  }

  // Cliente de SESIÓN (no admin): RLS de storage.objects aplica. Si el request
  // no es de staff (o el objeto no existe), createSignedUrl falla → 404.
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    log("media_signed_url_error", { status: 404 });
    return withCorsHeaders(
      request,
      NextResponse.json({ error: "No encontrado." }, { status: 404 })
    );
  }

  return withCorsHeaders(request, NextResponse.json({ signedUrl: data.signedUrl }));
}
