import { z } from "zod";

// Única fuente de verdad para el shape de un item de pedido: lo usan tanto
// la validación en runtime del input del tool close_sale (lib/agent/tools.ts)
// como el parseo del jsonb purchase_history (contacts.repository) y el
// insert de orders (orders.repository).
export const orderItemSchema = z.object({
  sku: z.string().optional(),
  name: z.string(),
  qty: z.number().positive(),
  price: z.number().nonnegative(),
});

export const purchaseEntrySchema = z.object({
  order_id: z.string(),
  date: z.string(),
  items: z.array(orderItemSchema),
  total: z.number(),
});

export type OrderItem = z.infer<typeof orderItemSchema>;
export type PurchaseEntry = z.infer<typeof purchaseEntrySchema>;

// Input del tool close_sale (lib/agent/tools.ts): el modelo nunca ve ni
// declara sku ni price — referencia la presentación elegida por el `ref`
// opaco que le devolvió check_catalog en el mismo turno. sku y price se
// resuelven en código a partir de ese ref antes de armar el OrderItem real
// que se persiste (orderItemSchema, arriba).
export const closeSaleItemSchema = z.object({
  ref: z
    .string()
    .describe("Identificador de la presentación elegida, tomado del campo 'ref' que devolvió check_catalog."),
  qty: z.number().positive(),
});

export type CloseSaleItem = z.infer<typeof closeSaleItemSchema>;
