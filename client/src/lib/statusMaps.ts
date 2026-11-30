/**
 * 共用狀態對應表 (Status Maps)
 * 整合所有頁面中重複定義的 STATUS_MAP，統一維護
 */
import { DEFAULT_BILLING_CATEGORY_LABELS, resolveBillingCategoryLabel } from "@shared/billingCategoryLabels";
import { normalizePackageStatus } from "@shared/packageStatus";

// ─── Package Status ───
export const PACKAGE_STATUS_MAP: Record<string, { label: string; color: string }> = {
  IN_TRANSIT: { label: "已預報", color: "bg-blue-100 text-blue-700" },
  PENDING: { label: "待入庫", color: "bg-sky-100 text-sky-700" },
  RECEIVED: { label: "已入庫", color: "bg-green-100 text-green-700" },
  // Historical read alias only; never offer ARRIVED as an independent target/filter.
  ARRIVED: { label: "已入庫", color: "bg-green-100 text-green-700" },
  IN_SHIPMENT: { label: "集運中", color: "bg-amber-100 text-amber-700" },
  SHIPPED: { label: "已集運", color: "bg-amber-100 text-amber-700" },
  EXCEPTION: { label: "異常", color: "bg-red-100 text-red-700" },
  UNCLAIMED: { label: "無人認領", color: "bg-purple-100 text-purple-700" },
  PENDING_INFO: { label: "待補充資訊", color: "bg-orange-100 text-orange-700" },
  PENDING_REVIEW: { label: "待審核計費", color: "bg-yellow-100 text-yellow-700" },
  RETURNED: { label: "已退回", color: "bg-gray-100 text-gray-700" },
};

export function packageStatusDistribution(rows: readonly { status: string; count: number }[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const status = normalizePackageStatus(row.status);
    counts.set(status, (counts.get(status) ?? 0) + Number(row.count));
  }
  return Array.from(counts, ([status, value]) => ({ name: PACKAGE_STATUS_MAP[status]?.label ?? "狀態待確認", value }));
}

// ─── Shipment Status ───
export const SHIPMENT_STATUS_MAP: Record<string, { label: string; color: string; step: number }> = {
  PENDING_PAYMENT: { label: "待付款", color: "bg-orange-100 text-orange-700", step: 0 },
  AWAITING_REVIEW: { label: "付款審核中", color: "bg-yellow-100 text-yellow-700", step: 1 },
  PENDING: { label: "已審核，待安排", color: "bg-blue-100 text-blue-700", step: 2 },
  OCEAN_EXPRESS: { label: "已轉海快，待裝櫃", color: "bg-cyan-100 text-cyan-700", step: 2.5 },
  PROCESSING: { label: "已裝櫃，海運運輸中", color: "bg-indigo-100 text-indigo-700", step: 3 },
  CUSTOMS_INSPECTION: { label: "海關查驗中", color: "bg-orange-100 text-orange-700", step: 3.5 },
  SHIPPED: { label: "台灣派送中", color: "bg-purple-100 text-purple-700", step: 4 },
  DELIVERED: { label: "已送達", color: "bg-green-100 text-green-700", step: 5 },
  CANCELLED: { label: "已取消，包裹已退回入倉", color: "bg-gray-100 text-gray-700", step: -1 },
  RETURNED: { label: "審核退回，包裹已退回入倉", color: "bg-red-100 text-red-700", step: -2 },
};

export const SHIPMENT_TIMELINE_STEPS = [
  { key: "PENDING_PAYMENT", label: "待付款" },
  { key: "AWAITING_REVIEW", label: "付款審核中" },
  { key: "PENDING", label: "已審核，待安排" },
  { key: "OCEAN_EXPRESS", label: "已轉海快，待裝櫃" },
  { key: "PROCESSING", label: "已裝櫃，海運運輸中" },
  { key: "CUSTOMS_INSPECTION", label: "海關查驗中" },
  { key: "SHIPPED", label: "台灣派送中" },
  { key: "DELIVERED", label: "已送達" },
];

// ─── Transaction Status ───
export const TX_STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  APPROVED: { label: "已核准", color: "bg-green-100 text-green-700" },
  REJECTED: { label: "已拒絕", color: "bg-red-100 text-red-700" },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700" },
};

// ─── Furniture Order Status ───
export const FURNITURE_STATUS_MAP: Record<string, { label: string; color: string }> = {
  pending: { label: "待確認", color: "bg-yellow-100 text-yellow-700" },
  confirmed: { label: "已確認", color: "bg-blue-100 text-blue-700" },
  purchasing: { label: "採購中", color: "bg-indigo-100 text-indigo-700" },
  shipped: { label: "已發貨", color: "bg-purple-100 text-purple-700" },
  delivered: { label: "已送達", color: "bg-green-100 text-green-700" },
  cancelled: { label: "已取消", color: "bg-gray-100 text-gray-700" },
};

// ─── Invoice Status ───
export const INVOICE_STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待開立", variant: "outline" },
  issued: { label: "已開立", variant: "default" },
  voided: { label: "已作廢", variant: "destructive" },
  allowanced: { label: "已折讓", variant: "secondary" },
  error: { label: "開立失敗", variant: "destructive" },
};

// ─── Payment Status ───
export const PAYMENT_STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待付款", variant: "outline" },
  paid: { label: "已付款", variant: "default" },
  failed: { label: "付款失敗", variant: "destructive" },
  refunded: { label: "已退款", variant: "secondary" },
  cancelled: { label: "已取消", variant: "secondary" },
};

// ─── Transfer Status ───
export const TRANSFER_STATUS_MAP: Record<string, { label: string; color: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待審核", color: "bg-yellow-100 text-yellow-700", variant: "secondary" },
  reviewing: { label: "審核中", color: "bg-blue-100 text-blue-700", variant: "secondary" },
  approved: { label: "已核准", color: "bg-green-100 text-green-700", variant: "default" },
  rejected: { label: "已拒絕", color: "bg-red-100 text-red-700", variant: "destructive" },
};

// ─── Billing Category Map (計費類型中文化) ───
export const BILLING_CATEGORY_MAP = DEFAULT_BILLING_CATEGORY_LABELS;

export const billingCategoryLabel = resolveBillingCategoryLabel;

// ─── Helper: render status badge className ───
export function statusBadgeClass(
  map: Record<string, { color: string }>,
  status: string,
  fallback = "bg-gray-100 text-gray-700"
): string {
  return map[status]?.color ?? fallback;
}

export function statusLabel(
  map: Record<string, { label: string }>,
  status: string
): string {
  return map[status]?.label ?? "狀態待確認";
}
// ─── LINE Broadcast Status ───
export const BROADCAST_STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft: { label: "草稿", color: "bg-gray-100 text-gray-700" },
  sending: { label: "發送中", color: "bg-blue-100 text-blue-700" },
  sent: { label: "已發送", color: "bg-green-100 text-green-700" },
  failed: { label: "發送失敗", color: "bg-red-100 text-red-700" },
  scheduled: { label: "排程中", color: "bg-purple-100 text-purple-700" },
};
// ─── Referral Reward Status ───
export const REFERRAL_STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待發放", variant: "secondary" },
  credited: { label: "已發放", variant: "default" },
  cancelled: { label: "已取消", variant: "destructive" },
};
