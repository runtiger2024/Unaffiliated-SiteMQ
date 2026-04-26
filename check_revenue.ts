import { getDb } from "./server/db";
import { transactions, shipments } from "./drizzle/schema";
import { sql } from "drizzle-orm";

async function main() {
  const db = await getDb();
  if (!db) { console.log("no db"); return; }
  
  const types = await db.execute(sql`SELECT DISTINCT type, status, COUNT(*) as cnt FROM transactions GROUP BY type, status ORDER BY type, status`);
  console.log("TX types:", JSON.stringify((types as any)[0] || types, null, 2));
  
  const statuses = await db.execute(sql`SELECT status, COUNT(*) as cnt FROM shipments GROUP BY status ORDER BY status`);
  console.log("Shipment statuses:", JSON.stringify((statuses as any)[0] || statuses, null, 2));
  
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  
  const rev1 = await db.execute(sql`SELECT COALESCE(SUM("totalCost"), 0) as total FROM shipments WHERE "createdAt" >= ${monthStart} AND status = 'COMPLETED'`);
  console.log("Revenue COMPLETED:", JSON.stringify((rev1 as any)[0] || rev1));
  
  const rev2 = await db.execute(sql`SELECT COALESCE(SUM("totalCost"), 0) as total FROM shipments WHERE "createdAt" >= ${monthStart} AND "paymentProof" IS NOT NULL`);
  console.log("Revenue has paymentProof:", JSON.stringify((rev2 as any)[0] || rev2));
  
  const rev3 = await db.execute(sql`SELECT DISTINCT type FROM transactions LIMIT 20`);
  console.log("All TX types:", JSON.stringify((rev3 as any)[0] || rev3));
}

main().catch(console.error).finally(() => process.exit(0));
