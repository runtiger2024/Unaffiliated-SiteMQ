import { and, eq, ne, sql } from "drizzle-orm";
import {
  mallOrders as orders,
  mallPayments as payments,
  mallFulfillmentGroups as groups,
  mallReturns as returns,
  invoices,
  mallSettings,
  activityLogs,
} from "../../drizzle/schema";
import {
  assertCanIssueMallInvoice,
  mallAdminInputs,
  sumTwd,
  twdToCents,
  centsToTwd,
} from "../../shared/mall";
import type { MallAdminInputs, MallInvoiceResultDTO } from "../../shared/mall";
import type { IssueInvoiceParams } from "./amego";
import {
  issueInvoice as invoiceAPI,
  queryInvoice,
  isAmegoSuccess,
} from "./amego";
import { assertRevision } from "../../shared/warehouse";
import {
  withTransaction,
  orderLock,
  event,
  bumpOrder,
  now,
  fail,
  guard,
  type Tx,
} from "./mallCore";
import { settings } from "./mallQueries";
import { lockedMallInvoice, reconcileMallInvoiceInTransaction } from "./mallInvoiceAdjustments";
export async function saveSettings(
  actor: number,
  input: MallAdminInputs["saveSettings"]
) {
  const data = mallAdminInputs.saveSettings.parse(input);
  return withTransaction(async (tx: Tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(39402, 1)`);
    const before = await settings(tx);
    guard(() => assertRevision(before.revision, data.expectedRevision));
    const [existing] = await tx
      .select()
      .from(mallSettings)
      .where(eq(mallSettings.id, 1))
      .for("update");
    if (existing)
      await tx
        .update(mallSettings)
        .set({
          enabled: data.enabled,
          paymentWindowHours: data.paymentWindowHours,
          notices: data.notices,
          revision: existing.revision + 1,
          updatedAt: now(),
        })
        .where(eq(mallSettings.id, 1));
    else
      await tx
        .insert(mallSettings)
        .values({
          id: 1,
          enabled: data.enabled,
          paymentWindowHours: data.paymentWindowHours,
          notices: data.notices,
          revision: 2,
        });
    await tx
      .insert(activityLogs)
      .values({
        action: "MALL_SETTINGS",
        targetId: "1",
        userId: actor,
        userEmail: "",
        details: "商城設定已儲存",
      });
    return settings(tx);
  });
}
export interface MallInvoiceAdapter {
  issue(params: IssueInvoiceParams): Promise<unknown>;
  lookup(orderKey: string): Promise<unknown>;
}
const actualAdapter: MallInvoiceAdapter = {
  issue: invoiceAPI,
  lookup: key => queryInvoice("order", key),
};
function receipt(
  value: unknown
): { number: string; random: string | null } | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    !isAmegoSuccess(row) ||
    typeof row.invoice_number !== "string" ||
    !row.invoice_number.trim()
  )
    return null;
  return {
    number: row.invoice_number,
    random: typeof row.random_number === "string" ? row.random_number : null,
  };
}
/** Durable reservation precedes external issuing. Re-entry only reconciles the SAME key;
 * no blind resend after ambiguous timeout/process crash. This is manual issuing, not a payment hook.
 * Existing invoice API takes integer NTD; fractional orders fail closed instead of rounding.
 */
export async function issueMallInvoice(
  actor: number,
  input: MallAdminInputs["issueInvoice"],
  adapter: MallInvoiceAdapter = actualAdapter,
  expectedInvoiceId?: number
): Promise<MallInvoiceResultDTO> {
  const data = mallAdminInputs.issueInvoice.parse(input);
  const prepared = await withTransaction(async (tx: Tx) => {
    let order = await orderLock(tx, data.orderId);
    const key = `MALL-${order.id}`;
    // Reserved requests always query their original identity, even after return/crash.
    if (order.invoiceId || order.invoiceRequestKey) {
      const invoice = await lockedMallInvoice(tx, order, expectedInvoiceId ?? order.invoiceId);
      order = await reconcileMallInvoiceInTransaction(tx, order, actor);
      if (order.invoiceStatus === "VOIDED" || (order.invoiceStatus === "ISSUED" && invoice.status !== "error")) {
        return { done: { orderId: order.id, status: order.invoiceStatus, invoiceNumber: order.invoiceNumber } as MallInvoiceResultDTO, first: false, invoiceId: invoice.id, params: null, key };
      }
      return { done: null, first: false, invoiceId: invoice.id, params: null, key };
    }
    if (expectedInvoiceId !== undefined || order.invoiceStatus !== "NONE") fail("商城發票保留身份不一致", "CONFLICT");
    const [existing] = await tx.select().from(invoices).where(eq(invoices.orderId, key)).for("update");
    if (existing) fail("商城發票已有未關聯紀錄，請財務確認，不能重新開票", "CONFLICT");
    const pay = await tx.select().from(payments).where(eq(payments.orderId, order.id));
    const base = pay.find(p => p.purpose === "BASE");
    const openReturns = await tx.select().from(returns).where(and(eq(returns.orderId, order.id), ne(returns.status, "REJECTED")));
    guard(() => assertCanIssueMallInvoice({ orderStatus: order.status, basePaymentStatus: base?.status ?? "PENDING", invoiceStatus: order.invoiceStatus, hasOpenReturn: openReturns.length > 0 }));
    const batches = await tx.select().from(groups).where(eq(groups.orderId, order.id));
    if (batches.some(g => g.deliveryMode === "DIRECT_TW" && !["PAID", "NOT_REQUIRED"].includes(g.extraChargeStatus)) || pay.some(p => p.purpose === "EXTRA" && p.status !== "APPROVED")) fail("請先完成所有配送附加費確認與核款，再開立完整訂單發票");
    const amount = sumTwd(pay.filter(p => p.status === "APPROVED").map(p => p.amount));
    const cents = twdToCents(amount);
    if (!cents || cents % 100 !== 0 || cents > 999999999999) fail("此訂單金額須由財務確認發票數值與供應商格式");
    const total = cents / 100;
    const params: IssueInvoiceParams = {
      orderId: key, buyerIdentifier: order.invoiceSnapshot.taxId || "0000000000",
      buyerName: order.invoiceSnapshot.invoiceTitle || order.recipientSnapshot.name,
      buyerEmail: order.invoiceSnapshot.email || undefined, taxType: 1,
      items: [{ description: "商城商品與已確認配送費用", quantity: 1, unitPrice: total, amount: total }],
    };
    const salesCents = order.invoiceSnapshot.taxId ? Number((BigInt(cents) * BigInt(100) + BigInt(5250)) / BigInt(10500)) * 100 : cents;
    const [invoice] = await tx.insert(invoices).values({
      orderId: key, userId: order.userId, shipmentId: null, buyerIdentifier: params.buyerIdentifier!, buyerName: params.buyerName!, buyerEmail: params.buyerEmail ?? null,
      totalAmount: amount, salesAmount: centsToTwd(salesCents), taxAmount: centsToTwd(cents - salesCents), items: params.items,
      status: "error", errorMessage: "等待發票服務確認", amegoResponse: { mallIssue: { version: 394, orderKey: key, state: "PENDING" } },
    }).returning();
    await bumpOrder(tx, order.id, { invoiceStatus: "ISSUING", invoiceRequestKey: key, invoiceId: invoice.id });
    await event(tx, order, actor, "INVOICE_REQUESTED", "發票開立已送交處理，待確認開立結果。", `invoice-request:${key}`);
    return { done: null, first: true, invoiceId: invoice.id, params, key };
  });
  if (prepared.done) return prepared.done;
  let response: unknown = null;
  try { response = prepared.first ? await adapter.issue(prepared.params!) : await adapter.lookup(prepared.key); } catch { /* Reserved; query only on every re-entry. */ }
  const issued = receipt(response);
  const echoedKey = response && typeof response === "object" ? (response as Record<string, unknown>).order_id : undefined;
  if (echoedKey !== undefined && echoedKey !== prepared.key) fail("供應商回傳發票訂單身份不一致", "CONFLICT");
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, data.orderId);
    const invoice = await lockedMallInvoice(tx, order, prepared.invoiceId);
    // A delayed issuance response cannot undo an already confirmed financial adjustment.
    if (order.invoiceStatus === "ISSUED" || order.invoiceStatus === "VOIDED") return { orderId: order.id, status: order.invoiceStatus, invoiceNumber: order.invoiceNumber };
    if (issued) {
      if (invoice.invoiceNumber && invoice.invoiceNumber !== issued.number) fail("供應商回傳發票號碼不一致", "CONFLICT");
      await tx.update(invoices).set({ status: "issued", invoiceNumber: issued.number, randomNumber: issued.random, invoiceDate: now(), errorMessage: null, amegoResponse: { providerResult: response, mallIssue: { version: 394, orderKey: prepared.key, state: "CONFIRMED" } }, updatedAt: now() }).where(eq(invoices.id, invoice.id));
      await bumpOrder(tx, order.id, { invoiceStatus: "ISSUED", invoiceNumber: issued.number });
      await event(tx, order, actor, "INVOICE_ISSUED", "電子發票已開立。", `invoice-issued:${prepared.key}`);
      return { orderId: order.id, status: "ISSUED" as const, invoiceNumber: issued.number };
    }
    await tx.update(invoices).set({ errorMessage: "開立結果待確認，只能查詢原商城訂單發票，不得重送開立", amegoResponse: { providerResult: response, mallIssue: { version: 394, orderKey: prepared.key, state: "UNKNOWN" } }, updatedAt: now() }).where(eq(invoices.id, invoice.id));
    await bumpOrder(tx, order.id, { invoiceStatus: "ISSUING" });
    return { orderId: order.id, status: "ISSUING" as const, invoiceNumber: null };
  });
}
