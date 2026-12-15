import { and, eq } from 'drizzle-orm';
import { mallOrders } from '../../drizzle/schema';
import { mallDeductionOperations as ops } from '../../drizzle/extensions/mall-deductions';
import { database, fail, type Database } from './mallCore';
import { mallDeductionBasisTx, type MallDeductionResult } from './mallDeductions';
export async function readMallDeductionState(ownerId: number, orderId: number, db?: Database) {
  return (db ?? await database()).transaction(async tx => {
    const [order] = await tx.select().from(mallOrders).where(and(eq(mallOrders.id, orderId), eq(mallOrders.userId, ownerId)));
    if (!order) fail('找不到商城訂單', 'NOT_FOUND');
    const active = await mallDeductionBasisTx(tx, order);
    const [release] = await tx.select().from(ops).where(and(eq(ops.ownerId, ownerId), eq(ops.orderId, orderId), eq(ops.kind, 'RELEASE')));
    return { orderId, active: active?.result ?? null, release: release ? release.result as MallDeductionResult : null };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
