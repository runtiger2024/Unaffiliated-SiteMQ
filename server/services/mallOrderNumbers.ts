import { sql } from "drizzle-orm";
import { mallOrderNumberCounters } from "../../drizzle/schema";
import { mallTaipeiMinute, formatMallOrderNo } from "../../shared/mallV397Checkout";
import { fail, type Tx } from "./mallCore";
/** Called only after idempotency result and all checkout validations, in the order transaction. */
export async function allocateMallOrderNo(tx: Tx, createdAt: Date): Promise<string> {
  const minute = mallTaipeiMinute(createdAt);
  // Keep the existing column/schema, but all minutes of a Taipei day share ONE key.
  // The visible timestamp remains the actual order minute; old orders are never renumbered.
  const dayKey = `${minute.slice(0, 8)}0000`;
  const [counter] = await tx.insert(mallOrderNumberCounters)
    .values({ taipeiMinute: dayKey, lastSequence: BigInt(588), updatedAt: createdAt })
    .onConflictDoUpdate({ target: mallOrderNumberCounters.taipeiMinute,
      set: { lastSequence: sql`${mallOrderNumberCounters.lastSequence} + 1`, updatedAt: createdAt } })
    .returning({ lastSequence: mallOrderNumberCounters.lastSequence });
  if (!counter) fail("FS_SEQUENCE_ALLOCATION_FAILED", "CONFLICT");
  return formatMallOrderNo(minute, counter.lastSequence);
}
function isOrderNoConflict(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < 5; depth++) {
    if (!current || typeof current !== "object") return false;
    const record = current as Record<string, unknown>;
    if (record.code === "23505" && record.constraint === "mallOrders_orderNo_unique") return true;
    current = record.cause;
  }
  return false;
}
/** Reserve each counter increment outside the insert savepoint, so an orderNo unique
 * collision retries the NEXT sequence in the SAME transaction, never random/UUID.
 * All non-orderNo failures propagate and roll back the complete checkout transaction. */
export async function insertOrderWithFsNumber<T>(tx: Tx, createdAt: Date, insert: (orderNo: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const orderNo = await allocateMallOrderNo(tx, createdAt);
    await tx.execute(sql`SAVEPOINT mall_fs_insert`);
    try {
      const result = await insert(orderNo);
      await tx.execute(sql`RELEASE SAVEPOINT mall_fs_insert`);
      return result;
    } catch (error) {
      await tx.execute(sql`ROLLBACK TO SAVEPOINT mall_fs_insert`);
      await tx.execute(sql`RELEASE SAVEPOINT mall_fs_insert`);
      if (!isOrderNoConflict(error)) throw error;
    }
  }
  fail("FS_SEQUENCE_CONFLICT_RETRY_REQUIRED", "CONFLICT");
}
