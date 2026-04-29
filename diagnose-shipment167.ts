import "dotenv/config";
import { getDb } from "./server/db";
import { shipments, payments } from "./drizzle/schema";
import { desc, eq, and } from "drizzle-orm";

async function main() {
  const db = await getDb();
  if (!db) { console.error("DB not available"); return; }

  // 查集運單 167 的完整資訊
  const s167 = await db.select().from(shipments).where(eq(shipments.id, 167));
  console.log("=== 集運單 167 ===");
  console.log(JSON.stringify(s167[0], null, 2));

  // 查集運單 167 的所有 payments 記錄
  const p167 = await db.select().from(payments).where(and(
    eq(payments.relatedType, "shipment"),
    eq(payments.relatedId, 167)
  )).orderBy(desc(payments.id));
  console.log("\n=== 集運單 167 的所有 payments ===");
  for (const p of p167) {
    console.log(`ID:${p.id} | status:${p.status} | amount:${p.amount} | merchantTradeNo:${p.merchantTradeNo} | createdAt:${p.createdAt} | updatedAt:${p.updatedAt}`);
  }
}

main().catch(console.error).finally(() => process.exit(0));
