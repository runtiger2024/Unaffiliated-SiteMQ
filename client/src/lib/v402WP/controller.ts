import {
  packageSupplementRules,
  validCalendarDate,
  assertDateRange,
} from "@shared/packageSupplement";
import {
  createOperationController,
  type OperationLookup,
} from "@/lib/operationFeedback";
import { isCurrentWebSession, type WebSession } from "@/lib/v402W0/session";

export interface SupplementPackage {
  id: number;
  userId: number;
  status: string;
  shipmentId?: number | null;
  sourceOrderId?: number | null;
  sourceOrderItemId?: number | null;
  trackingNumber?: string | null;
  productName?: string | null;
  quantity?: number | null;
  productUrl?: string | null;
  modelNumber?: string | null;
  spec?: string | null;
  productImages?: string[] | null;
  billingCategory?: string | null;
  updatedAt?: string | Date | null;
  claimInfoRevision?: number;
  claimReviewStatus?: string | null;
  claimInfoSubmittedAt?: string | Date | null;
  claimInfoReviewedAt?: string | Date | null;
  claimPublicRejectReason?: string | null;
}
export type BillingCategory =
  | "general"
  | "special_a"
  | "special_b"
  | "special_c"
  | "special_equipment";
export interface SupplementForm {
  trackingNumber: string;
  productName: string;
  quantity: string;
  productUrl: string;
  modelNumber: string;
  spec: string;
  productImages: string[];
  billingCategory: BillingCategory;
  note: string;
}
export const billingCategories: BillingCategory[] = [
  "general",
  "special_a",
  "special_b",
  "special_c",
  "special_equipment",
];
export function packageForm(pkg: SupplementPackage): SupplementForm {
  return {
    trackingNumber: pkg.trackingNumber ?? "",
    productName: pkg.productName ?? "",
    quantity: pkg.quantity == null ? "" : String(pkg.quantity),
    productUrl: pkg.productUrl ?? "",
    modelNumber: pkg.modelNumber ?? "",
    spec: pkg.spec ?? "",
    productImages: [...(pkg.productImages ?? [])],
    billingCategory: billingCategories.includes(
      pkg.billingCategory as BillingCategory
    )
      ? (pkg.billingCategory as BillingCategory)
      : "general",
    note: "",
  };
}
export function supplementMode(
  pkg: SupplementPackage
): "claim" | "edit" | "evidence" | null {
  const rules = packageSupplementRules(pkg);
  if (pkg.shipmentId != null) return null;
  if (rules.canSubmitClaim) return "claim";
  if (!rules.canEdit) return null;
  return ["RECEIVED", "ARRIVED", "PENDING_INFO", "PENDING_REVIEW"].includes(pkg.status) ||
    pkg.sourceOrderId != null ||
    pkg.sourceOrderItemId != null
    ? "evidence"
    : "edit";
}
const validHttp = (value: string) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};
export function supplementMissing(
  pkg: SupplementPackage,
  form: SupplementForm
): string[] {
  const mode = supplementMode(pkg);
  if (!mode) return ["目前不能補交資料"];
  const missing: string[] = [];
  if (mode !== "evidence") {
    if (!form.productName.trim() || form.productName.length > 256)
      missing.push("商品名稱（1 至 256 字）");
    if (
      !Number.isSafeInteger(Number(form.quantity)) ||
      Number(form.quantity) < 1
    )
      missing.push("數量（正整數）");
    if (
      form.modelNumber.length > 128 ||
      form.spec.length > (mode === "claim" ? 512 : 256)
    )
      missing.push("商品型號／規格長度");
    if (form.note.length > 500) missing.push("備註長度（最多 500 字）");
    if (mode === "edit" && form.trackingNumber.length > 128)
      missing.push("物流編號長度");
    if (mode === "claim" && !billingCategories.includes(form.billingCategory))
      missing.push("計費類型");
  }
  if (
    form.productImages.length > 5 ||
    form.productImages.some(url => !validHttp(url))
  )
    missing.push("有效商品照片（最多 5 張）");
  if (
    form.productUrl &&
    (!validHttp(form.productUrl) || form.productUrl.length > 512)
  )
    missing.push("有效商品連結（最多 512 字）");
  const photoOrLink = packageSupplementRules(pkg).photoOrLinkRequired;
  if (photoOrLink && !form.productImages.length && !form.productUrl.trim())
    missing.push("商品照片或商品連結（擇一）");
  if (!photoOrLink && !form.productImages.length)
    missing.push("至少 1 張商品照片");
  return missing;
}
export function packageBase(pkg: SupplementPackage): string | null {
  const at =
    pkg.updatedAt instanceof Date ? pkg.updatedAt.toISOString() : pkg.updatedAt;
  return typeof at === "string" &&
    /(?:Z|[+-]\d{2}:\d{2})$/.test(at) &&
    Number.isFinite(Date.parse(at))
    ? at
    : null;
}
export function samePackageBase(a: SupplementPackage, b: SupplementPackage) {
  return (
    a.id === b.id &&
    a.userId === b.userId &&
    a.status === b.status &&
    packageBase(a) === packageBase(b) &&
    a.claimInfoRevision === b.claimInfoRevision &&
    supplementMode(a) === supplementMode(b)
  );
}
export function newPackageOperationKey(): string {
  return `wp_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
}
export function packageAttempt(
  pkg: SupplementPackage,
  form: SupplementForm,
  scope: WebSession,
  key = newPackageOperationKey()
) {
  const mode = supplementMode(pkg);
  if (
    !isCurrentWebSession(scope) ||
    scope.accountId !== pkg.userId ||
    !mode ||
    supplementMissing(pkg, form).length
  )
    throw new Error("請重新確認包裹與填寫內容。");
  const base = packageBase(pkg);
  if (
    mode === "claim" &&
    (!Number.isSafeInteger(pkg.claimInfoRevision) ||
      pkg.claimInfoRevision! < 0 ||
      pkg.claimInfoRevision! > 2147483646)
  )
    throw new Error("請更新包裹資料後再操作。");
  if (mode !== "claim" && !base) throw new Error("請更新包裹資料後再操作。");
  const evidence = {
    productUrl: form.productUrl || undefined,
    productImages: [...form.productImages],
  };
  const editable = {
    ...evidence,
    productName: form.productName,
    quantity: Number(form.quantity),
    modelNumber: form.modelNumber || undefined,
    spec: form.spec || undefined,
    note: form.note || undefined,
  };
  const claim = {
    packageId: pkg.id,
    requestId: key,
    expectedRevision: pkg.claimInfoRevision!,
    ...editable,
    billingCategory: form.billingCategory,
  };
  const update = {
    id: pkg.id,
    operationKey: key,
    expectedUpdatedAt: base!,
    ...(mode === "evidence"
      ? evidence
      : { ...editable, trackingNumber: form.trackingNumber }),
  };
  const lookup: OperationLookup =
    mode === "claim"
      ? { kind: "package_claim_info", key, packageId: pkg.id }
      : { kind: "package_update", key };
  return {
    mode,
    claim,
    update,
    lookup,
    controller: createOperationController(lookup, scope),
  };
}
export function packageSearchError(input: {
  search: string;
  dateFrom: string;
  dateTo: string;
}) {
  if (input.search.trim().length > 256) return "搜尋文字最多 256 字。";
  if (
    (input.dateFrom && !validCalendarDate(input.dateFrom)) ||
    (input.dateTo && !validCalendarDate(input.dateTo))
  )
    return "請填寫有效建立日期（YYYY-MM-DD）。";
  if (!assertDateRange(input)) return "建立日期起日不能晚於迄日。";
  return null;
}
export function claimProgress(pkg: SupplementPackage) {
  if (pkg.claimReviewStatus === "approved") return "已審核通過";
  if (pkg.status === "PENDING_REVIEW") return "已送審，等待審核";
  if (pkg.status === "PENDING_INFO")
    return pkg.claimReviewStatus === "rejected" ? "需重新補充" : "待補充資料";
  return null;
}
