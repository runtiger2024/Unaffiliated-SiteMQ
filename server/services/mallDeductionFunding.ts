import { and, eq } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { wallets, transactions, type Wallet } from '../../drizzle/schema';
import { changeCashWalletBalanceTx } from './cashWallet';
import { decimalToCashCents } from './cashWalletMath';
import type { Tx } from './mallCore';

/** COIN_V1 only. Historical wallets.points is deliberately never read, edited or repriced here. */
export interface MallCoinSnapshot { unit: 'COIN_V1'; availableCoins: string; fingerprint: string }
export interface MallCoinFundingAdapter {
  snapshotTx(tx: Tx, ownerId: number, locked: boolean): Promise<MallCoinSnapshot>;
  debitTx(tx: Tx, input: { ownerId: number; coins: string; orderId: number; operationId: string; at: Date }): Promise<{ receiptId: string }>;
  releaseTx(tx: Tx, input: { ownerId: number; coins: string; orderId: number; operationId: string; originalReceiptId: string; at: Date }): Promise<{ receiptId: string }>;
}
export interface MallDeductionGuards {
  /** Must read approved persisted operational flags/policy, never client fields or default true. */
  assertEnabledTx(tx: Tx, ownerId: number, locked: boolean): Promise<{ fingerprint: string; maxCoinDiscountBps: number }>;
}
let configured: { guards: MallDeductionGuards; coins: MallCoinFundingAdapter } | undefined;
export function configureMallDeductionFunding(value: { guards: MallDeductionGuards; coins: MallCoinFundingAdapter }) { configured = value; }
export function mallFundingIntegration() {
  if (!configured) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'MALL_DEDUCTION_GUARD_REQUIRED' });
  return configured;
}
export async function mallWalletTx(tx: Tx, ownerId: number, locked: boolean): Promise<Wallet> {
  const q = tx.select().from(wallets).where(eq(wallets.userId, ownerId));
  const w = (await (locked ? q.for('update') : q))[0];
  if (!w) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'MALL_WALLET_REQUIRED' });
  return w;
}
/** Caller owns order -> payment -> wallet locks. Reuses canonical cash CAS kernel, never shipment APIs. */
export async function changeMallCashTx(tx: Tx, wallet: Wallet, delta: bigint, orderId: number, at: Date) {
  const next = await changeCashWalletBalanceTx(tx, wallet, delta, at);
  const projection = Number(delta) / 100;
  let transactionId: number | null = null;
  if (Number.isFinite(projection) && Math.fround(projection) === projection && delta !== 0n) {
    const [ledger] = await tx.insert(transactions).values({ walletId: wallet.id, amount: projection,
      type: delta < 0n ? 'MALL_CASH_APPLY' : 'MALL_CASH_RELEASE', status: 'COMPLETED', pointsChange: 0,
      relatedType: 'mall_order', relatedId: orderId, description: '商城現金餘額原單扣抵／退還', createdAt: at, updatedAt: at }).returning();
    if (!ledger || ledger.walletId !== wallet.id || ledger.amount !== projection || ledger.pointsChange !== 0) throw new Error('MALL_CASH_LEDGER_INVALID');
    transactionId = ledger.id;
  }
  if (next.points !== wallet.points || decimalToCashCents(next.balance) !== decimalToCashCents(wallet.balance) + delta) throw new Error('MALL_CASH_READBACK_INVALID');
  return { wallet: next, transactionId };
}
