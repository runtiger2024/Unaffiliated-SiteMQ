import { TRPCError } from "@trpc/server";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import {
  exactPoints,
  assertPointsRealSafe,
  savedPointsSnapshot,
} from "./shipmentPointsMath";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  activityLogs,
  adminRoleAssignments,
  adminRoles,
  bankTransfers,
  invoices,
  packages,
  payments,
  paymentProofEvents,
  shipmentStatusEvents,
  shipments,
  transactions,
  users,
  wallets,
  type Shipment,
} from "../../drizzle/schema";
import { withTransaction, getOrCreateWallet } from "../db";
import { ENV } from "../_core/env";
import {
  cancellationBlockReason,
  updateShipmentLocked,
} from "./shipmentLifecycle";
import type { ShipmentTx } from "./shipmentCompletion";
import {
  lockPackageSourceParents,
  assertLockedPackageSource,
} from "./packageSourceSafety";
import { returnShipmentAgentRewardSpend } from "./agentRewardBusinessBridge";
import { expireShipmentOrdinaryReferralReward } from "./ordinaryReferralRewardBusinessBridge";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { releaseShipmentCashTx } from "./cashWalletRelease";
import { assertSeaCashCancellationIntentsTx } from "./seaExpressFinancialGuard";
import { refundShipmentCheckoutCoinsTx } from "./shipmentCashier";
import {
  shipmentInvoiceState,
  hasCancellationFinalizationAuthority,
  hasCancellationPaidFinalizationAuthority,
  assertShipmentCancellationOpenTx,
  withCancellationFinalizationTx,
} from "./shipmentCancellationFence";

// Actor and scope are server-owned; never accepted from a cancellation DTO.
export type CancellationActor = { role: "MEMBER" | "STAFF"; id: number };
export type CancellationRequest = {
  ids: number[];
  reason?: string;
  publicReasonCode?: "CUSTOMER_REQUEST_CANCEL" | "REVIEW_RETURNED";
  source:
    | "customer_cancel"
    | "customer_batch_cancel"
    | "admin_batch_cancel"
    | "admin_single_cancel"
    | "admin_return";
  single?: boolean;
  finalStatus?: "CANCELLED" | "RETURNED";
  expectedRevision?: number;
};
export type CancellationResult = {
  cancelled: number[];
  skipped: Array<{ id: number; code: string; reason: string }>;
};
const blockedPayment =
  "集運單付款已完成或正在核款，無法直接取消，請等待審核結果或聯絡客服";
const blockedDispatch =
  "付款或開票已送出或結果尚未確認，無法直接取消，請聯絡客服核對";

export async function staffScope(
  tx: ShipmentTx,
  actorId: number
): Promise<null | Set<number>> {
  const [user] = await tx
    .select()
    .from(users)
    .where(eq(users.id, actorId))
    .for("share");
  if (!user?.isActive)
    throw new TRPCError({ code: "FORBIDDEN", message: "取消職務權限不足" });
  const assignments = await tx
    .select()
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.userId, actorId))
    .orderBy(asc(adminRoleAssignments.id));
  const roleIds = Array.from(new Set(assignments.map(row => row.roleId)));
  const roles = roleIds.length
    ? await tx
        .select()
        .from(adminRoles)
        .where(inArray(adminRoles.id, roleIds))
        .orderBy(asc(adminRoles.id))
    : [];
  const grants = new Set([
    ...(user.permissions ?? []),
    ...roles.filter(row => row.isActive).flatMap(row => row.permissions),
  ]);
  // Preserve the existing administrator/owner bypass; scoped roles still need explicit warehouse grants.
  if (
    grants.has("super_admin") ||
    user.role === "admin" ||
    (user.email && ENV.adminEmail && user.email === ENV.adminEmail)
  )
    return null;
  if (!grants.has("shipments"))
    throw new TRPCError({ code: "FORBIDDEN", message: "取消職務權限不足" });
  return new Set(
    Array.from(grants)
      .filter(value => /^warehouse_scope:[1-9]\d*$/.test(value))
      .map(value => Number(value.split(":")[1]))
  );
}

async function lockedBlock(
  tx: ShipmentTx,
  row: Shipment
): Promise<string | null> {
  const approved = hasCancellationFinalizationAuthority(tx, row.id);
  const base = cancellationBlockReason({
    ...row,
    invoiceNumber: null,
    invoiceDate: null,
    invoiceStatus: null,
    ...(approved
      ? { transactionId: null, paymentProof: null, paymentStatus: null }
      : {}),
    allowUnapprovedProof: true,
  });
  if (base) return base;
  if (approved) return null;
  await assertShipmentCancellationOpenTx(tx, row.id);
  const paymentRows = await tx
    .select()
    .from(payments)
    .where(
      and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, row.id))
    )
    .orderBy(asc(payments.id))
    .for("update");
  const invoiceRows = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.shipmentId, row.id))
    .orderBy(asc(invoices.id))
    .for("update");
  const ids = paymentRows.map(payment => payment.id);
  const transfers = ids.length
    ? await tx
        .select()
        .from(bankTransfers)
        .where(inArray(bankTransfers.paymentId, ids))
        .orderBy(asc(bankTransfers.id))
        .for("update")
    : [];
  const intents = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(
      and(
        eq(shipmentStatusEvents.shipmentId, row.id),
        or(
          eq(shipmentStatusEvents.action, "SEA_FINANCIAL_INTENT"),
          sql`${shipmentStatusEvents.dedupeKey} LIKE 'sea_fin_%'`
        )
      )
    )
    .orderBy(asc(shipmentStatusEvents.id))
    .for("update");
  const transferIds = transfers.map(transfer => transfer.id);
  const proofRows = await tx
    .select()
    .from(paymentProofEvents)
    .where(
      or(
        eq(paymentProofEvents.shipmentId, row.id),
        ...(transferIds.length
          ? [inArray(paymentProofEvents.bankTransferId, transferIds)]
          : [])
      )
    )
    .orderBy(asc(paymentProofEvents.id))
    .for("update");
  if (
    paymentRows.some(
      payment =>
        payment.userId !== row.userId ||
        payment.paymentDate ||
        (payment.refundAmount && Number(payment.refundAmount) !== 0) ||
        !["pending", "failed", "expired"].includes(payment.status)
    ) ||
    proofRows.some(event => event.eventType === "APPROVED")
  )
    return blockedPayment;
  if (shipmentInvoiceState(row, invoiceRows) !== "NONE")
    return "集運單已開立發票或正在開票，無法直接取消，請聯絡客服";
  if (
    transfers.some(
      transfer =>
        transfer.userId !== row.userId ||
        !["pending", "reviewing", "rejected"].includes(transfer.status)
    )
  )
    return blockedPayment;
  // Provider payment links can still settle after a local cancellation. Do not cancel an active or uncertain external intent.
  if (
    paymentRows.some(
      payment =>
        hasExternalPaymentEvidence(payment) ||
        payment.paymentMethod !== "transfer"
    )
  )
    return blockedDispatch;
  if (
    intents.some(
      event =>
        !event.metadata ||
        (event.metadata as { state?: string }).state !== "NOT_SENT"
    ) &&
    !(await assertSeaCashCancellationIntentsTx(tx, row, paymentRows, intents))
  )
    return blockedDispatch;
  const appIntents = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(eq(shipmentStatusEvents.shipmentId, row.id))
    .orderBy(asc(shipmentStatusEvents.id));
  if (
    appIntents.some(
      event =>
        event.action === "APP_CASHIER_INTENT" &&
        (event.metadata as any)?.state !== "NOT_SENT"
    )
  )
    return blockedDispatch;
  return null;
}

/** One transaction for the entire eligible batch. Expected refusals are reported as skipped;
 * unexpected writes/audit/unlink failures roll back every eligible shipment, points and event.
 * Shipment is the same mutex used by proof, packing and financial-intent writers. No provider IO.
 */
export async function cancelShipments(
  request: CancellationRequest,
  actor: CancellationActor
): Promise<CancellationResult> {
  const ids = Array.from(new Set(request.ids));
  if (
    !Number.isSafeInteger(actor.id) ||
    actor.id < 1 ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some(id => !Number.isSafeInteger(id) || id < 1)
  )
    throw new TRPCError({ code: "BAD_REQUEST", message: "取消集運單資料無效" });
  if (
    actor.role === "STAFF" &&
    (!request.reason?.trim() || request.reason.trim().length > 500)
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "請填寫取消原因（最多 500 字）",
    });
  return withTransaction((tx: ShipmentTx) =>
    cancelShipmentsTx(tx, request, actor)
  );
}

export async function cancelShipmentsTx(
  tx: ShipmentTx,
  request: CancellationRequest,
  actor: CancellationActor
): Promise<CancellationResult> {
  const ids = Array.from(new Set(request.ids));
  const scope = actor.role === "STAFF" ? await staffScope(tx, actor.id) : null;
  const locked = await tx
    .select()
    .from(shipments)
    .where(
      inArray(
        shipments.id,
        [...ids].sort((a, b) => a - b)
      )
    )
    .orderBy(asc(shipments.id))
    .for("update");
  const result: CancellationResult = { cancelled: [], skipped: [] };
  const eligible: Array<{
    row: Shipment;
    parcels: Array<typeof packages.$inferSelect>;
  }> = [];
  const skip = (id: number, code: string, reason: string) => {
    if (request.single)
      throw new TRPCError({
        code:
          code === "NOT_FOUND"
            ? "NOT_FOUND"
            : code === "FORBIDDEN"
              ? "FORBIDDEN"
              : "BAD_REQUEST",
        message: reason,
      });
    result.skipped.push({ id, code, reason });
  };
  for (const row of locked) {
    if (actor.role === "MEMBER" && row.userId !== actor.id) continue;
    if (scope && (row.warehouseId === null || !scope.has(row.warehouseId))) {
      skip(row.id, "FORBIDDEN", "此集運單不在您的倉庫範圍");
      continue;
    }
    if (
      request.expectedRevision !== undefined &&
      request.expectedRevision !== row.revision
    )
      throw new TRPCError({ code: "CONFLICT", message: "REVISION_CONFLICT" });
    if (
      request.finalStatus === "RETURNED" &&
      !["AWAITING_REVIEW", "PENDING"].includes(row.status)
    ) {
      skip(row.id, "CANCEL_BLOCKED", "此狀態的集運單無法退回");
      continue;
    }
    const reason = await lockedBlock(tx, row);
    if (reason) {
      skip(row.id, "CANCEL_BLOCKED", reason);
      continue;
    }
    const discovered = await tx
      .select()
      .from(packages)
      .where(eq(packages.shipmentId, row.id))
      .orderBy(asc(packages.id));
    const source = await lockPackageSourceParents(tx, discovered);
    const parcels = await tx
      .select()
      .from(packages)
      .where(eq(packages.shipmentId, row.id))
      .orderBy(asc(packages.id))
      .for("update");
    // SHIPPED is the legacy consolidation link status, not proof of physical loading.
    // Compare warehouse IDs exactly, including legacy null; never infer a default warehouse.
    if (
      !parcels.length ||
      parcels.length !== row.packageCount ||
      parcels.some(
        parcel =>
          parcel.userId !== row.userId ||
          parcel.warehouseId !== row.warehouseId ||
          !["RECEIVED", "IN_SHIPMENT", "SHIPPED"].includes(parcel.status)
      )
    ) {
      skip(
        row.id,
        "SOURCE_BLOCKED",
        "包裹來源、狀態或同倉資料不一致，請聯絡客服核對"
      );
      continue;
    }
    for (const parcel of parcels) assertLockedPackageSource(source, parcel);
    eligible.push({ row, parcels });
  }
  for (const id of ids)
    if (
      !locked.some(
        row =>
          row.id === id && (actor.role === "STAFF" || row.userId === actor.id)
      )
    )
      skip(
        id,
        "NOT_FOUND",
        request.single ? "集運單不存在" : "找不到可取消的集運單"
      );
  // Validate the entire batch before any local mutation. Lock/update in deterministic ID order.
  const cashContexts = new Map<
    number,
    {
      paymentRows: (typeof payments.$inferSelect)[];
      funding: Awaited<ReturnType<typeof readShipmentCashFundingTx>>;
    }
  >();
  for (const { row } of eligible) {
    const paymentRows = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.relatedType, "shipment"),
          eq(payments.relatedId, row.id)
        )
      )
      .orderBy(asc(payments.id))
      .for("update");
    const funding = await readShipmentCashFundingTx(tx, row, paymentRows);
    if (
      !hasCancellationPaidFinalizationAuthority(tx, row.id) &&
      funding.kind !== "NONE" &&
      (funding.kind !== "MIXED" || funding.releaseOperationId)
    )
      throw new TRPCError({
        code: "CONFLICT",
        message: "CASH_CANCEL_EVIDENCE_INVALID",
      });
    cashContexts.set(row.id, { paymentRows, funding });
  }
  const walletOwners = Array.from(
    new Set(eligible.map(v => v.row.userId))
  ).sort((a, b) => a - b);
  if (walletOwners.length)
    await tx
      .select()
      .from(wallets)
      .where(inArray(wallets.userId, walletOwners))
      .orderBy(asc(wallets.userId))
      .for("update");
  for (const { row, parcels } of eligible) {
    const cancelledWrite = await updateShipmentLocked(
      tx,
      row.id,
      {
        status: request.finalStatus ?? "CANCELLED",
        ...(request.finalStatus === "RETURNED"
          ? { returnReason: request.reason!.trim() }
          : {}),
        ...(actor.role === "STAFF"
          ? { adminNote: `取消原因: ${request.reason!.trim()}` }
          : {}),
      },
      {
        expectedRevision: row.revision,
        expectedStatus: row.status,
        actorUserId: actor.id,
        source: request.source,
        ...(request.publicReasonCode
          ? { publicReasonCode: request.publicReasonCode }
          : {}),
      }
    );
    const released = await tx
      .update(packages)
      .set({ shipmentId: null, status: "RECEIVED", updatedAt: new Date() })
      .where(
        and(
          inArray(
            packages.id,
            parcels.map(parcel => parcel.id)
          ),
          eq(packages.shipmentId, row.id),
          eq(packages.userId, row.userId)
        )
      )
      .returning({ id: packages.id });
    if (released.length !== parcels.length)
      throw new TRPCError({
        code: "CONFLICT",
        message: "包裹綁定已變動，取消未完成",
      });
    savedPointsSnapshot(row);
    const pointsString = exactPoints(row.pointsUsed ?? "0");
    assertPointsRealSafe(pointsString);
    const points = Number(pointsString);
    if (!Number.isFinite(points) || points < 0)
      throw new TRPCError({
        code: "CONFLICT",
        message: "積分紀錄待核對，取消未完成",
      });
    const sourceReturned = await returnShipmentAgentRewardSpend(
      tx as Parameters<typeof returnShipmentAgentRewardSpend>[0],
      row,
      `CONFIRMED:shipment_cancel:${row.id}:revision:${row.revision}`
    );
    await expireShipmentOrdinaryReferralReward(
      tx as Parameters<typeof expireShipmentOrdinaryReferralReward>[0],
      row,
      {
        evidenceReference: `CONFIRMED:shipment_cancel:${row.id}:revision:${row.revision}`,
        at: new Date(),
        actorId: actor.id,
      }
    );
    if (points > 0 && !sourceReturned) {
      const wallet = await getOrCreateWallet(row.userId, tx);
      const [credited] = await tx
        .update(wallets)
        .set({
          points: sql`${wallets.points} + ${pointsString}`,
          updatedAt: new Date(),
        })
        .where(eq(wallets.id, wallet.id))
        .returning();
      if (
        !credited ||
        exactPoints(credited.points) !==
          unitsDecimal(
            decimalUnits(wallet.points, 2, 10) +
              decimalUnits(pointsString, 2, 10),
            2
          ) ||
        credited.balance !== wallet.balance
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "積分紀錄待核對，取消未完成",
        });
      const ledger = await tx
        .insert(transactions)
        .values({
          walletId: wallet.id,
          type: "POINTS_EARN",
          amount: 0,
          pointsChange: points,
          description: `取消集運單退還積分: ${row.shipmentNo}`,
          relatedType: "shipment",
          relatedId: row.id,
          status: "COMPLETED",
        })
        .returning();
      if (
        ledger.length !== 1 ||
        ledger[0].pointsChange !== points ||
        ledger[0].amount !== 0
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "積分退回紀錄保存失敗",
        });
    }
    const cash = cashContexts.get(row.id)!;
    if (
      cash.funding.kind !== "NONE" &&
      !hasCancellationPaidFinalizationAuthority(tx, row.id)
    ) {
      const cashRelease = await releaseShipmentCashTx({
        tx,
        shipment: row,
        payments: cash.paymentRows,
        funding: cash.funding,
        actor,
        cancellation: {
          expectedRevision: row.revision,
          finalStatus: request.finalStatus ?? "CANCELLED",
          evidenceReference: `CONFIRMED:shipment_cancel:${row.id}:revision:${row.revision}`,
        },
      });
      const finalFunding = await readShipmentCashFundingTx(
        tx,
        cancelledWrite.after,
        cash.paymentRows
      );
      if (
        !cashRelease.released ||
        finalFunding.kind === "NONE" ||
        finalFunding.releaseOperationId !== cashRelease.operationId
      )
        throw new TRPCError({
          code: "CONFLICT",
          message: "CASH_RELEASE_EVIDENCE_INVALID",
        });
    }
    await refundShipmentCheckoutCoinsTx(tx, row, cancelledWrite.after, actor.id,
      `CONFIRMED:shipment_cancel:${row.id}:revision:${row.revision}`);
    result.cancelled.push(row.id);
  }
  if (actor.role === "STAFF")
    await tx.insert(activityLogs).values({
      action: "BATCH_CANCEL_SHIPMENTS",
      targetId: ids.join(",").slice(0, 500),
      details: JSON.stringify({ reason: request.reason!.trim(), ...result }),
      userId: actor.id,
      userEmail: "",
    });
  result.cancelled.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
  result.skipped.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return result;
}

/** Reuses the original source locks, parcel count, CAS, points, referral and notification transaction. */
export async function finalizeReviewedShipmentCancellationTx(
  tx: ShipmentTx,
  row: Shipment,
  requestKey: string,
  actor: CancellationActor,
  reason: string
) {
  if (actor.role !== "STAFF") throw new TRPCError({ code: "FORBIDDEN" });
  return withCancellationFinalizationTx(tx, row, requestKey, () =>
    cancelShipmentsTx(
      tx,
      {
        ids: [row.id],
        single: true,
        expectedRevision: row.revision,
        source: "admin_single_cancel",
        reason,
      },
      actor
    )
  );
}
