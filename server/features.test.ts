import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(role: "user" | "admin" = "user"): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 99999,
    openId: "test-user-open-id",
    email: "test@example.com",
    name: "Test User",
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
    } as unknown as TrpcContext["res"],
  };
  return { ctx };
}

describe("packages.batchCreate", () => {
  it("requires authentication", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packages.batchCreate({
        packages: [{ productName: "Test Item", quantity: 1 }],
      })
    ).rejects.toThrow();
  });

  it("validates input - at least 1 package required", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packages.batchCreate({ packages: [] })
    ).rejects.toThrow();
  });

  it("validates input - max 20 packages", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const tooMany = Array.from({ length: 21 }, (_, i) => ({
      productName: `Item ${i}`,
      quantity: 1,
    }));

    await expect(
      caller.packages.batchCreate({ packages: tooMany })
    ).rejects.toThrow();
  });
});

describe("admin.dashboard", () => {
  it("requires admin role", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    await expect(caller.admin.dashboard()).rejects.toThrow();
  });

  it("allows admin access and returns stats object", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.admin.dashboard();

    // Should return an object with expected keys
    expect(result).toBeDefined();
    if (result) {
      expect(typeof result.totalUsers).toBe("number");
      expect(typeof result.totalPackages).toBe("number");
      expect(typeof result.totalShipments).toBe("number");
      expect(typeof result.pendingShipments).toBe("number");
      expect(typeof result.monthNewUsers).toBe("number");
      expect(typeof result.monthRevenue).toBe("number");
      expect(Array.isArray(result.shipmentStatusDist)).toBe(true);
      expect(Array.isArray(result.packageStatusDist)).toBe(true);
      expect(Array.isArray(result.dailyShipments)).toBe(true);
      expect(Array.isArray(result.dailyUsers)).toBe(true);
    }
  }, 15_000);
});

describe("calculator.config", () => {
  it("returns config as public procedure", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const config = await caller.calculator.config();

    expect(config).toBeDefined();
    expect(typeof config.usageCount).toBe("number");
    expect(config.rates).toBeDefined();
    expect(config.remoteAreas).toBeDefined();
    expect(config.warehouseInfo).toBeDefined();
  });
});

describe("calculator.calculateSea", () => {
  it("calculates sea freight for a single item", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "沙發",
          type: "general",
          calcMethod: "dimensions",
          length: 200,
          width: 80,
          height: 90,
          cbm: 0,
          weight: 50,
          quantity: 1,
        },
      ],
      deliveryLocationRate: 0,
    });

    expect(result.success).toBe(true);
    expect(result.calculationResult).toBeDefined();
    expect(result.calculationResult.finalTotal).toBeGreaterThan(0);
    expect(result.calculationResult.allItemsData).toHaveLength(1);
    expect(result.quoteId).toBeDefined();
  });

  it("rejects items with zero weight", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.calculator.calculateSea({
        items: [
          {
            name: "Invalid",
            type: "general",
            calcMethod: "dimensions",
            length: 100,
            width: 50,
            height: 50,
            cbm: 0,
            weight: 0,
            quantity: 1,
          },
        ],
        deliveryLocationRate: 0,
      })
    ).rejects.toThrow();
  });
});
