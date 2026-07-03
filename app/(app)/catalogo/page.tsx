import { createClient } from "@/lib/supabase/server";
import CatalogUpload from "./_components/catalog-upload";

const DEFAULT_THRESHOLD = 5;

function formatPrice(price: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(price);
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export default async function CatalogoPage() {
  const supabase = await createClient();

  const [itemsResult, alertsResult, lastImportResult] = await Promise.all([
    supabase.from("catalog_items").select("*").order("name"),
    supabase.from("catalog_alert_config").select("category, threshold"),
    supabase
      .from("catalog_imports")
      .select("filename, imported_count, error_count, created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const items = itemsResult.data ?? [];
  const alerts = alertsResult.data ?? [];
  const lastImport = lastImportResult.data;
  const hasLoadError = Boolean(itemsResult.error || alertsResult.error);

  const globalThreshold =
    alerts.find((a) => a.category === null)?.threshold ?? DEFAULT_THRESHOLD;
  const thresholdByCategory = new Map(
    alerts
      .filter((a) => a.category !== null)
      .map((a) => [a.category as string, a.threshold])
  );

  function isLowStock(category: string | null, stock: number | null): boolean {
    if (stock === null) return false;
    const threshold =
      (category ? thresholdByCategory.get(category) : undefined) ??
      globalThreshold;
    return stock <= threshold;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Catálogo</h1>
        <p className="mt-1 text-sm text-slate-500">
          Carga y gestión del catálogo de productos.
        </p>
      </div>

      <CatalogUpload />

      {hasLoadError && (
        <p className="text-sm text-red-600" role="alert">
          No se pudo cargar el catálogo. Intentá de nuevo o revisá tu conexión o permisos.
        </p>
      )}

      {lastImport && (
        <p className="text-sm text-slate-500">
          Última carga: {formatDate(lastImport.created_at)} —{" "}
          {lastImport.imported_count} producto(s)
          {lastImport.error_count > 0
            ? ` (${lastImport.error_count} con errores)`
            : ""}
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Nombre</th>
              <th className="px-4 py-3">Categoría</th>
              <th className="px-4 py-3">Precio</th>
              <th className="px-4 py-3">Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                  {hasLoadError
                    ? "No se pudieron cargar los productos."
                    : "No hay productos cargados todavía."}
                </td>
              </tr>
            )}
            {items.map((item) => {
              const lowStock = isLowStock(item.category, item.stock);
              return (
                <tr key={item.id}>
                  <td className="px-4 py-3 text-slate-900">{item.name}</td>
                  <td className="px-4 py-3 text-slate-500">
                    {item.category ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-900">
                    {formatPrice(Number(item.price))}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        lowStock
                          ? "rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
                          : "text-slate-500"
                      }
                    >
                      {item.stock ?? "—"}
                      {lowStock ? " · stock bajo" : ""}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
