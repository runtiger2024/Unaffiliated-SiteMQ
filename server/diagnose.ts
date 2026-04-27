/**
 * Diagnostic script to check LINE push logs and randy user accounts
 * Run: npx tsx server/diagnose.ts
 */
import { getDb } from "./db";
import { linePushLogs, users, systemSettings } from "../drizzle/schema";
import { desc, or, like, eq } from "drizzle-orm";

async function main() {
  const db = await getDb();
  if (!db) { console.error("No DB connection"); process.exit(1); }

  console.log("=== 查詢 RP0000001 和 RP60006888 用戶資料 ===");
  const randyUsers = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
    memberNo: users.memberNo,
    lineUserId: users.lineUserId,
    role: users.role,
  }).from(users).where(
    or(
      eq(users.memberNo, "RP0000001"),
      eq(users.memberNo, "RP60006888"),
      like(users.email, "%randy%"),
    )
  ).limit(10);
  console.log(JSON.stringify(randyUsers, null, 2));

  console.log("\n=== 最近 30 筆 LINE 推播記錄 ===");
  const logs = await db.select({
    id: linePushLogs.id,
    event: linePushLogs.event,
    lineUserId: linePushLogs.lineUserId,
    userId: linePushLogs.userId,
    status: linePushLogs.status,
    errorMessage: linePushLogs.errorMessage,
    createdAt: linePushLogs.createdAt,
  }).from(linePushLogs).orderBy(desc(linePushLogs.createdAt)).limit(30);
  console.log(JSON.stringify(logs, null, 2));

  console.log("\n=== line_channel_access_token 設定 ===");
  const tokenSetting = await db.select({
    key: systemSettings.key,
    value: systemSettings.value,
  }).from(systemSettings).where(eq(systemSettings.key, "line_channel_access_token")).limit(1);
  const tokenPreview = tokenSetting.map((s: any) => ({
    key: s.key,
    value_preview: s.value ? String(s.value).slice(0, 40) + "..." : null,
    has_value: !!s.value,
    value_type: typeof s.value,
  }));
  console.log(JSON.stringify(tokenPreview, null, 2));

  console.log("\n=== line_push_settings 設定 ===");
  const pushSetting = await db.select({
    key: systemSettings.key,
    value: systemSettings.value,
  }).from(systemSettings).where(eq(systemSettings.key, "line_push_settings")).limit(1);
  console.log(JSON.stringify(pushSetting, null, 2));

  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
