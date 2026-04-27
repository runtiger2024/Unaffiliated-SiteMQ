/**
 * Debug script: Check LINE push logs and user lineUserId
 * Run: npx tsx server/check-push-logs.ts
 */
import { getDb } from "./db";
import { linePushLogs, users, systemSettings } from "../drizzle/schema";
import { desc, or, like } from "drizzle-orm";

async function main() {
  const db = await getDb();
  if (!db) { console.error("No DB connection"); process.exit(1); }

  console.log("=== 最近 20 筆 LINE 推播記錄 ===");
  const logs = await db.select({
    id: linePushLogs.id,
    event: linePushLogs.event,
    lineUserId: linePushLogs.lineUserId,
    userId: linePushLogs.userId,
    status: linePushLogs.status,
    errorMessage: linePushLogs.errorMessage,
    createdAt: linePushLogs.createdAt,
  }).from(linePushLogs).orderBy(desc(linePushLogs.createdAt)).limit(20);
  console.log(JSON.stringify(logs, null, 2));

  console.log("\n=== 查詢 randy 用戶的 lineUserId ===");
  const randyUsers = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
    memberNo: users.memberNo,
    lineUserId: users.lineUserId,
    role: users.role,
  }).from(users).where(
    or(
      like(users.name, "%randy%"),
      like(users.email, "%randy%"),
      like(users.memberNo, "%randy%"),
    )
  ).limit(5);
  console.log(JSON.stringify(randyUsers, null, 2));

  console.log("\n=== 查詢 line_channel_access_token 設定（前30字）===");
  const tokenSetting = await db.select({
    key: systemSettings.key,
    value: systemSettings.value,
  }).from(systemSettings).where(like(systemSettings.key, "line_channel_access_token")).limit(1);
  const tokenPreview = tokenSetting.map((s: any) => ({
    key: s.key,
    value_preview: s.value ? String(s.value).slice(0, 30) + "..." : null,
    has_value: !!s.value,
  }));
  console.log(JSON.stringify(tokenPreview, null, 2));

  console.log("\n=== 查詢 line_push_settings 設定 ===");
  const pushSetting = await db.select({
    key: systemSettings.key,
    value: systemSettings.value,
  }).from(systemSettings).where(like(systemSettings.key, "line_push_settings")).limit(1);
  console.log(JSON.stringify(pushSetting, null, 2));

  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
