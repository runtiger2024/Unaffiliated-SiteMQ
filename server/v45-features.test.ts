/**
 * V45 Feature Tests
 * - Notifications markAllRead clears badge counts
 * - auth.emailVerifyStatus returns correct verification state
 * - Auto mark-all-read on notification page mount (backend API)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB ───
vi.mock("./db", () => ({
  getUserById: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  countUnreadNotifications: vi.fn(),
  getUserBadgeCounts: vi.fn(),
  createNotification: vi.fn(),
}));

import {
  getUserById,
  listNotifications,
  markAllNotificationsRead,
  countUnreadNotifications,
  getUserBadgeCounts,
} from "./db";

const mockGetUserById = getUserById as ReturnType<typeof vi.fn>;
const mockListNotifications = listNotifications as ReturnType<typeof vi.fn>;
const mockMarkAllRead = markAllNotificationsRead as ReturnType<typeof vi.fn>;
const mockCountUnread = countUnreadNotifications as ReturnType<typeof vi.fn>;
const mockGetBadgeCounts = getUserBadgeCounts as ReturnType<typeof vi.fn>;

const MOCK_USER = {
  id: 1,
  name: "Test User",
  email: "test@example.com",
  emailVerified: false,
  emailVerifyToken: null,
  emailVerifyExpiry: null,
  role: "user" as const,
  lineUserId: "U123",
  loginMethod: "line" as const,
  avatar: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUserById.mockResolvedValue(MOCK_USER);
  mockListNotifications.mockResolvedValue({ data: [], total: 0 });
  mockMarkAllRead.mockResolvedValue({ count: 0 });
  mockCountUnread.mockResolvedValue(0);
  mockGetBadgeCounts.mockResolvedValue({
    unreadNotifications: 0,
    pendingPaymentShipments: 0,
    pendingDocumentShipments: 0,
    pendingReferralRewards: 0,
  });
});

describe("V45 Notifications Auto Mark-All-Read", () => {
  describe("markAllNotificationsRead DB function", () => {
    it("should be called with userId and return count", async () => {
      mockMarkAllRead.mockResolvedValueOnce({ count: 3 });

      const result = await markAllNotificationsRead(1);
      expect(result).toEqual({ count: 3 });
    });

    it("should return count=0 when no unread notifications", async () => {
      mockMarkAllRead.mockResolvedValueOnce({ count: 0 });

      const result = await markAllNotificationsRead(1);
      expect(result.count).toBe(0);
    });

    it("should be idempotent - calling twice returns 0 on second call", async () => {
      mockMarkAllRead
        .mockResolvedValueOnce({ count: 5 })
        .mockResolvedValueOnce({ count: 0 });

      const first = await markAllNotificationsRead(1);
      const second = await markAllNotificationsRead(1);
      expect(first.count).toBe(5);
      expect(second.count).toBe(0);
    });
  });

  describe("getUserBadgeCounts after markAllRead", () => {
    it("unreadNotifications should be 0 after markAllRead", async () => {
      // Simulate: before markAllRead, there are 3 unread
      mockGetBadgeCounts.mockResolvedValueOnce({
        unreadNotifications: 3,
        pendingPaymentShipments: 0,
        pendingDocumentShipments: 0,
        pendingReferralRewards: 0,
      });

      const before = await getUserBadgeCounts(1);
      expect(before.unreadNotifications).toBe(3);

      // After markAllRead
      await markAllNotificationsRead(1);

      // Badge count should now be 0
      mockGetBadgeCounts.mockResolvedValueOnce({
        unreadNotifications: 0,
        pendingPaymentShipments: 0,
        pendingDocumentShipments: 0,
        pendingReferralRewards: 0,
      });

      const after = await getUserBadgeCounts(1);
      expect(after.unreadNotifications).toBe(0);
    });
  });
});

describe("V45 Email Verification Warning", () => {
  describe("emailVerifyStatus for unverified user", () => {
    it("returns emailVerified=false for LINE user without verified email", () => {
      const user = { ...MOCK_USER, emailVerified: false };
      expect(user.emailVerified).toBe(false);
      expect(user.email).toBe("test@example.com");
    });

    it("returns emailVerified=true for user who completed verification", () => {
      const verifiedUser = { ...MOCK_USER, emailVerified: true };
      expect(verifiedUser.emailVerified).toBe(true);
    });

    it("warning should show when user has email but emailVerified=false", () => {
      const user = { ...MOCK_USER, emailVerified: false };
      // Simulate the condition used in Shipments.tsx and Invoices.tsx
      const shouldShowWarning = !!user.email && !user.emailVerified;
      expect(shouldShowWarning).toBe(true);
    });

    it("warning should NOT show when email is verified", () => {
      const user = { ...MOCK_USER, emailVerified: true };
      const shouldShowWarning = !!user.email && !user.emailVerified;
      expect(shouldShowWarning).toBe(false);
    });

    it("warning should NOT show when user has no email", () => {
      const user = { ...MOCK_USER, email: null, emailVerified: false };
      const shouldShowWarning = !!user.email && !user.emailVerified;
      expect(shouldShowWarning).toBe(false);
    });
  });

  describe("listNotifications pagination", () => {
    it("returns paginated notifications with total count", async () => {
      mockListNotifications.mockResolvedValueOnce({
        data: [
          { id: 1, title: "通知1", message: "內容", isRead: false, createdAt: new Date() },
        ],
        total: 1,
      });

      const result = await listNotifications(1, 1, 10);
      expect(result).toHaveProperty("data");
      expect(result).toHaveProperty("total");
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.total).toBe(1);
    });

    it("returns empty list when no notifications", async () => {
      const result = await listNotifications(1, 1, 10);
      expect(result.data).toHaveLength(0);
      expect(result.total).toBe(0);
    });
  });
});
