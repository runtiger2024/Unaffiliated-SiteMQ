import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ created: false, passwordHash: "" }));

vi.mock("./db", () => ({
  getWarehousePasswordUser: vi.fn(async () => state.created ? {
    id: 77,
    openId: "warehouse:runpiggy",
    name: "倉庫工作人員",
    passwordHash: state.passwordHash,
    permissions: ["warehouse_scan", "warehouse_find", "packages", "warehouse_force_password_change"],
    isActive: true,
    loginMethod: "warehouse_password",
    role: "user",
  } : null),
  ensureWarehousePasswordUser: vi.fn(async (input: { passwordHash: string }) => {
    state.created = true;
    state.passwordHash = input.passwordHash;
    return { id: 77, openId: "warehouse:runpiggy", name: "倉庫工作人員", passwordHash: input.passwordHash, permissions: ["warehouse_scan"], isActive: true, loginMethod: "warehouse_password", role: "user" };
  }),
  getUserPermissions: vi.fn(async () => ["warehouse_scan", "warehouse_find", "packages"]),
  isWarehousePasswordUser: vi.fn(() => true),
  mustChangeWarehousePassword: vi.fn(() => true),
  completeWarehousePasswordChange: vi.fn(),
  updateUserProfile: vi.fn(async () => undefined),
  createActivityLog: vi.fn(async () => undefined),
  // Imports used by public router but not invoked by this focused endpoint test.
  getDb: vi.fn(), upsertUser: vi.fn(), getUserByReferralCode: vi.fn(), getUserByOpenId: vi.fn(), getUserByEmail: vi.fn(),
  createUserExternalIdentity: vi.fn(), getUserByExternalIdentity: vi.fn(), touchUserExternalIdentity: vi.fn(),
  listAppSessions: vi.fn(), revokeAppSession: vi.fn(),
}));

vi.mock("./services/appAuth", () => ({
  issueAppTokens: vi.fn(async () => ({ accessToken: "test-access", refreshToken: "test-refresh", expiresIn: 900, tokenType: "Bearer" })),
  listAppSessions: vi.fn(), revokeAppRefreshToken: vi.fn(), revokeAppSession: vi.fn(), rotateAppRefreshToken: vi.fn(),
}));

import { appRouter } from "./routers";

describe("V327 倉庫初始密碼安全佈建", () => {
  beforeEach(() => { state.created = false; state.passwordHash = ""; });

  it("以已設定的 WAREHOUSE_INITIAL_PASSWORD 呼叫帳密登入端點，僅建立受限倉庫帳號並發放 App token", async () => {
    const password = process.env.WAREHOUSE_INITIAL_PASSWORD;
    expect(password).toBeTruthy();
    const caller = appRouter.createCaller({ req: { headers: {}, ip: "127.0.0.1" }, res: {}, user: null } as any);
    const result = await caller.public.warehousePasswordLogin({ username: "runpiggy", password: password!, deviceName: "V327 secret validation" });
    expect(result.workspace).toBe("warehouse");
    expect(result.mustChangePassword).toBe(true);
    expect(result.appTokens.tokenType).toBe("Bearer");
  });
});
