import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  recover: vi.fn(),
  sent: vi.fn(),
  retry: vi.fn(),
  skipped: vi.fn(),
  enabled: vi.fn(),
  push: vi.fn(),
}));

vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  claimNextNotificationOutbox: mocks.claim,
  recoverExpiredNotificationOutboxLeases: mocks.recover,
  markNotificationOutboxSent: mocks.sent,
  markNotificationOutboxRetry: mocks.retry,
  markNotificationOutboxSkipped: mocks.skipped,
}));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({
  isLinePushEnabled: mocks.enabled,
  sendLinePush: mocks.push,
}));
vi.mock("/home/ubuntu/piggy-code-review/server/utils/logger.ts", () => ({ logger: { error: vi.fn() } }));

import { dispatchNotificationOutbox } from "./services/notificationOutbox";

const outboxJob = {
  id: 19,
  userId: 7,
  lineUserId: "line-user-7",
  event: "status_processing",
  message: "集運單已裝櫃",
  actionUrl: "/dashboard/shipments?shipmentId=42",
  attempts: 1,
};

describe("V384 通知 outbox", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.recover.mockResolvedValue(0);
    mocks.claim.mockResolvedValue(null);
    mocks.enabled.mockResolvedValue(true);
    mocks.push.mockResolvedValue(true);
  });

  it("將成功 LINE 推播標記為已送出，並保留原本的深連結", async () => {
    mocks.claim.mockResolvedValueOnce(outboxJob).mockResolvedValueOnce(null);

    await expect(dispatchNotificationOutbox(25)).resolves.toEqual({ claimed: 1, sent: 1, retrying: 0, skipped: 0 });
    expect(mocks.recover).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({
      lineUserId: "line-user-7",
      event: "status_processing",
      actionUrl: "/dashboard/shipments?shipmentId=42",
    }));
    expect(mocks.sent).toHaveBeenCalledWith(19);
  });

  it("將暫時失敗的推播保留為可退避重試，而不是遺失通知", async () => {
    mocks.claim.mockResolvedValueOnce(outboxJob).mockResolvedValueOnce(null);
    mocks.push.mockResolvedValue(false);

    await expect(dispatchNotificationOutbox(1)).resolves.toEqual({ claimed: 1, sent: 0, retrying: 1, skipped: 0 });
    expect(mocks.retry).toHaveBeenCalledWith(19, 1, "LINE push rejected or unavailable");
  });

  it("拒絕未知 LINE 事件而不嘗試發送", async () => {
    mocks.claim.mockResolvedValueOnce({ ...outboxJob, event: "unknown_event" }).mockResolvedValueOnce(null);

    await expect(dispatchNotificationOutbox(1)).resolves.toEqual({ claimed: 1, sent: 0, retrying: 0, skipped: 1 });
    expect(mocks.skipped).toHaveBeenCalledWith(19, "Unsupported LINE event: unknown_event");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("持久化 outbox、外部排程端點與新海快通知事件均已納入正式來源", () => {
    const schema = readFileSync(resolve(__dirname, "../drizzle/schema.ts"), "utf8");
    const database = readFileSync(resolve(__dirname, "db.ts"), "utf8");
    const entry = readFileSync(resolve(__dirname, "_core/index.ts"), "utf8");
    const scheduler = readFileSync(resolve(__dirname, "scheduler.ts"), "utf8");
    const linePush = readFileSync(resolve(__dirname, "linePush.ts"), "utf8");

    expect(schema).toContain('"notification_outbox"');
    expect(schema).toContain('notificationOutbox_notificationId_unique');
    expect(database).toContain("claimNextNotificationOutbox");
    expect(database).toContain("recoverExpiredNotificationOutboxLeases");
    expect(entry).toContain('"/api/scheduled/notification-outbox"');
    expect(scheduler).not.toContain("setInterval(");
    expect(linePush).toContain('"status_ocean_express"');
  });
});
