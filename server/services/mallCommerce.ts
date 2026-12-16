import { withWarehouseIcons } from "./warehouseIcons";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  mallProducts as products,
  mallSkus as skus,
  mallCartItems as cart,
  mallOrders as orders,
  mallOrderItems as items,
  mallFulfillmentGroups as groups,
  mallPayments as payments,
  warehouses,
  activityLogs,
  users,
} from "../../drizzle/schema";
import type {
  MallInputs,
  MallAdminInputs,
  MallOrderItemSnapshot,
  MallCheckoutDTO,
} from "../../shared/mall";
import {
  mallInputs,
  mallAdminInputs,
  availableSkuQuantity,
  reserveSkuInventory,
  normalizeMallInvoice,
  fulfillmentGroupKey,
  multiplyTwd,
  sumTwd,
  paymentExpiry,
  skuCombinationKey,
  quantitySchema,
  centsToTwd,
  twdToCents,
} from "../../shared/mall";
import { assertRevision, publicWarehouse } from "../../shared/warehouse";
import {
  withTransaction,
  cartLock,
  checkoutHash,
  fail,
  guard,
  now,
  assertUploadUrls,
  event,
  type Tx,
} from "./mallCore";
import { settings, requireEnabled, productDTO, readCart } from "./mallQueries";
import { readPromotions, skuPricing, assertPriceConfirmation, assertSkuPromotionPrices } from "./mallPricing";
import { insertOrderWithFsNumber } from "./mallOrderNumbers";
import { mallRecipientForDelivery, mallInvoiceBuyerSnapshot, type MallMemberSnapshot } from "../../shared/mallV397Checkout";
import { skuVisualWrite } from "../../shared/mallSkuVisuals";
import { assertExpectedCartLine } from "../../shared/mallCartGuidance";
import { cartOperationIdentity, cartOperationHash, lockCartOperationReceipt, saveCartOperationReceipt } from "./v414CartOperationReceipt";
import { V414NewOperationGuardRejected, V414OperationRejectedBeforeWrite } from "./v414OperationRejection";
import type { MallCartOperationIdentity } from "../../shared/mall";
import type { V414RejectionCode } from "../../shared/v414OperationRejection";
import { mallCampaignOnOriginalTx,campaignPriceSnapshot,assertCampaignSplit,creditCheckoutPrice,reserveMallCampaign,debitMallCampaignCredit } from "./mallCampaignBridge";
function rejectNewCart(identity: MallCartOperationIdentity | null, code: V414RejectionCode, message: string, legacyCode: "BAD_REQUEST" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN" = "BAD_REQUEST"): never {
  if (identity) throw new V414NewOperationGuardRejected(identity, code, message);
  return fail(message, legacyCode);
}
async function cartMutationTransaction<T>(callback: (tx: Tx) => Promise<T>): Promise<T> {
  try { return await withTransaction(callback); }
  catch (error) {
    // db.transaction rejects with the original guard only after rollback. A rollback
    // failure replaces it and is deliberately not converted into zero-write proof.
    if (error instanceof V414NewOperationGuardRejected) throw new V414OperationRejectedBeforeWrite(error);
    throw error;
  }
}
async function lockWarehouses(tx: Tx, ids: number[]) {
  const rows = await tx
    .select()
    .from(warehouses)
    .where(inArray(warehouses.id, Array.from(new Set(ids))))
    .orderBy(asc(warehouses.id))
    .for("update");
  if (rows.length !== new Set(ids).size || rows.some(w => !w.isActive))
    fail("商品倉庫目前無法使用");
  return withWarehouseIcons(tx, rows);
}
async function lockedProductSku(tx: Tx, skuId: number) {
  const [found] = await tx.select().from(skus).where(eq(skus.id, skuId));
  if (!found) fail("找不到商品規格", "NOT_FOUND");
  const [p] = await tx
    .select()
    .from(products)
    .where(eq(products.id, found.productId));
  if (!p) fail("找不到商品", "NOT_FOUND");
  await lockWarehouses(tx, [p.warehouseId]);
  const [product] = await tx
    .select()
    .from(products)
    .where(eq(products.id, p.id))
    .for("update");
  if (product.warehouseId !== p.warehouseId)
    fail("商品已更新，請重試", "CONFLICT");
  const [sku] = await tx
    .select()
    .from(skus)
    .where(eq(skus.id, skuId))
    .for("update");
  if (!product.isActive || !sku?.isActive) fail("商品目前無法購買");
  return { product, sku };
}
export async function saveProduct(
  actor: number,
  input: MallAdminInputs["saveProduct"]
) {
  const data = mallAdminInputs.saveProduct.parse(input);
  return withTransaction(async (tx: Tx) => {
    await assertUploadUrls(tx, [
      ...data.imageUrls,
      ...data.skus.map(s => s.imageUrl),
    ]);
    const [existing] = data.id
      ? await tx.select().from(products).where(eq(products.id, data.id))
      : [];
    if (data.id && !existing) fail("找不到商品", "NOT_FOUND");
    await lockWarehouses(tx, [
      data.warehouseId,
      ...(existing ? [existing.warehouseId] : []),
    ]);
    const [locked] = existing
      ? await tx
          .select()
          .from(products)
          .where(eq(products.id, existing.id))
          .for("update")
      : [];
    if (locked) {
      guard(() => assertRevision(locked.revision, data.expectedRevision!));
      if (locked.warehouseId !== existing!.warehouseId)
        fail("商品已更新，請重新讀取", "CONFLICT");
    }
    // Inventory actions bump SKU revisions independently of the product. Lock all
    // existing variants in ID order and validate the entire form before any write.
    const old = locked
      ? await tx
          .select()
          .from(skus)
          .where(eq(skus.productId, locked.id))
          .orderBy(asc(skus.id))
          .for("update")
      : [];
    const promotionRows = await readPromotions(tx, old.map(s => s.id), tx);
    for (const sku of data.skus) {
      if (sku.id === undefined) continue;
      const row = old.find(s => s.id === sku.id);
      if (!row) fail("規格不屬於此商品", "FORBIDDEN");
      guard(() => skuVisualWrite(sku, row));
      if (
        sku.expectedRevision === undefined ||
        row.revision !== sku.expectedRevision
      )
        fail("商品規格或庫存已更新，請重新讀取後再儲存", "CONFLICT");
      assertSkuPromotionPrices({ id: row.id, warehousePrice: sku.warehousePrice, directPrice: sku.directPrice }, promotionRows);
    }
    for (const row of old) {
      const changed = data.skus.find(s => s.id === row.id);
      if (
        changed &&
        (changed.stockOnHand < row.stockReserved ||
          (changed.preorderLimit ?? 0) < row.preorderReserved ||
          (changed.saleMode !== row.saleMode &&
            (row.stockReserved > 0 || row.preorderReserved > 0)))
      )
        fail("規格庫存或預購上限不得低於預留數量");
    }
    const fields = {
      name: data.name,
      description: data.description,
      ...(data.youtubeUrl !== undefined ? { youtubeUrl: data.youtubeUrl } : {}),
      imageUrls: data.imageUrls,
      warehouseId: data.warehouseId,
      isActive: data.isActive,
      sortOrder: data.sortOrder,
      updatedAt: now(),
    };
    const [product] = locked
      ? await tx
          .update(products)
          .set({ ...fields, revision: locked.revision + 1 })
          .where(eq(products.id, locked.id))
          .returning()
      : await tx.insert(products).values(fields).returning();
    // Changing allocation type while a reservation exists would corrupt later release/dispatch.
    for (const row of old) {
      const changed = data.skus.find(s => s.id === row.id);
      if (!changed) {
        const [used] = await tx
          .select({ id: items.id })
          .from(items)
          .where(eq(items.skuId, row.id))
          .limit(1);
        const [inCart] = await tx
          .select({ id: cart.id })
          .from(cart)
          .where(eq(cart.skuId, row.id))
          .limit(1);
        if (used || inCart || row.stockReserved || row.preorderReserved)
          fail("已使用的規格不可刪除，請改為停用");
        await tx.delete(skus).where(eq(skus.id, row.id));
      }
    }
    // Combination swaps are safely rejected by unique constraints; no transient alias data.
    for (const sku of data.skus) {
      const { id, expectedRevision: _expectedRevision, ...values } = sku;
      const fields = {
        ...values,
        imageUrl: values.imageUrl ?? null,
        ...guard(() => skuVisualWrite(sku, old.find(s => s.id === id))),
        combinationKey: skuCombinationKey(sku),
        productId: product.id,
        updatedAt: now(),
      };
      if (id)
        await tx
          .update(skus)
          .set({
            ...fields,
            revision: old.find(s => s.id === id)!.revision + 1,
          })
          .where(and(eq(skus.id, id), eq(skus.productId, product.id)));
      else await tx.insert(skus).values(fields);
    }
    await tx.insert(activityLogs).values({
      action: "MALL_PRODUCT_SAVE",
      targetId: String(product.id),
      details: "商品資料已儲存",
      userId: actor,
      userEmail: "",
    });
    return productDTO(tx, product, true);
  });
}
export async function setProductActive(
  actor: number,
  input: MallAdminInputs["setProductActive"]
) {
  const data = mallAdminInputs.setProductActive.parse(input);
  return withTransaction(async (tx: Tx) => {
    const [found] = await tx
      .select()
      .from(products)
      .where(eq(products.id, data.id));
    if (!found) fail("找不到商品", "NOT_FOUND");
    if (data.isActive) await lockWarehouses(tx, [found.warehouseId]);
    const [p] = await tx
      .select()
      .from(products)
      .where(eq(products.id, data.id))
      .for("update");
    guard(() => assertRevision(p.revision, data.expectedRevision));
    const active = await tx
      .select()
      .from(skus)
      .where(and(eq(skus.productId, p.id), eq(skus.isActive, true)));
    if (data.isActive && (!p.imageUrls.length || !active.length))
      fail("上架須有圖片與可售規格");
    const [updated] = await tx
      .update(products)
      .set({
        isActive: data.isActive,
        revision: p.revision + 1,
        updatedAt: now(),
      })
      .where(eq(products.id, p.id))
      .returning();
    await tx.insert(activityLogs).values({
      action: "MALL_PRODUCT_ACTIVE",
      targetId: String(p.id),
      details: data.isActive ? "上架" : "下架",
      userId: actor,
      userEmail: "",
    });
    return productDTO(tx, updated, true);
  });
}
export async function addCart(userId: number, input: MallInputs["addCart"]) {
  const data = mallInputs.addCart.parse(input);
  return cartMutationTransaction(async (tx: Tx) => {
    await cartLock(tx, userId);
    const identity = data.operationKey ? cartOperationIdentity(userId, "mall_cart_add", data.skuId, data.operationKey) : null;
    const hash = identity ? cartOperationHash(identity, data) : null;
    const prior = identity ? await lockCartOperationReceipt(tx, identity, hash!) : null;
    if (prior) return { ...await readCart(tx, userId), operation: prior };
    await requireEnabled(tx);
    const { product, sku } = await lockedProductSku(tx, data.skuId);
    const [line] = await tx
      .select()
      .from(cart)
      .where(
        and(
          eq(cart.userId, userId),
          eq(cart.skuId, sku.id),
          eq(cart.deliveryMode, data.deliveryMode)
        )
      )
      .for("update");
    const quantity = guard(() =>
      quantitySchema.parse((line?.quantity ?? 0) + data.quantity)
    );
    if (quantity > availableSkuQuantity(sku)) rejectNewCart(identity, "ITEM_UNAVAILABLE", "可售數量不足");
    let resultId = line?.id;
    if (line)
      await tx
        .update(cart)
        .set({ quantity, updatedAt: now() })
        .where(eq(cart.id, line.id));
    else {
      const [inserted] = await tx.insert(cart).values({
        userId,
        skuId: sku.id,
        productId: product.id,
        quantity,
        deliveryMode: data.deliveryMode,
      }).returning({ id: cart.id });
      resultId = inserted?.id;
    }
    if (!resultId) throw new Error("Missing cart mutation result");
    const operation = identity ? await saveCartOperationReceipt(tx, identity, hash!, [resultId]) : undefined;
    const currentCart = await readCart(tx, userId);
    return { ...currentCart, ...(operation ? { operation } : {}) };
  });
}
export async function updateCart(
  userId: number,
  input: MallInputs["updateCart"]
) {
  const data = mallInputs.updateCart.parse(input);
  return cartMutationTransaction(async (tx: Tx) => {
    await cartLock(tx, userId);
    const identity = data.operationKey ? cartOperationIdentity(userId, "mall_cart_update", data.id, data.operationKey) : null;
    const hash = identity ? cartOperationHash(identity, data) : null;
    const prior = identity ? await lockCartOperationReceipt(tx, identity, hash!) : null;
    if (prior) return { ...await readCart(tx, userId), operation: prior };
    const [line] = await tx
      .select()
      .from(cart)
      .where(and(eq(cart.id, data.id), eq(cart.userId, userId)))
      .for("update");
    if (!line) rejectNewCart(identity, "CART_CHANGED", "找不到購物車項目", "NOT_FOUND");
    try { assertExpectedCartLine(line, data.expectedLine); }
    catch { rejectNewCart(identity, "CART_CHANGED", "購物車已更新，請重新讀取並確認後再修改", "CONFLICT"); }
    if (data.skuId !== undefined || data.quantity !== undefined || data.deliveryMode !== undefined) {
      await requireEnabled(tx);
      // Check ownership before locking the target: a replacement cannot cross product/warehouse.
      const targetId = data.skuId ?? line.skuId;
      const [target] = await tx.select().from(skus).where(eq(skus.id, targetId));
      if (!target || target.productId !== line.productId) fail("請選擇此商品的有效規格", "BAD_REQUEST");
      const { product, sku } = await lockedProductSku(tx, targetId);
      if (product.id !== line.productId || sku.productId !== line.productId) fail("商品資料已更新，請重新讀取", "CONFLICT");
      const quantity = guard(() => quantitySchema.parse(data.quantity ?? line.quantity));
      if (quantity > availableSkuQuantity(sku)) fail("可售數量不足，請確認最新數量後調整");
      const deliveryMode = data.deliveryMode ?? line.deliveryMode;
      const [duplicate] = await tx
        .select()
        .from(cart)
        .where(
          and(
            eq(cart.userId, userId),
            eq(cart.skuId, sku.id),
            eq(cart.deliveryMode, deliveryMode)
          )
        );
      if (duplicate && duplicate.id !== line.id)
        fail("此配送方式已有相同規格，請先查看並調整既有品項", "CONFLICT");
      await tx
        .update(cart)
        .set({
          skuId: sku.id,
          quantity,
          deliveryMode,
          selected: data.selected ?? line.selected,
          updatedAt: now(),
        })
        .where(eq(cart.id, line.id));
    } else
      await tx
        .update(cart)
        .set({ selected: data.selected, updatedAt: now() })
        .where(eq(cart.id, line.id));
    const operation = identity ? await saveCartOperationReceipt(tx, identity, hash!, [line.id]) : undefined;
    const currentCart = await readCart(tx, userId);
    return { ...currentCart, ...(operation ? { operation } : {}) };
  });
}
export async function removeCart(
  userId: number,
  input: MallInputs["removeCart"]
) {
  const data = mallInputs.removeCart.parse(input);
  return cartMutationTransaction(async (tx: Tx) => {
    await cartLock(tx, userId);
    const identity = data.operationKey ? cartOperationIdentity(userId, "mall_cart_remove", data.ids[0], data.operationKey) : null;
    const hash = identity ? cartOperationHash(identity, data) : null;
    const prior = identity ? await lockCartOperationReceipt(tx, identity, hash!) : null;
    if (prior) return { ...await readCart(tx, userId), operation: prior };
    const rows = await tx
      .select()
      .from(cart)
      .where(and(eq(cart.userId, userId), inArray(cart.id, data.ids)))
      .for("update");
    if (rows.length !== data.ids.length) rejectNewCart(identity, "CART_CHANGED", "找不到購物車項目", "NOT_FOUND");
    await tx
      .delete(cart)
      .where(and(eq(cart.userId, userId), inArray(cart.id, data.ids)));
    const operation = identity ? await saveCartOperationReceipt(tx, identity, hash!, rows.map(row => row.id)) : undefined;
    const currentCart = await readCart(tx, userId);
    return { ...currentCart, ...(operation ? { operation } : {}) };
  });
}
export async function checkout(
  userId: number,
  input: MallInputs["checkout"]
): Promise<MallCheckoutDTO> {
  const data = mallInputs.checkout.parse(input);
  const normalizedInvoice = guard(() => normalizeMallInvoice(data.invoice));
  const legacyHash = checkoutHash({ ...data, recipient: data.recipient ?? null, invoice: normalizedInvoice });
  const specialHash=data.campaign||data.shoppingCreditMoneyCents ? createHash("sha256").update(JSON.stringify([legacyHash,data.campaign??null,data.shoppingCreditMoneyCents??0])).digest("hex"):legacyHash;
  const hash = data.priceConfirmation ? createHash("sha256").update(JSON.stringify([specialHash, data.priceConfirmation])).digest("hex") : specialHash;
  return withTransaction(async (tx: Tx) => {
    await cartLock(tx, userId);
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`mall-checkout:${userId}:${data.idempotencyKey}`}, 0))`
    );
    const [existing] = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.userId, userId),
          eq(orders.idempotencyKey, data.idempotencyKey)
        )
      )
      .for("update");
    if (existing) {
      if (existing.requestHash !== hash)
        fail("相同結帳識別已用於不同內容", "CONFLICT");
      return {
        orderId: existing.id,
        orderNo: existing.orderNo,
        amount: existing.amount,
        currency: existing.currency,
      };
    }
    await requireEnabled(tx);
    const config = await settings(tx);
    const lines = await tx
      .select()
      .from(cart)
      .where(and(eq(cart.userId, userId), inArray(cart.id, data.cartItemIds)))
      .orderBy(asc(cart.id))
      .for("update");
    if (
      lines.length !== data.cartItemIds.length ||
      lines.some(l => !l.selected)
    )
      fail("請重新確認已勾選的購物車項目");
    const discovered = await tx
      .select()
      .from(products)
      .where(
        inArray(
          products.id,
          lines.map(l => l.productId)
        )
      );
    const lockedWarehouses = await lockWarehouses(
      tx,
      discovered.map(p => p.warehouseId)
    );
    const lockedProducts = await tx
      .select()
      .from(products)
      .where(
        inArray(
          products.id,
          lines.map(l => l.productId)
        )
      )
      .orderBy(asc(products.id))
      .for("update");
    if (
      lockedProducts.some(
        p => !lockedWarehouses.some(w => w.id === p.warehouseId)
      )
    )
      fail("商品倉庫已更新，請重試", "CONFLICT");
    const lockedSkus = await tx
      .select()
      .from(skus)
      .where(
        inArray(
          skus.id,
          lines.map(l => l.skuId)
        )
      )
      .orderBy(asc(skus.id))
      .for("update");
    const promotions = await readPromotions(tx, lockedSkus.map(s => s.id), tx);
    const created = now();
    const [member] = await tx.select({ id: users.id, memberNo: users.memberNo, name: users.name, isActive: users.isActive })
      .from(users).where(eq(users.id, userId)).for("share");
    if (!member?.isActive) fail("帳號目前無法購買", "FORBIDDEN");
    const memberSnapshot: MallMemberSnapshot = { userId: member.id, memberNo: member.memberNo,
      name: member.name?.trim() || null, capturedAt: created.toISOString() };
    const invoice = guard(() => mallInvoiceBuyerSnapshot(normalizedInvoice, memberSnapshot, data.invoice.buyerName));
    const orderRecipient = lines.some(l => l.deliveryMode === "DIRECT_TW")
      ? guard(() => mallRecipientForDelivery("DIRECT_TW", data.recipient)) : null;
    assertCampaignSplit(lines,data.campaign);
    if(data.shoppingCreditMoneyCents&&(lines.length!==1||lines[0].quantity!==1))fail("購物金須分單一件");
    return mallCampaignOnOriginalTx(tx,!!data.campaign||!!data.shoppingCreditMoneyCents,!!data.shoppingCreditMoneyCents,async campaignTx=>{
    const prepared = lines.map(line => {
      const p = lockedProducts.find(p => p.id === line.productId),
        s = lockedSkus.find(s => s.id === line.skuId);
      if (!p?.isActive || !s?.isActive || s.productId !== p.id)
        fail("商品目前無法購買");
      const warehouse = lockedWarehouses.find(w => w.id === p.warehouseId)!;
      const pricing = skuPricing(s, promotions, created);
      const chosenPricing = line.deliveryMode === "WAREHOUSE" ? pricing.warehousePricing : pricing.directPricing;
      const campaign=data.campaign&&campaignTx?campaignPriceSnapshot(campaignTx.state,data.campaign,s.id,created):null;
      const grossPrice=campaign?centsToTwd(campaign.priceMoneyCents):chosenPricing.effectivePrice;
      const price=creditCheckoutPrice(grossPrice,data.shoppingCreditMoneyCents,line.quantity);
      return {
        line,
        p,
        s,
        warehouse,
        price, campaign,grossPrice,shoppingCreditMoneyCents:data.shoppingCreditMoneyCents??0,
        ...pricing,
        chosenPricing,
        recipient: guard(() => mallRecipientForDelivery(line.deliveryMode, orderRecipient)),
        lineTotal: multiplyTwd(price, line.quantity),
      };
    });
    // Verify the signed member/cart/quantity/delivery/dual-price/revision digest BEFORE any reservation/order/counter write.
    const pricingTokenHash = assertPriceConfirmation(userId, prepared.map(r => ({ cartItemId: r.line.id,
      skuId: r.s.id, quantity: r.line.quantity, deliveryMode: r.line.deliveryMode,
      warehousePricing: r.warehousePricing, directPricing: r.directPricing,campaign:r.campaign,shoppingCreditMoneyCents:r.shoppingCreditMoneyCents })), data.priceConfirmation?.token, created);
    // Aggregate both delivery lines before saving a SKU once, preventing under-reservation.
    for (const sku of lockedSkus) {
      let inventory = {
        stockOnHand: sku.stockOnHand,
        stockReserved: sku.stockReserved,
        preorderLimit: sku.preorderLimit,
        preorderReserved: sku.preorderReserved,
      };
      for (const line of prepared.filter(r => r.s.id === sku.id))
        inventory = guard(() =>
          reserveSkuInventory(inventory, sku.saleMode, line.line.quantity)
        );
      await tx
        .update(skus)
        .set({ ...inventory, revision: sku.revision + 1, updatedAt: now() })
        .where(eq(skus.id, sku.id));
    }
    const amount = sumTwd(prepared.map(r => r.lineTotal));
    const [order] = await insertOrderWithFsNumber(tx, created, async orderNo => tx
      .insert(orders)
      .values({
        userId,
        idempotencyKey: data.idempotencyKey,
        requestHash: hash,
        orderNo,
        amount,
        recipientSnapshot: orderRecipient,
        memberSnapshot,
        pricingConfirmedAt: pricingTokenHash ? created : null,
        pricingTokenHash,
        invoiceSnapshot: invoice,
        customerNote: data.customerNote ?? null,
        paymentWindowHours: config.paymentWindowHours,
        expiresAt: paymentExpiry(created, config.paymentWindowHours),
        createdAt: created,
        updatedAt: created,
      })
      .returning());
    if(campaignTx&&prepared[0].campaign)await reserveMallCampaign(tx,campaignTx,{id:order.id,userId,createdAt:created},{skuId:prepared[0].s.id,quantity:prepared[0].line.quantity,deliveryMode:prepared[0].line.deliveryMode},prepared[0].campaign);
    if(campaignTx&&data.shoppingCreditMoneyCents)await debitMallCampaignCredit(tx,campaignTx,userId,order.id,data.shoppingCreditMoneyCents,data.idempotencyKey,created);
    const grouped = new Map<string, number>();
    for (const r of prepared) {
      const key = fulfillmentGroupKey({
        deliveryMode: r.line.deliveryMode,
        warehouseId: r.warehouse.id,
        saleMode: r.s.saleMode,
        batchKey: r.s.batchKey,
        leadTimeDays: r.s.leadTimeDays,
      });
      let groupId = grouped.get(key);
      if (!groupId) {
        const [g] = await tx
          .insert(groups)
          .values({
            orderId: order.id,
            deliveryMode: r.line.deliveryMode,
            warehouseId: r.warehouse.id,
            saleMode: r.s.saleMode,
            batchKey: r.s.batchKey,
            leadTimeDays: r.s.leadTimeDays,
            warehouseSnapshot: publicWarehouse(r.warehouse),
            recipientSnapshot: r.recipient,
            extraChargeStatus:
              r.line.deliveryMode === "DIRECT_TW"
                ? "UNCONFIRMED"
                : "NOT_REQUIRED",
          })
          .returning();
        groupId = g.id;
        grouped.set(key, g.id);
      }
      const snapshot: MallOrderItemSnapshot = {
        ...(r.campaign||r.shoppingCreditMoneyCents?{campaign:r.campaign,grossUnitPrice:r.grossPrice,shoppingCreditMoneyCents:r.shoppingCreditMoneyCents}:{}),
        productName: r.p.name,
        skuCode: r.s.skuCode,
        color: r.s.color,
        size: r.s.size,
        style: r.s.style,
        imageUrl: r.s.imageUrl ?? r.p.imageUrls[0] ?? null,
        warehousePrice: r.s.warehousePrice,
        directPrice: r.s.directPrice,
        unitPrice: r.price,
        currency: "TWD",
        warehouse: publicWarehouse(r.warehouse),
        recipient: r.recipient,
        member: memberSnapshot,
        warehousePricing: r.warehousePricing,
        directPricing: r.directPricing,
        pricing: r.chosenPricing,
        invoice,
      };
      await tx.insert(items).values({
        orderId: order.id,
        groupId,
        productId: r.p.id,
        skuId: r.s.id,
        quantity: r.line.quantity,
        deliveryMode: r.line.deliveryMode,
        saleMode: r.s.saleMode,
        warehouseId: r.warehouse.id,
        leadTimeDays: r.s.leadTimeDays,
        batchKey: r.s.batchKey,
        unitPrice: r.price,
        lineTotal: r.lineTotal,
        snapshot,
        progressStatus: "ORDERED",
        orderedAt: created,
      });
    }
    await tx
      .insert(payments)
      .values({ orderId: order.id, userId, purpose: "BASE", amount });
    await tx
      .delete(cart)
      .where(and(eq(cart.userId, userId), inArray(cart.id, data.cartItemIds)));
    await event(
      tx,
      order,
      userId,
      "CHECKOUT",
      "商城訂單已成立，請依訂單金額完成轉帳。",
      "checkout"
    );
    return {
      orderId: order.id,
      orderNo: order.orderNo,
      amount: order.amount,
      currency: order.currency,
    };
    });
  });
}
