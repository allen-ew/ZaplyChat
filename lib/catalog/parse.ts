export type ParsedPresentation = {
  unit_type: string;
  quantity: number;
  price: number;
  stock: number | null;
  is_base: boolean;
};

export type ParsedProduct = {
  sku: string;
  name: string;
  generic_name: string | null;
  category: string | null;
  laboratory: string | null;
  barcode: string | null;
  active: boolean;
  presentations: ParsedPresentation[];
};

export type ParseError = { row: number; reason: string };

export type ParseResult = {
  valid: ParsedProduct[];
  errors: ParseError[];
};

const HEADER_MAP: Record<string, string> = {
  id_producto: "sku",
  producto: "name",
  "p. venta": "price",
  existencias: "stock",
  categoria: "category",
  marca: "laboratory",
  referencia: "generic_name",
  "unidad de medida": "presentation",
  codigo_barras: "barcode",
};

// Unidad de Medida por defecto cuando la celda viene vacía — mismo valor
// que trae la fila base en el Excel real de Droguería Turquesa.
const DEFAULT_UNIT_TYPE = "und";

// Unidad de Medida por defecto para filas variante "***" cuando la celda
// viene vacía — distinto del default de la fila base para que dos filas
// del mismo sku con la celda vacía no colisionen en el índice único
// (product_id, unit_type) de pharmacy.presentations.
const DEFAULT_VARIANT_UNIT_TYPE = "unidad";

// Categorías inconsistentes del Excel de origen (mayúsculas/minúsculas,
// singular/plural, sinónimos). Se normaliza a mayúsculas sin acentos antes
// de aplicar este mapeo. Filas sin categoría reconocible caen a null.
const CATEGORY_ALIASES: Record<string, string> = {
  ANALGESICO: "ANALGESICOS",
  ANALGESICOS: "ANALGESICOS",
  AINES: "ANALGESICOS",
  ANTIBIOTICO: "ANTIBIOTICOS",
  ANTIBIOTICOS: "ANTIBIOTICOS",
};
const CATEGORY_TO_NULL = new Set(["GENERAL", "SEPARATA"]);

// Filas *** son presentaciones (blister/unidad/caja) del producto base: el
// nombre trae la cantidad de unidades base entre paréntesis al final, ej.
// "***ACETAMINOFEN 500 MG. X 50 TBS MK UNIDAD(50)".
const VARIANT_PREFIX = "***";
const QUANTITY_SUFFIX_RE = /\((\d+)\)\s*$/;
// Nombres con un número al inicio ("2 ", "3 ") indican packs/combos y se
// limpian igual que "***" — no aportan valor en el nombre normalizado.
const PACK_PREFIX_RE = /^\d+\s+/;

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(new RegExp("[\\u0300-\\u036f]", "g"), "");
}

function normalizeHeader(header: string): string {
  return stripAccents(header.trim().toLowerCase());
}

function mapRow(raw: Record<string, unknown>): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (const [header, value] of Object.entries(raw)) {
    const column = HEADER_MAP[normalizeHeader(header)];
    if (column) {
      mapped[column] = value;
    }
  }
  return mapped;
}

function toStringOrNull(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

// undefined = presente pero no numérico; null = ausente/vacío.
function toNumberOrNull(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isNaN(n) ? undefined : n;
}

function isVariantRow(rawName: string): boolean {
  return rawName.trim().startsWith(VARIANT_PREFIX);
}

function extractQuantity(rawName: string): number {
  const match = rawName.match(QUANTITY_SUFFIX_RE);
  return match ? Number(match[1]) : 1;
}

function cleanName(rawName: string): string {
  return rawName
    .replace(/\*+/g, "")
    .replace(QUANTITY_SUFFIX_RE, "")
    .replace(PACK_PREFIX_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCategory(raw: string | null): string | null {
  if (!raw) return null;
  const normalized = stripAccents(raw).trim().toUpperCase();
  if (normalized === "" || CATEGORY_TO_NULL.has(normalized)) return null;
  return CATEGORY_ALIASES[normalized] ?? normalized;
}

type RawCatalogRow = {
  rowNumber: number;
  sku: string;
  rawName: string;
  genericName: string | null;
  category: string | null;
  laboratory: string | null;
  barcode: string | null;
  unitType: string | null;
  stock: number | null;
  price: number;
  isVariant: boolean;
};

// Limitación conocida y aceptada en Fase 11: el resultado de este parser se
// sube vía import_catalog (RPC), que hace upsert sin poda — si una
// presentación deja de estar en un Excel más nuevo, la fila vieja queda en
// pharmacy.presentations (mismo comportamiento que tenía el upsert directo
// sobre catalog_items). No se resuelve acá.
export function parseCatalogRows(rows: Record<string, unknown>[]): ParseResult {
  const errors: ParseError[] = [];

  // El Excel repite id_producto: una fila base (sin "***", precio real) y
  // cero o más filas variante ("***", presentaciones con precio 0). Se
  // agrupan por sku para armar un producto con todas sus presentaciones en
  // vez de quedarse con una sola fila (que era lo que hacía el dedup
  // anterior, perdiendo el precio real cuando la variante llegaba después
  // de la base).
  const rowsBySku = new Map<string, RawCatalogRow[]>();

  rows.forEach((raw, index) => {
    // +1 por índice 0-based, +1 porque la fila 1 del Excel es el header.
    const rowNumber = index + 2;
    const mapped = mapRow(raw);

    const sku = toStringOrNull(mapped.sku);
    if (!sku) {
      errors.push({ row: rowNumber, reason: "Falta 'sku'." });
      return;
    }

    const rawName = toStringOrNull(mapped.name);
    if (!rawName) {
      errors.push({ row: rowNumber, reason: "Falta 'nombre'." });
      return;
    }

    const price = toNumberOrNull(mapped.price);
    if (price === undefined) {
      errors.push({ row: rowNumber, reason: `'precio' inválido: ${String(mapped.price)}` });
      return;
    }
    if (price === null) {
      errors.push({ row: rowNumber, reason: "Falta 'precio'." });
      return;
    }
    if (price < 0) {
      errors.push({ row: rowNumber, reason: "'precio' no puede ser negativo." });
      return;
    }

    const rawStock = toNumberOrNull(mapped.stock);
    if (rawStock === undefined) {
      errors.push({ row: rowNumber, reason: `'stock' inválido: ${String(mapped.stock)}` });
      return;
    }
    // El signo se valida sobre el valor crudo, antes de redondear: para
    // valores en (-0.5, 0) Math.round() da -0, y "-0 < 0" es false en JS, así
    // que chequear el signo después del redondeo dejaba pasar ese caso.
    if (rawStock !== null && rawStock < 0) {
      errors.push({ row: rowNumber, reason: "'stock' no puede ser negativo." });
      return;
    }
    // SheetJS devuelve Existencias como float (ej. 2.0) aunque el Excel
    // muestre un entero — se redondea en vez de rechazar la fila.
    const stock = rawStock === null ? null : Math.round(rawStock);

    const entry: RawCatalogRow = {
      rowNumber,
      sku,
      rawName,
      genericName: toStringOrNull(mapped.generic_name),
      category: toStringOrNull(mapped.category),
      laboratory: toStringOrNull(mapped.laboratory),
      barcode: toStringOrNull(mapped.barcode),
      unitType: toStringOrNull(mapped.presentation),
      stock,
      price,
      isVariant: isVariantRow(rawName),
    };

    const existing = rowsBySku.get(sku);
    if (existing) {
      existing.push(entry);
    } else {
      rowsBySku.set(sku, [entry]);
    }
  });

  const valid: ParsedProduct[] = [];

  for (const [sku, entries] of rowsBySku) {
    const baseEntry = entries.find((entry) => !entry.isVariant);

    if (!baseEntry) {
      // Solo hay filas "***" para este sku: no hay precio real confiable ni
      // fila base para marcar is_base. Se omite el producto en vez de
      // importarlo con is_base=false en todas sus presentaciones.
      errors.push({
        row: entries[0].rowNumber,
        reason: `SKU ${sku}: no tiene fila base, se omite la importación.`,
      });
      continue;
    }

    const presentations: ParsedPresentation[] = entries.map((entry) => ({
      unit_type: entry.unitType ?? (entry.isVariant ? DEFAULT_VARIANT_UNIT_TYPE : DEFAULT_UNIT_TYPE),
      quantity: entry.isVariant ? extractQuantity(entry.rawName) : 1,
      price: entry.price,
      stock: entry.stock,
      is_base: !entry.isVariant,
    }));

    valid.push({
      sku,
      name: cleanName(baseEntry.rawName),
      generic_name: baseEntry.genericName,
      category: normalizeCategory(baseEntry.category),
      laboratory: baseEntry.laboratory,
      barcode: baseEntry.barcode,
      // Producto descontinuado o sin precio: todas sus presentaciones en 0.
      active: presentations.some((presentation) => presentation.price > 0),
      presentations,
    });
  }

  errors.sort((a, b) => a.row - b.row);

  return { valid, errors };
}
