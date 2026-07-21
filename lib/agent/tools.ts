import { tool } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveThresholds, thresholdFor } from "@/lib/catalog/thresholds";
import {
  searchCatalogProducts,
  getAlertThresholds,
  getBasePriceBySku,
  type BasePriceRow,
} from "@/lib/repositories/catalog.repository";
import { insertClarification } from "@/lib/repositories/clarifications.repository";
import { getBasePresentation } from "@/lib/utils/catalog";
import {
  insertOrder,
  updateContactPurchaseHistory,
  getContactPurchaseHistory,
} from "@/lib/repositories/orders.repository";
import { parsePurchaseHistory } from "@/lib/repositories/contacts.repository";
import { closeSaleItemSchema } from "@/lib/schemas/order-item";
import type { OrderItem } from "@/lib/schemas/order-item";
import { sanitizeMessageContent } from "@/lib/agent/sanitize";
import { log } from "@/lib/logger";

type Availability = "in_stock" | "low_stock" | "out_of_stock" | "unknown";

function resolveAvailability(
  stock: number | null,
  threshold: number
): Availability {
  if (stock === null) return "unknown";
  if (stock <= 0) return "out_of_stock";
  if (stock <= threshold) return "low_stock";
  return "in_stock";
}

// Capa visible: lo único que el modelo recibe de check_catalog. sku y
// availability real NUNCA viajan en el retorno de un tool — el AI SDK vuelca
// todo lo que devuelve `execute` al contexto del modelo, así que ocultar un
// dato significa no incluirlo acá, no "no mostrarlo en el texto".
type CatalogPresentationVisible = {
  ref: string;
  unit_type: string;
  quantity: number;
  // available: se puede ofrecer y confirmar sin pedir ayuda al staff.
  // needs_confirmation: se puede ofrecer, pero close_sale la va a bloquear
  // hasta que el staff confirme (stock bajo o no trackeado). out_of_stock se
  // filtra antes de llegar acá — nunca se ofrece.
  status: "available" | "needs_confirmation";
};

type CatalogMatchVisible = {
  name: string;
  laboratory: string | null;
  price: number;
  presentations: CatalogPresentationVisible[];
};

// Entrada interna por ref, guardada en el turno donde corrió check_catalog.
// close_sale la lee en el mismo turno para resolver sku/precio y aplicar el
// backstop de disponibilidad — el modelo nunca ve sku ni availability real.
export type CatalogRefEntry = {
  sku: string;
  name: string;
  unitType: string;
  availability: Availability;
};

export type AgentToolsState = {
  clarificationRequested: boolean;
  catalogRefs: Map<string, CatalogRefEntry>;
  refCounter: number;
};

/**
 * Factory para inyectar el cliente Supabase (admin en el webhook, de sesión
 * en el resume desde el dashboard — ver lib/agent/run-turn.ts) usado por las
 * tools del agente. `check_catalog` nunca devuelve sku, precio de stock
 * exacto ni availability real al modelo (regla CLAUDE.md): esos datos quedan
 * en `state.catalogRefs`, indexados por un `ref` opaco que sí viaja en el
 * resultado. `close_sale` resuelve ese `ref` en el mismo turno para obtener
 * el sku real y aplicar el backstop de disponibilidad en código.
 *
 * `state` es un objeto mutable capturado por clausura: el AI SDK resuelve las
 * tools dentro de generateText, así que es el único canal para señalizar
 * hacia afuera que el agente debe pausar (ver request_human_clarification) o
 * para pasar datos entre tools sin exponerlos al modelo (ver catalogRefs).
 */
export function createAgentTools(
  supabase: SupabaseClient,
  conversationId: string,
  contactId: string,
  state: AgentToolsState
) {
  return {
    check_catalog: tool({
      description:
        "Busca productos en el catálogo por nombre, genérico o categoría. Devuelve name, laboratory y price (mostrables al cliente según el flujo consultivo) y, por presentación, un 'ref' opaco y un 'status': 'available' se puede confirmar directo, 'needs_confirmation' requiere pedir ayuda al staff con request_human_clarification antes de confirmar la venta. Usá 'ref' (no el nombre) para elegir la presentación en close_sale. Los productos sin ninguna presentación ofertable no aparecen en el resultado.",
      inputSchema: z.object({
        query: z.string().describe("Término de búsqueda: nombre del producto, genérico o categoría."),
      }),
      execute: async ({ query }) => {
        const [searchResult, alertsResult] = await Promise.all([
          searchCatalogProducts(supabase, query),
          getAlertThresholds(supabase),
        ]);

        if (searchResult.error) {
          return { error: "No se pudo consultar el catálogo en este momento." };
        }

        const thresholds = resolveThresholds(alertsResult.data ?? []);

        // El precio del producto es el de su presentación base (is_base):
        // es la única fila con precio real, las "***" traen 0 en el Excel.
        const matches: CatalogMatchVisible[] = [];

        for (const product of searchResult.items.slice(0, 10)) {
          const threshold = thresholdFor(product.category, thresholds);
          const basePresentation = getBasePresentation(product.presentations);

          const presentations: CatalogPresentationVisible[] = [];

          for (const presentation of product.presentations) {
            const availability = resolveAvailability(presentation.stock, threshold);

            // out_of_stock nunca se ofrece: ni el ref se genera, ni la
            // presentación aparece en el resultado visible.
            if (availability === "out_of_stock") continue;

            const ref = `r${++state.refCounter}`;
            state.catalogRefs.set(ref, {
              sku: product.sku,
              name: product.name,
              unitType: presentation.unit_type,
              availability,
            });

            presentations.push({
              ref,
              unit_type: presentation.unit_type,
              quantity: presentation.quantity,
              status: availability === "in_stock" ? "available" : "needs_confirmation",
            });
          }

          // Sin ninguna presentación ofertable: se omite el producto entero
          // (no tiene sentido mostrar un nombre sin nada que elegir).
          if (presentations.length === 0) continue;

          matches.push({
            name: product.name,
            laboratory: product.laboratory,
            price: basePresentation ? Number(basePresentation.price) : 0,
            presentations,
          });
        }

        return { matches };
      },
    }),
    request_human_clarification: tool({
      description:
        "Pide ayuda al staff cuando una presentación quedó en estado 'needs_confirmation' (ver check_catalog) y el cliente ya eligió esa presentación. Pausa la respuesta al cliente hasta que el staff conteste desde el dashboard. close_sale también dispara esto automáticamente si intentás cerrar una venta con una presentación que no está confirmada.",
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
        const { error: insertError } = await insertClarification(supabase, {
          conversationId,
          productQuery: product_query,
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
    close_sale: tool({
      description:
        "Cierra una venta cuando ya se recolectaron todos los datos necesarios: presentaciones elegidas (por 'ref', obtenido de check_catalog en este mismo turno) con cantidad, tipo de entrega (pickup o delivery) y, si es delivery, la dirección. Si alguna presentación no está confirmada, pide ayuda al staff en vez de cerrar. Crea el pedido y actualiza el historial de compras del cliente.",
      inputSchema: z.object({
        items: z
          .array(closeSaleItemSchema)
          .min(1)
          .describe("Presentaciones a comprar, referenciadas por 'ref' (de check_catalog en este turno), con cantidad."),
        delivery_type: z.enum(["pickup", "delivery"]),
        delivery_address: z
          .string()
          .optional()
          .describe("Dirección de entrega. Requerida si delivery_type es 'delivery'."),
      }),
      execute: async ({ items, delivery_type, delivery_address }) => {
        if (delivery_type === "delivery" && !delivery_address?.trim()) {
          return {
            error: "Falta la dirección de entrega. Pedile la dirección al cliente antes de cerrar la venta.",
          };
        }

        // Cada ref viene del check_catalog de ESTE turno (state.catalogRefs no
        // persiste entre turnos) — si falta, el modelo está citando un ref
        // viejo o inventado y hay que forzarlo a re-consultar.
        const resolved = items.map((item) => ({
          item,
          entry: state.catalogRefs.get(item.ref),
        }));

        const hasUnresolvedRef = resolved.some((r) => !r.entry);
        if (hasUnresolvedRef) {
          return {
            error:
              "No se pudo identificar uno o más productos. Volvé a consultar el catálogo con check_catalog antes de cerrar la venta.",
          };
        }

        // Backstop de disponibilidad: si el modelo ignoró el 'needs_confirmation'
        // de check_catalog (o el prompt cambia y deja de mencionarlo), acá se
        // bloquea la venta igual — la regla vive en código, no solo en el prompt.
        const needsConfirmation = resolved.some((r) => r.entry!.availability !== "in_stock");
        if (needsConfirmation) {
          const productQuery = resolved
            .filter((r) => r.entry!.availability !== "in_stock")
            .map((r) => r.entry!.name)
            .join(", ");

          const { error: insertError } = await insertClarification(supabase, {
            conversationId,
            productQuery,
          });

          if (insertError && insertError.code !== "23505") {
            return { error: "No se pudo notificar al equipo. Intentá de nuevo." };
          }

          state.clarificationRequested = true;

          return {
            status: "needs_clarification",
            note: "Uno o más productos necesitan confirmación del staff antes de cerrar la venta. El equipo fue notificado y al cliente se le pidió esperar. No confirmes la venta.",
          };
        }

        // El precio nunca sale de lo que dijo el modelo en el tool call (riesgo
        // de prompt injection o error del LLM) — se valida contra el precio
        // de la presentación base en pharmacy (única fila con precio real;
        // las presentaciones "***" traen 0 en el Excel) antes de calcular el total.
        const skus = resolved.map((r) => r.entry!.sku);

        const { data: presentationRows, error: catalogError } = await getBasePriceBySku(
          supabase,
          skus
        );

        if (catalogError) {
          return { error: "No se pudo verificar el precio de los productos en este momento." };
        }

        const priceBySku = new Map(
          ((presentationRows ?? []) as unknown as BasePriceRow[]).map((row) => [
            row.products.sku,
            Number(row.price),
          ])
        );

        const hasMissingSku = skus.some((sku) => !priceBySku.has(sku));
        if (hasMissingSku) {
          return {
            error:
              "Uno o más productos ya no están disponibles en el catálogo. Volvé a consultar con check_catalog.",
          };
        }

        const pricedItems: OrderItem[] = resolved.map(({ item, entry }) => ({
          sku: entry!.sku,
          name: entry!.name,
          qty: item.qty,
          price: priceBySku.get(entry!.sku)!,
        }));

        const total = pricedItems.reduce((sum, item) => sum + item.qty * item.price, 0);

        const { data: order, error: insertError } = await insertOrder(supabase, {
          contactId,
          conversationId,
          items: pricedItems,
          total,
          deliveryType: delivery_type,
          deliveryAddress: delivery_address,
        });

        if (insertError || !order) {
          log("close_sale_order_insert_failed", {
            conversation_id: conversationId,
            error: insertError?.message ?? "unknown_error",
          });
          return { error: "No se pudo registrar el pedido. Intentá de nuevo." };
        }

        const { error: historyError } = await updateContactPurchaseHistory(supabase, contactId, {
          order_id: order.id,
          date: order.created_at,
          items: pricedItems,
          total,
        });

        if (historyError) {
          // El pedido ya quedó creado — no revertir la venta por un fallo al
          // actualizar el historial de fidelización, solo se loguea.
          log("close_sale_purchase_history_update_failed", {
            conversation_id: conversationId,
            order_id: order.id,
            error: historyError.message,
          });
        }

        return {
          status: "confirmed",
          order_id: order.id,
          total,
          note: "El pedido fue registrado. Confirmale al cliente el resumen y el tipo de entrega.",
        };
      },
    }),
    get_purchase_history: tool({
      description:
        "Devuelve el historial de compras previas del contacto actual. Usar SOLO cuando el cliente pregunta explícitamente por sus compras anteriores (qué compró, cuándo, cuánto gastó). No usar para saludar ni para ofrecer este dato de forma espontánea.",
      inputSchema: z.object({}),
      execute: async () => {
        const { data, error } = await getContactPurchaseHistory(supabase, contactId);

        if (error) {
          return { error: "No se pudo consultar el historial de compras en este momento." };
        }

        // Se acota al mismo criterio que check_catalog (slice) para no
        // sobrecargar el contexto del modelo con historiales muy largos. El
        // recorte va ANTES de parsePurchaseHistory (no después) para no
        // parsear entradas que van a descartarse igual — importa el orden
        // porque parsePurchaseHistory loguea discarded_order_ids sobre lo
        // que recibe, así que si el historial es más largo que 15 y hay
        // entradas corruptas fuera de ese recorte, ese log ya no las va a
        // ver (antes sí, porque el slice corría después del parseo).
        // Las más recientes quedan al final del jsonb (se van agregando en
        // close_sale), así que se toman las últimas 15. Esto asume que
        // append_purchase_history (la RPC de Postgres, ver
        // supabase/migrations/20260706070000_append_purchase_history.sql)
        // SIEMPRE agrega al final del array con `||` — nada en este código
        // lo garantiza en runtime. Si ese comportamiento cambiara (ej. un
        // backfill que hace prepend, o una función distinta que escribe el
        // historial de otra forma), este slice devolvería las entradas más
        // ANTIGUAS en vez de las más recientes, sin ningún error visible.
        const rawHistory = data?.purchase_history;
        const recentRaw = Array.isArray(rawHistory) ? rawHistory.slice(-15) : rawHistory;
        const history = parsePurchaseHistory(recentRaw, contactId);

        if (history.length === 0) {
          return { entries: [], note: "Este contacto todavía no tiene compras registradas." };
        }

        return {
          entries: history.map((entry) => ({
            date: entry.date,
            items: entry.items.map((item) => ({
              name: sanitizeMessageContent(item.name),
              qty: item.qty,
            })),
            total: entry.total,
          })),
        };
      },
    }),
  };
}
