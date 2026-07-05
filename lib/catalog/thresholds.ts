export const DEFAULT_THRESHOLD = 5;

export type CatalogAlertRow = {
  category: string | null;
  threshold: number;
};

export type Thresholds = {
  globalThreshold: number;
  thresholdByCategory: Map<string, number>;
};

export function resolveThresholds(alerts: CatalogAlertRow[]): Thresholds {
  const globalThreshold =
    alerts.find((a) => a.category === null)?.threshold ?? DEFAULT_THRESHOLD;
  const thresholdByCategory = new Map(
    alerts
      .filter((a) => a.category !== null)
      .map((a) => [a.category as string, a.threshold])
  );

  return { globalThreshold, thresholdByCategory };
}

export function thresholdFor(
  category: string | null,
  { globalThreshold, thresholdByCategory }: Thresholds
): number {
  return (category ? thresholdByCategory.get(category) : undefined) ?? globalThreshold;
}
