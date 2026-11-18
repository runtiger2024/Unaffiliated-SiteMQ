import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const mock = vi.hoisted(() => ({
  verify: vi.fn(), user: vi.fn(), cookie: vi.fn(), createCaller: vi.fn(), create: vi.fn(), batchCreate: vi.fn(),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/appJwt.ts", () => ({ verifyAppAccessToken: mock.verify }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/sdk.ts", () => ({ sdk: { authenticateRequest: mock.cookie } }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/packages.ts", () => ({ packagesRouter: { createCaller: mock.createCaller } }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/shipments.ts", () => ({ shipmentsRouter: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/recipients.ts", () => ({ recipientsRouter: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/wallet.ts", () => ({ walletRouter: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  getUserByOpenId: mock.user,
  getDb: vi.fn(), createPackage: vi.fn(), deleteUserById: vi.fn(), getAdminUsersWithLine: vi.fn(),
  getOrCreateWallet: vi.fn(), getSettingByKey: vi.fn(), getShipmentByAppRequestKey: vi.fn(), getUserByEmail: vi.fn(),
  listInvoices: vi.fn(), listPackagesByUser: vi.fn(), listPayments: vi.fn(), listShipmentsByUser: vi.fn(),
  listTransactions: vi.fn(), updateUserProfile: vi.fn(), listNotifications: vi.fn(), markAllNotificationsRead: vi.fn(), markNotificationRead: vi.fn(),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/storage.ts", () => ({ storagePut: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags.ts", () => ({ getClientFeatureFlags: vi.fn(), getClientPaymentFeatureFlags: vi.fn() }));
import { appApiRouter } from "./appApiRoute";

const fixtureUser = { id: 37, openId: "v394-native-fixture", isActive: true, role: "user" };
const post = async (path: string, payload: unknown, bearer = true) => {
  const stack = appApiRouter.stack as unknown as Array<{ route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> }; handle: Function }>;
  const auth = stack.find(layer => !layer.route && layer.handle.name !== "query");
  const route = stack.find(layer => layer.route?.path === path && layer.route.methods.post);
  if (!auth || !route?.route) throw new Error("RBB_REAL_REST_HANDLER_MISSING");
  let status = 200; let value: unknown; let authorized = false;
  const req = { body: payload, headers: bearer ? { authorization: "Bearer fixture-native-token" } : {}, query: {}, params: {} };
  const res = { status: (code: number) => { status = code; return res; }, json: (body: unknown) => { value = body; return res; } };
  await auth.handle(req, res, () => { authorized = true; });
  if (authorized) await route.route.stack[0].handle(req, res);
  return { status, json: async () => value as any };
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.verify.mockResolvedValue({ userId: 37, openId: fixtureUser.openId });
  mock.user.mockResolvedValue(fixtureUser);
  mock.cookie.mockResolvedValue(null);
  mock.createCaller.mockReturnValue({ create: mock.create, batchCreate: mock.batchCreate });
  mock.create.mockResolvedValue({ id: 101, warehouseId: 11 });
  mock.batchCreate.mockResolvedValue({ created: 2 });
});

describe("V394 native warehouse REST forwarding over HTTP", () => {
  it("keeps the selected warehouse and supplied photos bound to the authenticated member", async () => {
    const response = await post("/api/v1/packages", { productName: " 合成測試商品 ", trackingNumber: "QA-LOCAL-ONLY", quantity: 2, warehouseId: 11, productImages: ["https://fixture.example.invalid/product.jpg"], userId: 999 });
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ id: 101, warehouseId: 11 });
    expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: 11, productName: "合成測試商品", quantity: 2, productImages: ["https://fixture.example.invalid/product.jpg"] }));
    expect(mock.create.mock.calls[0][0]).not.toHaveProperty("userId");
    expect(mock.createCaller.mock.calls[0][0].user.id).toBe(37);
  });
  it("does not fabricate a warehouse for an old unassigned native payload", async () => {
    await post("/api/v1/packages", { trackingNumber: "QA-LEGACY-ONLY", productName: "測試", productImages: [] });
    expect(mock.create.mock.calls[0][0].warehouseId).toBeUndefined();
    expect(mock.create.mock.calls[0][0].productImages).toEqual([]);
  });
  it("passes the batch request unchanged into the same member-bound procedure", async () => {
    const payload = { warehouseId: 11, packages: [{ productName: "測試A", productImages: ["https://fixture.example.invalid/a.jpg"], warehouseId: 11 }, { productName: "測試B", productImages: ["https://fixture.example.invalid/b.jpg"], warehouseId: 11 }] };
    const response = await post("/api/v1/packages/batch", payload);
    expect(response.status).toBe(200);
    expect(mock.batchCreate).toHaveBeenCalledWith(payload);
    expect(mock.createCaller.mock.calls[0][0].user.id).toBe(37);
  });
  it("propagates unknown/disabled warehouse rejection without silently choosing the default", async () => {
    mock.create.mockRejectedValue(new TRPCError({ code: "BAD_REQUEST", message: "所選倉庫目前無法使用，請重新選擇" }));
    const response = await post("/api/v1/packages", { warehouseId: 999, productName: "測試", productImages: [] });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toEqual({ code: "BAD_REQUEST", message: "所選倉庫目前無法使用，請重新選擇" });
    expect(mock.create).toHaveBeenCalledTimes(1);
  });
  it("blocks unauthenticated writes before the package procedure is called", async () => {
    const response = await post("/api/v1/packages", { warehouseId: 11, productName: "測試", productImages: [] }, false);
    expect(response.status).toBe(401);
    expect(mock.createCaller).not.toHaveBeenCalled();
  });
  it("rejects oversized prealerts before any warehouse/ownership procedure can run", async () => {
    const response = await post("/api/v1/packages", { warehouseId: 11, productName: "x".repeat(257), productImages: [] });
    expect(response.status).toBe(400);
    expect(mock.create).not.toHaveBeenCalled();
  });
});
