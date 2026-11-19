import { z } from "zod";
// Mirrors existing payment_status and invoice_status; NONE means no invoice row,
// not a database enum value. A pending payment does not imply a pending invoice.
export const shipmentReconciliationPaymentStatuses = ["pending", "paid", "failed", "refunded", "expired"] as const;
export const shipmentReconciliationInvoiceStatuses = ["issued", "voided", "allowance", "error", "NONE"] as const;
const text = z.string().trim().min(1).max(100).optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(`${v}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v; }, "日期無效").optional();
export const reconciliationQuerySchema = z.object({ scope:z.enum(["MALL","SHIPMENT"]).default("MALL"), orderNo:text, paymentBusiness:z.enum(["MALL","SHIPMENT"]).optional(), paymentId:z.number().int().positive().optional(), merchantTradeNo:text, trackingNumber:text, productName:text, skuCode:text, paymentStatus:text, invoiceStatus:text, startDate:date, endDate:date, page:z.number().int().min(1).max(1000000).default(1), limit:z.number().int().min(1).max(100).default(20) }).strict().superRefine((q,c) => {
  if(q.startDate && q.endDate && q.startDate > q.endDate) c.addIssue({code:"custom",message:"起日不可晚於迄日"});
  if((q.paymentId || q.merchantTradeNo) && !q.paymentBusiness) c.addIssue({code:"custom",message:"付款搜尋請選擇付款業務種類"});
  if(q.paymentBusiness && q.paymentBusiness !== q.scope || q.scope === "MALL" && q.merchantTradeNo) c.addIssue({code:"custom",message:"付款識別與業務範圍不符"});
  const statuses: readonly string[]=q.scope === "MALL" ? ["PENDING","REVIEWING","APPROVED","REJECTED","REFUNDED"] : shipmentReconciliationPaymentStatuses;
  const invoices: readonly string[]=q.scope === "MALL" ? ["NONE","ISSUING","ISSUED","ERROR","VOIDED"] : shipmentReconciliationInvoiceStatuses;
  if(q.paymentStatus && !statuses.includes(q.paymentStatus) || q.invoiceStatus && !invoices.includes(q.invoiceStatus)) c.addIssue({code:"custom",message:"狀態與業務範圍不符"});
});
export type ReconciliationQuery = z.input<typeof reconciliationQuerySchema>;
export interface ReconciliationEntity { entityType:"MALL"|"SHIPMENT"; entityId:number; number:string|null; createdAt:string|null; payableAmount:string|null; amountStatus:"KNOWN"|"PENDING_CHECK"|"UNKNOWN"; paymentStatus:string|null; invoiceStatus:string|null; relatedShipmentNumbers?:string[]; allocatedShippingAmount?:null }
export function csvCell(value:unknown) { let v=value === null || value === undefined ? "未知" : String(value); if (/^[\s\u0000-\u001f\u007f]*[=+\-@]/.test(v) || /^[\u0000-\u001f\u007f]/.test(v)) v=`'${v}`; return `"${v.replaceAll('"','""')}"`; }
export function reconciliationCSV(rows:readonly (readonly unknown[])[]) { return "\ufeff"+rows.map(row => row.map(csvCell).join(",")).join("\r\n")+"\r\n"; }
