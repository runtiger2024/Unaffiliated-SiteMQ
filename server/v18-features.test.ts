import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock db module
vi.mock("./db", () => ({
  searchUnclaimedPackages: vi.fn(),
  claimPackage: vi.fn(),
  getPackageById: vi.fn(),
  updatePackage: vi.fn(),
  createPackage: vi.fn(),
  listAllPackages: vi.fn(),
  createActivityLog: vi.fn(),
  createNotification: vi.fn(),
  listPackageBoxes: vi.fn(),
  createPackageBox: vi.fn(),
  updatePackageBox: vi.fn(),
  deletePackageBox: vi.fn(),
  getPackageBoxesSummary: vi.fn(),
  getPackagesByIds: vi.fn(),
  getSettingByKey: vi.fn(),
  getUserById: vi.fn(),
  getMemberLevelByCode: vi.fn(),
  getOrCreateWallet: vi.fn(),
  listShipmentsByUser: vi.fn(),
  getShipmentById: vi.fn(),
  getShipmentPackages: vi.fn(),
  createShipment: vi.fn(),
  atomicDeductBalance: vi.fn(),
  atomicDeductPoints: vi.fn(),
  createTransaction: vi.fn(),
  listRecipients: vi.fn(),
  searchUsers: vi.fn(),
  withTransaction: vi.fn(),
  getAdminUsersWithLine: vi.fn(),
}));

import { appRouter } from "./routers";
import {
  searchUnclaimedPackages,
  claimPackage,
  getPackageById,
  updatePackage,
  createPackage,
  createActivityLog,
  createNotification,
  listPackageBoxes,
  createPackageBox,
  updatePackageBox,
  deletePackageBox,
  getPackageBoxesSummary,
  getPackagesByIds,
  getSettingByKey,
  getUserById,
  getMemberLevelByCode,
  getOrCreateWallet,
  createShipment,
  atomicDeductBalance,
  createTransaction,
} from "./db";

const normalUser = { id: 10, email: "user@test.com", name: "TestUser", role: "user" as const, openId: "user-open-id" };
const adminUser = { id: 1, email: "admin@test.com", name: "Admin", role: "admin" as const, openId: "admin-open-id" };

function createCaller(user = normalUser) {
  return appRouter.createCaller({ user: user as any, setCookie: vi.fn() as any, removeCookie: vi.fn() as any });
}

import { withTransaction, getAdminUsersWithLine } from "./db";
beforeEach(() => {
  vi.clearAllMocks();
  // withTransaction mock: execute callback directly (no real DB transaction)
  (withTransaction as any).mockImplementation(async (fn: any) => fn(null));
  (getAdminUsersWithLine as any).mockResolvedValue([]);
});

// ─── 1. Unclaimed Package Claim Feature ───
describe("packages.searchUnclaimed", () => {
  it("should search unclaimed packages by tracking number", async () => {
    const mockUnclaimed = [
      { id: 100, trackingNumber: "TK999", productName: "無主沙發", status: "RECEIVED", userId: null, createdAt: new Date() },
    ];
    (searchUnclaimedPackages as any).mockResolvedValue(mockUnclaimed);

    const caller = createCaller();
    const result = await caller.packages.searchUnclaimed({ trackingNumber: "TK999" });
    expect(result).toHaveLength(1);
    expect(result[0].trackingNumber).toBe("TK999");
    expect(searchUnclaimedPackages).toHaveBeenCalledWith("TK999");
  });

  it("should return empty array when no matches", async () => {
    (searchUnclaimedPackages as any).mockResolvedValue([]);

    const caller = createCaller();
    const result = await caller.packages.searchUnclaimed({ trackingNumber: "NONEXIST" });
    expect(result).toHaveLength(0);
  });
});

describe("packages.claim", () => {
  it("should claim an unclaimed package", async () => {
    (getPackageById as any).mockResolvedValue({ id: 100, trackingNumber: "TK999", userId: 0, status: "RECEIVED" });
    (claimPackage as any).mockResolvedValue(true);

    const caller = createCaller();
    const result = await caller.packages.claim({ packageId: 100 });
    expect(result.success).toBe(true);
    expect(claimPackage).toHaveBeenCalledWith(100, 10);
  });

  it("should fail when package is already claimed", async () => {
    (getPackageById as any).mockResolvedValue({ id: 100, trackingNumber: "TK999", userId: 5, status: "RECEIVED" });

    const caller = createCaller();
    await expect(caller.packages.claim({ packageId: 100 })).rejects.toThrow("此包裹已被認領");
  });

  it("should fail when package does not exist", async () => {
    (getPackageById as any).mockResolvedValue(null);

    const caller = createCaller();
    await expect(caller.packages.claim({ packageId: 999 })).rejects.toThrow("包裹不存在");
  });
});

// ─── 2. Pricing Category (Box Type) ───
describe("packageBoxes.create with type", () => {
  it("should create a box with pricing category type", async () => {
    (createPackageBox as any).mockResolvedValue(1);
    (getPackageBoxesSummary as any).mockResolvedValue({ totalBoxes: 1, totalWeight: 10, totalCbm: 0.5 });
    (listPackageBoxes as any).mockResolvedValue([
      { id: 1, packageId: 50, boxNumber: 1, length: 100, width: 50, height: 50, weight: 10, cbm: 0.25, type: "special_a", remark: null },
    ]);
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller(adminUser);
    const result = await caller.packageBoxes.create({
      packageId: 50,
      boxNumber: 1,
      length: 100,
      width: 50,
      height: 50,
      weight: 10,
      type: "special_a",
    });
    expect(result.id).toBe(1);
    expect(createPackageBox).toHaveBeenCalledWith(
      expect.objectContaining({ type: "special_a" })
    );
  });

  it("should default type to general when not specified", async () => {
    (createPackageBox as any).mockResolvedValue(2);
    (getPackageBoxesSummary as any).mockResolvedValue({ totalBoxes: 1, totalWeight: 5, totalCbm: 0.1 });
    (listPackageBoxes as any).mockResolvedValue([
      { id: 2, packageId: 51, boxNumber: 1, length: 50, width: 30, height: 30, weight: 5, cbm: 0.045, type: "general", remark: null },
    ]);
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller(adminUser);
    const result = await caller.packageBoxes.create({
      packageId: 51,
      boxNumber: 1,
      length: 50,
      width: 30,
      height: 30,
      weight: 5,
    });
    expect(result.id).toBe(2);
    expect(createPackageBox).toHaveBeenCalledWith(
      expect.objectContaining({ type: "general" })
    );
  });
});

describe("packageBoxes.update with type", () => {
  it("should update box type", async () => {
    (updatePackageBox as any).mockResolvedValue(undefined);
    (getPackageBoxesSummary as any).mockResolvedValue({ totalBoxes: 1, totalWeight: 10, totalCbm: 0.25 });
    (listPackageBoxes as any).mockResolvedValue([
      { id: 1, packageId: 50, boxNumber: 1, length: 100, width: 50, height: 50, weight: 10, cbm: 0.25, type: "special_b", remark: null },
    ]);
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller(adminUser);
    const result = await caller.packageBoxes.update({
      id: 1,
      packageId: 50,
      type: "special_b",
    });
    expect(result.success).toBe(true);
    expect(updatePackageBox).toHaveBeenCalledWith(1, expect.objectContaining({ type: "special_b" }));
  });
});

// ─── 3. Admin Package Update with userId (for unclaimed assignment) ───
describe("admin.packages.update with userId", () => {
  it("should allow admin to assign userId to unclaimed package", async () => {
    (getPackageById as any).mockResolvedValue({ id: 100, trackingNumber: "TK999", status: "RECEIVED", userId: null });
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller(adminUser);
    const result = await caller.admin.packages.update({
      id: 100,
      userId: 10,
    });
    expect(result.success).toBe(true);
    expect(updatePackage).toHaveBeenCalledWith(100, expect.objectContaining({ userId: 10 }));
  });
});

// ─── 4. Shipment Preview with Package IDs ───
describe("shipments.preview", () => {
  it("should calculate shipment cost for selected packages", async () => {
    const mockPkgs = [
      {
        id: 1, userId: 10, status: "RECEIVED", shipmentId: null,
        productImages: ["https://example.com/item-1.jpg"],
        arrivedBoxesJson: [{ boxNumber: 1, length: 100, width: 50, height: 50, weight: 20, cbm: 0.25, type: "general" }],
      },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (getSettingByKey as any).mockResolvedValue({ value: JSON.stringify({
      general: { weightRate: 22, volumeRate: 125 },
      special_a: { weightRate: 32, volumeRate: 184 },
      overweightThreshold: 70,
      overweightSurcharge: 500,
      oversizedThreshold: 230,
      oversizedSurcharge: 500,
      minimumCharge: 0,
    })});
    (getUserById as any).mockResolvedValue({ id: 10, level: "NORMAL" });
    (getMemberLevelByCode as any).mockResolvedValue({ name: "一般會員", discountRate: "0" });
    (getOrCreateWallet as any).mockResolvedValue({ id: 1, balance: "1000", points: "50" });

    const caller = createCaller();
    const result = await caller.shipments.preview({
      packageIds: [1],
      deliveryLocationRate: 0,
    });
    expect(result.totalCost).toBeGreaterThan(0);
    expect(result.packageCount).toBe(1);
    expect(result.availablePoints).toBe(50);
  });

  it("should reject when no valid packages found", async () => {
    (getPackagesByIds as any).mockResolvedValue([
      { id: 1, userId: 99, status: "RECEIVED", shipmentId: null }, // wrong user
    ]);

    const caller = createCaller();
    await expect(
      caller.shipments.preview({ packageIds: [1], deliveryLocationRate: 0 })
    ).rejects.toThrow("找不到可集運的包裹");
  });
});

// ─── 5. Shipment Create Flow ───
describe("shipments.create", () => {
  it("should create shipment with wallet payment", async () => {
    const mockPkgs = [
      {
        id: 1, userId: 10, status: "RECEIVED", shipmentId: null,
        productImages: ["https://example.com/item-1.jpg"],
        arrivedBoxesJson: [{ boxNumber: 1, length: 100, width: 50, height: 50, weight: 20, cbm: 0.25, type: "general" }],
      },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (getSettingByKey as any).mockResolvedValue({ value: JSON.stringify({
      general: { weightRate: 22, volumeRate: 125 },
      special_a: { weightRate: 32, volumeRate: 184 },
      overweightThreshold: 70,
      overweightSurcharge: 500,
      oversizedThreshold: 230,
      oversizedSurcharge: 500,
      minimumCharge: 0,
    })});
    (getUserById as any).mockResolvedValue({ id: 10, level: "NORMAL" });
    (getMemberLevelByCode as any).mockResolvedValue({ name: "一般會員", discountRate: "0" });
    (getOrCreateWallet as any).mockResolvedValue({ id: 1, balance: "5000", points: "0" });
    (atomicDeductBalance as any).mockResolvedValue(true);
    (createTransaction as any).mockResolvedValue(1);
    (createShipment as any).mockResolvedValue(100);
    (updatePackage as any).mockResolvedValue(undefined);
    (createNotification as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.shipments.create({
      recipientName: "測試收件人",
      phone: "0912345678",
      shippingAddress: "台北市信義區",
      idNumber: "A123456789",
      packageIds: [1],
      paymentMethod: "WALLET",
      usePoints: 0,
      disclaimerAgreed: true,
    });
    expect(result.id).toBe(100);
    expect(result.shipmentNo).toBeTruthy();
    expect(atomicDeductBalance).toHaveBeenCalled();
    expect(updatePackage).toHaveBeenCalledWith(1, expect.objectContaining({ status: "SHIPPED" }));
  });

  it("should create shipment with transfer payment", async () => {
    const mockPkgs = [
      {
        id: 2, userId: 10, status: "RECEIVED", shipmentId: null,
        productImages: ["https://example.com/item-2.jpg"],
        arrivedBoxesJson: [{ boxNumber: 1, length: 80, width: 40, height: 40, weight: 15, cbm: 0.128, type: "general" }],
      },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (getSettingByKey as any).mockResolvedValue({ value: JSON.stringify({
      general: { weightRate: 22, volumeRate: 125 },
      special_a: { weightRate: 32, volumeRate: 184 },
      overweightThreshold: 70,
      overweightSurcharge: 500,
      oversizedThreshold: 230,
      oversizedSurcharge: 500,
      minimumCharge: 0,
    })});
    (getUserById as any).mockResolvedValue({ id: 10, level: "NORMAL" });
    (getMemberLevelByCode as any).mockResolvedValue({ name: "一般會員", discountRate: "0" });
    (getOrCreateWallet as any).mockResolvedValue({ id: 1, balance: "0", points: "0" });
    (createShipment as any).mockResolvedValue(101);
    (updatePackage as any).mockResolvedValue(undefined);
    (createNotification as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.shipments.create({
      recipientName: "測試收件人",
      phone: "0912345678",
      shippingAddress: "台北市信義區",
      idNumber: "A123456789",
      packageIds: [2],
      paymentMethod: "TRANSFER",
      usePoints: 0,
      disclaimerAgreed: true,
    });
    expect(result.id).toBe(101);
    expect(atomicDeductBalance).not.toHaveBeenCalled();
  });
});

// ─── 6. SyncPackageTotals includes type in arrivedBoxesJson ───
describe("packageBoxes sync includes type", () => {
  it("should include type in arrivedBoxesJson when syncing", async () => {
    (createPackageBox as any).mockResolvedValue(3);
    (getPackageBoxesSummary as any).mockResolvedValue({ totalBoxes: 2, totalWeight: 30, totalCbm: 0.5 });
    (listPackageBoxes as any).mockResolvedValue([
      { id: 1, packageId: 60, boxNumber: 1, length: 100, width: 50, height: 50, weight: 15, cbm: 0.25, type: "general", remark: null },
      { id: 3, packageId: 60, boxNumber: 2, length: 80, width: 40, height: 40, weight: 15, cbm: 0.128, type: "special_c", remark: null },
    ]);
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller(adminUser);
    await caller.packageBoxes.create({
      packageId: 60,
      boxNumber: 2,
      length: 80,
      width: 40,
      height: 40,
      weight: 15,
      type: "special_c",
    });

    // Verify that updatePackage was called with arrivedBoxesJson containing type
    expect(updatePackage).toHaveBeenCalledWith(
      60,
      expect.objectContaining({
        arrivedBoxesJson: expect.arrayContaining([
          expect.objectContaining({ type: "general" }),
          expect.objectContaining({ type: "special_c" }),
        ]),
      })
    );
  });
});
