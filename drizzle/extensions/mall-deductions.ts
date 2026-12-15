import { pgTable, uuid, integer, varchar, jsonb, timestamp, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { mallOrders, users } from '../schema';
export const mallDeductionOperations = pgTable('mall_deduction_operations', {
  id: uuid('id').primaryKey(), ownerId: integer('ownerId').notNull().references(() => users.id),
  orderId: integer('orderId').notNull().references(() => mallOrders.id),
  kind: varchar('kind', { length: 8 }).$type<'APPLY' | 'RELEASE'>().notNull(),
  operationKey: varchar('operationKey', { length: 128 }).notNull(), requestHash: varchar('requestHash', { length: 64 }).notNull(),
  reversesId: uuid('reversesId'), evidence: jsonb('evidence').notNull(), result: jsonb('result').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('mall_deduction_owner_key').on(t.ownerId, t.operationKey),
  uniqueIndex('mall_deduction_one_apply').on(t.orderId).where(sql`${t.kind} = 'APPLY'`),
  uniqueIndex('mall_deduction_one_release').on(t.reversesId).where(sql`${t.kind} = 'RELEASE'`),
  check('mall_deduction_kind', sql`(${t.kind} = 'APPLY' AND ${t.reversesId} IS NULL) OR (${t.kind} = 'RELEASE' AND ${t.reversesId} IS NOT NULL)`),
]);
