import { sql } from "drizzle-orm";
import { getDb } from "../db";

const SHIPMENT_LIFECYCLE_SCHEMA_STATEMENTS = [
  `
    CREATE TABLE IF NOT EXISTS "shipment_status_events" (
      "id" serial PRIMARY KEY NOT NULL,
      "shipmentId" integer NOT NULL,
      "userId" integer NOT NULL,
      "previousStatus" varchar(32),
      "status" varchar(32) NOT NULL,
      "source" varchar(32) NOT NULL,
      "actorUserId" integer,
      "reason" text,
      "metadata" json,
      "createdAt" timestamp DEFAULT now() NOT NULL
    )
  `,
  `CREATE INDEX IF NOT EXISTS "shipmentStatusEvents_shipmentId_createdAt_idx" ON "shipment_status_events" ("shipmentId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "shipmentStatusEvents_userId_createdAt_idx" ON "shipment_status_events" ("userId", "createdAt")`,
  `
    CREATE TABLE IF NOT EXISTS "notification_outbox" (
      "id" serial PRIMARY KEY NOT NULL,
      "notificationId" integer NOT NULL,
      "userId" integer NOT NULL,
      "lineUserId" varchar(128) NOT NULL,
      "event" varchar(64) NOT NULL,
      "message" text NOT NULL,
      "actionUrl" text,
      "status" varchar(16) DEFAULT 'PENDING' NOT NULL,
      "attempts" integer DEFAULT 0 NOT NULL,
      "availableAt" timestamp DEFAULT now() NOT NULL,
      "lockedAt" timestamp,
      "sentAt" timestamp,
      "lastError" text,
      "createdAt" timestamp DEFAULT now() NOT NULL,
      "updatedAt" timestamp DEFAULT now() NOT NULL
    )
  `,
  `CREATE INDEX IF NOT EXISTS "notificationOutbox_status_availableAt_idx" ON "notification_outbox" ("status", "availableAt")`,
  `CREATE INDEX IF NOT EXISTS "notificationOutbox_userId_createdAt_idx" ON "notification_outbox" ("userId", "createdAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "notificationOutbox_notificationId_unique" ON "notification_outbox" ("notificationId")`,
] as const;

type StatementExecutor = (statement: string) => Promise<unknown>;

export async function applyShipmentLifecycleSchemaStatements(execute: StatementExecutor): Promise<void> {
  for (const statement of SHIPMENT_LIFECYCLE_SCHEMA_STATEMENTS) await execute(statement);
}

/**
 * Ensures V384's additive, idempotent schema before production requests are
 * served. It never changes historic shipment status, finance, invoice or
 * notification data.
 */
export async function ensureProductionShipmentLifecycleSchema(): Promise<void> {
  if (process.env.NODE_ENV !== "production" || process.env.STAGING_MODE === "true") return;
  const db = await getDb();
  if (!db) throw new Error("Production DB unavailable; shipment lifecycle schema cannot be verified");
  await db.transaction((tx) => applyShipmentLifecycleSchemaStatements((statement) => tx.execute(sql.raw(statement))));
  console.log("[V384] Shipment lifecycle and notification outbox schema is present and verified.");
}
