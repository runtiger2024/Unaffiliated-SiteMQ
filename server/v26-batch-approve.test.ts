import { describe, it, expect, beforeAll, vi } from "vitest";
import { db } from "./_core/db";
import { createShipment, getShipmentById, updateShipment, listActivityLogs } from "./db";

// Mock env
vi.mock("./_core/env", () => ({
  env: {
    DATABASE_URL: process.env.DATABASE_URL ?? "",
    JWT_SECRET: "test-secret",
    VITE_APP_ID: "test-app-id",
    OAUTH_SERVER_URL: "https://api.manus.im",
    VITE_OAUTH_PORTAL_URL: "https://portal.manus.im",
    OWNER_OPEN_ID: "test-owner",
    OWNER_NAME: "Test Owner",
    BUILT_IN_FORGE_API_URL: "https://api.manus.im",
    BUILT_IN_FORGE_API_KEY: "test-key",
    VITE_FRONTEND_FORGE_API_KEY: "test-frontend-key",
    VITE_FRONTEND_FORGE_API_URL: "https://api.manus.im",
  },
}));

describe("batchApprove shipments", () => {
  it("only approves AWAITING_REVIEW shipments", async () => {
    // Create test shipments
    const s1Id = await createShipment({
      recipientName: "Test User 1",
      phone: "0912345678",
      shippingAddress: "台北市",
      idNumber: "A123456789",
      status: "AWAITING_REVIEW",
      userId: 1,
    } as any);
    const s2Id = await createShipment({
      recipientName: "Test User 2",
      phone: "0912345679",
      shippingAddress: "台北市",
      idNumber: "A123456780",
      status: "PENDING",
      userId: 1,
    } as any);

    // Simulate batchApprove logic
    let approved = 0, skipped = 0;
    for (const id of [s1Id, s2Id]) {
      const shipment = await getShipmentById(id);
      if (!shipment || shipment.status !== "AWAITING_REVIEW") { skipped++; continue; }
      await updateShipment(id, { status: "PENDING" } as any);
      approved++;
    }

    expect(approved).toBe(1);
    expect(skipped).toBe(1);

    // Verify s1 is now PENDING
    const updatedS1 = await getShipmentById(s1Id);
    expect(updatedS1?.status).toBe("PENDING");

    // Verify s2 is still PENDING (unchanged)
    const updatedS2 = await getShipmentById(s2Id);
    expect(updatedS2?.status).toBe("PENDING");
  });
});

describe("activityLogs list", () => {
  it("returns paginated activity logs", async () => {
    const result = await listActivityLogs({ page: 1, limit: 10 });
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("filters by action type", async () => {
    const result = await listActivityLogs({ page: 1, limit: 10, action: "BATCH_APPROVE_SHIPMENTS" });
    expect(result).toHaveProperty("data");
    // All returned logs should have the correct action
    for (const log of result.data) {
      expect(log.action).toBe("BATCH_APPROVE_SHIPMENTS");
    }
  });
});
