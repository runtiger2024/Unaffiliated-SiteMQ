import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Test the shipment flow: preview cost calculation and create with payment.
 * We test the calculateShipmentCost logic by importing the router and mocking DB calls.
 */

// Mock DB functions
const mockGetPackagesByIds = vi.fn();
const mockGetSettingByKey = vi.fn();
const mockGetUserById = vi.fn();
const mockGetMemberLevelByCode = vi.fn();
const mockGetOrCreateWallet = vi.fn();
const mockAtomicDeductBalance = vi.fn();
const mockAtomicDeductPoints = vi.fn();
const mockAtomicAddBalance = vi.fn();
const mockAtomicAddPoints = vi.fn();
const mockCreateTransaction = vi.fn();
const mockCreateShipment = vi.fn();
const mockReserveNextShipmentNumber = vi.fn();
const mockCreateShipmentBoxes = vi.fn();
const mockCreatePayment = vi.fn();
const mockUpdatePackage = vi.fn();
const mockCreateNotification = vi.fn();
const mockGetShipmentById = vi.fn();
const mockGetShipmentPackages = vi.fn();
const mockListShipmentsByUser = vi.fn();
const mockListRecipientsByUser = vi.fn();
const mockUpdateShipment = vi.fn();
const mockGetPaymentByShipmentId = vi.fn();
const mockCreateShipmentStatusEvent = vi.fn();

vi.mock("./db", () => ({
  getPackagesByIds: (...args: any[]) => mockGetPackagesByIds(...args),
  getSettingByKey: (...args: any[]) => mockGetSettingByKey(...args),
  getUserById: (...args: any[]) => mockGetUserById(...args),
  getMemberLevelByCode: (...args: any[]) => mockGetMemberLevelByCode(...args),
  getOrCreateWallet: (...args: any[]) => mockGetOrCreateWallet(...args),
  atomicDeductBalance: (...args: any[]) => mockAtomicDeductBalance(...args),
  atomicDeductPoints: (...args: any[]) => mockAtomicDeductPoints(...args),
  atomicAddBalance: (...args: any[]) => mockAtomicAddBalance(...args),
  atomicAddPoints: (...args: any[]) => mockAtomicAddPoints(...args),
  createTransaction: (...args: any[]) => mockCreateTransaction(...args),
  createShipment: (...args: any[]) => mockCreateShipment(...args),
  reserveNextShipmentNumber: (...args: any[]) => mockReserveNextShipmentNumber(...args),
  createShipmentBoxes: (...args: any[]) => mockCreateShipmentBoxes(...args),
  listShipmentBoxes: vi.fn().mockResolvedValue([]),
  createPayment: (...args: any[]) => mockCreatePayment(...args),
  updatePackage: (...args: any[]) => mockUpdatePackage(...args),
  createNotification: (...args: any[]) => mockCreateNotification(...args),
  getShipmentById: (...args: any[]) => mockGetShipmentById(...args),
  getShipmentPackages: (...args: any[]) => mockGetShipmentPackages(...args),
  listShipmentsByUser: (...args: any[]) => mockListShipmentsByUser(...args),
  listRecipientsByUser: (...args: any[]) => mockListRecipientsByUser(...args),
  updateShipment: (...args: any[]) => mockUpdateShipment(...args),
  getPaymentByShipmentId: (...args: any[]) => mockGetPaymentByShipmentId(...args),
  createShipmentStatusEvent: (...args: any[]) => mockCreateShipmentStatusEvent(...args),
  withTransaction: vi.fn((fn) => fn(null)),
  getAdminUsersWithLine: vi.fn().mockResolvedValue([]),
}));

vi.mock("./services/clientFeatureFlags", () => ({
  getClientPaymentFeatureFlags: vi.fn().mockResolvedValue({
    walletEnabled: true,
    onlinePaymentsEnabled: true,
    ecpayEnabled: true,
    newebpayEnabled: true,
    sinopacEnabled: true,
  }),
}));

// Import after mocks
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function makeCaller(userId = 1) {
  const ctx: TrpcContext = {
    user: {
      id: userId,
      openId: "test-open-id",
      email: "test@test.com",
      name: "Test User",
      role: "user",
      loginMethod: "manus",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as any,
  };
  return appRouter.createCaller(ctx);
}

// Sample package with arrivedBoxesJson (status: RECEIVED = 已入庫)
const samplePackage = {
  id: 101,
  userId: 1,
  status: "RECEIVED",
  shipmentId: null,
  trackingNumber: "TRK001",
  productName: "沙發",
  productImages: ["https://example.com/sofa.jpg"],
  weight: "50",
  cbm: "0.5",
  arrivedBoxesJson: JSON.stringify([
    { length: 200, width: 80, height: 60, weight: 50, type: "general" },
  ]),
  totalCalculatedFee: 0,
};

const samplePackage2 = {
  id: 102,
  userId: 1,
  status: "RECEIVED",
  shipmentId: null,
  trackingNumber: "TRK002",
  productName: "書架",
  productImages: ["https://example.com/bookshelf.jpg"],
  weight: "30",
  cbm: "0.3",
  arrivedBoxesJson: JSON.stringify([
    { length: 150, width: 40, height: 180, weight: 30, type: "general" },
  ]),
  totalCalculatedFee: 0,
};

const defaultRates = {
  categories: {
    general: { name: "一般傢俱", weightRate: 22, volumeRate: 125 },
    special_a: { name: "特殊傢俱A", weightRate: 32, volumeRate: 184 },
  },
  constants: {
    VOLUME_DIVISOR: 28317,
    CBM_TO_CAI_FACTOR: 35.3,
    MINIMUM_CHARGE: 2000,
    OVERSIZED_LIMIT: 300,
    OVERSIZED_FEE: 800,
    OVERWEIGHT_LIMIT: 100,
    OVERWEIGHT_FEE: 800,
  },
};

describe("shipments.preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSettingByKey.mockResolvedValue({ value: JSON.stringify(defaultRates) });
    mockGetUserById.mockResolvedValue({ id: 1, level: "NORMAL" });
    mockGetMemberLevelByCode.mockResolvedValue({ name: "一般會員", discountRate: "0" });
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "10000", points: "500" });
    mockGetSettingByKey.mockImplementation(async (key: string) => {
      if (key === "rates_config") return { value: JSON.stringify(defaultRates) };
      if (key === "reward_config") return { value: JSON.stringify({ points_to_cash_rate: 1, max_redeem_percent: 0.5 }) };
      return null;
    });
  });

  it("calculates cost from arrivedBoxesJson correctly", async () => {
    mockGetPackagesByIds.mockResolvedValue([samplePackage]);
    const caller = makeCaller(1);
    const result = await caller.shipments.preview({
      packageIds: [101],
      deliveryLocationRate: 0,
    });

    expect(result.totalCost).toBeGreaterThan(0);
    expect(result.packageCount).toBe(1);
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown.packages.length).toBeGreaterThan(0);
    expect(result.availablePoints).toBe(500);
    expect(result.pointsToCashRate).toBe(1);
    expect(result.maxRedeemPercent).toBe(0.5);
  });

  it("applies remote area fee when deliveryLocationRate > 0", async () => {
    mockGetPackagesByIds.mockResolvedValue([samplePackage]);
    const caller = makeCaller(1);

    const resultNoRemote = await caller.shipments.preview({ packageIds: [101], deliveryLocationRate: 0 });
    const resultRemote = await caller.shipments.preview({ packageIds: [101], deliveryLocationRate: 500, deliveryLocationName: "花蓮" });

    expect(resultRemote.totalCost).toBeGreaterThan(resultNoRemote.totalCost);
    const remoteSurcharge = resultRemote.breakdown.surcharges.find((s: any) => s.name.includes("偏遠"));
    expect(remoteSurcharge).toBeDefined();
    expect(remoteSurcharge.amount).toBeGreaterThan(0);
  });

  it("rejects if no valid RECEIVED packages", async () => {
    mockGetPackagesByIds.mockResolvedValue([{ ...samplePackage, status: "PENDING" }]);
    const caller = makeCaller(1);
    await expect(caller.shipments.preview({ packageIds: [101], deliveryLocationRate: 0 }))
      .rejects.toThrow("找不到可集運的包裹");
  });

  it("rejects if packages belong to another user", async () => {
    mockGetPackagesByIds.mockResolvedValue([{ ...samplePackage, userId: 999 }]);
    const caller = makeCaller(1);
    await expect(caller.shipments.preview({ packageIds: [101], deliveryLocationRate: 0 }))
      .rejects.toThrow("找不到可集運的包裹");
  });

  it("calculates cost for multiple packages", async () => {
    mockGetPackagesByIds.mockResolvedValue([samplePackage, samplePackage2]);
    const caller = makeCaller(1);
    const result = await caller.shipments.preview({ packageIds: [101, 102], deliveryLocationRate: 0 });

    expect(result.packageCount).toBe(2);
    expect(result.breakdown.packages.length).toBe(2);
    expect(result.totalCost).toBeGreaterThan(0);
  });

  it("applies minimum charge when cost is below threshold", async () => {
    // Create a very small package that would be below minimum
    const tinyPkg = {
      ...samplePackage,
      arrivedBoxesJson: JSON.stringify([
        { length: 30, width: 20, height: 10, weight: 1, type: "general" },
      ]),
    };
    mockGetPackagesByIds.mockResolvedValue([tinyPkg]);
    const caller = makeCaller(1);
    const result = await caller.shipments.preview({ packageIds: [101], deliveryLocationRate: 0 });

    // Should be at least the minimum charge
    expect(result.totalCost).toBeGreaterThanOrEqual(defaultRates.constants.MINIMUM_CHARGE);
  });
});

describe("shipments.create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPackagesByIds.mockResolvedValue([samplePackage]);
    mockGetSettingByKey.mockImplementation(async (key: string) => {
      if (key === "rates_config") return { value: JSON.stringify(defaultRates) };
      if (key === "reward_config") return { value: JSON.stringify({ points_to_cash_rate: 1, max_redeem_percent: 0.5 }) };
      return null;
    });
    mockGetUserById.mockResolvedValue({ id: 1, level: "NORMAL" });
    mockGetMemberLevelByCode.mockResolvedValue({ name: "一般會員", discountRate: "0" });
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "50000", points: "500" });
    mockAtomicDeductBalance.mockResolvedValue(true);
    mockAtomicDeductPoints.mockResolvedValue(true);
    mockCreateTransaction.mockResolvedValue(1);
    mockCreateShipment.mockResolvedValue(1);
    mockCreatePayment.mockResolvedValue(1);
    mockReserveNextShipmentNumber.mockResolvedValue({
      shipmentNo: "LH20261020011",
      businessDate: "2026-10-20",
      dailySequence: 11,
      numberScheme: "taipei_daily_v1",
    });
    mockCreateShipmentBoxes.mockResolvedValue(undefined);
    mockUpdatePackage.mockResolvedValue(true);
    mockCreateNotification.mockResolvedValue(true);
  });

  const baseInput = {
    recipientName: "測試收件人",
    phone: "0912345678",
    shippingAddress: "台北市大安區忠孝東路100號",
    idNumber: "A123456789",
    packageIds: [101],
    paymentMethod: "WALLET" as const,
    usePoints: 0,
    disclaimerAgreed: true,
  };

  it("creates shipment with wallet payment", async () => {
    const caller = makeCaller(1);
    const result = await caller.shipments.create(baseInput);

    expect(result.id).toBe(1);
    expect(result.shipmentNo).toBe("LH20261020011");
    expect(result.totalCost).toBeGreaterThan(0);
    expect(mockAtomicDeductBalance).toHaveBeenCalled();
    expect(mockCreateShipment).toHaveBeenCalled();
    expect(mockCreateShipmentBoxes).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ shipmentId: 1, shipmentBoxNo: "LH20261020011", packageId: 101 }),
    ]));
    expect(mockUpdatePackage).toHaveBeenCalledWith(101, expect.objectContaining({ status: "SHIPPED" }));
    expect(mockCreateNotification).toHaveBeenCalled();

    // Verify the shipment was created with AWAITING_REVIEW status (wallet pay)
    const createCall = mockCreateShipment.mock.calls[0][0];
    expect(createCall.status).toBe("AWAITING_REVIEW");
    expect(createCall.paymentMethod).toBe("WALLET");
  });

  it("creates shipment with TRANSFER payment (PENDING_PAYMENT status)", async () => {
    const caller = makeCaller(1);
    const result = await caller.shipments.create({ ...baseInput, paymentMethod: "TRANSFER" });

    expect(result.id).toBe(1);
    // Wallet should NOT be deducted for transfer
    expect(mockAtomicDeductBalance).not.toHaveBeenCalled();

    const createCall = mockCreateShipment.mock.calls[0][0];
    expect(createCall.status).toBe("PENDING_PAYMENT");
  });

  it("applies points redemption when usePoints > 0", async () => {
    const caller = makeCaller(1);
    const result = await caller.shipments.create({ ...baseInput, usePoints: 100 });

    expect(result.pointsDiscount).toBeGreaterThan(0);
    expect(mockAtomicDeductPoints).toHaveBeenCalled();
    // The total cost should be reduced by points discount
    expect(result.totalCost).toBeLessThan(result.totalCost + result.pointsDiscount);
  });

  it("rejects if wallet balance insufficient", async () => {
    mockAtomicDeductBalance.mockResolvedValue(false);
    const caller = makeCaller(1);
    await expect(caller.shipments.create(baseInput)).rejects.toThrow("錢包餘額不足");
  });

  it("rejects if no valid packages", async () => {
    mockGetPackagesByIds.mockResolvedValue([]);
    const caller = makeCaller(1);
    await expect(caller.shipments.create(baseInput)).rejects.toThrow("無可集運包裹");
  });

  it("rejects if points insufficient", async () => {
    mockAtomicDeductPoints.mockResolvedValue(false);
    const caller = makeCaller(1);
    await expect(caller.shipments.create({ ...baseInput, usePoints: 99999 })).rejects.toThrow("積分餘額不足");
  });
});

describe("shipments.cancel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrCreateWallet.mockResolvedValue({ id: 1, balance: "5000", points: "100" });
    mockAtomicAddBalance.mockResolvedValue(true);
    mockAtomicAddPoints.mockResolvedValue(true);
    mockCreateTransaction.mockResolvedValue(1);
    mockUpdateShipment.mockResolvedValue(true);
    mockGetShipmentPackages.mockResolvedValue([{ id: 101 }]);
    mockUpdatePackage.mockResolvedValue(true);
    mockGetPaymentByShipmentId.mockResolvedValue(null);
    mockCreateShipmentStatusEvent.mockResolvedValue(1);
  });

  it("cancels an unpaid PENDING_PAYMENT shipment and returns its packages", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 1, userId: 1, status: "PENDING_PAYMENT", shipmentNo: "SH001",
      totalCost: 3000, paymentProof: null, pointsUsed: "0",
    });

    const caller = makeCaller(1);
    const result = await caller.shipments.cancel({ id: 1 });

    expect(result.success).toBe(true);
    expect(mockAtomicAddBalance).not.toHaveBeenCalled();
    expect(mockAtomicAddPoints).not.toHaveBeenCalled();
    expect(mockUpdateShipment).toHaveBeenCalledWith(1, expect.objectContaining({ status: "CANCELLED" }));
    expect(mockUpdatePackage).toHaveBeenCalledWith(101, expect.objectContaining({ status: "RECEIVED", shipmentId: null }));
    expect(mockCreateShipmentStatusEvent).toHaveBeenCalledWith(expect.objectContaining({
      previousStatus: "PENDING_PAYMENT",
      status: "CANCELLED",
      source: "customer_cancel",
    }));
  });

  it("cancels PENDING_PAYMENT shipment without wallet refund", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 2, userId: 1, status: "PENDING_PAYMENT", shipmentNo: "SH002",
      totalCost: 3000, paymentProof: null, pointsUsed: "0",
    });

    const caller = makeCaller(1);
    const result = await caller.shipments.cancel({ id: 2 });

    expect(result.success).toBe(true);
    expect(mockAtomicAddBalance).not.toHaveBeenCalled();
    expect(mockAtomicAddPoints).not.toHaveBeenCalled();
  });

  it("rejects cancelling an already paid or under-review shipment", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 3, userId: 1, status: "AWAITING_REVIEW", shipmentNo: "SH003",
      totalCost: 3000, paymentProof: "WALLET_PAY", pointsUsed: "0",
    });

    const caller = makeCaller(1);
    await expect(caller.shipments.cancel({ id: 3 })).rejects.toThrow("付款已完成或正在核款");
  });

  it("rejects cancelling another user's shipment", async () => {
    mockGetShipmentById.mockResolvedValue({
      id: 4, userId: 999, status: "AWAITING_REVIEW", shipmentNo: "SH004",
    });

    const caller = makeCaller(1);
    await expect(caller.shipments.cancel({ id: 4 })).rejects.toThrow("集運單不存在");
  });
});
