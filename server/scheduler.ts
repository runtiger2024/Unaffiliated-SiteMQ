/**
 * Scheduled maintenance owned by the deployed application.
 *
 * V384 deliberately contains no in-process timer: Render can suspend idle
 * instances, so a protected external cron invokes this module instead.
 */
import { getSettingByKey, upsertSetting, listAllShipments, getUserById, createActivityLog } from "./db";
import { sendLinePush } from "./linePush";
import { expireMallOrders } from "./services/mallReturns";

/** Get today's date string in Asia/Taipei timezone. */
function getTodayTaipei(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Taipei" });
}

function isAfterTaipeiReminderTime(now = new Date()): boolean {
  const taipei = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Taipei" }));
  return taipei.getHours() >= 9;
}

/** Run overdue payment reminders once per Taipei business day. */
export async function runOverdueReminders(now = new Date()): Promise<{ ran: boolean; sent: number; failed: number; skipped: number }> {
  const autoReminderSetting = await getSettingByKey("overdue_reminder_auto");
  if (autoReminderSetting?.value !== "true") return { ran: false, sent: 0, failed: 0, skipped: 0 };
  if (!isAfterTaipeiReminderTime(now)) return { ran: false, sent: 0, failed: 0, skipped: 0 };

  const today = getTodayTaipei(now);
  const lastRunSetting = await getSettingByKey("scheduler_last_overdue_reminder_date");
  if (lastRunSetting?.value === today) return { ran: false, sent: 0, failed: 0, skipped: 0 };

  // Mark before delivery so an at-least-once external cron does not duplicate a
  // full daily batch after a process restart. Per-recipient delivery remains
  // logged by the LINE push service.
  await upsertSetting("scheduler_last_overdue_reminder_date", today);

  const overdueDaysSetting = await getSettingByKey("overdue_reminder_days");
  const overdueDays = parseInt(overdueDaysSetting?.value ?? "3", 10) || 3;
  const cutoffDate = new Date(now);
  cutoffDate.setDate(cutoffDate.getDate() - overdueDays);
  const overdueShipments = await listAllShipments({ page: 1, limit: 500, status: "PENDING_PAYMENT" });
  const overdue = overdueShipments.data.filter((shipment: any) => new Date(shipment.updatedAt) < cutoffDate);

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const shipment of overdue) {
    const userRecord = await getUserById(shipment.userId);
    if (!userRecord?.lineUserId) {
      skipped += 1;
      continue;
    }
    const message = `【小跑豬家具專線】付款提醒\n\n您的集運單 ${shipment.shipmentNo} 已等候付款 ${overdueDays} 天，請儘早上傳付款憑證以完成審核。\n\n如有問題請聯繫客服，謝謝。`;
    const delivered = await sendLinePush({
      lineUserId: userRecord.lineUserId,
      message,
      event: "overdue_reminder",
      userId: userRecord.id,
      actionUrl: "/dashboard/shipments",
    });
    if (delivered) sent += 1;
    else failed += 1;
  }

  await createActivityLog({
    action: "AUTO_OVERDUE_REMINDER",
    targetId: "-",
    details: JSON.stringify({ overdueDays, total: overdue.length, sent, failed, skipped }),
    userId: 0,
    userEmail: "system",
  });
  return { ran: true, sent, failed, skipped };
}

/** Invoked by the external scheduled endpoint. */
export async function runScheduledMaintenance(now = new Date()) {
  try {
    const [overdueReminders, mallExpiry] = await Promise.all([
      runOverdueReminders(now),
      expireMallOrders(100),
    ]);
    return { overdueReminders, mallExpiry };
  } catch (error) {
    console.error("[Scheduler] Scheduled maintenance failed", error);
    throw error;
  }
}
