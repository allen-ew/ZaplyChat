import type { SupabaseClient, PostgrestError } from "@supabase/supabase-js";
import type { CatalogItemRow } from "@/lib/catalog/parse";

export type CatalogSearchRow = {
  sku: string | null;
  name: string;
  category: string | null;
  presentation: string | null;
  stock: number | null;
  price: number;
};

const SEARCH_COLUMNS = "sku, name, category, presentation, stock, price";

/**
 * Búsqueda flexible en el catálogo vía RPC search_catalog (migración
 * catalog_unaccent): una sola pasada con unaccent sobre name/generic_name/
 * category, insensible a acentos y a las variaciones de plural/categoría del
 * Excel (VITAMINA vs VITAMINAS). Recibe el término crudo — la función SQL arma
 * el patrón `%query%` internamente. La función ya deduplica (una fila aparece
 * una sola vez sin importar cuántas columnas matcheen) y limita a 10.
 */
export async function searchCatalogItems(
  supabase: SupabaseClient,
  query: string
): Promise<{ items: CatalogSearchRow[]; error: PostgrestError | null }> {
  const { data, error } = await supabase
    .rpc("search_catalog", { query })
    .select(SEARCH_COLUMNS);

  if (error) {
    return { items: [], error };
  }

  return { items: (data as CatalogSearchRow[]) ?? [], error: null };
}

export async function getAlertThresholds(supabase: SupabaseClient) {
  return supabase.from("catalog_alert_config").select("category, threshold");
}

/**
 * Precio real en catálogo por sku — usado para validar el total de un pedido
 * en close_sale (lib/agent/tools.ts) en vez de confiar en el precio que
 * devuelve el modelo en el tool call.
 */
export async function getCatalogItemsBySku(supabase: SupabaseClient, skus: string[]) {
  return supabase.from("catalog_items").select("sku, price").in("sku", skus);
}

export async function upsertCatalogItems(supabase: SupabaseClient, rows: CatalogItemRow[]) {
  return supabase.from("catalog_items").upsert(rows, { onConflict: "sku" });
}

export async function insertCatalogImport(
  supabase: SupabaseClient,
  input: { filename: string; importedCount: number; errorCount: number }
) {
  return supabase.from("catalog_imports").insert({
    filename: input.filename,
    imported_count: input.importedCount,
    error_count: input.errorCount,
  });
}

export async function getCatalogItems(supabase: SupabaseClient) {
  return supabase.from("catalog_items").select("*").order("name");
}

export async function getLatestCatalogImport(supabase: SupabaseClient) {
  return supabase
    .from("catalog_imports")
    .select("filename, imported_count, error_count, created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}
