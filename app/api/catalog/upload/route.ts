import * as XLSX from "xlsx";
import { NextResponse, type NextRequest } from "next/server";
import { parseCatalogRows } from "@/lib/catalog/parse";
import { createClient } from "@/lib/supabase/server";
import {
  upsertCatalogItems,
  insertCatalogImport,
} from "@/lib/repositories/catalog.repository";
import { corsPreflightResponse, isValidOrigin, withCorsHeaders } from "@/lib/utils/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".xlsx", ".xls"];

export async function OPTIONS(request: NextRequest) {
  return corsPreflightResponse(request);
}

export async function POST(request: NextRequest) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }

  return withCorsHeaders(request, await handleUpload(request));
}

async function handleUpload(request: NextRequest): Promise<NextResponse> {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Falta el archivo." }, { status: 400 });
  }

  const hasValidExtension = ALLOWED_EXTENSIONS.some((ext) =>
    file.name.toLowerCase().endsWith(ext)
  );
  if (!hasValidExtension) {
    return NextResponse.json(
      { error: "El archivo debe ser .xlsx o .xls." },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "El archivo supera el tamaño máximo permitido (5 MB)." },
      { status: 400 }
    );
  }

  let rows: Record<string, unknown>[];
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json(
        { error: "El archivo no tiene hojas." },
        { status: 400 }
      );
    }
    const sheet = workbook.Sheets[firstSheetName];
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
  } catch {
    return NextResponse.json(
      { error: "No se pudo leer el archivo. Verificá que sea un Excel válido." },
      { status: 400 }
    );
  }

  const { valid, errors } = parseCatalogRows(rows);

  const supabase = await createClient();

  if (valid.length > 0) {
    const { error: upsertError } = await upsertCatalogItems(supabase, valid);

    if (upsertError) {
      return NextResponse.json(
        { error: "No se pudo guardar el catálogo." },
        { status: 500 }
      );
    }
  }

  const { error: importLogError } = await insertCatalogImport(supabase, {
    filename: file.name,
    importedCount: valid.length,
    errorCount: errors.length,
  });

  if (importLogError) {
    console.error("catalog upload: fallo el insert a catalog_imports", {
      message: importLogError.message,
      code: importLogError.code,
    });
  }

  return NextResponse.json({ imported: valid.length, errors });
}
