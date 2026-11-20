import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { operationReceipts } from "../../drizzle/schema";
import { cartOperationIdentitySchema, matchesCartOperationReceipt, type MallCartOperationIdentity, type MallCartOperationReceipt } from "../../shared/mall";
import type { Reader, Tx } from "./mallCore";

/** The key encodes kind + subject because the existing receipt table has no subject column.
 * CHECK expansion is a parent-gated migration, not executed here; V413 inserts fail closed.
 * These helpers never open a DB connection or a second transaction.
 */
export function cartOperationIdentity(actorId: number, kind: MallCartOperationIdentity["kind"], subjectId: number, key: string): MallCartOperationIdentity {
  return cartOperationIdentitySchema.parse({ actorId, action: "COMMITTED", kind, subjectId, key });
}
export function cartOperationHash(identity: MallCartOperationIdentity, input: unknown): string {
  const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort().filter(k => k !== "operationKey" && v[k] !== undefined).map(k => [k, canonical(v[k])])) : v;
  return createHash("sha256").update(JSON.stringify([identity.actorId, identity.action, identity.kind, identity.subjectId, canonical(input)])).digest("hex");
}
function condition(identity: MallCartOperationIdentity) {
  cartOperationIdentitySchema.parse(identity);
  return and(eq(operationReceipts.actorId, identity.actorId), eq(operationReceipts.operationKind, identity.kind), eq(operationReceipts.operationKey, identity.key));
}
function receipt(identity: MallCartOperationIdentity, row: typeof operationReceipts.$inferSelect): MallCartOperationReceipt {
  const result = { ...identity, state: "confirmed" as const, resourceType: "mall_cart" as const, resourceIds: row.resourceIds, confirmedAt: row.committedAt?.toISOString() };
  if (row.actorId !== identity.actorId || row.operationKind !== identity.kind || row.operationKey !== identity.key || !/^[a-f0-9]{64}$/.test(row.requestHash) || !matchesCartOperationReceipt(result, identity))
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認原購物車操作" });
  return result as MallCartOperationReceipt;
}
export async function readCartOperationReceipt(db: Reader, identity: MallCartOperationIdentity) {
  const [row] = await db.select().from(operationReceipts).where(condition(identity));
  return row ? receipt(identity, row) : { state: "unconfirmed" as const };
}
/** Called after the member cart lock, before any business guard or mutation. */
export async function lockCartOperationReceipt(tx: Tx, identity: MallCartOperationIdentity, hash: string): Promise<MallCartOperationReceipt | null> {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid cart request hash");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`v414:cart:${identity.actorId}:${identity.action}:${identity.kind}:${identity.subjectId}:${identity.key}`}, 0))`);
  const [row] = await tx.select().from(operationReceipts).where(condition(identity));
  if (!row) return null;
  if (row.requestHash !== hash) throw new TRPCError({ code: "CONFLICT", message: "原操作內容已不同，請查看購物車；勿重複送出" });
  return receipt(identity, row);
}
export async function saveCartOperationReceipt(tx: Tx, identity: MallCartOperationIdentity, hash: string, resourceIds: number[]): Promise<MallCartOperationReceipt> {
  if (!/^[a-f0-9]{64}$/.test(hash) || resourceIds.length !== 1 || !Number.isSafeInteger(resourceIds[0]) || resourceIds[0] <= 0 || resourceIds[0] > 2147483647 || identity.kind !== "mall_cart_add" && resourceIds[0] !== identity.subjectId) throw new Error("Invalid cart receipt result");
  const [row] = await tx.insert(operationReceipts).values({ actorId: identity.actorId, operationKind: identity.kind, operationKey: identity.key, requestHash: hash, resourceIds: [...resourceIds] }).returning();
  if (!row || row.requestHash !== hash) throw new Error("Missing cart operation receipt");
  return receipt(identity, row);
}
