import { describe, it, expect, vi } from "vitest";
import { vi } from "vitest";

vi.mock("./linePush", () => ({
  sendLinePush: vi.fn().mockResolvedValue(true),
  getSiteUrl: vi.fn().mockReturnValue("https://example.com"),
}));

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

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

describe("packages.list", () => {
  it("returns paginated packages for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packages.list({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("supports status filter", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packages.list({ page: 1, limit: 10, status: "RECEIVED" });
    expect(result).toHaveProperty("data");
    expect(Array.isArray(result.data)).toBe(true);
  });
});

describe("packages.searchUnclaimed", () => {
  it("returns array for valid tracking number search", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packages.searchUnclaimed({ trackingNumber: "TEST123" });
    expect(Array.isArray(result)).toBe(true);
  });

  it("returns empty array for non-matching tracking number", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packages.searchUnclaimed({ trackingNumber: "NONEXISTENT_TRACKING_99999" });
    expect(result).toHaveLength(0);
  });
});

describe("packages.claim", () => {
  it("rejects claim for non-existent package", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.packages.claim({ packageId: 999999 })
    ).rejects.toThrow();
  });
});

describe("packages.create", () => {
  it("creates a package for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packages.create({
      trackingNumber: `TEST-${Date.now()}`,
      productName: "測試商品",
      productUrl: "https://example.com/product",
      productImages: ["https://example.com/product-photo.jpg"],
      quantity: 1,
    });
    expect(result).toHaveProperty("id");
    expect(typeof result.id).toBe("number");
  });
});

describe("admin.packages", () => {
  it("lists all packages for admin", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.admin.packages.list({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
  });
});

describe("admin.shipments", () => {
  it("lists all shipments for admin", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.admin.shipments.list({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
  });

  it("supports status filter", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.admin.shipments.list({ page: 1, limit: 10, status: "AWAITING_REVIEW" });
    expect(result).toHaveProperty("data");
    expect(Array.isArray(result.data)).toBe(true);
  });
});
