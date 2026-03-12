import { describe, it, expect, vi } from "vitest";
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

describe("packRequests.list (admin)", () => {
  it("returns paginated pack requests for admin", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packRequests.list({ page: 1, limit: 20 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("supports status filter", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packRequests.list({ page: 1, limit: 20, status: "pending" });
    expect(result).toHaveProperty("data");
    expect(Array.isArray(result.data)).toBe(true);
  });

  it("returns userName and userEmail from JOIN", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packRequests.list({ page: 1, limit: 20 });
    // If there are any records, they should have userName field
    if (result.data.length > 0) {
      const first = result.data[0] as any;
      expect(first).toHaveProperty("userName");
      expect(first).toHaveProperty("userEmail");
    }
  });

  it("returns packageIds as an array (not string)", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packRequests.list({ page: 1, limit: 20 });
    if (result.data.length > 0) {
      const first = result.data[0] as any;
      // packageIds should be an array (Drizzle auto-parses JSON columns)
      expect(Array.isArray(first.packageIds)).toBe(true);
    }
  });
});

describe("packRequests.myRequests (user)", () => {
  it("returns array of pack requests for authenticated user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.packRequests.myRequests();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("packRequests.updateStatus (admin)", () => {
  it("accepts 'approved' status (was previously missing)", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    // This should not throw a Zod validation error for 'approved'
    // It may throw NOT_FOUND for non-existent ID, which is expected
    try {
      await caller.packRequests.updateStatus({ id: 999999, status: "approved" });
    } catch (e: any) {
      // Should be NOT_FOUND, not a Zod validation error
      expect(e.code).toBe("NOT_FOUND");
    }
  });

  it("accepts 'processing' status", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.packRequests.updateStatus({ id: 999999, status: "processing" });
    } catch (e: any) {
      expect(e.code).toBe("NOT_FOUND");
    }
  });

  it("accepts 'completed' status", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.packRequests.updateStatus({ id: 999999, status: "completed" });
    } catch (e: any) {
      expect(e.code).toBe("NOT_FOUND");
    }
  });

  it("accepts 'rejected' status", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    try {
      await caller.packRequests.updateStatus({ id: 999999, status: "rejected" });
    } catch (e: any) {
      expect(e.code).toBe("NOT_FOUND");
    }
  });

  it("rejects invalid status", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.packRequests.updateStatus({ id: 1, status: "invalid_status" as any })
    ).rejects.toThrow();
  });
});

describe("packRequests.create (user)", () => {
  it("rejects with less than 2 package IDs", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.packRequests.create({ packageIds: [1] })
    ).rejects.toThrow();
  });

  it("rejects with non-existent package IDs", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.packRequests.create({ packageIds: [999998, 999999] })
    ).rejects.toThrow();
  });
});

describe("packRequests.cancel (user)", () => {
  it("rejects cancel for non-existent request", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.packRequests.cancel({ id: 999999 })
    ).rejects.toThrow();
  });
});
