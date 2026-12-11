import {
  pgTable,
  uuid,
  integer,
  varchar,
  text,
  bigint,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users, wallets, shipments, payments, transactions } from "./schema";
import type {
  CashOperationKind,
  CashOperationResult,
} from "../shared/cashWallet";

/** Additive only. Installation/privileges/immutability trigger belong to reviewed DDL, never startup. */
export const cashWalletOperations = pgTable(
  "cash_wallet_operations",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").$type<CashOperationKind>().notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    walletId: integer("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "restrict" }),
    actorId: integer("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    operationKey: varchar("operation_key", { length: 128 }).notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    amountCents: bigint("amount_cents", { mode: "bigint" }).notNull(),
    balanceBeforeCents: bigint("balance_before_cents", {
      mode: "bigint",
    }).notNull(),
    balanceAfterCents: bigint("balance_after_cents", {
      mode: "bigint",
    }).notNull(),
    sourceKey: text("source_key"),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "restrict" }),
    paymentId: integer("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    reversesOperationId: uuid("reverses_operation_id").references(
      (): AnyPgColumn => cashWalletOperations.id,
      { onDelete: "restrict" }
    ),
    legacyTransactionId: integer("legacy_transaction_id").references(
      () => transactions.id,
      { onDelete: "restrict" }
    ),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull(),
    result: jsonb("result").$type<CashOperationResult>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  t => [
    uniqueIndex("cash_ops_actor_key_unique").on(t.actorId, t.operationKey),
    uniqueIndex("cash_ops_credit_source_unique")
      .on(t.sourceKey)
      .where(sql`${t.kind} = 'OVERPAYMENT_CREDIT'`),
    uniqueIndex("cash_ops_credit_transfer_unique")
      .on(sql`(${t.evidence}->'source'->>'bankTransferId')`)
      .where(sql`${t.kind} = 'OVERPAYMENT_CREDIT'`),
    uniqueIndex("cash_ops_apply_shipment_unique")
      .on(t.shipmentId)
      .where(sql`${t.kind} = 'SHIPMENT_APPLY'`),
    uniqueIndex("cash_ops_release_apply_unique")
      .on(t.reversesOperationId)
      .where(sql`${t.kind} = 'SHIPMENT_RELEASE'`),
    uniqueIndex("cash_ops_legacy_unique")
      .on(t.legacyTransactionId)
      .where(sql`${t.legacyTransactionId} IS NOT NULL`),
    index("cash_ops_owner_created_idx").on(
      t.userId,
      t.createdAt.desc(),
      t.id.desc()
    ),
    check(
      "cash_ops_kind_fields_check",
      sql`(${t.kind} = 'OVERPAYMENT_CREDIT' AND ${t.sourceKey} IS NOT NULL AND ${t.sourceKey} ~ '^[a-f0-9]{64}$' AND ${t.reversesOperationId} IS NULL) OR (${t.kind} = 'SHIPMENT_APPLY' AND ${t.sourceKey} IS NULL AND ${t.reversesOperationId} IS NULL) OR (${t.kind} = 'SHIPMENT_RELEASE' AND ${t.sourceKey} IS NULL AND ${t.reversesOperationId} IS NOT NULL AND ${t.reversesOperationId} <> ${t.id})`
    ),
    check(
      "cash_ops_key_hash_check",
      sql`${t.operationKey} ~ '^[A-Za-z0-9_-]{8,128}$' AND ${t.requestHash} ~ '^[a-f0-9]{64}$'`
    ),
    check(
      "cash_ops_positive_ids_check",
      sql`${t.userId}>0 AND ${t.walletId}>0 AND ${t.actorId}>0 AND ${t.shipmentId}>0 AND ${t.paymentId}>0 AND (${t.legacyTransactionId} IS NULL OR ${t.legacyTransactionId}>0)`
    ),
    check(
      "cash_ops_amount_balance_check",
      sql`${t.amountCents} BETWEEN 1 AND 999999999999 AND ${t.balanceBeforeCents} BETWEEN 0 AND 999999999999 AND ${t.balanceAfterCents} BETWEEN 0 AND 999999999999 AND ((${t.kind}='SHIPMENT_APPLY' AND ${t.balanceBeforeCents}-${t.amountCents}=${t.balanceAfterCents}) OR (${t.kind} IN ('OVERPAYMENT_CREDIT','SHIPMENT_RELEASE') AND ${t.balanceBeforeCents}+${t.amountCents}=${t.balanceAfterCents}))`
    ),
    check(
      "cash_ops_json_check",
      sql`jsonb_typeof(${t.evidence})='object' AND jsonb_typeof(${t.result})='object'`
    ),
    check(
      "cash_ops_credit_transfer_check",
      sql`${t.kind}<>'OVERPAYMENT_CREDIT' OR (${t.evidence}->'source'->>'bankTransferId' IS NOT NULL AND ${t.evidence}->'source'->>'bankTransferId' ~ '^[1-9][0-9]{0,9}$' AND ${t.evidence}->'attestation'->>'legacyCreditReviewReference' IS NOT NULL AND length(btrim(${t.evidence}->'attestation'->>'legacyCreditReviewReference')) BETWEEN 1 AND 256)`
    ),
  ]
);
export type CashOperationRow = typeof cashWalletOperations.$inferSelect;
export type InsertCashOperationRow = typeof cashWalletOperations.$inferInsert;
