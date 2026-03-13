import { describe, it, expect, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(
  overrides: Partial<AuthenticatedUser> = {}
): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user-open-id-1",
    piggyId: null,
    email: "test@example.com",
    name: "Test User",
    avatar: null,
    phone: null,
    defaultAddress: null,
    defaultTaxId: null,
    defaultInvoiceTitle: null,
    permissions: null,
    isActive: true,
    loginMethod: "manus",
    role: "user",
    level: "NORMAL",
    memberNo: null,
    referralCode: null,
    referrerId: null,
    lineUserId: null,
    lineDisplayName: null,
    linePictureUrl: null,
    lineLinkedAt: null,
    notificationPrefs: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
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

describe("V41 - LINE Email Required", () => {
  describe("auth.needsEmail", () => {
    it("returns needsEmail=false for manus user with email", async () => {
      const { ctx } = createAuthContext({ loginMethod: "manus", email: "test@example.com" });
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(result).toHaveProperty("needsEmail", false);
    });

    it("returns needsEmail=true for LINE user without email", async () => {
      const { ctx } = createAuthContext({ loginMethod: "line", lineUserId: "U1234567890", email: null });
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(result).toHaveProperty("needsEmail", true);
    });

    it("returns needsEmail=false for LINE user with email already set", async () => {
      const { ctx } = createAuthContext({ loginMethod: "line", lineUserId: "U1234567890", email: "line@example.com" });
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(result).toHaveProperty("needsEmail", false);
    });

    it("needsEmail result has boolean type", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(typeof result.needsEmail).toBe("boolean");
    });
  });

  describe("auth.updateEmail", () => {
    it("rejects invalid email format", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      await expect(
        caller.auth.updateEmail({ email: "not-an-email" })
      ).rejects.toThrow();
    });

    it("rejects empty string email", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      await expect(
        caller.auth.updateEmail({ email: "" })
      ).rejects.toThrow();
    });

    it("accepts valid email format", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.updateEmail({ email: "valid@example.com" });
      expect(result).toHaveProperty("success", true);
    });

    it("requires authentication (rejects unauthenticated users)", async () => {
      const ctx: TrpcContext = {
        user: null,
        req: { protocol: "https", headers: {} } as TrpcContext["req"],
        res: { clearCookie: vi.fn(), cookie: vi.fn() } as unknown as TrpcContext["res"],
      };
      const caller = appRouter.createCaller(ctx);
      await expect(
        caller.auth.updateEmail({ email: "test@example.com" })
      ).rejects.toThrow();
    });
  });
});

describe("V41 - Customer Portal Badge Counts", () => {
  describe("notifications.badgeCounts", () => {
    it("returns badge counts with correct shape for authenticated user", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.notifications.badgeCounts();
      expect(result).toHaveProperty("notifications");
      expect(result).toHaveProperty("pendingPayment");
      expect(result).toHaveProperty("pendingReview");
      expect(result).toHaveProperty("referralRewards");
    });

    it("all badge counts are numeric", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.notifications.badgeCounts();
      expect(typeof result.notifications).toBe("number");
      expect(typeof result.pendingPayment).toBe("number");
      expect(typeof result.pendingReview).toBe("number");
      expect(typeof result.referralRewards).toBe("number");
    });

    it("all badge counts are non-negative", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.notifications.badgeCounts();
      expect(result.notifications).toBeGreaterThanOrEqual(0);
      expect(result.pendingPayment).toBeGreaterThanOrEqual(0);
      expect(result.pendingReview).toBeGreaterThanOrEqual(0);
      expect(result.referralRewards).toBeGreaterThanOrEqual(0);
    });

    it("requires authentication (rejects unauthenticated users)", async () => {
      const ctx: TrpcContext = {
        user: null,
        req: { protocol: "https", headers: {} } as TrpcContext["req"],
        res: { clearCookie: vi.fn(), cookie: vi.fn() } as unknown as TrpcContext["res"],
      };
      const caller = appRouter.createCaller(ctx);
      await expect(caller.notifications.badgeCounts()).rejects.toThrow();
    });
  });
});
