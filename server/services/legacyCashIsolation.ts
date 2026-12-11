import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { payments, shipments, users, wallets, type Payment } from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import { lockShipmentRow, type ShipmentTx } from "./shipmentCompletion";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { decimalToCashCents } from "./cashWalletMath";

export const LEGACY_CASH_DISABLED_MESSAGE = "舊儲值、提款及一般現金調整入口已停用；溢繳請至 /admin/wallet 核對原集運單收款來源";
export const CASH_ORIGINAL_PROOF_REQUIRED_MESSAGE = "此集運單已有現金抵用紀錄，不能手工修改付款狀態；請使用原集運單憑證核款入口";
export function assertLegacyCashTransactionApprovalAllowed(type: string): void {
  if (["DEPOSIT", "WITHDRAWAL", "CASH_CREDIT", "CASH_APPLY", "CASH_RELEASE"].includes(type)) {
    throw new TRPCError({ code: "FORBIDDEN", message: LEGACY_CASH_DISABLED_MESSAGE });
  }
}
export function assertLegacyTopupPaymentAllowed(payment: Pick<Payment, "relatedType">): void {
  if (["wallet_topup", "deposit"].includes(payment.relatedType)) {
    throw new TRPCError({ code: "FORBIDDEN", message: LEGACY_CASH_DISABLED_MESSAGE });
  }
}
/** Call inside the writer's transaction. Unlocked routing data cannot authorize a
 * manual paid write. Lock the SAME shipment parent used by APPLY, then payments.
 * The caller must retain this transaction through every legacy payment/audit write. */
export async function lockLegacyFinancePaymentTx(tx: ShipmentTx, routing: Payment): Promise<Payment> {
  if (routing.relatedType === "shipment") {
    if (!routing.relatedId) throw new TRPCError({ code: "CONFLICT", message: "LEGACY_PAYMENT_SHIPMENT_REQUIRED" });
    const shipment = await lockShipmentRow(tx, routing.relatedId);
    const rows = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
    const payment = rows.find(row => row.id === routing.id);
    if (!payment || payment.userId !== routing.userId || payment.relatedId !== routing.relatedId || payment.relatedType !== routing.relatedType || payment.merchantTradeNo !== routing.merchantTradeNo || shipment.userId !== payment.userId) {
      throw new TRPCError({ code: "CONFLICT", message: "LEGACY_PAYMENT_IDENTITY_CHANGED" });
    }
    const funding = await readShipmentCashFundingTx(tx, shipment, rows);
    if (funding.kind !== "NONE") throw new TRPCError({ code: "FORBIDDEN", message: CASH_ORIGINAL_PROOF_REQUIRED_MESSAGE });
    return payment;
  }
  const [payment] = await tx.select().from(payments).where(eq(payments.id, routing.id)).for("update");
  if (!payment || payment.relatedType !== routing.relatedType || payment.relatedId !== routing.relatedId || payment.userId !== routing.userId || payment.merchantTradeNo !== routing.merchantTradeNo) {
    throw new TRPCError({ code: "CONFLICT", message: "LEGACY_PAYMENT_IDENTITY_CHANGED" });
  }
  assertLegacyTopupPaymentAllowed(payment);
  return payment;
}
/** Before ANY merge writes. Parent locks precede wallets, matching cash APPLY /
 * CREDIT / RELEASE. Existing cash source/target parents remain locked until merge
 * commits. Never migrate cash owners, ledger rows, or nonzero cash balances. */
export async function assertMembersHaveNoCashForMergeTx(tx: ShipmentTx, memberIds: readonly number[]): Promise<void> {
  const ids = Array.from(new Set(memberIds)).sort((a, b) => a - b);
  await tx.select({ id: shipments.id }).from(shipments).where(inArray(shipments.userId, ids)).orderBy(asc(shipments.id)).for("update");
  // Hold owners against deletion/account changes, after parent locks.
  await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids)).orderBy(asc(users.id)).for("update");
  const balances = await tx.select({ balance: wallets.balance }).from(wallets).where(inArray(wallets.userId, ids)).orderBy(asc(wallets.userId)).for("update");
  const operations = await tx.select({ id: cashWalletOperations.id }).from(cashWalletOperations).where(inArray(cashWalletOperations.userId, ids)).limit(1);
  if (operations.length || balances.some(wallet => {
    try { return decimalToCashCents(wallet.balance) !== BigInt(0); } catch { return true; }
  })) {
    throw new TRPCError({ code: "FORBIDDEN", message: "任一會員已有現金帳本或非零現金餘額，不能自動合併；請聯絡客服核對現金所有權與原收款紀錄" });
  }
}

/** A supplied transaction preserves claim + status atomicity for both admin
 * transaction routers and the root DB compatibility helper. No flag can reopen. */
export async function approveLegacyTransactionTx(tx: ShipmentTx, id: number) {
  const { transactions } = await import("../../drizzle/schema");
  const [claimed] = await tx.select().from(transactions).where(eq(transactions.id, id)).for("update");
  if (!claimed) throw new Error("TRANSACTION_NOT_PENDING");
  assertLegacyCashTransactionApprovalAllowed(claimed.type);
  if (claimed.status !== "PENDING") throw new Error("TRANSACTION_NOT_PENDING");
  const [transaction] = await tx.update(transactions).set({ status: "APPROVED", updatedAt: new Date() }).where(and(eq(transactions.id, id), eq(transactions.status, "PENDING"))).returning();
  if (!transaction) throw new Error("TRANSACTION_NOT_PENDING");
  return { transaction, wallet: null };
}
