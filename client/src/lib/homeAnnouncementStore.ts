import {
  createHomeAnnouncementSnooze,
  homeAnnouncementSnoozeReadResult,
  homeAnnouncementSnoozeReadFailure,
  homeAnnouncementSnoozeWriteFailure,
  type HomeAnnouncement,
  type HomeAnnouncementSnooze,
  type HomeAnnouncementSnoozeReadResult,
  type HomeAnnouncementSnoozeWriteResult,
} from "@shared/homeAnnouncement";

export const HOME_ANNOUNCEMENT_SNOOZE_KEY = "runpiggy_home_announcement_snooze_v1";

/** Preferred API: failure is readable, not indistinguishable from an absent setting. */
export function getHomeAnnouncementSnoozeResult(): HomeAnnouncementSnoozeReadResult {
  try {
    return homeAnnouncementSnoozeReadResult(window.localStorage.getItem(HOME_ANNOUNCEMENT_SNOOZE_KEY));
  } catch {
    return homeAnnouncementSnoozeReadFailure();
  }
}

/** Existing callers retain their nullable shape; new UI consumes the Result API. */
export function getHomeAnnouncementSnooze(): HomeAnnouncementSnooze | null {
  return getHomeAnnouncementSnoozeResult().snooze;
}

export function snoozeHomeAnnouncementResult(announcement: HomeAnnouncement): HomeAnnouncementSnoozeWriteResult {
  let snooze: HomeAnnouncementSnooze;
  try {
    snooze = createHomeAnnouncementSnooze(announcement);
  } catch {
    return homeAnnouncementSnoozeWriteFailure("invalid_announcement");
  }
  try {
    window.localStorage.setItem(HOME_ANNOUNCEMENT_SNOOZE_KEY, JSON.stringify(snooze));
    return { ok: true, status: "saved", snooze, message: "已保存，三天內不再自動顯示此版本公告；仍可手動查看。" };
  } catch {
    return homeAnnouncementSnoozeWriteFailure();
  }
}

/** Preserve old boolean consumers without making a failed Result truthy success. */
export function snoozeHomeAnnouncement(announcement: HomeAnnouncement): boolean {
  return snoozeHomeAnnouncementResult(announcement).ok;
}
