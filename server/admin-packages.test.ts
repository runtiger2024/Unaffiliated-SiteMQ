import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock db module
vi.mock("./db", () => ({
  listAllPackages: vi.fn(),
  createPackage: vi.fn(),
  getPackageById: vi.fn(),
  updatePackage: vi.fn(),
  deletePackage: vi.fn(),
  getPackagesByIds: vi.fn(),
  createActivityLog: vi.fn(),
}));

import { appRouter } from "./routers";
import {
  listAllPackages,
  createPackage,
  getPackageById,
  updatePackage,
  deletePackage,
  getPackagesByIds,
  createActivityLog,
} from "./db";

const adminUser = { id: 1, email: "admin@test.com", name: "Admin", role: "admin" as const, openId: "admin-open-id" };

function createCaller(user = adminUser) {
  return appRouter.createCaller({ user: user as any, setCookie: vi.fn() as any, removeCookie: vi.fn() as any });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("admin.packages.list", () => {
  it("should list packages with pagination", async () => {
    const mockData = [
      { id: 1, trackingNumber: "TK001", productName: "沙發", status: "ARRIVED", userId: 2, userName: "User1", createdAt: new Date() },
    ];
    (listAllPackages as any).mockResolvedValue({ data: mockData, total: 1 });

    const caller = createCaller();
    const result = await caller.admin.packages.list({ page: 1, limit: 20 });
    expect(result.data).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(listAllPackages).toHaveBeenCalledWith({ page: 1, limit: 20, status: undefined, search: undefined });
  });

  it("should filter by status", async () => {
    (listAllPackages as any).mockResolvedValue({ data: [], total: 0 });
    const caller = createCaller();
    await caller.admin.packages.list({ page: 1, limit: 20, status: "ARRIVED" });
    expect(listAllPackages).toHaveBeenCalledWith({ page: 1, limit: 20, status: "ARRIVED", search: undefined });
  });
});

describe("admin.packages.create", () => {
  it("should create a package and log activity", async () => {
    (createPackage as any).mockResolvedValue(42);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.create({
      userId: 2,
      trackingNumber: "TK-NEW-001",
      productName: "床架",
      quantity: 1,
      status: "IN_TRANSIT",
    });

    expect(result.success).toBe(true);
    expect(result.id).toBe(42);
    expect(createPackage).toHaveBeenCalledWith(expect.objectContaining({
      userId: 2,
      trackingNumber: "TK-NEW-001",
      productName: "床架",
    }));
    expect(createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      action: "CREATE_PACKAGE",
      targetId: "42",
    }));
  });
});

describe("admin.packages.update", () => {
  it("should update a package and log activity", async () => {
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.update({
      id: 1,
      status: "ARRIVED",
      warehouseRemark: "已入庫",
    });

    expect(result.success).toBe(true);
    expect(updatePackage).toHaveBeenCalledWith(1, expect.objectContaining({
      status: "ARRIVED",
      warehouseRemark: "已入庫",
    }));
    expect(createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      action: "UPDATE_PACKAGE",
      targetId: "1",
    }));
  });

  it("should allow updating trackingNumber and productName", async () => {
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    await caller.admin.packages.update({
      id: 5,
      trackingNumber: "TK-UPDATED",
      productName: "新商品名",
    });

    expect(updatePackage).toHaveBeenCalledWith(5, expect.objectContaining({
      trackingNumber: "TK-UPDATED",
      productName: "新商品名",
    }));
  });
});

describe("admin.packages.delete", () => {
  it("should delete a package without shipment", async () => {
    (getPackageById as any).mockResolvedValue({ id: 1, trackingNumber: "TK001", status: "ARRIVED", userId: 2, shipmentId: null });
    (deletePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.delete({ id: 1 });
    expect(result.success).toBe(true);
    expect(deletePackage).toHaveBeenCalledWith(1);
  });

  it("should reject deleting a package in a shipment", async () => {
    (getPackageById as any).mockResolvedValue({ id: 2, trackingNumber: "TK002", status: "IN_SHIPMENT", userId: 2, shipmentId: 10 });

    const caller = createCaller();
    await expect(caller.admin.packages.delete({ id: 2 })).rejects.toThrow("已加入集運單的包裹請先從集運單中移除");
  });

  it("should reject deleting a non-existent package", async () => {
    (getPackageById as any).mockResolvedValue(undefined);

    const caller = createCaller();
    await expect(caller.admin.packages.delete({ id: 999 })).rejects.toThrow("包裹不存在");
  });
});

describe("admin.packages.batchUpdateStatus", () => {
  it("should batch update status for multiple packages", async () => {
    const mockPkgs = [
      { id: 1, trackingNumber: "TK001", status: "PENDING" },
      { id: 2, trackingNumber: "TK002", status: "IN_TRANSIT" },
      { id: 3, trackingNumber: "TK003", status: "PENDING" },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (updatePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.batchUpdateStatus({
      ids: [1, 2, 3],
      status: "ARRIVED",
    });

    expect(result.success).toBe(true);
    expect(result.updated).toBe(3);
    expect(updatePackage).toHaveBeenCalledTimes(3);
    expect(updatePackage).toHaveBeenCalledWith(1, { status: "ARRIVED" });
    expect(updatePackage).toHaveBeenCalledWith(2, { status: "ARRIVED" });
    expect(updatePackage).toHaveBeenCalledWith(3, { status: "ARRIVED" });
    expect(createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      action: "BATCH_UPDATE_PACKAGE_STATUS",
    }));
  });
});

describe("admin.packages.batchDelete", () => {
  it("should batch delete packages without shipments", async () => {
    const mockPkgs = [
      { id: 1, trackingNumber: "TK001", status: "ARRIVED", shipmentId: null },
      { id: 2, trackingNumber: "TK002", status: "IN_TRANSIT", shipmentId: null },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (deletePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.batchDelete({ ids: [1, 2] });

    expect(result.success).toBe(true);
    expect(result.deleted).toBe(2);
    expect(result.skipped).toBe(0);
    expect(deletePackage).toHaveBeenCalledTimes(2);
  });

  it("should skip packages that are in shipments", async () => {
    const mockPkgs = [
      { id: 1, trackingNumber: "TK001", status: "ARRIVED", shipmentId: null },
      { id: 2, trackingNumber: "TK002", status: "IN_SHIPMENT", shipmentId: 10 },
      { id: 3, trackingNumber: "TK003", status: "PENDING", shipmentId: null },
    ];
    (getPackagesByIds as any).mockResolvedValue(mockPkgs);
    (deletePackage as any).mockResolvedValue(undefined);
    (createActivityLog as any).mockResolvedValue(undefined);

    const caller = createCaller();
    const result = await caller.admin.packages.batchDelete({ ids: [1, 2, 3] });

    expect(result.success).toBe(true);
    expect(result.deleted).toBe(2);
    expect(result.skipped).toBe(1);
    expect(deletePackage).toHaveBeenCalledTimes(2);
    expect(deletePackage).toHaveBeenCalledWith(1);
    expect(deletePackage).toHaveBeenCalledWith(3);
  });
});

describe("admin access control", () => {
  it("should reject non-admin users", async () => {
    const normalUser = { id: 2, email: "user@test.com", name: "User", role: "user" as const, openId: "user-open-id" };
    const caller = createCaller(normalUser);
    await expect(caller.admin.packages.list({ page: 1, limit: 20 })).rejects.toThrow();
  });
});
