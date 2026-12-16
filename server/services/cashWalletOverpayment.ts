import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  bankTransfers,
  invoices,
  payments,
  shipmentStatusEvents,
  shipments,
  users,
  wallets,
  type Shipment,
  type Payment,
  type BankTransfer,
  type Invoice,
  type ShipmentStatusEvent,
} from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import {
  resolveOverpaymentInputSchema,
  uploadOverpaymentAttachmentInputSchema,
  previewResolvedOverpaymentInputSchema,
  creditResolvedOverpaymentInputSchema,
  readOverpaymentAttachmentInputSchema,
  type ResolvedOverpaymentSource,
  type ResolveOverpaymentResult,
  type ResolvedOverpaymentPreview,
  type PreviewResolvedOverpaymentInput,
} from "../../shared/cashWalletOverpayment";
import type { CashCreditResult } from "../../shared/cashWallet";
import { getDb } from "../db";
import {
  changeCashWalletBalanceTx,
  cashLegacyProjectionTx,
  cashAuditTx,
  fullAdmin,
  gate,
  prior,
  guardedWrite,
  type CashWalletDb,
} from "./cashWallet";
import {
  cashHash,
  cashObject,
  cashSourceKey,
  decimalToCashCents,
  MAX_CENTS,
} from "./cashWalletMath";
import { lockShipmentRow, type ShipmentTx } from "./shipmentCompletion";
import { assertNoUnresolvedPaymentRefund } from "./paymentRefund";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { isCashTransferGatewayLabel } from "./seaExpressFinancialGuard";
import {
  assertSeaSettlementReady,
  isV398SeaExpressSnapshot,
} from "./seaExpressSettlement";
import { savedPointsSnapshot } from "./shipmentPointsMath";
import {
  latestCancellation,
  cancellationActive,
  shipmentInvoiceState,
} from "./shipmentCancellationFence";
import {
  readShipmentCashFundingTx,
  validateCashOperationRow,
} from "./cashWalletFunding";
import {
  cashAttachmentStorage,
  putCashAttachment,
  verifyCashAttachment,
  type CashAttachmentStorage,
} from "./cashWalletAttachment";

function fail(
  message: string,
  code:
    | "CONFLICT"
    | "BAD_REQUEST"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "PRECONDITION_FAILED" = "CONFLICT"
): never {
  throw new TRPCError({ code, message });
}
/** Never expose SQL, provider responses, validation internals or engineering codes. */
export function overpaymentChineseError(error: unknown): TRPCError {
  if (
    error instanceof TRPCError &&
    /[\u3400-\u9fff]/.test(error.message) &&
    !/[A-Z][A-Z_]{4,}/.test(error.message)
  )
    return error;
  const code =
    error instanceof TRPCError ? error.code : "INTERNAL_SERVER_ERROR";
  const text = error instanceof Error ? error.message : "";
  const message =
    /FULL_ADMIN|FORBIDDEN/.test(text) || code === "FORBIDDEN"
      ? "僅有效的完整管理員可處理溢繳，請確認登入身分。"
      : /SOURCE_ALREADY|credit_source|credit_transfer/.test(text)
        ? "此原轉帳來源已有結轉紀錄，請查詢原收據，不可重複入帳。"
        : /KEY_REUSED|actor_key/.test(text)
          ? "原操作識別已使用，請保留原紀錄並查詢收據，不可更換資料重送。"
          : /REFUND/.test(text)
            ? "原退款結果尚未確認，請先查核原退款收據，不能結轉。"
            : /WRITE_DISABLED/.test(text)
              ? "現金錢包或轉帳功能尚未開放，請確認管理設定。"
              : /BALANCE_LIMIT/.test(text)
                ? "結轉後將超出現金錢包上限，請先核對餘額。"
                : error instanceof z.ZodError
                  ? "請完成會員來源、精確金額、原因與轉帳憑證，並確認已核對款項。"
                  : "無法確認原資料，請重新搜尋來源並核對款項；已送出者只查原收據，不要重送。";
  return new TRPCError({ code, message });
}
const safe = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    throw overpaymentChineseError(e);
  }
};
interface SourceContext {
  view: ResolvedOverpaymentSource;
  shipment: Shipment;
  payment: Payment;
  transfer: BankTransfer;
  invoiceRows: Invoice[];
  events: ShipmentStatusEvent[];
  sourceKey: string;
}

/** Pure persisted-current-state allocation; cancellation is not inferred from a free-text reason. */
export function resolvedOrderReceivable(
  s: Shipment,
  p: Payment,
  t: BankTransfer,
  events: ShipmentStatusEvent[],
  invoiceRows: Invoice[]
): string {
  if (
    p.userId !== s.userId ||
    p.relatedType !== "shipment" ||
    p.relatedId !== s.id ||
    t.userId !== s.userId ||
    t.paymentId !== p.id ||
    s.paymentMethod !== "TRANSFER" ||
    p.paymentMethod !== "transfer" ||
    !isCashTransferGatewayLabel(p) ||
    p.merchantTradeNo !== `TRANSFER-${s.shipmentNo}`
  )
    fail("原訂單、付款與轉帳所屬不一致，請財務核對原紀錄。");
  assertNoUnresolvedPaymentRefund(p);
  if (hasExternalPaymentEvidence(p))
    fail("此來源含外部金流資料，請回原付款核對，不能當作人工銀行溢繳結轉。");
  if (
    !["pending", "paid", "refunded"].includes(p.status) ||
    !["pending", "reviewing", "approved"].includes(t.status)
  )
    fail("此付款或轉帳已退回或狀態不明，請選擇有效原來源。");
  const latest = latestCancellation(events);
  if (latest && cancellationActive(latest.journal.state))
    fail("原訂單仍在取消或發票核對中，請先完成原單處理再結轉。");
  const invoiceState = shipmentInvoiceState(s, invoiceRows);
  if (["UNKNOWN", "VOID_PENDING"].includes(invoiceState))
    fail("原發票結果待確認，請先查核原發票，不會因結轉重開或修改發票。");
  const returned = decimalToCashCents(p.refundAmount ?? "0");
  if (p.status === "refunded" && returned !== decimalToCashCents(p.amount))
    fail("原付款標示已退款但原退款金額不符，請先核對原退款收據。");
  if (returned > decimalToCashCents(p.amount))
    fail("原退款金額與付款不符，請先核對原退款紀錄。");
  if (s.status === "CANCELLED") {
    const event = events.find(
      e =>
        e.status === "CANCELLED" &&
        e.action === "STATUS_CHANGE" &&
        e.userId === s.userId &&
        e.shipmentRevision !== null &&
        e.shipmentRevision <= s.revision
    );
    if (
      !event ||
      (latest && latest.journal.state !== "CANCELLED") ||
      !["NONE", "VOIDED"].includes(invoiceState)
    )
      fail("取消完成或原發票作廢紀錄尚未確認，請回原單完成查核。");
    return "0";
  }
  if (["RETURNED", "AWAITING_REVIEW"].includes(s.status))
    fail("此原單應收仍待核定，請先完成訂單金額核對。");
  if (decimalToCashCents(s.paymentSurcharge ?? "0") !== BigInt(0))
    fail("原轉帳單含額外付款費用，請先核對可信應收明細再結轉。");
  const due = decimalToCashCents(s.totalCost);
  if (due === BigInt(0)) fail("此單尚無可信的核定應收，請先完成訂單核價。");
  savedPointsSnapshot(s);
  if (isV398SeaExpressSnapshot(s.breakdownJson)) assertSeaSettlementReady(s);
  else {
    const b = cashObject(s.breakdownJson);
    if (
      b.mode === "sea_express" ||
      b.requiresFinalPackingMeasurement === true ||
      !Array.isArray(b.packages) ||
      !b.packages.length ||
      b.finalTotal === undefined ||
      decimalToCashCents(b.finalTotal) < due ||
      !events.some(
        e =>
          e.source === "shipment_create" &&
          e.userId === s.userId &&
          e.action === "STATUS_CHANGE" &&
          e.shipmentRevision !== null &&
          e.shipmentRevision <= s.revision
      )
    )
      fail("原單尚無完整核價紀錄，請先確認合併或運送方式變更後的應收。");
  }
  return due.toString();
}
async function context(
  tx: ShipmentTx,
  sourceId: number,
  locked: boolean
): Promise<SourceContext> {
  const [route] = await tx
    .select()
    .from(bankTransfers)
    .where(eq(bankTransfers.id, sourceId));
  if (!route?.paymentId)
    fail("找不到對應原付款的轉帳來源，請重新搜尋會員與原單。", "NOT_FOUND");
  const [routePayment] = await tx
    .select()
    .from(payments)
    .where(eq(payments.id, route.paymentId));
  if (
    !routePayment ||
    routePayment.relatedType !== "shipment" ||
    !routePayment.relatedId
  )
    fail("原付款未連結集運單，請先由財務核對來源。", "NOT_FOUND");
  const s = locked
    ? await lockShipmentRow(tx, routePayment.relatedId)
    : (
        await tx
          .select()
          .from(shipments)
          .where(eq(shipments.id, routePayment.relatedId))
      )[0];
  if (!s) fail("原訂單不存在，請重新搜尋來源。", "NOT_FOUND");
  const pq = tx
    .select()
    .from(payments)
    .where(
      and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, s.id))
    )
    .orderBy(asc(payments.id));
  const ps = await (locked ? pq.for("update") : pq);
  const p = ps.find(v => v.id === route.paymentId);
  if (!p) fail("原付款連結已改變，請重新搜尋會員來源。");
  const tq = tx
    .select()
    .from(bankTransfers)
    .where(eq(bankTransfers.paymentId, p.id))
    .orderBy(asc(bankTransfers.id));
  const ts = await (locked ? tq.for("update") : tq);
  const t = ts.find(v => v.id === sourceId);
  if (!t) fail("原轉帳已變更，請重新搜尋來源。");
  const iq = tx
    .select()
    .from(invoices)
    .where(eq(invoices.shipmentId, s.id))
    .orderBy(asc(invoices.id));
  const invoiceRows = await (locked ? iq.for("share") : iq);
  const eqs = tx
    .select()
    .from(shipmentStatusEvents)
    .where(eq(shipmentStatusEvents.shipmentId, s.id))
    .orderBy(asc(shipmentStatusEvents.id));
  const events = await (locked ? eqs.for("share") : eqs);
  const [member] = await tx
    .select({ id: users.id, memberNo: users.memberNo, name: users.name })
    .from(users)
    .where(eq(users.id, s.userId));
  if (!member) fail("原會員不存在，請先核對會員資料。");
  // This is explicitly an internal DB record identity, never a fabricated bank transaction number.
  const sourceIdentity = `bank-transfer-record:${t.id}`;
  const sourceKey = cashSourceKey({
    kind: "BANK_RECEIPT",
    bankAccountScope: "INTERNAL_BANK_TRANSFER_RECORD",
    receiptReference: sourceIdentity,
  });
  let orderReceivableCents: string | null = null,
    reason: string | null = null;
  try {
    if (ps.length !== 1 || ts.filter(v => v.status !== "rejected").length !== 1)
      fail("原單有多筆有效付款或轉帳，請先核對唯一來源，避免重複結轉。");
    if (
      events.some(
        e =>
          ["SEA_FINANCIAL_INTENT", "SHIPMENT_CANCEL_V1"].includes(
            e.action ?? ""
          ) &&
          ["UNKNOWN", "DISPATCHING", "RESERVED"].includes(
            String(cashObject(e.metadata).state)
          )
      )
    )
      fail("原付款或財務處理結果仍不明，請先查核原收據。");
    const funding = await readShipmentCashFundingTx(tx, s, ps);
    if (funding.kind !== "NONE")
      fail("原單含現金抵用或退還紀錄，請先核對原現金收據，避免重複結轉。");
    orderReceivableCents = resolvedOrderReceivable(
      s,
      p,
      t,
      events,
      invoiceRows
    );
    const used = await tx
      .select({ id: cashWalletOperations.id })
      .from(cashWalletOperations)
      .where(
        and(
          eq(cashWalletOperations.kind, "OVERPAYMENT_CREDIT"),
          or(
            eq(cashWalletOperations.sourceKey, sourceKey),
            sql`${cashWalletOperations.evidence}->'source'->>'bankTransferId' = ${String(t.id)}`
          )
        )
      );
    if (used.length)
      fail("此原轉帳來源已有結轉紀錄，請查原收據，不可重複入帳。");
  } catch (e) {
    reason = overpaymentChineseError(e).message;
  }
  const invoice =
    invoiceRows.length === 1 &&
    invoiceRows[0].userId === s.userId &&
    invoiceRows[0].invoiceNumber
      ? invoiceRows[0]
      : null;
  let invoiceAmountCents: string | null = null;
  if (invoice) {
    try {
      invoiceAmountCents = decimalToCashCents(invoice.totalAmount).toString();
    } catch {
      reason = "原發票金額無法精確核對，請先查核原發票。";
    }
  }
  const sourceToken = cashHash({
    version: 2,
    s,
    p,
    t,
    ps,
    ts,
    invoiceRows,
    events,
    member,
  });
  return {
    shipment: s,
    payment: p,
    transfer: t,
    invoiceRows,
    events,
    sourceKey,
    view: {
      sourceId,
      sourceToken,
      sourceIdentity,
      userId: s.userId,
      memberNo: member.memberNo,
      name: member.name,
      shipmentId: s.id,
      shipmentNo: s.shipmentNo,
      paymentId: p.id,
      bankTransferId: t.id,
      revision: s.revision,
      status: s.status,
      orderReceivableCents,
      alreadyReturnedCents: decimalToCashCents(
        p.refundAmount ?? "0"
      ).toString(),
      invoiceAmountCents,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      eligible: reason === null,
      reason,
    },
  };
}
function freshSource(c: SourceContext, token: string) {
  if (c.view.sourceToken !== token)
    fail("原單、款項或發票已更新，請重新搜尋來源並再次核對。");
  if (!c.view.eligible || c.view.orderReceivableCents === null)
    fail(c.view.reason ?? "原來源尚未完成核對，不能結轉。");
}
async function previewTx(
  tx: ShipmentTx,
  c: SourceContext,
  input: PreviewResolvedOverpaymentInput,
  actorId: number,
  locked: boolean
) {
  freshSource(c, input.sourceToken);
  const attachment = verifyCashAttachment(
    input.attachmentToken,
    actorId,
    input.sourceId
  );
  const amount =
    BigInt(input.receivedCents) -
    BigInt(c.view.orderReceivableCents!) -
    BigInt(c.view.alreadyReturnedCents);
  if (amount <= BigInt(0) || amount > MAX_CENTS)
    fail("銀行實收扣除訂單應收及已退金額後沒有可結轉溢繳，請重新核對金額。");
  const gateFingerprint = await gate(
    tx,
    "OVERPAYMENT_CREDIT",
    actorId,
    c.view.userId
  );
  const wq = tx.select().from(wallets).where(eq(wallets.userId, c.view.userId));
  const wallet = (await (locked ? wq.for("update") : wq))[0] ?? null;
  const balance = wallet ? decimalToCashCents(wallet.balance) : BigInt(0);
  if (balance + amount > MAX_CENTS)
    fail("結轉後將超出現金錢包上限，請先核對餘額。");
  const confirmationToken = cashHash({
    version: 2,
    actorId,
    input,
    sourceToken: c.view.sourceToken,
    attachment,
    amount: amount.toString(),
    gateFingerprint,
    walletId: wallet?.id ?? null,
    balance: wallet?.balance ?? null,
  });
  const preview: ResolvedOverpaymentPreview = {
    source: c.view,
    receivedCents: input.receivedCents,
    orderReceivableCents: c.view.orderReceivableCents,
    alreadyReturnedCents: c.view.alreadyReturnedCents,
    amountCents: amount.toString(),
    eligible: true,
    reason: null,
    confirmationToken,
    readAt: new Date().toISOString(),
  };
  return { preview, wallet, attachment, amount };
}
export function createCashOverpaymentService(
  db: CashWalletDb,
  storage: CashAttachmentStorage = cashAttachmentStorage
) {
  return {
    readOverpaymentAttachment(input: unknown, actorId: number) {
      return safe(async () => {
        const data = readOverpaymentAttachmentInputSchema.parse(input);
        const attachment = await db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
            const [row] = await tx
              .select()
              .from(cashWalletOperations)
              .where(eq(cashWalletOperations.id, data.operationId));
            if (!row || row.kind !== "OVERPAYMENT_CREDIT")
              fail("找不到原結轉憑證，請先查核原收據。", "NOT_FOUND");
            validateCashOperationRow(row);
            const a = cashObject(row.evidence).attachment;
            if (!a || typeof a !== "object")
              fail(
                "此歷史結轉沒有私有上傳憑證，請依原收據查核來源。",
                "NOT_FOUND"
              );
            const saved = a as import("./cashWalletAttachment").CashAttachment;
            if (
              saved.actorId !== row.actorId ||
              saved.sourceId !==
                Number(
                  cashObject(cashObject(row.evidence).source).bankTransferId
                ) ||
              !saved.key.startsWith(`cash-overpayment/${saved.actorId}/`)
            )
              fail("原憑證身分不符，請先核對原結轉收據。");
            return saved;
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
        const bytes = await storage.read(attachment.key);
        if (
          bytes.length !== attachment.byteLength ||
          cashHash(bytes.toString("base64")) !== attachment.sha256
        )
          fail("原憑證內容與保存紀錄不符，請先核對附件。");
        // Re-read persistent authority after asynchronous storage completion.
        await db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
        return {
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          base64: bytes.toString("base64"),
        };
      });
    },
    resolveOverpayment(
      input: unknown,
      actorId: number
    ): Promise<ResolveOverpaymentResult> {
      return safe(async () => {
        const data = resolveOverpaymentInputSchema.parse(input);
        return db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
            const pattern = `%${data.query.replace(/[\\%_]/g, v => `\\${v}`)}%`;
            const found = await tx
              .select({
                userId: users.id,
                memberNo: users.memberNo,
                name: users.name,
              })
              .from(users)
              .where(
                or(
                  sql`${users.memberNo} ILIKE ${pattern}`,
                  sql`${users.name} ILIKE ${pattern}`
                )
              )
              .orderBy(asc(users.id))
              .limit(20);
            const members: ResolveOverpaymentResult["members"] = [];
            for (const m of found) {
              const rows = await tx
                .select({ id: bankTransfers.id })
                .from(bankTransfers)
                .where(eq(bankTransfers.userId, m.userId))
                .orderBy(asc(bankTransfers.id))
                .limit(50);
              const sources: ResolvedOverpaymentSource[] = [];
              for (const row of rows) {
                try {
                  const c = await context(tx, row.id, false);
                  if (c.view.userId === m.userId) sources.push(c.view);
                } catch (e) {
                  if (!(e instanceof TRPCError) || e.code !== "NOT_FOUND")
                    throw e;
                }
              }
              members.push({ ...m, sources });
            }
            return { members, readAt: new Date().toISOString() };
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
      });
    },
    uploadOverpaymentAttachment(input: unknown, actorId: number) {
      return safe(async () => {
        const data = uploadOverpaymentAttachmentInputSchema.parse(input);
        await db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
            freshSource(
              await context(tx, data.sourceId, false),
              data.sourceToken
            );
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
        const saved = await putCashAttachment(data, actorId, storage);
        // A revoked administrator or changed source must not receive a usable late upload result.
        await db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
            freshSource(
              await context(tx, data.sourceId, false),
              data.sourceToken
            );
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
        return saved;
      });
    },
    previewResolvedOverpayment(
      input: unknown,
      actorId: number
    ): Promise<ResolvedOverpaymentPreview> {
      return safe(async () => {
        const data = previewResolvedOverpaymentInputSchema.parse(input);
        return db.transaction(
          async tx => {
            await fullAdmin(tx, actorId, false);
            return (
              await previewTx(
                tx,
                await context(tx, data.sourceId, false),
                data,
                actorId,
                false
              )
            ).preview;
          },
          { isolationLevel: "repeatable read", accessMode: "read only" }
        );
      });
    },
    creditResolvedOverpayment(
      input: unknown,
      actorId: number
    ): Promise<CashCreditResult> {
      return safe(async () => {
        const data = creditResolvedOverpaymentInputSchema.parse(input),
          hash = cashHash({
            version: 2,
            kind: "OVERPAYMENT_CREDIT",
            actorId,
            input: data,
          });
        return guardedWrite(() =>
          db.transaction(async tx => {
            await fullAdmin(tx, actorId, true);
            const [r] = await tx
              .select()
              .from(cashWalletOperations)
              .where(
                and(
                  eq(cashWalletOperations.actorId, actorId),
                  eq(cashWalletOperations.operationKey, data.operationKey)
                )
              );
            if (r) {
              if (r.requestHash !== hash || r.kind !== "OVERPAYMENT_CREDIT")
                fail("原操作識別已使用，請保留原資料查詢收據，不可重送。");
              validateCashOperationRow(r);
              return { ...(r.result as CashCreditResult), replayed: true };
            }
            const c = await context(tx, data.sourceId, true);
            const again = await prior(
              tx,
              actorId,
              data.operationKey,
              hash,
              c.view.userId
            );
            if (again)
              return { ...(again.result as CashCreditResult), replayed: true };
            const { operationKey, confirmationToken, ...previewInput } = data;
            const fresh = await previewTx(tx, c, previewInput, actorId, true);
            if (confirmationToken !== fresh.preview.confirmationToken)
              fail(
                "預覽後款項或餘額已變動，請保留原操作識別並查詢收據，未送出新的結轉。"
              );
            let wallet = fresh.wallet;
            if (!wallet) {
              await tx
                .insert(wallets)
                .values({
                  userId: c.view.userId,
                  balance: "0.00",
                  points: "0.00",
                })
                .onConflictDoNothing();
              wallet = (
                await tx
                  .select()
                  .from(wallets)
                  .where(eq(wallets.userId, c.view.userId))
                  .for("update")
              )[0];
              if (!wallet || decimalToCashCents(wallet.balance) !== BigInt(0))
                fail("現金餘額已更新，請保留原識別查詢收據，不可重複送出。");
            }
            const at = new Date(),
              id = randomUUID(),
              next = await changeCashWalletBalanceTx(
                tx,
                wallet,
                fresh.amount,
                at
              );
            const result: CashCreditResult = {
              operationId: id,
              operationKey,
              kind: "OVERPAYMENT_CREDIT",
              userId: c.view.userId,
              amountCents: fresh.amount.toString(),
              balanceBeforeCents: decimalToCashCents(wallet.balance).toString(),
              balanceAfterCents: decimalToCashCents(next.balance).toString(),
              sourceShipmentId: c.shipment.id,
              sourcePaymentId: c.payment.id,
              createdAt: at.toISOString(),
              replayed: false,
            };
            const legacyTransactionId = await cashLegacyProjectionTx(
              tx,
              wallet,
              fresh.amount,
              "OVERPAYMENT_CREDIT",
              c.shipment.id,
              at
            );
            const source = {
              kind: "BANK_RECEIPT",
              bankAccountScope: "INTERNAL_BANK_TRANSFER_RECORD",
              receiptReference: c.view.sourceIdentity,
              shipmentId: c.shipment.id,
              paymentId: c.payment.id,
              bankTransferId: c.transfer.id,
              receivedCents: data.receivedCents,
              allocatedToOriginalCents: c.view.orderReceivableCents,
              alreadyReturnedCents: c.view.alreadyReturnedCents,
              evidenceReference: fresh.attachment.key,
            };
            const evidence = {
              version: 2,
              operationId: id,
              requestHash: hash,
              sourceKey: c.sourceKey,
              source,
              attestation: {
                mode: "FULL_ADMIN_MANUAL_BANK_RECONCILIATION",
                reason: data.reason,
                adminReconciled: true,
                legacyCreditReviewReference: `admin-reconciliation:${id}`,
                statement:
                  "管理員已核對實收、原應收、已退及歷史入帳並確認未重複；附件並非自動實收證明，不代表客戶同意。",
                actorId,
                at: at.toISOString(),
              },
              attachment: fresh.attachment,
              originalInvoice: c.invoiceRows.map(i => ({
                id: i.id,
                invoiceNumber: i.invoiceNumber,
                totalAmount: i.totalAmount,
                status: i.status,
              })),
              sourceToken: c.view.sourceToken,
              sourceShipmentRevision: c.shipment.revision,
              expectedAmountCents: fresh.amount.toString(),
            };
            const [operation] = await tx
              .insert(cashWalletOperations)
              .values({
                id,
                kind: "OVERPAYMENT_CREDIT",
                userId: c.view.userId,
                walletId: wallet.id,
                actorId,
                operationKey,
                requestHash: hash,
                amountCents: fresh.amount,
                balanceBeforeCents: decimalToCashCents(wallet.balance),
                balanceAfterCents: decimalToCashCents(next.balance),
                sourceKey: c.sourceKey,
                shipmentId: c.shipment.id,
                paymentId: c.payment.id,
                reversesOperationId: null,
                legacyTransactionId,
                evidence,
                result,
                createdAt: at,
              })
              .returning();
            validateCashOperationRow(operation);
            await cashAuditTx(tx, actorId, operation, at);
            return result;
          })
        );
      });
    },
  };
}
async function service() {
  const db = await getDb();
  if (!db)
    fail(
      "資料庫暫時無法使用，請稍後重新查核，已送出者不要重送。",
      "PRECONDITION_FAILED"
    );
  return createCashOverpaymentService(db);
}
export const resolveCashOverpayment = (input: unknown, actorId: number) =>
  safe(async () => (await service()).resolveOverpayment(input, actorId));
export const uploadCashOverpaymentAttachment = (
  input: unknown,
  actorId: number
) =>
  safe(async () =>
    (await service()).uploadOverpaymentAttachment(input, actorId)
  );
export const previewResolvedCashOverpayment = (
  input: unknown,
  actorId: number
) =>
  safe(async () =>
    (await service()).previewResolvedOverpayment(input, actorId)
  );
export const creditResolvedCashOverpayment = (
  input: unknown,
  actorId: number
) =>
  safe(async () => (await service()).creditResolvedOverpayment(input, actorId));

export const readCashOverpaymentAttachment = (
  input: unknown,
  actorId: number
) =>
  safe(async () => (await service()).readOverpaymentAttachment(input, actorId));
