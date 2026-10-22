import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * V19/V384：批量集運操作。
 * 「刪除」已改為保留稽核紀錄的取消／退回，測試不得再期望永久刪除。
 */
const mockGetShipmentById = vi.fn();
const mockGetShipmentPackages = vi.fn();
const mockGetPaymentByShipmentId = vi.fn();
const mockUpdateShipment = vi.fn();
const mockUpdatePackage = vi.fn();
const mockGetOrCreateWallet = vi.fn();
const mockAtomicAddBalance = vi.fn();
const mockAtomicAddPoints = vi.fn();
const mockCreateTransaction = vi.fn();
const mockCreateNotification = vi.fn();
const mockCreateShipmentStatusEvent = vi.fn();
const mockCreateActivityLog = vi.fn();
const mockListAllShipments = vi.fn();
const mockExportAllShipments = vi.fn();

vi.mock("./db", () => ({
  getShipmentById: (...args: any[]) => mockGetShipmentById(...args),
  getShipmentPackages: (...args: any[]) => mockGetShipmentPackages(...args),
  getPaymentByShipmentId: (...args: any[]) => mockGetPaymentByShipmentId(...args),
  updateShipment: (...args: any[]) => mockUpdateShipment(...args),
  updatePackage: (...args: any[]) => mockUpdatePackage(...args),
  getOrCreateWallet: (...args: any[]) => mockGetOrCreateWallet(...args),
  atomicAddBalance: (...args: any[]) => mockAtomicAddBalance(...args),
  atomicAddPoints: (...args: any[]) => mockAtomicAddPoints(...args),
  createTransaction: (...args: any[]) => mockCreateTransaction(...args),
  createNotification: (...args: any[]) => mockCreateNotification(...args),
  createShipmentStatusEvent: (...args: any[]) => mockCreateShipmentStatusEvent(...args),
  createActivityLog: (...args: any[]) => mockCreateActivityLog(...args),
  listAllShipments: (...args: any[]) => mockListAllShipments(...args),
  exportAllShipments: (...args: any[]) => mockExportAllShipments(...args),
}));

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
  } as TrpcContext;
  return appRouter.createCaller(ctx);
}

const unpaidShipment = (id: number, userId = 1) => ({
  id,
  userId,
  status: "PENDING_PAYMENT",
  shipmentNo: `LH202610220${id}1`,
  totalCost: 3000,
  paymentProof: null,
  pointsUsed: "0",
  invoiceNumber: null,
});

describe("shipments.batchCancel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue({ balance: "5000" });
    mockAtomicAddPoints.mockResolvedValue({ points: "100" });
    mockCreateTransaction.mockResolvedValue(1);
    mockCreateShipmentStatusEvent.mockResolvedValue(1);
    mockCreateNotification.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 101 }, { id: 102 }]);
    mockUpdatePackage.mockResolvedValue(true);
    mockGetPaymentByShipmentId.mockResolvedValue(null);
  });

  it("cancels each safe unpaid shipment, keeps its record, and releases its packages", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce(unpaidShipment(1))
      .mockResolvedValueOnce(unpaidShipment(2));

    const result = await makeCaller(1).shipments.batchCancel({ ids: [1, 2] });

    expect(result.cancelled).toEqual([1, 2]);
    expect(result.skipped).toEqual([]);
    expect(mockUpdateShipment).toHaveBeenCalledWith(1, expect.objectContaining({ status: "CANCELLED" }));
    expect(mockUpdateShipment).toHaveBeenCalledWith(2, expect.objectContaining({ status: "CANCELLED" }));
    expect(mockUpdatePackage).toHaveBeenCalledWith(101, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
    expect(mockCreateShipmentStatusEvent).toHaveBeenCalledWith(expect.objectContaining({
      previousStatus: "PENDING_PAYMENT",
      status: "CANCELLED",
      source: "customer_batch_cancel",
    }));
  });

  it("returns an individual reason rather than deleting paid, invoiced, or shipped records", async () => {
    mockGetShipmentById
      .mockResolvedValueOnce(unpaidShipment(1))
      .mockResolvedValueOnce({ ...unpaidShipment(2), status: "AWAITING_REVIEW", paymentProof: "WALLET_PAY" })
      .mockResolvedValueOnce({ ...unpaidShipment(3), status: "SHIPPED" });

    const result = await makeCaller(1).shipments.batchCancel({ ids: [1, 2, 3] });

    expect(result.cancelled).toEqual([1]);
    expect(result.skipped).toEqual([
      expect.objectContaining({ id: 2, code: "CANCEL_BLOCKED", reason: expect.stringContaining("付款") }),
      expect.objectContaining({ id: 3, code: "CANCEL_BLOCKED", reason: expect.stringContaining("運送") }),
    ]);
  });

  it("never lets one member cancel another member's shipment", async () => {
    mockGetShipmentById.mockResolvedValueOnce(unpaidShipment(1, 999));

    const result = await makeCaller(1).shipments.batchCancel({ ids: [1] });

    expect(result.cancelled).toEqual([]);
    expect(result.skipped).toEqual([expect.objectContaining({ id: 1, code: "NOT_FOUND" })]);
  });
});

describe("admin.shipments.batchCancel and reject", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 9, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue({ balance: "5000" });
    mockAtomicAddPoints.mockResolvedValue({ points: "100" });
    mockCreateTransaction.mockResolvedValue(1);
    mockCreateNotification.mockResolvedValue(1);
    mockCreateShipmentStatusEvent.mockResolvedValue(1);
    mockCreateActivityLog.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 201 }]);
    mockUpdatePackage.mockResolvedValue(true);
    mockGetPaymentByShipmentId.mockResolvedValue(null);
  });

  it("uses a reasoned batch cancel instead of permanent deletion", async () => {
    mockGetShipmentById.mockResolvedValueOnce(unpaidShipment(1, 2));

    const result = await makeCaller(1, "admin").admin.shipments.batchCancel({
      ids: [1],
      reason: "會員重整訂單",
    });

    expect(result.cancelled).toEqual([1]);
    expect(result.skipped).toEqual([]);
    expect(mockUpdateShipment).toHaveBeenCalledWith(1, expect.objectContaining({
      status: "CANCELLED",
      adminNote: "取消原因: 會員重整訂單",
    }));
    expect(mockUpdatePackage).toHaveBeenCalledWith(201, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
    expect(mockCreateActivityLog).toHaveBeenCalledWith(expect.objectContaining({ action: "BATCH_CANCEL_SHIPMENTS" }));
  });

  it("blocks an admin return when payment proof is already under review", async () => {
    mockGetShipmentById.mockResolvedValueOnce({
      ...unpaidShipment(1, 2),
      status: "AWAITING_REVIEW",
      paymentProof: "WALLET_PAY",
    });

    await expect(makeCaller(1, "admin").admin.shipments.reject({
      id: 1,
      returnReason: "測試退回",
    })).rejects.toThrow("付款已完成或正在核款");
  });

  it("keeps the old permanent-delete endpoint blocked for audit safety", async () => {
    await expect(makeCaller(1, "admin").admin.shipments.batchDelete({ ids: [1] }))
      .rejects.toThrow("停用永久刪除");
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
        id: 1, shipmentNo: "LH20261022011", recipientName: "黃小黑", phone: "0912345678",
        shippingAddress: "台北市", idNumber: "A123456789", taxId: null, invoiceTitle: null,
        status: "SHIPPED", totalCost: 5000, totalWeight: 100, totalCbm: 2.5,
        totalCai: 10, packageCount: 3, trackingNumberTW: "TW001",
        carrierType: "專車派送", carrierId: null, loadingDate: null,
        note: null, adminNote: null, paymentMethod: "TRANSFER",
        paymentProof: null, pointsUsed: "0", pointsDiscount: "0",
        deliveryLocationName: "台北", deliveryLocationRate: 0,
        invoiceNumber: null, invoiceDate: null, userId: 1,
        createdAt: new Date("2026-03-12"),
      },
    ]);

    const result = await makeCaller(1, "admin").admin.shipments.export({});

    expect(result.base64).toBeDefined();
    expect(result.base64.length).toBeGreaterThan(0);
    expect(result.filename).toContain("集運單匯出");
    expect(result.filename).toContain(".xlsx");
    expect(result.count).toBe(1);
    expect(mockCreateActivityLog).toHaveBeenCalledWith(expect.objectContaining({ action: "EXPORT_SHIPMENTS" }));
  });

  it("exports with status and date filters", async () => {
    mockExportAllShipments.mockResolvedValue([]);

    const caller = makeCaller(1, "admin");
    await caller.admin.shipments.export({ status: "SHIPPED" });
    await caller.admin.shipments.export({ dateFrom: "2026-01-01", dateTo: "2026-03-31" });

    expect(mockExportAllShipments).toHaveBeenCalledWith(expect.objectContaining({ status: "SHIPPED" }));
    expect(mockExportAllShipments).toHaveBeenCalledWith(expect.objectContaining({
      dateFrom: expect.any(Date),
      dateTo: expect.any(Date),
    }));
  });
});
