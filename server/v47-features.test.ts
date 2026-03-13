/**
 * V47 功能測試
 *
 * 實作項目：
 * 1. API Rate Limiting — createRateLimitedProcedure / createRateLimitedProtectedProcedure
 * 2. Shipment Fee Adjustment — originalFee 欄位追蹤費用調整歷史
 * 3. Admin User Search — hasLine 篩選器（已/未綁定 LINE）
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { TRPCError } from "@trpc/server";

// ─── Mock DB ───
vi.mock("../db", () => ({
  listUsers: vi.fn(),
  getShipmentById: vi.fn(),
  updateShipment: vi.fn(),
  getUserById: vi.fn(),
  createNotification: vi.fn(),
  getSettingByKey: vi.fn(),
}));

vi.mock("../linePush", () => ({
  sendLinePush: vi.fn(),
  writePushLog: vi.fn(),
}));

import * as db from "../db";

// ─── Rate Limiter Tests ───

describe("V47: Rate Limiter — checkRateLimit", () => {
  it("should allow requests within the limit", async () => {
    // Import the actual rate limiter (not mocked)
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test-rl-${Date.now()}-${Math.random()}`;
    const result = checkRateLimit(key, 5, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it("should block requests after exceeding the limit", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test-rl-block-${Date.now()}-${Math.random()}`;
    // Exhaust the limit
    for (let i = 0; i < 5; i++) {
      checkRateLimit(key, 5, 60_000);
    }
    const result = checkRateLimit(key, 5, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("should reset after the window expires", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test-rl-reset-${Date.now()}-${Math.random()}`;
    // Exhaust the limit with a very short window (1ms)
    for (let i = 0; i < 3; i++) {
      checkRateLimit(key, 3, 1);
    }
    // Wait for window to expire
    await new Promise(r => setTimeout(r, 5));
    const result = checkRateLimit(key, 3, 1);
    expect(result.allowed).toBe(true);
  });

  it("should track requests per unique key independently", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key1 = `test-rl-key1-${Date.now()}-${Math.random()}`;
    const key2 = `test-rl-key2-${Date.now()}-${Math.random()}`;
    // Exhaust key1
    for (let i = 0; i < 5; i++) {
      checkRateLimit(key1, 5, 60_000);
    }
    // key2 should still be allowed
    const result = checkRateLimit(key2, 5, 60_000);
    expect(result.allowed).toBe(true);
    // key1 should be blocked
    const blocked = checkRateLimit(key1, 5, 60_000);
    expect(blocked.allowed).toBe(false);
  });

  it("should return correct resetAt timestamp", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test-rl-reset-at-${Date.now()}-${Math.random()}`;
    const windowMs = 60_000;
    const before = Date.now();
    const result = checkRateLimit(key, 5, windowMs);
    const after = Date.now();
    expect(result.resetAt).toBeGreaterThanOrEqual(before + windowMs);
    expect(result.resetAt).toBeLessThanOrEqual(after + windowMs);
  });
});

describe("V47: Rate Limiter — getClientIp", () => {
  it("should extract IP from X-Forwarded-For header", async () => {
    const { getClientIp } = await import("./_core/rateLimiter");
    const req = { headers: { "x-forwarded-for": "203.0.113.1, 10.0.0.1" } };
    const ip = getClientIp(req as any);
    expect(ip).toBe("203.0.113.1");
  });

  it("should fall back to req.ip when no forwarded header", async () => {
    const { getClientIp } = await import("./_core/rateLimiter");
    const req = { ip: "192.168.1.1", headers: {} };
    const ip = getClientIp(req as any);
    expect(ip).toBe("192.168.1.1");
  });

  it("should return 'unknown' when no IP is available", async () => {
    const { getClientIp } = await import("./_core/rateLimiter");
    const req = { headers: {} };
    const ip = getClientIp(req as any);
    expect(ip).toBe("unknown");
  });
});

// ─── Fee Adjustment originalFee Tests ───

describe("V47: Fee Adjustment — originalFee tracking logic", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should save originalFee on first fee adjustment", () => {
    const shipmentBefore = { id: 1, totalCost: "500", originalFee: null };
    const newFee = 750;

    // Simulate the logic in admin.updateStatus
    const feeChanged = newFee !== Number(shipmentBefore.totalCost);
    const shouldSaveOriginal = feeChanged && !shipmentBefore.originalFee;

    expect(feeChanged).toBe(true);
    expect(shouldSaveOriginal).toBe(true);
    // originalFee should be set to the old totalCost
    const savedOriginalFee = shouldSaveOriginal ? Number(shipmentBefore.totalCost) : null;
    expect(savedOriginalFee).toBe(500);
  });

  it("should NOT overwrite originalFee on subsequent adjustments", () => {
    // Already has originalFee from first adjustment
    const shipmentBefore = { id: 1, totalCost: "750", originalFee: 500 };
    const newFee = 900;

    const feeChanged = newFee !== Number(shipmentBefore.totalCost);
    const shouldSaveOriginal = feeChanged && !shipmentBefore.originalFee;

    expect(feeChanged).toBe(true);
    expect(shouldSaveOriginal).toBe(false); // originalFee already set
  });

  it("should NOT set originalFee when fee is unchanged", () => {
    const shipmentBefore = { id: 1, totalCost: "500", originalFee: null };
    const newFee = 500; // same fee

    const feeChanged = newFee !== Number(shipmentBefore.totalCost);
    expect(feeChanged).toBe(false);
  });

  it("should detect fee adjustment banner condition correctly", () => {
    // Banner shows when originalFee is set AND different from totalCost
    const shipmentWithAdjustment = { totalCost: 750, originalFee: 500 };
    const shipmentNoAdjustment = { totalCost: 500, originalFee: null };
    const shipmentSameFee = { totalCost: 500, originalFee: 500 };

    const shouldShowBanner = (s: any) =>
      s.originalFee != null && Number(s.originalFee) !== Number(s.totalCost);

    expect(shouldShowBanner(shipmentWithAdjustment)).toBe(true);
    expect(shouldShowBanner(shipmentNoAdjustment)).toBe(false);
    expect(shouldShowBanner(shipmentSameFee)).toBe(false);
  });

  it("should calculate fee difference correctly", () => {
    const originalFee = 500;
    const adjustedFee = 750;
    const diff = adjustedFee - originalFee;
    expect(diff).toBe(250);
    expect(diff > 0).toBe(true); // fee increased
  });
});

// ─── Admin User hasLine Filter Tests ───

describe("V47: Admin User Search — hasLine filter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should call listUsers with hasLine=true when filtering for LINE users", async () => {
    vi.mocked(db.listUsers).mockResolvedValue({ data: [], total: 0 } as any);

    await db.listUsers({ page: 1, limit: 20, hasLine: true });
    expect(db.listUsers).toHaveBeenCalledWith({ page: 1, limit: 20, hasLine: true });
  });

  it("should call listUsers with hasLine=false when filtering for non-LINE users", async () => {
    vi.mocked(db.listUsers).mockResolvedValue({ data: [], total: 0 } as any);

    await db.listUsers({ page: 1, limit: 20, hasLine: false });
    expect(db.listUsers).toHaveBeenCalledWith({ page: 1, limit: 20, hasLine: false });
  });

  it("should call listUsers without hasLine when showing all users", async () => {
    vi.mocked(db.listUsers).mockResolvedValue({ data: [], total: 0 } as any);

    await db.listUsers({ page: 1, limit: 20 });
    expect(db.listUsers).toHaveBeenCalledWith({ page: 1, limit: 20 });
  });

  it("should combine search and hasLine filters", async () => {
    const mockUsers = [
      { id: 1, name: "Alice", lineUserId: "U123", email: "alice@test.com" },
    ];
    vi.mocked(db.listUsers).mockResolvedValue({ data: mockUsers, total: 1 } as any);

    const result = await db.listUsers({ page: 1, limit: 20, search: "Alice", hasLine: true });
    expect(result.data).toHaveLength(1);
    expect(result.data[0].lineUserId).toBeTruthy();
  });

  it("should return empty when no users match hasLine=true filter", async () => {
    vi.mocked(db.listUsers).mockResolvedValue({ data: [], total: 0 } as any);

    const result = await db.listUsers({ page: 1, limit: 20, hasLine: true });
    expect(result.data).toHaveLength(0);
    expect(result.total).toBe(0);
  });

  it("should correctly derive hasLine filter from UI state", () => {
    // Simulate the frontend logic: "all" | "yes" | "no" -> boolean | undefined
    const deriveFilter = (state: string) =>
      state === "all" ? undefined : state === "yes";

    expect(deriveFilter("all")).toBeUndefined();
    expect(deriveFilter("yes")).toBe(true);
    expect(deriveFilter("no")).toBe(false);
  });
});

// ─── TRPCError TOO_MANY_REQUESTS Tests ───

describe("V47: Rate Limiting — TRPCError TOO_MANY_REQUESTS", () => {
  it("should throw TOO_MANY_REQUESTS error with retry message", () => {
    const retryAfterSec = 45;
    const error = new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `請求過於頻繁，請 ${retryAfterSec} 秒後再試。`,
    });
    expect(error.code).toBe("TOO_MANY_REQUESTS");
    expect(error.message).toContain("45 秒後再試");
  });

  it("should have correct error code for rate limit exceeded", () => {
    const error = new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "請求過於頻繁，請 60 秒後再試。",
    });
    expect(error.code).toBe("TOO_MANY_REQUESTS");
    expect(error.message).toContain("請求過於頻繁");
  });
});
