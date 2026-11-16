import { and, asc, eq, ne, inArray } from "drizzle-orm";
import {
  mallFulfillmentGroups as groups,
  mallPayments as payments,
  mallExtraChargeQuotes as quotes,
  mallOrderItems as items,
  mallSkus as skus,
  packages,
  warehouses,
} from "../../drizzle/schema";
import {
  mallAdminInputs,
  assertCanFulfill,
  assertCanCompleteGroup,
  releaseSkuInventory,
} from "../../shared/mall";
import type { MallAdminInputs } from "../../shared/mall";
import {
  withTransaction,
  groupLock,
  sortedSkus,
  event,
  bumpOrder,
  now,
  guard,
  fail,
  type Tx,
} from "./mallCore";
import { groupDTO, quoteDTO } from "./mallQueries";
export async function fulfill(
  actor: number,
  input: MallAdminInputs["fulfill"]
) {
  const data = mallAdminInputs.fulfill.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    const all = await tx
      .select()
      .from(items)
      .where(eq(items.groupId, group.id))
      .orderBy(asc(items.id))
      .for("update");
    const selected = data.itemIds
      ? data.itemIds.map(id => {
          const item = all.find(i => i.id === id);
          if (!item) fail("出貨品項不屬於此配送批次", "FORBIDDEN");
          return item;
        })
      : all.filter(i => !i.fulfilledAt);
    if (!selected.length) {
      if (
        all.length &&
        all.every(
          i =>
            i.fulfilledAt &&
            i.trackingNumber === data.trackingNumber &&
            (i.carrier ?? "") === (data.carrier ?? "")
        )
      )
        return groupDTO(tx, group);
      fail("沒有可出貨品項");
    }
    if (
      selected.every(
        i =>
          i.fulfilledAt &&
          i.trackingNumber === data.trackingNumber &&
          (i.carrier ?? "") === (data.carrier ?? "")
      )
    )
      return groupDTO(tx, group);
    if (
      selected.some(
        i => i.fulfilledAt || i.reservationReleasedAt || i.restockedAt
      )
    )
      fail("部分品項已出貨或取消，請重新確認");
    const [base] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, order.id), eq(payments.purpose, "BASE")));
    const [quote] = await tx
      .select()
      .from(quotes)
      .where(
        and(eq(quotes.groupId, group.id), ne(quotes.status, "SUPERSEDED"))
      );
    const [extra] = quote
      ? await tx.select().from(payments).where(eq(payments.quoteId, quote.id))
      : [];
    guard(() =>
      assertCanFulfill({
        orderStatus: order.status,
        basePaymentStatus: base?.status ?? "PENDING",
        groupStatus: group.status,
        deliveryMode: group.deliveryMode,
        extraChargeStatus: group.extraChargeStatus,
        quote: quote ? quoteDTO(quote) : null,
        quoteRevision: group.quoteRevision,
        extraPaymentStatus: extra?.status ?? null,
      })
    );
    // Warehouse owner contract accepts the passed tx; no nested transaction or implicit default warehouse.
    const [warehouse] = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, group.warehouseId))
      .for("update");
    if (!warehouse?.isActive) fail("此商品倉庫已停用，請聯絡客服");
    if (order.userId === null && group.deliveryMode === "WAREHOUSE")
      fail("此訂單會員已刪除，請由客服處理履約");
    const stocks = await sortedSkus(
      tx,
      selected.map(i => i.skuId)
    );
    for (const sku of stocks) {
      const selectedSku = selected.filter(i => i.skuId === sku.id);
      let state = {
        stockOnHand: sku.stockOnHand,
        stockReserved: sku.stockReserved,
        preorderLimit: sku.preorderLimit,
        preorderReserved: sku.preorderReserved,
      };
      for (const item of selectedSku) {
        state = guard(() =>
          releaseSkuInventory(state, item.saleMode, item.quantity)
        );
        if (item.saleMode === "IN_STOCK") state.stockOnHand -= item.quantity;
        else if (state.preorderLimit !== null)
          state.preorderLimit -= item.quantity;
        else fail("預購 allocation 不一致");
      }
      await tx
        .update(skus)
        .set({ ...state, revision: sku.revision + 1, updatedAt: now() })
        .where(eq(skus.id, sku.id));
    }
    // Legacy packages require a unique tracking number per parcel. A line is one prealert,
    // so multiple warehouse lines cannot silently share a physical tracking number.
    if (group.deliveryMode === "WAREHOUSE" && selected.length !== 1)
      fail("送倉請逐品項登記物流單號，以建立正確會員預報");
    for (const item of selected) {
      let packageId: number | null = null;
      if (group.deliveryMode === "WAREHOUSE") {
        const [bySource] = await tx
          .select()
          .from(packages)
          .where(eq(packages.sourceOrderItemId, item.id))
          .for("update");
        const [byTracking] = await tx
          .select()
          .from(packages)
          .where(eq(packages.trackingNumber, data.trackingNumber))
          .for("update");
        const linked = bySource ?? byTracking;
        if (linked) {
          if (
            linked.sourceOrderItemId !== item.id ||
            linked.sourceOrderId !== order.id ||
            linked.userId !== order.userId ||
            linked.warehouseId !== item.warehouseId ||
            linked.trackingNumber !== data.trackingNumber
          )
            fail("物流單號已使用或預報關聯不一致", "CONFLICT");
          packageId = linked.id;
        } else {
          const [pkg] = await tx
            .insert(packages)
            .values({
              userId: order.userId!,
              trackingNumber: data.trackingNumber,
              productName: item.snapshot.productName,
              quantity: item.quantity,
              modelNumber: item.snapshot.skuCode,
              spec: [
                item.snapshot.color,
                item.snapshot.size,
                item.snapshot.style,
              ]
                .filter(Boolean)
                .join("／"),
              productImages: item.snapshot.imageUrl
                ? [item.snapshot.imageUrl]
                : [],
              status: "PENDING",
              warehouseId: item.warehouseId,
              sourceOrderId: order.id,
              sourceOrderItemId: item.id,
              note: "商城送倉預報",
            })
            .returning({ id: packages.id });
          packageId = pkg.id;
        }
      }
      await tx
        .update(items)
        .set({
          fulfilledAt: now(),
          trackingNumber: data.trackingNumber,
          carrier: data.carrier ?? null,
          packageId,
          updatedAt: now(),
        })
        .where(eq(items.id, item.id));
    }
    const full = all.every(
      i => i.fulfilledAt || selected.some(s => s.id === i.id)
    );
    const [updated] = await tx
      .update(groups)
      .set({
        status: full ? "FULFILLED" : "PARTIALLY_FULFILLED",
        trackingNumber: data.trackingNumber,
        carrier: data.carrier ?? null,
        fulfilledAt: full ? now() : null,
        updatedAt: now(),
      })
      .where(eq(groups.id, group.id))
      .returning();
    await bumpOrder(tx, order.id);
    await event(
      tx,
      order,
      actor,
      "FULFILLED",
      group.deliveryMode === "WAREHOUSE"
        ? "商品已送往指定倉庫，已建立會員預報；實際收貨後將更新入庫狀態。"
        : "商品已直送台灣，可查看配送單號。",
      `fulfill:${group.id}:${selected
        .map(i => i.id)
        .sort((a, b) => a - b)
        .join("-")}`,
      group.id
    );
    return groupDTO(tx, updated);
  });
}
export async function completeGroup(
  actor: number,
  input: MallAdminInputs["completeGroup"]
) {
  const data = mallAdminInputs.completeGroup.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    if (group.status === "COMPLETED") return groupDTO(tx, group);
    const rows = await tx
      .select()
      .from(items)
      .where(eq(items.groupId, group.id));
    guard(() =>
      assertCanCompleteGroup({
        orderStatus: order.status,
        groupStatus: group.status,
        itemCount: rows.length,
        fulfilledItemCount: rows.filter(i => i.fulfilledAt).length,
      })
    );
    if (group.deliveryMode === "WAREHOUSE") {
      const ids = rows
        .map(i => i.packageId)
        .filter((id): id is number => id !== null);
      const received = ids.length
        ? await tx.select().from(packages).where(inArray(packages.id, ids))
        : [];
      if (
        received.length !== rows.length ||
        received.some(
          p =>
            !["RECEIVED", "IN_SHIPMENT", "SHIPPED", "DELIVERED"].includes(
              p.status
            )
        )
      )
        fail("送倉商品須完成實際入庫掃描後才能結案");
    }
    const [updated] = await tx
      .update(groups)
      .set({ status: "COMPLETED", completedAt: now(), updatedAt: now() })
      .where(eq(groups.id, group.id))
      .returning();
    const all = await tx
      .select()
      .from(groups)
      .where(eq(groups.orderId, order.id));
    await bumpOrder(
      tx,
      order.id,
      all.every(g => g.status === "COMPLETED")
        ? { status: "COMPLETED", completedAt: now() }
        : {}
    );
    await event(
      tx,
      order,
      actor,
      "GROUP_COMPLETED",
      "配送批次已完成。",
      `complete:${group.id}`,
      group.id
    );
    return groupDTO(tx, updated);
  });
}
