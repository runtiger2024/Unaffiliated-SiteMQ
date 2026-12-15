import { randomUUID } from "node:crypto";
import { appendInvoiceAudit } from "./invoiceAudit";
import { proofPayloadHash } from "./paymentProofHistory";
import { and, eq, ne, sql } from "drizzle-orm";
import { mallOrders as orders, mallPayments as payments, mallFulfillmentGroups as groups, mallReturns as returns, mallOrderItems as items, mallExtraChargeQuotes as quotes, mallInvoiceIntents as intents, invoices, mallSettings, activityLogs } from "../../drizzle/schema";
import type { MallOrder, MallInvoiceIntent } from "../../drizzle/schema";
import { mallAdminInputs } from "../../shared/mall";
import type { MallAdminInputs, MallInvoiceResultDTO } from "../../shared/mall";
import type { MallInvoiceIntentPayload } from "../../shared/mallV397Invoice";
import { issueMallInvoiceExact, queryMallInvoiceExact } from "./amego";
import { getUserPermissions } from "../db";
import { assertRevision } from "../../shared/warehouse";
import { withTransaction, orderLock, event, bumpOrder, now, fail, guard, settingValue, type Tx } from "./mallCore";
import { settings } from "./mallQueries";
import { lockedMallInvoice, reconcileMallInvoiceInTransaction } from "./mallInvoiceAdjustments";
import { buildMallInvoiceSnapshot, invoiceChargesReady, invoicePayloadHash, mallInvoiceFormatSupported, mallMerchantIdentity, parseMallInvoiceReceipt } from "./mallInvoiceSnapshot";
import { mallInvoiceFundingTx, buildMallPaidInvoiceTx } from "./mallDeductionInvoice";

export async function saveSettings(actor: number, input: MallAdminInputs["saveSettings"]) {
  const data = mallAdminInputs.saveSettings.parse(input);
  return withTransaction(async (tx: Tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(39402, 1)`);
    const before = await settings(tx);
    guard(() => assertRevision(before.revision, data.expectedRevision));
    const [existing] = await tx.select().from(mallSettings).where(eq(mallSettings.id, 1)).for("update");
    if (existing) await tx.update(mallSettings).set({ enabled: data.enabled, paymentWindowHours: data.paymentWindowHours, notices: data.notices, revision: existing.revision + 1, updatedAt: now() }).where(eq(mallSettings.id, 1));
    else await tx.insert(mallSettings).values({ id: 1, enabled: data.enabled, paymentWindowHours: data.paymentWindowHours, notices: data.notices, revision: 2 });
    await tx.insert(activityLogs).values({ action: "MALL_SETTINGS", targetId: "1", userId: actor, userEmail: "", details: "商城設定已儲存" });
    return settings(tx);
  });
}
export interface MallInvoiceAdapter {
  issue(payload: MallInvoiceIntentPayload): Promise<unknown>;
  lookup(orderKey: string, merchantIdentity: string): Promise<unknown>;
  /** Only configured, audited rejection codes known not to allocate a number. Default is NONE. */
  safeRejection?(response: unknown): boolean;
}
const actualAdapter: MallInvoiceAdapter = { issue: issueMallInvoiceExact, lookup: queryMallInvoiceExact };
export interface PreparedMallInvoice { orderId: number; intentId: number; invoiceId: number; state: MallInvoiceIntent["state"] }
async function intentLock(tx: Tx, order: MallOrder): Promise<MallInvoiceIntent | null> {
  const [intent] = await tx.select().from(intents).where(eq(intents.orderId, order.id)).for("update");
  if (!intent) return null;
  if (intent.invoiceId !== order.invoiceId || intent.orderKey !== `MALL-${order.id}` || intent.payload.orderId !== order.id || intent.payload.orderKey !== intent.orderKey || intent.payload.merchantIdentity !== intent.merchantIdentity || invoicePayloadHash(intent.payload) !== intent.payloadHash) fail("商城發票不可變意圖身份或hash不一致", "CONFLICT");
  const invoice = await lockedMallInvoice(tx, order, intent.invoiceId);
  if (invoice.buyerIdentifier !== intent.payload.buyerIdentifier || invoice.buyerName !== intent.payload.buyerName || invoice.totalAmount !== intent.payload.totalAmount || invoice.salesAmount !== intent.payload.salesAmount || invoice.taxAmount !== intent.payload.taxAmount) fail("商城發票買方／金額與意圖不一致", "CONFLICT");
  return intent;
}
const ticket = (intent: MallInvoiceIntent): PreparedMallInvoice => ({ orderId: intent.orderId, intentId: intent.id, invoiceId: intent.invoiceId!, state: intent.state });
/** Parent order must already be locked. Reads only nonsecret merchant BAN, no credential/provider/nested tx.
 * Auto hooks invoke ONLY after a new approval or zero-quote acceptance; no historical sweep.
 */
export async function prepareMallInvoiceInTransaction(tx: Tx, order: MallOrder, actor: number): Promise<PreparedMallInvoice | null> {
  const existingIntent = await intentLock(tx, order);
  if (existingIntent) return ticket(existingIntent);
  if (order.invoiceId || order.invoiceRequestKey || order.invoiceStatus !== "NONE") return null; // Legacy reservation: never mint a second intent or issue.
  if (!["OPEN", "COMPLETED"].includes(order.status)) return null;
  const [orphan] = await tx.select().from(invoices).where(eq(invoices.orderId, `MALL-${order.id}`)).for("update");
  if (orphan) fail("商城發票已有未關聯紀錄，不能重新開票", "CONFLICT");
  const openReturns = await tx.select().from(returns).where(and(eq(returns.orderId, order.id), ne(returns.status, "REJECTED")));
  if (openReturns.length) return null;
  const pay = await tx.select().from(payments).where(eq(payments.orderId, order.id));
  const batches = await tx.select().from(groups).where(eq(groups.orderId, order.id)).for("update");
  const charges = await tx.select().from(quotes).where(eq(quotes.orderId, order.id)).for("update");
  const funding = await mallInvoiceFundingTx(tx, order, pay);
  if (!invoiceChargesReady(order, funding.validationPayments, batches, charges)) return null;
  const snapshots = await tx.select().from(items).where(eq(items.orderId, order.id));
  const ban = await settingValue(tx, "amego_company_ban");
  let payload: MallInvoiceIntentPayload;
  try { payload = await buildMallPaidInvoiceTx(tx, order, snapshots, pay, batches, charges, mallMerchantIdentity(ban)); }
  catch (error) {
    // Financial data failure never undoes an already verified payment. No fabricated identity/payload.
    const reason = error instanceof Error && error.message.startsWith("FINANCE_REQUIRED:") ? error.message : "FINANCE_REQUIRED: 發票資料驗證失敗";
    await event(tx, order, actor, "INVOICE_FINANCE_REQUIRED", "發票資料需財務確認；已核准款項不受影響。", `invoice-finance:${order.id}`, null, { reason });
    return null;
  }
  const supported = mallInvoiceFormatSupported(payload);
  const unsupportedReason = payload.totalAmount === "0.00" ? "FINANCE_REQUIRED: 供應商零元發票未受支持，不得送出開票" : "FINANCE_REQUIRED: 小數發票總額未可靠支持，不得湊整數";
  const [invoice] = await tx.insert(invoices).values({ orderId: payload.orderKey, userId: order.userId, shipmentId: null, buyerIdentifier: payload.buyerIdentifier, buyerName: payload.buyerName, buyerEmail: payload.buyerEmail, totalAmount: payload.totalAmount, salesAmount: payload.salesAmount, taxAmount: payload.taxAmount, items: payload.items.map(i => ({ description: i.description, quantity: i.quantity, unitPrice: Number(i.unitPrice), amount: Number(i.amount) })), status: "error", errorMessage: supported ? "等待商城發票服務確認" : unsupportedReason, amegoResponse: { mallIssue: { version: 397, orderKey: payload.orderKey, merchantIdentity: payload.merchantIdentity, state: supported ? "PREPARED" : "FINANCE_REQUIRED" } } }).returning();
  const [intent] = await tx.insert(intents).values({ orderId: order.id, invoiceId: invoice.id, orderKey: payload.orderKey, merchantIdentity: payload.merchantIdentity, payload, payloadHash: invoicePayloadHash(payload), state: supported ? "PREPARED" : "FINANCE_REQUIRED", preparedBy: actor }).returning();
  await bumpOrder(tx, order.id, { invoiceStatus: supported ? "ISSUING" : "ERROR", invoiceRequestKey: payload.orderKey, invoiceId: invoice.id });
  await event(tx, order, actor, "INVOICE_REQUESTED", supported ? "完整訂單發票已準備，待確認開立結果。" : "發票金額格式需財務確認，不更改成交金額。", `invoice-request:${payload.orderKey}`);
  return ticket(intent);
}

function result(order: MallOrder): MallInvoiceResultDTO { return { orderId: order.id, status: order.invoiceStatus, invoiceNumber: order.invoiceNumber }; }
/** May be called after COMMIT by a payment hook. Never throws back into payment transaction. */
export async function dispatchPreparedMallInvoice(actor: number, prepared: PreparedMallInvoice, adapter: MallInvoiceAdapter = actualAdapter): Promise<MallInvoiceResultDTO> {
  return dispatchMallInvoice(actor, prepared.orderId, adapter, prepared.intentId);
}
async function dispatchMallInvoice(actor: number, orderId: number, adapter: MallInvoiceAdapter, expectedIntentId?: number): Promise<MallInvoiceResultDTO> {
  const claim = await withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, orderId);
    const intent = await intentLock(tx, order);
    if (!intent) {
      if (order.invoiceId || order.invoiceRequestKey) {
        await lockedMallInvoice(tx, order);
        const reconciled = await reconcileMallInvoiceInTransaction(tx, order, actor);
        if (["ISSUED", "VOIDED"].includes(reconciled.invoiceStatus)) return { done: result(reconciled), intent: null, first: false };
        // Old reservations lack a frozen merchant. Never use the current global merchant blindly.
        fail("FINANCE_REQUIRED: 歷史發票缺少原商家意圖，只能受控對帳，不可重開");
      }
      return { done: result(order), intent: null, first: false };
    }
    if (expectedIntentId !== undefined && intent.id !== expectedIntentId) fail("商城發票意圖不一致", "CONFLICT");
    if (["ISSUED", "VOIDED"].includes(order.invoiceStatus) || intent.state === "CONFIRMED" || intent.state === "FINANCE_REQUIRED") return { done: result(order), intent: null, first: false };
    const invoice = await lockedMallInvoice(tx, order);
    const first = intent.state === "PREPARED" && !intent.attemptedAt && !invoice.invoiceNumber && !order.invoiceNumber;
    if (first && !mallInvoiceFormatSupported(intent.payload)) fail("FINANCE_REQUIRED: 零元或小數票面未受支持，不得送出開票");
    if (first) await tx.update(intents).set({ state: "SENDING", attemptedAt: now(), revision: intent.revision + 1, updatedAt: now() }).where(eq(intents.id, intent.id));
    const operationKey=randomUUID(),requestHash=proofPayloadHash({intentId:intent.id,originalKey:intent.orderKey,payloadHash:intent.payloadHash,action:first ? "ISSUE" : "LOOKUP"});
    await appendInvoiceAudit(tx,actor,{version:402,operationKey,invoiceId:invoice.id,business:"MALL",originalKey:intent.orderKey,action:first ? "ISSUE" : "LOOKUP",result:"STARTED",requestHash});
    return { done: null, intent, first, operationKey, requestHash };
  });
  if (claim.done) return claim.done;
  const intent = claim.intent!;
  let response: unknown = null;
  let error: string | null = null;
  try { response = claim.first ? await adapter.issue(intent.payload) : await adapter.lookup(intent.orderKey, intent.merchantIdentity); }
  catch { error = "UNKNOWN: 外部結果不明，只能查詢原商家原key"; }
  let receipt: ReturnType<typeof parseMallInvoiceReceipt> = null;
  try { receipt = parseMallInvoiceReceipt(response, intent.payload, !claim.first); }
  catch (e) { error = e instanceof Error ? e.message : "供應商身份不一致"; }
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, orderId);
    const current = await intentLock(tx, order);
    if (!current || current.id !== intent.id) fail("商城發票意圖不一致", "CONFLICT");
    const invoice = await lockedMallInvoice(tx, order, current.invoiceId);
    const finished=(result:"ISSUED"|"VOIDED"|"UNKNOWN"|"REJECTED")=>appendInvoiceAudit(tx,actor,{version:402,operationKey:claim.operationKey!,invoiceId:invoice.id,business:"MALL",originalKey:current.orderKey,action:claim.first ? "ISSUE" : "LOOKUP",result,requestHash:claim.requestHash!});
    if (["ISSUED", "VOIDED"].includes(order.invoiceStatus) || current.state === "CONFIRMED") {await finished(order.invoiceStatus === "VOIDED" ? "VOIDED" : "ISSUED");return result(order);}
    if (receipt) {
      if (invoice.invoiceNumber && invoice.invoiceNumber !== receipt.number) fail("供應商發票號碼不一致", "CONFLICT");
      if (invoice.invoiceDate && receipt.invoiceDate && invoice.invoiceDate.toISOString().slice(0, 10) !== receipt.invoiceDate.toISOString().slice(0, 10)) fail("供應商原發票日期不一致", "CONFLICT");
      const invoiceDate = receipt.invoiceDate ?? invoice.invoiceDate;
      const status = receipt.voided ? "VOIDED" as const : "ISSUED" as const;
      // Allocation is terminal for issuing even if Ministry upload is still pending/failed.
      // A missing official date cannot be replaced with confirmation time or authorize an allowance.
      await tx.update(invoices).set({ status: receipt.voided ? "voided" : "issued", invoiceNumber: receipt.number, randomNumber: receipt.random, invoiceDate, errorMessage: invoiceDate ? null : "FINANCE_REQUIRED: 原發票日期缺失，不可折讓", amegoResponse: { mallIssue: { version: 397, orderKey: current.orderKey, merchantIdentity: current.merchantIdentity, state: "CONFIRMED", uploaded: receipt.uploaded }, providerResult: response, ...(receipt.voided ? { mallFinance: { version: 397, orderKey: current.orderKey, invoiceId: invoice.id, void: { id: `invoice-query-void:${current.id}`, state: "CONFIRMED", invoiceNumber: receipt.number, reason: "原商家原key查詢確認已作廢", result: response } } } : {}) }, updatedAt: now() }).where(eq(invoices.id, invoice.id));
      await tx.update(intents).set({ state: "CONFIRMED", confirmedAt: now(), revision: current.revision + 1, lastError: null, updatedAt: now() }).where(eq(intents.id, current.id));
      await bumpOrder(tx, order.id, { invoiceStatus: status, invoiceNumber: receipt.number });
      await event(tx, order, actor, receipt.voided ? "INVOICE_VOIDED" : "INVOICE_ISSUED", receipt.voided ? "原電子發票已配號並確認作廢；不得重新開立。" : "電子發票已配號。", receipt.voided ? `invoice-void:${current.orderKey}` : `invoice-issued:${current.orderKey}`);
      await finished(receipt.voided ? "VOIDED" : "ISSUED");
      return { orderId, status, invoiceNumber: receipt.number };
    }
    const object = response && typeof response === "object" ? response as Record<string, unknown> : null;
    const nested = object?.data && typeof object.data === "object" ? object.data as Record<string, unknown> : null;
    const allocated = typeof object?.invoice_number === "string" || typeof nested?.invoice_number === "string";
    const safeRejected = claim.first && !error && !allocated && adapter.safeRejection?.(response) === true;
    const state = safeRejected ? "REJECTED" : "UNKNOWN";
    const message = error ?? (safeRejected ? "已確認安全拒絕；僅財務可同key受控重送" : "UNKNOWN: 查無／超期／結果不明只查原key，禁止盲目重開");
    await tx.update(intents).set({ state, revision: current.revision + 1, lastError: message, updatedAt: now() }).where(eq(intents.id, current.id));
    await tx.update(invoices).set({ errorMessage: message, amegoResponse: { mallIssue: { version: 397, orderKey: current.orderKey, merchantIdentity: current.merchantIdentity, state }, providerResult: response }, updatedAt: now() }).where(eq(invoices.id, invoice.id));
    await finished(safeRejected ? "REJECTED" : "UNKNOWN");
    return result(order);
  });
}
async function financeGrant(actor: number) {
  const permissions = await getUserPermissions(actor);
  if (!permissions.includes("invoices") && !permissions.includes("super_admin")) fail("須具財務發票權限", "FORBIDDEN");
}
export async function issueMallInvoice(actor: number, input: MallAdminInputs["issueInvoice"], adapter: MallInvoiceAdapter = actualAdapter, expectedInvoiceId?: number): Promise<MallInvoiceResultDTO> {
  const data = mallAdminInputs.issueInvoice.parse(input);
  await financeGrant(actor);
  await withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, data.orderId);
    if (expectedInvoiceId !== undefined && order.invoiceId !== expectedInvoiceId) fail("商城發票身份不一致", "CONFLICT");
    if (!order.invoiceId && !order.invoiceRequestKey) {
      const prepared = await prepareMallInvoiceInTransaction(tx, order, actor);
      if (!prepared) fail("FINANCE_REQUIRED: 尚未具備完整發票／核款資料");
    }
  });
  return dispatchMallInvoice(actor, data.orderId, adapter);
}
export async function retryMallInvoiceSameKey(actor: number, input: { orderId: number; expectedRevision: number; expectedIntentRevision: number; reason: string }, adapter: MallInvoiceAdapter = actualAdapter): Promise<MallInvoiceResultDTO> {
  await financeGrant(actor);
  if (!input.reason.trim()) fail("財務受控重送須填原因");
  const prepared = await withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, input.orderId);
    const intent = await intentLock(tx, order);
    if (!intent) fail("原發票意圖不存在");
    const invoice = await lockedMallInvoice(tx, order);
    guard(() => assertRevision(order.revision, input.expectedRevision));
    guard(() => assertRevision(intent.revision, input.expectedIntentRevision));
    if (!["NOT_SENT", "REJECTED"].includes(intent.state) || invoice.invoiceNumber || order.invoiceNumber || ["ISSUED", "VOIDED"].includes(order.invoiceStatus)) fail("未知結果或已配號不可重送，只能查詢原key", "CONFLICT");
    await tx.update(intents).set({ state: "PREPARED", attemptedAt: null, revision: intent.revision + 1, lastError: null, updatedAt: now() }).where(eq(intents.id, intent.id));
    await bumpOrder(tx, order.id);
    await event(tx, order, actor, "INVOICE_CONTROLLED_RETRY", "財務已核准原key受控重送。", `invoice-retry:${intent.id}:${intent.revision}`, null, { reason: input.reason.trim() });
    return ticket(intent);
  });
  return dispatchPreparedMallInvoice(actor, prepared, adapter);
}
/** PREPARED + never attempted is the only service-verifiable NOT_SENT state; no external failure can assert it. */
export async function markMallInvoiceNotSent(actor: number, input: { orderId: number; expectedIntentRevision: number; reason: string }) {
  await financeGrant(actor);
  if (!input.reason.trim()) fail("須填未送出原因");
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, input.orderId);
    const intent = await intentLock(tx, order);
    if (!intent || intent.state !== "PREPARED" || intent.attemptedAt || order.invoiceNumber) fail("無可靠未送出證據", "CONFLICT");
    guard(() => assertRevision(intent.revision, input.expectedIntentRevision));
    await tx.update(intents).set({ state: "NOT_SENT", revision: intent.revision + 1, lastError: input.reason.trim(), updatedAt: now() }).where(eq(intents.id, intent.id));
    return { state: "NOT_SENT" as const, orderId: order.id };
  });
}
