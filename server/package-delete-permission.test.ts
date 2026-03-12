import { describe, it, expect, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { createPackage, updatePackage, deletePackage, getPackageById } from "./db";

function createAuthContext(userId = 1): TrpcContext {
  return {
    user: {
      id: userId,
      openId: "test-user",
      email: "test@example.com",
      name: "Test User",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

function createAdminContext(): TrpcContext {
  return {
    user: {
      id: 1,
      openId: "admin-user",
      email: "admin@example.com",
      name: "Admin User",
      loginMethod: "manus",
      role: "admin",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

function createUnauthContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

describe("packages.delete - client-side permission control", () => {
  it("allows deleting IN_TRANSIT package by owner", async () => {
    const ctx = createAuthContext(1);
    const caller = appRouter.createCaller(ctx);
    // Create a package (default status is IN_TRANSIT)
    const pkg = await caller.packages.create({
      trackingNumber: `DEL-TEST-${Date.now()}`,
      productName: "測試刪除商品",
      quantity: 1,
    });
    // Delete should succeed for IN_TRANSIT package
    const result = await caller.packages.delete({ id: pkg.id });
    expect(result.success).toBe(true);
  });

  it("rejects deleting ARRIVED package by client", async () => {
    const ctx = createAuthContext(1);
    const caller = appRouter.createCaller(ctx);
    // Create a package and change status to ARRIVED
    const pkg = await caller.packages.create({
      trackingNumber: `DEL-ARRIVED-${Date.now()}`,
      productName: "已到倉測試商品",
      quantity: 1,
    });
    await updatePackage(pkg.id, { status: "ARRIVED" });
    // Delete should be rejected for ARRIVED package
    await expect(caller.packages.delete({ id: pkg.id })).rejects.toThrow("僅已預報狀態的包裹可由客戶刪除");
    // Clean up
    await deletePackage(pkg.id);
  });

  it("rejects deleting EXCEPTION package by client", async () => {
    const ctx = createAuthContext(1);
    const caller = appRouter.createCaller(ctx);
    const pkg = await caller.packages.create({
      trackingNumber: `DEL-EXCEPTION-${Date.now()}`,
      productName: "異常測試商品",
      quantity: 1,
    });
    await updatePackage(pkg.id, { status: "EXCEPTION" });
    await expect(caller.packages.delete({ id: pkg.id })).rejects.toThrow("僅已預報狀態的包裹可由客戶刪除");
    await deletePackage(pkg.id);
  });

  it("rejects deleting IN_SHIPMENT package by client", async () => {
    const ctx = createAuthContext(1);
    const caller = appRouter.createCaller(ctx);
    const pkg = await caller.packages.create({
      trackingNumber: `DEL-SHIP-${Date.now()}`,
      productName: "已集運測試商品",
      quantity: 1,
    });
    await updatePackage(pkg.id, { status: "IN_SHIPMENT" });
    await expect(caller.packages.delete({ id: pkg.id })).rejects.toThrow("僅已預報狀態的包裹可由客戶刪除");
    await deletePackage(pkg.id);
  });

  it("rejects deleting another user's package", async () => {
    const ctx1 = createAuthContext(1);
    const caller1 = appRouter.createCaller(ctx1);
    const pkg = await caller1.packages.create({
      trackingNumber: `DEL-OTHER-${Date.now()}`,
      productName: "他人包裹",
      quantity: 1,
    });
    // Try to delete as a different user
    const ctx2 = createAuthContext(999);
    const caller2 = appRouter.createCaller(ctx2);
    await expect(caller2.packages.delete({ id: pkg.id })).rejects.toThrow("包裹不存在");
    // Clean up
    await deletePackage(pkg.id);
  });

  it("rejects unauthenticated delete", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);
    await expect(caller.packages.delete({ id: 1 })).rejects.toThrow();
  });
});

describe("admin.packages.delete - admin permission control", () => {
  it("allows admin to delete IN_TRANSIT package", async () => {
    const userCtx = createAuthContext(1);
    const userCaller = appRouter.createCaller(userCtx);
    const pkg = await userCaller.packages.create({
      trackingNumber: `ADM-DEL-TRANSIT-${Date.now()}`,
      productName: "管理員刪除測試",
      quantity: 1,
    });
    const adminCtx = createAdminContext();
    const adminCaller = appRouter.createCaller(adminCtx);
    const result = await adminCaller.admin.packages.delete({ id: pkg.id });
    expect(result.success).toBe(true);
  });

  it("allows admin to delete ARRIVED package", async () => {
    const userCtx = createAuthContext(1);
    const userCaller = appRouter.createCaller(userCtx);
    const pkg = await userCaller.packages.create({
      trackingNumber: `ADM-DEL-ARRIVED-${Date.now()}`,
      productName: "管理員刪除已到倉",
      quantity: 1,
    });
    await updatePackage(pkg.id, { status: "ARRIVED" });
    const adminCtx = createAdminContext();
    const adminCaller = appRouter.createCaller(adminCtx);
    const result = await adminCaller.admin.packages.delete({ id: pkg.id });
    expect(result.success).toBe(true);
  });

  it("allows admin to delete EXCEPTION package", async () => {
    const userCtx = createAuthContext(1);
    const userCaller = appRouter.createCaller(userCtx);
    const pkg = await userCaller.packages.create({
      trackingNumber: `ADM-DEL-EXCEPTION-${Date.now()}`,
      productName: "管理員刪除異常包裹",
      quantity: 1,
    });
    await updatePackage(pkg.id, { status: "EXCEPTION" });
    const adminCtx = createAdminContext();
    const adminCaller = appRouter.createCaller(adminCtx);
    const result = await adminCaller.admin.packages.delete({ id: pkg.id });
    expect(result.success).toBe(true);
  });

  it("rejects non-admin deleting via admin endpoint", async () => {
    const ctx = createAuthContext(1);
    const caller = appRouter.createCaller(ctx);
    await expect(caller.admin.packages.delete({ id: 1 })).rejects.toThrow();
  });

  it("rejects admin deleting non-existent package", async () => {
    const adminCtx = createAdminContext();
    const adminCaller = appRouter.createCaller(adminCtx);
    await expect(adminCaller.admin.packages.delete({ id: 999999 })).rejects.toThrow("包裹不存在");
  });
});
