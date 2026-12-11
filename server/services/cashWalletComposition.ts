import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { payments, systemSettings } from "../../drizzle/schema";
import {
  configureCashWalletIntegration,
  type CashWalletIntegration,
} from "./cashWallet";
import { cashHash, cashObject } from "./cashWalletMath";
import {
  readShipmentCashFundingTx,
  assertFullCashPaidEvidence,
} from "./cashWalletFunding";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { captureFullCashOriginalHooks } from "./cashFundingHooks";
import { recordSeaFullCashPaidIntentTx } from "./seaExpressFinancialGuard";

/** Composition-owned configuration; no HTTP callback, preview write or test-mode bypass. */
export const canonicalCashWalletIntegration: CashWalletIntegration = {
  async assertWriteEnabledTx({ tx }) {
    const rows = await tx
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, "feature_config"));
    const config = cashObject(rows[0]?.value);
    if (
      rows.length !== 1 ||
      config.walletEnabled !== true ||
      config.transferEnabled !== true
    )
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "CASH_WRITE_DISABLED",
      });
    return {
      fingerprint: cashHash({
        settingId: rows[0].id,
        config,
        updatedAt: rows[0].updatedAt,
      }),
    };
  },
  async fullCashPaidTx({
    tx,
    shipment,
    payment,
    operation,
    funding,
    event,
    actorId,
    at,
  }) {
    if (
      funding.kind !== "CASH_FULL" ||
      funding.operationId !== operation.id ||
      event.action !== "SHIPMENT_CASH_PAID" ||
      actorId !== shipment.userId
    )
      throw new TRPCError({
        code: "CONFLICT",
        message: "CASH_FULL_TRANSITION_AUTHORITY_REQUIRED",
      });
    const [paid] = await tx
      .update(payments)
      .set({ status: "paid", paymentDate: at, updatedAt: at })
      .where(
        and(
          eq(payments.id, payment.id),
          eq(payments.userId, shipment.userId),
          eq(payments.relatedType, "shipment"),
          eq(payments.relatedId, shipment.id),
          eq(payments.status, "pending"),
          eq(payments.amount, payment.amount)
        )
      )
      .returning();
    if (!paid)
      throw new TRPCError({
        code: "CONFLICT",
        message: "CASH_CANONICAL_PAYMENT_WRITE_FAILED",
      });
    const prospective = {
      ...shipment,
      status: "PENDING",
      revision: funding.appliedRevision,
    };
    const verified = await readShipmentCashFundingTx(tx, prospective, [paid]);
    assertFullCashPaidEvidence({
      shipment: prospective,
      payment: paid,
      funding: verified,
      events: [event],
    });
    const write = await updateShipmentLocked(
      tx,
      shipment.id,
      { status: "PENDING" },
      {
        expectedRevision: shipment.revision,
        expectedStatus: "PENDING_PAYMENT",
        actorUserId: actorId,
        source: "cash_wallet",
        cashPaidOperationId: operation.id,
      }
    );
    const finalFunding = await readShipmentCashFundingTx(tx, write.after, [
      paid,
    ]);
    await recordSeaFullCashPaidIntentTx(tx, write.after, paid, finalFunding);
    await captureFullCashOriginalHooks(
      tx as Parameters<typeof captureFullCashOriginalHooks>[0],
      write.after,
      paid.id,
      operation.id,
      operation.requestHash,
      at
    );
    return { shipment: write.after, payment: paid };
  },
};
export function installCashWalletIntegration(): void {
  configureCashWalletIntegration(canonicalCashWalletIntegration);
}
