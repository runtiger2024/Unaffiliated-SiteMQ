import { z } from "zod";
import { cashCreditOverpaymentInputSchema, centsStringSchema, cashHashSchema, type CashCreditResult } from "@shared/cashWallet";
import { creditResolvedOverpaymentInputSchema, type ResolvedOverpaymentSource, type ResolvedOverpaymentPreview, type PreviewResolvedOverpaymentInput } from "@shared/cashWalletOverpayment";

export const ADMIN_CASH_JOURNAL_KEY = "runpiggy-admin-cash-overpayment-1211-v1";
export const ADMIN_CASH_JOURNAL_V2_KEY = "runpiggy-admin-cash-overpayment-1211-v2";
const id = z.number().int().positive().max(2147483647);
export const resolvedSourceSchema = z.object({
  sourceId: id, sourceToken: cashHashSchema, sourceIdentity: z.string().min(1),
  userId: id, memberNo: z.string().nullable(), name: z.string().nullable(),
  shipmentId: id, shipmentNo: z.string().nullable(), paymentId: id,
  bankTransferId: id, revision: id, status: z.string(),
  orderReceivableCents: centsStringSchema.nullable(), alreadyReturnedCents: centsStringSchema,
  invoiceAmountCents: centsStringSchema.nullable(), invoiceNumber: z.string().nullable(),
  eligible: z.boolean(), reason: z.string().nullable(),
}).strict().refine(s => s.sourceId === s.bankTransferId && s.sourceIdentity === `bank-transfer-record:${s.bankTransferId}`, "原來源身分不符，請重新搜尋。");
export const resolvedMembersSchema = z.object({
  members: z.array(z.object({ userId: id, memberNo: z.string().nullable(), name: z.string().nullable(), sources: z.array(resolvedSourceSchema) }).strict()),
  readAt: z.string(),
}).strict().refine(r => r.members.every(m => m.sources.every(s => s.userId === m.userId && s.memberNo === m.memberNo && s.name === m.name)), "會員與原來源不符，請重新搜尋。");
export const resolvedPreviewSchema = z.object({
  source: resolvedSourceSchema, receivedCents: centsStringSchema,
  orderReceivableCents: centsStringSchema.nullable(), alreadyReturnedCents: centsStringSchema,
  amountCents: centsStringSchema.nullable(), eligible: z.boolean(), reason: z.string().nullable(),
  confirmationToken: cashHashSchema.nullable(), readAt: z.string(),
}).strict();
const state = z.enum(["PENDING", "UNKNOWN", "CONFIRMED"]);
const legacyRowSchema = z.object({ version: z.literal(1), actorId: id, input: cashCreditOverpaymentInputSchema, state }).strict();
const v2RowSchema = z.object({
  version: z.literal(2), actorId: id, input: creditResolvedOverpaymentInputSchema,
  source: resolvedSourceSchema, amountCents: centsStringSchema, state,
}).strict().refine(r => r.input.sourceId === r.source.sourceId && r.input.sourceToken === r.source.sourceToken && r.amountCents !== "0" && difference(r.input.receivedCents, r.source) === r.amountCents, "原操作紀錄與來源或金額不符。");
export type LegacyJournalRow = z.infer<typeof legacyRowSchema>;
export type V2JournalRow = z.infer<typeof v2RowSchema>;
export type OverpaymentJournalRow = LegacyJournalRow | V2JournalRow;
export function journalSnapshot(row: OverpaymentJournalRow): string {
  return JSON.stringify(row.version === 1 ? legacyRowSchema.parse(row) : v2RowSchema.parse(row));
}
export function readOverpaymentJournal(): OverpaymentJournalRow[] {
  const read = <T,>(key: string, schema: z.ZodType<T>): T => {
    const raw = window.localStorage.getItem(key);
    return schema.parse(raw === null ? [] : JSON.parse(raw));
  };
  // A corrupt legacy journal must lock writes, never be ignored or migrated away.
  return [...read(ADMIN_CASH_JOURNAL_KEY, z.array(legacyRowSchema)), ...read(ADMIN_CASH_JOURNAL_V2_KEY, z.array(v2RowSchema))];
}
export function writeOverpaymentJournal(rows: OverpaymentJournalRow[], version: 1 | 2) {
  const key = version === 1 ? ADMIN_CASH_JOURNAL_KEY : ADMIN_CASH_JOURNAL_V2_KEY;
  const ownRows = rows.filter(row => row.version === version);
  const validated = version === 1 ? z.array(legacyRowSchema).parse(ownRows) : z.array(v2RowSchema).parse(ownRows);
  const raw = JSON.stringify(validated);
  window.localStorage.setItem(key, raw);
  if (window.localStorage.getItem(key) !== raw) throw Error("原操作紀錄無法可靠保存，未送出。");
}
export function difference(receivedCents: string, source: ResolvedOverpaymentSource): string | null {
  if (source.orderReceivableCents === null) return null;
  return (BigInt(receivedCents) - BigInt(source.orderReceivableCents) - BigInt(source.alreadyReturnedCents)).toString();
}
export function sameSource(row: OverpaymentJournalRow, source: ResolvedOverpaymentSource): boolean {
  return row.version === 1
    ? row.input.source.bankTransferId === source.bankTransferId || (row.input.source.shipmentId === source.shipmentId && row.input.source.paymentId === source.paymentId)
    : row.source.bankTransferId === source.bankTransferId || row.input.sourceId === source.sourceId || row.source.sourceIdentity === source.sourceIdentity;
}
export function journalAmount(row: OverpaymentJournalRow): string {
  return row.version === 1 ? row.input.amountCents : row.amountCents;
}
export function validateResolvedPreview(preview: ResolvedOverpaymentPreview, input: PreviewResolvedOverpaymentInput, source: ResolvedOverpaymentSource) {
  resolvedPreviewSchema.parse(preview);
  if (!preview.eligible || !preview.confirmationToken) throw Error(preview.reason || "原來源尚不符合結轉資格，請先核對原單。");
  if (JSON.stringify(resolvedSourceSchema.parse(preview.source)) !== JSON.stringify(resolvedSourceSchema.parse(source)) ||
    input.sourceId !== source.sourceId || input.sourceToken !== source.sourceToken ||
    preview.receivedCents !== input.receivedCents || preview.orderReceivableCents !== source.orderReceivableCents ||
    preview.alreadyReturnedCents !== source.alreadyReturnedCents || preview.amountCents !== difference(input.receivedCents, source) ||
    preview.amountCents === null || BigInt(preview.amountCents) <= BigInt(0))
    throw Error("會員、原單、發票或精確金額已變更；請重新搜尋原來源後核對，不能入帳。");
}
export function validateOverpaymentResult(result: CashCreditResult, row: OverpaymentJournalRow) {
  const source = row.version === 1 ? row.input.source : row.source;
  const userId = row.version === 1 ? row.input.userId : row.source.userId;
  if (result.kind !== "OVERPAYMENT_CREDIT" || result.operationKey !== row.input.operationKey ||
    result.userId !== userId || result.sourceShipmentId !== source.shipmentId || result.sourcePaymentId !== source.paymentId ||
    result.amountCents !== journalAmount(row) || !z.string().uuid().safeParse(result.operationId).success ||
    !centsStringSchema.safeParse(result.balanceBeforeCents).success || !centsStringSchema.safeParse(result.balanceAfterCents).success ||
    BigInt(result.balanceBeforeCents) + BigInt(journalAmount(row)) !== BigInt(result.balanceAfterCents))
    throw Error("原收據身分或精確餘額不符，維持鎖定，不重送。");
}
