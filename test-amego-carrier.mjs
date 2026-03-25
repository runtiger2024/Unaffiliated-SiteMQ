/**
 * 測試光茂 API 的 CarrierType=1（會員載具）不帶 carrierId 的行為
 */
import crypto from "crypto";
import pg from "pg";
import dotenv from "dotenv";
import { readFileSync } from "fs";

// Load env
try { dotenv.config({ path: ".env.local" }); } catch {}
try { dotenv.config({ path: ".env" }); } catch {}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();

// Get amego settings
const { rows } = await client.query(
  `SELECT "settingKey", value FROM system_settings WHERE "settingKey" IN ('amego_company_ban', 'amego_app_key', 'amego_mode', 'amego_seller_name')`
);

const settings = {};
for (const row of rows) {
  settings[row.settingKey] = typeof row.value === "string" ? row.value : JSON.stringify(row.value);
}

console.log("Settings:", settings);
await client.end();

const ban = settings.amego_company_ban;
const appKey = settings.amego_app_key;
const mode = settings.amego_mode || "test";

if (!ban || !appKey) {
  console.error("Missing amego settings");
  process.exit(1);
}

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
  const result = await response.json();
  return result;
}

// Test 1: Issue invoice WITHOUT carrier type (紙本)
console.log("\n=== Test 1: No carrier type (紙本) ===");
const result1 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-NO-CARRIER-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試-無載具",
  ProductItem: [{ Description: "測試商品", Quantity: 1, UnitPrice: 100, Amount: 100, Remark: "" }],
  TaxType: 1,
  SalesAmount: 95,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: 5,
  TotalAmount: 100,
});
console.log("Result:", JSON.stringify(result1, null, 2));

// Test 2: Issue invoice WITH carrier type 1 (會員載具) but NO carrierId
console.log("\n=== Test 2: CarrierType=1 without carrierId ===");
const result2 = await amegoRequest("/json/f0401", {
  OrderId: `TEST-CARRIER1-${Date.now()}`,
  BuyerIdentifier: "0000000000",
  BuyerName: "消費者",
  BuyerEmailAddress: "",
  MainRemark: "測試-會員載具無ID",
  ProductItem: [{ Description: "測試商品", Quantity: 1, UnitPrice: 100, Amount: 100, Remark: "" }],
  TaxType: 1,
  SalesAmount: 95,
  FreeTaxSalesAmount: 0,
  ZeroTaxSalesAmount: 0,
  TaxRate: "0.05",
  TaxAmount: 5,
  TotalAmount: 100,
  CarrierType: "1",
  CarrierId1: "",
  CarrierId2: "",
});
console.log("Result:", JSON.stringify(result2, null, 2));
