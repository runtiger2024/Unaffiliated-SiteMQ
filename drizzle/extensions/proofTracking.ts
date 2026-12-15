import { sql } from 'drizzle-orm';
import { pgTable, integer, varchar, timestamp, uniqueIndex, index, check } from 'drizzle-orm/pg-core';
import { shipments, users, payments } from '../schema';

/** A verified checkout CHOICE receipt, never a payment/ledger fact. Immutable. */
export const proofTracking = pgTable('shipment_proof_tracking', {
  shipmentId: integer('shipment_id').primaryKey().references(() => shipments.id, { onDelete: 'restrict' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  paymentId: integer('payment_id').notNull().references(() => payments.id, { onDelete: 'restrict' }),
  confirmedRevision: integer('confirmed_revision').notNull(),
  transferCents: varchar('transfer_cents', { length: 16 }).notNull(),
  operationKey: varchar('operation_key', { length: 128 }).notNull(),
  requestHash: varchar('request_hash', { length: 64 }).notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('shipment_proof_tracking_owner_key').on(t.userId, t.operationKey),
  index('shipment_proof_tracking_owner').on(t.userId, t.shipmentId),
  check('shipment_proof_tracking_revision_positive', sql`${t.confirmedRevision} > 0`),
  check('shipment_proof_tracking_amount_positive', sql`${t.transferCents} ~ '^[1-9][0-9]{0,15}$'`),
  check('shipment_proof_tracking_hash', sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
]);
