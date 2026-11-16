import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import * as schema from "../drizzle/schema";
import { writeFile } from "node:fs/promises";

// Offline: derive pre-V394 snapshot from current schema, preserving every legacy definition.
const current = generateDrizzleJson(schema);
const previous = structuredClone(current);
const newNames = ["warehouses", "mall_products", "mall_skus", "mall_cart_items", "mall_orders", "mall_order_items", "mall_fulfillment_groups", "mall_payments", "mall_extra_charge_quotes", "mall_order_events", "mall_returns", "mall_settings"];
for (const name of newNames) delete previous.tables[`public.${name}`];
for (const name of ["packages", "shipments"]) {
  const table = previous.tables[`public.${name}`];
  const removed = new Set(["warehouseId", "sourceOrderId", "sourceOrderItemId"]);
  for (const column of removed) delete table.columns[column];
  const foreignKeys = table.foreignKeys as Record<string, { columnsFrom: string[] }>;
  const indexes = table.indexes as Record<string, { columns: { expression: string }[] }>;
  const checks = table.checkConstraints as Record<string, { value: string }>;
  for (const [key, fk] of Object.entries(foreignKeys)) if (fk.columnsFrom.some(c => removed.has(c))) delete table.foreignKeys[key];
  for (const [key, idx] of Object.entries(indexes)) if (idx.columns.some(c => removed.has(c.expression))) delete table.indexes[key];
  for (const [key, constraint] of Object.entries(checks)) if ([...removed].some(c => constraint.value.includes(`"${c}"`))) delete table.checkConstraints[key];
}
const statements = await generateMigration(previous, current);
if (statements.some(s => /\bDROP\b|\bTRUNCATE\b|ALTER\s+TYPE|\bUPDATE\b\s+"|\bDELETE\s+FROM\b/i.test(s))) throw new Error("Migration contains a non-additive statement");
// Composite FKs require their referenced unique indexes to exist first.
const ordered = [
  ...statements.filter(s => !/^CREATE (UNIQUE )?INDEX|^ALTER TABLE .* ADD CONSTRAINT/.test(s)),
  ...statements.filter(s => /^CREATE (UNIQUE )?INDEX/.test(s)),
  ...statements.filter(s => /^ALTER TABLE .* ADD CONSTRAINT/.test(s)),
];
const header = `-- V394 additive migration; NOT auto-registered, NOT applied by generation.\n-- Execute only through scripts/apply-v394-migration.mjs after separate authorization.\n-- No warehouse_info import, seed data, old-package backfill or old-payment enum change.\n-- Runner must BEGIN, set authorization and COMMIT/ROLLBACK on one connection.\nDO $$ BEGIN\n  IF current_setting('v394.migration_authorized', true) IS DISTINCT FROM 'approved' THEN\n    RAISE EXCEPTION 'V394 manual authorization is required';\n  END IF;\n  IF current_setting('v394.migration_target', true) NOT IN ('isolated', 'production') OR current_setting('v394.migration_target', true) IS NULL THEN\n    RAISE EXCEPTION 'V394 explicit migration target is required';\n  END IF;\n  IF current_setting('v394.migration_target', true) = 'production' AND current_setting('v394.production_authorized', true) IS DISTINCT FROM 'approved' THEN\n    RAISE EXCEPTION 'V394 separate production authorization is required';\n  END IF;\nEND $$;\nSELECT pg_advisory_xact_lock(394, 1);\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '60s';\n\n`;
await writeFile(new URL("../drizzle/0025_v394_mall_warehouses_manual.sql", import.meta.url), header + ordered.join("\n\n") + "\n");
console.log(`V394 additive SQL generated offline (${statements.length} statements); no database connection.`);
