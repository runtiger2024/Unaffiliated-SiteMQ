import { TRPCError } from "@trpc/server";
import { asc, eq, and } from "drizzle-orm";
import { activityLogs, invoices, packages, payments, shipmentStatusEvents, warehouses } from "../../drizzle/schema";
import { withTransaction } from "../db";
import { publicWarehouse } from "../../shared/warehouse";
import { lockShipmentRow, validateShipmentStatusSources, type ShipmentTx } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import {
  assertSeaPackingEditable, assertSeaSourcesUnchanged, calculateConfirmedSeaSettlement,
  confirmSeaExpressPackingSchema, readSeaSettlementContext,
} from "./seaExpressSettlement";
import type { z } from "zod";
import { assertNoNewQuoteBypass } from "./completeStageInspection";

export async function confirmSeaExpressPacking(input: z.infer<typeof confirmSeaExpressPackingSchema>, actor: { id: number; email: string | null }) {
  const parsed = confirmSeaExpressPackingSchema.parse(input);
  return withTransaction(async tx => {
    const shipment = await lockShipmentRow(tx, parsed.shipmentId);
    await assertNoNewQuoteBypass(tx);
    if (shipment.revision !== parsed.expectedRevision) throw new TRPCError({ code: "CONFLICT", message: "REVISION_CONFLICT" });
    const context = readSeaSettlementContext(shipment.breakdownJson);
    if (!context) throw new TRPCError({ code: "BAD_REQUEST", message: "僅 V398 明確海快待核對單可使用終包覆核；其他海運與歷史快照不可改。" });
    const paid = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
    const invoiceRows = await tx.select().from(invoices).where(eq(invoices.shipmentId, shipment.id)).for("update");
    assertSeaPackingEditable(shipment, paid.length > 0 || invoiceRows.length > 0);
    if (shipment.warehouseId === null || parsed.warehouseId !== undefined && parsed.warehouseId !== shipment.warehouseId) throw new TRPCError({ code: "BAD_REQUEST", message: "可信海快量測須指定原綁定作業倉庫；無倉庫或跨倉資料不可直接覆核。" });
    await validateShipmentStatusSources(tx, shipment);
    const sourcePackages: (typeof packages.$inferSelect)[] = await tx.select().from(packages).where(eq(packages.shipmentId, shipment.id)).orderBy(asc(packages.id)).for("update");
    if (sourcePackages.length !== shipment.packageCount || sourcePackages.some(pkg => pkg.userId !== shipment.userId || pkg.warehouseId !== shipment.warehouseId || !["SHIPPED", "IN_SHIPMENT"].includes(pkg.status))) throw new TRPCError({ code: "CONFLICT", message: "SOURCE_EVIDENCE_REQUIRED" });
    assertSeaSourcesUnchanged(context, sourcePackages);
    const result = calculateConfirmedSeaSettlement(context, parsed.packedUnits);
    const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, shipment.warehouseId)).for("share");
    if (!warehouse?.isActive) throw new TRPCError({ code: "CONFLICT", message: "SHIPMENT_WAREHOUSE_UNAVAILABLE" });
    const measuredAt = new Date();
    const breakdown = {
      ...result.breakdown, warehouseSnapshot: publicWarehouse(warehouse),
      packingVerification: { source: "warehouse_admin", actorUserId: actor.id, warehouseId: shipment.warehouseId, measuredAt: measuredAt.toISOString(), note: parsed.note, confirmedRevision: shipment.revision + 1 },
    };
    const write = await updateShipmentLocked(tx, shipment.id, {
      totalCost: result.totalCost, totalWeight: result.totalActualWeight, totalCbm: result.totalCbm, totalCai: result.totalVolumetricCai,
      paymentMethod: "TRANSFER", paymentSurcharge: "0", breakdownJson: breakdown,
    }, { expectedRevision: parsed.expectedRevision, expectedStatus: "PENDING_PAYMENT", actorUserId: actor.id, source: "sea_packing_verified", reason: parsed.note });
    await (await import("./piggyCoinsDailyBudget")).reviseDailyShipmentQuoteTx(tx, write.after, {reason:"SEA_PACKING_QUOTE"});
    // No provider call. Payment amount and trusted measurement snapshot commit together.
    if (result.totalCost > 0) await tx.insert(payments).values({ merchantTradeNo: `TRANSFER-${shipment.shipmentNo}`, userId: shipment.userId, relatedType: "shipment", relatedId: shipment.id, amount: String(result.totalCost), paymentMethod: "transfer", status: "pending" });
    await tx.insert(shipmentStatusEvents).values({ shipmentId: shipment.id, userId: shipment.userId, previousStatus: shipment.status, status: shipment.status, source: "sea_packing_verified", actorUserId: actor.id, reason: parsed.note, action: "SEA_PACKING_VERIFIED", shipmentRevision: write.after.revision, dedupeKey: `sea_packing_${write.after.revision}`, metadata: { packedUnits: parsed.packedUnits, warehouseId: shipment.warehouseId, measuredAt: measuredAt.toISOString() } });
    await tx.insert(activityLogs).values({ userId: actor.id, userEmail: actor.email ?? "", action: "CONFIRM_SEA_EXPRESS_PACKING", targetId: String(shipment.id), details: JSON.stringify({ beforeRevision: shipment.revision, revision: write.after.revision, totalCost: result.totalCost, packedUnits: parsed.packedUnits, note: parsed.note }) });
    return { shipmentId: shipment.id, revision: write.after.revision, ...result, breakdown };
  });
}
