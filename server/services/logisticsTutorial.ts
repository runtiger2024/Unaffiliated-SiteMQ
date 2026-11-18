import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { systemSettings } from "../../drizzle/schema";
import { getDb } from "../db";
import { LOGISTICS_TUTORIAL_KEY, logisticsTutorialSchema, parseLogisticsTutorial } from "../../shared/logisticsTutorial";

async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "物流教學暫時無法讀取或保存，請稍後重試" });
  return db;
}
export async function readLogisticsTutorial() {
  const db = await database();
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, LOGISTICS_TUTORIAL_KEY)).limit(1);
  try { return parseLogisticsTutorial(row?.value); }
  catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "物流教學格式待確認，請聯絡管理員或重試" }); }
}
export async function saveLogisticsTutorial(value: unknown) {
  const parsed = logisticsTutorialSchema.safeParse(value);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "物流教學內容無效，請核對標題、說明及安全網址" });
  const db = await database();
  const [saved] = await db.insert(systemSettings).values({ key: LOGISTICS_TUTORIAL_KEY, value: parsed.data, category: "display", description: "網站與 App 共用物流教學" })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: parsed.data, updatedAt: new Date() } }).returning({ key: systemSettings.key });
  if (saved?.key !== LOGISTICS_TUTORIAL_KEY) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "尚未確認物流教學保存結果，請重新讀取核對" });
  return parsed.data;
}
