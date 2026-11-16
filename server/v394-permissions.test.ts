import { beforeEach, describe, expect, it, vi } from "vitest";
const permissions = vi.hoisted(() => vi.fn());
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({ getUserPermissions: permissions }));
import { adminProcedure, router } from "./_core/trpc";
import { ALL_PERMISSIONS, PERMISSION_LABELS } from "../shared/permissions";

const testRouter = router({
  mallAdmin: router({
    products: adminProcedure.query(() => "products"),
    saveSettings: adminProcedure.mutation(() => "settings"),
    orders: adminProcedure.query(() => "orders"),
    reviewPayment: adminProcedure.mutation(() => "payment"),
    issueInvoice: adminProcedure.mutation(() => "invoice"),
  }),
  warehouses: router({
    adminList: adminProcedure.query(() => "warehouses"),
    setDefault: adminProcedure.mutation(() => "default"),
    assignLegacyPackage: adminProcedure.mutation(() => "legacy"),
  }),
});
const ctx = (role = "user") => ({ user: { id: 37, role, email: null }, req: {}, res: {} } as any);

describe("V394 admin permission boundaries", () => {
  beforeEach(() => { permissions.mockReset(); permissions.mockResolvedValue([]); });
  it("registers all three modules with readable labels", () => {
    for (const code of ["mall_products", "mall_orders", "warehouses"] as const) {
      expect(ALL_PERMISSIONS).toContain(code);
      expect(PERMISSION_LABELS[code]).toBeTruthy();
    }
  });
  it("warehouse scan grants neither product editing, nuclear payment nor warehouse defaults", async () => {
    permissions.mockResolvedValue(["warehouse_scan", "warehouse_find", "packages"]);
    const caller = testRouter.createCaller(ctx());
    await expect(caller.mallAdmin.products()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.mallAdmin.reviewPayment()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.warehouses.setDefault()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.warehouses.assignLegacyPackage()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("catalog management cannot review transfers", async () => {
    permissions.mockResolvedValue(["mall_products"]);
    const caller = testRouter.createCaller(ctx());
    expect(await caller.mallAdmin.products()).toBe("products");
    expect(await caller.mallAdmin.saveSettings()).toBe("settings");
    await expect(caller.mallAdmin.reviewPayment()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("order management cannot change catalog or issue invoices without invoice permission", async () => {
    permissions.mockResolvedValue(["mall_orders"]);
    const caller = testRouter.createCaller(ctx());
    expect(await caller.mallAdmin.orders()).toBe("orders");
    expect(await caller.mallAdmin.reviewPayment()).toBe("payment");
    await expect(caller.mallAdmin.products()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.mallAdmin.issueInvoice()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("new warehouse management is independently assigned", async () => {
    permissions.mockResolvedValue(["warehouses"]);
    const caller = testRouter.createCaller(ctx());
    expect(await caller.warehouses.adminList()).toBe("warehouses");
    expect(await caller.warehouses.setDefault()).toBe("default");
    await expect(caller.mallAdmin.orders()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("preserves full administrator access", async () => {
    const caller = testRouter.createCaller(ctx("admin"));
    expect(await caller.mallAdmin.reviewPayment()).toBe("payment");
    expect(await caller.warehouses.setDefault()).toBe("default");
    expect(permissions).not.toHaveBeenCalled();
  });
});
