import { sql, type SQL } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createHash, randomUUID } from "node:crypto";

export interface PiggyCoinTx { execute(query: SQL): Promise<{ rows: any[] }> }
export const COIN_UNIT = "COIN_V1" as const;
const MAX = 9_000_000_000_000;
export function coinFail(message: string, code: "BAD_REQUEST" | "CONFLICT" | "PRECONDITION_FAILED" | "NOT_FOUND" | "FORBIDDEN" = "PRECONDITION_FAILED"): never { throw new TRPCError({ code, message }); }
export function coinInt(value: unknown, min = 0): number { const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value; if (typeof n !== "number" || !Number.isSafeInteger(n) || n < min || n > MAX) return coinFail("COIN_EXACT_INTEGER_REQUIRED", "BAD_REQUEST"); return n; }
export function coinId(value: unknown): number { return coinInt(value, 1); }
function sorted(v: any): any { if (Array.isArray(v)) return v.map(sorted); if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sorted(v[k])])); return v; }
export const coinHash = (v: unknown) => createHash("sha256").update(JSON.stringify(sorted(v))).digest("hex");
export function coinKey(key: string, max = 200): string { if (typeof key !== "string" || key.length < 8 || key.length > max || !/^[A-Za-z0-9_:./-]+$/.test(key)) return coinFail("COIN_BUSINESS_KEY_REQUIRED", "BAD_REQUEST"); return key; }
/** Common lock ordering with original referral bindings; caller retains the parent transaction. */
export async function lockPiggyCoins(tx: PiggyCoinTx) { await tx.execute(sql`SELECT pg_advisory_xact_lock(170725,1)`); await tx.execute(sql`SELECT pg_advisory_xact_lock(170726,1)`); }
export async function coinReceiptTx<T extends Record<string, any>>(tx: PiggyCoinTx, actorId: number, requestId: string, operation: string, payload: unknown, fn: (receiptId: string) => Promise<T>): Promise<T & { state: "CONFIRMED"; receiptId: string }> {
  coinId(actorId); coinKey(requestId, 128); await lockPiggyCoins(tx);
  const hash = coinHash({ operation, payload });
  const prior = (await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE actor_id=${actorId} AND request_id=${requestId} FOR UPDATE`)).rows[0];
  if (prior) { if (prior.request_hash !== hash || prior.operation !== operation) return coinFail("COIN_REQUEST_ID_PAYLOAD_MISMATCH", "CONFLICT"); return prior.result; }
  const id = randomUUID();
  // Receipt and all ledger/business effects commit or roll back together. There is no second transaction.
  await tx.execute(sql`INSERT INTO piggy_coin_receipts(id,actor_id,request_id,operation,request_hash,result) VALUES(${id}::uuid,${actorId},${requestId},${operation},${hash},'{}'::jsonb)`);
  const result = { ...await fn(id), state: "CONFIRMED" as const, receiptId: id };
  await tx.execute(sql`UPDATE piggy_coin_receipts SET result=${JSON.stringify(result)}::jsonb WHERE id=${id}::uuid`);
  return result;
}
export async function readPiggyCoinBalanceTx(tx: PiggyCoinTx, userId: number) {
  coinId(userId); const r = (await tx.execute(sql`SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=${userId}`)).rows[0];
  const balanceCoins = coinInt(r?.balance_coins ?? 0); return { unit: COIN_UNIT, balanceCoins, discountMoneyCents: balanceCoins * 10, legacyIncluded: false as const };
}
export async function postPiggyCoinLedgerTx(tx: PiggyCoinTx, input: { userId: number; deltaCoins: number; kind: string; businessKey: string; receiptId?: string; reversesId?: string; metadata?: Record<string, any> }) {
  await lockPiggyCoins(tx); coinId(input.userId); coinKey(input.businessKey); const delta = input.deltaCoins;
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > MAX) return coinFail("COIN_DELTA_INVALID");
  const metadata = input.metadata ?? {};
  const prior = (await tx.execute(sql`SELECT * FROM piggy_coin_ledger WHERE business_key=${input.businessKey} FOR UPDATE`)).rows[0];
  if (prior) {
    if (Number(prior.user_id) !== input.userId || Number(prior.delta_coins) !== delta || prior.kind !== input.kind || (prior.reverses_id ?? null) !== (input.reversesId ?? null) || coinHash(prior.metadata) !== coinHash(metadata)) return coinFail("COIN_SEMANTIC_BUSINESS_KEY_MISMATCH", "CONFLICT");
    return { ledgerId: prior.id as string, coins: Math.abs(delta), balanceCoins: coinInt(prior.balance_coins), moneyCents: Math.abs(delta) * 10, unit: COIN_UNIT };
  }
  const exists = (await tx.execute(sql`SELECT id FROM users WHERE id=${input.userId} FOR SHARE`)).rows[0]; if (!exists) return coinFail("COIN_OWNER_NOT_FOUND", "NOT_FOUND");
  await tx.execute(sql`INSERT INTO piggy_coin_accounts(user_id) VALUES(${input.userId}) ON CONFLICT DO NOTHING`);
  const account = (await tx.execute(sql`SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=${input.userId} FOR UPDATE`)).rows[0];
  const balanceCoins = coinInt(account.balance_coins) + delta;
  if (!Number.isSafeInteger(balanceCoins) || balanceCoins < 0 || balanceCoins > MAX) return coinFail("COIN_INSUFFICIENT_OR_RANGE");
  await tx.execute(sql`UPDATE piggy_coin_accounts SET balance_coins=${balanceCoins},updated_at=now() WHERE user_id=${input.userId}`);
  const ledgerId = randomUUID();
  await tx.execute(sql`INSERT INTO piggy_coin_ledger(id,user_id,delta_coins,balance_coins,kind,business_key,receipt_id,reverses_id,metadata) VALUES(${ledgerId}::uuid,${input.userId},${delta},${balanceCoins},${input.kind},${input.businessKey},${input.receiptId ?? null}::uuid,${input.reversesId ?? null}::uuid,${JSON.stringify(metadata)}::jsonb)`);
  return { ledgerId, coins: Math.abs(delta), balanceCoins, moneyCents: Math.abs(delta) * 10, unit: COIN_UNIT };
}
export interface PiggyCoinDebitInput {
  userId: number; requestId: string; businessKey: string;
  coins?: number; moneyCents?: number; integerNtd?: boolean;
  orderKind: "shipment" | "mall"; orderId: number;
}
export interface PiggyCoinRefundInput { userId: number; requestId: string; businessKey: string; debitLedgerId: string }
/** Server-only adapter. Parent cashier must independently lock/validate its canonical owned order,
 * final price, revision and allowed discount before calling debit. Neither legacy POINTS nor
 * withdrawable stars are read as funding. Do not add an equivalent legacy projection to this balance.
 * UNKNOWN transport results must be queried using the original requestId, never blindly reissued.
 */
export function piggyCoinFundingTx(tx: PiggyCoinTx) {
  return {
    read: (userId: number) => readPiggyCoinBalanceTx(tx, userId),
    debit: async (input: PiggyCoinDebitInput) => {
      coinId(input.userId); coinId(input.orderId);
      if (!["shipment", "mall"].includes(input.orderKind)) return coinFail("COIN_ORDER_KIND_INVALID", "BAD_REQUEST");
      const hasCoins = input.coins !== undefined, hasMoney = input.moneyCents !== undefined;
      if (!hasCoins && !hasMoney) return coinFail("COIN_AMOUNT_REQUIRED", "BAD_REQUEST");
      const coins = hasCoins ? coinInt(input.coins, 1) : coinInt(input.moneyCents, 1) / 10;
      if (!Number.isSafeInteger(coins) || coins < 1 || (hasMoney && coinInt(input.moneyCents, 1) !== coins * 10) || (input.integerNtd && coins % 10 !== 0)) return coinFail("COIN_EXACT_TEN_CENTS_OR_INTEGER_NTD_REQUIRED", "BAD_REQUEST");
      // Business identity includes immutable order. New requestIds cannot double-debit the same order.
      const businessKey = `fund:${input.orderKind}:${input.orderId}`;
      return coinReceiptTx(tx, input.userId, input.requestId, "funding.debit", { ...input, coins, businessKey }, async receiptId => {
        return postPiggyCoinLedgerTx(tx, { userId: input.userId, deltaCoins: -coins, kind: "CHECKOUT", businessKey, receiptId, metadata: { orderKind: input.orderKind, orderId: input.orderId, callerBusinessKey: coinKey(input.businessKey) } });
      });
    },
    refund: async (input: PiggyCoinRefundInput) => coinReceiptTx(tx, input.userId, input.requestId, "funding.refund", input, async receiptId => {
      const debit = (await tx.execute(sql`SELECT * FROM piggy_coin_ledger WHERE id=${input.debitLedgerId}::uuid FOR UPDATE`)).rows[0];
      if (!debit || Number(debit.user_id) !== input.userId || debit.kind !== "CHECKOUT" || Number(debit.delta_coins) >= 0 || debit.reverses_id) return coinFail("COIN_ORIGINAL_OWNED_DEBIT_REQUIRED");
      const prior = (await tx.execute(sql`SELECT * FROM piggy_coin_ledger WHERE reverses_id=${debit.id}::uuid FOR UPDATE`)).rows[0];
      if (prior) return { ledgerId: prior.id as string, coins: Number(prior.delta_coins), moneyCents: Number(prior.delta_coins) * 10, balanceCoins: coinInt(prior.balance_coins), unit: COIN_UNIT };
      return postPiggyCoinLedgerTx(tx, { userId: input.userId, deltaCoins: coinInt(-Number(debit.delta_coins), 1), kind: "REFUND", businessKey: `refund:${debit.id}`, reversesId: debit.id, receiptId, metadata: { debitLedgerId: debit.id } });
    }),
  };
}
