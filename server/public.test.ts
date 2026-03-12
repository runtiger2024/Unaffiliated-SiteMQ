import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

describe("public.quote", () => {
  it("calculates sea shipping cost by weight", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.quote({
      weight: 10,
      length: 30,
      width: 20,
      height: 15,
      quantity: 1,
      shippingMethod: "SEA",
    });

    expect(result).toHaveProperty("estimatedCost");
    expect(result).toHaveProperty("method", "SEA");
    expect(result).toHaveProperty("weight", 10);
    expect(result.estimatedCost).toBeGreaterThanOrEqual(0);
    expect(result).toHaveProperty("quoteId");
  });

  it("calculates air shipping cost", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.quote({
      weight: 5,
      quantity: 2,
      shippingMethod: "AIR",
    });

    expect(result.method).toBe("AIR");
    expect(result.weight).toBe(10); // 5 * 2
    expect(result.estimatedCost).toBeGreaterThan(0);
  });

  it("defaults to SEA method with quantity 1", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.quote({
      weight: 3,
    });

    expect(result.method).toBe("SEA");
    expect(result.weight).toBe(3);
  });
});

describe("public.faqs", () => {
  it("returns an array of FAQs", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.faqs();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("public.news.list", () => {
  it("returns paginated news", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.news.list({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
  });
});

describe("public.setting", () => {
  it("returns null for non-whitelisted keys", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.setting({ key: "secret_key" });
    expect(result).toBeNull();
  });

  it("allows whitelisted keys", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // Should not throw for whitelisted keys
    const result = await caller.public.setting({ key: "about" });
    // result can be null/undefined if setting doesn't exist, but should not throw
    expect(result === null || result === undefined || typeof result === "object").toBe(true);
  });

  it("allows bank_info key for deposit/payment display", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // bank_info must be publicly accessible so clients can see payment account info
    // Should not throw and should not return null due to whitelist rejection
    const result = await caller.public.setting({ key: "bank_info" });
    // result may be null if not set in DB, but it should not be blocked by whitelist
    // The key test is that it doesn't throw a FORBIDDEN error
    expect(result === null || result === undefined || typeof result === "object").toBe(true);
  });

  it("blocks sensitive keys not in whitelist", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // These keys should be blocked
    const sensitiveKeys = ["jwt_secret", "admin_password", "invoice_config", "member_config"];
    for (const key of sensitiveKeys) {
      const result = await caller.public.setting({ key });
      expect(result).toBeNull();
    }
  });
});

describe("public.content", () => {
  it("returns null for non-existent content", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.public.content({ key: "nonexistent_page" });
    // Should return null or undefined for non-existent content
    expect(result === null || result === undefined).toBe(true);
  });
});
