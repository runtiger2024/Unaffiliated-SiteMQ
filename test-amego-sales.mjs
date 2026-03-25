/**
 * 測試光茂 API 的 SalesAmount 計算
 */
import crypto from "crypto";
import pg from "pg";
import dotenv from "dotenv";

try { dotenv.config({ path: ".env.local" }); } catch {}
try { dotenv.config({ path: ".env" }); } catch {}

const DATABASE_URL = process.env.DATABASE_URL;
const client = new pg.Client({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
const { rows } = await client.query(
  `SELECT "settingKey", value FROM system_settings WHERE "settingKey" IN ('amego_company_ban', 'amego_app_key')`
);
const settings = {};
for (const row of rows) {
  settings[row.settingKey] = typeof row.value === "string" ? row.value : JSON.stringify(row.value);
}
await client.end();

const ban = settings.amego_company_ban;
const appKey = settings.amego_app_key;
const AMEGO_API_BASE = "https://invoice-api.amego.tw";

function calcSign(dataJson, time, appKey) {
  return crypto.createHash("md5").update(dataJson + time + appKey).digest("hex");
}

async function amegoRequest(endpoint, data) {
  const time = Math.floor(Date.now() / 1000);
  const dataJson = JSON.stringify(data);
  const sign = calcSign(dataJson, time, appKey);
  const body = new URLSearchParams({
    invoice: ban,
    data: dataJson,
    time: String(time),
    sign,
  });
  const response = await fetch(`${AMEGO_API_BASE}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return await response.json();
}

// Test with TaxType=1 (應稅) - 含稅 100 元
// 應稅：SalesAmount = 不含稅金額 = floor(100/1.05) = 95
// TaxAmount = TotalAmount - SalesAmount = 100 - 95 = 5
// BUT: 95 * 1.05 = 99.75, not 100. So SalesAmount might need to be ceil?

const totalAmount = 100;

// Method 1: floor
const salesAmount1 = Math.floor(totalAmount / 1.05);
const taxAmount1 = totalAmount - salesAmount1;
console.log(`Method 1 (floor): SalesAmount=${salesAmount1}, TaxAmount=${taxAmount1}, Total=${salesAmount1+taxAmount1}`);

// Method 2: round
const salesAmount2 = Math.round(totalAmount / 1.05);
const taxAmount2 = totalAmount - salesAmount2;
console.log(`Method 2 (round): SalesAmount=${salesAmount2}, TaxAmount=${taxAmount2}, Total=${salesAmount2+taxAmount2}`);

// Method 3: TaxAmount = round(total * 0.05 / 1.05), SalesAmount = total - taxAmount
const taxAmount3 = Math.round(totalAmount * 0.05 / 1.05);
const salesAmount3 = totalAmount - taxAmount3;
console.log(`Method 3 (tax=round): SalesAmount=${salesAmount3}, TaxAmount=${taxAmount3}, Total=${salesAmount3+taxAmount3}`);

// Test with 1000 total
const total2 = 1000;
const tax3b = Math.round(total2 * 0.05 / 1.05);
const sales3b = total2 - tax3b;
console.log(`\nFor 1000: SalesAmount=${sales3b}, TaxAmount=${tax3b}, Total=${sales3b+tax3b}`);

// Test API with Method 3 (100 total)
console.log("\n=== Test API: TaxType=1, Total=100, Method 3 ===");
const r1 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-SALES-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試銷售額計算",
  ProductItem: [{ Description: "測試商品", Quantity: 1, UnitPrice: totalAmount, Amount: totalAmount, Remark: "" }],
  TaxType: 1,
  SalesAmount: salesAmount3,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: taxAmount3,
  TotalAmount: totalAmount,
});
console.log("Result:", JSON.stringify(r1, null, 2));

// Test API with 1000 total
console.log("\n=== Test API: TaxType=1, Total=1000, Method 3 ===");
const r2 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-SALES2-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試銷售額計算1000",
  ProductItem: [{ Description: "測試商品", Quantity: 1, UnitPrice: total2, Amount: total2, Remark: "" }],
  TaxType: 1,
  SalesAmount: sales3b,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: tax3b,
  TotalAmount: total2,
});
console.log("Result:", JSON.stringify(r2, null, 2));
