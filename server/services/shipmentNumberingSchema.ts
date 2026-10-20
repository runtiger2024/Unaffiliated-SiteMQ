import { sql } from "drizzle-orm";
import { getDb } from "../db";

const SHIPMENT_NUMBERING_SCHEMA_STATEMENTS = [
  `
    CREATE TABLE IF NOT EXISTS "shipment_boxes" (
      "id" serial PRIMARY KEY NOT NULL,
      "shipmentId" integer NOT NULL,
      "packageId" integer NOT NULL,
      "sourceBoxNumber" integer NOT NULL,
      "displaySequence" integer NOT NULL,
      "shipmentBoxNo" varchar(80) NOT NULL,
      "length" real,
      "width" real,
      "height" real,
      "weight" real,
      "cbm" real,
      "type" varchar(32),
      "remark" text,
      "createdAt" timestamp DEFAULT now() NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS "shipment_number_counters" (
      "taipeiBusinessDate" varchar(10) PRIMARY KEY NOT NULL,
      "lastSequence" integer NOT NULL,
      "updatedAt" timestamp DEFAULT now() NOT NULL
    )
  `,
  `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "numberScheme" varchar(32)`,
  `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "taipeiBusinessDate" varchar(10)`,
  `ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "dailySequence" integer`,
  `CREATE INDEX IF NOT EXISTS "shipmentBoxes_shipmentId_idx" ON "shipment_boxes" ("shipmentId")`,
  `CREATE INDEX IF NOT EXISTS "shipmentBoxes_packageId_idx" ON "shipment_boxes" ("packageId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "shipmentBoxes_shipment_displaySequence_unique" ON "shipment_boxes" ("shipmentId", "displaySequence")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "shipmentBoxes_shipmentBoxNo_unique" ON "shipment_boxes" ("shipmentBoxNo")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "shipments_taipeiBusinessDate_dailySequence_unique" ON "shipments" ("taipeiBusinessDate", "dailySequence")`,
] as const;

type StatementExecutor = (statement: string) => Promise<unknown>;

export async function applyShipmentNumberingSchemaStatements(execute: StatementExecutor): Promise<void> {
  for (const statement of SHIPMENT_NUMBERING_SCHEMA_STATEMENTS) {
    await execute(statement);
  }
}

export async function applyShipmentNumberingSchema(execute: StatementExecutor): Promise<void> {
  await execute("BEGIN");
  try {
    await applyShipmentNumberingSchemaStatements(execute);
    await execute("COMMIT");
  } catch (error) {
    await execute("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

/**
 * Ensures the V381 schema is ready before the production API accepts requests.
 * It only adds idempotent structures, never rewrites historic shipments.
 */
export async function ensureProductionShipmentNumberingSchema(): Promise<void> {
  if (process.env.NODE_ENV !== "production" || process.env.STAGING_MODE === "true") return;

  const db = await getDb();
  if (!db) throw new Error("Production DB unavailable; shipment numbering schema cannot be verified");

  await db.transaction(tx => applyShipmentNumberingSchemaStatements(statement => tx.execute(sql.raw(statement))));
  console.log("[V381] Shipment numbering schema is present and verified.");
}
