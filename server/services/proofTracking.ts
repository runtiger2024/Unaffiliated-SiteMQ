import { createHash, timingSafeEqual } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { shipments, users, systemSettings } from '../../drizzle/schema';
import { proofTracking } from '../../drizzle/extensions/proofTracking';
import { getDb, withTransaction } from '../db';
import { lockShipmentRow, type ShipmentTx } from './shipmentCompletion';
import { lockSeaExpressFinancialContext } from './seaExpressFinancialGuard';
import { validateSeaProofIdentity } from './seaExpressShipmentFinancial';
import { assertShipmentCancellationOpenTx, readCancellationEventsTx, latestCancellation } from './shipmentCancellationFence';
import { readProofFinancialRows, shipmentProofEligibility } from './v414ProofEligibility';
import { currentProofEvent, readProofHistory, projectProofReview } from './paymentProofHistory';
import type { CheckoutOptions } from './shipmentCashier';

const KEY = /^[A-Za-z0-9_-]{16,128}$/;
const HEX = /^[a-f0-9]{64}$/;
const id = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0;
function fail(message: string, code: 'CONFLICT' | 'NOT_FOUND' | 'PRECONDITION_FAILED' | 'BAD_REQUEST' = 'PRECONDITION_FAILED'): never { throw new TRPCError({ code, message }); }
export type ProofTrackingMark = { shipmentId: number; expectedRevision: number; confirmationToken: string; operationKey: string };
export type ProofTrackingTarget = { kind: 'shipment'; key: string; orderId: number; orderNo: string; paymentId: number; revision: number; amountCents: string; purpose: '集運付款憑證' };
export type ProofTrackingReceipt = { state: 'confirmed'; shipmentId: number; paymentId: number; confirmedRevision: number; transferCents: string; confirmedAt: string; operationKey: string; replayed: boolean };
export type ProofTrackingBankAdapter = { options(shipmentId: number, actorId: number): Promise<CheckoutOptions> };
const bank: ProofTrackingBankAdapter = { options: async (shipmentId, actorId) => (await import('./shipmentCashier')).shipmentCheckoutOptions(shipmentId, actorId) };

async function owner(tx: ShipmentTx, shipmentId: number, actorId: number) {
  if (!id(actorId) || !id(shipmentId)) fail('轉帳追蹤資料無效', 'BAD_REQUEST');
  const s = await lockShipmentRow(tx, shipmentId);
  const [u] = await tx.select({ active: users.isActive }).from(users).where(eq(users.id, actorId)).for('share');
  if (s.userId !== actorId || !u?.active) fail('集運單不存在', 'NOT_FOUND');
  return s;
}
/** Uses the canonical parent -> financial lock order, including sea/cash funding.
 * No provider call, proof capture, payment/ledger write, or legacy repair. */
async function eligible(tx: ShipmentTx, s: Awaited<ReturnType<typeof owner>>): Promise<ProofTrackingTarget | null> {
  try { await assertShipmentCancellationOpenTx(tx, s.id); }
  catch (e) { if (e instanceof TRPCError && e.code === 'CONFLICT') return null; throw e; }
  const events = await readCancellationEventsTx(tx, s.id);
  // UNKNOWN/DISPATCHING/READY online intents all block; never reopen a bank lane.
  if (events.some(e => e.action === 'APP_CASHIER_INTENT' || e.dedupeKey === 'app_cashier_v1_original_payment')) return null;
  const cancellation = latestCancellation(events);
  const lastCancellation = events.filter(e => e.action === 'SHIPMENT_CANCEL_V1').at(-1);
  if (lastCancellation && (!cancellation || cancellation.event.id !== lastCancellation.id || !['NONE','REJECTED'].includes(cancellation.journal.state))) return null;
  const sea = await lockSeaExpressFinancialContext(tx, s.id, { role: 'MEMBER', id: s.userId });
  if (sea) await validateSeaProofIdentity(sea);
  const rows = await readProofFinancialRows(tx, s, true);
  const history = await readProofHistory(tx, { kind: 'SHIPMENT', id: s.id });
  const current = currentProofEvent(history);
  const round = current ? history.filter(e => e.id >= current.id) : [];
  const waiting = !!s.paymentProof || !!s.paymentProofUploadedAt || !!current && !round.some(e => e.eventType === 'REJECTED');
  const review = projectProofReview(history, { status: waiting ? 'waiting_review' : 'awaiting_proof', canSubmit: !waiting && shipmentProofEligibility(s, rows, history, 'SUBMITTED', !!sea).allowed });
  if (waiting || !review.canSubmitProof || !['AWAITING_PROOF','UNREADABLE','DETAIL_MISMATCH','REJECTED'].includes(review.displayState) || rows.payments.length !== 1 || !s.shipmentNo?.trim()) return null;
  const p = rows.payments[0];
  if (!['transfer', 'ecpay', null].includes(p.paymentGateway) || p.errorMessage || rows.transfers.some(t => !!t.receiptImageUrl || ['reviewing','approved'].includes(t.status))) return null;
  const [setting] = await tx.select().from(systemSettings).where(eq(systemSettings.key, 'feature_config')).for('share');
  let flags: unknown = setting?.value;
  if (typeof flags === 'string') { try { flags = JSON.parse(flags); } catch { return null; } }
  if (!flags || typeof flags !== 'object' || (flags as Record<string, unknown>).transferEnabled !== true) return null;
  const cents = rows.cashFunding?.kind === 'MIXED' ? rows.cashFunding.transferCents : (() => {
    const [whole, fraction = ''] = p.amount.split('.');
    if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return '';
    return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))).toString();
  })();
  if (!/^[1-9]\d{0,15}$/.test(cents)) return null;
  return { kind: 'shipment', key: `shipment:${s.id}`, orderId: s.id, orderNo: s.shipmentNo, paymentId: p.id, revision: s.revision, amountCents: cents, purpose: '集運付款憑證' };
}
function receipt(row: typeof proofTracking.$inferSelect, replayed: boolean): ProofTrackingReceipt {
  return { state: 'confirmed', shipmentId: row.shipmentId, paymentId: row.paymentId, confirmedRevision: row.confirmedRevision, transferCents: row.transferCents, confirmedAt: row.confirmedAt.toISOString(), operationKey: row.operationKey, replayed };
}
export async function markProofTracking(input: ProofTrackingMark, actorId: number, adapter: ProofTrackingBankAdapter = bank): Promise<ProofTrackingReceipt> {
  if (!id(input.shipmentId) || !id(input.expectedRevision) || !id(actorId) || !KEY.test(input.operationKey) || !HEX.test(input.confirmationToken)) fail('轉帳追蹤資料無效', 'BAD_REQUEST');
  const hash = createHash('sha256').update(JSON.stringify([actorId, input.shipmentId, input.expectedRevision, input.operationKey, input.confirmationToken])).digest('hex');
  // Check an existing immutable receipt first: replay never needs a new quote or payment.
  const prior = await readProofTrackingReceipt(input.shipmentId, actorId, input.operationKey);
  if (prior.state === 'confirmed') {
    const db = await getDb(); if (!db) throw Error('DB not available');
    const [saved] = await db.select({ hash: proofTracking.requestHash }).from(proofTracking).where(and(eq(proofTracking.shipmentId, input.shipmentId), eq(proofTracking.userId, actorId)));
    if (prior.confirmedRevision !== input.expectedRevision || saved?.hash !== hash) fail('原確認版本或內容不一致', 'CONFLICT');
    return prior;
  }
  const quote = await adapter.options(input.shipmentId, actorId);
  const transfer = quote.options.find(o => o.id === 'transfer');
  if (quote.shipmentId !== input.shipmentId || quote.revision !== input.expectedRevision || !quote.payable || !quote.transferEnabled || quote.operation || !transfer || !quote.confirmationToken || !HEX.test(quote.confirmationToken) || !timingSafeEqual(Buffer.from(quote.confirmationToken), Buffer.from(input.confirmationToken))) fail('原轉帳選項已更新，請下拉重新確認');
  return withTransaction(async (tx: ShipmentTx) => {
    const s = await owner(tx, input.shipmentId, actorId);
    const [existing] = await tx.select().from(proofTracking).where(eq(proofTracking.shipmentId, s.id));
    if (existing) {
      if (existing.userId !== actorId || existing.operationKey !== input.operationKey || existing.confirmedRevision !== input.expectedRevision || existing.requestHash !== hash) fail('已有轉帳確認紀錄，請查詢原紀錄', 'CONFLICT');
      return receipt(existing, true);
    }
    if (s.revision !== input.expectedRevision) fail('本單版本已更新', 'CONFLICT');
    const target = await eligible(tx, s);
    if (!target || target.amountCents !== transfer.totalCents || transfer.feeCents !== '0') fail('本單目前不可登記待憑證');
    const [saved] = await tx.insert(proofTracking).values({ shipmentId: s.id, userId: actorId, paymentId: target.paymentId, confirmedRevision: s.revision, transferCents: target.amountCents, operationKey: input.operationKey, requestHash: hash }).returning();
    return receipt(saved, false);
  });
}
export async function readProofTrackingReceipt(shipmentId: number, actorId: number, operationKey: string): Promise<ProofTrackingReceipt | { state: 'unconfirmed' }> {
  if (!id(shipmentId) || !id(actorId) || !KEY.test(operationKey)) fail('轉帳追蹤查詢無效', 'BAD_REQUEST');
  return withTransaction(async (tx: ShipmentTx) => {
    const s = await owner(tx, shipmentId, actorId);
    const [row] = await tx.select().from(proofTracking).where(and(eq(proofTracking.shipmentId, s.id), eq(proofTracking.userId, actorId)));
    if (!row) return { state: 'unconfirmed' as const };
    // New device can recover the canonical receipt using deterministic per-order key.
    if (row.operationKey !== operationKey) fail('請查看原轉帳確認紀錄', 'CONFLICT');
    return receipt(row, true);
  });
}
export async function listPendingProofTracking(actorId: number, afterId = 0, limit = 50): Promise<{ items: ProofTrackingTarget[]; nextAfterId: number | null }> {
  if (!id(actorId) || !Number.isSafeInteger(afterId) || afterId < 0 || !id(limit) || limit > 100) fail('待憑證查詢無效', 'BAD_REQUEST');
  const db = await getDb(); if (!db) throw Error('DB not available');
  // Bound each request. Cursor advances over tracked rows, not just eligible output.
  const { gt } = await import('drizzle-orm');
  const candidates = await db.select({ shipmentId: proofTracking.shipmentId }).from(proofTracking).where(and(eq(proofTracking.userId, actorId), gt(proofTracking.shipmentId, afterId))).orderBy(asc(proofTracking.shipmentId)).limit(limit + 1);
  const page = candidates.slice(0, limit), items: ProofTrackingTarget[] = [];
  for (const row of page) await withTransaction(async (tx: ShipmentTx) => {
    const s = await owner(tx, row.shipmentId, actorId);
    const [tracking] = await tx.select().from(proofTracking).where(and(eq(proofTracking.shipmentId, s.id), eq(proofTracking.userId, actorId)));
    if (!tracking) return;
    try {
      const target = await eligible(tx, s);
      if (target && target.paymentId === tracking.paymentId && target.revision >= tracking.confirmedRevision) items.push(target);
    } catch (e) {
      // Known business conflicts suppress a reminder; DB/network failures propagate.
      if (!(e instanceof TRPCError) || !['CONFLICT','PRECONDITION_FAILED','BAD_REQUEST','FORBIDDEN'].includes(e.code)) throw e;
    }
  });
  return { items, nextAfterId: candidates.length > limit ? page.at(-1)!.shipmentId : null };
}
