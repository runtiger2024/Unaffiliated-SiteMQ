import { createHomeAnnouncementSnooze, parseHomeAnnouncementSnooze, type HomeAnnouncement, type HomeAnnouncementSnooze } from "@shared/homeAnnouncement";
export const HOME_ANNOUNCEMENT_SNOOZE_KEY = "runpiggy_home_announcement_snooze_v1";
export function getHomeAnnouncementSnooze(): HomeAnnouncementSnooze | null {
  try { return parseHomeAnnouncementSnooze(window.localStorage.getItem(HOME_ANNOUNCEMENT_SNOOZE_KEY)); } catch { return null; }
}
export function snoozeHomeAnnouncement(announcement: HomeAnnouncement): boolean {
  try { window.localStorage.setItem(HOME_ANNOUNCEMENT_SNOOZE_KEY, JSON.stringify(createHomeAnnouncementSnooze(announcement))); return true; } catch { return false; }
}
