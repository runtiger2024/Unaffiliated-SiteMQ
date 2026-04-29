import "dotenv/config";
import { getDb } from "./server/db";
import { shipments, payments } from "./drizzle/schema";
import { desc, eq, or } from "drizzle-orm";

async function main() {
  const db = await getDb();
  if (!db) { console.error("DB not available"); return; }

  // 查最新 20 筆有藍新付款的集運單
  const newebpayShipments = await db
    .select({
      shipmentId: shipments.id,
      shipmentNo: shipments.shipmentNo,
      status: shipments.status,
      paymentMethod: shipments.paymentMethod,
      paymentProof: shipments.paymentProof,
      totalCost: shipments.totalCost,
      updatedAt: shipments.updatedAt,
    })
    .from(shipments)
    .where(
      or(
        eq(shipments.paymentMethod, "NEWEBPAY_CREDIT"),
        eq(shipments.paymentMethod, "NEWEBPAY_VACC"),
        eq(shipments.paymentMethod, "NEWEBPAY_CVS"),
      )
    )
    .orderBy(desc(shipments.id))
    .limit(20);

  console.log("=== 藍新付款集運單 ===");
  for (const s of newebpayShipments) {
    console.log(`ID:${s.shipmentId} | No:${s.shipmentNo} | status:${s.status} | method:${s.paymentMethod} | proof:${s.paymentProof} | cost:${s.totalCost}`);
  }

  // 查最新 20 筆 payments 記錄（使用正確欄位）
  const recentPayments = await db
    .select({
      id: payments.id,
      relatedType: payments.relatedType,
      relatedId: payments.relatedId,
      method: payments.paymentMethod,
      status: payments.status,
      amount: payments.amount,
      merchantTradeNo: payments.merchantTradeNo,
      newebpayTradeNo: payments.newebpayTradeNo,
      paymentGateway: payments.paymentGateway,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .orderBy(desc(payments.id))
    .limit(20);

  console.log("\n=== 最新 20 筆 payments 記錄 ===");
  for (const p of recentPayments) {
    console.log(`ID:${p.id} | relatedType:${p.relatedType} | relatedId:${p.relatedId} | method:${p.method} | status:${p.status} | amount:${p.amount} | merchantTradeNo:${p.merchantTradeNo} | newebpayTradeNo:${p.newebpayTradeNo}`);
  }

  // 特別查詢集運單 167 的 payment 記錄
  console.log("\n=== 集運單 167 的 payment 記錄 ===");
  const p167 = await db
    .select()
    .from(payments)
    .where(eq(payments.merchantTradeNo, "SHP20260429ET7EIY"));
  console.log(JSON.stringify(p167, null, 2));
}

main().catch(console.error).finally(() => process.exit(0));
