import { tool } from "ai";
import { z } from "zod";
import type { createAdminClient } from "@/lib/supabase/admin";
import { resolveThresholds, thresholdFor } from "@/lib/catalog/thresholds";

type Availability = "in_stock" | "low_stock" | "out_of_stock" | "unknown";

type CatalogMatch = {
  name: string;
  presentation: string | null;
  price: number;
  availability: Availability;
};

type CatalogItemRow = {
  name: string;
  category: string | null;
  presentation: string | null;
  stock: number | null;
  price: number;
};

function resolveAvailability(
  stock: number | null,
  threshold: number
): Availability {
  if (stock === null) return "unknown";
  if (stock <= 0) return "out_of_stock";
  if (stock <= threshold) return "low_stock";
  return "in_stock";
}

/**
 * Factory para inyectar el cliente admin (service_role, sin sesión de
 * usuario) usado en el webhook. `check_catalog` nunca devuelve la cantidad
 * exacta de unidades: solo un estado de disponibilidad (regla CLAUDE.md).
 */
export function createCatalogTools(supabase: ReturnType<typeof createAdminClient>) {
  return {
    check_catalog: tool({
      description:
        "Busca productos en el catálogo de la droguería por nombre, nombre genérico o categoría. Devuelve precio y disponibilidad (nunca la cantidad exacta de unidades en stock).",
      inputSchema: z.object({
        query: z.string().describe("Término de búsqueda: nombre del producto, genérico o categoría."),
      }),
      execute: async ({ query }) => {
        const pattern = `%${query}%`;
        const columns = "name, category, presentation, stock, price";

        // Tres queries por columna en vez de un .or() con string interpolado:
        // .ilike() como método del builder encodea el valor de forma segura,
        // sin depender de escapar a mano la gramática de .or() (coma, punto,
        // paréntesis) que permitía romper el filtro con texto libre del cliente.
        const [byName, byGeneric, byCategory, alertsResult] = await Promise.all([
          supabase.from("catalog_items").select(columns).ilike("name", pattern).limit(10),
          supabase.from("catalog_items").select(columns).ilike("generic_name", pattern).limit(10),
          supabase.from("catalog_items").select(columns).ilike("category", pattern).limit(10),
          supabase.from("catalog_alert_config").select("category, threshold"),
        ]);

        if (byName.error || byGeneric.error || byCategory.error) {
          return { error: "No se pudo consultar el catálogo en este momento." };
        }

        const itemsByName = new Map<string, CatalogItemRow>();
        for (const item of [
          ...(byName.data ?? []),
          ...(byGeneric.data ?? []),
          ...(byCategory.data ?? []),
        ]) {
          itemsByName.set(item.name, item);
        }

        const thresholds = resolveThresholds(alertsResult.data ?? []);

        const matches: CatalogMatch[] = Array.from(itemsByName.values())
          .slice(0, 10)
          .map((item) => ({
            name: item.name,
            presentation: item.presentation,
            price: Number(item.price),
            availability: resolveAvailability(
              item.stock,
              thresholdFor(item.category, thresholds)
            ),
          }));

        return { matches };
      },
    }),
  };
}
