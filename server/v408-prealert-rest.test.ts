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

describe("V408 prealert REST field parity", () => {
  it("single and batch preserve every existing prealert field", async () => {
    const row = { operationKey: "v408_offline_prealert", warehouseId: 31, productName: "商品", trackingNumber: "QA408", quantity: 2, modelNumber: "V10", spec: "220V/500W", productUrl: "https://fixture.example.invalid/item", productImages: ["https://fixture.example.invalid/a.jpg"], remark: "保留包裝", userId: 999 };
    const response = await post("/api/v1/packages", row);
    expect(response.status).toBe(200);
    expect(mock.create.mock.calls[0][0]).toMatchObject(Object.fromEntries(Object.entries(row).filter(([key]) => key !== "userId")));
    expect(mock.create.mock.calls[0][0]).not.toHaveProperty("userId");
    await post("/api/v1/packages/batch", {operationKey: row.operationKey, packages:[row]});
    expect(mock.batchCreate).toHaveBeenCalledWith({operationKey:row.operationKey,packages:[row]});
  });
});
