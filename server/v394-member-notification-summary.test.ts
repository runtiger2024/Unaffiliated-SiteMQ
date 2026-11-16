import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const mock = vi.hoisted(() => ({
  getDb: vi.fn(), getUserById: vi.fn(), listMemberLevels: vi.fn(),
  listNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(), getUserBadgeCounts: vi.fn(),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mock);
import { selectMemberSummary, getMemberSummary } from "./services/memberSummary";
import { getUnreadNotificationSummary } from "./services/notificationSummary";
import { notificationsRouter } from "./routers/notifications";
import { memberSummaryRouter } from "./routers/memberSummary";

const context = (id: number | null) => ({ user: id === null ? null : { id, role: "user" }, req: {}, res: {} } as any);

describe("V394 member level summary", () => {
  beforeEach(() => vi.clearAllMocks());
  it.each([null, undefined, "", "NORMAL"])("unassigned membership is general: %s", level => {
    expect(selectMemberSummary(level, [])).toEqual({ levelCode: "NORMAL", levelName: "一般會員", levelState: "default", color: null });
  });
  it("preserves an actual historical VIP tier and safe color", () => {
    expect(selectMemberSummary("VIP", [{ code: "VIP", name: "尊榮會員", color: "#123abc" }])).toEqual({ levelCode: "VIP", levelName: "尊榮會員", levelState: "assigned", color: "#123abc" });
  });
  it("does not downgrade missing or unreadable assigned tiers", () => {
    expect(selectMemberSummary("VIP", [])).toMatchObject({ levelCode: "VIP", levelName: null, levelState: "unknown" });
    expect(selectMemberSummary("VIP", [{ code: "VIP", name: "  ", color: null }]).levelState).toBe("unknown");
  });
  it("does not accept CSS supplied as badge color", () => {
    expect(selectMemberSummary("VIP", [{ code: "VIP", name: "尊榮會員", color: "url(javascript:1)" }]).color).toBeNull();
  });
  it("requests the current user's actual tier including inactive historical tiers", async () => {
    mock.getUserById.mockResolvedValue({ id: 37, level: "VIP" });
    mock.listMemberLevels.mockResolvedValue([{ code: "VIP", name: "尊榮會員", color: "#abcdef", isActive: false }]);
    const result = await memberSummaryRouter.createCaller(context(37)).current();
    expect(mock.getUserById).toHaveBeenCalledWith(37);
    expect(mock.listMemberLevels).toHaveBeenCalledWith(true);
    expect(result.levelState).toBe("assigned");
  });
  it("missing member does not masquerade as default membership", async () => {
    mock.getUserById.mockResolvedValue(undefined);
    expect((await getMemberSummary(37)).levelState).toBe("unknown");
  });
  it("blocks anonymous access", async () => {
    await expect(memberSummaryRouter.createCaller(context(null)).current()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mock.getUserById).not.toHaveBeenCalled();
  });
});

describe("V394 unread notification summary", () => {
  beforeEach(() => vi.clearAllMocks());
  it("counts all rows for the current member, not the first notification page", async () => {
    const where = vi.fn().mockResolvedValue([{ count: 57 }]);
    mock.getDb.mockResolvedValue({ select: vi.fn(() => ({ from: vi.fn(() => ({ where })) })) });
    expect(await notificationsRouter.createCaller(context(37)).unreadCount()).toEqual({ unreadCount: 57 });
    const query = new PgDialect().sqlToQuery(where.mock.calls[0][0]);
    expect(query.sql).toContain('"notifications"."userId"');
    expect(query.sql).toContain('"notifications"."isRead"');
    expect(query.params).toEqual([37, false]);
  });
  it("unavailable database is an error, not a fabricated zero", async () => {
    mock.getDb.mockResolvedValue(null);
    await expect(getUnreadNotificationSummary(37)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
  it("blocks anonymous unread access", async () => {
    await expect(notificationsRouter.createCaller(context(null)).unreadCount()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mock.getDb).not.toHaveBeenCalled();
  });
});
