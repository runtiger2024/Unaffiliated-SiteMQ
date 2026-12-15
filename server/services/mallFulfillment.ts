import { and, asc, eq, ne, inArray } from "drizzle-orm";
import {
  mallFulfillmentGroups as groups, mallPayments as payments, mallExtraChargeQuotes as quotes,
  mallOrderItems as items, mallSkus as skus, packages, warehouses,
  mallOrderEvents,
  type MallOrder, type MallFulfillmentGroup, type MallOrderItem, type MallSku, type Package,
} from "../../drizzle/schema";
import {
  mallAdminInputs, assertCanFulfill, assertCanCompleteGroup, releaseSkuInventory, twdToCents,
  type MallAdminInputs,
} from "../../shared/mall";
import { withTransaction, orderLock, groupLock, sortedSkus, event, bumpOrder, now, guard, fail, type Tx } from "./mallCore";
import { groupDTO, quoteDTO } from "./mallQueries";
import { assertMallProgressActor } from "./mallProcurementProgress";
import { mallCampaignOnOriginalTx,applyMallCampaignFact,appendMallPurchaseAnchor } from "./mallCampaignBridge";
import { createHash } from "node:crypto";
import { assertLockedPackageSource, type PackageSourceContext } from "./packageSourceSafety";
import { assertMallZeroFulfillmentTx } from "./mallZeroFulfillment";

/** Exact approved BASE evidence, plus current accepted DIRECT_TW quote/EXTRA gates.
 * For already dispatched groups, retain payment gates without pretending they are dispatchable again.
 */
export async function assertMallFulfillmentPayment(tx: Tx, order: MallOrder, group: MallFulfillmentGroup, makingOnly: boolean): Promise<true> {
  const [base] = await tx.select().from(payments).where(and(eq(payments.orderId, order.id), eq(payments.purpose, "BASE"))).for("update");
  if (base && twdToCents(base.amount) === 0) await assertMallZeroFulfillmentTx(tx, order);
  else if (order.paymentStatus !== "APPROVED" || !base || base.orderId !== order.id || base.userId !== order.userId || base.purpose !== "BASE" || base.status !== "APPROVED" || base.currency !== "TWD" || !base.reviewedAt || !base.reviewedBy || !base.proofUrl || !base.submittedAt || twdToCents(base.amount) !== twdToCents(order.amount)) fail("BASE_PAYMENT_REQUIRED");
  if (makingOnly) return true;
  const current = await tx.select().from(quotes).where(and(eq(quotes.groupId, group.id), ne(quotes.status, "SUPERSEDED"))).for("update");
  if (current.length > 1) fail("附加費報價來源不一致", "CONFLICT");
  const quote = current[0];
  const extraRows = quote ? await tx.select().from(payments).where(eq(payments.quoteId, quote.id)).for("update") : [];
  const extra = extraRows[0];
  if (quote && (quote.orderId !== order.id || quote.groupId !== group.id || quote.acceptedBy !== order.userId)) fail("附加費同意來源不一致", "CONFLICT");
  if (extraRows.length > 1 || extra && (extra.orderId !== order.id || extra.groupId !== group.id || extra.userId !== order.userId || extra.purpose !== "EXTRA" || extra.currency !== "TWD" || !quote || twdToCents(extra.amount) !== twdToCents(quote.amount))) fail("補款來源不一致", "CONFLICT");
  if (quote && twdToCents(quote.amount) > 0 && (!extra?.proofUrl || !extra.submittedAt || !extra.reviewedAt || !extra.reviewedBy)) fail("附加費尚未完成補款核准");
  guard(() => assertCanFulfill({
    orderStatus: order.status, basePaymentStatus: base.status,
    groupStatus: group.status === "FULFILLED" ? "PARTIALLY_FULFILLED" : group.status,
    deliveryMode: group.deliveryMode, extraChargeStatus: group.extraChargeStatus,
    quote: quote ? quoteDTO(quote) : null, quoteRevision: group.quoteRevision,
    extraPaymentStatus: extra?.status ?? null,
  }));
  return true;
}
/** Caller owns order→group→all items→sorted SKU→warehouse locks and payment/auth checks.
 * Never creates a DIRECT_TW package; a warehouse line remains one source parcel for its whole quantity.
 */
export async function dispatchMallItemsLocked(tx: Tx, order: MallOrder, group: MallFulfillmentGroup, all: MallOrderItem[], selected: MallOrderItem[], stocks: MallSku[], trackingNumber: string, carrier: string | null, at: Date): Promise<MallFulfillmentGroup> {
  if (!trackingNumber.trim() || trackingNumber.length > 128 || carrier !== null && carrier.length > 128) fail("派送物流單號或承運商資料無效");
  if (group.deliveryMode === "WAREHOUSE" && selected.length !== 1) fail("送倉請逐品項登記物流單號，以建立正確會員預報");
  if (!selected.length || selected.some(i => i.fulfilledAt || i.packageId || i.receivedBackAt || i.reservationReleasedAt || i.restockedAt || i.orderId !== order.id || i.groupId !== group.id || i.deliveryMode !== group.deliveryMode || i.warehouseId !== group.warehouseId || i.snapshot.warehouse.id !== group.warehouseId || group.warehouseSnapshot.id !== group.warehouseId)) fail("部分品項已出貨或來源倉庫不一致", "CONFLICT");
  if (order.userId === null && group.deliveryMode === "WAREHOUSE") fail("此訂單會員已刪除，請由客服處理履約");
  if (stocks.length !== new Set(selected.map(i => i.skuId)).size || selected.some(i => !stocks.some(s => s.id === i.skuId && s.productId === i.productId))) fail("SKU品項來源不一致", "CONFLICT");
  for (const sku of stocks) {
    let state = { stockOnHand: sku.stockOnHand, stockReserved: sku.stockReserved, preorderLimit: sku.preorderLimit, preorderReserved: sku.preorderReserved };
    for (const item of selected.filter(i => i.skuId === sku.id)) {
      state = guard(() => releaseSkuInventory(state, item.saleMode, item.quantity));
      if (item.saleMode === "IN_STOCK") state.stockOnHand -= item.quantity;
      else if (state.preorderLimit !== null) state.preorderLimit -= item.quantity;
      else fail("預購 allocation 不一致");
    }
    const [updated] = await tx.update(skus).set({ ...state, revision: sku.revision + 1, updatedAt: at }).where(and(eq(skus.id, sku.id), eq(skus.revision, sku.revision))).returning();
    if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
  }
  for (const item of selected) {
    let packageId: number | null = null;
    if (group.deliveryMode === "WAREHOUSE") {
      const [bySource] = await tx.select().from(packages).where(eq(packages.sourceOrderItemId, item.id)).for("update");
      const [byTracking] = await tx.select().from(packages).where(eq(packages.trackingNumber, trackingNumber)).for("update");
      const linked = bySource ?? byTracking;
      if (linked) {
        if (bySource && byTracking && bySource.id !== byTracking.id || linked.sourceOrderItemId !== item.id || linked.sourceOrderId !== order.id || linked.userId !== order.userId || linked.warehouseId !== item.warehouseId || linked.trackingNumber !== trackingNumber || linked.status !== "PENDING" || linked.shipmentId || linked.quantity !== item.quantity || linked.productName !== item.snapshot.productName || linked.modelNumber !== item.snapshot.skuCode || (linked.spec ?? "") !== [item.snapshot.color, item.snapshot.size, item.snapshot.style].filter(Boolean).join("／")) fail("物流單號已使用或預報關聯不一致", "CONFLICT");
        packageId = linked.id;
      } else {
        const [pkg] = await tx.insert(packages).values({ userId: order.userId!, trackingNumber, productName: item.snapshot.productName, quantity: item.quantity, modelNumber: item.snapshot.skuCode, spec: [item.snapshot.color, item.snapshot.size, item.snapshot.style].filter(Boolean).join("／"), productImages: item.snapshot.imageUrl ? [item.snapshot.imageUrl] : [], status: "PENDING", warehouseId: item.warehouseId, sourceOrderId: order.id, sourceOrderItemId: item.id, note: "商城送倉預報" }).returning({ id: packages.id });
        if (!pkg) fail("來源包裹建立失敗", "CONFLICT");
        packageId = pkg.id;
      }
    }
    const [updated] = await tx.update(items).set({ fulfilledAt: at, trackingNumber, carrier, packageId, revision: item.revision + 1, updatedAt: at }).where(and(eq(items.id, item.id), eq(items.revision, item.revision))).returning();
    if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
  }
  const full = all.every(i => i.fulfilledAt || selected.some(s => s.id === i.id));
  const [updated] = await tx.update(groups).set({ status: full ? "FULFILLED" : "PARTIALLY_FULFILLED", trackingNumber, carrier, fulfilledAt: full ? at : null, revision: group.revision + 1, updatedAt: at }).where(and(eq(groups.id, group.id), eq(groups.revision, group.revision))).returning();
  if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
  return updated;
}
export async function fulfill(actor: number, input: MallAdminInputs["fulfill"]) {
  const data = mallAdminInputs.fulfill.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    await assertMallProgressActor(tx, actor, group.warehouseId, group.deliveryMode === "WAREHOUSE" ? ["mall_orders", "warehouse_scan"] : ["mall_orders", "shipments"]);
    const all = await tx.select().from(items).where(eq(items.groupId, group.id)).orderBy(asc(items.id)).for("update");
    // New authoritative progress must use requestKey+all expected revisions; legacy API cannot bypass it.
    if (all.some(i => i.progressStatus != null)) fail("請使用新版逐品項貨態登記（含版本與請求識別）");
    const selected = data.itemIds ? data.itemIds.map(id => { const item = all.find(i => i.id === id); if (!item) fail("出貨品項不屬於此配送批次", "FORBIDDEN"); return item; }) : all.filter(i => !i.fulfilledAt);
    const replay = selected.length ? selected : all;
    if (replay.length && replay.every(i => i.fulfilledAt && i.trackingNumber === data.trackingNumber && (i.carrier ?? "") === (data.carrier ?? ""))) return groupDTO(tx, group);
    await assertMallFulfillmentPayment(tx, order, group, false);
    const stocks = await sortedSkus(tx, selected.map(i => i.skuId));
    const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, group.warehouseId)).for("update");
    if (!warehouse?.isActive) fail("此商品倉庫已停用，請聯絡客服");
    const updated = await dispatchMallItemsLocked(tx, order, group, all, selected, stocks, data.trackingNumber, data.carrier ?? null, now());
    await bumpOrder(tx, order.id);
    await event(tx, order, actor, "FULFILLED", group.deliveryMode === "WAREHOUSE" ? "商品已送往指定倉庫，已建立會員預報；實際收貨後將更新入庫狀態。" : "商品已直送台灣，可查看配送單號。", `fulfill:${group.id}:${selected.map(i => i.id).sort((a,b) => a-b).join("-")}`, group.id);
    return groupDTO(tx, updated);
  });
}
/** Warehouse group closure means scanned source fulfillment, not Taiwan shipment completion.
 * DIRECT_TW requires actual new delivered evidence; historical null never guesses a delivery time.
 */
export function assertMallGroupCompletionFacts(order: MallOrder, group: MallFulfillmentGroup, rows: readonly MallOrderItem[], received: readonly Package[]): void {
  guard(() => assertCanCompleteGroup({ orderStatus: order.status, groupStatus: group.status, itemCount: rows.length, fulfilledItemCount: rows.filter(i => i.fulfilledAt).length }));
  if (rows.some(i => i.orderId !== order.id || i.groupId !== group.id || i.deliveryMode !== group.deliveryMode || i.warehouseId !== group.warehouseId || i.receivedBackAt || i.restockedAt || i.reservationReleasedAt)) fail("履約來源不一致", "CONFLICT");
  if (group.deliveryMode === "DIRECT_TW") {
    if (received.length || rows.some(i => i.packageId !== null || i.progressStatus !== "DELIVERED_TW" || !i.directTwInTransitAt || !i.deliveredTwAt || i.deliveredTwAt < i.directTwInTransitAt || i.warehouseScannedAt || i.warehouseArrivedAt || i.chinaInTransitAt)) fail("直送須具備台灣實際送達證據；歷史資料不足請聯絡客服");
    return;
  }
  if (received.length !== rows.length || new Set(rows.map(i => i.packageId)).size !== rows.length) fail("送倉商品須完成實際入庫掃描後才能結案");
  const context: PackageSourceContext = { discovered: new Map(received.map(p => [p.id, p])), orders: new Map([[order.id, order]]), groups: new Map([[group.id, group]]), items: new Map(rows.map(i => [i.id, i])) };
  for (const pkg of received) {
    assertLockedPackageSource(context, pkg);
    if (!["RECEIVED", "IN_SHIPMENT", "SHIPPED", "DELIVERED"].includes(pkg.status)) fail("送倉商品須完成實際入庫掃描後才能結案");
  }
  if (rows.some(i => i.progressStatus != null && (i.progressStatus !== "WAREHOUSE_ARRIVED" || !i.warehouseArrivedAt || !i.warehouseScannedAt || i.warehouseScannedAt < i.warehouseArrivedAt))) fail("中國到倉不等於物流倉掃碼入庫");
}
export async function completeGroup(actor: number, input: MallAdminInputs["completeGroup"]) {
  const data = mallAdminInputs.completeGroup.parse(input);
  return withTransaction(async (tx: Tx) => {
    const { order, group } = await groupLock(tx, data.groupId);
    await assertMallProgressActor(tx, actor, group.warehouseId, group.deliveryMode === "WAREHOUSE" ? ["mall_orders", "warehouse_scan"] : ["mall_orders", "shipments"]);
    if (group.status === "COMPLETED") return groupDTO(tx, group);
    const rows = await tx.select().from(items).where(eq(items.groupId, group.id)).orderBy(asc(items.id)).for("update");
    await assertMallFulfillmentPayment(tx, order, group, false);
    await sortedSkus(tx, rows.map(i => i.skuId));
    const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, group.warehouseId)).for("update");
    if (!warehouse?.isActive) fail("此商品倉庫已停用，請聯絡客服");
    const ids = rows.map(i => i.packageId).filter((id): id is number => id !== null);
    const received = ids.length ? await tx.select().from(packages).where(inArray(packages.id, ids)).orderBy(asc(packages.id)).for("update") : [];
    assertMallGroupCompletionFacts(order, group, rows, received);
    const at = now();
    const [updated] = await tx.update(groups).set({ status: "COMPLETED", completedAt: at, revision: group.revision + 1, updatedAt: at }).where(and(eq(groups.id, group.id), eq(groups.revision, group.revision))).returning();
    if (!updated) fail("REVISION_CONFLICT", "CONFLICT");
    const all = await tx.select().from(groups).where(eq(groups.orderId, order.id));
    await bumpOrder(tx, order.id, all.every(g => g.status === "COMPLETED") ? { status: "COMPLETED", completedAt: at } : {});
    await event(tx, order, actor, "GROUP_COMPLETED", "商城配送批次已完成；不表示來源集運單確認收貨完成。", `complete:${group.id}`, group.id);
    return groupDTO(tx, updated);
  });
}

/** Explicit overseas evidence; normal delivery/warehouse scan never invokes this. */
export async function recordCampaignEvidence(actor:number,input:MallAdminInputs['recordCampaignEvidence']){
 const d=mallAdminInputs.recordCampaignEvidence.parse(input);
 return withTransaction(async (tx:Tx)=>{const order=await orderLock(tx,d.orderId);
  const rows=await tx.select().from(items).where(eq(items.orderId,order.id)).orderBy(asc(items.id)).for("update");
  if(!rows.length)fail("原商城品項缺失");
  for(const i of rows)await assertMallProgressActor(tx,actor,i.warehouseId,["mall_orders"]);
  const hash=createHash('sha256').update(JSON.stringify(d)).digest('hex');
  const [old]=await tx.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId,order.id),eq(mallOrderEvents.dedupeKey,`campaign:${d.operationKey}`)));
  if(old){if(old.actorUserId!==actor||old.metadata?.requestHash!==hash)fail("同key不同證據","CONFLICT");return {state:'CONFIRMED' as const,orderId:order.id,eventId:old.id};}
  if(order.revision!==d.expectedOrderRevision)fail("REVISION_CONFLICT","CONFLICT");
  const at=new Date(d.occurredAt);if(at>now())fail("海外事件時間不可在未來");
  if(d.kind==='OUTBOUND'){
   if(order.status!=='OPEN'||order.paymentStatus!=='APPROVED')fail("原單核款或狀態不一致");
   for(const gId of Array.from(new Set(rows.map(i=>i.groupId)))){const {group}=await groupLock(tx,gId);await assertMallFulfillmentPayment(tx,order,group,false);}
  }
  return mallCampaignOnOriginalTx(tx,true,false,async c=>{if(!c)fail("活動未開放");
   const campaign=c.state.orders.find(v=>v.orderKey===`MALL-${order.id}`);if(!campaign)fail("不是活動原單");
   if(d.kind==='OUTBOUND'){
    if(order.status!=='OPEN'||order.userId!==campaign.ownerId||order.paymentStatus!=='APPROVED')fail("原單核款或本人不一致");
   }
   await event(tx,order,actor,'CAMPAIGN_'+d.kind,d.kind==='OUTBOUND'?'海外出庫證據已人工核對。':'活動業務異常已保存，出庫歷史保留。',`campaign:${d.operationKey}`,null,{requestHash:hash,evidenceReference:d.evidenceReference,occurredAt:at.toISOString(),reason:d.reason});
   const [source]=await tx.select().from(mallOrderEvents).where(and(eq(mallOrderEvents.orderId,order.id),eq(mallOrderEvents.dedupeKey,`campaign:${d.operationKey}`)));
   if(!source)fail("海外事件source未確認");
   await applyMallCampaignFact(tx,c,{orderKey:campaign.orderKey,eventId:`MALL_${d.kind}_${source.id}`,kind:d.kind,occurredAt:at.toISOString(),evidenceReference:d.evidenceReference,reason:d.reason});
   if(order.userId!==null)await appendMallPurchaseAnchor(tx,order.id,order.userId,`MALL_${d.kind}_${source.id}`);
   await bumpOrder(tx,order.id);return {state:'CONFIRMED' as const,orderId:order.id,eventId:source.id};
  });
 });
}
