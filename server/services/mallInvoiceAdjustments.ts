import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { invoices, invoiceAllowances, mallInvoiceIntents } from "../../drizzle/schema";
import type { Invoice, MallOrder, MallInvoiceIntent, InvoiceAllowance } from "../../drizzle/schema";
import { sumTwd, twdToCents } from "../../shared/mall";
import { assertRevision } from "../../shared/warehouse";
import { voidMallInvoiceExact, allowanceMallInvoiceExact, queryMallInvoiceExact } from "./amego";
import type { IssueAllowanceParams } from "./amego";
import { withTransaction, orderLock, bumpOrder, event, fail, guard, now, type Tx } from "./mallCore";
import { invoicePayloadHash, parseMallInvoiceReceipt, record } from "./mallInvoiceSnapshot";
import { buildMallAllowanceBody, queryMallAllowance, type MallAllowanceBody } from "./mallInvoiceAllowance";

export const isMallInvoiceKey = (key: string) => /^MALL(?:-|$)/i.test(key.trim());
export function mallOrderIdFromKey(key: string): number {
  if (!/^MALL-[1-9]\d*$/.test(key)) fail("商城發票關聯鍵不一致，請由財務確認");
  const id = Number(key.slice(5)); if (!Number.isSafeInteger(id)) fail("商城發票關聯鍵無效"); return id;
}
export async function lockedMallInvoice(tx: Tx, order: MallOrder, invoiceId = order.invoiceId): Promise<Invoice> {
  const key = `MALL-${order.id}`;
  if (!invoiceId || order.invoiceId !== invoiceId || order.invoiceRequestKey !== key) fail("商城訂單與發票身份不一致", "CONFLICT");
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
  if (!invoice || invoice.orderId !== key || invoice.userId !== order.userId || invoice.shipmentId !== null || (order.invoiceNumber !== null && invoice.invoiceNumber !== order.invoiceNumber)) fail("商城訂單與發票身份不一致", "CONFLICT");
  return invoice;
}
export interface MallInvoiceAdjustmentAdapter {
  void(numbers: string[], merchantIdentity?: string): Promise<unknown>;
  allowance(params: IssueAllowanceParams): Promise<unknown>; // legacy method is never called by V397
  exactAllowance?(body: MallAllowanceBody, merchantIdentity: string): Promise<unknown>;
  lookup(key: string, merchantIdentity?: string): Promise<unknown>;
}
const actualAdapter: MallInvoiceAdjustmentAdapter = {
  void: (numbers, identity) => { if (!identity) throw new Error("FINANCE_REQUIRED: 原商家缺失"); return voidMallInvoiceExact(numbers, identity); },
  allowance: async () => { throw new Error("FINANCE_REQUIRED: 不支援未對齊原逐項的折讓"); },
  exactAllowance: allowanceMallInvoiceExact,
  lookup: (key, identity) => { if (!identity) throw new Error("FINANCE_REQUIRED: 原商家缺失"); return queryMallInvoiceExact(key, identity); },
};
export type MallFinanceInput = { invoiceId: number; orderId?: number; expectedRevision?: number };
interface VoidEvidence { id: string; state: "PENDING" | "UNKNOWN" | "FAILED" | "CONFIRMED"; invoiceNumber: string; reason: string; result?: unknown }
interface FinanceEvidence { version: 397 | 394; orderKey: string; invoiceId: number; void?: VoidEvidence }
interface AllowanceEvidence { version: 397; orderKey: string; invoiceId: number; requestKey: string; amount: string; state: "PENDING" | "UNKNOWN" | "CONFIRMED"; allowanceNumber: string; body: MallAllowanceBody; sourceLines: Array<{ sourceLineIndex: number; quantity: number }> }
function financeEvidence(invoice: Invoice): FinanceEvidence | null {
  const response = record(invoice.amegoResponse); const value = record(response?.mallFinance);
  return value && [394, 397].includes(Number(value.version)) && value.orderKey === invoice.orderId && value.invoiceId === invoice.id ? value as unknown as FinanceEvidence : null;
}
function allowanceEvidence(row: InvoiceAllowance): AllowanceEvidence | null {
  const value = record(record(row.amegoResponse)?.mallAllowance);
  return value?.version === 397 ? value as unknown as AllowanceEvidence : null;
}
function responseWith(invoice: Invoice, evidence: FinanceEvidence) { return { ...record(invoice.amegoResponse), mallFinance: evidence }; }
async function financeLock(tx: Tx, input: MallFinanceInput) {
  const [found] = await tx.select().from(invoices).where(eq(invoices.id, input.invoiceId));
  if (!found) fail("發票不存在", "NOT_FOUND");
  const id = mallOrderIdFromKey(found.orderId);
  if (input.orderId !== undefined && input.orderId !== id) fail("商城發票不屬於此訂單", "CONFLICT");
  const order = await orderLock(tx, id); const invoice = await lockedMallInvoice(tx, order, input.invoiceId);
  return { order, invoice };
}
async function financialIntent(tx: Tx, order: MallOrder, invoice: Invoice): Promise<MallInvoiceIntent> {
  const [intent] = await tx.select().from(mallInvoiceIntents).where(eq(mallInvoiceIntents.orderId, order.id)).for("update");
  if (!intent || intent.invoiceId !== invoice.id || intent.orderKey !== invoice.orderId || intent.payloadHash !== invoicePayloadHash(intent.payload) || intent.merchantIdentity !== intent.payload.merchantIdentity || intent.payload.buyerName !== invoice.buyerName || intent.payload.buyerIdentifier !== invoice.buyerIdentifier || twdToCents(intent.payload.totalAmount) !== twdToCents(invoice.totalAmount)) fail("FINANCE_REQUIRED: 原商家或不可變發票逐項意圖缺失／不一致", "CONFLICT");
  return intent;
}
function confirmedVoid(result: unknown, invoice: Invoice): boolean {
  const outer = record(result); const row = record(outer?.data);
  return outer?.code === 0 && !!row && row.invoice_number === invoice.invoiceNumber && row.order_id === invoice.orderId && row.buyer_identifier === invoice.buyerIdentifier && row.buyer_name === invoice.buyerName && ["C0501", "A0501"].includes(String(row.invoice_type)) && row.invoice_status === 99 && (!Array.isArray(row.wait) || row.wait.length === 0) && (typeof row.total_amount === "string" || typeof row.total_amount === "number") && twdToCents(String(row.total_amount)) === twdToCents(invoice.totalAmount);
}
function confirmedVoidEvidence(proof: VoidEvidence | undefined, invoice: Invoice): boolean {
  return proof?.state === "CONFIRMED" && proof.invoiceNumber === invoice.invoiceNumber && confirmedVoid(proof.result, invoice);
}
/** Same transaction, no provider or nested DB. Bare VOIDED/allowance never authorizes refund. */
export async function reconcileMallInvoiceInTransaction(tx: Tx, order: MallOrder, actor: number | null = null): Promise<MallOrder> {
  if (order.invoiceStatus === "NONE") {
    if (order.invoiceId || order.invoiceRequestKey || order.invoiceNumber) fail("訂單已有發票保留身份，不能視為未開票", "CONFLICT");
    const [orphan] = await tx.select().from(invoices).where(eq(invoices.orderId, `MALL-${order.id}`)).for("update");
    if (orphan) fail("訂單已有未關聯發票，請先確認財務狀態", "CONFLICT");
    return order;
  }
  const invoice = await lockedMallInvoice(tx, order);
  if (invoice.status === "voided" && confirmedVoidEvidence(financeEvidence(invoice)?.void, invoice)) {
    if (order.invoiceStatus !== "VOIDED") {
      await bumpOrder(tx, order.id, { invoiceStatus: "VOIDED" }); await event(tx, order, actor, "INVOICE_VOIDED", "電子發票已確認作廢。", `invoice-void:${invoice.orderId}`);
      return { ...order, invoiceStatus: "VOIDED", revision: order.revision + 1 };
    }
    return order;
  }
  if (order.invoiceStatus === "VOIDED") fail("發票作廢尚無供應商確認證據", "CONFLICT");
  return order;
}
export async function mallInvoiceAllowanceEvidenceInTransaction(tx: Tx, order: MallOrder) {
  const invoice = await lockedMallInvoice(tx, order);
  const rows = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
  const confirmed = rows.filter(row => {
    const proof = allowanceEvidence(row); const response = record(row.amegoResponse);
    return row.status === "issued" && row.invoiceNumber === invoice.invoiceNumber && !!proof && proof.orderKey === invoice.orderId && proof.invoiceId === invoice.id && proof.state === "CONFIRMED" && proof.amount === row.amount && proof.allowanceNumber === row.allowanceNumber && queryMallAllowance(response?.providerResult, proof.body);
  });
  const amount = sumTwd(confirmed.map(row => row.amount));
  if (twdToCents(amount) > twdToCents(invoice.totalAmount)) fail("折讓證據金額超過原發票", "CONFLICT");
  return { orderId: order.id, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, confirmedAllowanceAmount: amount, invoiceTotalAmount: invoice.totalAmount, allowanceNumbers: confirmed.map(row => row.allowanceNumber!), authorizesRefund: false as const };
}
export async function voidMallInvoice(actor: number, input: MallFinanceInput & { reason: string }, adapter = actualAdapter) {
  if (!input.reason.trim()) fail("作廢須填寫原因");
  const prepared = await withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input); const evidence = financeEvidence(invoice);
    if (confirmedVoidEvidence(evidence?.void, invoice) && invoice.status === "voided") { await reconcileMallInvoiceInTransaction(tx, order, actor); return { done: true, invoice, operation: evidence!.void!, first: false, intent: null }; }
    if (input.expectedRevision === undefined || input.orderId === undefined) fail("請從商城訂單財務入口重新讀取版本後作廢");
    guard(() => assertRevision(order.revision, input.expectedRevision!));
    if (order.invoiceStatus !== "ISSUED" || !invoice.invoiceNumber || !["issued", "allowance", "voided"].includes(invoice.status)) fail("發票尚未確認開立，無法作廢");
    const intent = await financialIntent(tx, order, invoice);
    const allowances = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
    if (allowances.some(row => row.status !== "voided")) fail("已有折讓或待確認折讓，請先由財務處理，不得整單作廢");
    const first = !evidence?.void && invoice.status !== "voided";
    const operation: VoidEvidence = evidence?.void ?? { id: randomUUID(), state: "PENDING", invoiceNumber: invoice.invoiceNumber, reason: input.reason.trim() };
    if (!evidence?.void) {
      await tx.update(invoices).set({ amegoResponse: responseWith(invoice, { version: 397, orderKey: invoice.orderId, invoiceId: invoice.id, void: operation }), updatedAt: now() }).where(eq(invoices.id, invoice.id));
      await bumpOrder(tx, order.id); await event(tx, order, actor, "INVOICE_VOID_REQUESTED", "電子發票作廢待確認。", `invoice-void-request:${operation.id}`);
    }
    return { done: false, invoice, operation, first, intent };
  });
  if (prepared.done) return { success: true, status: "VOIDED" as const };
  let response: unknown = null;
  // f0501 code=0 is acceptance, NOT Ministry finality. Always recover via original invoice_query.
  try { if (prepared.first) await adapter.void([prepared.operation.invoiceNumber], prepared.intent!.merchantIdentity); response = await adapter.lookup(prepared.invoice.orderId, prepared.intent!.merchantIdentity); } catch { /* Unknown, never repeat VOID. */ }
  let success = false;
  try { const receipt = parseMallInvoiceReceipt(response, prepared.intent!.payload, true, prepared.invoice.invoiceNumber); success = receipt?.voided === true; } catch { /* Identity failure stays unknown. */ }
  return withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input); const evidence = financeEvidence(invoice);
    if (evidence?.void?.id !== prepared.operation.id) fail("財務請求已更新，請重新查詢", "CONFLICT");
    if (evidence.void.state === "CONFIRMED") { await reconcileMallInvoiceInTransaction(tx, order, actor); return { success: true, status: "VOIDED" as const }; }
    const operation: VoidEvidence = { ...evidence.void, state: success ? "CONFIRMED" : "UNKNOWN", result: response };
    await tx.update(invoices).set({ status: success ? "voided" : invoice.status, amegoResponse: responseWith(invoice, { ...evidence, void: operation }), errorMessage: success ? null : "作廢結果待確認，只查詢原商城商家發票", updatedAt: now() }).where(eq(invoices.id, invoice.id));
    const reconciled = await reconcileMallInvoiceInTransaction(tx, order, actor);
    return { success, status: reconciled.invoiceStatus };
  });
}
export async function allowanceMallInvoice(actor: number, input: MallFinanceInput & { items: Array<IssueAllowanceParams["items"][number] & { sourceLineIndex?: number }>; reason: string }, adapter = actualAdapter) {
  if (!input.reason.trim() || !input.items.length || input.items.some(i => i.sourceLineIndex === undefined)) fail("FINANCE_REQUIRED: 折讓必須提供原發票逐項sourceLineIndex，不能自由填品名／金額");
  const requestKey = createHash("sha256").update(JSON.stringify({ items: input.items, reason: input.reason.trim() })).digest("hex");
  const prepared = await withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    if (order.invoiceStatus !== "ISSUED" || !invoice.invoiceNumber || !invoice.invoiceDate || !["issued", "allowance"].includes(invoice.status)) fail("發票尚未確認開立，無法折讓");
    if (financeEvidence(invoice)?.void) fail("發票作廢中或已作廢，不能折讓");
    const intent = await financialIntent(tx, order, invoice);
    const rows = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.invoiceId, invoice.id)).for("update");
    const existing = rows.find(r => allowanceEvidence(r)?.requestKey === requestKey);
    if (existing && allowanceEvidence(existing)?.state === "CONFIRMED") return { done: true, invoice, row: existing, proof: allowanceEvidence(existing)!, first: false, intent };
    if (input.expectedRevision === undefined || input.orderId === undefined) fail("請從商城訂單財務入口重新讀取版本後折讓");
    guard(() => assertRevision(order.revision, input.expectedRevision!));
    if (rows.some(r => r.id !== existing?.id && r.status !== "voided" && allowanceEvidence(r)?.state !== "CONFIRMED")) fail("尚有折讓結果待確認，請先查詢原申請");
    const lines = input.items.map(i => ({ ...i, sourceLineIndex: i.sourceLineIndex! }));
    for (const line of lines) {
      const used = rows.filter(r => r.id !== existing?.id && r.status !== "voided").reduce((total, r) => total + (allowanceEvidence(r)?.sourceLines.filter(i => i.sourceLineIndex === line.sourceLineIndex).reduce((a, i) => a + i.quantity, 0) ?? 0), 0);
      if (!intent.payload.items[line.sourceLineIndex] || used + line.quantity > intent.payload.items[line.sourceLineIndex].quantity) fail("折讓數量超過原票剩餘數量");
    }
    const amount = sumTwd(input.items.map(i => String(i.amount)));
    if (twdToCents(sumTwd([sumTwd(rows.filter(r => r.id !== existing?.id && r.status !== "voided").map(r => r.amount)), amount])) > twdToCents(invoice.totalAmount)) fail("折讓總額不得超過原發票金額");
    if (existing) return { done: false, invoice, row: existing, proof: allowanceEvidence(existing)!, first: false, intent };
    const date = Number(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, ""));
    const allowanceDate = now().toISOString().slice(0, 10).replace(/-/g, "");
    const [row] = await tx.insert(invoiceAllowances).values({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amount, reason: input.reason.trim(), status: "error" }).returning();
    const allowanceNumber = `MA${String(row.id).padStart(14, "0")}`;
    const body = guard(() => buildMallAllowanceBody(intent.payload, invoice.invoiceNumber!, date, allowanceNumber, allowanceDate, lines));
    const proof: AllowanceEvidence = { version: 397, orderKey: invoice.orderId, invoiceId: invoice.id, requestKey, amount, state: "PENDING", allowanceNumber, body, sourceLines: lines.map(i => ({ sourceLineIndex: i.sourceLineIndex, quantity: i.quantity })) };
    await tx.update(invoiceAllowances).set({ amegoResponse: { mallAllowance: proof } }).where(eq(invoiceAllowances.id, row.id));
    await bumpOrder(tx, order.id); await event(tx, order, actor, "INVOICE_ALLOWANCE_REQUESTED", "電子發票原逐項折讓待確認，不代表退款。", `invoice-allowance-request:${row.id}`);
    return { done: false, invoice, row, proof, first: true, intent };
  });
  if (prepared.done) return { success: true, allowanceNumber: prepared.proof.allowanceNumber, confirmedAmount: prepared.row.amount };
  let response: unknown = null;
  try { if (prepared.first) { if (!adapter.exactAllowance) throw new Error("EXACT_ALLOWANCE_ADAPTER_REQUIRED"); await adapter.exactAllowance(prepared.proof.body, prepared.intent.merchantIdentity); } response = await adapter.lookup(prepared.invoice.orderId, prepared.intent.merchantIdentity); } catch { /* Unknown only query, no blind allowance resend. */ }
  let success = false;
  try { success = !!parseMallInvoiceReceipt(response, prepared.intent.payload, true, prepared.invoice.invoiceNumber) && queryMallAllowance(response, prepared.proof.body); } catch { /* identity mismatch stays unknown */ }
  return withTransaction(async (tx: Tx) => {
    const { order, invoice } = await financeLock(tx, input);
    const [row] = await tx.select().from(invoiceAllowances).where(eq(invoiceAllowances.id, prepared.row.id)).for("update");
    if (!row || row.invoiceId !== invoice.id || allowanceEvidence(row)?.requestKey !== requestKey) fail("折讓身份已更新", "CONFLICT");
    if (allowanceEvidence(row)?.state === "CONFIRMED") return { success: true, allowanceNumber: row.allowanceNumber, confirmedAmount: row.amount };
    await tx.update(invoiceAllowances).set({ status: success ? "issued" : "error", allowanceNumber: success ? prepared.proof.allowanceNumber : null, amegoResponse: { mallAllowance: { ...prepared.proof, state: success ? "CONFIRMED" : "UNKNOWN" }, providerResult: response } }).where(eq(invoiceAllowances.id, row.id));
    if (success) { await tx.update(invoices).set({ status: "allowance", updatedAt: now() }).where(eq(invoices.id, invoice.id)); await bumpOrder(tx, order.id); await event(tx, order, actor, "INVOICE_ALLOWANCE_CONFIRMED", "電子發票折讓已確認，不代表作廢或授權退款。", `invoice-allowance:${row.id}`); }
    return { success, allowanceNumber: success ? prepared.proof.allowanceNumber : null, confirmedAmount: success ? prepared.row.amount : null };
  });
}
export async function mallInvoiceFinanceState(orderId: number) {
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, orderId);
    const [intent] = await tx.select().from(mallInvoiceIntents).where(eq(mallInvoiceIntents.orderId, order.id));
    if (!order.invoiceId && !order.invoiceRequestKey && order.invoiceStatus === "NONE") return { orderId, invoiceId: null, revision: order.revision, invoiceStatus: order.invoiceStatus, voidState: null, confirmedAllowanceAmount: "0.00", intentState: null };
    const invoice = await lockedMallInvoice(tx, order); const evidence = await mallInvoiceAllowanceEvidenceInTransaction(tx, order);
    return { orderId, invoiceId: invoice.id, revision: order.revision, invoiceStatus: order.invoiceStatus, voidState: financeEvidence(invoice)?.void?.state ?? null, confirmedAllowanceAmount: evidence.confirmedAllowanceAmount, intentState: intent?.state ?? null, intentRevision: intent?.revision ?? null, lastError: intent?.lastError ?? null };
  });
}
