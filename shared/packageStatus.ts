/** Package-only alias. Never use this display/write normalization as shipping authorization.
 * Historical audit/receipt payloads must retain their original status. Mall progress is unrelated.
 */
export function normalizePackageStatus(status: string): string {
  return status === "ARRIVED" ? "RECEIVED" : status;
}

/** Read/filter compatibility only: includes legacy rows without rewriting them. */
export function packageStatusFilterValues(status: string): string[] {
  return normalizePackageStatus(status) === "RECEIVED" ? ["RECEIVED", "ARRIVED"] : [status];
}

export interface ShippablePackageStatusInput {
  status: string;
  claimReviewStatus?: string | null;
  billingCategory?: string | null;
  userId?: number | null;
  shipmentId?: number | null;
  arrivedBoxesJson?: unknown;
}

/** Status/review/category eligibility only. The server additionally revalidates owner equality,
 * original active warehouse, active source, evidence, all-box pricing and measurements under locks.
 * ARRIVED is not a blanket alias: only explicitly approved legacy packages may ship.
 */
export function isShippablePackageStatus(pkg: ShippablePackageStatusInput): boolean {
  if (!Number.isSafeInteger(pkg.userId) || pkg.userId! <= 0 || pkg.shipmentId != null) return false;
  const categoryIsPriced = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.trim() !== "pending_review";
  let boxes = pkg.arrivedBoxesJson;
  if (typeof boxes === "string") { try { boxes = JSON.parse(boxes); } catch { return false; } }
  if (boxes != null && !Array.isArray(boxes)) return false;
  // Match existing pricing: each box type overrides the package category.
  if (Array.isArray(boxes) && boxes.length) {
    if (!boxes.every(box => box != null && typeof box === "object" && !Array.isArray(box) && categoryIsPriced(
      typeof box.type === "string" && box.type.trim() ? box.type : pkg.billingCategory))) return false;
  } else if (!categoryIsPriced(pkg.billingCategory)) return false;
  if (pkg.status === "ARRIVED") return pkg.claimReviewStatus === "approved";
  return ["RECEIVED", "RETURNED"].includes(pkg.status) &&
    (pkg.claimReviewStatus == null || pkg.claimReviewStatus === "approved");
}

/** Normalize only an explicitly supplied new status; evidence-only edits never rewrite old rows. */
export function normalizePackageStatusWrite<T extends { status?: string }>(data: T): T {
  return data.status === undefined ? data : { ...data, status: normalizePackageStatus(data.status) };
}
