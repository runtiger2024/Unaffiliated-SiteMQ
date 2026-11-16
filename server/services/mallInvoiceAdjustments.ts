import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { invoices, invoiceAllowances } from "../../drizzle/schema";
import type { Invoice, MallOrder } from "../../drizzle/schema";
import { sumTwd, twdToCents } from "../../shared/mall";
import { assertRevision } from "../../shared/warehouse";
import { voidInvoice, issueAllowance, queryInvoice, isAmegoAllowanceSuccess, getAllowanceNumber } from "./amego";
import type { IssueAllowanceParams } from "./amego";
import { withTransaction, orderLock, bumpOrder, event, fail, guard, now, type Tx } from "./mallCore";

/** Reserve the entire namespace, including malformed keys: never fall back to legacy issuing. */
export const isMallInvoiceKey = (key: string) => /^MALL(?:-|$)/i.test(key.trim());
export function mallOrderIdFromKey(key: string): number {
  if (!/^MALL-[1-9]\d*$/.test(key)) fail("商城發票關聯鍵不一致，請由財務確認");
  const id = Number(key.slice(5));
  if (!Number.isSafeInteger(id)) fail("商城發票關聯鍵無效");
  return id;
}
export async function lockedMallInvoice(tx: Tx, order: MallOrder, invoiceId = order.invoiceId): Promise<Invoice> {
  const key = `MALL-${order.id}`;
  if (!invoiceId || order.invoiceId !== invoiceId || order.invoiceRequestKey !== key)
    fail("商城訂單與發票身份不一致", "CONFLICT");
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
  if (!invoice || invoice.orderId !== key || invoice.userId !== order.userId || invoice.shipmentId !== null ||
      (order.invoiceNumber !== null && invoice.invoiceNumber !== order.invoiceNumber))
    fail("商城訂單與發票身份不一致", "CONFLICT");
  return invoice;
}
type VoidEvidence = { id: string; state: "PENDING" | "UNKNOWN" | "FAILED" | "CONFIRMED"; invoiceNumber: string; reason: string; result?: unknown };
type FinanceEvidence = { version: 394; orderKey: string; invoiceId: number; void?: VoidEvidence };
function financeEvidence(invoice: Invoice): FinanceEvidence | null {
  const value = invoice.amegoResponse?.mallFinance;
  return value?.version === 394 && value.orderKey === invoice.orderId && value.invoiceId === invoice.id ? value : null;
}
function responseWith(invoice: Invoice, evidence: FinanceEvidence) {
  return { previous: invoice.amegoResponse?.mallFinance ? invoice.amegoResponse.previous : invoice.amegoResponse ?? null, mallFinance: evidence };
}
function queryRow(result: unknown, key: string, number: string): Record<string, unknown> | null {
  if (!result || typeof result !== "object") return null;
  const value = result as Record<string, unknown>;
  if (value.code !== 0) return null;
  const row = value.data && !Array.isArray(value.data) && typeof value.data === "object" ? value.data as Record<string, unknown> : value;
  // Query was made by the SAME order key. Any echoed identity must also agree.
  if (row.invoice_number !== number || (row.order_id !== undefined && row.order_id !== key)) return null;
  return row;
}
function confirmedVoid(result: unknown, key: string, number: string): boolean {
  const row = queryRow(result, key, number);
  return !!row && (row.status === "voided" || row.invoice_status === "voided");
}
function confirmedVoidEvidence(proof: VoidEvidence | undefined, invoice: Invoice): boolean {
  if (proof?.state !== "CONFIRMED" || proof.invoiceNumber !== invoice.invoiceNumber || !proof.result || typeof proof.result !== "object") return false;
  const result = proof.result as Record<string, unknown>;
  return result.code === 0 && (result.invoice_number === undefined || confirmedVoid(result, invoice.orderId, proof.invoiceNumber));
}
export interface MallInvoiceAdjustmentAdapter {
  void(numbers: string[]): Promise<unknown>;
  allowance(params: IssueAllowanceParams): Promise<unknown>;
  lookup(key: string): Promise<unknown>;
}
const actualAdapter: MallInvoiceAdjustmentAdapter = {
  void: voidInvoice, allowance: issueAllowance, lookup: key => queryInvoice("order", key),
};
export type MallFinanceInput = { invoiceId: number; orderId?: number; expectedRevision?: number };
async function financeLock(tx: Tx, input: MallFinanceInput) {
  const [found] = await tx.select().from(invoices).where(eq(invoices.id, input.invoiceId));
  if (!found) fail("發票不存在", "NOT_FOUND");
  const orderId = mallOrderIdFromKey(found.orderId);
  if (input.orderId !== undefined && input.orderId !== orderId) fail("商城發票不屬於此訂單", "CONFLICT");
  const order = await orderLock(tx, orderId);
  const invoice = await lockedMallInvoice(tx, order, input.invoiceId);
  return { order, invoice };
}

/** Caller MUST already hold orderLock in this transaction. No getDb, nested transaction or provider call.
 * Returns cannot accept partial allowance as VOIDED. Only bound, confirmed supplier VOID changes the order.
 * Call this before the existing NONE/VOIDED refund guard; use the returned order (revision may advance).
 */
export async function reconcileMallInvoiceInTransaction(tx: Tx, order: MallOrder, actor: number | null = null): Promise<MallOrder> {
  if (order.invoiceStatus === "NONE") {
    if (order.invoiceId || order.invoiceRequestKey || order.invoiceNumber) fail("訂單已有發票保留身份，不能視為未開票", "CONFLICT");
    const [orphan] = await tx.select().from(invoices).where(eq(invoices.orderId, `MALL-${order.id}`)).for("update");
    if (orphan) fail("訂單已有未關聯發票，請先確認財務狀態", "CONFLICT");
    return order;
  }
  const invoice = await lockedMallInvoice(tx, order);
  const evidence = financeEvidence(invoice)?.void;
  if (invoice.status === "voided" && confirmedVoidEvidence(evidence, invoice)) {
    if (order.invoiceStatus !== "VOIDED") {
      await bumpOrder(tx, order.id, { invoiceStatus: "VOIDED" });
      await event(tx, order, actor, "INVOICE_VOIDED", "電子發票已確認作廢。", `invoice-void:${invoice.orderId}`);
      return { ...order, invoiceStatus: "VOIDED", revision: order.revision + 1 };
    }
    return order;
  }
  if (order.invoiceStatus === "VOIDED") fail("發票作廢尚無供應商確認證據", "CONFLICT");
  return order;
}

/** Optional evidence-only contract for a future partial refund workflow. Does NOT authorize refund or change NONE/VOIDED guard.
 * Under the same order lock, amounts are exact TWD and only supplier-confirmed, bound allowance rows count.
 * existingRefundedAmount must be subtracted by returns; all its other approval/payment/stock guards still apply.
 */
export async function mallInvoiceAllowanceEvidenceInTransaction(tx: Tx, order: MallOrder) {
  const invoice = await lockedMallInvoice(tx, order);
  const rows = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
  const confirmed = rows.filter(row => {
    const proof = row.amegoResponse?.mallAllowance;
    const result = row.amegoResponse?.providerResult;
    const suppliedNumber = isAmegoAllowanceSuccess(result) ? getAllowanceNumber(result) : null;
    const queried = queryRow(result, invoice.orderId, invoice.invoiceNumber ?? "");
    const queryConfirmed = Array.isArray(queried?.allowances) && queried.allowances.some((p: Record<string, unknown>) => p.request_key === proof?.requestKey && p.amount === row.amount && p.allowance_number === row.allowanceNumber && p.status === "issued");
    return row.status === "issued" && row.invoiceNumber === invoice.invoiceNumber && !!row.allowanceNumber &&
      proof?.version === 394 && proof.orderKey === invoice.orderId && proof.invoiceId === invoice.id &&
      proof.state === "CONFIRMED" && proof.amount === row.amount && proof.allowanceNumber === row.allowanceNumber &&
      (suppliedNumber === row.allowanceNumber || queryConfirmed);
  });
  const amount = sumTwd(confirmed.map(row => row.amount));
  if (twdToCents(amount) > twdToCents(invoice.totalAmount)) fail("折讓證據金額超過原發票", "CONFLICT");
  return { orderId: order.id, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, confirmedAllowanceAmount: amount,
    invoiceTotalAmount: invoice.totalAmount, allowanceNumbers: confirmed.map(row => row.allowanceNumber!), authorizesRefund: false as const };
}
export async function voidMallInvoice(actor: number, input: MallFinanceInput & { reason: string }, adapter = actualAdapter) {
  if (!input.reason.trim()) fail("作廢須填寫原因");
  const prepared = await withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    const evidence = financeEvidence(invoice);
    if (confirmedVoidEvidence(evidence?.void, invoice) && invoice.status === "voided") {
      await reconcileMallInvoiceInTransaction(tx, order, actor);
      return { done: true as const, invoice, operation: evidence!.void!, first: false };
    }
    if (input.expectedRevision === undefined || input.orderId === undefined) fail("請從商城訂單財務入口重新讀取版本後作廢");
    guard(() => assertRevision(order.revision, input.expectedRevision!));
    if (order.invoiceStatus !== "ISSUED" || !invoice.invoiceNumber || !["issued", "allowance", "voided"].includes(invoice.status)) fail("發票尚未確認開立，無法作廢");
    const allowances = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
    if (allowances.some(row => row.status !== "voided")) fail("已有折讓或待確認折讓，請先由財務處理，不得整單作廢");
    const reserve = !evidence?.void || evidence.void.state === "FAILED" || evidence.void.state === "CONFIRMED";
    const first = reserve && invoice.status !== "voided";
    const operation: VoidEvidence = reserve ? { id: randomUUID(), state: first ? "PENDING" : "UNKNOWN", invoiceNumber: invoice.invoiceNumber, reason: input.reason.trim() } : evidence!.void!;
    if (reserve) {
      await tx.update(invoices).set({ amegoResponse: responseWith(invoice, { version: 394, orderKey: invoice.orderId, invoiceId: invoice.id, void: operation }), updatedAt: now() }).where(eq(invoices.id, invoice.id));
      await bumpOrder(tx, order.id);
      await event(tx, order, actor, "INVOICE_VOID_REQUESTED", "電子發票作廢待確認。", `invoice-void-request:${operation.id}`);
    }
    return { done: false as const, invoice, operation, first };
  });
  if (prepared.done) return { success: true, status: "VOIDED" as const };
  let result: unknown = null;
  try { result = prepared.first ? await adapter.void([prepared.operation.invoiceNumber]) : await adapter.lookup(prepared.invoice.orderId); } catch { /* Ambiguous: never blind resend. */ }
  const success = prepared.first ? !!result && typeof result === "object" && (result as { code?: unknown }).code === 0 : confirmedVoid(result, prepared.invoice.orderId, prepared.operation.invoiceNumber);
  const failed = prepared.first && !!result && typeof result === "object" && typeof (result as { code?: unknown }).code === "number" && (result as { code: number }).code !== 0;
  return withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    const evidence = financeEvidence(invoice);
    if (evidence?.void?.id !== prepared.operation.id) fail("財務請求已更新，請重新查詢", "CONFLICT");
    if (evidence.void.state === "CONFIRMED") {
      await reconcileMallInvoiceInTransaction(tx, order, actor);
      return { success: true, status: "VOIDED" as const };
    }
    const operation: VoidEvidence = { ...evidence.void, state: success ? "CONFIRMED" : failed ? "FAILED" : "UNKNOWN", result };
    await tx.update(invoices).set({ status: success ? "voided" : invoice.status, amegoResponse: responseWith(invoice, { ...evidence, void: operation }), errorMessage: success ? null : failed ? "供應商未同意作廢" : "作廢結果待確認，只能查詢原商城發票", updatedAt: now() }).where(eq(invoices.id, invoice.id));
    const reconciled = await reconcileMallInvoiceInTransaction(tx, order, actor);
    return { success, status: reconciled.invoiceStatus };
  });
}

export async function allowanceMallInvoice(actor: number, input: MallFinanceInput & { items: IssueAllowanceParams["items"]; reason: string }, adapter = actualAdapter) {
  if (!input.reason.trim() || !input.items.length) fail("折讓須有品項與原因");
  // Existing supplier expects integer NTD. No rounding or float money accumulation.
  if (input.items.some(item => !item.description.trim() || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 || !Number.isSafeInteger(item.unitPrice) || item.unitPrice <= 0 || !Number.isSafeInteger(item.amount) || item.amount <= 0 || BigInt(item.quantity) * BigInt(item.unitPrice) !== BigInt(item.amount))) fail("商城折讓金額與數量須為一致的正整數新台幣");
  const amount = sumTwd(input.items.map(item => String(item.amount)));
  const requestKey = createHash("sha256").update(JSON.stringify({ items: input.items, reason: input.reason.trim(), amount })).digest("hex");
  const prepared = await withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    if (order.invoiceStatus !== "ISSUED" || !invoice.invoiceNumber || !invoice.invoiceDate || !["issued", "allowance"].includes(invoice.status)) fail("發票尚未確認開立，無法折讓");
    const voidState = financeEvidence(invoice)?.void?.state;
    if (voidState && voidState !== "FAILED") fail("發票作廢中或已作廢，不能折讓");
    const rows = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
    const existing = rows.find(row => row.amegoResponse?.mallAllowance?.requestKey === requestKey);
    if (existing?.amegoResponse?.mallAllowance?.state === "CONFIRMED") return { done: true as const, invoice, row: existing, params: null, first: false };
    if (input.expectedRevision === undefined || input.orderId === undefined) fail("請从商城訂單財務入口重新讀取版本後折讓");
    guard(() => assertRevision(order.revision, input.expectedRevision!));
    if (existing?.amegoResponse?.mallAllowance?.state === "FAILED") fail("此折讓已明確失敗，請財務確認後提出新的申請");
    if (rows.some(row => row.id !== existing?.id && row.status !== "voided" && row.amegoResponse?.mallAllowance?.state !== "FAILED" && row.amegoResponse?.mallAllowance?.state !== "CONFIRMED")) fail("尚有折讓結果待確認，請先查詢原申請");
    const confirmedAmount = sumTwd(rows.filter(row => row.status === "issued").map(row => row.amount));
    if (twdToCents(sumTwd([confirmedAmount, amount])) > twdToCents(invoice.totalAmount)) fail("折讓總額不得超過原發票金額");
    const [row] = existing ? [existing] : await tx.insert(invoiceAllowances).values({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amount, reason: input.reason.trim(), status: "error", amegoResponse: { mallAllowance: { version: 394, orderKey: invoice.orderId, invoiceId: invoice.id, requestKey, amount, state: "PENDING" } } }).returning();
    if (!existing) {
      await bumpOrder(tx, order.id);
      await event(tx, order, actor, "INVOICE_ALLOWANCE_REQUESTED", "電子發票折讓待確認。", `invoice-allowance-request:${row.id}`);
    }
    const params: IssueAllowanceParams = { invoiceNumber: invoice.invoiceNumber, invoiceDate: Number(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, "")), buyerIdentifier: invoice.buyerIdentifier, buyerName: invoice.buyerName, items: input.items };
    return { done: false as const, invoice, row, params, first: !existing };
  });
  if (prepared.done) return { success: true, allowanceNumber: prepared.row.allowanceNumber, confirmedAmount: prepared.row.amount };
  let result: unknown = null;
  try { result = prepared.first ? await adapter.allowance(prepared.params!) : await adapter.lookup(prepared.invoice.orderId); } catch { /* Keep durable reservation. */ }
  // A query can only reconcile when it includes a bound allowance number AND exact amount AND request key.
  const queried = !prepared.first ? queryRow(result, prepared.invoice.orderId, prepared.invoice.invoiceNumber!) : null;
  const queryAllowance = Array.isArray(queried?.allowances) ? queried.allowances.find((row: Record<string, unknown>) => row.request_key === requestKey && row.amount === amount && typeof row.allowance_number === "string" && row.status === "issued") : null;
  const number = prepared.first ? (isAmegoAllowanceSuccess(result) ? getAllowanceNumber(result) : null) : queryAllowance?.allowance_number;
  const failed = prepared.first && !!result && typeof result === "object" && typeof (result as { code?: unknown }).code === "number" && (result as { code: number }).code !== 0;
  return withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    const [row] = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.id, prepared.row.id)).for("update");
    if (!row || row.invoiceId !== invoice.id || row.amegoResponse?.mallAllowance?.requestKey !== requestKey) fail("折讓身份已更新", "CONFLICT");
    if (row.amegoResponse.mallAllowance.state === "CONFIRMED") return { success: true, allowanceNumber: row.allowanceNumber, confirmedAmount: row.amount };
    await tx.update(invoiceAllowances).set({ status: number ? "issued" : "error", allowanceNumber: number ?? null, amegoResponse: { mallAllowance: { ...row.amegoResponse.mallAllowance, state: number ? "CONFIRMED" : failed ? "FAILED" : "UNKNOWN", allowanceNumber: number ?? null }, providerResult: result, requestItems: input.items } }).where(eq(invoiceAllowances.id, row.id));
    if (number) {
      await tx.update(invoices).set({ status: "allowance", updatedAt: now() }).where(eq(invoices.id, invoice.id));
      await bumpOrder(tx, order.id);
      await event(tx, order, actor, "INVOICE_ALLOWANCE_CONFIRMED", `電子發票折讓已確認，金額 NT$${amount}；不代表整單作廢。`, `invoice-allowance:${row.id}`, null, { amount, allowanceNumber: number });
    }
    // Partial OR full allowance is not supplier VOID. The original order remains ISSUED.
    return { success: !!number, allowanceNumber: number ?? null, confirmedAmount: number ? amount : null };
  });
}

/** Finance permission is enforced by admin.invoices.mallState. Bound identity is checked under order lock. */
export async function mallInvoiceFinanceState(orderId: number) {
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, orderId);
    if (!order.invoiceId && !order.invoiceRequestKey && order.invoiceStatus === "NONE")
      return { orderId, invoiceId: null, revision: order.revision, invoiceStatus: order.invoiceStatus, voidState: null, confirmedAllowanceAmount: "0.00" };
    const invoice = await lockedMallInvoice(tx, order);
    const evidence = await mallInvoiceAllowanceEvidenceInTransaction(tx, order);
    return { orderId, invoiceId: invoice.id, revision: order.revision, invoiceStatus: order.invoiceStatus, voidState: financeEvidence(invoice)?.void?.state ?? null, confirmedAllowanceAmount: evidence.confirmedAllowanceAmount };
  });
}
