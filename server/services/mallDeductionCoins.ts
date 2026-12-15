import { piggyCoinFundingTx, lockPiggyCoins } from './piggyCoinsFunding';
import { cashHash } from './cashWalletMath';
import type { MallCoinFundingAdapter } from './mallDeductionFunding';
/** Only the central COIN_V1 ledger. No writes to historical POINTS or alternate balances. */
export const mallPiggyCoinFunding: MallCoinFundingAdapter = {
  async snapshotTx(tx, ownerId, locked) {
    if (locked) await lockPiggyCoins(tx);
    const value = await piggyCoinFundingTx(tx).read(ownerId);
    return { unit: value.unit, availableCoins: String(value.balanceCoins), fingerprint: cashHash(value) };
  },
  async debitTx(tx, input) {
    const result = await piggyCoinFundingTx(tx).debit({ userId: input.ownerId, requestId: `mall_apply_${input.operationId}`, businessKey: `mall:${input.orderId}:deduction`, orderKind: 'mall', orderId: input.orderId, coins: Number(input.coins) });
    return { receiptId: result.ledgerId };
  },
  async releaseTx(tx, input) {
    const result = await piggyCoinFundingTx(tx).refund({ userId: input.ownerId, requestId: `mall_release_${input.operationId}`, businessKey: `mall:${input.orderId}:release`, debitLedgerId: input.originalReceiptId });
    return { receiptId: result.ledgerId };
  },
};
