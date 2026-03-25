/**
 * 嘗試所有可能的 SalesAmount 計算方式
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

// Try: TaxType=1 (應稅) with TaxRate as integer 5 instead of "0.05"
const total = 1000;
const taxAmount = Math.round(total / 1.05 * 0.05);
const salesAmount = total - taxAmount;

console.log("=== Test: TaxRate as integer 5 ===");
const r1 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-RATE5-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試TaxRate=5",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 1,
  SalesAmount: salesAmount,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: 5,
  TaxAmount: taxAmount,
  TotalAmount: total,
});
console.log("Result:", JSON.stringify(r1, null, 2));

// Try: SalesAmount as string
console.log("\n=== Test: SalesAmount as string ===");
const r2 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-STR-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試SalesAmount字串",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 1,
  SalesAmount: String(salesAmount),
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: String(taxAmount),
  TotalAmount: String(total),
});
console.log("Result:", JSON.stringify(r2, null, 2));

// Try: TaxType=2 (零稅率) - SalesAmount = 0, ZeroTaxSalesAmount = total
console.log("\n=== Test: TaxType=2 (零稅率) ===");
const r3 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-ZERO-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試零稅率",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 2,
  SalesAmount: 0,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: total,
  TaxRate: "0",
  TaxAmount: 0,
  TotalAmount: total,
});
console.log("Result:", JSON.stringify(r3, null, 2));

// Try: TaxType=9 (混合) with SalesAmount = total
console.log("\n=== Test: TaxType=9 (混合) ===");
const r4 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-MIX-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試混合",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 9,
  SalesAmount: salesAmount,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: taxAmount,
  TotalAmount: total,
});
console.log("Result:", JSON.stringify(r4, null, 2));

// Try: TaxType=1 with SalesAmount = round(total / 1.05) (not total - tax)
const salesAmountAlt = Math.round(total / 1.05);
const taxAmountAlt = total - salesAmountAlt;
console.log(`\nAlt calc: SalesAmount=${salesAmountAlt}, TaxAmount=${taxAmountAlt}, Check=${salesAmountAlt+taxAmountAlt}`);
console.log("\n=== Test: TaxType=1, SalesAmount=round(total/1.05) ===");
const r5 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-ALT-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試替代計算",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 1,
  SalesAmount: salesAmountAlt,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: taxAmountAlt,
  TotalAmount: total,
});
console.log("Result:", JSON.stringify(r5, null, 2));

// Try: TaxType=1 with SalesAmount = total (含稅金額作為SalesAmount)
console.log("\n=== Test: TaxType=1, SalesAmount=total (含稅) ===");
const r6 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-FULL-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試含稅SalesAmount",
  ProductItem: [{ Description: "集運服務費", Quantity: 1, UnitPrice: total, Amount: total, Remark: "" }],
  TaxType: 1,
  SalesAmount: total,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: 0,
  TotalAmount: total,
});
console.log("Result:", JSON.stringify(r6, null, 2));

// Check the amego API documentation URL
console.log("\n=== Checking Amego API docs ===");
const docsResponse = await fetch("https://invoice.amego.tw/api_doc/");
console.log("Docs status:", docsResponse.status);
