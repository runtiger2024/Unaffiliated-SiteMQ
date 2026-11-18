import { reliableInstant } from "./shipmentFreshness";
import type { CustomerFeeSummary } from "./customerFeeSummary";
import { savedMoney } from "./customerFeeSummary";
export interface CustomerFeeDocumentMeta { kind: "estimate" | "shipment"; quoteNo: string | null; shipmentNo: string | null; quotedAt: string | null; checkedAt: string | null; checkStatus: "estimated" | "checked" | "unknown" }
const numberLabel = (v: unknown) => typeof v === "string" && v.trim() && v.length <= 128 && !/[\u0000-\u001f]/.test(v) ? v.trim() : null;
export function estimateFeeDocument(quoteId: number, savedCreatedAt: unknown): CustomerFeeDocumentMeta {
  return { kind: "estimate", quoteNo: Number.isSafeInteger(quoteId) && quoteId > 0 ? String(quoteId) : null, shipmentNo: null, quotedAt: reliableInstant(savedCreatedAt), checkedAt: null, checkStatus: "estimated" };
}
/** checkedAt is passed only AFTER the existing settlement verifier succeeds; it is not payment approval time. */
export function shipmentFeeDocument(shipmentNo: unknown, checkedAt?: unknown): CustomerFeeDocumentMeta {
  const at = reliableInstant(checkedAt);
  return { kind: "shipment", quoteNo: null, shipmentNo: numberLabel(shipmentNo), quotedAt: at, checkedAt: at, checkStatus: at ? "checked" : "unknown" };
}
export const escapeFeeHtml = (v: string): string => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Render only fee/meta fields; caller must still guard member scope and export generation before sharing. */
export function customerFeeDocumentHtml(summary: CustomerFeeSummary, meta: CustomerFeeDocumentMeta, exportedAt: Date | string): string {
  const exported = reliableInstant(exportedAt); if (!exported) throw new Error("文件產生日期無效");
  const money = (value: unknown) => { const n = savedMoney(value); return n === null ? "待確認" : `NT$ ${n.toFixed(2)}`; };
  const date = (iso: string | null) => iso ? escapeFeeHtml(iso) : "未提供";
  const status = { estimated: "僅供預估", checked: "費用已核對，不代表款項已核准", unknown: "核對狀態待確認" }[meta.checkStatus];
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>費用明細</title></head><body><h1>費用明細</h1><p>集運單號：${escapeFeeHtml(meta.shipmentNo ?? "尚未建立")}</p><p>報價編號：${escapeFeeHtml(meta.quoteNo ?? "未提供")}</p><p>報價日期：${date(meta.quotedAt)}</p><p>核對日期：${date(meta.checkedAt)}</p><p>${status}</p><p>文件產生日期：${date(exported)}</p><table>${summary.rows.map(row => `<tr><th>${escapeFeeHtml(row.label)}</th><td>${money(row.amount)}</td></tr>`).join("")}</table><p>${summary.phase === "estimate" ? "預估合計" : "本單費用"}：${money(summary.total)}</p><p>${escapeFeeHtml(summary.notice)}</p></body></html>`;
}
