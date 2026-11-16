import type { DeliveryMode, InvoiceSnapshot, RecipientSnapshot } from "./mall";
export interface MallMemberSnapshot { userId: number; memberNo: string | null; name: string | null; capturedAt: string }
/** Sequence must come from atomic DB UPSERT RETURNING in the order transaction, after idempotency lookup. */
export function mallTaipeiMinute(at: Date): string {
  if (!Number.isFinite(at.getTime())) throw new Error("TIME_INVALID");
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (key: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === key)?.value ?? "";
  return [get("year"), get("month"), get("day"), get("hour"), get("minute")].join("");
}
export function formatMallOrderNo(minute: string, sequence: bigint | string): string {
  if (!/^\d{12}$/.test(minute)) throw new Error("FS_MINUTE_INVALID");
  const d = new Date(`${minute.slice(0, 4)}-${minute.slice(4, 6)}-${minute.slice(6, 8)}T${minute.slice(8, 10)}:${minute.slice(10, 12)}:00+08:00`);
  if (!Number.isFinite(d.getTime()) || mallTaipeiMinute(d) !== minute) throw new Error("FS_MINUTE_INVALID");
  const raw = String(sequence);
  if (!/^[1-9]\d*$/.test(raw) || BigInt(raw) > BigInt("9223372036854775807")) throw new Error("FS_SEQUENCE_INVALID");
  return `FS${minute}-${raw}`;
}
export function mallRecipientForDelivery(mode: DeliveryMode, recipient?: RecipientSnapshot | null): RecipientSnapshot | null {
  if (mode === "WAREHOUSE") return null;
  if (mode !== "DIRECT_TW" || !recipient || !recipient.name.trim() || !recipient.phone.trim() || !recipient.address.trim() || recipient.name.trim().length > 128 || recipient.phone.trim().length > 32 || recipient.address.trim().length > 2000) throw new Error("DIRECT_RECIPIENT_REQUIRED");
  return { name: recipient.name.trim(), phone: recipient.phone.trim(), address: recipient.address.trim() };
}
export function mallInvoiceBuyerSnapshot(invoice: InvoiceSnapshot, member: MallMemberSnapshot, explicitBuyerName?: string | null): InvoiceSnapshot {
  const name = invoice.type === "COMPANY" ? invoice.invoiceTitle.trim() : (member.name?.trim() || explicitBuyerName?.trim() || "");
  if (!name || name.length > 128) throw new Error("INVOICE_BUYER_NAME_REQUIRED");
  return { ...invoice, buyerName: name, buyerNameSource: invoice.type === "COMPANY" ? "COMPANY_TITLE" : member.name?.trim() ? "MEMBER_SNAPSHOT" : "INVOICE_INPUT" };
}
