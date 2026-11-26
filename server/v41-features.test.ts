import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { users } from "../drizzle/schema";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Synthetic DB boundary ONLY. Real routers, validation, auth middleware,
// effectiveInvoiceEmail and rate limiting are never mocked. No DB/provider I/O.
// V414 reads a fresh persisted projection, including invoiceEmail; context alone
// no longer supplies it. Legacy updateEmail remains its identity-verification API,
// not the current App's delivery-only auth.updateEmailDirect API.
const fixtures = vi.hoisted(() => ({
  user: null as Record<string, any> | null,
  otherUser: { id: 2, email: "occupied@example.com" },
  notificationRows: [
    { id: 41, userId: 1, isRead: false, memberHiddenAt: null },
    { id: 42, userId: 1, isRead: true, memberHiddenAt: null },
    { id: 43, userId: 1, isRead: false, memberHiddenAt: new Date(0) },
    { id: 44, userId: 2, isRead: false, memberHiddenAt: null },
  ],
  shipmentRows: [
    { id: 51, userId: 1, status: "PENDING_PAYMENT", paymentProof: null },
    { id: 52, userId: 1, status: "AWAITING_REVIEW", paymentProof: "synthetic-bank-proof" },
    { id: 53, userId: 1, status: "AWAITING_REVIEW", paymentProof: null },
    { id: 54, userId: 1, status: "AWAITING_REVIEW", paymentProof: "WALLET_PAY" },
    { id: 55, userId: 2, status: "PENDING_PAYMENT", paymentProof: null },
    { id: 56, userId: 2, status: "AWAITING_REVIEW", paymentProof: "synthetic-other-proof" },
  ],
  // No new ordinary recommendation points, eligibility, cash or withdrawal.
  // Only a pre-existing reminder row is represented; no creation/claim route runs.
  rewardRows: [
    { id: 61, referrerId: 1, status: "pending" },
    { id: 62, referrerId: 1, status: "claimed" },
    { id: 63, referrerId: 2, status: "pending" },
  ],
  getDb: vi.fn(),
  getUserById: vi.fn(),
  updateUserProfile: vi.fn(),
  getUserBadgeCounts: vi.fn(),
}));

vi.mock("./db", async importOriginal => ({
  ...await importOriginal<typeof import("./db")>(),
  // Explicit DB-helper mocks; no services or financial/security routers mocked.
  getDb: fixtures.getDb,
  getUserById: fixtures.getUserById,
  updateUserProfile: fixtures.updateUserProfile,
  getUserBadgeCounts: fixtures.getUserBadgeCounts,
}));

beforeEach(() => {
  vi.clearAllMocks();
  fixtures.user = null;
  fixtures.getUserById.mockImplementation(async (id: number) => {
    if (id !== 1) throw new Error("V41_SYNTHETIC_USER_SCOPE");
    return fixtures.user;
  });
  fixtures.updateUserProfile.mockImplementation(async (id: number, patch: Record<string, any>) => {
    if (id !== 1 || !fixtures.user) throw new Error("V41_SYNTHETIC_WRITE_SCOPE");
    expect(Object.keys(patch).sort()).toEqual(["email", "emailVerified", "emailVerifyExpiry", "emailVerifyToken"]);
    Object.assign(fixtures.user, patch);
  });
  fixtures.getDb.mockResolvedValue({
    select: (projection: unknown) => {
      expect(projection).toEqual({ id: users.id });
      return { from: (table: unknown) => {
        expect(table).toBe(users);
        return { where: (condition: any) => {
          const query = new PgDialect().sqlToQuery(condition);
          expect(query.sql).toBe('"users"."email" = $1');
          if (!["valid@example.com", "occupied@example.com"].includes(query.params[0] as string)) {
            throw new Error("V41_SYNTHETIC_QUERY_SCOPE");
          }
          return { limit: async (limit: number) => {
            expect(limit).toBe(1);
            return query.params[0] === fixtures.otherUser.email ? [{ id: fixtures.otherUser.id }] : [];
          } };
        } };
      } };
    },
  });
  fixtures.getUserBadgeCounts.mockImplementation(async (id: number) => {
    if (id !== 1) throw new Error("V41_SYNTHETIC_BADGE_SCOPE");
    return {
      notifications: fixtures.notificationRows.filter(row => row.userId === id && !row.isRead && row.memberHiddenAt === null).length,
      pendingPayment: fixtures.shipmentRows.filter(row => row.userId === id && row.status === "PENDING_PAYMENT").length,
      pendingReview: fixtures.shipmentRows.filter(row => row.userId === id && row.status === "AWAITING_REVIEW" && row.paymentProof !== null && row.paymentProof !== "WALLET_PAY").length,
      referralRewards: fixtures.rewardRows.filter(row => row.referrerId === id && row.status === "pending").length,
    };
  });
  // Fixed public test bytes, not a generated secret or production credential.
  vi.spyOn(crypto, "randomBytes").mockReturnValue(Buffer.alloc(32, 0x41) as any);
});

afterEach(() => vi.restoreAllMocks());

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(
  overrides: Partial<AuthenticatedUser> = {}
): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user-open-id-1",
    piggyId: null,
    email: "test@example.com",
    invoiceEmail: null,
    emailVerified: false,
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
  fixtures.user = { ...user };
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
      expect(fixtures.getUserById).toHaveBeenCalledWith(1);
    });

    it("returns needsEmail=true for LINE user without email", async () => {
      const { ctx } = createAuthContext({ loginMethod: "line", lineUserId: "U1234567890", email: null });
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(result).toHaveProperty("needsEmail", true);
      // Persisted invoice destination satisfies delivery only, never LINE identity.
      fixtures.user!.invoiceEmail = "invoice@example.com";
      expect(await caller.auth.needsEmail()).toEqual({ needsEmail: false });
      expect(fixtures.user!.lineUserId).toBe("U1234567890");
      expect(fixtures.user!.email).toBeNull();
      expect(fixtures.user!.emailVerified).toBe(false);
    });

    it("returns needsEmail=false for LINE user with email already set", async () => {
      const { ctx } = createAuthContext({ loginMethod: "line", lineUserId: "U1234567890", email: "line@example.com" });
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(result).toHaveProperty("needsEmail", false);
      expect(fixtures.updateUserProfile).not.toHaveBeenCalled();
    });

    it("needsEmail result has boolean type", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.needsEmail();
      expect(typeof result.needsEmail).toBe("boolean");
      // Required existing safety branch: fresh projection cannot be another owner.
      fixtures.user = { ...fixtures.user, id: 2 };
      await expect(caller.auth.needsEmail()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認會員資料" });
      fixtures.user = null;
      await expect(caller.auth.needsEmail()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "暫時無法確認會員資料" });
    });
  });

  describe("auth.updateEmail", () => {
    it("rejects invalid email format", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      await expect(
        caller.auth.updateEmail({ email: "not-an-email" })
      ).rejects.toThrow();
      expect(fixtures.getDb).not.toHaveBeenCalled();
      expect(fixtures.updateUserProfile).not.toHaveBeenCalled();
    });

    it("rejects empty string email", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      await expect(
        caller.auth.updateEmail({ email: "" })
      ).rejects.toThrow();
      expect(fixtures.getDb).not.toHaveBeenCalled();
      expect(fixtures.updateUserProfile).not.toHaveBeenCalled();
    });

    it("accepts valid email format", async () => {
      const { ctx } = createAuthContext();
      const caller = appRouter.createCaller(ctx);
      const result = await caller.auth.updateEmail({ email: "valid@example.com" });
      expect(result).toHaveProperty("success", true);
      expect(result).toHaveProperty("emailVerified", false);
      expect(fixtures.updateUserProfile).toHaveBeenCalledTimes(1);
      expect(fixtures.updateUserProfile).toHaveBeenCalledWith(1, {
        email: "valid@example.com", emailVerified: false,
        emailVerifyToken: "41".repeat(32), emailVerifyExpiry: expect.any(Date),
      });
      expect(fixtures.user!.lineUserId).toBeNull();
      expect(fixtures.user!.invoiceEmail).toBeNull();
      // Same original case, additional negative branch: valid occupied email is
      // rejected by real uniqueness protection, with no second write or token.
      await expect(caller.auth.updateEmail({ email: "occupied@example.com" })).rejects.toMatchObject({ code: "CONFLICT", message: "此 Email 已被其他帳號使用" });
      expect(fixtures.updateUserProfile).toHaveBeenCalledTimes(1);
      expect(crypto.randomBytes).toHaveBeenCalledTimes(1);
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
      expect(fixtures.getDb).not.toHaveBeenCalled();
      expect(fixtures.updateUserProfile).not.toHaveBeenCalled();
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
      expect(fixtures.getUserBadgeCounts).toHaveBeenCalledTimes(1);
      expect(fixtures.getUserBadgeCounts).toHaveBeenCalledWith(1);
      expect(result).toEqual({ notifications: 1, pendingPayment: 1, pendingReview: 1, referralRewards: 1 });
      // The DB boundary is mocked, so also pin real DB-helper safety predicates.
      // This is source-contract evidence, not a claim of live SQL execution.
      const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
      const badgeHelper = source.split("export async function getUserBadgeCounts(userId: number) {")[1].split("// ─── User Deletion")[0];
      for (const guard of [
        "visibleNotification(userId)", "eq(notifications.isRead, false)",
        "eq(shipments.userId, userId)", 'eq(shipments.status, "PENDING_PAYMENT")',
        'eq(shipments.status, "AWAITING_REVIEW")', "isNotNull(shipments.paymentProof)",
        'ne(shipments.paymentProof, "WALLET_PAY")', "eq(referralRewards.referrerId, userId)",
        'eq(referralRewards.status, "pending")',
      ]) expect(badgeHelper).toContain(guard);
      const visibilitySource = readFileSync(new URL("./services/v402Notifications.ts", import.meta.url), "utf8");
      expect(visibilitySource).toContain("export const visibleNotification = (userId: number) => and(eq(notifications.userId, userId), isNull(notifications.memberHiddenAt));");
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
      expect(fixtures.getUserBadgeCounts).not.toHaveBeenCalled();
    });
  });
});
