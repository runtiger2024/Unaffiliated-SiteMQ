import { describe, it, expect, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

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

function createUserContext(userId = 2): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `user-${userId}`,
      email: `user${userId}@example.com`,
      name: `User ${userId}`,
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

describe("Atomic wallet operations (db layer)", () => {
  it("atomicAddBalance is exported and callable", async () => {
    const { atomicAddBalance } = await import("./db");
    expect(typeof atomicAddBalance).toBe("function");
  });

  it("atomicDeductBalance is exported and callable", async () => {
    const { atomicDeductBalance } = await import("./db");
    expect(typeof atomicDeductBalance).toBe("function");
  });

  it("atomicAddPoints is exported and callable", async () => {
    const { atomicAddPoints } = await import("./db");
    expect(typeof atomicAddPoints).toBe("function");
  });

  it("updateWalletBalance (deprecated) is still exported for backward compat", async () => {
    const { updateWalletBalance } = await import("./db");
    expect(typeof updateWalletBalance).toBe("function");
  });
});

describe("Transaction approval (idempotency & atomic deduction)", () => {
  it("approve rejects non-existent transaction", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.transactions.approve({ id: 999999 })
    ).rejects.toThrow("交易記錄不存在");
  });

  it("reject rejects non-existent transaction", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.transactions.reject({ id: 999999, reason: "test" })
    ).rejects.toThrow("交易記錄不存在");
  });

  it("getTransactionById is exported and callable", async () => {
    const { getTransactionById } = await import("./db");
    expect(typeof getTransactionById).toBe("function");
  });
});

describe("Bank transfer approval (idempotency)", () => {
  it("approve rejects non-existent bank transfer", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.bankTransfers.approve({ id: 999999 })
    ).rejects.toThrow();
  });

  it("reject rejects non-existent bank transfer", async () => {
    const ctx = createAdminContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.bankTransfers.reject({ id: 999999, reason: "test" })
    ).rejects.toThrow();
  });
});

describe("Wallet router", () => {
  it("user can view their wallet", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    const wallet = await caller.wallet.my();
    expect(wallet).toHaveProperty("id");
    expect(wallet).toHaveProperty("balance");
    expect(wallet).toHaveProperty("points");
  });

  it("user can list transactions", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.wallet.transactions({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
  });

  it("deposit requires positive amount", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.wallet.deposit({ amount: "0", paymentMethod: "BANK_TRANSFER" })
    ).rejects.toThrow();
  });

  it("deposit requires positive amount (negative)", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.wallet.deposit({ amount: "-100", paymentMethod: "BANK_TRANSFER" })
    ).rejects.toThrow();
  });

  it("withdraw requires positive amount", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.wallet.withdraw({ amount: "0", bankInfo: "Test Bank" })
    ).rejects.toThrow();
  });

  it("withdraw is disabled (feature removed)", async () => {
    const ctx = createUserContext();
    const caller = appRouter.createCaller(ctx);
    // Withdraw is now disabled - should return FORBIDDEN error
    await expect(
      caller.wallet.withdraw({ amount: "99999999", bankInfo: "Test Bank" })
    ).rejects.toThrow("錢包餘額僅限消費使用，不支援提款功能");
  });
});
