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
 * Busca por name/generic_name/category en paralelo (3 .ilike() por columna
 * en vez de un .or() con string interpolado — ver nota en lib/agent/tools.ts
 * sobre por qué se evita construir el filtro a mano) y devuelve las filas
 * dedupeadas por `sku` (identificador real del producto — `name` no es
 * unique y dos productos distintos pueden compartirlo, ej. dos presentaciones
 * de la misma droga).
 */
export async function searchCatalogItems(
  supabase: SupabaseClient,
  pattern: string
): Promise<{ items: CatalogSearchRow[]; error: PostgrestError | null }> {
  const [byName, byGeneric, byCategory] = await Promise.all([
    supabase.from("catalog_items").select(SEARCH_COLUMNS).ilike("name", pattern).limit(10),
    supabase.from("catalog_items").select(SEARCH_COLUMNS).ilike("generic_name", pattern).limit(10),
    supabase.from("catalog_items").select(SEARCH_COLUMNS).ilike("category", pattern).limit(10),
  ]);

  if (byName.error || byGeneric.error || byCategory.error) {
    return { items: [], error: byName.error ?? byGeneric.error ?? byCategory.error };
  }

  const itemsBySku = new Map<string, CatalogSearchRow>();
  for (const item of [
    ...(byName.data ?? []),
    ...(byGeneric.data ?? []),
    ...(byCategory.data ?? []),
  ]) {
    itemsBySku.set(item.sku ?? item.name, item);
  }

  return { items: Array.from(itemsBySku.values()), error: null };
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
