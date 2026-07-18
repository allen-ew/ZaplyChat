import { createClient } from "@/lib/supabase/server";
import CatalogUpload from "./_components/catalog-upload";
import { resolveThresholds, thresholdFor } from "@/lib/catalog/thresholds";
import {
  getCatalogProducts,
  getAlertThresholds,
  getLatestCatalogImport,
} from "@/lib/repositories/catalog.repository";
import { formatCurrency, formatDateTime } from "@/lib/utils/format";
import { getBasePresentation } from "@/lib/utils/catalog";

export default async function CatalogoPage() {
  const supabase = await createClient();

  const [productsResult, alertsResult, lastImportResult] = await Promise.all([
    getCatalogProducts(supabase),
    getAlertThresholds(supabase),
    getLatestCatalogImport(supabase),
  ]);

  const products = productsResult.data ?? [];
  const alerts = alertsResult.data ?? [];
  const lastImport = lastImportResult.data;
  const hasLoadError = Boolean(productsResult.error || alertsResult.error);

  const thresholds = resolveThresholds(alerts);

  function isLowStock(category: string | null, stock: number | null): boolean {
    if (stock === null) return false;
    return stock <= thresholdFor(category, thresholds);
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
          Última carga: {formatDateTime(lastImport.created_at)} —{" "}
          {lastImport.imported_count} producto(s)
          {lastImport.error_count > 0
            ? ` (${lastImport.error_count} con errores)`
            : ""}
        </p>
      )}

      <div className="space-y-3">
        {products.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-slate-400">
            {hasLoadError
              ? "No se pudieron cargar los productos."
              : "No hay productos cargados todavía."}
          </p>
        )}

        {products.map((product) => {
          const basePresentation = getBasePresentation(product.presentations);

          return (
            <div
              key={product.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="font-medium text-slate-900">
                    {product.name}
                    {!product.active && (
                      <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">
                        inactivo
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {product.category ?? "Sin categoría"}
                    {product.laboratory ? ` · ${product.laboratory}` : ""}
                  </p>
                </div>
                <p className="text-sm font-medium text-slate-900">
                  {formatCurrency(Number(basePresentation?.price ?? 0))}
                </p>
              </div>

              <table className="w-full text-sm">
                <thead className="text-left text-xs font-medium uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Presentación</th>
                    <th className="px-4 py-2">Cantidad</th>
                    <th className="px-4 py-2">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {product.presentations.map((presentation) => {
                    const lowStock = isLowStock(product.category, presentation.stock);
                    return (
                      <tr key={presentation.id}>
                        <td className="px-4 py-2 text-slate-700">
                          {presentation.unit_type}
                          {presentation.is_base ? " (base)" : ""}
                        </td>
                        <td className="px-4 py-2 text-slate-500">{presentation.quantity}</td>
                        <td className="px-4 py-2">
                          <span
                            className={
                              lowStock
                                ? "rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
                                : "text-slate-500"
                            }
                          >
                            {presentation.stock ?? "—"}
                            {lowStock ? " · stock bajo" : ""}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}
