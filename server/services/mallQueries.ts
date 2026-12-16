import { withWarehouseIcons } from "./warehouseIcons";
import { assertCanSubmitProof } from "../../shared/mall";
import { readProofHistory, projectProofReview } from "./paymentProofHistory";
import { mallOrderWaitingSince } from "./adminPaymentWaiting";
import { and, asc, count, desc, eq, exists, ilike, inArray, sql, SQL } from "drizzle-orm";
import {
  mallProducts as products,
  mallSkus as skus,
  warehouses,
  mallCartItems as cart,
  mallOrders as orders,
  mallOrderItems as items,
  mallFulfillmentGroups as groups,
  mallExtraChargeQuotes as quotes,
  mallPayments as payments,
  mallReturns as returns,
  mallOrderEvents as events,
  mallSettings,
} from "../../drizzle/schema";
import type {
  MallProduct,
  MallSku,
  MallOrder,
  MallOrderItem,
  MallPayment,
  MallFulfillmentGroup,
  MallExtraChargeQuote,
  MallReturn,
} from "../../drizzle/schema";
import type {
  MallAdminProductDTO,
  MallProductDTO,
  MallCartDTO,
  MallOrderDTO,
  MallAdminOrderDTO,
  MallInputs,
  MallAdminInputs,
  MallSettingsDTO,
  BankInfoDTO,
  MallOrderSummaryDTO,
  MallOrderItemDTO,
  MallPaymentDTO,
  MallExtraChargeQuoteDTO,
  MallReturnDTO,
  MallFulfillmentGroupDTO,
} from "../../shared/mall";
import {
  availableSkuQuantity,
  centsToTwd,
  mallInputs,
  multiplyTwd,
  sumTwd,
  toUtcIso,
  twdToCents,
} from "../../shared/mall";
import { publicWarehouse } from "../../shared/warehouse";
import { database, fail, iso, now, settingValue, type Reader } from "./mallCore";
import { readPromotions, skuPricing, productStartingPriceSql, mintPriceConfirmation } from "./mallPricing";
import type { MallPromotionDTO } from "../../shared/mallV397Pricing";
import { mallItemProgressDTO, mallGroupProgressDTO } from "./mallProcurementProgress";
import { cartUnavailableReasons, cartUnavailableCopy } from "../../shared/mallCartGuidance";
import { mallCampaignStage,assertMallCampaignSchema,readMallCampaignState,campaignPriceSnapshot,assertCampaignSplit,creditCheckoutPrice } from "./mallCampaignBridge";
export async function settings(db: Reader): Promise<MallSettingsDTO> {
  const [row] = await db
    .select()
    .from(mallSettings)
    .where(eq(mallSettings.id, 1));
  return row
    ? {
        enabled: row.enabled,
        paymentWindowHours: row.paymentWindowHours,
        notices: row.notices,
        revision: row.revision,
      }
    : { enabled: false, paymentWindowHours: null, notices: [], revision: 1 };
}
export async function requireEnabled(db: Reader) {
  if (!(await settings(db)).enabled)
    fail("商城目前未開放，既有訂單仍可查詢與付款");
}
export function skuDTO(s: MallSku, promotions: readonly MallPromotionDTO[] = [], at: Date = now()) {
  return {
    id: s.id,
    productId: s.productId,
    skuCode: s.skuCode,
    color: s.color,
    size: s.size,
    style: s.style,
    imageUrl: s.imageUrl,
    swatchHex: s.swatchHex ?? null,
    appearanceSummary: s.appearanceSummary ?? null,
    warehousePrice: s.warehousePrice,
    directPrice: s.directPrice,
    saleMode: s.saleMode,
    availableQuantity: availableSkuQuantity(s),
    leadTimeDays: s.leadTimeDays,
    batchKey: s.batchKey,
    isActive: s.isActive,
    ...skuPricing(s, promotions, at),
  };
}
/** Batch the already-authorized catalog/cart product set; never widen the source page. */
async function productDTOs(db: Reader, rows: readonly MallProduct[], admin: boolean, at: Date): Promise<MallAdminProductDTO[]> {
  if (!rows.length) return [];
  const warehouseIds = Array.from(new Set(rows.map(row => row.warehouseId)));
  const warehouseRows = await db.select().from(warehouses).where(inArray(warehouses.id, warehouseIds));
  const warehouseById = new Map((await withWarehouseIcons(db, warehouseRows)).map(w => [w.id, w]));
  for (const row of rows) {
    const w = warehouseById.get(row.warehouseId);
    if (!w || (!admin && (!w.isActive || !row.isActive))) fail("商品倉庫資料無法使用");
  }
  const variants = await db.select().from(skus).where(and(inArray(skus.productId, rows.map(row => row.id)), admin ? undefined : eq(skus.isActive, true))).orderBy(asc(skus.id));
  const promotions = await readPromotions(db, variants.map(s => s.id));
  const campaignState=await readMallCampaignState(db);
  const variantsByProduct = new Map<number, MallSku[]>();
  for (const s of variants) {
    const group = variantsByProduct.get(s.productId) ?? [];
    group.push(s); variantsByProduct.set(s.productId, group);
  }
  return rows.map(row => ({
    id: row.id, name: row.name, description: row.description, youtubeUrl: row.youtubeUrl,
    imageUrls: row.imageUrls, warehouseId: row.warehouseId, warehouse: publicWarehouse(warehouseById.get(row.warehouseId)!),
    isActive: row.isActive, sortOrder: row.sortOrder, revision: row.revision,
    createdAt: toUtcIso(row.createdAt), updatedAt: toUtcIso(row.updatedAt),
    skus: (variantsByProduct.get(row.id) ?? []).map(s => ({ ...skuDTO(s, promotions, at), ...(campaignState?{campaignModes:campaignState.configs.filter(c=>c.status==="OPEN"&&c.skuIds.includes(s.id)&&!!c.endsAt&&!!c.startsAt&&Date.parse(c.startsAt)<=at.getTime()&&at.getTime()<Date.parse(c.endsAt)).map(c=>({campaignId:c.id,revision:c.revision,termsVersion:c.termsVersion,priceMoneyCents:c.priceMoneyCents,endsAt:c.endsAt!}))}:{}), stockOnHand: s.stockOnHand,
      stockReserved: s.stockReserved, preorderLimit: s.preorderLimit, preorderReserved: s.preorderReserved, revision: s.revision })),
  }));
}
export async function productDTO(
  db: Reader,
  row: MallProduct,
  admin = false,
  at: Date = now()
): Promise<MallAdminProductDTO> {
  return (await productDTOs(db, [row], admin, at))[0];
}
export function publicProduct(row: MallAdminProductDTO): MallProductDTO {
  const { revision: _revision, ...product } = row;
  return {
    ...product,
    // The saleMode filter selects products, not variants. Keep the displayed
    // starting price aligned with SQL MIN over every active SKU, even sold out.
    fromWarehousePrice: row.skus
      .filter(s => s.isActive)
      .reduce<string | null>(
        (lowest, s) =>
          lowest === null || twdToCents(s.warehousePricing?.effectivePrice ?? s.warehousePrice) < twdToCents(lowest)
            ? s.warehousePricing?.effectivePrice ?? s.warehousePrice
            : lowest,
        null
      ),
    fromDirectPrice: row.skus.filter(s => s.isActive).reduce<string | null>((lowest, s) => {
      const price = s.directPricing?.effectivePrice ?? s.directPrice;
      return lowest === null || twdToCents(price) < twdToCents(lowest) ? price : lowest;
    }, null),
    skus: row.skus.map(
      ({
        stockOnHand: _a,
        stockReserved: _b,
        preorderLimit: _c,
        preorderReserved: _d,
        revision: _e,
        ...sku
      }) => sku
    ),
  };
}
export async function listProducts(
  input: MallInputs["listProducts"] | MallAdminInputs["products"],
  admin = false
) {
  const db = await database();
  if (!admin) await requireEnabled(db);
  const { page = 1, limit = 20, search } = input ?? {};
  const { isActive } = (input ?? {}) as NonNullable<MallAdminInputs["products"]>;
  const { saleMode, sort = "RECOMMENDED" } = (input ?? {}) as NonNullable<
    MallInputs["listProducts"]
  >;
  const filter = and(
    search ? ilike(products.name, `%${search}%`) : undefined,
    admin
      ? isActive === undefined
        ? undefined
        : eq(products.isActive, isActive)
      : eq(products.isActive, true),
    admin
      ? undefined
      : inArray(
          products.warehouseId,
          db
            .select({ id: warehouses.id })
            .from(warehouses)
            .where(eq(warehouses.isActive, true))
        ),
    !admin && saleMode
      ? exists(
          db
            .select({ id: skus.id })
            .from(skus)
            .where(
              and(
                eq(skus.productId, products.id),
                eq(skus.isActive, true),
                eq(skus.saleMode, saleMode)
              )
            )
        )
      : undefined
  );
  const pricedAt = now();
  const fromWarehousePrice = productStartingPriceSql("WAREHOUSE", pricedAt);
  const fromDirectPrice = productStartingPriceSql("DIRECT_TW", pricedAt);
  let ordering: SQL[] = [asc(products.sortOrder), desc(products.id)];
  if (!admin) {
    switch (sort) {
      case "NEWEST":
        ordering = [desc(products.id)];
        break;
      case "WAREHOUSE_PRICE_ASC":
        ordering = [sql`${fromWarehousePrice} asc nulls last`, desc(products.id)];
        break;
      case "WAREHOUSE_PRICE_DESC":
        ordering = [sql`${fromWarehousePrice} desc nulls last`, desc(products.id)];
        break;
      case "DIRECT_PRICE_ASC":
        ordering = [sql`${fromDirectPrice} asc nulls last`, desc(products.id)];
        break;
      case "DIRECT_PRICE_DESC":
        ordering = [sql`${fromDirectPrice} desc nulls last`, desc(products.id)];
        break;
    }
  }
  const rows = await db
    .select()
    .from(products)
    .where(filter)
    .orderBy(...ordering)
    .limit(limit)
    .offset((page - 1) * limit);
  const [total] = await db
    .select({ count: count() })
    .from(products)
    .where(filter);
  return {
    items: await productDTOs(db, rows, admin, pricedAt),
    total: total.count,
    page,
    limit,
    hasMore: page * limit < total.count,
  };
}
export async function product(id: number, admin = false) {
  const db = await database();
  if (!admin) await requireEnabled(db);
  const [row] = await db
    .select()
    .from(products)
    .where(
      and(eq(products.id, id), admin ? undefined : eq(products.isActive, true))
    );
  if (!row) fail("找不到商品", "NOT_FOUND");
  const [w] = await db
    .select()
    .from(warehouses)
    .where(eq(warehouses.id, row.warehouseId));
  if (!admin && !w?.isActive) fail("商品目前無法購買");
  const result = await productDTO(db, row, admin);
  return result;
}
export async function readCart(
  db: Reader,
  userId: number,
  input?: MallInputs["cart"]
): Promise<MallCartDTO> {
  const scope = mallInputs.cart.parse(input);
  const rows = await db
    .select()
    .from(cart)
    .where(and(eq(cart.userId, userId), scope ? inArray(cart.id, scope.cartItemIds) : undefined))
    .orderBy(asc(cart.id));
  // No partial quote, foreign-owner disclosure, cart mutation or client-side token slicing.
  if (scope && (rows.length !== scope.cartItemIds.length || rows.some(r => r.userId !== userId || !scope.cartItemIds.includes(r.id))))
    fail("找不到購物車項目", "NOT_FOUND");
  const enabled = (await settings(db)).enabled;
  const pricedAt = now();
  const productRows = rows.length ? await db.select().from(products).where(inArray(products.id, Array.from(new Set(rows.map(r => r.productId))))) : [];
  const warehouseRows = productRows.length ? await db.select().from(warehouses).where(inArray(warehouses.id, Array.from(new Set(productRows.map(p => p.warehouseId))))) : [];
  const warehouseById = new Map((await withWarehouseIcons(db, warehouseRows)).map(w => [w.id, w]));
  const dtos = await productDTOs(db, productRows, true, pricedAt);
  const byProduct = new Map(dtos.map(p => [p.id, p]));
  if(scope?.shoppingCreditMoneyCents){if(!await mallCampaignStage(db,true))fail("購物金金融閘門未開放");await assertMallCampaignSchema(db);}
  const activity=scope?.campaign ? await readMallCampaignState(db):null;
  if(scope?.campaign&&!activity)fail("活動商城尚未開放");
  assertCampaignSplit(rows,scope?.campaign);
  if(scope?.shoppingCreditMoneyCents&&rows.length!==1)fail("購物金須分單一件");
  const result = rows.map(row => {
      const fullProduct = byProduct.get(row.productId);
      const sku = fullProduct?.skus.find(s => s.id === row.skuId && s.productId === row.productId);
      if (!fullProduct || !sku) fail("購物車商品資料無法使用");
      const dto = publicProduct(fullProduct);
      const s = dto.skus.find(s => s.id === row.skuId)!;
      const unavailableCodes = cartUnavailableReasons({ enabled, productActive: fullProduct.isActive, skuActive: s.isActive,
        warehouseActive: !!warehouseById.get(fullProduct.warehouseId)?.isActive, quantity: row.quantity, availableQuantity: sku.availableQuantity });
      const available = unavailableCodes.length === 0;
      const ordinary = row.deliveryMode === "WAREHOUSE" ? sku.warehousePricing!.effectivePrice : sku.directPricing!.effectivePrice;
      const campaign=scope?.campaign&&activity?campaignPriceSnapshot(activity,scope.campaign,row.skuId,pricedAt):null;
      const gross=campaign ? centsToTwd(campaign.priceMoneyCents):ordinary;
      const price=creditCheckoutPrice(gross,scope?.shoppingCreditMoneyCents,row.quantity);
      return {
        id: row.id,
        productId: row.productId,
        skuId: row.skuId,
        quantity: row.quantity,
        deliveryMode: row.deliveryMode,
        selected: row.selected,
        product: dto,
        sku: s,
        warehouse: dto.warehouse,
        currentPrice: price,
        ...(campaign||scope?.shoppingCreditMoneyCents?{campaign,grossPrice:gross,shoppingCreditMoneyCents:scope?.shoppingCreditMoneyCents??0}:{}),
        lineTotal: multiplyTwd(price, row.quantity),
        available,
        unavailableCodes,
        unavailableReason: available ? null : unavailableCodes.map(code => cartUnavailableCopy[code]).join(" "),
        updatedAt: toUtcIso(row.updatedAt),
      };
    });
  const selected = result.filter(r => r.selected && r.available);
  const quoteable = selected.length > 0 && (!scope || selected.length === scope.cartItemIds.length);
  return {
    items: result,
    ...(scope?.campaign?{campaign:scope.campaign}:{}),
    ...(scope?.shoppingCreditMoneyCents?{shoppingCreditMoneyCents:scope.shoppingCreditMoneyCents}:{}),
    subtotal: sumTwd(
      selected.map(r => r.lineTotal)
    ),
    currency: "TWD",
    ...(quoteable ? mintPriceConfirmation(userId, selected.map(r => ({ cartItemId: r.id, skuId: r.skuId,
      quantity: r.quantity, deliveryMode: r.deliveryMode, warehousePricing: r.sku.warehousePricing!,
      directPricing: r.sku.directPricing!, campaign:r.campaign, shoppingCreditMoneyCents:r.shoppingCreditMoneyCents })), pricedAt) : { priceConfirmationToken: null, priceConfirmationExpiresAt: null }),
  };
}
export function summary(o: MallOrder): MallOrderSummaryDTO {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    paymentStatus: o.paymentStatus,
    amount: o.amount,
    currency: o.currency,
    expiresAt: iso(o.expiresAt),
    createdAt: toUtcIso(o.createdAt),
    updatedAt: toUtcIso(o.updatedAt),
    invoiceStatus: o.invoiceStatus,
  };
}
export function itemDTO(i: MallOrderItem): MallOrderItemDTO {
  return {
    id: i.id,
    orderId: i.orderId,
    groupId: i.groupId,
    productId: i.productId,
    skuId: i.skuId,
    quantity: i.quantity,
    deliveryMode: i.deliveryMode,
    saleMode: i.saleMode,
    warehouseId: i.warehouseId,
    leadTimeDays: i.leadTimeDays,
    batchKey: i.batchKey,
    unitPrice: i.unitPrice,
    lineTotal: i.lineTotal,
    snapshot: i.snapshot,
    reservationReleasedAt: iso(i.reservationReleasedAt),
    fulfilledAt: iso(i.fulfilledAt),
    receivedBackAt: iso(i.receivedBackAt),
    restockedAt: iso(i.restockedAt),
    packageId: i.packageId,
    trackingNumber: i.trackingNumber ?? null,
    carrier: i.carrier ?? null,
    revision: i.revision,
    progress: i.progressStatus ? mallItemProgressDTO(i) : null,
  };
}
export function paymentDTO(p: MallPayment): MallPaymentDTO {
  return {
    id: p.id,
    orderId: p.orderId,
    groupId: p.groupId,
    quoteId: p.quoteId,
    purpose: p.purpose,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    proofUrl: p.proofUrl,
    bankLastFive: p.bankLastFive,
    note: p.note,
    submittedAt: iso(p.submittedAt),
    reviewedAt: iso(p.reviewedAt),
    reviewReason: null,
    createdAt: toUtcIso(p.createdAt),
    updatedAt: toUtcIso(p.updatedAt),
  };
}
export function quoteDTO(q: MallExtraChargeQuote): MallExtraChargeQuoteDTO {
  return {
    id: q.id,
    orderId: q.orderId,
    groupId: q.groupId,
    revision: q.revision,
    amount: q.amount,
    description: q.description,
    status: q.status,
    acceptedAt: iso(q.acceptedAt),
    createdAt: toUtcIso(q.createdAt),
  };
}
export function returnDTO(r: MallReturn): MallReturnDTO {
  return {
    id: r.id,
    orderId: r.orderId,
    status: r.status,
    reason: r.reason,
    reviewReason: r.reviewReason,
    refundedAmount: r.refundedAmount,
    bankReference: r.bankReference,
    refundedAt: iso(r.refundedAt),
    requestedAt: toUtcIso(r.requestedAt),
    reviewedAt: iso(r.reviewedAt),
    receivedAt: iso(r.receivedAt),
  };
}
export async function groupDTO(
  db: Reader,
  g: MallFulfillmentGroup
): Promise<MallFulfillmentGroupDTO> {
  const rows = await db.select().from(items).where(eq(items.groupId, g.id)).orderBy(asc(items.id));
  const itemRows = rows.map(itemDTO);
  const [warehouseWithIcon] = await withWarehouseIcons(db, [g.warehouseSnapshot]);
  return {
    id: g.id,
    orderId: g.orderId,
    deliveryMode: g.deliveryMode,
    warehouseId: g.warehouseId,
    saleMode: g.saleMode,
    batchKey: g.batchKey,
    warehouseSnapshot: warehouseWithIcon,
    recipientSnapshot: g.recipientSnapshot,
    status: g.status,
    extraChargeStatus: g.extraChargeStatus,
    quoteRevision: g.quoteRevision,
    revision: g.revision,
    progress: mallGroupProgressDTO(rows),
    trackingNumber: g.trackingNumber,
    carrier: g.carrier,
    fulfilledAt: iso(g.fulfilledAt),
    completedAt: iso(g.completedAt),
    items: itemRows,
    quotes: (
      await db
        .select()
        .from(quotes)
        .where(eq(quotes.groupId, g.id))
        .orderBy(asc(quotes.revision))
    ).map(quoteDTO),
  };
}
export async function orderDTO(
  db: Reader,
  o: MallOrder
): Promise<MallAdminOrderDTO> {
  return {
    ...summary(o),
    userId: o.userId,
    revision: o.revision,
    memberSnapshot: o.memberSnapshot,
    recipientSnapshot: o.recipientSnapshot,
    invoiceSnapshot: o.invoiceSnapshot,
    customerNote: o.customerNote,
    paymentWindowHours: o.paymentWindowHours,
    invoiceNumber: o.invoiceNumber,
    groups: await Promise.all(
      (
        await db
          .select()
          .from(groups)
          .where(eq(groups.orderId, o.id))
          .orderBy(asc(groups.id))
      ).map(g => groupDTO(db, g))
    ),
    items: (await db.select().from(items).where(eq(items.orderId, o.id))).map(
      itemDTO
    ),
    payments: await Promise.all((await db.select().from(payments).where(eq(payments.orderId,o.id))).map(async p => {
      const history = await readProofHistory(db,{kind:"MALL_PAYMENT",id:p.id});
      let canSubmit = false;
      try { assertCanSubmitProof({status:o.status,expiresAt:iso(p.purpose === "BASE" ? o.expiresAt : null)},p,new Date()); canSubmit = true; } catch {}
      if(p.purpose === "EXTRA") {
        const [q] = await db.select().from(quotes).where(eq(quotes.id,p.quoteId!));
        const [g] = await db.select().from(groups).where(eq(groups.id,p.groupId!));
        canSubmit = canSubmit && !!q && !!g && q.status === "ACCEPTED" && !!q.acceptedAt && q.revision === g.quoteRevision && q.amount === p.amount;
      }
      if(p.note === 'MALL_ORIGINAL_ONLINE_PAYMENT') canSubmit = false;
      const proofReview=projectProofReview(history,{status:p.status === "APPROVED" ? "approved" : p.status === "REVIEWING" ? "waiting_review" : ["PENDING","REJECTED"].includes(p.status) ? "awaiting_proof" : "unknown",canSubmit,submittedAt:p.submittedAt,reviewedAt:p.reviewedAt});
      return {...paymentDTO(p),proofEventId:proofReview.proofEventId,proofReview,reviewProgress:proofReview,orderRevision:o.revision};
    })),
    // V394 no-refund policy: retain historical return rows in storage, but do
    // not expose them through the mall order API.
    returns: [],
    events: (
      await db
        .select()
        .from(events)
        .where(eq(events.orderId, o.id))
        .orderBy(asc(events.id))
    )
      .filter(e => !["RETURN_REQUEST", "RETURN_REVIEW", "REFUND_RECORDED"].includes(e.type))
      .map(e => ({
      id: e.id,
      orderId: e.orderId,
      type: e.type,
      message: e.message,
      createdAt: toUtcIso(e.createdAt),
      })),
  };
}
export async function order(id: number, userId?: number) {
  const db = await database();
  const [o] = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.id, id),
        userId === undefined ? undefined : eq(orders.userId, userId)
      )
    );
  if (!o) fail("找不到訂單", "NOT_FOUND");
  return orderDTO(db, o);
}
export async function listOrders(
  input: MallAdminInputs["orders"],
  userId?: number
) {
  const db = await database();
  const { page = 1, limit = 20, search, status, paymentStatus, sort } = input ?? {};
  const filter = and(
    userId === undefined ? undefined : eq(orders.userId, userId),
    search ? ilike(orders.orderNo, `%${search}%`) : undefined,
    status ? eq(orders.status, status) : undefined,
    // REVIEWING is the admin work queue for any payment purpose, not just BASE.
    // Correlated EXISTS keeps each order (and the pagination total) unique even
    // when several EXTRA payments on that order await review.
    paymentStatus === "REVIEWING"
      ? exists(
          db
            .select({ id: payments.id })
            .from(payments)
            .where(
              and(
                eq(payments.orderId, orders.id),
                eq(payments.status, "REVIEWING")
              )
            )
        )
      : paymentStatus
        ? eq(orders.paymentStatus, paymentStatus)
        : undefined
  );
  const rows = await db
    .select()
    .from(orders)
    .where(filter)
    .orderBy(...(sort === "waiting_oldest"
      ? [sql`${mallOrderWaitingSince(new Date())} ASC NULLS LAST`, asc(orders.id)]
      : [desc(orders.id)]))
    .limit(limit)
    .offset((page - 1) * limit);
  const [total] = await db
    .select({ count: count() })
    .from(orders)
    .where(filter);
  return {
    items: rows,
    total: total.count,
    page,
    limit,
    hasMore: page * limit < total.count,
  };
}
export function parseBankInfo(value: unknown): BankInfoDTO {
  if (!value || typeof value !== "object") fail("銀行資訊尚未提供，請聯絡客服");
  const v = value as Record<string, unknown>;
  const text = (...keys: string[]) => {
    for (const key of keys)
      if (typeof v[key] === "string" && String(v[key]).trim())
        return String(v[key]).trim();
    return "";
  };
  const bank = {
    bankName: text("bankName"),
    branchName: text("branchName", "branch"),
    accountNumber: text("accountNumber", "account"),
    accountName: text("accountName", "holder"),
    ...(text("bankCode") ? { bankCode: text("bankCode") } : {}),
  };
  if (
    !bank.bankName ||
    !bank.branchName ||
    !bank.accountNumber ||
    !bank.accountName
  )
    fail("銀行資訊尚未提供完整，請聯絡客服");
  return bank;
}
export async function paymentInfo(userId: number, orderId: number) {
  const db = await database();
  const dto = await order(orderId, userId);
  return {
    orderId: dto.id,
    orderNo: dto.orderNo,
    bankInfo: parseBankInfo(await settingValue(db, "bank_info")),
    payments: dto.payments,
    amount: dto.amount,
    currency: dto.currency,
    expiresAt: dto.expiresAt,
  };
}
/** Cashier-only: a missing bank configuration must disable BANK, not all online channels. */
export async function checkoutPaymentInfo(userId: number, orderId: number) {
  const db = await database();
  const dto = await order(orderId, userId);
  let bankInfo: BankInfoDTO | null = null;
  try { bankInfo = parseBankInfo(await settingValue(db, 'bank_info')); } catch { /* Missing bank is explicitly unavailable. */ }
  return { orderId: dto.id, orderNo: dto.orderNo, bankInfo, bankUnavailable: bankInfo === null, payments: dto.payments, amount: dto.amount, currency: dto.currency, expiresAt: dto.expiresAt };
}
