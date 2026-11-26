import { readTransportProtectionSnapshot, protectionFeeLabel, readTransportProtectionSelection } from "./transportProtectionService";
export type CustomerFeePhase = "estimate" | "packing_required" | "confirmed" | "recorded" | "unavailable";
export interface CustomerFeeRow { id: string; kind: "base" | "minimum_difference" | "delivery" | "remote" | "surcharge" | "service" | "handling" | "discount"; label: string; amount: number | null; includedInTotal: boolean }
export interface CustomerFeeSummary { currency: "TWD"; phase: CustomerFeePhase; rows: CustomerFeeRow[]; total: number | null; notice: string; reconciliation: "matched" | "incomplete" | "mismatch" }
export function savedMoney(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : null;
  if (typeof value !== "string" || !/^-?(0|[1-9]\d*)(\.\d{1,2})?$/.test(value)) return null;
  const n = Number(value); return Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : null;
}
const object = (v: unknown): Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
const exactKinds: Record<string, [CustomerFeeRow["kind"], string]> = {
  "低消補足": ["minimum_difference", "低消補差"], "海快低消補足": ["minimum_difference", "低消補差"],
  "海快小包派送費": ["delivery", "小包派送費"], "偏遠地區派送費": ["remote", "偏遠派送費"],
  "超重附加費": ["surcharge", "超重附加費"], "超長附加費": ["surcharge", "超長附加費"], "會員等級優惠": ["discount", "會員優惠"],
};
const ordering: CustomerFeeRow["kind"][] = ["base", "minimum_difference", "delivery", "remote", "surcharge", "service", "handling", "discount"];
/** Read-only projection. total is supplied by caller from the saved response/record, never rebuilt from rows. */
export function customerFeeSummary(input: { phase: CustomerFeePhase; breakdown?: unknown; total: unknown; paymentSurcharge?: unknown; pointsDiscount?: unknown }): CustomerFeeSummary {
  const b = object(input.breakdown), rows: CustomerFeeRow[] = [];
  const blocked = input.phase === "packing_required" || input.phase === "unavailable";
  const total = blocked ? null : savedMoney(input.total);
  const add = (id: string, kind: CustomerFeeRow["kind"], label: string, value: unknown, necessary = false) => {
    const amount = savedMoney(value); if (amount === 0 && !necessary) return;
    rows.push({ id, kind, label, amount, includedInTotal: true });
  };
  const prefer = (...keys: string[]) => { for (const key of keys) if (b[key] !== undefined) return b[key]; return undefined; };
  if (!blocked) {
    add("base", "base", "基本運費", prefer("subtotal", "baseFreight", "initialSeaFreightCost", "totalFreight"), true);
    const d = prefer("totalDeliveryFee", "deliveryFee"), r = b.remoteFee;
    if (b.minChargeDiff !== undefined) add("minimum", "minimum_difference", "低消補差", b.minChargeDiff);
    if (d !== undefined) add("delivery", "delivery", "配送費", d);
    if (r !== undefined) add("remote", "remote", "偏遠派送費", r);
    if (b.totalOverweightFee !== undefined) add("overweight", "surcharge", "超重附加費", b.totalOverweightFee);
    if (b.totalOversizedFee !== undefined) add("oversized", "surcharge", "超長附加費", b.totalOversizedFee);
    const discount = object(b.levelInfo).savedAmount;
    const protection = readTransportProtectionSnapshot(b.transportProtectionService);
    if (b.transportProtectionService !== undefined) add(protection ? `transport-protection-${protection.config.serviceItemId}` : 'transport-protection-unknown', 'service', protection ? protectionFeeLabel(protection) : '運輸保障（待核對）', protection ? protection.feeMoneyCents / 100 : null, true);
    const surcharges = Array.isArray(b.surcharges) ? b.surcharges : [];
    for (let i = 0; i < surcharges.length; i++) {
      const s = object(surcharges[i]), name = typeof s.name === "string" ? s.name : "";
      if (s.transportProtectionServiceId !== undefined && b.transportProtectionService !== undefined) continue;
      const pair = exactKinds[name] ?? (name.startsWith("附加服務：") ? ["service", "附加服務"] as const : name.startsWith("偏遠地區派送 (") ? ["remote", "偏遠派送費"] as const : ["surcharge", "既有費用項目"] as const);
      // A supplied aggregate (including explicit unknown/null) is authoritative;
      // do not print the same saved fee a second time or invent a numeric fallback.
      if (pair[0] === "minimum_difference" && b.minChargeDiff !== undefined || pair[0] === "delivery" && d !== undefined || pair[0] === "remote" && r !== undefined || name === "超重附加費" && b.totalOverweightFee !== undefined || name === "超長附加費" && b.totalOversizedFee !== undefined) continue;
      add(`charge-${i}`, pair[0], pair[1], s.amount);
    }
    if (!surcharges.some(s => object(s).name === "會員等級優惠") && savedMoney(discount) !== null) add("member-discount", "discount", "會員優惠", -savedMoney(discount)!);
    if (b.additionalServicesFee !== undefined && b.transportProtectionService === undefined && !surcharges.some(s => typeof object(s).name === "string" && (object(s).name as string).startsWith("附加服務："))) add("services", "service", "附加服務", b.additionalServicesFee);
    if (input.paymentSurcharge !== undefined) add("handling", "handling", "已收取手續費", input.paymentSurcharge);
    if (input.pointsDiscount !== undefined && savedMoney(input.pointsDiscount) !== null) add("points", "discount", "已保存折抵", -savedMoney(input.pointsDiscount)!);
  }
  if (blocked) {
    const selected = object(b.seaSettlementContext).additionalServiceItems;
    if (Array.isArray(selected)) {
      const service = selected.map(object).find(value => readTransportProtectionSelection(value.transportProtection) !== null);
      const protection = readTransportProtectionSelection(service?.transportProtection);
      if (protection) add(`transport-protection-${protection.config.serviceItemId}`, 'service', `${typeof service?.name === 'string' ? service.name : '運輸保障'}（基本運費 × ${protection.config.rateBps / 100}%，待確認）`, null, true);
    }
  }
  rows.sort((a, b) => ordering.indexOf(a.kind) - ordering.indexOf(b.kind));
  const complete = total !== null && rows.length > 0 && rows.every(row => row.amount !== null);
  const sum = rows.reduce((n, row) => n + (row.amount ?? 0), 0);
  const reconciliation = !complete ? "incomplete" : Math.abs(sum - total!) < 0.005 ? "matched" : "mismatch";
  const notice = input.phase === "packing_required" ? "待打包核對，尚無已確認應付金額。" : input.phase === "unavailable" ? "費用尚無法確認，請聯絡客服。" : reconciliation !== "matched" ? "部分明細待客服核對；未知費用不是零元。" : input.phase === "estimate" ? "僅供預估，正式費用依實際核對結果。" : input.phase === "confirmed" ? "費用已核對，不代表款項已核准。" : "依本單已保存費用顯示。";
  // Per-package amounts explain the saved base freight; they are not extra charges.
  // Project them only after reconciliation so neither totals nor historical rates change.
  if (!blocked && Array.isArray(b.packages)) {
    const details: CustomerFeeRow[] = [];
    b.packages.forEach((value, index) => {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return;
      const item = object(value), method = typeof item.calcMethod === "string" ? item.calcMethod.trim() : "";
      const customerMethod = /[\u3400-\u9fff]/.test(method) && !/cat_|內部|内部|工程|伺服器|服務器|服务器|server|來源|来源|版本|備註|备注|人員|人员|internal|source|version|note|metadata|snapshot/i.test(method) ? method : "計費方式待確認";
      details.push({ id: `package-${index}`, kind: "base", label: `包裹 ${index + 1}・${customerMethod}（已含基本運費）`, amount: savedMoney(item.rawFee ?? item.finalFee), includedInTotal: true });
    });
    rows.splice(1, 0, ...details);
  }
  return { currency: "TWD", phase: input.phase, rows, total, notice, reconciliation };
}
/** Uses only returned estimate amounts. Minimum difference derives from two already returned amounts, not today's rules. */
export function estimateFeeSummary(result: unknown): CustomerFeeSummary {
  const b = object(result);
  const base = savedMoney(b.mode === "sea_express" ? b.totalFreight : b.initialSeaFreightCost);
  const freight = savedMoney(b.mode === "sea_express" ? b.finalFreight : b.finalSeaFreightCost);
  return customerFeeSummary({ phase: b.measurementStatus === "packing_required" ? "packing_required" : "estimate", total: b.finalTotal,
    breakdown: { ...b, subtotal: base, minChargeDiff: base !== null && freight !== null ? freight - base : null } });
}
