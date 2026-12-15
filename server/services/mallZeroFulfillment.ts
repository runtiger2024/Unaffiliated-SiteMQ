import { and, eq, sql } from "drizzle-orm";
import { mallPayments, mallOrderItems, mallFulfillmentGroups, mallExtraChargeQuotes, mallInvoiceIntents, invoices, mallOrderEvents, type MallOrder } from "../../drizzle/schema";
import { mallDeductionOperations } from "../../drizzle/extensions/mall-deductions";
import { database, orderLock, fail, type Tx } from "./mallCore";
import { mallDeductionBasisTx } from "./mallDeductions";
import { decimalToCashCents, cashHash } from "./cashWalletMath";
import { coinHash } from "./piggyCoinsFunding";
import { invoicePayloadHash } from "./mallInvoiceSnapshot";
import { buildMallPaidInvoiceTx } from "./mallDeductionInvoice";
import { assertMallProgressActor } from "./mallProcurementProgress";

export interface MallZeroFulfillmentState {
  orderId: number; paymentVerified: boolean; fulfillmentAllowed: boolean;
  taxState: "ZERO_FINANCE_REQUIRED" | "BLOCKED";
  message: string; operationId?: string; invoiceId?: number;
}
const reject = (): never => fail("MALL_ZERO_FULFILLMENT_EVIDENCE_REQUIRED：零應付原收據或零票財務意圖不完整，請由財務核對", "CONFLICT");
/** Caller holds original order lock. This is not a FINANCE_REQUIRED status bypass.
 * All checks are repeated on every original fulfillment/scan/closure transaction.
 * Never writes a payment, invoice, wallet, coupon or historical snapshot.
 */
export async function assertMallZeroFulfillmentTx(tx: Tx, order: MallOrder): Promise<MallZeroFulfillmentState> {
  const pay = await tx.select().from(mallPayments).where(eq(mallPayments.orderId, order.id)).for("update");
  const bases = pay.filter(p => p.purpose === "BASE"), base = bases[0];
  const basis = await mallDeductionBasisTx(tx, order);
  if (!basis || bases.length !== 1 || !base) return reject();
  const r = basis.result, op = basis.operation, e = op.evidence as Record<string, any>;
  const rows = await tx.select().from(mallDeductionOperations).where(eq(mallDeductionOperations.orderId, order.id));
  if (rows.length !== 1 || op.kind !== "APPLY" || op.reversesId || op.ownerId !== order.userId || op.orderId !== order.id || r.operationKey !== op.operationKey || r.originalOperationId !== null || !/^[a-f0-9]{64}$/.test(op.requestHash) || !/^[A-Za-z0-9_-]{16,128}$/.test(op.operationKey) || (!Number.isSafeInteger(r.revision) || r.revision < 2 || r.revision > order.revision) || r.invoiceBasisVersion !== 2 || e.version !== 2 || r.bankDueCents !== "0" || r.invoiceBasisCents !== "0" || BigInt(r.grossCents) <= 0n || order.paymentStatus !== "APPROVED" || !["OPEN", "COMPLETED"].includes(order.status) || order.cancelledAt || base.id !== r.paymentId || base.userId !== order.userId || base.status !== "APPROVED" || base.currency !== "TWD" || decimalToCashCents(base.amount) !== 0n || base.note !== "MALL_INTERNAL_FUNDING_NO_BANK_TRANSFER" || base.reviewedBy !== order.userId || !base.reviewedAt || base.reviewedAt.getTime() !== op.createdAt.getTime() || base.proofUrl || base.submittedAt || base.bankLastFive) return reject();
  const outside = await tx.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId, order.id), eq(mallOrderEvents.dedupeKey, `mall_checkout_v2_${base.id}`)));
  const proofs = (await tx.execute(sql`SELECT id FROM payment_proof_events WHERE "mallPaymentId"=${base.id}`)).rows;
  if (outside.length || proofs.length || pay.some(p => p.status !== "APPROVED" || decimalToCashCents(p.amount) !== 0n)) return reject();
  // Cash funding retains its original immutable balance delta + canonical debit projection.
  if (BigInt(r.cashCents) > 0n) {
    const ledgers = (await tx.execute(sql`SELECT t.*,w."userId" AS owner FROM transactions t JOIN wallets w ON w.id=t."walletId" WHERE t.id=${e.cashLedgerId}`)).rows;
    const l = ledgers[0];
    if (ledgers.length !== 1 || !l || Number(l.owner) !== order.userId || Number(l.walletId) !== e.walletId || l.type !== "MALL_CASH_APPLY" || l.status !== "COMPLETED" || l.relatedType !== "mall_order" || Number(l.relatedId) !== order.id || Number(l.pointsChange) !== 0 || (Number(l.amount) >= 0 || decimalToCashCents(String(l.amount).slice(1)) !== BigInt(r.cashCents)) || decimalToCashCents(e.balanceBefore) - decimalToCashCents(e.balanceAfter) !== BigInt(r.cashCents) || decimalToCashCents(e.balanceAfter).toString() !== r.balanceAfterCents) return reject();
  } else if (e.cashLedgerId !== null) return reject();
  // The adapter stores the original ledger id; its receipt must match the exact debit payload.
  if (BigInt(r.coins) > 0n) {
    const l: any = (await tx.execute(sql`SELECT * FROM piggy_coin_ledger WHERE id=${e.coinReceiptId}::uuid`)).rows[0];
    const receipt: any = l ? (await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE id=${l.receipt_id}::uuid`)).rows[0] : null;
    const payload = { userId: order.userId, requestId: `mall_apply_${op.id}`, businessKey: `fund:mall:${order.id}`, orderKind: "mall", orderId: order.id, coins: Number(r.coins) };
    const reversed = l ? (await tx.execute(sql`SELECT id FROM piggy_coin_ledger WHERE reverses_id=${l.id}::uuid`)).rows : [];
    if (!l || Number(l.user_id) !== order.userId || String(l.delta_coins) !== `-${r.coins}` || l.kind !== "CHECKOUT" || l.business_key !== `fund:mall:${order.id}` || l.reverses_id || reversed.length || l.metadata?.orderKind !== "mall" || l.metadata?.orderId !== order.id || l.metadata?.callerBusinessKey !== `mall:${order.id}:deduction` || !receipt || Number(receipt.actor_id) !== order.userId || receipt.request_id !== payload.requestId || receipt.operation !== "funding.debit" || receipt.request_hash !== coinHash({ operation: "funding.debit", payload }) || receipt.result?.state !== "CONFIRMED" || receipt.result.receiptId !== receipt.id || receipt.result.ledgerId !== l.id || String(receipt.result.coins) !== r.coins || String(receipt.result.moneyCents) !== r.coinDiscountCents || receipt.result.unit !== "COIN_V1") return reject();
  } else if (e.coinReceiptId !== null) return reject();
  if (r.inventoryId) {
    const inventory: any = (await tx.execute(sql`SELECT * FROM piggy_coin_inventory WHERE id=${r.inventoryId}::uuid`)).rows[0];
    const use = (await tx.execute(sql`SELECT * FROM piggy_coin_item_uses WHERE id=${r.useId!}::uuid`)).rows[0];
    const receipt: any = (await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE actor_id=${order.userId!} AND request_id=${`item-consume:${r.inventoryId}`}`)).rows[0];
    const other = (await tx.execute(sql`SELECT id FROM piggy_coin_item_uses WHERE user_id=${order.userId!} AND order_kind='mall' AND order_id=${order.id} AND id<>${r.useId!}::uuid AND state IN ('REQUESTED','CONSUMED')`)).rows;
    const payload = { userId: order.userId, inventoryId: r.inventoryId, orderKind: "mall", orderId: order.id, eligibleMoneyCents: Number(r.grossCents), existingDiscountCents: 0, businessKey: `mall:item:${order.id}` };
    const face = inventory?.benefit?.moneyCents, expected = Number.isSafeInteger(face) && face > 0 ? (BigInt(face) < BigInt(r.grossCents) ? BigInt(face) : BigInt(r.grossCents)).toString() : null;
    if (!inventory || Number(inventory.user_id) !== order.userId || inventory.kind !== "VOUCHER" || inventory.benefit?.scope && inventory.benefit.scope !== "mall" || expected !== r.couponDiscountCents || !use || use.business_key !== `mall:item:${order.id}` || e.couponUseId !== r.useId || other.length || !receipt || receipt.operation !== "item.consume" || receipt.request_hash !== coinHash({ operation: "item.consume", payload }) || receipt.result?.state !== "CONFIRMED" || receipt.result.receiptId !== receipt.id || receipt.result.useId !== r.useId || receipt.result.inventoryId !== r.inventoryId || String(receipt.result.totalDiscountCents) !== r.couponDiscountCents || String(receipt.result.incrementalDiscountCents) !== r.couponDiscountCents || coinHash(receipt.result.benefit) !== coinHash(inventory.benefit)) return reject();
  } else if (e.couponUseId || BigInt(r.couponDiscountCents ?? "0") !== 0n) return reject();
  // Exact saved zero intent only. Issued/historical/UNKNOWN/nonzero tickets never qualify.
  const intents = await tx.select().from(mallInvoiceIntents).where(eq(mallInvoiceIntents.orderId, order.id)).for("update");
  const invoiceRows = await tx.select().from(invoices).where(eq(invoices.orderId, `MALL-${order.id}`)).for("update");
  const intent = intents[0], invoice = invoiceRows[0];
  if (intents.length !== 1 || invoiceRows.length !== 1 || !intent || !invoice || order.invoiceStatus !== "ERROR" || order.invoiceNumber || order.invoiceRequestKey !== `MALL-${order.id}` || order.invoiceId !== invoice.id || intent.invoiceId !== invoice.id || intent.orderKey !== order.invoiceRequestKey || intent.state !== "FINANCE_REQUIRED" || intent.attemptedAt || intent.confirmedAt || intent.payloadHash !== invoicePayloadHash(intent.payload) || intent.payload.orderId !== order.id || intent.payload.orderKey !== intent.orderKey || intent.payload.merchantIdentity !== intent.merchantIdentity || intent.payload.totalAmount !== "0.00" || intent.payload.salesAmount !== "0.00" || intent.payload.taxAmount !== "0.00" || intent.payload.items.length !== 0 || invoice.totalAmount !== "0.00" || invoice.salesAmount !== "0.00" || invoice.taxAmount !== "0.00" || invoice.status !== "error" || invoice.invoiceNumber || invoice.randomNumber || invoice.invoiceDate || invoice.userId !== order.userId || invoice.shipmentId || invoice.buyerName !== intent.payload.buyerName || invoice.buyerIdentifier !== intent.payload.buyerIdentifier || invoice.amegoResponse?.mallIssue?.state !== "FINANCE_REQUIRED" || invoice.amegoResponse?.mallIssue?.version !== 397 || invoice.amegoResponse?.mallIssue?.orderKey !== intent.orderKey || invoice.amegoResponse?.mallIssue?.merchantIdentity !== intent.merchantIdentity || cashHash(invoice.items) !== cashHash([]) || invoice.amegoResponse?.providerResult || invoice.amegoResponse?.mallFinance) return reject();
  const lines = await tx.select().from(mallOrderItems).where(eq(mallOrderItems.orderId, order.id));
  const groups = await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.orderId, order.id));
  const quotes = await tx.select().from(mallExtraChargeQuotes).where(eq(mallExtraChargeQuotes.orderId, order.id));
  const rebuilt = await buildMallPaidInvoiceTx(tx, order, lines, pay, groups, quotes, intent.merchantIdentity);
  if (cashHash(rebuilt) !== cashHash(intent.payload)) return reject();
  return { orderId: order.id, paymentVerified: true, fulfillmentAllowed: true, taxState: "ZERO_FINANCE_REQUIRED", message: "零應付已完成原折抵核對，可依原權限安排製作、出貨、到倉及交付。零元電子發票未送出；稅務待辦持續由財務追蹤，退貨仍沿原規則。", operationId: op.id, invoiceId: invoice.id };
}
export async function readMallZeroFulfillment(actor: number, orderId: number, management = false): Promise<MallZeroFulfillmentState> {
  const db = await database();
  return db.transaction(async tx => {
    const order = await orderLock(tx, orderId, management ? undefined : actor);
    if (management) {
      const groups = await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.orderId, orderId));
      if (!groups.length) fail("找不到配送批次");
      for (const g of groups) await assertMallProgressActor(tx, actor, g.warehouseId, ["mall_orders"]);
    }
    try { return await assertMallZeroFulfillmentTx(tx, order); }
    catch (error) {
      if (!(error instanceof Error)) throw error;
      return { orderId, paymentVerified: false, fulfillmentAllowed: false, taxState: "BLOCKED", message: "尚未具備可驗證的零應付及零票財務分流證據；不可據此安排履約。請保留原付款與發票，交原流程核對。" };
    }
  });
}
