import type { SupabaseClient, PostgrestError } from "@supabase/supabase-js";
import type { ParsedProduct } from "@/lib/catalog/parse";

export type CatalogPresentation = {
  unit_type: string;
  quantity: number;
  price: number;
  stock: number | null;
  is_base: boolean;
};

export type CatalogSearchProduct = {
  product_id: string;
  sku: string;
  name: string;
  generic_name: string | null;
  category: string | null;
  laboratory: string | null;
  presentations: CatalogPresentation[];
};

/**
 * Búsqueda flexible en el catálogo vía RPC search_catalog (Fase 11: lee
 * pharmacy.products + pharmacy.presentations, ver migración
 * search_catalog_pharmacy). Una sola pasada con unaccent sobre name/
 * generic_name/category, insensible a acentos y a las variaciones de
 * plural/categoría del Excel (VITAMINA vs VITAMINAS). Cada producto trae
 * sus presentaciones agregadas (is_base primero) en un jsonb. Limita a 10.
 */
export async function searchCatalogProducts(
  supabase: SupabaseClient,
  query: string
): Promise<{ items: CatalogSearchProduct[]; error: PostgrestError | null }> {
  const { data, error } = await supabase.rpc("search_catalog", { query });

  if (error) {
    return { items: [], error };
  }

  return { items: (data as CatalogSearchProduct[]) ?? [], error: null };
}

export async function getAlertThresholds(supabase: SupabaseClient) {
  return supabase.from("catalog_alert_config").select("category, threshold");
}

export type BasePriceRow = { price: number; products: { sku: string } };

/**
 * Precio real por sku — el precio de la presentación is_base (las
 * presentaciones "***" traen P.Venta = 0 en el Excel, así que el único
 * precio confiable es el de la fila base). Usado por close_sale
 * (lib/agent/tools.ts) para validar el total de un pedido en vez de
 * confiar en el precio que devuelve el modelo en el tool call.
 */
export async function getBasePriceBySku(supabase: SupabaseClient, skus: string[]) {
  return supabase
    .schema("pharmacy")
    .from("presentations")
    .select("price, products!inner(sku)")
    .eq("is_base", true)
    .eq("active", true)
    .eq("products.active", true)
    .in("products.sku", skus);
}

export type CatalogPresentationRow = {
  id: string;
  unit_type: string;
  quantity: number;
  price: number;
  stock: number | null;
  is_base: boolean;
  active: boolean;
};

export type CatalogProductRow = {
  id: string;
  sku: string;
  name: string;
  generic_name: string | null;
  category: string | null;
  laboratory: string | null;
  barcode: string | null;
  active: boolean;
  presentations: CatalogPresentationRow[];
};

/** Catálogo agrupado por producto con sus presentaciones, para /catalogo. */
export async function getCatalogProducts(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .schema("pharmacy")
    .from("products")
    .select(
      "id, sku, name, generic_name, category, laboratory, barcode, active, presentations(id, unit_type, quantity, price, stock, is_base, active)"
    )
    .order("name");

  return {
    data:
      data?.map((product) => ({
        ...product,
        presentations: product.presentations.filter((presentation) => presentation.active),
      })) ?? null,
    error,
  };
}

/**
 * Import atómico de productos + presentaciones (ver migración
 * import_catalog_rpc). Es un upsert sin poda: si una presentación deja de
 * aparecer en un Excel más nuevo, la fila vieja queda en BD — mismo
 * comportamiento que tenía el upsert directo sobre catalog_items. No se
 * resuelve en Fase 11.
 */
export async function importCatalog(supabase: SupabaseClient, products: ParsedProduct[]) {
  return supabase.rpc("import_catalog", { payload: products });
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

export async function getLatestCatalogImport(supabase: SupabaseClient) {
  return supabase
    .from("catalog_imports")
    .select("filename, imported_count, error_count, created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}
