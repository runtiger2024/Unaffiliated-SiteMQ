import { and, count, eq, ne } from "drizzle-orm";
import {
  mallPayments as payments,
  mallOrders as orders,
  mallFulfillmentGroups as groups,
  mallExtraChargeQuotes as quotes,
  mallReturns as returns,
} from "../../drizzle/schema";
import {
  mallInputs,
  mallAdminInputs,
  assertCanSubmitProof,
  assertPaymentReviewable,
  assertQuoteAcceptable,
  twdToCents,
} from "../../shared/mall";
import type { MallInputs, MallAdminInputs } from "../../shared/mall";
import {
  database,
  withTransaction,
  orderLock,
  groupLock,
  now,
  iso,
  guard,
  fail,
  bumpOrder,
  assertUploadUrls,
  event,
  type Tx,
} from "./mallCore";
import { paymentDTO, quoteDTO, groupDTO } from "./mallQueries";
import { prepareMallInvoiceInTransaction, dispatchPreparedMallInvoice, type PreparedMallInvoice, type MallInvoiceAdapter } from "./mallInvoice";
import { paymentOperation } from "../../shared/paymentProof";
import { readProofHistory, checkProofAttempt, captureLegacyProof, appendProofEvent, currentProofEvent, projectProofReview } from "./paymentProofHistory";
import { captureMallCampaignPaid } from "./mallCampaignBridge";
import { mallDeductionBasisTx } from "./mallDeductions";
import { readMallCheckoutIntentTx } from "./mallCheckoutPayment";
export async function pendingPaymentCount() {
  const db = await database();
  const [row] = await db
    .select({ count: count() })
    .from(payments)
    .where(eq(payments.status, "REVIEWING"));
  return { count: row.count };
}
export async function submitPaymentProof(
  userId: number,
  input: MallInputs["submitPaymentProof"]
) {
  const data = mallInputs.submitPaymentProof.parse(input);
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, data.orderId, userId);
    const [payment] = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.userId, userId),
          data.paymentId
            ? eq(payments.id, data.paymentId)
            : eq(payments.purpose, "BASE")
        )
      )
      .for("update");
    if (!payment) fail("找不到付款記錄", "NOT_FOUND");
    if (await readMallCheckoutIntentTx(tx, order, payment)) fail('本單已有線上原付款，只能原金流查核，不可再銀行轉帳', 'CONFLICT');
    const scope = { kind: "MALL_PAYMENT" as const, id: payment.id };
    const history = await readProofHistory(tx, scope);
    const payload = { type: "SUBMITTED", orderId: order.id, paymentId: payment.id, proofUrl: data.proofUrl, bankLastFive: data.bankLastFive ?? null, note: data.note ?? null, expectedOrderRevision: data.expectedOrderRevision, expectedProofEventId: data.expectedProofEventId };
    const attempt = checkProofAttempt(history, data.submissionKey ?? "", payload, userId, order.revision, data.expectedOrderRevision, data.expectedProofEventId);
    if (attempt.prior) return { ...paymentDTO(payment), proofEventId: currentProofEvent(history)?.id ?? null, orderRevision: order.revision, operation: paymentOperation("REPLAYED") };
    if(order.invoiceStatus !== "NONE" || order.invoiceId || order.invoiceRequestKey) fail("發票已送交處理，不能更改付款憑證","CONFLICT");
    guard(() =>
      assertCanSubmitProof(
        {
          status: order.status,
          expiresAt: iso(payment.purpose === "BASE" ? order.expiresAt : null),
        },
        payment,
        now()
      )
    );
    if (payment.purpose === "EXTRA") {
      const [q] = await tx
        .select()
        .from(quotes)
        .where(eq(quotes.id, payment.quoteId!));
      const [g] = await tx
        .select()
        .from(groups)
        .where(eq(groups.id, payment.groupId!));
      if (
        !q ||
        !g ||
        q.status !== "ACCEPTED" ||
        q.revision !== g.quoteRevision ||
        !q.acceptedAt
      )
        fail("附加費報價已更新，請重新確認");
    }
    await assertUploadUrls(tx, [data.proofUrl]);
    await captureLegacyProof(tx, scope, history, payment.proofUrl, payment.submittedAt);
    const [updated] = await tx
      .update(payments)
      .set({
        status: "REVIEWING",
        proofUrl: data.proofUrl,
        bankLastFive: data.bankLastFive ?? null,
        note: data.note ?? null,
        submittedAt: now(),
        reviewedAt: null,
        reviewedBy: null,
        reviewReason: null,
        updatedAt: now(),
      })
      .where(eq(payments.id, payment.id))
      .returning();
    await bumpOrder(
      tx,
      order.id,
      payment.purpose === "BASE" ? { paymentStatus: "REVIEWING" } : {}
    );
    await event(
      tx,
      order,
      userId,
      "PAYMENT_PROOF",
      "付款憑證已送出，等待核款。",
      `proof:${payment.id}:${updated.submittedAt!.getTime()}`,
      payment.groupId
    );
    const proof = await appendProofEvent(tx, scope, { eventType: "SUBMITTED", proofUrl: updated.proofUrl, originalSubmittedAt: updated.submittedAt, actorUserId: userId, operationKey: data.submissionKey!, requestHash: attempt.hash });
    return { ...paymentDTO(updated), proofEventId: proof.id, orderRevision: order.revision + 1, operation: paymentOperation("APPLIED") };
  });
}
export async function reviewPayment(
  actor: number,
  input: MallAdminInputs["reviewPayment"],
  invoiceAdapter?: MallInvoiceAdapter
) {
  const data = mallAdminInputs.reviewPayment.parse(input);
  let invoiceIntent: PreparedMallInvoice | null = null;
  const reviewed = await withTransaction(async (tx: Tx) => {
    const [found] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, data.paymentId));
    if (!found) fail("找不到付款記錄", "NOT_FOUND");
    const order = await orderLock(tx, found.orderId);
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, data.paymentId))
      .for("update");
    const desired = data.approved ? "APPROVED" : "REJECTED";
    if (await readMallCheckoutIntentTx(tx, order, payment)) fail('線上原付款不可由銀行憑證人工核款，請查核原金流', 'CONFLICT');
    const scope = { kind: "MALL_PAYMENT" as const, id: payment.id };
    const history = await readProofHistory(tx, scope);
    const payload = { type: desired, paymentId: payment.id, reason: data.reason ?? null, reasonCode: data.reasonCode ?? null, customerReason: data.customerReason ?? null, expectedOrderRevision: data.expectedOrderRevision, expectedProofEventId: data.expectedProofEventId, ...(data.bankEvidenceReference?{bankEvidenceReference:data.bankEvidenceReference}:{}) };
    const attempt = checkProofAttempt(history, data.operationKey ?? "", payload, actor, order.revision, data.expectedOrderRevision, data.expectedProofEventId);
    if (attempt.prior) return { ...paymentDTO(payment), proofEventId: currentProofEvent(history)?.id ?? null, orderRevision: order.revision, operation: paymentOperation("REPLAYED") };
    await captureLegacyProof(tx, scope, history, payment.proofUrl, payment.submittedAt);
    guard(() => assertPaymentReviewable(payment));
    if (!["OPEN", "RETURN_REQUESTED"].includes(order.status))
      fail("訂單已結束，無法核款");
    if (payment.purpose === "EXTRA") {
      const [q] = await tx
        .select()
        .from(quotes)
        .where(eq(quotes.id, payment.quoteId!));
      const [g] = await tx
        .select()
        .from(groups)
        .where(eq(groups.id, payment.groupId!))
        .for("update");
      if (
        !q ||
        !g ||
        q.status !== "ACCEPTED" ||
        !q.acceptedAt ||
        q.revision !== g.quoteRevision ||
        q.amount !== payment.amount
      )
        fail("補款報價不一致，無法核款");
      await tx
        .update(groups)
        .set({
          extraChargeStatus: data.approved ? "PAID" : "ACCEPTED",
          updatedAt: now(),
        })
        .where(eq(groups.id, g.id));
    } else {
      const funding = await mallDeductionBasisTx(tx, order);
      const expected = funding ? Number(funding.result.bankDueCents) : twdToCents(order.amount);
      if (twdToCents(payment.amount) !== expected || funding && funding.result.paymentId !== payment.id)
        fail("訂單金額與付款金額不一致");
    }
    const [updated] = await tx
      .update(payments)
      .set({
        status: desired,
        reviewedBy: actor,
        reviewedAt: now(),
        reviewReason: data.reason ?? null,
        updatedAt: now(),
      })
      .where(eq(payments.id, payment.id))
      .returning();
    await bumpOrder(
      tx,
      order.id,
      payment.purpose === "BASE" ? { paymentStatus: desired } : {}
    );
    await event(
      tx,
      order,
      actor,
      "PAYMENT_REVIEW",
      data.approved
        ? "轉帳款項已核准。"
        : "轉帳核款未通過，請查看原因後重新提交。",
      `review:${payment.id}:${payment.submittedAt!.getTime()}:${desired}`,
      payment.groupId,
      { reason: data.reason ?? null }
    );
    const reviewProof=await appendProofEvent(tx, scope, { eventType: desired, proofUrl: payment.proofUrl, originalSubmittedAt: payment.submittedAt, actorUserId: actor, operationKey: data.operationKey!, requestHash: attempt.hash, reasonCode: data.approved ? null : data.reasonCode!, customerReason: data.approved ? null : data.customerReason! });
    if(data.approved&&payment.purpose==="BASE"&&order.userId!==null)await captureMallCampaignPaid(tx,{orderId:order.id,ownerId:order.userId,paymentId:payment.id,proofEventId:reviewProof.id,paidMoneyCents:twdToCents(updated.amount),occurredAt:reviewProof.createdAt,bankEvidenceReference:data.bankEvidenceReference});
    if (data.approved && !order.invoiceId && !order.invoiceRequestKey && order.invoiceStatus === "NONE") invoiceIntent = await prepareMallInvoiceInTransaction(tx, await orderLock(tx, order.id), actor);
    const latest = await orderLock(tx, order.id);
    return { ...paymentDTO(updated), proofEventId: currentProofEvent(history)?.id ?? null, orderRevision: latest.revision, operation: paymentOperation("APPLIED") };
  });
  // COMMIT precedes external effect. External/recording failure never changes approved payment.
  if (invoiceIntent) { try { await dispatchPreparedMallInvoice(actor, invoiceIntent, invoiceAdapter); } catch { /* Durable intent remains for financial original-key recovery. */ } }
  return reviewed;
}
export async function quoteExtraCharge(
  actor: number,
  input: MallAdminInputs["quoteExtraCharge"]
) {
  const data = mallAdminInputs.quoteExtraCharge.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    const [current] = await tx
      .select()
      .from(quotes)
      .where(and(eq(quotes.groupId, group.id), ne(quotes.status, "SUPERSEDED")))
      .for("update");
    if (
      current &&
      current.amount === data.amount &&
      current.description === data.description
    )
      return quoteDTO(current);
    // groupLock holds the parent order lock also used by invoice preparation.
    // A reserved/issued invoice freezes the complete charge snapshot; only the
    // exact read-only retry above may succeed, including after fulfillment.
    assertExtraChargeMutable(order);
    if (
      order.status !== "OPEN" ||
      group.deliveryMode !== "DIRECT_TW" ||
      !["PENDING", "READY"].includes(group.status)
    )
      fail("此配送批次目前不能報價");
    if (current) {
      const linked = await tx
        .select()
        .from(payments)
        .where(eq(payments.quoteId, current.id))
        .for("update");
      if (linked.some(p => p.proofUrl || !["PENDING"].includes(p.status)))
        fail("此報價已有轉帳記錄，請先處理取消與退款");
      await tx
        .update(quotes)
        .set({ status: "SUPERSEDED" })
        .where(eq(quotes.id, current.id));
    }
    const [q] = await tx
      .insert(quotes)
      .values({
        orderId: order.id,
        groupId: group.id,
        revision: group.quoteRevision + 1,
        amount: data.amount,
        description: data.description,
        createdBy: actor,
      })
      .returning();
    await tx
      .update(groups)
      .set({
        quoteRevision: q.revision,
        extraChargeStatus: "QUOTED",
        updatedAt: now(),
      })
      .where(eq(groups.id, group.id));
    await bumpOrder(tx, order.id);
    await event(
      tx,
      order,
      actor,
      "EXTRA_QUOTE",
      "配送附加費報價已提供，請查看並確認。",
      `quote:${group.id}:${q.revision}`,
      group.id
    );
    return quoteDTO(q);
  });
}
function assertExtraChargeMutable(order: {
  invoiceStatus: string;
  invoiceRequestKey: string | null;
  invoiceId: number | null;
}) {
  if (
    order.invoiceStatus !== "NONE" ||
    order.invoiceRequestKey !== null ||
    order.invoiceId !== null
  )
    fail("訂單發票已送交處理，不能新增或更改附加費報價", "CONFLICT");
}
export async function acceptExtraCharge(
  userId: number,
  input: MallInputs["acceptExtraCharge"],
  invoiceAdapter?: MallInvoiceAdapter
) {
  const data = mallInputs.acceptExtraCharge.parse(input);
  let invoiceIntent: PreparedMallInvoice | null = null;
  const accepted = await withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId, userId);
    const [q] = await tx
      .select()
      .from(quotes)
      .where(and(eq(quotes.groupId, group.id), ne(quotes.status, "SUPERSEDED")))
      .for("update");
    if (!q || group.quoteRevision !== data.quoteRevision)
      fail("報價已更新，請重新確認", "CONFLICT");
    guard(() => assertQuoteAcceptable(q, data.quoteRevision));
    if (q.status === "ACCEPTED") return groupDTO(tx, group);
    if (order.status !== "OPEN" || group.deliveryMode !== "DIRECT_TW")
      fail("此配送批次目前不能確認報價");
    // Do not create a new EXTRA payment after an invoice intent was reserved.
    // Already accepted retries return the existing group without any write.
    assertExtraChargeMutable(order);
    await tx
      .update(quotes)
      .set({ status: "ACCEPTED", acceptedAt: now(), acceptedBy: userId })
      .where(eq(quotes.id, q.id));
    const positive = twdToCents(q.amount) > 0;
    if (positive)
      await tx
        .insert(payments)
        .values({
          orderId: order.id,
          userId,
          groupId: group.id,
          quoteId: q.id,
          purpose: "EXTRA",
          amount: q.amount,
        })
        .onConflictDoNothing();
    const [updated] = await tx
      .update(groups)
      .set({
        extraChargeStatus: positive ? "ACCEPTED" : "NOT_REQUIRED",
        updatedAt: now(),
      })
      .where(eq(groups.id, group.id))
      .returning();
    await bumpOrder(tx, order.id);
    await event(
      tx,
      order,
      userId,
      "EXTRA_ACCEPT",
      positive
        ? "已確認附加費報價，請完成補款。"
        : "已確認無須加收配送附加費。",
      `accept:${q.id}`,
      group.id
    );
    if (!positive) invoiceIntent = await prepareMallInvoiceInTransaction(tx, await orderLock(tx, order.id), userId);
    return groupDTO(tx, updated);
  });
  if (invoiceIntent) { try { await dispatchPreparedMallInvoice(userId, invoiceIntent, invoiceAdapter); } catch { /* Payment/zero quote acceptance already committed. */ } }
  return accepted;
}
