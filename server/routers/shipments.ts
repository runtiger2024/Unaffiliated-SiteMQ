import { readShipmentCancellationDisplays } from "../services/shipmentCancellationDisplay";
import { readShipmentAdditionalServiceDisplays, assertLockedAdditionalServiceSnapshots } from '../services/shipmentAdditionalServices';
import { isShippablePackageStatus } from "../../shared/packageStatus";
import { z } from "zod";
import { pointsPreviewSchema, pointsSaveSchema, pointsReadbackSchema } from "../../shared/shipmentPoints";
import { previewShipmentPoints, saveShipmentPoints, readShipmentPoints, readAvailablePoints, readPointsSettings, agentRewardPointsPreviewSchema, agentRewardPointsSaveSchema, agentRewardPointsReadbackSchema, previewShipmentAgentRewardPoints, saveShipmentAgentRewardPoints, readShipmentAgentRewardPoints } from "../services/shipmentPoints";
import { makeShipmentRewardSplit } from "../services/agentRewardBusinessBridge";
import { billingSelectionState } from "../../shared/billingModeConflict";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  createShipment, getShipmentById, listShipmentsByUser, updateShipment,
  getShipmentPackages, updatePackage, listRecipientsByUser,
  getPackagesByIds, getUserById, getOrCreateWallet,
  atomicDeductBalance, atomicDeductPoints, atomicAddBalance, atomicAddPoints,
  createTransaction, getSettingByKey, getMemberLevelByCode, createNotification,
  createPayment, getPaymentByShipmentId, listServiceItems,
  getAdminUsersWithLine, withTransaction, reserveNextShipmentNumber,
  createShipmentBoxes, listShipmentBoxes, listShipmentStatusEvents,
} from "../db";
import { sendLinePush, writePushLog, getSiteUrl } from "../linePush";
import { createPaymentOrder } from "../services/ecpay";
import { createNewebpayOrder } from "../services/newebpay";
import { logger } from "../utils/logger";
import { DEFAULT_RATE_CONFIG, calculateSeaOrderSurcharges, normalizeRateConfig, readMembershipFreightPricing, applyMembershipFreightPricing, membershipPricingCents, makeCheckoutBenefitBasis, type MembershipFreightPricing } from "../services/pricing";
import { getClientPaymentFeatureFlags } from "../services/clientFeatureFlags";
import { CompanyInvoiceValidationError, normalizeCompanyInvoiceDetails } from "../services/companyInvoice";
import { buildShipmentBoxManifest } from "../services/shipmentNumber";
import { buildCustomerShipmentTimeline, cancellationBlockReason, SHIPMENT_STATUS_LABELS, SHIPMENT_STATUS_MESSAGES } from "../services/shipmentLifecycle";
import { getWarehouseById, lockShipmentWarehousePackages, sameShipmentWarehouse, type WarehouseDb } from "../services/warehouses";
import { publicWarehouse, warehouseIdSchema } from "../../shared/warehouse";
import { payments as paymentTable, packages as packageTable, shipments as shipmentTable, shipmentBoxes as shipmentBoxTable, shipmentStatusEvents as shipmentEventTable } from "../../drizzle/schema";
import { eq, and, count } from "drizzle-orm";
import { database } from "../services/mallCore";
import { shipmentListQuerySchema, shipmentListOrderBy } from "../services/shipmentListQuery";
import { readShipmentFreshness } from "../services/shipmentFreshness";
import { customerShipmentEvent, shipmentCustomerGuidance } from "../../shared/shipmentCustomerGuidance";
import { paymentProofReceipt } from "../services/paymentProofReceipt";
import { publicShipmentRow } from "../services/publicShipmentProjection";
import { readCashFundingProjection } from "../services/cashFundingProjection";
import { v402CentralAddressFields, resolveV402CentralDelivery, readV402CentralDeliveryOptions } from "../services/v402CentralDelivery";
import { shipmentCreateRequestHash, readShipmentCreateReplay, lockShipmentCreateReplay, shipmentCreateReplayResult } from "../services/v402ShipmentCreateReceipt";

import { confirmShipmentComplete, getShipmentCompletion } from "../services/shipmentCompletion";
import { shipmentCompletionInputSchema } from "../../shared/shipmentCompletion";

import {
  createSeaSettlementContext, pendingSeaSettlement, assertSeaSettlementReady,
  assertSeaSourcesUnchanged, SEA_PACKING_REQUIRED_NOTICE,
} from "../services/seaExpressSettlement";
import { submitSeaExpressProof, assertLegacyShipmentRetryAllowed } from "../services/seaExpressShipmentFinancial";

import { proofKeySchema, proofConditions } from "../../shared/paymentProof";
import { writeShipmentProof, shipmentProofReview } from "../services/shipmentPaymentProof";
import { originalInspectionSelection, originalInspectionSnapshot, appendOriginalInspectionService, saveOriginalInspection } from "../services/completeStageInspection";
import { originalRemoteSnapshot } from "../services/completeStageRemote";
import { buildTransportProtectionSnapshot, protectionFeeLabel } from "../../shared/transportProtectionService";
import { transportProtectionConfigSchema } from "../../shared/transportProtectionSchemas";
import { memberShipmentServiceItems, readProtectionServiceContext, resolveShipmentAdditionalServices, cleanShipmentAdditionalServices, assertLockedProtectionSelection, assertExpectedProtectionConfig, type ShipmentAdditionalService } from "../services/transportProtectionService";
import { shipmentCheckoutOptions, shipmentCheckoutReceipt, shipmentCheckout, shipmentItemQuote, shipmentItemConfirm, shipmentItemReceipt } from "../services/shipmentCashier";
import { readShipmentCouponInventory } from "./shipmentCouponInventoryApp";
import { getShipmentCancellation, submitShipmentCancellation } from "../services/shipmentCancellationReview";
// Generate unique trade number for ECPay
function generateTradeNo() {
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `SHP${dateStr}${rand}`;
}

// ─── Default rates (fallback) ───
const DEFAULT_RATES = DEFAULT_RATE_CONFIG;

function parseSetting(val: any, fallback: any) {
  if (!val) return fallback;
  if (typeof val === "string") { try { return JSON.parse(val); } catch { return fallback; } }
  return val;
}

function getCategoryRate(rates: any, typeInput: string) {
  if (!rates?.categories) return DEFAULT_RATES.categories.general;
  const key = (typeInput || "general").trim();
  return rates.categories[key] || rates.categories["general"] || DEFAULT_RATES.categories.general;
}

/** 歷史包裹可能為 JSON 字串；新版則為受控儲存服務的 URL 陣列。 */
function packageHasCustomsEvidence(pkg: any) {
  let images = pkg?.productImages;
  if (typeof images === "string") { try { images = JSON.parse(images); } catch { images = []; } }
  const hasImage = Array.isArray(images) && images.some((image) => typeof image === "string" && image.trim().length > 0);
  const hasLink = typeof pkg?.productUrl === "string" && pkg.productUrl.trim().length > 0;
  return hasImage || hasLink;
}

function assertPackagesHaveCustomsEvidence(pkgs: any[]) {
  if (pkgs.some((pkg) => !packageHasCustomsEvidence(pkg))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "部分包裹尚未提供商品照片或商品連結，請先在包裹詳情補交資料，讓客服完成報關與計價確認後再建立集運單" });
  }
}

/**
 * Core cost calculation from packages' arrivedBoxesJson.
 * Mirrors the original shipmentHelpers.calculateShipmentDetails logic.
 */
export function calculateShipmentCost(
  pkgs: any[],
  rates: any,
  deliveryRate: number,
  discountRate: number,
  deliveryLocationName?: string,
  additionalServiceItems?: ShipmentAdditionalService[],
  membershipPricing?: MembershipFreightPricing,
) {
  const normalizedRates = normalizeRateConfig(rates || DEFAULT_RATES);
  if (billingSelectionState(pkgs, normalizedRates) === "unavailable") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "計費分類尚未確認，請重新讀取包裹與分類資料後再試。" });
  const seaContext = createSeaSettlementContext(pkgs, normalizedRates, deliveryRate, discountRate, deliveryLocationName, additionalServiceItems);
  if (seaContext) { if(membershipPricing) seaContext.membershipPricing=membershipPricing; return pendingSeaSettlement(seaContext); }
  const CONSTANTS = normalizedRates.constants;
  let totalRawBaseCost = 0;
  let basicFreightKnown = true;
  let totalActualWeight = 0;
  let totalVolumetricCai = 0;
  const measurements: Array<{ length: number; width: number; height: number; weight: number }> = [];

  const breakdown: any = {
    reportTitle: "費用明細",
    packages: [] as any[],
    subtotal: 0,
    minChargeDiff: 0,
    surcharges: [] as any[],
    finalTotal: 0,
  };

  for (const pkg of pkgs) {
    let boxes = pkg.arrivedBoxesJson || [];
    if (typeof boxes === "string") { try { boxes = JSON.parse(boxes); } catch { boxes = []; } }
    if (!Array.isArray(boxes) || boxes.length === 0) {
      basicFreightKnown = false;
      // Legacy fallback: use totalCalculatedFee if no box data
      const legacyFee = Number(pkg.totalCalculatedFee) || 0;
      totalRawBaseCost += legacyFee;
      totalActualWeight += parseFloat(pkg.weight) || 0;
      measurements.push({ length: 0, width: 0, height: 0, weight: parseFloat(pkg.weight) || 0 });
      const pkgCbm = parseFloat(pkg.cbm) || 0;
      totalVolumetricCai += Math.round(pkgCbm * (CONSTANTS.CBM_TO_CAI_FACTOR || 35.3));
      breakdown.packages.push({
        packageId: pkg.id,
        trackingNumber: pkg.trackingNumber,
        productName: pkg.productName,
        sourceBoxNumber: 1,
        note: "無測量數據",
        finalFee: legacyFee,
        weight: `${pkg.weight || 0} kg`,
      });
      continue;
    }

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const l = parseFloat(box.length) || 0;
      const w = parseFloat(box.width) || 0;
      const h = parseFloat(box.height) || 0;
      const weight = parseFloat(box.weight) || 0;
      const roundedWeight = Math.ceil(weight * 10) / 10;
      const rateInfo = getCategoryRate(normalizedRates, box.type);
      const typeName = rateInfo.name || box.type || "一般";

      totalActualWeight += weight;
      const boxNotes: string[] = [];
      measurements.push({ length: l, width: w, height: h, weight });

      if (weight >= CONSTANTS.OVERWEIGHT_LIMIT) {
        boxNotes.push("超重");
      }
      const oversizedThreshold = CONSTANTS.OVERSIZED_TIERS[0]?.threshold ?? Number.POSITIVE_INFINITY;
      if (l >= oversizedThreshold || w >= oversizedThreshold || h >= oversizedThreshold) {
        boxNotes.push("超長");
      }

      if (!(l > 0 && w > 0 && h > 0)) basicFreightKnown = false;
      if (l > 0 && w > 0 && h > 0) {
        const cai = Math.ceil((l * w * h) / (CONSTANTS.VOLUME_DIVISOR || 28317));
        totalVolumetricCai += cai;
        const volFee = cai * (rateInfo.volumeRate || 0);
        const wtFee = roundedWeight * (rateInfo.weightRate || 0);
        const finalBoxFee = Math.max(volFee, wtFee);
        const isVolWin = volFee >= wtFee;
        totalRawBaseCost += finalBoxFee;

        breakdown.packages.push({
          packageId: pkg.id,
          trackingNumber: pkg.trackingNumber,
          productName: pkg.productName,
          boxIndex: i + 1,
          sourceBoxNumber: Math.max(1, Math.floor(Number(box.boxNumber ?? box.boxNo ?? i + 1) || i + 1)),
          type: typeName,
          categoryWeightRate: rateInfo.weightRate,
          categoryVolumeRate: rateInfo.volumeRate,
          dims: `${l}x${w}x${h} cm`,
          weight: `${weight} kg`,
          cai,
          calcMethod: isVolWin ? "材積計費" : "重量計費",
          appliedRate: isVolWin ? rateInfo.volumeRate : rateInfo.weightRate,
          rawFee: finalBoxFee,
          notes: boxNotes.join(", "),
        });
      }
    }
  }

  breakdown.subtotal = totalRawBaseCost;
  let finalBaseCost = totalRawBaseCost;
  const minCharge = Number(CONSTANTS.MINIMUM_CHARGE) || 0;
  if (totalRawBaseCost > 0 && totalRawBaseCost < minCharge) {
    finalBaseCost = minCharge;
    breakdown.minChargeDiff = minCharge - totalRawBaseCost;
    breakdown.surcharges.push({ name: "低消補足", amount: breakdown.minChargeDiff, reason: `未達最低消費 $${minCharge}` });
  }

  const factor = Number(CONSTANTS.CBM_TO_CAI_FACTOR) || 35.3;
  const rawTotalCbm = totalVolumetricCai / factor;
  const displayTotalCbm = parseFloat(rawTotalCbm.toFixed(2)) || 0;
  const deliveryRateVal = deliveryRate || 0;
  const remoteFee = Math.round(rawTotalCbm * deliveryRateVal);

  if (remoteFee > 0) {
    const areaName = deliveryLocationName ? `偏遠地區派送 (${deliveryLocationName})` : "偏遠地區派送費";
    breakdown.surcharges.push({ name: areaName, amount: remoteFee, reason: "體積 (CBM) x 費率" });
  }

  const orderSurcharge = calculateSeaOrderSurcharges(measurements, CONSTANTS);
  const totalOverweightSurcharge = orderSurcharge.totalOverweightFee;
  const totalOversizedSurcharge = orderSurcharge.totalOversizedFee;
  if (totalOverweightSurcharge > 0) {
    breakdown.surcharges.push({ name: "超重附加費", amount: totalOverweightSurcharge, reason: `內含重量 ≥ ${orderSurcharge.overweightLimit}kg 的物品；整筆訂單收取一次` });
  }
  if (totalOversizedSurcharge > 0) {
    breakdown.surcharges.push({ name: "超長附加費", amount: totalOversizedSurcharge, reason: `${orderSurcharge.oversizedTierDescription}；整筆訂單收取一次` });
  }

  const protectionItems = (additionalServiceItems ?? []).filter(service => service.transportProtection);
  if (protectionItems.length > 1) throw new TRPCError({code:"BAD_REQUEST",message:"運輸保障不可重複計費"});
  if (protectionItems.length && !basicFreightKnown) throw new TRPCError({code:"PRECONDITION_FAILED",message:"純基本運費尚未確認，請先聯繫客服核對包裹量測"});
  const protectionSnapshot = protectionItems[0]?.transportProtection ? buildTransportProtectionSnapshot(protectionItems[0].transportProtection, protectionItems[0].name, totalRawBaseCost) : null;
  if (protectionSnapshot) protectionItems[0].price = protectionSnapshot.feeMoneyCents / 100;
  // Additional services cost (not subject to member discount)
  let additionalServicesCost = 0;
  if (additionalServiceItems && additionalServiceItems.length > 0) {
    for (const svc of additionalServiceItems) {
      if (svc.price > 0) {
        additionalServicesCost += svc.price;
        breakdown.surcharges.push(svc.transportProtection && protectionSnapshot
          ? { name: protectionFeeLabel(protectionSnapshot), amount: svc.price, reason: "純基本運費比例；不含低消、偏遠及其他附加費", transportProtectionServiceId: protectionSnapshot.config.serviceItemId }
          : { name: `附加服務：${svc.name}`, amount: svc.price, reason: "附加服務費用" });
      }
    }
  }

  // Raw total before discount (exclude additional services from discount)
  const rawTotal = finalBaseCost + remoteFee + totalOverweightSurcharge + totalOversizedSurcharge;
  // Apply member level discount (only on shipping cost, not additional services)
  const legacyDiscountedShipping = Math.round(rawTotal * discountRate);
  const membershipQuote = basicFreightKnown && membershipPricing?.benefit ? applyMembershipFreightPricing({eligibleMainCents:membershipPricingCents(totalRawBaseCost),legacyDiscountedShippingCents:membershipPricingCents(legacyDiscountedShipping),ordinaryDiscountRate:discountRate,pricing:membershipPricing}) : null;
  const discountedShipping = membershipQuote ? membershipQuote.payableShippingCents / 100 : legacyDiscountedShipping;
  const savedAmount = rawTotal - discountedShipping;
  const totalCost = discountedShipping + additionalServicesCost;

  breakdown.levelInfo = { discountRate, savedAmount: rawTotal - legacyDiscountedShipping };
  if(membershipQuote)breakdown.businessMembershipPricing=membershipQuote;
  if(membershipPricing?.integerCheckoutRule)breakdown.integerCheckoutRule=membershipPricing.integerCheckoutRule;
  if (savedAmount > 0) {
    breakdown.surcharges.push({
      name: membershipQuote?.additionalDiscountCents ? "會員較優主運費優惠" : "會員等級優惠",
      amount: -savedAmount,
      reason: `等級折扣 ${Math.round((1 - discountRate) * 100)}% off`,
    });
  }
  if (protectionSnapshot) breakdown.transportProtectionService = protectionSnapshot;
  breakdown.finalTotal = totalCost;
  breakdown.checkoutBenefitBasis = makeCheckoutBenefitBasis({
    mainKnown: basicFreightKnown, mainBeforeDiscount: totalRawBaseCost,
    excludedBeforeDiscount: breakdown.minChargeDiff + remoteFee + totalOverweightSurcharge + totalOversizedSurcharge,
    ordinaryDiscountRate: discountRate, legacyDiscountedShipping,
    additionalServicesCost, totalCost, membershipQuote,
  });
  // Exact source decomposition only; ambiguous aggregate rounding is null, not guessed.
  const originalSplit = makeShipmentRewardSplit({mainBeforeDiscount:finalBaseCost,excludedBeforeDiscount:remoteFee+totalOverweightSurcharge+totalOversizedSurcharge,discountRate,totalCost:legacyDiscountedShipping+additionalServicesCost,additionalServicesCost});
  breakdown.agentRewardFinancialSplit = membershipQuote && originalSplit ? {...originalSplit,mainShippingMoneyCents:originalSplit.mainShippingMoneyCents-membershipQuote.additionalDiscountCents,totalMoneyCents:membershipPricingCents(totalCost)} : originalSplit;

  return {
    totalCost,
    totalCbm: displayTotalCbm,
    totalActualWeight: Number(totalActualWeight.toFixed(2)),
    totalVolumetricCai,
    longestSide: orderSurcharge.longestSide,
    oversizedTier: orderSurcharge.oversizedTier,
    additionalServicesCost,
    breakdown,
  };
}

const shipmentBenefitSubject = z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
const shipmentSeaFunding = z.object({ coins: z.number().int().nonnegative().max(9_000_000_000_000).optional(), inventoryId: z.string().uuid().optional(), cashCents: z.string().regex(/^(0|[1-9]\d{0,11})$/).optional() }).strict();
export const shipmentsRouter = router({
  benefitInventory: protectedProcedure.input(shipmentBenefitSubject)
    .query(({ ctx, input }) => readShipmentCouponInventory(input.id, ctx.user.id)),
  benefitQuote: protectedProcedure.input(shipmentBenefitSubject.extend({ inventoryId: z.string().uuid() }).strict())
    .mutation(({ ctx, input }) => shipmentItemQuote(input.id, ctx.user.id, input.inventoryId)),
  benefitConfirm: protectedProcedure.input(shipmentBenefitSubject.extend({ inventoryId: z.string().uuid(), expectedRevision: z.number().int().positive(), confirmationToken: z.string().regex(/^[a-f0-9]{64}$/), operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/) }).strict())
    .mutation(({ ctx, input }) => shipmentItemConfirm(input.id, ctx.user.id, { inventoryId: input.inventoryId, expectedRevision: input.expectedRevision, confirmationToken: input.confirmationToken, operationKey: input.operationKey })),
  benefitReceipt: protectedProcedure.input(shipmentBenefitSubject.extend({ key: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional() }).strict())
    .query(({ ctx, input }) => shipmentItemReceipt(input.id, ctx.user.id, input.key)),
  checkoutOptions: protectedProcedure.input(shipmentBenefitSubject.extend({ seaFunding: shipmentSeaFunding.optional() }).strict())
    .query(({ ctx, input }) => shipmentCheckoutOptions(input.id, ctx.user.id, input.seaFunding)),
  checkoutReceipt: protectedProcedure.input(z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), key: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/) }).strict())
    .query(({ ctx, input }) => shipmentCheckoutReceipt(input.id, ctx.user.id, input.key)),
  checkout: protectedProcedure.input(z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), method: z.enum(["transfer", "ecpay", "newebpay"]), seaFunding: shipmentSeaFunding.optional(), expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), confirmationToken: z.string().regex(/^[a-f0-9]{64}$/), operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/) }).strict())
    .mutation(({ ctx, input }) => shipmentCheckout(input.id, ctx.user.id, input)),
  cancellationStatus: protectedProcedure.input(z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict())
    .query(({ ctx, input }) => getShipmentCancellation(input.id, { role: "MEMBER", id: ctx.user.id })),
  requestCancellation: protectedProcedure.input(z.object({ shipmentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/), reason: z.string().trim().min(1).max(500) }).strict())
    .mutation(({ ctx, input }) => submitShipmentCancellation(input, { role: "MEMBER", id: ctx.user.id })),
  pointsPreview: protectedProcedure.input(pointsPreviewSchema).mutation(({ctx,input}) => previewShipmentPoints(input,ctx.user.id)),
  savePoints: protectedProcedure.input(pointsSaveSchema).mutation(({ctx,input}) => saveShipmentPoints(input,ctx.user.id)),
  pointsReadback: protectedProcedure.input(pointsReadbackSchema).query(({ctx,input}) => readShipmentPoints(input,ctx.user.id)),
  agentRewardPointsPreview: protectedProcedure.input(agentRewardPointsPreviewSchema).mutation(({ctx,input})=>previewShipmentAgentRewardPoints(input,ctx.user.id)),
  saveAgentRewardPoints: protectedProcedure.input(agentRewardPointsSaveSchema).mutation(({ctx,input})=>saveShipmentAgentRewardPoints(input,ctx.user.id)),
  agentRewardPointsReadback: protectedProcedure.input(agentRewardPointsReadbackSchema).query(({ctx,input})=>readShipmentAgentRewardPoints(input,ctx.user.id)),
  confirmComplete: protectedProcedure.input(shipmentCompletionInputSchema)
    .mutation(({ ctx, input }) => confirmShipmentComplete(input, { id: ctx.user.id, role: "MEMBER" })),
  completionInfo: protectedProcedure.input(z.object({ shipmentId: z.number().int().positive() }).strict())
    .query(({ ctx, input }) => getShipmentCompletion(input, { id: ctx.user.id, role: "MEMBER" })),
  // Public: list active service items for client shipment form
  listServiceItems: protectedProcedure
    .query(() => memberShipmentServiceItems()),

  list: protectedProcedure
    .input(shipmentListQuerySchema)
    .query(async ({ ctx, input }) => {
      const db = await database();
      const filter = and(eq(shipmentTable.userId,ctx.user.id),input.status ? eq(shipmentTable.status,input.status) : undefined);
      const rows = await db.select().from(shipmentTable).where(filter).orderBy(...shipmentListOrderBy(input.sort)).limit(input.limit).offset((input.page-1)*input.limit);
      const [total] = await db.select({count:count()}).from(shipmentTable).where(filter);
      const fresh = await readShipmentFreshness(db, rows);
      const displayed = await readShipmentCancellationDisplays(fresh.data, db);
      return {data:displayed.map(publicShipmentRow),total:total.count,page:input.page,limit:input.limit,hasMore:input.page*input.limit < total.count,dataReadAt:fresh.dataReadAt};
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment || shipment.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      const [packages, shipmentBoxes, statusEvents] = await Promise.all([
        getShipmentPackages(input.id),
        listShipmentBoxes(input.id),
        listShipmentStatusEvents(input.id),
      ]);
      // 如果是 ECPay 付款，取得付款資訊（ATM 虛擬帳號、超商代碼等）
      let ecpayInfo: { bankCode?: string | null; vAccount?: string | null; paymentNo?: string | null; expireDate?: Date | null; barcode1?: string | null; barcode2?: string | null; barcode3?: string | null; merchantTradeNo?: string | null; paymentMethod?: string | null; status?: string | null; } | null = null;
      const paymentProof = shipment.paymentProof as string | null;
      if (paymentProof?.startsWith("ECPAY:") || ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes((shipment as any).paymentMethod)) {
        const payment = await getPaymentByShipmentId(input.id);
        if (payment) {
          ecpayInfo = {
            bankCode: payment.bankCode,
            vAccount: payment.vAccount,
            paymentNo: payment.paymentNo,
            expireDate: payment.expireDate,
            barcode1: payment.barcode1,
            barcode2: payment.barcode2,
            barcode3: payment.barcode3,
            merchantTradeNo: payment.merchantTradeNo,
            paymentMethod: payment.paymentMethod,
            status: payment.status,
          };
        }
      }
      // 如果是豐收款付款，取得虛擬帳號資訊
      let sinopacInfo: { vAccount?: string | null; expireDate?: Date | null; payToken?: string | null; paymentMethod?: string | null; status?: string | null; } | null = null;
      if (paymentProof?.startsWith("SINOPAC:") || ["sinopac_vacc", "sinopac_credit"].includes((shipment as any).paymentMethod)) {
        const sinopacPayment = await getPaymentByShipmentId(input.id);
        if (sinopacPayment) {
          sinopacInfo = {
            vAccount: sinopacPayment.vAccount,
            expireDate: sinopacPayment.expireDate,
            payToken: sinopacPayment.sinopacPayToken,
            paymentMethod: sinopacPayment.paymentMethod,
            status: sinopacPayment.status,
          };
        }
      }
      const proofReview = await shipmentProofReview(input.id, ctx.user.id);
      const completion = await getShipmentCompletion({ shipmentId:input.id }, { id:ctx.user.id,role:"MEMBER" });
      const fresh = await readShipmentFreshness(await database(),[shipment]);
      const safeEvents = statusEvents.map(customerShipmentEvent);
      const [displayed] = await readShipmentCancellationDisplays(fresh.data);
      const publicShipment = publicShipmentRow(displayed);
      const [additionalServiceDisplay] = await readShipmentAdditionalServiceDisplays([shipment.additionalServices]);
      const cashFunding = await readCashFundingProjection(await database(),shipment.id,ctx.user.id);
      return {
        ...publicShipment,
        additionalServiceDisplay,
        cashFunding,
        feeDocument: publicShipment.customerFeeDocument,
        proofReview, packages:packages.map(p => { const { note, warehouseRemark, exceptionNote, claimProof, adminNote, sourceOrderId, sourceOrderItemId, ...safe } = p as any; return {...safe,sourceOrderId:null,sourceOrderItemId:null}; }),
        shipmentBoxes:shipmentBoxes.map(box=>({...box,remark:null})),ecpayInfo,sinopacInfo,statusEvents:safeEvents,completion:{...completion,completedBy:null,completedByRole:null},
        customerGuidance:shipmentCustomerGuidance({status:shipment.status,packingRequired:proofReview.displayState === "NOT_PAYABLE",proofSubmitted:["WAITING_REVIEW","REVIEWING"].includes(proofReview.displayState),trackingNumber:shipment.trackingNumberTW,completedAt:shipment.completedAt}),
        // Confirmation is independent evidence; this read projection never creates completion or event data.
        shipmentTimeline:buildCustomerShipmentTimeline(shipment.status,safeEvents),
      };
    }),

  /**
   * Preview shipment cost based on selected package IDs.
   * Calculates from each package's arrivedBoxesJson.
   */
  deliveryOptions: protectedProcedure.query(() => readV402CentralDeliveryOptions()),
  preview: protectedProcedure
    .input(z.object({
      packageIds: z.array(z.number()).min(1),
      warehouseId: warehouseIdSchema.optional(),
      ...v402CentralAddressFields,
      deliveryLocationRate: z.number().min(0).default(0),
      deliveryLocationName: z.string().optional(),
      selectedServiceIds: z.array(z.string()).optional(),
      expectedProtectionConfig: transportProtectionConfigSchema.optional(),
      inspectionSelection: originalInspectionSelection,
    }))
    .mutation(async ({ ctx, input }) => {
      const pkgs = await getPackagesByIds(input.packageIds);
      // Verify ownership and status
      const validPkgs = pkgs.filter(p => p.userId === ctx.user.id && isShippablePackageStatus(p));
      if (validPkgs.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "找不到可集運的包裹" });
      if (new Set(input.packageIds).size !== input.packageIds.length || validPkgs.length !== input.packageIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "部分包裹無法集運，請重新選擇" });
      const warehouseId = sameShipmentWarehouse(validPkgs, input.warehouseId);
      const warehouse = warehouseId === null ? null : await getWarehouseById(warehouseId);
      if (warehouseId !== null && !warehouse?.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "包裹倉庫已停用，請聯絡客服" });
      assertPackagesHaveCustomsEvidence(validPkgs);
      const remoteDelivery = await resolveV402CentralDelivery(input);

      // Get rates from DB
      const ratesSetting = await getSettingByKey("rates_config");
      const rates = normalizeRateConfig(parseSetting(ratesSetting?.value, DEFAULT_RATES));

      // Get user level discount
      const user = await getUserById(ctx.user.id);
      const userLevelCode = user?.level || "NORMAL";
      let discountRate = 1.0;
      let userLevelName = "一般會員";
      try {
        const levelInfo = await getMemberLevelByCode(userLevelCode);
        if (levelInfo) {
          discountRate = 1 - parseFloat(levelInfo.discountRate || "0");
          userLevelName = levelInfo.name;
        }
      } catch { /* fallback */ }

      // Pure points read; missing config/independent gate stays unavailable, not guessed.
      const pointsBalance = await readAvailablePoints(ctx.user.id);
      let pointsConfig: {pointsToCashRate:string;maxRedeemPercent:string}|null = null;
      try { pointsConfig = (await readPointsSettings(await database())).config; } catch { /* fail closed for points only, preserve shipment preview */ }

      let additionalServiceItems: ShipmentAdditionalService[] = [];
      if (input.selectedServiceIds?.length) {
        additionalServiceItems = resolveShipmentAdditionalServices(input.selectedServiceIds, await listServiceItems(), await readProtectionServiceContext());
        assertExpectedProtectionConfig(additionalServiceItems, input.expectedProtectionConfig);
      }

      const inspectionSnapshot = await originalInspectionSnapshot(await database(), input.inspectionSelection, validPkgs.map(p => p.id), ctx.user.id);
      additionalServiceItems = appendOriginalInspectionService(additionalServiceItems, inspectionSnapshot);
      const membershipPricing = await readMembershipFreightPricing(await database(),{ownerId:ctx.user.id,at:new Date(),ordinaryDiscountRate:discountRate});
      const result = calculateShipmentCost(validPkgs, rates, remoteDelivery.deliveryLocationRate, discountRate, remoteDelivery.deliveryLocationName, additionalServiceItems, membershipPricing);

      // 讀取線上支付手續費設定
      const featureConfigSettingPreview = await getSettingByKey("feature_config");
      const featureConfigPreview = parseSetting(featureConfigSettingPreview?.value, { ecpayFeeRate: 0.03, newebpayFeeRate: 0.02, sinopacFeeRate: 0.02 });
      const ecpayFeeRatePreview: number = Number(featureConfigPreview.ecpayFeeRate ?? 0.03);
      const newebpayFeeRatePreview: number = Number(featureConfigPreview.newebpayFeeRate ?? ecpayFeeRatePreview);
      const sinopacFeeRatePreview: number = Number(featureConfigPreview.sinopacFeeRate ?? 0.02);

      return {
        ...result,
        remoteDelivery,
        warehouseId,
        warehouse: warehouse ? publicWarehouse(warehouse) : null,
        userLevel: userLevelCode,
        userLevelName,
        discountRate,
        availablePoints: pointsBalance.availablePoints,
        pointsEnabled: pointsConfig !== null,
        pointsToCashRate: pointsConfig?.pointsToCashRate ?? null,
        maxRedeemPercent: pointsConfig?.maxRedeemPercent ?? null,
        packageCount: validPkgs.length,
        additionalServiceItems,
        ecpayFeeRate: ecpayFeeRatePreview,
        newebpayFeeRate: newebpayFeeRatePreview,
        sinopacFeeRate: sinopacFeeRatePreview,
        inspectionSnapshot,
      };
    }),

  /**
   * Create shipment with cost calculation, points redemption, and payment.
   */
  create: protectedProcedure
    .input(
      z.object({
        recipientName: z.string().min(1).max(128),
        phone: z.string().min(1).max(32),
        ...v402CentralAddressFields,
        shippingAddress: z.string().trim().min(1).max(500),
        idNumber: z.string().min(1).max(32),
        taxId: z.string().max(32).optional(),
        invoiceTitle: z.string().max(128).optional(),
        note: z.string().max(500).optional(),
        carrierType: z.string().max(32).optional(),
        additionalServices: z.record(z.string(), z.any()).optional(),
        expectedProtectionConfig: transportProtectionConfigSchema.optional(),
        deliveryLocationRate: z.number().optional(),
        deliveryLocationName: z.string().max(64).optional(),
        paymentMethod: z.enum(["TRANSFER", "WALLET", "ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS", "NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS", "SINOPAC_CREDIT", "SINOPAC_VACC"]),
        packageIds: z.array(z.number()).min(1),
        warehouseId: warehouseIdSchema.optional(),
        usePoints: z.number().min(0).default(0),
        inspectionSelection: originalInspectionSelection,
        protectionSelectionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
        disclaimerAgreed: z.boolean().refine(v => v === true, { message: "請同意免責聲明才能建立集運單" }),
        appRequestKey: z.string().min(8).max(128).optional(),
        origin: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if(input.protectionSelectionId)throw new TRPCError({code:"PRECONDITION_FAILED",message:"保障草案未批准收費；請先核定原主運費，未選用不影響原集運"});
      const { packageIds, warehouseId: requestedWarehouseId, paymentMethod, usePoints, inspectionSelection, disclaimerAgreed, origin: inputOrigin, taxId, invoiceTitle, expectedRemoteRevision, remoteSelection, ...shipmentData } = input;
      if (usePoints > 0) throw new TRPCError({code:"PRECONDITION_FAILED",message:"請先建立並核定費用，再使用已核價積分選點流程"});
      let companyInvoice: { taxId: string; invoiceTitle: string };
      try {
        companyInvoice = normalizeCompanyInvoiceDetails({ taxId, invoiceTitle });
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: error instanceof CompanyInvoiceValidationError ? error.message : "公司發票資料無效",
        });
      }
      const userId = ctx.user.id;
      const isWalletPay = paymentMethod === "WALLET";
      const isEcpay = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod);
      const isNewebpay = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod);
      const isSinopac = ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod);
      const paymentFeatures = await getClientPaymentFeatureFlags();
      if (isWalletPay && !paymentFeatures.walletEnabled) {
        throw new TRPCError({ code: "FORBIDDEN", message: "錢包功能目前暫停使用，無法使用錢包餘額或積分折抵" });
      }
      if ((isEcpay && !paymentFeatures.ecpayEnabled) || (isNewebpay && !paymentFeatures.newebpayEnabled) || (isSinopac && !paymentFeatures.sinopacEnabled)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "線上信用卡與虛擬帳號付款功能目前尚未開放，請改用銀行轉帳" });
      }
      const createRequestHash = shipmentCreateRequestHash(input);
      if (input.appRequestKey) {
        const replay = await readShipmentCreateReplay(await database(), userId, input.appRequestKey, createRequestHash);
        if (replay) return shipmentCreateReplayResult(replay);
      }

      // 1. Fetch and validate packages
      const pkgs = await getPackagesByIds(packageIds);
      const validPkgs = pkgs.filter(p => p.userId === userId && isShippablePackageStatus(p));
      if (validPkgs.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "無可集運包裹" });
      if (new Set(packageIds).size !== packageIds.length || validPkgs.length !== packageIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "部分包裹無法集運，請重新選擇" });
      const warehouseId = sameShipmentWarehouse(validPkgs, requestedWarehouseId);
      assertPackagesHaveCustomsEvidence(validPkgs);
      const remoteDelivery = await resolveV402CentralDelivery(input);
      shipmentData.deliveryLocationRate = remoteDelivery.deliveryLocationRate;
      shipmentData.deliveryLocationName = remoteDelivery.deliveryLocationName;

      // 2. Calculate cost
      const ratesSetting = await getSettingByKey("rates_config");
      const rates = normalizeRateConfig(parseSetting(ratesSetting?.value, DEFAULT_RATES));
      const user = await getUserById(userId);
      const userLevelCode = user?.level || "NORMAL";
      let discountRate = 1.0;
      try {
        const levelInfo = await getMemberLevelByCode(userLevelCode);
        if (levelInfo) discountRate = 1 - parseFloat(levelInfo.discountRate || "0");
      } catch { /* fallback */ }

      let additionalServiceItems: ShipmentAdditionalService[] = [];
      if (input.additionalServices && Object.keys(input.additionalServices).length) {
        const selectedIds = Object.keys(input.additionalServices).filter(id => input.additionalServices?.[id] === true || input.additionalServices?.[id]?.selected === true);
        additionalServiceItems = resolveShipmentAdditionalServices(selectedIds, await listServiceItems(), await readProtectionServiceContext());
        assertExpectedProtectionConfig(additionalServiceItems, input.expectedProtectionConfig);
      }
      delete (shipmentData as Record<string, unknown>).expectedProtectionConfig;

      const inspectionSnapshot = await originalInspectionSnapshot(await database(), inspectionSelection, validPkgs.map(p => p.id), userId);
      additionalServiceItems = appendOriginalInspectionService(additionalServiceItems, inspectionSnapshot);
      const membershipPricingAt = new Date();
      const membershipPricing = await readMembershipFreightPricing(await database(),{ownerId:userId,at:membershipPricingAt,ordinaryDiscountRate:discountRate});
      const calcResult = calculateShipmentCost(
        validPkgs, rates, remoteDelivery.deliveryLocationRate, discountRate, remoteDelivery.deliveryLocationName, additionalServiceItems, membershipPricing,
      );

      shipmentData.additionalServices = cleanShipmentAdditionalServices(input.additionalServices, additionalServiceItems.filter(service => /^[1-9]\d*$/.test(service.id)),
        calcResult.breakdown.transportProtectionService ? calcResult.breakdown.transportProtectionService.feeMoneyCents / 100 : null);

      // Sea express source manifests never constitute trusted final packing.
      // Keep a payable-null draft; no wallet/points debit, provider or payment/invoice record.
      if (calcResult.totalCost === null) {
        if (paymentMethod !== "TRANSFER" || usePoints > 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${SEA_PACKING_REQUIRED_NOTICE} 請選擇銀行轉帳建立待核對單，核對前不可使用錢包、積分或線上付款。` });
        const seaContext = createSeaSettlementContext(validPkgs, rates, remoteDelivery.deliveryLocationRate, discountRate, remoteDelivery.deliveryLocationName, additionalServiceItems.filter(s => s.id !== "warehouse-inspection"));
        if(seaContext)seaContext.membershipPricing=membershipPricing;
        if (!seaContext) throw new TRPCError({ code: "CONFLICT", message: "海快分類已變動，請重新選擇。" });
        const reservation = await reserveNextShipmentNumber();
        const draftResult = await withTransaction(async (_tx: WarehouseDb) => {
          const replay = await lockShipmentCreateReplay(_tx, userId, input.appRequestKey, createRequestHash);
          if (replay) return { replay };
          await resolveV402CentralDelivery({ ...input, expectedRemoteRevision: remoteDelivery.configRevision }, _tx);
          const lockedPackages = await lockShipmentWarehousePackages(_tx, packageIds, userId, warehouseId, requestedWarehouseId);
          assertPackagesHaveCustomsEvidence(lockedPackages);
          const lockedMembershipPricing=await readMembershipFreightPricing(_tx,{ownerId:userId,at:membershipPricingAt,ordinaryDiscountRate:discountRate});
          if(JSON.stringify(lockedMembershipPricing)!==JSON.stringify(membershipPricing))throw new TRPCError({code:"CONFLICT",message:"商業會員資格已變動，請重新預覽"});
          assertSeaSourcesUnchanged(seaContext, lockedPackages);
          await assertLockedProtectionSelection(_tx, additionalServiceItems);
        await assertLockedAdditionalServiceSnapshots(_tx, additionalServiceItems);
          const lockedInspection = await originalInspectionSnapshot(_tx, inspectionSelection, lockedPackages.map(p => p.id), userId);
          if (inspectionSnapshot && lockedInspection && (inspectionSnapshot.configRevision !== lockedInspection.configRevision || inspectionSnapshot.totalMoneyCents !== lockedInspection.totalMoneyCents)) throw new TRPCError({code:"CONFLICT",message:"開箱價格已更新，請重新預覽"});
          const warehouse = warehouseId === null ? null : await getWarehouseById(warehouseId, _tx);
          const warehouseSnapshot = warehouse ? publicWarehouse(warehouse) : null;
          const [draft] = await _tx.insert(shipmentTable).values({
            ...shipmentData, userId, warehouseId, shipmentNo: reservation.shipmentNo,
            numberScheme: reservation.numberScheme, taipeiBusinessDate: reservation.businessDate, dailySequence: reservation.dailySequence,
            taxId: companyInvoice.taxId || undefined, invoiceTitle: companyInvoice.invoiceTitle || undefined,
            status: "PENDING_PAYMENT", paymentMethod: "TRANSFER", paymentProof: null,
            totalCost: null, totalWeight: null, totalCbm: null, totalCai: null, packageCount: lockedPackages.length,
            pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0",
            breakdownJson: { ...pendingSeaSettlement(seaContext).breakdown, warehouseSnapshot, remoteDeliverySnapshot:originalRemoteSnapshot(remoteDelivery,null,null), ...(lockedInspection ? {inspectionSnapshot:lockedInspection} : {}) }, disclaimerAgreedAt: new Date(),
          }).returning({ id: shipmentTable.id });
          const manifest = buildShipmentBoxManifest(reservation.shipmentNo, lockedPackages);
          await _tx.insert(shipmentBoxTable).values(manifest.map(box => ({ ...box, shipmentId: draft.id })));
          await _tx.insert(shipmentEventTable).values({ shipmentId: draft.id, userId, previousStatus: null, status: "PENDING_PAYMENT", source: "sea_packing_required", actorUserId: userId, metadata: { measurementStatus: "packing_required", warehouseSnapshot, ...(input.appRequestKey ? {createRequestHash} : {}) } });
          for (const pkg of lockedPackages) await _tx.update(packageTable).set({ shipmentId: draft.id, status: "SHIPPED", updatedAt: new Date() }).where(eq(packageTable.id, pkg.id));
          if (lockedInspection) await saveOriginalInspection(_tx, draft.id, lockedInspection);
          return {id:draft.id};
        });
        if (draftResult.replay) return shipmentCreateReplayResult(draftResult.replay);
        const draftId = draftResult.id;
        await createNotification({ userId, title: "海快待打包核對", message: SEA_PACKING_REQUIRED_NOTICE, type: "SHIPMENT", link: `/dashboard/shipments?shipmentId=${draftId}` }).catch(() => logger.error("Shipment", "建立成功但通知未更新"));
        return { id: draftId, shipmentNo: reservation.shipmentNo, totalCost: null, pointsDiscount: 0, paymentSurcharge: 0, ecpayResult: null, newebpayResult: null, sinopacResult: null, mode: "sea_express" as const, measurementStatus: "packing_required" as const, requiresFinalPackingMeasurement: true, packingNotice: SEA_PACKING_REQUIRED_NOTICE };
      }

      // 3. Points redemption
      let pointsDiscount = 0;
      let pointsToDeduct = 0;

      const finalPayable = Math.max(0, calcResult.totalCost - pointsDiscount);

      // 讀取線上支付手續費設定
      const featureConfigSetting = await getSettingByKey("feature_config");
      const featureConfig = parseSetting(featureConfigSetting?.value, { ecpayFeeRate: 0.03, newebpayFeeRate: 0.02, sinopacFeeRate: 0.02 });
      const ecpayFeeRate: number = Number(featureConfig.ecpayFeeRate ?? 0.03);
      const newebpayFeeRate: number = Number(featureConfig.newebpayFeeRate ?? ecpayFeeRate);
      const sinopacFeeRate: number = Number(featureConfig.sinopacFeeRate ?? 0.02);

      // 計算線上支付手續費（手續費加在集運費之上，四捨五入為整數）
      let paymentSurcharge = 0;
      if (isEcpay && finalPayable > 0) {
        paymentSurcharge = Math.round(finalPayable * ecpayFeeRate);
      } else if (isNewebpay && finalPayable > 0) {
        paymentSurcharge = Math.round(finalPayable * newebpayFeeRate);
      } else if (isSinopac && finalPayable > 0) {
        paymentSurcharge = Math.round(finalPayable * sinopacFeeRate);
      }
      // 實際送往金流的金額 = 集運費 + 手續費
      const finalPayableWithFee = finalPayable + paymentSurcharge;

      // Persist the number reservation before any external side effect. A cancelled or
      // failed attempt may leave a gap, but a logistics number is never re-issued.
      const numberReservation = await reserveNextShipmentNumber();
      const shipmentNo = numberReservation.shipmentNo;
      const shipmentBoxManifest = buildShipmentBoxManifest(shipmentNo, validPkgs);
      const shipmentBoxNoBySource = new Map(
        shipmentBoxManifest.map((box) => [`${box.packageId}:${box.sourceBoxNumber}`, box]),
      );
      calcResult.breakdown.packages = calcResult.breakdown.packages.map((row: any) => {
        const snapshot = shipmentBoxNoBySource.get(`${row.packageId}:${row.sourceBoxNumber}`);
        return snapshot ? {
          ...row,
          shipmentBoxNo: snapshot.shipmentBoxNo,
          shipmentBoxSequence: snapshot.displaySequence,
        } : row;
      });

      // Steps 4-7: Atomic transaction — deduct points, deduct balance, create shipment, update packages
      // If any step fails, the entire operation rolls back to prevent partial state
      const createResult = await withTransaction(async (_tx) => {
        const replay = await lockShipmentCreateReplay(_tx, userId, input.appRequestKey, createRequestHash);
        if (replay) return {replay};
        await resolveV402CentralDelivery({ ...input, expectedRemoteRevision: remoteDelivery.configRevision }, _tx);
        const lockedPackages = await lockShipmentWarehousePackages(_tx, packageIds, userId, warehouseId, requestedWarehouseId);
        assertPackagesHaveCustomsEvidence(lockedPackages);
        const lockedInspection = await originalInspectionSnapshot(_tx, inspectionSelection, lockedPackages.map(p => p.id), userId);
        if (inspectionSnapshot && lockedInspection && (inspectionSnapshot.configRevision !== lockedInspection.configRevision || inspectionSnapshot.totalMoneyCents !== lockedInspection.totalMoneyCents)) throw new TRPCError({code:"CONFLICT",message:"開箱價格已更新，請重新預覽"});
        await assertLockedProtectionSelection(_tx, additionalServiceItems);
        await assertLockedAdditionalServiceSnapshots(_tx, additionalServiceItems);
        const lockedMembershipPricing=await readMembershipFreightPricing(_tx,{ownerId:userId,at:membershipPricingAt,ordinaryDiscountRate:discountRate});
        if(JSON.stringify(lockedMembershipPricing)!==JSON.stringify(membershipPricing))throw new TRPCError({code:"CONFLICT",message:"商業會員資格已變動，請重新預覽"});
        const lockedCalc = calculateShipmentCost(lockedPackages, rates, remoteDelivery.deliveryLocationRate, discountRate, remoteDelivery.deliveryLocationName, additionalServiceItems, lockedMembershipPricing);
        if (lockedCalc.totalCost !== calcResult.totalCost || JSON.stringify((lockedCalc.breakdown as any).checkoutBenefitBasis) !== JSON.stringify(calcResult.breakdown.checkoutBenefitBasis) || JSON.stringify((lockedCalc.breakdown as any).transportProtectionService) !== JSON.stringify(calcResult.breakdown.transportProtectionService)) throw new TRPCError({code:"CONFLICT",message:"基本運費或保障費已更新，請重新預覽"});
        // Recheck the locked source rows before any debit/insert; a preflight quote is not authority.
        if (billingSelectionState(lockedPackages, rates) === "unavailable") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "計費分類尚未確認，請重新讀取包裹與分類資料後再試。" });
        if (createSeaSettlementContext(lockedPackages, rates, remoteDelivery.deliveryLocationRate, discountRate, remoteDelivery.deliveryLocationName, additionalServiceItems)) throw new TRPCError({ code: "CONFLICT", message: "計費資料已更新，請重新預覽後再建立集運。" });
        const boundWarehouse = warehouseId === null ? null : await getWarehouseById(warehouseId, _tx);
        const warehouseSnapshot = boundWarehouse ? publicWarehouse(boundWarehouse) : null;
        let txTransactionId: number | null = null;
        // 4. Deduct points if applicable
        if (pointsToDeduct > 0) {
          const wallet = await getOrCreateWallet(userId, _tx);
          const deducted = await atomicDeductPoints(wallet.id, String(pointsToDeduct), _tx);
          if (!deducted) throw new TRPCError({ code: "BAD_REQUEST", message: "積分餘額不足" });
          await createTransaction({
            walletId: wallet.id,
            type: "POINTS_REDEEM",
            amount: "0",
            pointsChange: -pointsToDeduct,
            balanceBefore: wallet.points,
            balanceAfter: String(Number(wallet.points) - pointsToDeduct),
            description: `集運單 ${shipmentNo} 積分折抵 $${pointsDiscount}`,
            status: "COMPLETED",
          }, _tx);
        }
        // 5. Wallet payment if applicable
        if (isWalletPay) {
          const wallet = await getOrCreateWallet(userId, _tx);
          const deducted = await atomicDeductBalance(wallet.id, String(finalPayable), _tx);
          if (!deducted) throw new TRPCError({ code: "BAD_REQUEST", message: "錢包餘額不足，支付失敗" });
          txTransactionId = await createTransaction({
            walletId: wallet.id,
            type: "PAYMENT",
            amount: String(-finalPayable),
            balanceBefore: wallet.balance,
            balanceAfter: String(Number(wallet.balance) - finalPayable),
            description: `支付運費：${shipmentNo}`,
            status: "COMPLETED",
          }, _tx);
        }
        // 6. Create shipment
        const [createdShipment] = await _tx.insert(shipmentTable).values({
          ...shipmentData,
          warehouseId,
          taxId: companyInvoice.taxId || undefined,
          invoiceTitle: companyInvoice.invoiceTitle || undefined,
          shipmentNo,
          numberScheme: numberReservation.numberScheme,
          taipeiBusinessDate: numberReservation.businessDate,
          dailySequence: numberReservation.dailySequence,
          userId,
          status: isWalletPay ? "AWAITING_REVIEW" : "PENDING_PAYMENT",
          carrierType: input.carrierType ?? "專車派送",
          additionalServices: shipmentData.additionalServices,
          deliveryLocationRate: remoteDelivery.deliveryLocationRate,
          deliveryLocationName: remoteDelivery.deliveryLocationName,
          packageCount: validPkgs.length,
          totalCost: finalPayable,
          totalWeight: calcResult.totalActualWeight,
          totalCbm: calcResult.totalCbm,
          totalCai: calcResult.totalVolumetricCai,
          paymentProof: isWalletPay ? "WALLET_PAY" : null,
          paymentMethod,
          pointsUsed: String(pointsToDeduct),
          pointsDiscount: String(pointsDiscount),
          paymentSurcharge: String(paymentSurcharge),
          breakdownJson: { ...calcResult.breakdown, warehouseSnapshot, remoteDeliverySnapshot:originalRemoteSnapshot(remoteDelivery,calcResult.totalCbm,calcResult.breakdown.surcharges.find((r:{name:string;amount:number})=>r.name.startsWith("偏遠地區"))?.amount ?? (remoteDelivery.deliveryLocationRate===0 ? 0 : null)), ...(lockedInspection ? {inspectionSnapshot:lockedInspection} : {}) },
          transactionId: txTransactionId,
          disclaimerAgreedAt: disclaimerAgreed ? new Date() : null,
        }).returning({ id: shipmentTable.id });
        const newId: number = createdShipment.id;
        // New server-priced commitment and 3% reserve commit before any public result/provider.
        const [dailyPriced] = await _tx.select().from(shipmentTable).where(eq(shipmentTable.id, newId));
        await (await import("../services/piggyCoinsDailyBudget")).reserveDailyShipmentQuoteTx(_tx, dailyPriced);
        await _tx.insert(shipmentBoxTable).values(shipmentBoxManifest.map((box) => ({ ...box, shipmentId: newId })));
        await _tx.insert(shipmentEventTable).values({
          shipmentId: newId,
          userId,
          previousStatus: null,
          status: isWalletPay ? "AWAITING_REVIEW" : "PENDING_PAYMENT",
          source: "shipment_create",
          actorUserId: userId,
          metadata: { paymentMethod, warehouseId, warehouseSnapshot, ...(input.appRequestKey ? {createRequestHash} : {}) },
        });
        // 7. Update packages to IN_SHIPMENT
        for (const pkg of validPkgs) {
          await _tx.update(packageTable).set({ shipmentId: newId, status: "SHIPPED", updatedAt: new Date() }).where(eq(packageTable.id, pkg.id));
        }
        if (lockedInspection) await saveOriginalInspection(_tx, newId, lockedInspection);
        if (paymentMethod === "TRANSFER" && finalPayable > 0) await _tx.insert(paymentTable).values({merchantTradeNo:`TRANSFER-${shipmentNo}`,userId,relatedType:"shipment",relatedId:newId,amount:String(finalPayable),paymentMethod:"transfer",status:"pending"});
        return { id: newId, transactionId: txTransactionId };
      });
      if (createResult.replay) return shipmentCreateReplayResult(createResult.replay);
      const { id, transactionId } = createResult;

      // 8. Notify
      await createNotification({
        userId,
        title: "集運單已建立",
        message: `您的集運單 ${shipmentNo} 已建立，${isWalletPay ? "已通過錢包付款，等待審核" : isEcpay ? "請透過綠界支付運費" : isNewebpay ? "請透過藍新金流支付運費" : "請完成付款"}`,
        type: "SHIPMENT",
        link: `/dashboard/shipments?shipmentId=${id}`,
      }).catch(() => logger.error("Shipment", "建立成功但通知未更新"));

      // Transfer pending payment was committed with the parent shipment.

      // 10. If ECPAY payment, create payment record and return payment form
      let ecpayResult: any = null;
      if (isEcpay && finalPayable > 0) {
        try {
          const merchantTradeNo = generateTradeNo();
          const ecpayMethodMap: Record<string, string> = {
            ECPAY_CREDIT: "credit_card",
            ECPAY_ATM: "atm",
            ECPAY_CVS: "cvs_code",
          };
          const ecpayChoosePayment: Record<string, "Credit" | "ATM" | "CVS"> = {
            ECPAY_CREDIT: "Credit",
            ECPAY_ATM: "ATM",
            ECPAY_CVS: "CVS",
          };
          const origin = (inputOrigin || "").replace(/\/$/, "");
          await createPayment({
            merchantTradeNo,
            userId,
            relatedType: "shipment",
            relatedId: id,
            amount: String(finalPayableWithFee),
            paymentMethod: ecpayMethodMap[paymentMethod] as any,
            status: "pending",
            frontendOrigin: origin,
          });
          const returnUrl = `${origin}/api/ecpay/return`;
          const clientBackUrl = `${origin}/dashboard/shipments?payment=result&shipmentNo=${shipmentNo}`;
          const orderResultUrl = `${origin}/api/ecpay/result`;
          const paymentInfoUrl = `${origin}/api/ecpay/payment-info`;
          const ecpayOrder = await createPaymentOrder({
            merchantTradeNo,
            totalAmount: finalPayableWithFee,
            tradeDesc: `小跑豬物流集運單 ${shipmentNo}`,
            itemName: `集運單 ${shipmentNo} x${validPkgs.length}件`,
            returnUrl,
            clientBackUrl,
            orderResultUrl,
            paymentInfoUrl,
            choosePayment: ecpayChoosePayment[paymentMethod],
            expireDate: paymentMethod === "ECPAY_ATM" ? 3 : undefined,
          });
          ecpayResult = ecpayOrder;
        } catch (e) {
          console.error("[ECPay Create] Error:", e);
          // Don't fail shipment creation; user can pay later via payment page
        }
      }

       // 11. Notify all admin users with LINE bound about new shipment
      try {
          const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const customerUser = await getUserById(userId);
          const customerName = customerUser?.name || customerUser?.email || `用戶 #${userId}`;
          const memberNo = customerUser?.memberNo || "未設定";
          const createdAt = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
          const paymentMethodLabel: Record<string, string> = {
            WALLET: "錢包付款",
            BANK_TRANSFER: "銀行轉帳",
            ECPAY_CREDIT: "信用卡",
            ECPAY_ATM: "ATM轉帳",
            ECPAY_CVS: "超商代繳",
          };
          const payLabel = paymentMethodLabel[paymentMethod] || paymentMethod || "未知";
          const adminMsg = [
            `🆕 新集運單建立`,
            `集運單號：${shipmentNo}`,
            `客戶：${customerName}`,
            `會員編號：${memberNo}`,
            `包裹數：${validPkgs.length} 件`,
            `金額：NT$${finalPayable.toLocaleString()}`,
            `付款方式：${payLabel}`,
            `建立時間：${createdAt}`,
          ].join("\n");
          const siteBaseUrl = await getSiteUrl();
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "new_shipment_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `${siteBaseUrl}/admin/shipments`,
            }).catch(err => console.error("[LINE Push] Admin notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin shipment notify error:", err);
      }
      // 11b. If NewebPay payment, create payment record and return payment form
      let newebpayResult: any = null;
      if (isNewebpay && finalPayable > 0) {
        try {
          const merchantTradeNo = generateTradeNo();
          const newebpayMethodMap: Record<string, "CREDIT" | "VACC" | "CVS"> = {
            NEWEBPAY_CREDIT: "CREDIT",
            NEWEBPAY_VACC: "VACC",
            NEWEBPAY_CVS: "CVS",
          };
          const origin = (inputOrigin || "").replace(/\/$/, "");
          await createPayment({
            merchantTradeNo,
            userId,
            relatedType: "shipment",
            relatedId: id,
            amount: String(finalPayableWithFee),
            paymentMethod: "newebpay_" + newebpayMethodMap[paymentMethod].toLowerCase() as any,
            status: "pending",
            paymentGateway: "newebpay",
            frontendOrigin: origin,
          });
          const newebpayOrder = await createNewebpayOrder({
            merchantOrderNo: merchantTradeNo,
            amt: finalPayableWithFee,
            itemDesc: `小跑豬集運單 ${shipmentNo} x${validPkgs.length}件`,
            paymentType: newebpayMethodMap[paymentMethod],
            returnUrl: `${origin}/api/newebpay/return`,
            notifyUrl: `${origin}/api/newebpay/notify`,
            clientBackUrl: `${origin}/dashboard/shipments?payment=result&shipmentNo=${shipmentNo}`,
          });
          newebpayResult = newebpayOrder;
        } catch (e) {
          console.error("[NewebPay Create] Error:", e);
          // Don't fail shipment creation; user can pay later via payment page
        }
      }

      // 11c. If Sinopac payment, create payment record and redirect to payment URL
      let sinopacResult: any = null;
      if (isSinopac && finalPayable > 0) {
        try {
          const { createSinopacOrder } = await import("../services/sinopac");
          const merchantTradeNo = generateTradeNo();
          const sinopacMethodMap: Record<string, "C" | "A"> = {
            SINOPAC_CREDIT: "C",
            SINOPAC_VACC: "A",
          };
          const origin = (inputOrigin || "").replace(/\/$/, "");
          await createPayment({
            merchantTradeNo,
            userId,
            relatedType: "shipment",
            relatedId: id,
            amount: String(finalPayableWithFee),
            paymentMethod: paymentMethod === "SINOPAC_CREDIT" ? "sinopac_credit" : "sinopac_vacc" as any,
            status: "pending",
            paymentGateway: "sinopac",
            frontendOrigin: origin,
          });
          const sinopacOrder = await createSinopacOrder({
            orderNo: merchantTradeNo,
            amount: finalPayableWithFee,
            prdtName: `小跑豬集運單 ${shipmentNo} x${validPkgs.length}件`,
            payType: sinopacMethodMap[paymentMethod],
            returnUrl: `${origin}/payment-result?gateway=sinopac&shipmentNo=${shipmentNo}`,
            backendUrl: `${origin}/api/sinopac/notify`,
          });
          sinopacResult = sinopacOrder;
          // 若為虛擬帳號（ATM）付款，儲存虛擬帳號和截止日到 payment 記錄
          if (sinopacOrder.virtualAccount || sinopacOrder.expireDate) {
            const { getPaymentByMerchantTradeNo: getPayment, updatePayment: updPayment } = await import("../db");
            const pmt = await getPayment(merchantTradeNo);
            if (pmt) {
              const expireDateObj = sinopacOrder.expireDate
                ? new Date(
                    sinopacOrder.expireDate.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")
                  )
                : undefined;
              await updPayment(pmt.id, {
                vAccount: sinopacOrder.virtualAccount || null,
                expireDate: expireDateObj || null,
                sinopacPayToken: sinopacOrder.payToken || null,
              } as any);
            }
          }
        } catch (e) {
          console.error("[Sinopac Create] Error:", e);
          // 豐收款建立訂單失敗時，拋出錯誤讓前端顯示
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: e instanceof Error ? e.message : "豐收款建立訂單失敗，請稍後再試",
          });
        }
      }

      return { id, shipmentNo, totalCost: finalPayable, pointsDiscount, paymentSurcharge, ecpayResult, newebpayResult, sinopacResult };
    }),
  cancel: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), publicReasonCode: z.literal("CUSTOMER_REQUEST_CANCEL").optional() }))
    .mutation(async ({ ctx, input }) => {
      const { cancelShipments } = await import("../services/shipmentCancellation");
      await cancelShipments({ ids: [input.id], single: true, source: "customer_cancel", publicReasonCode: input.publicReasonCode }, { role: "MEMBER", id: ctx.user.id });
      return { success: true };
    }),

  proofReceipt: protectedProcedure.input(z.object({id:z.number().int().positive(),key:proofKeySchema}).strict()).query(({ctx,input}) => paymentProofReceipt(ctx.user.id,{kind:"SHIPMENT",id:input.id},input.key)),
  paymentProgress: protectedProcedure.input(z.object({ id: z.number().int().positive() }).strict()).query(({ctx,input}) => shipmentProofReview(input.id, ctx.user.id)),

  submitProof: protectedProcedure
    .input(z.object({ id: z.number().int().positive(), proofUrl: z.string().url(), origin: z.string().optional(), submissionKey: proofKeySchema.optional(), expectedRevision: proofConditions.expectedRevision.optional(), expectedProofEventId: proofConditions.expectedProofEventId.optional() }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.id);
      if (!shipment || shipment.userId !== ctx.user.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      }
      const result = await writeShipmentProof(input, { role: "MEMBER", id: ctx.user.id }, "SUBMITTED");
      if (!result.operation.applied) return result;
      // Notify admins via LINE push
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const customer = await getUserById(ctx.user.id);
          const customerName = customer?.name || ctx.user.openId || "未知會員";
          const adminMsg = [
            `🧾 新付款憑證上傳`,
            `集運單：${(shipment as any).shipmentNo || input.id}`,
            `客戶：${customerName}`,
            `金額：NT$${Number((shipment as any).totalCost || 0).toLocaleString()}`,
          ].join("\n");
          const siteBaseForProof = await getSiteUrl();
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "payment_proof_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `${siteBaseForProof}/admin/transfers`,
            }).catch(err => console.error("[LINE Push] Admin payment proof notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin payment proof notify error:", err);
      }
      return result;
    }),

  batchCancel: protectedProcedure
    .input(z.object({ ids: z.array(z.number().int().positive()).min(1).max(50), publicReasonCode: z.literal("CUSTOMER_REQUEST_CANCEL").optional() }))
    .mutation(async ({ ctx, input }) => {
      const { cancelShipments } = await import("../services/shipmentCancellation");
      return { success: true, ...await cancelShipments({ ids: input.ids, source: "customer_batch_cancel", publicReasonCode: input.publicReasonCode }, { role: "MEMBER", id: ctx.user.id }) };
    }),

  // 重新取得綠界付款連結（對於 PENDING_PAYMENT 狀態的集運單）
  retryEcpayPayment: protectedProcedure
    .input(z.object({
      shipmentId: z.number(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.shipmentId);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (shipment.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限" });
      if (shipment.status !== "PENDING_PAYMENT") throw new TRPCError({ code: "BAD_REQUEST", message: "此集運單不需要付款或已完成付款" });
      await assertLegacyShipmentRetryAllowed(input.shipmentId, { role: "MEMBER", id: ctx.user.id });
      assertSeaSettlementReady(shipment);

      const paymentMethodRaw = (shipment as any).paymentMethod as string;
      const ecpayChoosePayment: Record<string, "Credit" | "ATM" | "CVS"> = {
        ECPAY_CREDIT: "Credit",
        ECPAY_ATM: "ATM",
        ECPAY_CVS: "CVS",
      };
      if (!ecpayChoosePayment[paymentMethodRaw]) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此集運單的付款方式不支援重新付款" });
      }

      const totalCost = Number(shipment.totalCost) || 0;
      if (totalCost <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "集運單金額異常" });

      // 讀取線上支付手續費設定
      const featureConfigSettingEcpay = await getSettingByKey("feature_config");
      const featureConfigEcpay = parseSetting(featureConfigSettingEcpay?.value, { ecpayFeeRate: 0.03 });
      const ecpayFeeRateRetry: number = Number(featureConfigEcpay.ecpayFeeRate ?? 0.03);
      const ecpaySurcharge = Math.round(totalCost * ecpayFeeRateRetry);
      const totalCostWithFee = totalCost + ecpaySurcharge;

      const merchantTradeNo = generateTradeNo();
      const ecpayOrigin = input.origin.replace(/\/$/, "");
      await createPayment({
        merchantTradeNo,
        userId: ctx.user.id,
        relatedType: "shipment",
        relatedId: input.shipmentId,
        amount: String(totalCostWithFee),
        paymentMethod: paymentMethodRaw === "ECPAY_CREDIT" ? "credit_card" : paymentMethodRaw === "ECPAY_ATM" ? "atm" : "cvs_code",
        status: "pending",
        frontendOrigin: ecpayOrigin,
      });

      const returnUrl = `${ecpayOrigin}/api/ecpay/return`;
      const clientBackUrl = `${ecpayOrigin}/dashboard/shipments?payment=result&shipmentNo=${shipment.shipmentNo}`;
      const orderResultUrl = `${ecpayOrigin}/api/ecpay/result`;
      const paymentInfoUrl = `${ecpayOrigin}/api/ecpay/payment-info`;

      const ecpayOrder = await createPaymentOrder({
        merchantTradeNo,
        totalAmount: totalCostWithFee,
        tradeDesc: `小跑豬物流集運單 ${shipment.shipmentNo}`,
        itemName: `集運單 ${shipment.shipmentNo}`,
        returnUrl,
        clientBackUrl,
        orderResultUrl,
        paymentInfoUrl,
        choosePayment: ecpayChoosePayment[paymentMethodRaw],
        expireDate: paymentMethodRaw === "ECPAY_ATM" ? 3 : undefined,
      });

      return { ecpayResult: ecpayOrder };
    }),

  // ─── 重新發起藍新金流付款 ───
  retryNewebpayPayment: protectedProcedure
    .input(z.object({
      shipmentId: z.number(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const shipment = await getShipmentById(input.shipmentId);
      if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
      if (shipment.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限" });
      if (shipment.status !== "PENDING_PAYMENT") throw new TRPCError({ code: "BAD_REQUEST", message: "此集運單不需要付款或已完成付款" });
      await assertLegacyShipmentRetryAllowed(input.shipmentId, { role: "MEMBER", id: ctx.user.id });
      assertSeaSettlementReady(shipment);

      const paymentMethodRaw = (shipment as any).paymentMethod as string;
      const newebpayMethodMap: Record<string, "CREDIT" | "VACC" | "CVS"> = {
        NEWEBPAY_CREDIT: "CREDIT",
        NEWEBPAY_VACC: "VACC",
        NEWEBPAY_CVS: "CVS",
      };
      if (!newebpayMethodMap[paymentMethodRaw]) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "此集運單的付款方式不支援藍新金流重新付款" });
      }

      const totalCost = Number(shipment.totalCost) || 0;
      if (totalCost <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "集運單金額異常" });

      // 讀取線上支付手續費設定
      const featureConfigSettingNbp = await getSettingByKey("feature_config");
      const featureConfigNbp = parseSetting(featureConfigSettingNbp?.value, { ecpayFeeRate: 0.03, newebpayFeeRate: 0.02 });
      const nbpFeeRate: number = Number(featureConfigNbp.newebpayFeeRate ?? featureConfigNbp.ecpayFeeRate ?? 0.02);
      const nbpSurcharge = Math.round(totalCost * nbpFeeRate);
      const totalCostWithNbpFee = totalCost + nbpSurcharge;

      const merchantTradeNo = generateTradeNo();
      const newebpayType = newebpayMethodMap[paymentMethodRaw];
      const origin = input.origin.replace(/\/$/, "");
      await createPayment({
        merchantTradeNo,
        userId: ctx.user.id,
        relatedType: "shipment",
        relatedId: input.shipmentId,
        amount: String(totalCostWithNbpFee),
        paymentMethod: ("newebpay_" + newebpayType.toLowerCase()) as any,
        status: "pending",
        paymentGateway: "newebpay",
        frontendOrigin: origin,
      });
      const newebpayOrder = await createNewebpayOrder({
        merchantOrderNo: merchantTradeNo,
        amt: totalCostWithNbpFee,
        itemDesc: `小跑豬集運單 ${shipment.shipmentNo}`,
        paymentType: newebpayType,
        returnUrl: `${origin}/api/newebpay/return`,
        notifyUrl: `${origin}/api/newebpay/notify`,
        clientBackUrl: `${origin}/dashboard/shipments?payment=result&shipmentNo=${shipment.shipmentNo}`,
      });

      return { newebpayResult: newebpayOrder };
    }),
});
