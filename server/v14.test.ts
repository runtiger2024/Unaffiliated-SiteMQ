import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(role: "user" | "admin" = "user", id = 1): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id,
    openId: `test-user-open-id-${id}`,
    email: `test${id}@example.com`,
    name: `Test User ${id}`,
    loginMethod: "manus",
    role,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };

  return { ctx };
}

function createPublicContext(): { ctx: TrpcContext } {
  const ctx: TrpcContext = {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
  return { ctx };
}

// ─── Impersonate Tests ───
describe("impersonate", () => {
  it("requires admin role to start impersonation", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.impersonate.start({ userId: 2 })
    ).rejects.toThrow();
  });

  it("requires admin role to stop impersonation", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.impersonate.stop()
    ).rejects.toThrow();
  });

  it("status endpoint is public and returns isImpersonating flag", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    // impersonate.status uses publicProcedure so frontend can detect impersonation state
    const result = await caller.impersonate.status();
    expect(result).toHaveProperty("isImpersonating");
    expect(typeof result.isImpersonating).toBe("boolean");
  });

  it("admin can start impersonation (validates user exists)", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    // Should throw NOT_FOUND for non-existent user
    await expect(
      caller.impersonate.start({ userId: 999999 })
    ).rejects.toThrow();
  });
});

// ─── Pack Requests Tests ───
describe("packRequests", () => {
  it("requires authentication to create a pack request", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packRequests.create({ packageIds: [1, 2] })
    ).rejects.toThrow();
  });

  it("requires at least 2 packages for merge", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packRequests.create({ packageIds: [1] })
    ).rejects.toThrow();
  });

  it("requires authentication to view my requests", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packRequests.myRequests()
    ).rejects.toThrow();
  });

  it("user can view their own requests", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.packRequests.myRequests();
    expect(Array.isArray(result)).toBe(true);
  });

  it("requires admin role to list all requests", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packRequests.list({ page: 1, limit: 20 })
    ).rejects.toThrow();
  });

  it("admin can list all pack requests", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.packRequests.list({ page: 1, limit: 20 });
    expect(result).toBeDefined();
    expect(Array.isArray((result as any).data)).toBe(true);
    expect(typeof (result as any).total).toBe("number");
  });

  it("requires admin role to update request status", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packRequests.updateStatus({ id: 1, status: "completed" })
    ).rejects.toThrow();
  });
});

// ─── Package Boxes Tests ───
describe("packageBoxes", () => {
  it("requires admin role to create a box", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packageBoxes.create({
        packageId: 1,
        boxNumber: 1,
        length: 100,
        width: 50,
        height: 50,
        weight: 10,
      })
    ).rejects.toThrow();
  });

  it("any authenticated user can list boxes for a package", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.packageBoxes.list({ packageId: 999999 });
    expect(Array.isArray(result)).toBe(true);
  });

  it("requires admin role to delete a box", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packageBoxes.delete({ id: 1, packageId: 1 })
    ).rejects.toThrow();
  });

  it("validates box dimensions - must be positive", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packageBoxes.create({
        packageId: 1,
        boxNumber: 1,
        length: -10,
        width: 50,
        height: 50,
        weight: 10,
      })
    ).rejects.toThrow();
  });
});

// ─── Admin Badge Counts Tests ───
describe("admin.badgeCounts", () => {
  it("requires admin role", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(caller.admin.badgeCounts()).rejects.toThrow();
  });

  it("admin can get badge counts with new fields", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.admin.badgeCounts();
    expect(result).toBeDefined();
    expect(typeof result.packages).toBe("number");
    expect(typeof result.shipments).toBe("number");
    // New V14 fields
    expect(typeof result.forecastPackages).toBe("number");
    expect(typeof result.packRequests).toBe("number");
  });
});
