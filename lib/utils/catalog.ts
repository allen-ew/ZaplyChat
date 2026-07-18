import type { CatalogPresentation } from "@/lib/repositories/catalog.repository";

export function getBasePresentation(
  presentations: CatalogPresentation[]
): CatalogPresentation | null {
  return presentations.find((p) => p.is_base) ?? null;
}
