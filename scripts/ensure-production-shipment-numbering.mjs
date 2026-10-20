import pg from "pg";

const confirmation = "YES_I_UNDERSTAND_SHIPMENT_NUMBERING_MIGRATION";

if (process.env.STAGING_MODE === "true") {
  throw new Error("拒絕在 staging 模式執行 production shipment numbering migration");
}
if (process.env.RUN_PRODUCTION_SHIPMENT_NUMBERING_MIGRATION !== confirmation) {
  throw new Error(`需要明確認可：RUN_PRODUCTION_SHIPMENT_NUMBERING_MIGRATION=${confirmation}`);
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL 未設定");

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`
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
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "shipment_number_counters" (
      "taipeiBusinessDate" varchar(10) PRIMARY KEY NOT NULL,
      "lastSequence" integer NOT NULL,
      "updatedAt" timestamp DEFAULT now() NOT NULL
    )
  `);
  await client.query(`ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "numberScheme" varchar(32)`);
  await client.query(`ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "taipeiBusinessDate" varchar(10)`);
  await client.query(`ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "dailySequence" integer`);
  await client.query(`CREATE INDEX IF NOT EXISTS "shipmentBoxes_shipmentId_idx" ON "shipment_boxes" ("shipmentId")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "shipmentBoxes_packageId_idx" ON "shipment_boxes" ("packageId")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "shipmentBoxes_shipment_displaySequence_unique" ON "shipment_boxes" ("shipmentId", "displaySequence")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "shipmentBoxes_shipmentBoxNo_unique" ON "shipment_boxes" ("shipmentBoxNo")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "shipments_taipeiBusinessDate_dailySequence_unique" ON "shipments" ("taipeiBusinessDate", "dailySequence")`);
  await client.query("COMMIT");
  console.log("Production shipment numbering schema is present and verified.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
