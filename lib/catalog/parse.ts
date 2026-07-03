export type CatalogItemRow = {
  sku: string;
  name: string;
  generic_name: string | null;
  category: string | null;
  laboratory: string | null;
  presentation: string | null;
  stock: number | null;
  price: number;
  last_updated_at: string;
};

export type ParseError = { row: number; reason: string };

export type ParseResult = {
  valid: CatalogItemRow[];
  errors: ParseError[];
};

const HEADER_MAP: Record<string, string> = {
  sku: "sku",
  nombre: "name",
  generico: "generic_name",
  categoria: "category",
  laboratorio: "laboratory",
  presentacion: "presentation",
  stock: "stock",
  precio: "price",
};

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "");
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

export function parseCatalogRows(rows: Record<string, unknown>[]): ParseResult {
  const errors: ParseError[] = [];
  const nowIso = new Date().toISOString();

  // Última ocurrencia de cada sku gana; se mantiene el orden de primera
  // aparición gracias a que Map conserva la posición de la key existente.
  const itemBySku = new Map<string, CatalogItemRow>();
  const rowNumbersBySku = new Map<string, number[]>();

  rows.forEach((raw, index) => {
    // +1 por índice 0-based, +1 porque la fila 1 del Excel es el header.
    const rowNumber = index + 2;
    const mapped = mapRow(raw);

    const sku = toStringOrNull(mapped.sku);
    if (!sku) {
      errors.push({ row: rowNumber, reason: "Falta 'sku'." });
      return;
    }

    const name = toStringOrNull(mapped.name);
    if (!name) {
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

    const stock = toNumberOrNull(mapped.stock);
    if (stock === undefined) {
      errors.push({ row: rowNumber, reason: `'stock' inválido: ${String(mapped.stock)}` });
      return;
    }
    if (stock !== null && !Number.isInteger(stock)) {
      errors.push({ row: rowNumber, reason: "'stock' debe ser un número entero." });
      return;
    }
    if (stock !== null && stock < 0) {
      errors.push({ row: rowNumber, reason: "'stock' no puede ser negativo." });
      return;
    }

    itemBySku.set(sku, {
      sku,
      name,
      generic_name: toStringOrNull(mapped.generic_name),
      category: toStringOrNull(mapped.category),
      laboratory: toStringOrNull(mapped.laboratory),
      presentation: toStringOrNull(mapped.presentation),
      stock,
      price,
      last_updated_at: nowIso,
    });

    const existingRows = rowNumbersBySku.get(sku);
    if (existingRows) {
      existingRows.push(rowNumber);
    } else {
      rowNumbersBySku.set(sku, [rowNumber]);
    }
  });

  // sku duplicado dentro del mismo archivo: se conserva la última
  // ocurrencia (ya en itemBySku) y se reportan las demás como error, para
  // que no lleguen dos filas con el mismo sku al mismo upsert().
  for (const rowNumbers of rowNumbersBySku.values()) {
    if (rowNumbers.length <= 1) continue;
    const lastRow = rowNumbers[rowNumbers.length - 1];
    for (const rowNumber of rowNumbers) {
      if (rowNumber !== lastRow) {
        errors.push({
          row: rowNumber,
          reason: "sku duplicado en el archivo, se conservó la última ocurrencia",
        });
      }
    }
  }

  errors.sort((a, b) => a.row - b.row);

  return { valid: Array.from(itemBySku.values()), errors };
}
