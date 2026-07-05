import { tool } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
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

export type AgentToolsState = {
  clarificationRequested: boolean;
};

/**
 * Factory para inyectar el cliente Supabase (admin en el webhook, de sesión
 * en el resume desde el dashboard — ver lib/agent/run-turn.ts) usado por las
 * tools del agente. `check_catalog` nunca devuelve la cantidad exacta de
 * unidades: solo un estado de disponibilidad (regla CLAUDE.md).
 *
 * `state` es un objeto mutable capturado por clausura: el AI SDK resuelve las
 * tools dentro de generateText, así que es el único canal para señalizar
 * hacia afuera que el agente debe pausar (ver request_human_clarification).
 */
export function createAgentTools(
  supabase: SupabaseClient,
  conversationId: string,
  state: AgentToolsState
) {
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
    request_human_clarification: tool({
      description:
        "Pide ayuda al staff cuando el stock de un producto está por debajo del umbral configurado o el dato no es confiable. Pausa la respuesta al cliente hasta que el staff conteste desde el dashboard.",
      inputSchema: z.object({
        product_query: z
          .string()
          .describe("Qué producto o duda de stock/precio necesita confirmar el staff."),
      }),
      execute: async ({ product_query }) => {
        // Insert directo protegido por human_clarification_requests_pending_idx
        // (unique index parcial on (conversation_id) where status='pending').
        // Si dos tool calls concurrentes intentan crear una pending para la
        // misma conversación, la segunda choca contra el índice (23505) en
        // vez de una carrera SELECT-then-INSERT — no hace falta el SELECT
        // previo, Postgres es la única fuente de verdad para "ya existe".
        const { error: insertError } = await supabase
          .from("human_clarification_requests")
          .insert({
            conversation_id: conversationId,
            product_query,
            status: "pending",
          });

        if (insertError && insertError.code !== "23505") {
          return { error: "No se pudo notificar al equipo. Intentá de nuevo." };
        }

        state.clarificationRequested = true;

        return {
          status: "pending",
          note: "El equipo fue notificado y al cliente se le pidió esperar. No afirmes disponibilidad ni inventes stock.",
        };
      },
    }),
  };
}
