import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * V19 Tests: Batch cancel/delete shipments and admin cancel status correction.
 */

const mockGetShipmentById = vi.fn();
const mockGetShipmentPackages = vi.fn();
const mockUpdateShipment = vi.fn();
const mockUpdatePackage = vi.fn();
const mockGetOrCreateWallet = vi.fn();
const mockAtomicAddBalance = vi.fn();
const mockAtomicAddPoints = vi.fn();
const mockCreateTransaction = vi.fn();
const mockCreateNotification = vi.fn();
const mockCreateActivityLog = vi.fn();
const mockListShipmentsByUser = vi.fn();
const mockListRecipientsByUser = vi.fn();
const mockGetPackagesByIds = vi.fn();
const mockGetSettingByKey = vi.fn();
const mockGetUserById = vi.fn();
const mockGetMemberLevelByCode = vi.fn();
const mockAtomicDeductBalance = vi.fn();
const mockAtomicDeductPoints = vi.fn();
const mockCreateShipment = vi.fn();
const mockListAllShipments = vi.fn();
const mockExportAllShipments = vi.fn();
const mockDeleteShipment = vi.fn();
vi.mock("./db", () => ({
  getShipmentById: (...args: any[]) => mockGetShipmentById(...args),
  getShipmentPackages: (...args: any[]) => mockGetShipmentPackages(...args),
  updateShipment: (...args: any[]) => mockUpdateShipment(...args),
  updatePackage: (...args: any[]) => mockUpdatePackage(...args),
  getOrCreateWallet: (...args: any[]) => mockGetOrCreateWallet(...args),
  atomicAddBalance: (...args: any[]) => mockAtomicAddBalance(...args),
  atomicAddPoints: (...args: any[]) => mockAtomicAddPoints(...args),
  createTransaction: (...args: any[]) => mockCreateTransaction(...args),
  createNotification: (...args: any[]) => mockCreateNotification(...args),
  createActivityLog: (...args: any[]) => mockCreateActivityLog(...args),
  listShipmentsByUser: (...args: any[]) => mockListShipmentsByUser(...args),
  listRecipientsByUser: (...args: any[]) => mockListRecipientsByUser(...args),
  getPackagesByIds: (...args: any[]) => mockGetPackagesByIds(...args),
  getSettingByKey: (...args: any[]) => mockGetSettingByKey(...args),
  getUserById: (...args: any[]) => mockGetUserById(...args),
  getMemberLevelByCode: (...args: any[]) => mockGetMemberLevelByCode(...args),
  atomicDeductBalance: (...args: any[]) => mockAtomicDeductBalance(...args),
  atomicDeductPoints: (...args: any[]) => mockAtomicDeductPoints(...args),
  createShipment: (...args: any[]) => mockCreateShipment(...args),
  listAllShipments: (...args: any[]) => mockListAllShipments(...args),
  exportAllShipments: (...args: any[]) => mockExportAllShipments(...args),
  deleteShipment: (...args: any[]) => mockDeleteShipment(...args),
}));

vi.mock("nanoid", () => ({ nanoid: () => "ABCD" }));

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function makeCaller(userId = 1, role = "user") {
  const ctx: TrpcContext = {
    user: {
      id: userId,
      openId: "test-open-id",
      email: "test@test.com",
      name: "Test User",
      avatar: null,
      role: role as any,
    },
  };
  return appRouter.createCaller(ctx);
}

function makeAdminCaller() {
  return makeCaller(1, "admin");
}

describe("shipments.batchCancel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue(true);
    mockAtomicAddPoints.mockResolvedValue(true);
    mockCreateTransaction.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 101 }, { id: 102 }]);
    mockUpdatePackage.mockResolvedValue(true);
  });

  it("batch cancels multiple AWAITING_REVIEW shipments", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce({ id: 1, userId: 1, status: "AWAITING_REVIEW", shipmentNo: "SH001", totalCost: 2000, paymentProof: "WALLET_PAY", pointsUsed: "0" })
      .mockResolvedValueOnce({ id: 2, userId: 1, status: "PENDING_PAYMENT", shipmentNo: "SH002", totalCost: 3000, paymentProof: null, pointsUsed: "0" });

    const caller = makeCaller(1);
    const result = await caller.shipments.batchCancel({ ids: [1, 2] });

    expect(result.cancelled).toBe(2);
    expect(result.skipped).toBe(0);
    // First shipment should refund wallet (WALLET_PAY)
    expect(mockAtomicAddBalance).toHaveBeenCalledWith(1, "2000");
    // Both should release packages back to RECEIVED
    expect(mockUpdatePackage).toHaveBeenCalledWith(101, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
  });

  it("skips non-cancellable shipments (SHIPPED)", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce({ id: 1, userId: 1, status: "AWAITING_REVIEW", shipmentNo: "SH001", totalCost: 0, paymentProof: null, pointsUsed: "0" })
      .mockResolvedValueOnce({ id: 2, userId: 1, status: "SHIPPED", shipmentNo: "SH002", totalCost: 3000, paymentProof: "WALLET_PAY", pointsUsed: "0" });

    const caller = makeCaller(1);
    const result = await caller.shipments.batchCancel({ ids: [1, 2] });

    expect(result.cancelled).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it("skips shipments belonging to other users", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce({ id: 1, userId: 999, status: "AWAITING_REVIEW", shipmentNo: "SH001" });

    const caller = makeCaller(1);
    const result = await caller.shipments.batchCancel({ ids: [1] });

    expect(result.cancelled).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("refunds points when cancelling shipment with points used", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 1, status: "AWAITING_REVIEW", shipmentNo: "SH001",
      totalCost: 2000, paymentProof: "WALLET_PAY", pointsUsed: "50",
    });

    const caller = makeCaller(1);
    await caller.shipments.batchCancel({ ids: [1] });

    expect(mockAtomicAddPoints).toHaveBeenCalledWith(1, "50");
  });
});

describe("admin.shipments.batchDelete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue(true);
    mockAtomicAddPoints.mockResolvedValue(true);
    mockCreateTransaction.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 201 }]);
    mockUpdatePackage.mockResolvedValue(true);
    mockCreateActivityLog.mockResolvedValue(1);
  });

  it("deletes already cancelled shipments without refund", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 2, status: "CANCELLED", shipmentNo: "SH001",
      totalCost: 3000, paymentProof: "WALLET_PAY", pointsUsed: "0",
    });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.batchDelete({ ids: [1] });

    expect(result.deleted).toBe(1);
    // Already CANCELLED, should NOT refund again
    expect(mockAtomicAddBalance).not.toHaveBeenCalled();
    // Should NOT release packages (already released when cancelled)
    expect(mockUpdatePackage).not.toHaveBeenCalled();
  });

  it("deletes AWAITING_REVIEW shipment with refund and package release", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 2, status: "AWAITING_REVIEW", shipmentNo: "SH001",
      totalCost: 5000, paymentProof: "WALLET_PAY", pointsUsed: "30",
    });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.batchDelete({ ids: [1] });

    expect(result.deleted).toBe(1);
    expect(mockAtomicAddBalance).toHaveBeenCalledWith(1, "5000");
    expect(mockAtomicAddPoints).toHaveBeenCalledWith(1, "30");
    expect(mockUpdatePackage).toHaveBeenCalledWith(201, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
  });

  it("skips PROCESSING shipments (cannot delete)", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 2, status: "PROCESSING", shipmentNo: "SH001",
    });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.batchDelete({ ids: [1] });

    expect(result.deleted).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("skips SHIPPED shipments (cannot delete)", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 2, status: "SHIPPED", shipmentNo: "SH001",
    });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.batchDelete({ ids: [1] });

    expect(result.deleted).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("handles mixed statuses correctly", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce({ id: 1, userId: 2, status: "CANCELLED", shipmentNo: "SH001", totalCost: 0, paymentProof: null, pointsUsed: "0" })
      .mockResolvedValueOnce({ id: 2, userId: 2, status: "SHIPPED", shipmentNo: "SH002", totalCost: 3000, paymentProof: "WALLET_PAY", pointsUsed: "0" })
      .mockResolvedValueOnce({ id: 3, userId: 2, status: "RETURNED", shipmentNo: "SH003", totalCost: 0, paymentProof: null, pointsUsed: "0" });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.batchDelete({ ids: [1, 2, 3] });

    expect(result.deleted).toBe(2); // CANCELLED + RETURNED
    expect(result.skipped).toBe(1); // SHIPPED
  });

  it("logs activity after batch delete", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      id: 1, userId: 2, status: "CANCELLED", shipmentNo: "SH001", totalCost: 0, paymentProof: null, pointsUsed: "0",
    });

    const caller = makeAdminCaller();
    await caller.admin.shipments.batchDelete({ ids: [1] });

    expect(mockCreateActivityLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "BATCH_DELETE_SHIPMENTS" })
    );
  });
});

describe("admin.shipments.export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateActivityLog.mockResolvedValue(1);
  });

  it("exports shipments to Excel base64", async () => {
    mockExportAllShipments.mockResolvedValue([
      {
        id: 1, shipmentNo: "SH001", recipientName: "黃小黑", phone: "0912345678",
        shippingAddress: "台北市", idNumber: "A123456789", taxId: null, invoiceTitle: null,
        status: "SHIPPED", totalCost: 5000, totalWeight: 100, totalCbm: 2.5,
        totalCai: 10, packageCount: 3, trackingNumberTW: "TW001",
        carrierType: "專車派送", carrierId: null, loadingDate: null,
        note: null, adminNote: null, paymentMethod: "WALLET",
        paymentProof: "WALLET_PAY", pointsUsed: "0", pointsDiscount: "0",
        deliveryLocationName: "台北", deliveryLocationRate: 0,
        invoiceNumber: null, invoiceDate: null, userId: 1,
        createdAt: new Date("2026-03-12"),
      },
    ]);

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.export({});

    expect(result.base64).toBeDefined();
    expect(result.base64.length).toBeGreaterThan(0);
    expect(result.filename).toContain("集運單匯出");
    expect(result.filename).toContain(".xlsx");
    expect(result.count).toBe(1);
    expect(mockCreateActivityLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "EXPORT_SHIPMENTS" })
    );
  });

  it("exports with status filter", async () => {
    mockExportAllShipments.mockResolvedValue([]);

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.export({ status: "SHIPPED" });

    expect(result.count).toBe(0);
    expect(mockExportAllShipments).toHaveBeenCalledWith(
      expect.objectContaining({ status: "SHIPPED" })
    );
  });

  it("exports with date range filter", async () => {
    mockExportAllShipments.mockResolvedValue([]);

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.export({
      dateFrom: "2026-01-01",
      dateTo: "2026-03-31",
    });

    expect(result.count).toBe(0);
    expect(mockExportAllShipments).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFrom: expect.any(Date),
        dateTo: expect.any(Date),
      })
    );
  });
});

describe("admin.shipments.updateStatus CANCELLED releases packages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue(true);
    mockAtomicAddPoints.mockResolvedValue(true);
    mockCreateTransaction.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 301 }, { id: 302 }]);
    mockUpdatePackage.mockResolvedValue(true);
    mockCreateNotification.mockResolvedValue(true);
    mockCreateActivityLog.mockResolvedValue(1);
  });

  it("releases packages and refunds when admin sets status to CANCELLED", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 1, userId: 2, status: "PENDING", shipmentNo: "SH001",
      totalCost: 4000, paymentProof: "WALLET_PAY", pointsUsed: "20",
    });

    const caller = makeAdminCaller();
    const result = await caller.admin.shipments.updateStatus({ id: 1, status: "CANCELLED" });

    expect(result.success).toBe(true);
    // Should release packages back to RECEIVED
    expect(mockUpdatePackage).toHaveBeenCalledWith(301, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
    expect(mockUpdatePackage).toHaveBeenCalledWith(302, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
    // Should refund wallet
    expect(mockAtomicAddBalance).toHaveBeenCalledWith(1, "4000");
    // Should refund points
    expect(mockAtomicAddPoints).toHaveBeenCalledWith(1, "20");
  });

  it("does NOT release packages when admin sets status to PROCESSING", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 1, userId: 2, status: "PENDING", shipmentNo: "SH001",
      totalCost: 4000, paymentProof: "WALLET_PAY", pointsUsed: "0",
    });

    const caller = makeAdminCaller();
    await caller.admin.shipments.updateStatus({ id: 1, status: "PROCESSING" });

    // Should NOT release packages for non-CANCELLED status
    expect(mockUpdatePackage).not.toHaveBeenCalled();
    expect(mockAtomicAddBalance).not.toHaveBeenCalled();
  });
});
