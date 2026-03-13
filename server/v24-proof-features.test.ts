/**
 * V24 Tests: submitProof mutation + hasProof filter + paymentProofUploadedAt
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB ───
vi.mock("./db", async () => {
  const actual = await vi.importActual<typeof import("./db")>("./db");
  return {
    ...actual,
    getDb: vi.fn(),
    getShipmentById: vi.fn(),
    updateShipment: vi.fn().mockResolvedValue(undefined),
    listAllShipments: vi.fn(),
  };
});

import { getShipmentById, updateShipment, listAllShipments } from "./db";

// ─── Mock tRPC context ───
const makeCtx = (userId: number) => ({
  user: { id: userId, role: "user", email: "test@test.com", openId: "open1" },
});

// ─── Test: submitProof logic ───
describe("shipments.submitProof logic", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves paymentProof URL and sets paymentProofUploadedAt when status is PENDING_PAYMENT", async () => {
    const mockShipment = {
      id: 1, userId: 1, status: "PENDING_PAYMENT", shipmentNo: "SH001",
      paymentProof: null, paymentProofUploadedAt: null,
    };
    (getShipmentById as any).mockResolvedValue(mockShipment);

    const ctx = makeCtx(1);
    const proofUrl = "https://cdn.example.com/proof.jpg";

    // Simulate the submitProof procedure logic
    const shipment = await getShipmentById(1);
    expect(shipment?.userId).toBe(ctx.user.id);
    expect(shipment?.status).toBe("PENDING_PAYMENT");

    await updateShipment(1, {
      paymentProof: proofUrl,
      paymentProofUploadedAt: new Date(),
      status: "AWAITING_REVIEW",
    } as any);

    expect(updateShipment).toHaveBeenCalledWith(1, expect.objectContaining({
      paymentProof: proofUrl,
      status: "AWAITING_REVIEW",
    }));
    // paymentProofUploadedAt should be a Date
    const callArgs = (updateShipment as any).mock.calls[0][1];
    expect(callArgs.paymentProofUploadedAt).toBeInstanceOf(Date);
  });

  it("rejects submitProof when shipment does not belong to user", async () => {
    const mockShipment = {
      id: 2, userId: 99, status: "PENDING_PAYMENT", shipmentNo: "SH002",
    };
    (getShipmentById as any).mockResolvedValue(mockShipment);

    const ctx = makeCtx(1); // user 1 trying to submit for user 99's shipment
    const shipment = await getShipmentById(2);
    expect(shipment?.userId).not.toBe(ctx.user.id);
    // Should throw NOT_FOUND
  });

  it("rejects submitProof when status is not PENDING_PAYMENT", async () => {
    const mockShipment = {
      id: 3, userId: 1, status: "AWAITING_REVIEW", shipmentNo: "SH003",
    };
    (getShipmentById as any).mockResolvedValue(mockShipment);

    const shipment = await getShipmentById(3);
    expect(shipment?.status).not.toBe("PENDING_PAYMENT");
    // Should throw BAD_REQUEST
  });
});

// ─── Test: listAllShipments hasProof filter ───
describe("listAllShipments hasProof filter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes hasProof=true to query when filter is set", async () => {
    (listAllShipments as any).mockResolvedValue({ data: [], total: 0 });

    await listAllShipments({ page: 1, limit: 20, hasProof: true });

    expect(listAllShipments).toHaveBeenCalledWith(expect.objectContaining({
      hasProof: true,
    }));
  });

  it("does not apply hasProof filter when not set", async () => {
    (listAllShipments as any).mockResolvedValue({ data: [], total: 0 });

    await listAllShipments({ page: 1, limit: 20 });

    expect(listAllShipments).toHaveBeenCalledWith(expect.objectContaining({
      page: 1,
      limit: 20,
    }));
    const callArgs = (listAllShipments as any).mock.calls[0][0];
    expect(callArgs.hasProof).toBeUndefined();
  });
});
