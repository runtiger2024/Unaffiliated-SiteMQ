/**
 * Background Scheduler
 * Runs periodic tasks on the server (e.g., overdue payment reminders)
 * Uses simple setInterval-based scheduling (no external cron dependency needed)
 */
import { getSettingByKey, upsertSetting, listAllShipments, getUserById, createActivityLog } from "./db";
import { sendLinePush } from "./linePush";

/** Check if it's time to run the daily task (based on HH:MM in Asia/Taipei) */
function isScheduledTime(targetHour: number, targetMinute: number): boolean {
  const now = new Date();
  // Convert to Asia/Taipei time
  const taipeiTime = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Taipei" }));
  return taipeiTime.getHours() === targetHour && taipeiTime.getMinutes() === targetMinute;
}

/** Get today's date string in Asia/Taipei timezone */
function getTodayTaipei(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Taipei" }); // YYYY-MM-DD
}

/** Run overdue payment reminders */
async function runOverdueReminders(): Promise<void> {
  try {
    // Check if auto-reminder is enabled
    const autoReminderSetting = await getSettingByKey("overdue_reminder_auto");
    if (autoReminderSetting?.value !== "true") return;

    // Get configured overdue days (default: 3)
    const overdueDaysSetting = await getSettingByKey("overdue_reminder_days");
    const overdueDays = parseInt(overdueDaysSetting?.value ?? "3") || 3;

    const channelToken = await getSettingByKey("line_channel_access_token");
    if (!channelToken?.value) {
      console.log("[Scheduler] Overdue reminder: No LINE channel token configured, skipping");
      return;
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - overdueDays);

    const overdueShipments = await listAllShipments({ page: 1, limit: 500, status: "PENDING_PAYMENT" });
    const overdue = overdueShipments.data.filter((s: any) => new Date(s.updatedAt) < cutoffDate);

    if (overdue.length === 0) {
      console.log("[Scheduler] Overdue reminder: No overdue shipments found");
      return;
    }

    let sent = 0, failed = 0, skipped = 0;
    for (const s of overdue) {
      const userRecord = await getUserById(s.userId);
      if (!userRecord?.lineUserId) { skipped++; continue; }
      const message = `【小跑豬家具專線】付款提醒\n\n您的集運單 ${s.shipmentNo} 已等候付款 ${overdueDays} 天，請儘早上傳付款憑證以完成審核。\n\n如有問題請聯繫客服，謝謝。`;
      const ok = await sendLinePush({
        lineUserId: userRecord.lineUserId,
        message,
        event: "overdue_reminder",
        userId: userRecord.id,
        actionUrl: "/dashboard/shipments",
      });
      if (ok) sent++; else failed++;
    }

    console.log(`[Scheduler] Overdue reminder sent: ${sent} success, ${failed} failed, ${skipped} skipped (no LINE)`);

    // Log to activity logs (use system user ID 0)
    await createActivityLog({
      action: "AUTO_OVERDUE_REMINDER",
      targetId: "-",
      details: JSON.stringify({ overdueDays, total: overdue.length, sent, failed, skipped }),
      userId: 0,
      userEmail: "system",
    });
  } catch (err) {
    console.error("[Scheduler] Overdue reminder error:", err);
  }
}

let schedulerInterval: ReturnType<typeof setInterval> | null = null;

/** Start the background scheduler */
export function startScheduler(): void {
  if (schedulerInterval) return; // Already running

  // Check every minute
  schedulerInterval = setInterval(async () => {
    // Run overdue reminders at 09:00 Asia/Taipei, once per day
    if (isScheduledTime(9, 0)) {
      const today = getTodayTaipei();
      // Check DB to see if we already ran today (survives restarts)
      const lastRunSetting = await getSettingByKey("scheduler_last_overdue_reminder_date");
      if (lastRunSetting?.value === today) return; // Already ran today
      // Mark as ran before executing to prevent duplicate runs
      await upsertSetting("scheduler_last_overdue_reminder_date", today);
      console.log(`[Scheduler] Running daily overdue payment reminders for ${today}...`);
      await runOverdueReminders();
    }
  }, 60 * 1000); // Check every minute

  console.log("[Scheduler] Background scheduler started (overdue reminders at 09:00 Asia/Taipei)");
}

/** Stop the background scheduler */
export function stopScheduler(): void {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log("[Scheduler] Background scheduler stopped");
  }
}
