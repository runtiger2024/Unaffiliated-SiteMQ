import { and, asc, eq, inArray, lte, ne, or, sql } from "drizzle-orm";
import {
  mallReturns as returns,
  mallOrders as orders,
  mallPayments as payments,
  mallOrderItems as items,
  mallSkus as skus,
  mallFulfillmentGroups as groups,
  packages,
} from "../../drizzle/schema";
import type {
  MallOrder,
  MallOrderItem,
  MallReturn,
} from "../../drizzle/schema";
import {
  mallInputs,
  mallAdminInputs,
  canCancelWithoutReview,
  canExpireOrder,
  releaseSkuInventory,
  assertCanReviewReturn,
  assertCanRecordRefund,
  assertCanRestock,
  sumTwd,
  twdToCents,
} from "../../shared/mall";
import type { MallInputs, MallAdminInputs } from "../../shared/mall";
import {
  withTransaction,
  orderLock,
  sortedSkus,
  bumpOrder,
  event,
  now,
  guard,
  fail,
  type Tx,
} from "./mallCore";
import { returnDTO } from "./mallQueries";
import { reconcileMallInvoiceInTransaction } from "./mallInvoiceAdjustments";
import { assertMallCampaignReturnPolicy, captureMallCampaignClosure } from "./mallCampaignBridge";
/** Historical RECEIVED can be partial, but the persisted receipt ledger must be genuine. */
function assertReceiptLedger(r: MallReturn, lines: MallOrderItem[]) {
  if (new Set(r.receivedItemIds).size !== r.receivedItemIds.length ||
      r.receivedItemIds.some(id => !lines.some(i => i.id === id && i.fulfilledAt && i.receivedBackAt)) ||
      lines.some(i => i.receivedBackAt && !i.fulfilledAt))
    fail("退貨實收紀錄與品項不一致", "CONFLICT");
}
export async function releaseUnfulfilled(tx: Tx, order: MallOrder) {
  const lines = await tx
    .select()
    .from(items)
    .where(eq(items.orderId, order.id))
    .orderBy(asc(items.id))
    .for("update");
  const stocks = await sortedSkus(
    tx,
    lines
      .filter(i => !i.fulfilledAt && !i.reservationReleasedAt && !i.restockedAt)
      .map(i => i.skuId)
  );
  for (const sku of stocks) {
    const selected = lines.filter(
      i =>
        i.skuId === sku.id &&
        !i.fulfilledAt &&
        !i.reservationReleasedAt &&
        !i.restockedAt
    );
    let state = {
      stockOnHand: sku.stockOnHand,
      stockReserved: sku.stockReserved,
      preorderLimit: sku.preorderLimit,
      preorderReserved: sku.preorderReserved,
    };
    for (const line of selected)
      state = guard(() =>
        releaseSkuInventory(state, line.saleMode, line.quantity)
      );
    await tx
      .update(skus)
      .set({ ...state, revision: sku.revision + 1, updatedAt: now() })
      .where(eq(skus.id, sku.id));
    for (const line of selected)
      await tx
        .update(items)
        .set({ reservationReleasedAt: now(), updatedAt: now() })
        .where(eq(items.id, line.id));
  }
  await tx
    .update(groups)
    .set({ status: "CANCELLED", updatedAt: now() })
    .where(
      and(
        eq(groups.orderId, order.id),
        inArray(groups.status, ["PENDING", "READY"])
      )
    );
}
async function request(
  tx: Tx,
  order: MallOrder,
  userId: number,
  reason: string
): Promise<MallReturn> {
  await assertMallCampaignReturnPolicy(tx, order.id);
  const [existing] = await tx
    .select()
    .from(returns)
    .where(and(eq(returns.orderId, order.id), ne(returns.status, "REJECTED")))
    .for("update");
  if (existing) return existing;
  if (!["OPEN", "COMPLETED"].includes(order.status))
    fail("此訂單目前不能申請取消或退貨");
  const [r] = await tx
    .insert(returns)
    .values({ orderId: order.id, userId, reason })
    .returning();
  await bumpOrder(tx, order.id, { status: "RETURN_REQUESTED" });
  await event(
    tx,
    order,
    userId,
    "RETURN_REQUEST",
    "取消／退貨申請已送出，等待客服審核。",
    `return:${r.id}`
  );
  return r;
}
export async function cancel(userId: number, input: MallInputs["cancel"]) {
  const data = mallInputs.cancel.parse(input);
  return withTransaction(async (tx: Tx) => {
    const order = await orderLock(tx, data.orderId, userId);
    await assertMallCampaignReturnPolicy(tx, order.id);
    if (order.status === "CANCELLED")
      return {
        success: true as const,
        orderId: order.id,
        outcome: "CANCELLED" as const,
        returnId: null,
      };
    const pay = await tx
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .for("update");
    const lines = await tx
      .select()
      .from(items)
      .where(eq(items.orderId, order.id));
    if (
      canCancelWithoutReview({
        ...order,
        payments: pay,
        hasFulfilledItems: lines.some(i => !!i.fulfilledAt),
      })
    ) {
      await releaseUnfulfilled(tx, order);
      await captureMallCampaignClosure(tx,{orderId:order.id,ownerId:order.userId,eventKey:"cancel",reason:data.reason,at:now()});
      await bumpOrder(tx, order.id, {
        status: "CANCELLED",
        cancelledAt: now(),
      });
      await event(
        tx,
        order,
        userId,
        "CANCELLED",
        "未付款訂單已取消。",
        "cancel",
        null,
        { reason: data.reason }
      );
      return {
        success: true as const,
        orderId: order.id,
        outcome: "CANCELLED" as const,
        returnId: null,
      };
    }
    const r = await request(tx, order, userId, data.reason);
    return {
      success: true as const,
      orderId: order.id,
      outcome: "REQUESTED" as const,
      returnId: r.id,
    };
  });
}
export async function requestReturn(
  userId: number,
  input: MallInputs["requestReturn"]
) {
  const data = mallInputs.requestReturn.parse(input);
  return withTransaction(async (tx: Tx) =>
    returnDTO(
      await request(
        tx,
        await orderLock(tx, data.orderId, userId),
        userId,
        data.reason
      )
    )
  );
}
async function returnLock(tx: Tx, id: number) {
  const [found] = await tx.select().from(returns).where(eq(returns.id, id));
  if (!found) fail("找不到退貨申請", "NOT_FOUND");
  const order = await orderLock(tx, found.orderId);
  const [r] = await tx
    .select()
    .from(returns)
    .where(eq(returns.id, id))
    .for("update");
  if (!r || r.orderId !== order.id || r.userId !== order.userId)
    fail("退貨申請與訂單資料不一致", "CONFLICT");
  return { order, r };
}
export async function reviewReturn(
  actor: number,
  input: MallAdminInputs["reviewReturn"]
) {
  const data = mallAdminInputs.reviewReturn.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, r } = await returnLock(tx, data.returnId);
    await assertMallCampaignReturnPolicy(tx, order.id);
    const ids = data.receivedItemIds ?? [];
    if (!data.approved && ids.length) fail("拒絕退貨不可登記實收品項");
    if (r.status === "REJECTED" && !data.approved && r.reviewReason === data.reason)
      return returnDTO(r);
    if (order.status !== "RETURN_REQUESTED") fail("此訂單目前不能登記退貨實收");
    if (!data.approved && r.status !== "REQUESTED") fail("已核准退貨不可改為拒絕");
    const lines = await tx
      .select()
      .from(items)
      .where(eq(items.orderId, order.id))
      .orderBy(asc(items.id))
      .for("update");
    assertReceiptLedger(r, lines);
    const received = ids.map(id => {
      const item = lines.find(i => i.id === id);
      if (!item || !item.fulfilledAt || item.reservationReleasedAt || (item.restockedAt && !item.receivedBackAt))
        fail("實收品項必須是此訂單已出貨商品");
      return item;
    });
    const all = Array.from(new Set([...r.receivedItemIds, ...lines.filter(i => i.fulfilledAt && i.receivedBackAt).map(i => i.id), ...ids])).sort((a, b) => a - b);
    const shipped = lines.filter(i => i.fulfilledAt);
    const complete = shipped.length > 0 && shipped.every(i => i.receivedBackAt || ids.includes(i.id));
    const previouslyComplete = shipped.length > 0 && shipped.every(i => i.receivedBackAt);
    const nextStatus = data.approved ? (complete ? "RECEIVED" : "APPROVED") : "REJECTED";
    if (data.approved && ["APPROVED", "RECEIVED"].includes(r.status) && r.reviewReason === data.reason &&
        nextStatus === r.status && all.length === r.receivedItemIds.length && received.every(i => i.receivedBackAt))
      return returnDTO(r);
    guard(() => assertCanReviewReturn(r.status, ids.length));
    for (const item of received)
      if (!item.receivedBackAt)
        await tx
          .update(items)
          .set({ receivedBackAt: now(), updatedAt: now() })
          .where(eq(items.id, item.id));
    const [updated] = await tx
      .update(returns)
      .set({
        status: nextStatus,
        reviewReason: data.reason,
        reviewedBy: actor,
        reviewedAt: now(),
        receivedAt: complete ? (previouslyComplete ? (r.receivedAt ?? now()) : now()) : null,
        receivedItemIds: all,
        updatedAt: now(),
      })
      .where(eq(returns.id, r.id))
      .returning();
    if (data.approved) {
      const pay = await tx
        .select()
        .from(payments)
        .where(eq(payments.orderId, order.id));
      if (
        !pay.some(p => p.status === "REVIEWING" || p.status === "APPROVED") &&
        order.invoiceStatus === "NONE"
      ) {
        await releaseUnfulfilled(tx, order);
        await bumpOrder(tx, order.id, {
          status: "CANCELLED",
          cancelledAt: now(),
        });
      } else await bumpOrder(tx, order.id);
    } else {
      const completed = await tx
        .select()
        .from(groups)
        .where(eq(groups.orderId, order.id));
      await bumpOrder(tx, order.id, {
        status:
          completed.length && completed.every(g => g.status === "COMPLETED")
            ? "COMPLETED"
            : "OPEN",
      });
    }
    await event(
      tx,
      order,
      actor,
      "RETURN_REVIEW",
      data.approved
        ? "取消／退貨申請已核准，退款由客服人工處理。"
        : "取消／退貨申請未核准，請聯絡客服。",
      `return-review:${r.id}:${updated.status}:${all
        .slice()
        .sort((a, b) => a - b)
        .join("-")}`,
      null,
      { reason: data.reason }
    );
    return returnDTO(updated);
  });
}
export async function recordRefund(
  actor: number,
  input: MallAdminInputs["recordRefund"]
) {
  const data = mallAdminInputs.recordRefund.parse(input);
  return withTransaction(async (tx: Tx) => {
    const locked = await returnLock(tx, data.returnId);
    await assertMallCampaignReturnPolicy(tx, locked.order.id);
    const r = locked.r;
    const ids = data.restockItemIds ?? [];
    if (
      r.status === "REFUNDED" &&
      r.bankReference === data.bankReference &&
      r.refundedAmount === data.amount &&
      r.refundedAt?.getTime() === new Date(data.refundedAt).getTime() &&
      ids.length === r.restockedItemIds.length &&
      ids.every(id => r.restockedItemIds.includes(id))
    )
      return returnDTO(r);
    if (locked.order.status !== "RETURN_REQUESTED") fail("此訂單目前不能登記取消退款");
    // No provider call: reconcile only bound durable supplier confirmation under the parent lock.
    const order = await reconcileMallInvoiceInTransaction(tx, locked.order, actor);
    const paid = await tx
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .for("update");
    if (paid.some(p => p.status === "REVIEWING"))
      fail("尚有待核款憑證，請先完成核款審核");
    const total = sumTwd(
      paid.filter(p => p.status === "APPROVED").map(p => p.amount)
    );
    guard(() =>
      assertCanRecordRefund({
        returnStatus: r.status,
        amount: data.amount,
        approvedPaidAmount: total,
        existingRefundedAmount: r.refundedAmount,
        bankReference: r.bankReference,
      })
    );
    if (order.invoiceStatus !== "NONE" && order.invoiceStatus !== "VOIDED")
      fail("請先由商城財務入口確認整張發票作廢後再登記取消退款；折讓不授權整單退款");
    if (new Date(data.refundedAt).getTime() > now().getTime())
      fail("退款日期不可晚於目前時間");
    // One audited refund ledger per order supports a partial amount without declaring all payments refunded.
    const batches = await tx.select().from(groups).where(eq(groups.orderId, order.id)).orderBy(asc(groups.id)).for("update");
    const lines = await tx
      .select()
      .from(items)
      .where(eq(items.orderId, order.id))
      .orderBy(asc(items.id))
      .for("update");
    assertReceiptLedger(r, lines);
    const chosen = ids.map(id => {
      const line = lines.find(i => i.id === id);
      if (!line) fail("回庫品項不屬於此訂單");
      guard(() =>
        assertCanRestock({
          fulfilledAt: line.fulfilledAt?.toISOString() ?? null,
          receivedBackAt: line.receivedBackAt?.toISOString() ?? null,
          restockedAt: line.restockedAt?.toISOString() ?? null,
          reservationReleasedAt:
            line.reservationReleasedAt?.toISOString() ?? null,
        })
      );
      return line;
    });
    if (lines.some(i => i.fulfilledAt && !i.receivedBackAt))
      fail("已出貨商品須全部實際退回後才能完成取消退款");
    // Cancellation covers ALL source parcels, regardless of the optional stock disposition.
    // Lock order -> group -> item -> package, matching shipment/source parent serialization.
    const linked = await tx.select().from(packages).where(or(
      eq(packages.sourceOrderId, order.id),
      inArray(packages.sourceOrderItemId, lines.map(i => i.id)),
      inArray(packages.id, lines.flatMap(i => i.packageId === null ? [] : [i.packageId]))
    )).orderBy(asc(packages.id)).for("update");
    for (const pkg of linked) {
      const line = lines.find(i => i.id === pkg.sourceOrderItemId);
      const batch = line && batches.find(g => g.id === line.groupId);
      if (!line || !batch || pkg.sourceOrderId !== order.id || line.packageId !== pkg.id ||
          order.userId === null || pkg.userId !== order.userId || !line.fulfilledAt ||
          line.deliveryMode !== "WAREHOUSE" || batch.deliveryMode !== "WAREHOUSE" ||
          pkg.warehouseId === null || pkg.warehouseId !== line.warehouseId || pkg.warehouseId !== batch.warehouseId ||
          line.snapshot?.warehouse?.id !== pkg.warehouseId || batch.warehouseSnapshot?.id !== pkg.warehouseId ||
          pkg.trackingNumber !== line.trackingNumber || pkg.quantity !== line.quantity ||
          pkg.productName !== line.snapshot?.productName || pkg.modelNumber !== line.snapshot?.skuCode ||
          (pkg.spec ?? "") !== [line.snapshot?.color, line.snapshot?.size, line.snapshot?.style].filter(Boolean).join("／"))
        fail("退款來源包裹與訂單資料不一致，請先由客服確認", "CONFLICT");
      if (pkg.shipmentId !== null || !["PENDING", "RECEIVED", "CANCELLED"].includes(pkg.status))
        fail("退款來源包裹已進入集運或狀態不明，請先由客服處理", "CONFLICT");
    }
    if (lines.some(i => (i.packageId !== null && !linked.some(p => p.id === i.packageId)) ||
        (i.fulfilledAt && i.deliveryMode === "WAREHOUSE" && i.packageId === null)))
      fail("退款來源包裹關聯缺失，請先由客服確認", "CONFLICT");
    for (const pkg of linked)
      await tx.update(packages).set({ status: "CANCELLED", updatedAt: now() }).where(and(
        eq(packages.id, pkg.id), eq(packages.sourceOrderId, order.id), eq(packages.sourceOrderItemId, pkg.sourceOrderItemId!)
      ));
    const stocks = await sortedSkus(
      tx,
      chosen.map(i => i.skuId)
    );
    if (stocks.length !== new Set(chosen.map(i => i.skuId)).size)
      fail("回庫商品規格關聯缺失，請先由客服確認", "CONFLICT");
    for (const sku of stocks) {
      const selected = chosen.filter(i => i.skuId === sku.id);
      let state = {
        stockOnHand: sku.stockOnHand,
        stockReserved: sku.stockReserved,
        preorderLimit: sku.preorderLimit,
        preorderReserved: sku.preorderReserved,
      };
      for (const line of selected) {
        if (!line.fulfilledAt)
          state = guard(() =>
            releaseSkuInventory(state, line.saleMode, line.quantity)
          );
        else if (line.saleMode === "IN_STOCK")
          state.stockOnHand += line.quantity;
        else if (state.preorderLimit !== null)
          state.preorderLimit += line.quantity;
        else fail("預購 allocation 不一致");
      }
      await tx
        .update(skus)
        .set({ ...state, revision: sku.revision + 1, updatedAt: now() })
        .where(eq(skus.id, sku.id));
      for (const line of selected) {
        await tx
          .update(items)
          .set({ restockedAt: now(), updatedAt: now() })
          .where(eq(items.id, line.id));
      }
    }
    await releaseUnfulfilled(tx, order);
    await captureMallCampaignClosure(tx,{orderId:order.id,ownerId:order.userId,eventKey:`refund_${r.id}`,reason:data.note??"原銀行退款",at:new Date(data.refundedAt),refund:true});
    for (const p of paid.filter(
      p => p.status === "APPROVED" && data.amount === total
    ))
      await tx
        .update(payments)
        .set({ status: "REFUNDED", updatedAt: now() })
        .where(eq(payments.id, p.id));
    const [updated] = await tx
      .update(returns)
      .set({
        status: "REFUNDED",
        refundedAmount: data.amount,
        bankReference: data.bankReference,
        refundedAt: new Date(data.refundedAt),
        refundRecordedBy: actor,
        restockedItemIds: ids,
        updatedAt: now(),
      })
      .where(eq(returns.id, r.id))
      .returning();
    await tx
      .update(groups)
      .set({ status: "CANCELLED", updatedAt: now() })
      .where(eq(groups.orderId, order.id));
    await bumpOrder(tx, order.id, {
      status: "RETURNED",
      paymentStatus: data.amount === total ? "REFUNDED" : order.paymentStatus,
    });
    await event(
      tx,
      order,
      actor,
      "REFUND_RECORDED",
      "客服已登記銀行退款紀錄。",
      `refund:${r.id}`,
      null,
      { note: data.note ?? null }
    );
    return returnDTO(updated);
  });
}
/** Called only by the existing authorized maintenance endpoint, never schedules itself. */
export async function expireMallOrders(
  limit = 100
): Promise<{ expired: number }> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
    fail("處理數量無效");
  return withTransaction(async (tx: Tx) => {
    const candidates = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.status, "OPEN"),
          eq(orders.invoiceStatus, "NONE"),
          lte(orders.expiresAt, now()),
          sql`EXISTS (SELECT 1 FROM ${payments} WHERE ${payments.orderId} = ${orders.id})`,
          sql`NOT EXISTS (SELECT 1 FROM ${payments} WHERE ${payments.orderId} = ${orders.id} AND (${payments.status} <> 'PENDING' OR ${payments.proofUrl} IS NOT NULL OR ${payments.submittedAt} IS NOT NULL OR ${payments.reviewedAt} IS NOT NULL))`,
          sql`NOT EXISTS (SELECT 1 FROM ${items} WHERE ${items.orderId} = ${orders.id} AND ${items.fulfilledAt} IS NOT NULL)`
        )
      )
      .orderBy(asc(orders.id))
      .limit(limit)
      .for("update", { skipLocked: true });
    let expired = 0;
    for (const order of candidates) {
      const pay = await tx
        .select()
        .from(payments)
        .where(eq(payments.orderId, order.id))
        .for("update");
      const lines = await tx
        .select()
        .from(items)
        .where(eq(items.orderId, order.id))
        .orderBy(asc(items.id))
        .for("update");
      if (
        pay.some(p => p.submittedAt || p.reviewedAt) ||
        !canExpireOrder(
          {
            ...order,
            payments: pay,
            hasFulfilledItems: lines.some(i => !!i.fulfilledAt),
          },
          now()
        )
      )
        continue;
      await releaseUnfulfilled(tx, order);
      await captureMallCampaignClosure(tx,{orderId:order.id,ownerId:order.userId,eventKey:"expiry",reason:"未付到期",at:now()});
      await bumpOrder(tx, order.id, { status: "EXPIRED", cancelledAt: now() });
      await event(
        tx,
        order,
        null,
        "EXPIRED",
        "未付款訂單已逾付款期限並取消。",
        "expiry"
      );
      expired++;
    }
    return { expired };
  });
}
