/**
 * 測試修正後的 SalesAmount 計算方式
 * 光茂 API 規格：TaxType=1 時，SalesAmount 必須是不含稅金額
 * taxAmount = round(totalAmount / 1.05 * 0.05)
 * salesAmount = totalAmount - taxAmount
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

// Fixed calculation: always compute tax for TaxType=1
function calcTax(totalAmount) {
  const taxAmount = Math.round(totalAmount / 1.05 * 0.05);
  const salesAmount = totalAmount - taxAmount;
  return { taxAmount, salesAmount };
}

// Test 1: Total=1000, no buyer BAN (一般消費者)
const total1 = 1000;
const { taxAmount: tax1, salesAmount: sales1 } = calcTax(total1);
console.log(`Total=${total1}: SalesAmount=${sales1}, TaxAmount=${tax1}, Check=${sales1+tax1}`);

console.log("\n=== Test: TaxType=1, Total=1000, 一般消費者 ===");
const r1 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-FIX1-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試修正計算",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total1, Amount: total1, Remark: "" }],
  TaxType: 1,
  SalesAmount: sales1,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: tax1,
  TotalAmount: total1,
});
console.log("Result:", JSON.stringify(r1, null, 2));

// Test 2: Total=500
const total2 = 500;
const { taxAmount: tax2, salesAmount: sales2 } = calcTax(total2);
console.log(`\nTotal=${total2}: SalesAmount=${sales2}, TaxAmount=${tax2}, Check=${sales2+tax2}`);

console.log("\n=== Test: TaxType=1, Total=500 ===");
const r2 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-FIX2-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試修正計算500",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total2, Amount: total2, Remark: "" }],
  TaxType: 1,
  SalesAmount: sales2,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: tax2,
  TotalAmount: total2,
});
console.log("Result:", JSON.stringify(r2, null, 2));

// Test 3: With buyer BAN (有統編)
const total3 = 2000;
const { taxAmount: tax3, salesAmount: sales3 } = calcTax(total3);
console.log(`\nTotal=${total3}: SalesAmount=${sales3}, TaxAmount=${tax3}, Check=${sales3+tax3}`);

console.log("\n=== Test: TaxType=1, Total=2000, with BAN ===");
const r3 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-FIX3-${Date.now()}`,
  BuyerIdentifier: "12345678",
  BuyerName: "測試公司",
  BuyerEmailAddress: "",
  MainRemark: "測試有統編",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total3, Amount: total3, Remark: "" }],
  TaxType: 1,
  SalesAmount: sales3,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: tax3,
  TotalAmount: total3,
});
console.log("Result:", JSON.stringify(r3, null, 2));
