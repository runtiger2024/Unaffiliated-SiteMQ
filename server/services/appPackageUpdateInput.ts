const APP_PACKAGE_UPDATE_FIELDS = [
  "operationKey",
  "expectedUpdatedAt",
  "trackingNumber",
  "productName",
  "productUrl",
  "quantity",
  "modelNumber",
  "spec",
  "productImages",
  "note",
] as const;

export type AppPackageUpdateInput = Partial<{
  operationKey:string; expectedUpdatedAt:string;
  trackingNumber: string;
  productName: string;
  productUrl: string;
  quantity: number;
  modelNumber: string;
  spec: string;
  productImages: string[];
  note: string;
}>;

/**
 * REST App adapter only forwards fields that were actually present in the JSON
 * request. This matters for state-specific update guards: an omitted field must
 * not become an own property with `undefined` and be mistaken for an attempted
 * change. Values are still validated by the packages router's Zod schema.
 */
export function selectAppPackageUpdateInput(body: unknown): AppPackageUpdateInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};

  const source = body as Record<string, unknown>;
  const update: Record<string, unknown> = {};
  for (const field of APP_PACKAGE_UPDATE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
      update[field] = source[field];
    }
  }
  return update as AppPackageUpdateInput;
}
