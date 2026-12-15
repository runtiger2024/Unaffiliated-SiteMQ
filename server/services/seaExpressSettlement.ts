import { seaFundingSnapshot } from "./seaExpressFunding";
import { TRPCError } from "@trpc/server";
import { makeShipmentRewardSplit } from "./agentRewardBusinessBridge";
import { savedPointsSnapshot } from "./shipmentPointsMath";
import { BILLING_MODE_CONFLICT_MESSAGE } from "../../shared/billingModeConflict";
import { z } from "zod";
import { buildTransportProtectionSnapshot, protectionFeeLabel, type TransportProtectionSelection } from "../../shared/transportProtectionService";
import { transportProtectionSelectionSchema } from "../../shared/transportProtectionSchemas";
import type { Package, Shipment } from "../../drizzle/schema";
import {
  calculateSeaExpressPackedUnit, isSeaExpressCategory, resolveSeaExpressRules,
  type SeaExpressPackedUnitResult,
} from "../../shared/seaExpress";
import { normalizeRateConfig, applyMembershipFreightPricing, membershipPricingCents, makeCheckoutBenefitBasis, type MembershipFreightPricing, type NormalizedRateConfig } from "./pricing";

export const SEA_PACKING_REQUIRED_NOTICE = "海快待打包核對：來源箱不是最後出貨外箱，須由倉庫確認每個終包的長寬高、含包材整包總實重及來源分組後才可付款或開票。";
const positive = z.number().finite().positive();
const sourceReferenceSchema = z.object({ packageId: z.number().int().positive(), sourceBoxNumber: z.number().int().positive() }).strict();
export const finalShipmentPackedUnitSchema = z.object({
  id: z.string().trim().min(1).max(64),
  packingUnit: z.literal("final_packed_unit"),
  measurementStatus: z.literal("measured"),
  length: positive, width: positive, height: positive, weight: positive,
  sources: z.array(sourceReferenceSchema).min(1).max(500),
}).strict();
export const confirmSeaExpressPackingSchema = z.object({
  shipmentId: z.number().int().positive(), expectedRevision: z.number().int().positive(),
  warehouseId: z.number().int().positive().optional(),
  packedUnits: z.array(finalShipmentPackedUnitSchema).min(1).max(200),
  note: z.string().trim().min(1).max(500),
}).strict();
export type FinalShipmentPackedUnit = z.infer<typeof finalShipmentPackedUnitSchema>;
export interface ShipmentSeaSource {
  packageId: number; sourceBoxNumber: number; category: string;
  weight: number | null; trackingNumber: string; productName: string;
}
export interface ShipmentSeaService { id: string; name: string; price: number; transportProtection?: TransportProtectionSelection }
export interface SeaSettlementContext {
  version: 398; mode: "sea_express"; ratesSnapshot: NormalizedRateConfig;
  discountRate: number; deliveryRate: number; deliveryLocationName?: string;
  additionalServiceItems: ShipmentSeaService[]; sources: ShipmentSeaSource[];
  membershipPricing?: MembershipFreightPricing;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function boxesFrom(value: unknown): Record<string, unknown>[] {
  if (typeof value === "string") { try { return boxesFrom(JSON.parse(value)); } catch { return []; } }
  return Array.isArray(value) ? value.map(record) : [];
}
function sourceWeight(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
function sourceKey(source: Pick<ShipmentSeaSource, "packageId" | "sourceBoxNumber">): string {
  return `${source.packageId}:${source.sourceBoxNumber}`;
}
/** The manifest remains source-only. No dimensions are copied or reconstructed here. */
export function shipmentSeaSources(pkgs: readonly Pick<Package, "id" | "arrivedBoxesJson" | "billingCategory" | "trackingNumber" | "productName">[], rates: NormalizedRateConfig): ShipmentSeaSource[] | null {
  const sources: ShipmentSeaSource[] = [];
  const flags: boolean[] = [];
  for (const pkg of pkgs) {
    const boxes = boxesFrom(pkg.arrivedBoxesJson);
    const rows = boxes.length ? boxes : [{}];
    rows.forEach((box, index) => {
      const category = typeof box.type === "string" && box.type.trim() ? box.type.trim() : pkg.billingCategory ?? "general";
      flags.push(isSeaExpressCategory(rates.categories[category]));
      sources.push({
        packageId: pkg.id,
        sourceBoxNumber: Math.max(1, Math.floor(Number(box.boxNumber ?? box.boxNo ?? index + 1) || index + 1)),
        category, weight: sourceWeight(box.weight), trackingNumber: pkg.trackingNumber, productName: pkg.productName,
      });
    });
  }
  if (!flags.some(Boolean)) return null;
  if (!flags.every(Boolean)) throw new TRPCError({ code: "BAD_REQUEST", message: BILLING_MODE_CONFLICT_MESSAGE });
  if (new Set(sources.map(sourceKey)).size !== sources.length) throw new TRPCError({ code: "BAD_REQUEST", message: "來源箱編號重複，請倉庫先核對來源資料。" });
  return sources;
}
export function createSeaSettlementContext(pkgs: Parameters<typeof shipmentSeaSources>[0], rates: NormalizedRateConfig, deliveryRate: number, discountRate: number, deliveryLocationName?: string, additionalServiceItems: ShipmentSeaService[] = []): SeaSettlementContext | null {
  const sources = shipmentSeaSources(pkgs, rates);
  if (!sources) return null;
  if (![deliveryRate, discountRate].every(value => Number.isFinite(value) && value >= 0) || discountRate > 1) throw new TRPCError({ code: "BAD_REQUEST", message: "海快配送費率或會員折扣設定無效。" });
  return { version: 398, mode: "sea_express", ratesSnapshot: structuredClone(rates), deliveryRate, discountRate, deliveryLocationName, additionalServiceItems: structuredClone(additionalServiceItems), sources };
}
export function pendingSeaSettlement(context: SeaSettlementContext) {
  return {
    totalCost: null, totalCbm: null, totalActualWeight: null, totalVolumetricCai: null,
    longestSide: 0, oversizedTier: "none", additionalServicesCost: 0,
    mode: "sea_express" as const, measurementStatus: "packing_required" as const,
    requiresFinalPackingMeasurement: true, packingNotice: SEA_PACKING_REQUIRED_NOTICE,
    breakdown: {
      reportTitle: "海快待打包核對", mode: "sea_express", settlementVersion: 398,
      ...(context.membershipPricing?.integerCheckoutRule?{integerCheckoutRule:context.membershipPricing.integerCheckoutRule}:{}),
      measurementStatus: "packing_required", requiresFinalPackingMeasurement: true,
      packingNotice: SEA_PACKING_REQUIRED_NOTICE, seaSettlementContext: context,
      packages: context.sources.map(source => ({ ...source, note: "來源箱（非最終外箱）", finalFee: null })),
      subtotal: null, minChargeDiff: null, surcharges: [] as Array<{ name: string; amount: number; reason: string }>, finalTotal: null,
    },
  };
}
/** Only V398 snapshots are examined. Historical quotes/paid shipments are never recalculated. */
export function readSeaSettlementContext(value: unknown): SeaSettlementContext | null {
  const data = record(value);
  if (data.mode !== "sea_express" || data.settlementVersion !== 398) return null;
  const context = record(data.seaSettlementContext);
  if (context.version !== 398 || context.mode !== "sea_express" || !Array.isArray(context.sources) || !Array.isArray(context.additionalServiceItems)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "海快結算快照不完整，請聯絡客服核對。" });
  const sources = context.sources.map(value => {
    const source = record(value);
    if (!Number.isSafeInteger(source.packageId) || Number(source.packageId) <= 0 || !Number.isSafeInteger(source.sourceBoxNumber) || Number(source.sourceBoxNumber) <= 0 || typeof source.category !== "string" || typeof source.trackingNumber !== "string" || typeof source.productName !== "string") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "海快來源快照無效。" });
    return { packageId: Number(source.packageId), sourceBoxNumber: Number(source.sourceBoxNumber), category: source.category, weight: sourceWeight(source.weight), trackingNumber: source.trackingNumber, productName: source.productName };
  });
  const additionalServiceItems = context.additionalServiceItems.map(value => {
    const service = record(value);
    if (typeof service.id !== "string" || typeof service.name !== "string" || typeof service.price !== "number" || !Number.isFinite(service.price) || service.price < 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "海快附加服務快照無效。" });
    const protection = service.transportProtection === undefined ? undefined : transportProtectionSelectionSchema.parse(service.transportProtection);
    if (protection && (String(protection.config.serviceItemId) !== service.id || service.price !== 0)) throw new TRPCError({code:"PRECONDITION_FAILED",message:"海快保障選取快照無效"});
    return { id: service.id, name: service.name, price: service.price, ...(protection ? {transportProtection:protection} : {}) };
  });
  const discountRate = Number(context.discountRate), deliveryRate = Number(context.deliveryRate);
  if (!Number.isFinite(discountRate) || discountRate < 0 || discountRate > 1 || !Number.isFinite(deliveryRate) || deliveryRate < 0 || sources.length === 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "海快費率快照無效。" });
  return { version: 398, mode: "sea_express", sources, ratesSnapshot: normalizeRateConfig(context.ratesSnapshot), discountRate, deliveryRate, additionalServiceItems, ...(context.membershipPricing ? {membershipPricing: context.membershipPricing as MembershipFreightPricing} : {}), ...(typeof context.deliveryLocationName === "string" ? { deliveryLocationName: context.deliveryLocationName } : {}) };
}
export interface VerifiedSeaSettlement {
  finalTotal: number;
  context: SeaSettlementContext;
  packedUnits: FinalShipmentPackedUnit[];
  packingVerification: { source: "warehouse_admin"; actorUserId: number; warehouseId: number; measuredAt: string; note: string; confirmedRevision: number };
}
export function isV398SeaExpressSnapshot(value: unknown): boolean {
  const data = record(value);
  return data.mode === "sea_express" && data.settlementVersion === 398;
}
/** Persistence identity ONLY for shipments.totalWeight/totalCbm/totalCai:
 * schema.ts declares these non-monetary aggregates as PostgreSQL real (binary32).
 * pg's shortest decimal readback need not equal the canonical JS double, but
 * must encode exactly the same finite real. Reject overflow and nonzero
 * underflow before comparing; do not coerce values or use a numeric tolerance.
 * Never apply this contract to money or the original JSON measurement evidence.
 */
function matchesPersistedSeaMeasurementReal(actual: unknown, expected: number): boolean {
  if (typeof actual !== "number" || !Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  const storedReal = Math.fround(actual), canonicalReal = Math.fround(expected);
  if (!Number.isFinite(storedReal) || !Number.isFinite(canonicalReal)) return false;
  if ((actual !== 0 && storedReal === 0) || (expected !== 0 && canonicalReal === 0)) return false;
  return storedReal === canonicalReal;
}
/** Validate frozen evidence, never reprice from live settings or mutate historical data. */
export function assertSeaSettlementReady(shipment: Pick<Shipment, "breakdownJson"> & Partial<Pick<Shipment, "totalCost" | "warehouseId" | "revision" | "packageCount" | "totalWeight" | "totalCbm" | "totalCai" | "id" | "userId" | "pointsUsed" | "pointsDiscount">>): VerifiedSeaSettlement | null {
  const data = record(shipment.breakdownJson);
  if (!isV398SeaExpressSnapshot(data)) return null;
  const invalid = (): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message: SEA_PACKING_REQUIRED_NOTICE }); };
  if (data.measurementStatus !== "measured" || data.requiresFinalPackingMeasurement !== false || data.packingUnit !== "final_packed_unit" || typeof data.finalTotal !== "number" || !Number.isFinite(data.finalTotal) || data.finalTotal < 0 || shipment.totalCost !== data.finalTotal && !savedPointsSnapshot(shipment) && !seaFundingSnapshot(shipment as Shipment)) return invalid();
  const verification = z.object({ source: z.literal("warehouse_admin"), actorUserId: z.number().int().positive(), warehouseId: z.number().int().positive(), measuredAt: z.string().datetime(), note: z.string().trim().min(1).max(500), confirmedRevision: z.number().int().min(2) }).safeParse(data.packingVerification);
  const warehouse = record(data.warehouseSnapshot);
  if (!verification.success || verification.data.warehouseId !== shipment.warehouseId || warehouse.id !== shipment.warehouseId || !Number.isSafeInteger(shipment.revision) || verification.data.confirmedRevision > Number(shipment.revision)) return invalid();
  if (["code", "name", "recipient", "phone", "address"].some(key => typeof warehouse[key] !== "string" || !String(warehouse[key]).trim()) || typeof warehouse.postalCode !== "string") return invalid();
  try {
    const context = readSeaSettlementContext(data);
    if (!context || new Set(context.sources.map(sourceKey)).size !== context.sources.length || new Set(context.sources.map(s => s.packageId)).size !== shipment.packageCount) return invalid();
    const sourceSchema = z.object({ packageId: z.number().int().positive(), sourceBoxNumber: z.number().int().positive(), category: z.string().trim().min(1), weight: z.number().finite().nonnegative().nullable(), trackingNumber: z.string(), productName: z.string() });
    if (!z.array(sourceSchema).min(1).safeParse(record(data.seaSettlementContext).sources).success) return invalid();
    // Normalization is not evidence: every used frozen category/rule must already be explicit and valid.
    const frozen = record(record(data.seaSettlementContext).ratesSnapshot);
    if (typeof record(data.seaSettlementContext).discountRate !== "number" || typeof record(data.seaSettlementContext).deliveryRate !== "number") return invalid();
    const global = record(frozen.seaExpress), categories = record(frozen.categories);
    for (const source of context.sources) {
      const category = record(categories[source.category]);
      if (category.pricingMode !== "sea_express" || typeof category.weightRate !== "number" || !Number.isFinite(category.weightRate) || category.weightRate < 0) return invalid();
      for (const key of ["volumeDivisor", "minWeightForFreeDelivery", "underweightDeliveryFee", "maxPackedWeight", "transferBoardThresholdCai", "caiVolumeDivisor"] as const) {
        const value = record(category.seaExpress)[key] ?? global[key];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (["volumeDivisor", "maxPackedWeight", "caiVolumeDivisor"].includes(key) && value === 0)) return invalid();
      }
    }
    if (typeof global.minimumCharge !== "number" || !Number.isFinite(global.minimumCharge) || global.minimumCharge < 0 || !Array.isArray(data.packages)) return invalid();
    const packedUnits = data.packages.map(value => {
      const unit = record(value);
      if (!Array.isArray(unit.sourceBoxes)) return invalid();
      return finalShipmentPackedUnitSchema.parse({ id: unit.id, packingUnit: unit.packingUnit, measurementStatus: unit.measurementStatus, length: unit.length, width: unit.width, height: unit.height, weight: unit.weight, sources: unit.sourceBoxes.map(value => { const source = record(value); return { packageId: source.packageId, sourceBoxNumber: source.sourceBoxNumber }; }) });
    });
    const replay = calculateConfirmedSeaSettlement(context, packedUnits);
    if (replay.totalCost !== data.finalTotal || !matchesPersistedSeaMeasurementReal(shipment.totalWeight, replay.totalActualWeight) || !matchesPersistedSeaMeasurementReal(shipment.totalCbm, replay.totalCbm) || !matchesPersistedSeaMeasurementReal(shipment.totalCai, replay.totalVolumetricCai)) return invalid();
    // Compare canonical evidence fields recursively, independently of JSON key order.
    const matches = (expected: unknown, actual: unknown): boolean => {
      if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length && expected.every((value, index) => matches(value, actual[index]));
      if (expected !== null && typeof expected === "object") return Object.entries(record(expected)).every(([key, value]) => matches(value, record(actual)[key]));
      return expected === actual;
    };
    for (const key of ["packages", "subtotal", "minChargeDiff", "minimumCharge", "totalDeliveryFee", "totalVolumeCbm", "remoteFee", "surcharges", "levelInfo", "transferBoardWarning", "transferBoardFee"] as const) if (!matches(replay.breakdown[key], data[key])) return invalid();
    if (replay.breakdown.transportProtectionService && !matches(replay.breakdown.transportProtectionService, data.transportProtectionService)) return invalid();
    return { finalTotal: data.finalTotal, context, packedUnits, packingVerification: verification.data };
  } catch { return invalid(); }
}
export function assertSeaPackingEditable(shipment: Shipment, hasPayment: boolean): void {
  if (shipment.status !== "PENDING_PAYMENT" || shipment.paymentProof || shipment.paymentProofUploadedAt || shipment.transactionId || shipment.completedAt || shipment.invoiceNumber || shipment.invoiceDate || shipment.invoiceStatus || hasPayment || Number(shipment.pointsUsed ?? 0) !== 0 || Number(shipment.pointsDiscount ?? 0) !== 0) throw new TRPCError({ code: "CONFLICT", message: "海快終包量測僅限未付款、未核款、未開票且未建立付款單的待核對集運單；歷史付費單不可回算。" });
}
export function calculateConfirmedSeaSettlement(context: SeaSettlementContext, packedUnits: readonly FinalShipmentPackedUnit[]) {
  const units = z.array(finalShipmentPackedUnitSchema).min(1).parse(packedUnits);
  if (new Set(units.map(unit => unit.id)).size !== units.length) throw new TRPCError({ code: "BAD_REQUEST", message: "最終出貨包 ID 不可重複。" });
  const sourceByKey = new Map(context.sources.map(source => [sourceKey(source), source]));
  const allocated = new Set<string>();
  const packages: Array<SeaExpressPackedUnitResult & { sourceBoxes: ShipmentSeaSource[]; type: string }> = units.map(unit => {
    const sourceBoxes = unit.sources.map(reference => {
      const key = sourceKey(reference), source = sourceByKey.get(key);
      if (!source || allocated.has(key)) throw new TRPCError({ code: "BAD_REQUEST", message: "每個來源箱須恰好分配到一個真正出貨包，不可重複或引用別單包裹。" });
      allocated.add(key);
      return source;
    });
    const category = sourceBoxes[0].category;
    if (sourceBoxes.some(source => source.category !== category) || !isSeaExpressCategory(context.ratesSnapshot.categories[category])) throw new TRPCError({ code: "BAD_REQUEST", message: "每個海快終包的來源須屬同一明確海快類別，其他海運不可混入。" });
    const knownWeight = sourceBoxes.reduce((sum, source) => sum + (source.weight ?? 0), 0);
    if (unit.weight < knownWeight) throw new TRPCError({ code: "BAD_REQUEST", message: "含包材整包總實重不可低於已知來源箱總實重，請重新核對。" });
    const categoryRate = context.ratesSnapshot.categories[category];
    try {
      const { sources: references, ...measurement } = unit;
      return { ...calculateSeaExpressPackedUnit(measurement, resolveSeaExpressRules(context.ratesSnapshot.seaExpress, categoryRate), categoryRate.weightRate), sourceBoxes, type: categoryRate.name };
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "海快終包量測無效" });
    }
  });
  if (allocated.size !== sourceByKey.size) throw new TRPCError({ code: "BAD_REQUEST", message: "終包分組漏掉來源箱，請完整核對。" });
  const totalFreight = packages.reduce((sum, unit) => sum + unit.freight, 0);
  const totalDeliveryFee = packages.reduce((sum, unit) => sum + unit.deliveryFee, 0);
  const minimumCharge = context.ratesSnapshot.seaExpress.minimumCharge;
  if (!Number.isFinite(minimumCharge) || minimumCharge < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "海快整筆最低消費設定無效。" });
  const minChargeDiff = Math.max(0, minimumCharge - totalFreight);
  const totalCbmRaw = packages.reduce((sum, unit) => sum + unit.volumeCbm, 0);
  const remoteFee = Math.round(totalCbmRaw * context.deliveryRate);
  const protectedItems = context.additionalServiceItems.filter(service => service.transportProtection);
  if (protectedItems.length > 1) throw new TRPCError({code:"BAD_REQUEST",message:"運輸保障不可重複計費"});
  const protectionSnapshot = protectedItems[0]?.transportProtection ? buildTransportProtectionSnapshot(protectedItems[0].transportProtection, protectedItems[0].name, totalFreight) : null;
  const additionalServicesCost = context.additionalServiceItems.filter(service => !service.transportProtection).reduce((sum, service) => sum + service.price, 0) + (protectionSnapshot?.feeMoneyCents ?? 0) / 100;
  const rawTotal = totalFreight + minChargeDiff + totalDeliveryFee + remoteFee;
  const legacyDiscountedShipping = Math.round(rawTotal * context.discountRate);
  const membershipQuote=context.membershipPricing?.benefit ? applyMembershipFreightPricing({eligibleMainCents:membershipPricingCents(totalFreight),legacyDiscountedShippingCents:membershipPricingCents(legacyDiscountedShipping),ordinaryDiscountRate:context.discountRate,pricing:context.membershipPricing}) : null;
  const discountedShipping=membershipQuote ? membershipQuote.payableShippingCents/100 : legacyDiscountedShipping;
  const savedAmount = rawTotal - discountedShipping;
  const totalCost = discountedShipping + additionalServicesCost;
  if (![totalFreight, totalDeliveryFee, totalCbmRaw, remoteFee, additionalServicesCost, totalCost].every(Number.isFinite)) throw new TRPCError({ code: "BAD_REQUEST", message: "海快金額或體積超出可計算範圍，請重新核對。" });
  const surcharges: Array<{ name: string; amount: number; reason: string }> = [];
  if (minChargeDiff > 0) surcharges.push({ name: "海快低消補足", amount: minChargeDiff, reason: `整筆海快運費未達最低消費 $${minimumCharge}` });
  if (totalDeliveryFee > 0) surcharges.push({ name: "海快小包派送費", amount: totalDeliveryFee, reason: "逐個最後出貨包依整包總實重判定；不是來源商品逐件" });
  if (remoteFee > 0) surcharges.push({ name: context.deliveryLocationName ? `偏遠地區派送 (${context.deliveryLocationName})` : "偏遠地區派送費", amount: remoteFee, reason: "最終外箱實際體積 (CBM) x 費率" });
  for (const service of context.additionalServiceItems) if (!service.transportProtection && service.price > 0) surcharges.push({ name: `附加服務：${service.name}`, amount: service.price, reason: "附加服務費用" });
  if (protectionSnapshot && protectionSnapshot.feeMoneyCents > 0) surcharges.push({ name: protectionFeeLabel(protectionSnapshot), amount: protectionSnapshot.feeMoneyCents / 100, reason: "純基本運費比例；不含低消、派送及偏遠費", transportProtectionServiceId: protectionSnapshot.config.serviceItemId } as typeof surcharges[number]);
  if (savedAmount > 0) surcharges.push({ name: "會員等級優惠", amount: -savedAmount, reason: `等級折扣 ${Math.round((1 - context.discountRate) * 100)}% off` });
  const originalSplit=makeShipmentRewardSplit({mainBeforeDiscount:totalFreight+minChargeDiff,excludedBeforeDiscount:totalDeliveryFee+remoteFee,additionalServicesCost,discountRate:context.discountRate,totalCost:legacyDiscountedShipping+additionalServicesCost});
  return {
    totalCost, totalCbm: Number(totalCbmRaw.toFixed(2)), totalActualWeight: Number(packages.reduce((sum, unit) => sum + unit.weight, 0).toFixed(2)),
    totalVolumetricCai: packages.reduce((sum, unit) => sum + unit.volumeCai, 0),
    longestSide: Math.max(...packages.flatMap(unit => [unit.length, unit.width, unit.height])), oversizedTier: "none", additionalServicesCost,
    mode: "sea_express" as const, measurementStatus: "measured" as const, requiresFinalPackingMeasurement: false,
    breakdown: {
      ...(context.membershipPricing?.integerCheckoutRule?{integerCheckoutRule:context.membershipPricing.integerCheckoutRule}:{}),
      reportTitle: "海快費用明細", mode: "sea_express", settlementVersion: 398, measurementStatus: "measured", requiresFinalPackingMeasurement: false,
      packingUnit: "final_packed_unit", chargeableFormula: "max(最終外箱長×寬×高÷動態材積重除數,含包材整包總實重)×現有每公斤單價",
      deliveryFeeBasis: "packed_unit_actual_weight", seaSettlementContext: context,
      packages, subtotal: totalFreight, minChargeDiff, minimumCharge, totalDeliveryFee, totalVolumeCbm: totalCbmRaw, remoteFee,
      checkoutBenefitBasis: makeCheckoutBenefitBasis({mainKnown:true,mainBeforeDiscount:totalFreight,excludedBeforeDiscount:minChargeDiff+totalDeliveryFee+remoteFee,ordinaryDiscountRate:context.discountRate,legacyDiscountedShipping,additionalServicesCost,totalCost,membershipQuote}),
      agentRewardFinancialSplit: membershipQuote && originalSplit ? {...originalSplit,mainShippingMoneyCents:originalSplit.mainShippingMoneyCents-membershipQuote.additionalDiscountCents,totalMoneyCents:membershipPricingCents(totalCost)} : originalSplit,
      ...(membershipQuote ? {businessMembershipPricing:membershipQuote} : {}),
      ...(protectionSnapshot ? {transportProtectionService:protectionSnapshot} : {}),
      surcharges, levelInfo: { discountRate: context.discountRate, savedAmount }, finalTotal: totalCost,
      transferBoardWarning: packages.some(unit => unit.transferBoardWarning), transferBoardFee: null,
    },
  };
}
export function assertSeaSourcesUnchanged(context: SeaSettlementContext, current: Parameters<typeof shipmentSeaSources>[0]): void {
  const now = shipmentSeaSources(current, context.ratesSnapshot);
  const comparable = (rows: ShipmentSeaSource[]) => rows.map(({ packageId, sourceBoxNumber, category, weight }) => ({ packageId, sourceBoxNumber, category, weight })).sort((a, b) => sourceKey(a).localeCompare(sourceKey(b)));
  if (!now || JSON.stringify(comparable(now)) !== JSON.stringify(comparable(context.sources))) throw new TRPCError({ code: "CONFLICT", message: "來源箱分類或重量已變動，請取消待核對草稿後重新建立。" });
}
