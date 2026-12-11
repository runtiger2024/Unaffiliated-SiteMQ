import { PACKAGE_STATUS_MAP } from "@/lib/statusMaps";

type ClientPackageStatus = {
  status: string;
  claimReviewStatus?: string | null;
  shipmentId?: number | null;
};

// Display only: never normalize the DTO or grant payment/packing permissions.
export function hasCompletePackageReceipt(pkg: ClientPackageStatus): boolean {
  return pkg.status === "RECEIVED"
    ? pkg.claimReviewStatus == null || pkg.claimReviewStatus === "approved"
    : pkg.status === "ARRIVED" && pkg.claimReviewStatus === "approved";
}

export const CLIENT_PACKAGE_STATUS_MAP: Record<string, { label: string; color: string }> = {
  ...PACKAGE_STATUS_MAP,
  PENDING: { ...PACKAGE_STATUS_MAP.PENDING, label: "待入庫" },
};

export function clientPackageStatus(pkg: ClientPackageStatus) {
  if (pkg.shipmentId != null) return CLIENT_PACKAGE_STATUS_MAP.SHIPPED;
  if (["RECEIVED", "ARRIVED"].includes(pkg.status) && !hasCompletePackageReceipt(pkg)) {
    if (["pending_info", "rejected"].includes(pkg.claimReviewStatus ?? ""))
      return CLIENT_PACKAGE_STATUS_MAP.PENDING_INFO;
    if (["pending", "pending_review"].includes(pkg.claimReviewStatus ?? ""))
      return CLIENT_PACKAGE_STATUS_MAP.PENDING_REVIEW;
    return { label: "資訊待確認", color: "bg-gray-100 text-gray-700" };
  }
  return CLIENT_PACKAGE_STATUS_MAP[pkg.status] ?? {
    label: "狀態更新中", color: "bg-gray-100 text-gray-700",
  };
}

export type ClientPackageBox = {
  boxNumber?: number;
  length?: number | string | null;
  width?: number | string | null;
  height?: number | string | null;
  weight?: number | string | null;
  cbm?: number | string | null;
  type?: string | null;
};

// Count actual box records, never declared product quantity. Missing/empty/bad
// evidence means unknown, not zero boxes or an invented single box.
export function clientPackageBoxes(value: unknown): ClientPackageBox[] | null {
  let boxes = value;
  if (typeof boxes === "string") {
    try { boxes = JSON.parse(boxes); } catch { return null; }
  }
  if (!Array.isArray(boxes) || boxes.length === 0) return null;
  const numbers = new Set<number>();
  for (const box of boxes) {
    if (!box || typeof box !== "object" || Array.isArray(box)) return null;
    const hasNumber = box.boxNumber != null;
    if (hasNumber) {
      if (!Number.isSafeInteger(box.boxNumber) || box.boxNumber <= 0 || numbers.has(box.boxNumber)) return null;
      numbers.add(box.boxNumber);
    }
    const measurements = ["length", "width", "height", "weight", "cbm"] as const;
    if (measurements.some(key => box[key] != null &&
      ((typeof box[key] !== "number" && typeof box[key] !== "string") ||
        String(box[key]).trim() === "" || !Number.isFinite(Number(box[key])) || Number(box[key]) < 0))) return null;
    if (box.type != null && typeof box.type !== "string") return null;
    // Legacy rows may omit numbering but must contain actual measured evidence.
    if (!hasNumber && !measurements.some(key => box[key] != null)) return null;
  }
  return boxes;
}

export function clientPackageBoxLabel(boxes: readonly ClientPackageBox[] | null): string {
  return boxes ? `分箱：${boxes.length}箱` : "分箱：待確認";
}

export function declaredProductQuantityLabel(quantity: unknown): string {
  return typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0
    ? `商品數量（申報）：${quantity}件`
    : "商品數量（申報）：待確認";
}
