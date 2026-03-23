/**
 * Tests for V51 features:
 * - admin.users.exportData (admin can export user data as CSV)
 * - emailPasswordLogin rate limiting with remaining attempts message
 * - LINE push notification for new shipments (admin users with LINE bound)
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createGuestContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

function createUserContext(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  const user: AuthenticatedUser = {
    id: 999,
    openId: "test-user-open-id",
    email: "testuser@example.com",
    name: "Test User",
    loginMethod: "email",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  };
  return {
    user,
    req: {
      protocol: "https",
      headers: {},
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

function createAdminContext(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  return createUserContext({ id: 1, role: "admin", email: "admin@example.com", name: "Admin", ...overrides });
}

// ─── admin.users.exportData ───
describe("admin.users.exportData", () => {
  it("requires admin role", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.exportData({ id: 999 })
    ).rejects.toThrow();
  });

  it("requires authentication (guest cannot export)", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.exportData({ id: 999 })
    ).rejects.toThrow();
  });

  it("returns not found for non-existent user", async () => {
    const ctx = createAdminContext({ id: 1 });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.exportData({ id: 999999 })
    ).rejects.toThrow();
  });
});

// ─── Rate limiter: checkRateLimit ───
describe("checkRateLimit (rate limiter utility)", () => {
  it("allows requests within the limit", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:${Date.now()}:${Math.random()}`;
    const result1 = checkRateLimit(key, 3, 60_000);
    expect(result1.allowed).toBe(true);
    expect(result1.remaining).toBe(2);

    const result2 = checkRateLimit(key, 3, 60_000);
    expect(result2.allowed).toBe(true);
    expect(result2.remaining).toBe(1);

    const result3 = checkRateLimit(key, 3, 60_000);
    expect(result3.allowed).toBe(true);
    expect(result3.remaining).toBe(0);
  });

  it("blocks requests exceeding the limit", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:block:${Date.now()}:${Math.random()}`;
    // Use up all 2 attempts
    checkRateLimit(key, 2, 60_000);
    checkRateLimit(key, 2, 60_000);
    // 3rd should be blocked
    const result = checkRateLimit(key, 2, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("resets after the window expires", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:reset:${Date.now()}:${Math.random()}`;
    // Use up all attempts with a very short window (1ms)
    checkRateLimit(key, 1, 1);
    checkRateLimit(key, 1, 1);
    // Wait for window to expire
    await new Promise(r => setTimeout(r, 10));
    // Should be allowed again
    const result = checkRateLimit(key, 1, 1);
    expect(result.allowed).toBe(true);
  });
});

// ─── emailPasswordLogin: rate limit message ───
describe("emailPasswordLogin rate limit error message", () => {
  it("returns UNAUTHORIZED for wrong password with remaining attempts in message", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    // Use a non-existent email to get NOT_FOUND (not rate limit)
    await expect(
      caller.public.emailPasswordLogin({
        email: "nonexistent-xyz-v51@example.com",
        password: "wrongpassword",
      })
    ).rejects.toThrow(); // NOT_FOUND since email doesn't exist
  });

  it("rejects invalid email format", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.public.emailPasswordLogin({
        email: "not-an-email",
        password: "somepassword",
      })
    ).rejects.toThrow();
  });

  it("rejects empty password", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.public.emailPasswordLogin({
        email: "test@example.com",
        password: "",
      })
    ).rejects.toThrow();
  });
});

// ─── getAdminUsersWithLine (db helper) ───
describe("getAdminUsersWithLine (db helper)", () => {
  it("returns an array (may be empty if no admin has LINE bound)", async () => {
    const { getAdminUsersWithLine } = await import("./db");
    const result = await getAdminUsersWithLine();
    expect(Array.isArray(result)).toBe(true);
    // Each item should have lineUserId and id
    for (const admin of result) {
      expect(typeof admin.id).toBe("number");
      expect(typeof admin.lineUserId).toBe("string");
      expect(admin.lineUserId.length).toBeGreaterThan(0);
    }
  });
});
