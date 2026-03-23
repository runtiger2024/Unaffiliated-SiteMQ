/**
 * Tests for password management features:
 * - forgotPassword (rate-limited, returns success regardless of email existence)
 * - resetPassword (validates token, sets new password)
 * - changePassword (authenticated user, requires current password)
 * - admin.users.delete (admin can delete users, cannot delete self)
 * - admin.users.resetPassword (admin resets to 8888, sends email)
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

// ─── forgotPassword ───
describe("auth.forgotPassword", () => {
  it("returns success even for non-existent email (prevents enumeration)", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.forgotPassword({
      email: "nonexistent-user-xyz@example.com",
      origin: "https://example.com",
    });
    expect(result.success).toBe(true);
  });

  it("returns success for valid email format", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    // Even if user doesn't exist, should return success
    const result = await caller.auth.forgotPassword({
      email: "any-valid@email.com",
      origin: "https://example.com",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid email format", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.forgotPassword({ email: "not-an-email", origin: "https://example.com" })
    ).rejects.toThrow();
  });

  it("rejects missing origin", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.forgotPassword({ email: "test@example.com", origin: "" })
    ).rejects.toThrow();
  });
});

// ─── resetPassword ───
describe("auth.resetPassword", () => {
  it("rejects invalid/non-existent token", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.resetPassword({
        token: "invalid-token-that-does-not-exist-in-db",
        newPassword: "newpassword123",
      })
    ).rejects.toThrow();
  });

  it("rejects password shorter than 8 characters", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.resetPassword({
        token: "some-token",
        newPassword: "short",
      })
    ).rejects.toThrow();
  });

  it("rejects empty token", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.resetPassword({ token: "", newPassword: "newpassword123" })
    ).rejects.toThrow();
  });
});

// ─── changePassword ───
describe("auth.changePassword", () => {
  it("requires authentication", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.changePassword({
        currentPassword: "oldpass",
        newPassword: "newpassword123",
        confirmPassword: "newpassword123",
      })
    ).rejects.toThrow();
  });

  it("rejects mismatched new passwords", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.changePassword({
        currentPassword: "currentpass",
        newPassword: "newpassword123",
        confirmPassword: "differentpassword123",
      })
    ).rejects.toThrow("兩次輸入的新密碼不一致");
  });

  it("rejects new password shorter than 8 characters", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.auth.changePassword({
        currentPassword: "currentpass",
        newPassword: "short",
        confirmPassword: "short",
      })
    ).rejects.toThrow();
  });
});

// ─── admin.users.delete ───
describe("admin.users.delete", () => {
  it("requires admin role", async () => {
    const ctx = createUserContext(); // regular user
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.delete({ id: 999 })
    ).rejects.toThrow();
  });

  it("prevents admin from deleting their own account", async () => {
    const ctx = createAdminContext({ id: 1 });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.delete({ id: 1 }) // same as ctx.user.id
    ).rejects.toThrow("無法刪除自己的帳號");
  });

  it("returns not found for non-existent user", async () => {
    const ctx = createAdminContext({ id: 1 });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.delete({ id: 999999 }) // non-existent
    ).rejects.toThrow();
  });
});

// ─── admin.users.resetPassword ───
describe("admin.users.resetPassword", () => {
  it("requires admin role", async () => {
    const ctx = createUserContext(); // regular user
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.resetPassword({ id: 999 })
    ).rejects.toThrow();
  });

  it("returns not found for non-existent user", async () => {
    const ctx = createAdminContext({ id: 1 });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.resetPassword({ id: 999999 }) // non-existent
    ).rejects.toThrow();
  });
});
