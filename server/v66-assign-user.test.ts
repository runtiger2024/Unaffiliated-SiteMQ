/**
 * V66: 管理端「指派歸戶」功能測試
 * 測試 admin.packages.assignUser 和 admin.packages.searchUsers procedures
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB helpers ───────────────────────────────────────────────────────────
vi.mock("./db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    getPackageById: vi.fn(),
    getUserById: vi.fn(),
    updatePackage: vi.fn().mockResolvedValue(undefined),
    createActivityLog: vi.fn().mockResolvedValue(undefined),
    listUsers: vi.fn(),
  };
});

vi.mock("./linePush", () => ({
  sendLinePush: vi.fn().mockResolvedValue(undefined),
  getSiteUrl: vi.fn().mockResolvedValue("https://run-piggy.com"),
}));

vi.mock("./utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import {
  getPackageById,
  getUserById,
  updatePackage,
  createActivityLog,
  listUsers,
} from "./db";
import { sendLinePush } from "./linePush";

const mockGetPackageById = vi.mocked(getPackageById);
const mockGetUserById = vi.mocked(getUserById);
const mockUpdatePackage = vi.mocked(updatePackage);
const mockCreateActivityLog = vi.mocked(createActivityLog);
const mockListUsers = vi.mocked(listUsers);
const mockSendLinePush = vi.mocked(sendLinePush);

// ─── Helper: build a minimal admin ctx ────────────────────────────────────────
const adminCtx = {
  user: { id: 1, email: "admin@test.com", role: "admin" as const },
} as any;

// ─── Import router after mocks ─────────────────────────────────────────────────
import { packagesRouter } from "./routers/admin/packages";

describe("admin.packages.assignUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應成功指派包裹給有 LINE 的用戶，並發送 LINE 通知", async () => {
    mockGetPackageById.mockResolvedValue({
      id: 1,
      trackingNumber: "S71352550666",
      productName: "妝台",
      userId: 0,
      status: "UNCLAIMED",
    } as any);
    mockGetUserById.mockResolvedValue({
      id: 42,
      name: "測試用戶",
      memberNo: "PG001234",
      lineUserId: "Uabc123",
      email: "test@test.com",
    } as any);

    const caller = packagesRouter.createCaller(adminCtx);
    const result = await caller.assignUser({ packageId: 1, userId: 42 });

    expect(result.success).toBe(true);
    expect(result.lineNotified).toBe(true);
    expect(mockUpdatePackage).toHaveBeenCalledWith(1, { userId: 42, status: "RECEIVED" });
    expect(mockSendLinePush).toHaveBeenCalledOnce();
    expect(mockSendLinePush).toHaveBeenCalledWith(
      expect.objectContaining({
        lineUserId: "Uabc123",
        event: "package_received",
        userId: 42,
      })
    );
    expect(mockCreateActivityLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ASSIGN_PACKAGE_USER",
        targetId: "1",
      })
    );
  });

  it("應成功指派包裹給沒有 LINE 的用戶，不發送通知", async () => {
    mockGetPackageById.mockResolvedValue({
      id: 2,
      trackingNumber: "TEST001",
      productName: null,
      userId: 0,
      status: "UNCLAIMED",
    } as any);
    mockGetUserById.mockResolvedValue({
      id: 99,
      name: "無 LINE 用戶",
      memberNo: "PG009999",
      lineUserId: null,
      email: "noline@test.com",
    } as any);

    const caller = packagesRouter.createCaller(adminCtx);
    const result = await caller.assignUser({ packageId: 2, userId: 99 });

    expect(result.success).toBe(true);
    expect(result.lineNotified).toBe(false);
    expect(mockUpdatePackage).toHaveBeenCalledWith(2, { userId: 99, status: "RECEIVED" });
    expect(mockSendLinePush).not.toHaveBeenCalled();
  });

  it("包裹不存在時應拋出 NOT_FOUND 錯誤", async () => {
    mockGetPackageById.mockResolvedValue(null as any);

    const caller = packagesRouter.createCaller(adminCtx);
    await expect(caller.assignUser({ packageId: 9999, userId: 1 })).rejects.toThrow("包裹不存在");
  });

  it("用戶不存在時應拋出 NOT_FOUND 錯誤", async () => {
    mockGetPackageById.mockResolvedValue({ id: 3, trackingNumber: "TEST003", userId: 0, status: "UNCLAIMED" } as any);
    mockGetUserById.mockResolvedValue(null as any);

    const caller = packagesRouter.createCaller(adminCtx);
    await expect(caller.assignUser({ packageId: 3, userId: 9999 })).rejects.toThrow("用戶不存在");
  });

  it("LINE 推播失敗時不應影響指派結果（錯誤被吞掉）", async () => {
    mockGetPackageById.mockResolvedValue({
      id: 4, trackingNumber: "TEST004", productName: "沙發", userId: 0, status: "UNCLAIMED",
    } as any);
    mockGetUserById.mockResolvedValue({
      id: 55, name: "LINE 失敗用戶", memberNo: "PG005555", lineUserId: "Ufail", email: "fail@test.com",
    } as any);
    mockSendLinePush.mockRejectedValueOnce(new Error("LINE API 失敗"));

    const caller = packagesRouter.createCaller(adminCtx);
    const result = await caller.assignUser({ packageId: 4, userId: 55 });

    // 指派仍然成功（LINE 失敗不影響主流程）
    expect(result.success).toBe(true);
    expect(mockUpdatePackage).toHaveBeenCalledWith(4, { userId: 55, status: "RECEIVED" });
  });
});

describe("admin.packages.searchUsers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應依關鍵字搜尋用戶並回傳必要欄位", async () => {
    mockListUsers.mockResolvedValue({
      data: [
        { id: 1, name: "王小明", email: "wang@test.com", memberNo: "PG000001", lineUserId: "Uabc" } as any,
        { id: 2, name: "李大華", email: "li@test.com", memberNo: "PG000002", lineUserId: null } as any,
      ],
      total: 2,
    });

    const caller = packagesRouter.createCaller(adminCtx);
    const results = await caller.searchUsers({ keyword: "王" });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      id: 1,
      name: "王小明",
      email: "wang@test.com",
      memberNo: "PG000001",
      lineUserId: "Uabc",
    });
    expect(results[1]).toMatchObject({
      id: 2,
      lineUserId: null,
    });
    expect(mockListUsers).toHaveBeenCalledWith({ page: 1, limit: 10, search: "王" });
  });

  it("搜尋無結果時應回傳空陣列", async () => {
    mockListUsers.mockResolvedValue({ data: [], total: 0 });

    const caller = packagesRouter.createCaller(adminCtx);
    const results = await caller.searchUsers({ keyword: "不存在的用戶" });

    expect(results).toHaveLength(0);
  });
});
