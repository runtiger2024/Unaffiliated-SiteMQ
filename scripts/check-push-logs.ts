import { createConnection } from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();

const url = process.env.DATABASE_URL;
if (!url) { console.log("No DATABASE_URL"); process.exit(1); }

const conn = await createConnection(url);

console.log("=== 最近 20 筆 LINE 推播記錄 ===");
const [logs] = await conn.query(
  "SELECT id, event, lineUserId, userId, status, errorMessage, createdAt FROM line_push_logs ORDER BY createdAt DESC LIMIT 20"
);
console.log(JSON.stringify(logs, null, 2));

console.log("\n=== 查詢 randy 用戶的 lineUserId ===");
const [users] = await conn.query(
  "SELECT id, name, email, memberNo, lineUserId, role FROM users WHERE name LIKE '%randy%' OR email LIKE '%randy%' OR memberNo LIKE '%randy%' LIMIT 5"
);
console.log(JSON.stringify(users, null, 2));

console.log("\n=== 查詢 line_channel_access_token 設定 ===");
const [settings] = await conn.query(
  "SELECT `key`, SUBSTRING(CAST(value AS CHAR), 1, 30) as value_preview FROM settings WHERE `key` = 'line_channel_access_token'"
);
console.log(JSON.stringify(settings, null, 2));

console.log("\n=== 查詢 line_push_settings 設定 ===");
const [pushSettings] = await conn.query(
  "SELECT `key`, CAST(value AS CHAR) as value FROM settings WHERE `key` = 'line_push_settings'"
);
console.log(JSON.stringify(pushSettings, null, 2));

await conn.end();
