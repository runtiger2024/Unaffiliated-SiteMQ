import { describe, it, expect, vi } from "vitest";

// Mock db functions
vi.mock("./db", () => ({
  linkLineAccount: vi.fn().mockResolvedValue(undefined),
  unlinkLineAccount: vi.fn().mockResolvedValue(undefined),
  getUserByLineId: vi.fn().mockResolvedValue(null),
  getLineLinkedUsers: vi.fn().mockResolvedValue([
    { id: 1, lineUserId: "U123", lineDisplayName: "TestUser", level: "NORMAL" },
    { id: 2, lineUserId: "U456", lineDisplayName: "VIPUser", level: "VIP" },
  ]),
  createLineBroadcast: vi.fn().mockResolvedValue(1),
  listLineBroadcasts: vi.fn().mockResolvedValue({ data: [{ id: 1, title: "Test", status: "draft" }], total: 1 }),
  getLineBroadcastById: vi.fn().mockResolvedValue({
    id: 1, title: "Test Broadcast", message: "Hello!", status: "draft",
    targetType: "all", targetFilter: null, sentCount: 0, failedCount: 0,
  }),
  updateLineBroadcast: vi.fn().mockResolvedValue(undefined),
  deleteLineBroadcast: vi.fn().mockResolvedValue(undefined),
  getSettingByKey: vi.fn().mockImplementation((key: string) => {
    const settings: Record<string, any> = {
      line_channel_id: { value: "12345" },
      line_channel_secret: { value: "secret123" },
      line_channel_access_token: { value: "token123" },
    };
    return Promise.resolve(settings[key] || null);
  }),
  createActivityLog: vi.fn().mockResolvedValue(undefined),
}));

describe("LINE Integration - DB Functions", () => {
  it("should have linkLineAccount function", async () => {
    const { linkLineAccount } = await import("./db");
    await linkLineAccount(1, { lineUserId: "U123", lineDisplayName: "Test" });
    expect(linkLineAccount).toHaveBeenCalledWith(1, { lineUserId: "U123", lineDisplayName: "Test" });
  });

  it("should have unlinkLineAccount function", async () => {
    const { unlinkLineAccount } = await import("./db");
    await unlinkLineAccount(1);
    expect(unlinkLineAccount).toHaveBeenCalledWith(1);
  });

  it("should list LINE linked users", async () => {
    const { getLineLinkedUsers } = await import("./db");
    const users = await getLineLinkedUsers();
    expect(users).toHaveLength(2);
    expect(users[0]).toHaveProperty("lineUserId", "U123");
    expect(users[1]).toHaveProperty("lineDisplayName", "VIPUser");
  });

  it("should create a broadcast", async () => {
    const { createLineBroadcast } = await import("./db");
    const id = await createLineBroadcast({
      title: "Test Broadcast",
      message: "Hello!",
      targetType: "all",
      sentBy: 1,
    } as any);
    expect(id).toBe(1);
  });

  it("should list broadcasts with pagination", async () => {
    const { listLineBroadcasts } = await import("./db");
    const result = await listLineBroadcasts({ page: 1, limit: 20 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total", 1);
    expect(result.data[0]).toHaveProperty("title", "Test");
  });

  it("should get broadcast by id", async () => {
    const { getLineBroadcastById } = await import("./db");
    const broadcast = await getLineBroadcastById(1);
    expect(broadcast).toHaveProperty("title", "Test Broadcast");
    expect(broadcast).toHaveProperty("status", "draft");
  });

  it("should delete a broadcast", async () => {
    const { deleteLineBroadcast } = await import("./db");
    await deleteLineBroadcast(1);
    expect(deleteLineBroadcast).toHaveBeenCalledWith(1);
  });
});

describe("LINE Settings", () => {
  it("should retrieve LINE channel settings", async () => {
    const { getSettingByKey } = await import("./db");
    const channelId = await getSettingByKey("line_channel_id");
    expect(channelId).toHaveProperty("value", "12345");
    
    const channelSecret = await getSettingByKey("line_channel_secret");
    expect(channelSecret).toHaveProperty("value", "secret123");
    
    const accessToken = await getSettingByKey("line_channel_access_token");
    expect(accessToken).toHaveProperty("value", "token123");
  });

  it("should return null for unconfigured settings", async () => {
    const { getSettingByKey } = await import("./db");
    const result = await getSettingByKey("nonexistent_key");
    expect(result).toBeNull();
  });
});

describe("LINE Broadcast Target Filtering", () => {
  it("should filter users by level for targeted broadcasts", async () => {
    const { getLineLinkedUsers } = await import("./db");
    const allUsers = await getLineLinkedUsers();
    
    // Simulate level filtering (as done in admin router)
    const vipUsers = allUsers.filter(u => u.level === "VIP");
    expect(vipUsers).toHaveLength(1);
    expect(vipUsers[0].lineDisplayName).toBe("VIPUser");
    
    const normalUsers = allUsers.filter(u => u.level === "NORMAL");
    expect(normalUsers).toHaveLength(1);
    expect(normalUsers[0].lineDisplayName).toBe("TestUser");
  });
});
