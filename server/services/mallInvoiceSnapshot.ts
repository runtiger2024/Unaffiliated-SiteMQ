import { createHash } from "node:crypto";
import type { MallOrder, MallOrderItem, MallPayment, MallFulfillmentGroup, MallExtraChargeQuote } from "../../drizzle/schema";
import type { MallInvoiceIntentPayload } from "../../shared/mallV397Invoice";
import { twdToCents, centsToTwd, sumTwd } from "../../shared/mall";

export const invoicePayloadHash = (payload: MallInvoiceIntentPayload) => createHash("sha256").update(JSON.stringify(payload)).digest("hex");
export function mallMerchantIdentity(ban: unknown): string {
  if (typeof ban === "number" && Number.isSafeInteger(ban)) ban = String(ban);
  if (typeof ban !== "string" || !/^\d{8}$/.test(ban)) throw new Error("FINANCE_REQUIRED: 商城發票商家識別未確認");
  return `AMEGO:${ban}:f0401-v397`;
}
export function merchantBan(identity: string): string {
  const match = /^AMEGO:(\d{8}):f0401-v397$/.exec(identity);
  if (!match) throw new Error("FINANCE_REQUIRED: 原商城發票商家識別不受支持");
  return match[1];
}
export type InvoiceOrder = Pick<MallOrder, "id" | "amount" | "invoiceSnapshot">;
export type InvoiceItem = Pick<MallOrderItem, "id" | "orderId" | "groupId" | "deliveryMode" | "warehouseId" | "quantity" | "unitPrice" | "lineTotal" | "snapshot">;
export type InvoicePayment = Pick<MallPayment, "id" | "orderId" | "purpose" | "status" | "amount" | "groupId" | "quoteId" | "reviewedAt" | "reviewedBy">;
export type InvoiceGroup = Pick<MallFulfillmentGroup, "id" | "orderId" | "warehouseId" | "deliveryMode" | "quoteRevision" | "extraChargeStatus">;
export type InvoiceQuote = Pick<MallExtraChargeQuote, "id" | "orderId" | "groupId" | "revision" | "status" | "amount" | "description" | "acceptedAt">;
export function invoiceChargesReady(order: InvoiceOrder, pay: InvoicePayment[], groups: InvoiceGroup[], quotes: InvoiceQuote[]): boolean {
  const bases = pay.filter(p => p.purpose === "BASE");
  if (bases.length !== 1 || bases[0].orderId !== order.id || bases[0].status !== "APPROVED" || !bases[0].reviewedAt || !bases[0].reviewedBy || twdToCents(bases[0].amount) !== twdToCents(order.amount)) return false;
  if (!groups.length || groups.some(g => g.orderId !== order.id)) return false;
  for (const g of groups) {
    if (g.deliveryMode === "WAREHOUSE") { if (g.extraChargeStatus !== "NOT_REQUIRED") return false; continue; }
    const q = quotes.find(q => q.groupId === g.id && q.revision === g.quoteRevision && q.status !== "SUPERSEDED");
    if (!q || q.orderId !== order.id || q.status !== "ACCEPTED" || !q.acceptedAt) return false;
    const linked = pay.filter(p => p.purpose === "EXTRA" && p.groupId === g.id);
    if (twdToCents(q.amount) === 0) { if (g.extraChargeStatus !== "NOT_REQUIRED" || linked.length) return false; }
    else if (g.extraChargeStatus !== "PAID" || linked.length !== 1 || linked[0].quoteId !== q.id || linked[0].orderId !== order.id || linked[0].status !== "APPROVED" || !linked[0].reviewedAt || !linked[0].reviewedBy || twdToCents(linked[0].amount) !== twdToCents(q.amount)) return false;
  }
  return pay.every(p => p.orderId === order.id && (p.purpose === "BASE" || groups.some(g => g.id === p.groupId && g.deliveryMode === "DIRECT_TW")) && p.status === "APPROVED");
}
export function buildMallInvoiceSnapshot(order: InvoiceOrder, items: InvoiceItem[], pay: InvoicePayment[], groups: InvoiceGroup[], quotes: InvoiceQuote[], merchantIdentity: string): MallInvoiceIntentPayload {
  merchantBan(merchantIdentity);
  if (!invoiceChargesReady(order, pay, groups, quotes)) throw new Error("FINANCE_REQUIRED: 配送費用與全額人工核款尚未完整");
  const buyerIdentifier = order.invoiceSnapshot.taxId || "0000000000";
  const buyerName = (order.invoiceSnapshot.taxId ? order.invoiceSnapshot.invoiceTitle : order.invoiceSnapshot.buyerName)?.trim();
  if (!buyerName || buyerName.length > 128 || (buyerIdentifier !== "0000000000" && !/^\d{8}$/.test(buyerIdentifier))) throw new Error("FINANCE_REQUIRED: 缺少已凍結的發票買方姓名或公司抬頭");
  if (!items.length || items.length > 9999) throw new Error("FINANCE_REQUIRED: 發票缺少商品快照");
  const lines: MallInvoiceIntentPayload["items"] = [...items].sort((a, b) => a.id - b.id).map(item => {
    const g = groups.find(g => g.id === item.groupId);
    const description = item.snapshot.productName.trim();
    if (item.orderId !== order.id || !g || g.warehouseId !== item.warehouseId || g.deliveryMode !== item.deliveryMode || !description || Array.from(description).length > 256 || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 || BigInt(twdToCents(item.unitPrice)) * BigInt(item.quantity) !== BigInt(twdToCents(item.lineTotal)) || twdToCents(item.snapshot.unitPrice) !== twdToCents(item.unitPrice)) throw new Error("FINANCE_REQUIRED: 商品快照／數量／成交金額或來源不一致");
    return { sourceItemId: item.id, sourceGroupId: item.groupId, description, quantity: item.quantity, unitPrice: item.unitPrice, amount: item.lineTotal };
  });
  if (twdToCents(sumTwd(lines.map(i => i.amount))) !== twdToCents(order.amount)) throw new Error("FINANCE_REQUIRED: 商品逐項總和與BASE不一致");
  for (const q of [...quotes].filter(q => q.status === "ACCEPTED").sort((a, b) => a.groupId - b.groupId)) {
    if (!groups.some(g => g.id === q.groupId && g.deliveryMode === "DIRECT_TW" && g.quoteRevision === q.revision)) throw new Error("FINANCE_REQUIRED: 配送報價來源不一致");
    if (twdToCents(q.amount) > 0) {
      if (!q.description.trim() || Array.from(q.description.trim()).length > 256) throw new Error("FINANCE_REQUIRED: 配送費用明細名稱無效");
      lines.push({ sourceItemId: null, sourceGroupId: q.groupId, description: q.description.trim(), quantity: 1, unitPrice: q.amount, amount: q.amount });
    }
  }
  const totalAmount = sumTwd(lines.map(i => i.amount));
  if (twdToCents(totalAmount) !== twdToCents(sumTwd(pay.map(p => p.amount)))) throw new Error("FINANCE_REQUIRED: 票面總和與核准實收不一致");
  const cents = BigInt(twdToCents(totalAmount));
  const sales = buyerIdentifier === "0000000000" ? cents : ((cents * BigInt(100) + BigInt(5250)) / BigInt(10500)) * BigInt(100);
  return { version: 397, orderId: order.id, orderKey: `MALL-${order.id}`, merchantIdentity, buyerIdentifier, buyerName, buyerEmail: order.invoiceSnapshot.email || null, items: lines, salesAmount: centsToTwd(Number(sales)), taxAmount: centsToTwd(Number(cents - sales)), totalAmount, currency: "TWD" };
}
export function mallInvoiceFormatSupported(payload: MallInvoiceIntentPayload): boolean {
  const cents = twdToCents(payload.totalAmount);
  return cents > 0 && cents % 100 === 0 && cents <= 999999999999;
}
export function mallInvoiceBody(payload: MallInvoiceIntentPayload) {
  if (!mallInvoiceFormatSupported(payload)) throw new Error("FINANCE_REQUIRED: 小數發票總額尚無可靠支持，不得湊整數");
  return { OrderId: payload.orderKey, BuyerIdentifier: payload.buyerIdentifier, BuyerName: payload.buyerName, BuyerEmailAddress: payload.buyerEmail ?? "", ProductItem: payload.items.map(i => ({ Description: i.description, Quantity: i.quantity, UnitPrice: i.unitPrice, Amount: i.amount, TaxType: 1 })), TaxType: 1, TaxRate: "0.05", SalesAmount: payload.salesAmount, TaxAmount: payload.taxAmount, TotalAmount: payload.totalAmount, FreeTaxSalesAmount: "0", ZeroTaxSalesAmount: "0", DetailVat: 1, DetailAmountRound: 0, ...(payload.buyerIdentifier === "0000000000" && payload.buyerEmail ? { CarrierType: "amego", CarrierId1: payload.buyerEmail, CarrierId2: payload.buyerEmail } : {}) };
}
export function record(value: unknown): Record<string, unknown> | null { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function exact(value: unknown, amount: string): boolean { try { return (typeof value === "number" || typeof value === "string") && twdToCents(String(value)) === twdToCents(amount); } catch { return false; } }
/** Official YYYYMMDD is a civil date, not a query/confirmation timestamp. */
export function mallOriginalInvoiceDate(value: unknown): Date | null {
  if (value === undefined || value === null) return null;
  if (!(typeof value === "string" || (typeof value === "number" && Number.isSafeInteger(value)))) throw new Error("FINANCE_REQUIRED: 原發票日期無效");
  const text = String(value);
  if (!/^[1-9]\d{7}$/.test(text)) throw new Error("FINANCE_REQUIRED: 原發票日期無效");
  const year = Number(text.slice(0, 4)), month = Number(text.slice(4, 6)), day = Number(text.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("FINANCE_REQUIRED: 原發票日期無效");
  return date;
}
/** f0401 returns invoice_time as Unix seconds; invoice_query instead uses YYYYMMDD. */
function issueOriginalInvoiceDate(row: Record<string, unknown>): Date | null {
  if (row.invoice_date !== undefined && row.invoice_date !== null) return mallOriginalInvoiceDate(row.invoice_date);
  if (row.invoice_time === undefined || row.invoice_time === null) return null;
  if (typeof row.invoice_time !== "number" || !Number.isSafeInteger(row.invoice_time) || row.invoice_time <= 0) throw new Error("FINANCE_REQUIRED: 原發票時間無效");
  const instant = new Date(row.invoice_time * 1000);
  if (!Number.isFinite(instant.getTime())) throw new Error("FINANCE_REQUIRED: 原發票時間無效");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const civil = ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value ?? "").join("");
  return mallOriginalInvoiceDate(civil);
}
export type MallInvoiceReceipt = { number: string; random: string | null; uploaded: boolean; voided: boolean; invoiceDate: Date | null; row: Record<string, unknown> };
/** Raw official issue response may omit echoes. Query recovery requires every identity and monetary field. */
export function parseMallInvoiceReceipt(value: unknown, payload: MallInvoiceIntentPayload, query: boolean, expectedNumber: string | null = null): MallInvoiceReceipt | null {
  const outer = record(value);
  if (outer?.code !== 0) return null;
  const row = query ? record(outer.data) : record(outer.data) ?? outer;
  if (!row || typeof row.invoice_number !== "string" || !/^[A-Z]{2}\d{8}$/.test(row.invoice_number)) return null;
  if (expectedNumber && expectedNumber !== row.invoice_number) throw new Error("供應商發票號碼不一致");
  for (const [field, expected] of [["order_id", payload.orderKey], ["buyer_identifier", payload.buyerIdentifier], ["buyer_name", payload.buyerName]] as const) if ((query || row[field] !== undefined) && row[field] !== expected) throw new Error(`供應商發票${field}身份不一致`);
  for (const [field, amount] of [["total_amount", payload.totalAmount], ["sales_amount", payload.salesAmount], ["tax_amount", payload.taxAmount]] as const) if ((query || row[field] !== undefined) && !exact(row[field], amount)) throw new Error("供應商發票金額不一致");
  if (row.seller_identifier !== undefined && row.seller_identifier !== merchantBan(payload.merchantIdentity)) throw new Error("供應商發票商家不一致");
  if (query && (typeof row.invoice_status !== "number" || ![1, 2, 3, 31, 32, 91, 99].includes(row.invoice_status) || typeof row.invoice_type !== "string" || !["C0401", "A0401", "C0501", "A0501", "C0701"].includes(row.invoice_type))) return null;
  return { number: row.invoice_number, random: typeof row.random_number === "string" ? row.random_number : null, uploaded: row.invoice_status === 99, voided: ["C0501", "A0501"].includes(String(row.invoice_type)) && row.invoice_status === 99 && (!Array.isArray(row.wait) || row.wait.length === 0), invoiceDate: query ? mallOriginalInvoiceDate(row.invoice_date) : issueOriginalInvoiceDate(row), row };
}
