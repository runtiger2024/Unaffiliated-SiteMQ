/**
 * 測試光茂 API 的 SalesAmount 計算方式
 * 嘗試不同的計算方式找出正確的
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

// Test: TaxType=3 (免稅) - SalesAmount = TotalAmount, TaxAmount = 0
console.log("=== Test: TaxType=3 (免稅), Total=1000 ===");
const r3 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-TAXFREE-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試免稅",
  ProductItem: [{ Description: "集運服務", Quantity: 1, UnitPrice: 1000, Amount: 1000, Remark: "" }],
  TaxType: 3,
  SalesAmount: 0,
  FreeTaxSalesAmount: 1000,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0",
  TaxAmount: 0,
  TotalAmount: 1000,
});
console.log("Result:", JSON.stringify(r3, null, 2));

// Test: TaxType=1 with SalesAmount as integer (no rounding issue)
// 1050 total: SalesAmount=1000, TaxAmount=50, TotalAmount=1050
console.log("\n=== Test: TaxType=1, Total=1050 (exact) ===");
const r4 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-1050-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試1050",
  ProductItem: [{ Description: "集運服務", Quantity: 1, UnitPrice: 1050, Amount: 1050, Remark: "" }],
  TaxType: 1,
  SalesAmount: 1000,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: 50,
  TotalAmount: 1050,
});
console.log("Result:", JSON.stringify(r4, null, 2));

// Test: TaxType=1 with 2100 total (exact: 2000 + 100)
console.log("\n=== Test: TaxType=1, Total=2100 (exact) ===");
const r5 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-2100-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試2100",
  ProductItem: [{ Description: "集運服務", Quantity: 1, UnitPrice: 2100, Amount: 2100, Remark: "" }],
  TaxType: 1,
  SalesAmount: 2000,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: 100,
  TotalAmount: 2100,
});
console.log("Result:", JSON.stringify(r5, null, 2));
