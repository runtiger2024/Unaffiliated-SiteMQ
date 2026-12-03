import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { packages, packageBoxes, users, adminRoleAssignments, warehouses, systemSettings, wallets, activityLogs, shipments, shipmentBoxes, shipmentStatusEvents, payments } from "../drizzle/schema";

// Only the persistence seam is synthetic. All routers, permission/source guards,
// claim queue, rates, address resolution, receipts and financial services stay real.
vi.mock("./db", () => ({
  getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn(),
  searchUnclaimedPackages: vi.fn(), claimPackage: vi.fn(), getPackageById: vi.fn(),
  updatePackage: vi.fn(), createPackage: vi.fn(), listAllPackages: vi.fn(),
  createActivityLog: vi.fn(), createNotification: vi.fn(), listPackageBoxes: vi.fn(),
  createPackageBox: vi.fn(), updatePackageBox: vi.fn(), deletePackageBox: vi.fn(),
  getPackageBoxesSummary: vi.fn(), getPackagesByIds: vi.fn(), getSettingByKey: vi.fn(),
  getUserById: vi.fn(), getMemberLevelByCode: vi.fn(), getOrCreateWallet: vi.fn(),
  listShipmentsByUser: vi.fn(), getShipmentById: vi.fn(), getShipmentPackages: vi.fn(),
  createShipment: vi.fn(), atomicDeductBalance: vi.fn(), atomicDeductPoints: vi.fn(),
  createTransaction: vi.fn(), listRecipients: vi.fn(), searchUsers: vi.fn(),
  getAdminUsersWithLine: vi.fn(), reserveNextShipmentNumber: vi.fn(),
}));
import { appRouter } from "./routers";
import { getDb, withTransaction, getUserPermissions, searchUnclaimedPackages, claimPackage, getPackageById, updatePackage, createActivityLog, createNotification, getPackagesByIds, getSettingByKey, getUserById, getMemberLevelByCode, getOrCreateWallet, atomicDeductBalance, atomicDeductPoints, createTransaction, getAdminUsersWithLine, reserveNextShipmentNumber } from "./db";

const normalUser = { id: 10, email: "user@test.com", name: "TestUser", role: "user" as const, openId: "user-open-id" };
const adminUser = { id: 1, email: "admin@test.com", name: "Admin", role: "admin" as const, openId: "admin-open-id" };
const at = new Date("2026-11-26T08:00:00Z");
function createCaller(user = normalUser) {
  return appRouter.createCaller({ user: user as any, setCookie: vi.fn() as any, removeCookie: vi.fn() as any });
}
function parcel(id: number, extra: Record<string, unknown> = {}) {
  return { id, trackingNumber: `TK${id}`, userId: 10, status: "RECEIVED", warehouseId: null, shipmentId: null,
    sourceOrderId: null, sourceOrderItemId: null, claimInfoRevision: 0, claimReviewStatus: null,
    updatedAt: at, createdAt: at, productImages: [`https://example.com/item-${id}.jpg`], ...extra };
}
function pricedLegacyParcel(id: number) {
  // These original type tests represent priced legacy intake, not active claims.
  // claimReviewStatus was already null; the missing billingCategory made the
  // current evidence kernel correctly treat the incomplete fixture as pending.
  return parcel(id, { billingCategory: "general", claimReviewStatus: null,
    claimProof: null, claimRequestedAt: null, claimInfoSubmittedAt: null,
    claimInfoReviewedAt: null, claimReviewedBy: null, claimPublicRejectReason: null });
}
const rates = {
  // Original v18 synthetic rates and thresholds are carried into the real current DTO.
  categories: { general: { name: "一般傢俱", weightRate: 22, volumeRate: 125, pricingMode: "sea_furniture" }, special_a: { name: "特殊傢俱A", weightRate: 32, volumeRate: 184, pricingMode: "sea_furniture" } },
  constants: { OVERWEIGHT_LIMIT: 70, OVERWEIGHT_FEE: 500, OVERSIZED_TIERS: [{ threshold: 230, fee: 500 }], MINIMUM_CHARGE: 0 },
  seaExpress: { enabled: false },
};
// Explicit maintenance OFF. The one legacy wallet positive branch changes only its
// in-memory feature fixture to literal true; it never enables a real cash wallet.
const maintenance = { walletEnabled: false, pointsEnabled: false, transferEnabled: false, onlinePaymentsEnabled: false,
  ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false, ecpayFeeRate: 0.03, newebpayFeeRate: 0.02, sinopacFeeRate: 0.02 };
const dialect = new PgDialect();
type Row = Record<string, any>;
type Write = { table: string; values: Row | Row[]; sql: string; params: unknown[] };
let rows: Map<string, Row[]>;
let writes: Write[];
let nextBoxId = 1;
let nextShipmentId = 100;
const allowedTables = [packages, packageBoxes, users, adminRoleAssignments, warehouses, systemSettings, wallets, activityLogs, shipments, shipmentBoxes, shipmentStatusEvents, payments];
function name(table: any) {
  if (!allowedTables.includes(table)) throw new Error("Unlisted synthetic table");
  return getTableName(table);
}
function seed(table: any, value: Row[]) { rows.set(name(table), structuredClone(value)); }
function stored(table: any) { return rows.get(name(table))!; }
function query(where: any): { sql: string; params: any[] } { return where ? dialect.sqlToQuery(where) : { sql: "", params: [] }; }
// Exact bounded predicates used by these real services: eq / inArray / AND only.
// Unknown tables, SQL, joins and writes fail, rather than a global permissive mock.
function matches(row: Row, where: any) {
  const { sql, params } = query(where);
  if (!sql) return true;
  const atom = /"([^"]+)"\."([^"]+)"\s*(=\s*\$(\d+)|in\s*\((\$\d+(?:,\s*\$\d+)*)\))/gi;
  let remainder = sql, m: RegExpExecArray | null, good = true, found = 0;
  while ((m = atom.exec(sql))) {
    found++;
    if (!rows.has(m[1])) throw new Error(`Unlisted predicate table: ${m[1]}`);
    const accepted = m[4] ? [params[Number(m[4]) - 1]] : [...m[5].matchAll(/\$(\d+)/g)].map(x => params[Number(x[1]) - 1]);
    good = good && accepted.some(value => row[m![2]] === value);
    remainder = remainder.replace(m[0], "");
  }
  if (!found || remainder.replace(/\band\b|[()\s]/gi, "")) throw new Error(`Unlisted synthetic predicate: ${sql}`);
  return good;
}
function project(row: Row, selection?: Row) {
  if (!selection) return structuredClone(row);
  return Object.fromEntries(Object.entries(selection).map(([key, column]) => [key, row[(column as any).name]]));
}
const syntheticDb = {
  select(selection?: Row) {
    let table: any, where: any, limit = Infinity;
    const q: any = {
      from(t: any) { name(t); table = t; return q; },
      where(w: any) { where = w; return q; }, orderBy() { return q; }, for() { return q; },
      limit(n: number) { limit = n; return q; },
      innerJoin(t: any) { if (table !== adminRoleAssignments || getTableName(t) !== "admin_roles") throw new Error("Unlisted synthetic join"); return q; },
      then(resolve: any, reject: any) { return Promise.resolve().then(() => stored(table).filter(row => matches(row, where)).slice(0, limit).map(row => project(row, selection))).then(resolve, reject); },
    };
    return q;
  },
  update(table: any) {
    if (![packages, packageBoxes].includes(table)) throw new Error("Unlisted synthetic update");
    let patch: Row, where: any;
    const q: any = {
      set(p: Row) { patch = p; return q; }, where(w: any) { where = w; return q; },
      returning(selection?: Row) { return execute().map(row => project(row, selection)); },
      then(resolve: any, reject: any) { return Promise.resolve().then(execute).then(resolve, reject); },
    };
    function execute() {
      if (!where) throw new Error("Unscoped synthetic update");
      const changed = stored(table).filter(row => matches(row, where));
      writes.push({ table: name(table), values: structuredClone(patch), ...query(where) });
      for (const row of changed) Object.assign(row, structuredClone(patch));
      return changed;
    }
    return q;
  },
  insert(table: any) {
    if (![packageBoxes, activityLogs, shipments, shipmentBoxes, shipmentStatusEvents, payments].includes(table)) throw new Error("Unlisted synthetic insert");
    let value: Row | Row[];
    const q: any = { values(v: Row | Row[]) { value = v; return q; },
      returning(selection?: Row) { return execute().map(row => project(row, selection)); },
      then(resolve: any, reject: any) { return Promise.resolve().then(execute).then(resolve, reject); } };
    function execute() {
      writes.push({ table: name(table), values: structuredClone(value), sql: "INSERT", params: [] });
      const inserted = (Array.isArray(value) ? value : [value]).map(v => ({ id: table === packageBoxes ? nextBoxId++ : table === shipments ? nextShipmentId : 700 + stored(table).length, ...structuredClone(v) }));
      stored(table).push(...inserted); return inserted;
    }
    return q;
  },
  async execute(statement: any) {
    const { sql } = query(statement);
    if (!/^SELECT pg_advisory_xact_lock\(hashtext\(/.test(sql) || !["v394:warehouses", "runpiggy.remote-delivery-settings.v389", "v402:shipment-create:"].some(key => sql.includes(key) || query(statement).params.some(p => typeof p === "string" && p.startsWith(key)))) throw new Error(`Unlisted synthetic SQL: ${sql}`);
    return { rows: [] };
  },
};
function tableWrites(table: any) { return writes.filter(w => w.table === name(table)); }
function loadParcel(pkg: Row) {
  seed(packages, [pkg]); (getPackageById as any).mockResolvedValue(pkg); (getPackagesByIds as any).mockResolvedValue([pkg]);
}
function setFeatures(patch: Row = {}) {
  const feature = stored(systemSettings).find(r => r.key === "feature_config")!;
  feature.value = { ...maintenance, ...patch };
}
const address = "台北市信義區忠孝東路五段1號";
function shipmentInput(packageId: number, paymentMethod: "WALLET" | "TRANSFER", appRequestKey: string) {
  return { recipientName: "測試收件人", phone: "0912345678", shippingAddress: address, idNumber: "A123456789", packageIds: [packageId], paymentMethod, usePoints: 0, disclaimerAgreed: true, appRequestKey };
}
beforeEach(() => {
  vi.resetAllMocks(); rows = new Map(allowedTables.map(t => [getTableName(t), []])); writes = []; nextBoxId = 1; nextShipmentId = 100;
  seed(users, [{ ...normalUser, isActive: true, permissions: [] }, { ...adminUser, isActive: true, permissions: [] }]);
  seed(systemSettings, [
    { id: 1, key: "rates_config", value: rates, updatedAt: at },
    { id: 2, key: "feature_config", value: maintenance, updatedAt: at },
    { id: 3, key: "remote_area_zipcodes", value: { version: 2, coveragePolicy: "legacy", zones: [{ id: "v18-normal", label: "一般地區", level: "normal", fee: 0, zipCodes: ["110"], areas: ["台北市信義區"] }] }, updatedAt: at },
    { id: 4, key: "remote_areas", value: {}, updatedAt: at },
  ]);
  (getDb as any).mockResolvedValue(syntheticDb);
  (withTransaction as any).mockImplementation(async (fn: any) => { const previous = structuredClone(rows); const count = writes.length; try { return await fn(syntheticDb); } catch (error) { rows = previous; writes.length = count; throw error; } });
  (getUserPermissions as any).mockResolvedValue([]);
  (getSettingByKey as any).mockImplementation(async (key: string) => { if (!["rates_config", "feature_config"].includes(key)) throw new Error(`Unlisted helper setting: ${key}`); return stored(systemSettings).find(r => r.key === key) ?? null; });
  (getUserById as any).mockImplementation(async (id: number) => stored(users).find(r => r.id === id) ?? null);
  (getMemberLevelByCode as any).mockResolvedValue({ name: "一般會員", discountRate: "0" });
  (getAdminUsersWithLine as any).mockResolvedValue([]); // No LINE provider IO; no real LINE function is mocked.
  (createActivityLog as any).mockResolvedValue(undefined); (createNotification as any).mockResolvedValue(undefined);
  (reserveNextShipmentNumber as any).mockResolvedValue({ shipmentNo: "LH20261126011", numberScheme: "LH", businessDate: "2026-11-26", dailySequence: 11 });
});

describe("packages.searchUnclaimed", () => {
  it("should search unclaimed packages by tracking number", async () => {
    const mockUnclaimed = [{ id: 100, trackingNumber: "TK999", productName: "無主沙發", status: "RECEIVED", userId: null, createdAt: at }];
    (searchUnclaimedPackages as any).mockResolvedValue(mockUnclaimed);
    const result = await createCaller().packages.searchUnclaimed({ trackingNumber: "TK999" });
    expect(result).toHaveLength(1); expect(result[0].trackingNumber).toBe("TK999"); expect(searchUnclaimedPackages).toHaveBeenCalledWith("TK999");
  });
  it("should return empty array when no matches", async () => {
    (searchUnclaimedPackages as any).mockResolvedValue([]);
    const result = await createCaller().packages.searchUnclaimed({ trackingNumber: "NONEXIST" }); expect(result).toHaveLength(0);
  });
});
describe("packages.claim", () => {
  it("should claim an unclaimed package", async () => {
    loadParcel(parcel(100, { trackingNumber: "TK999", userId: 0 }));
    const caller = createCaller();
    await expect(caller.packages.claim({ packageId: 100 })).rejects.toMatchObject({ code: "PRECONDITION_REQUIRED" });
    expect(writes).toHaveLength(0);
    const input = { packageId: 100, requestId: "v18_claim_original_100", expectedRevision: 0 };
    const result = await caller.packages.claim(input); expect(result.success).toBe(true);
    // Original claimPackage(100,10) -> real claim queue's CAS write, same IDs,
    // with stronger PENDING_INFO gate (not instant final intake approval).
    expect(tableWrites(packages)[0]).toMatchObject({ values: { userId: 10, status: "PENDING_INFO", claimInfoRevision: 1 }, params: [100, 0] });
    expect(claimPackage).not.toHaveBeenCalled();
    const event = stored(activityLogs)[0]; expect(event).toMatchObject({ action: "CLAIM_REQUESTED", targetId: "100", userId: 10 });
    expect(result.activityId).toBe(event.id); expect(JSON.parse(event.details).requestId).toBe(input.requestId);
    const writeCount = writes.length; const replay = await caller.packages.claim(input);
    expect(replay).toMatchObject({ success: true, replayed: true, activityId: result.activityId }); expect(writes).toHaveLength(writeCount);
    await expect(caller.packages.claim({ ...input, expectedRevision: 1 })).rejects.toMatchObject({ code: "CONFLICT" }); expect(writes).toHaveLength(writeCount);
  });
  it("should fail when package is already claimed", async () => {
    loadParcel(parcel(100, { trackingNumber: "TK999", userId: 5 }));
    // The real queue now uses a non-disclosing CONFLICT; assert the exact owner
    // and absence of writes as well, never accept the earlier missing-key error.
    await expect(createCaller().packages.claim({ packageId: 100, requestId: "v18_claim_wrong_owner", expectedRevision: 0 })).rejects.toMatchObject({ code: "CONFLICT", message: "案件資料已更新，請重新讀取後再操作" });
    expect(stored(packages)[0].userId).toBe(5); expect(writes).toHaveLength(0); expect(claimPackage).not.toHaveBeenCalled();
  });
  it("should fail when package does not exist", async () => {
    (getPackageById as any).mockResolvedValue(null);
    await expect(createCaller().packages.claim({ packageId: 999, requestId: "v18_claim_missing_999", expectedRevision: 0 })).rejects.toThrow("包裹不存在"); expect(writes).toHaveLength(0);
  });
});
describe("packageBoxes.create with type", () => {
  it("should create a box with pricing category type", async () => {
    loadParcel(pricedLegacyParcel(50)); nextBoxId = 1;
    const result = await createCaller(adminUser).packageBoxes.create({ packageId: 50, boxNumber: 1, length: 100, width: 50, height: 50, weight: 10, type: "special_a" });
    expect(result.id).toBe(1);
    // Original createPackageBox(type) -> actual tx insert, retains package ID and measurements.
    expect(tableWrites(packageBoxes)[0].values).toHaveLength(1);
    expect(tableWrites(packageBoxes)[0].values[0]).toMatchObject({ packageId: 50, type: "special_a", length: 100, width: 50, height: 50, weight: 10, cbm: 0.25 });
    expect(stored(packages)[0].status).toBe("RECEIVED");
    const count = writes.length;
    await expect(createCaller().packageBoxes.create({ packageId: 50, type: "special_a" })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(writes).toHaveLength(count);
  });
  it("should default type to general when not specified", async () => {
    loadParcel(pricedLegacyParcel(51)); nextBoxId = 2;
    const result = await createCaller(adminUser).packageBoxes.create({ packageId: 51, boxNumber: 1, length: 50, width: 30, height: 30, weight: 5 });
    expect(result.id).toBe(2); expect(tableWrites(packageBoxes)[0].values).toHaveLength(1);
    expect(tableWrites(packageBoxes)[0].values[0]).toMatchObject({ packageId: 51, type: "general" });
  });
});
describe("packageBoxes.update with type", () => {
  it("should update box type", async () => {
    loadParcel(pricedLegacyParcel(50)); seed(packageBoxes, [{ id: 1, packageId: 50, boxNumber: 1, length: 100, width: 50, height: 50, weight: 10, cbm: 0.25, type: "general", remark: null }]);
    const caller = createCaller(adminUser); const result = await caller.packageBoxes.update({ id: 1, packageId: 50, type: "special_b" });
    expect(result.success).toBe(true);
    // Original updatePackageBox(1,type) -> real scoped id AND packageId update.
    expect(tableWrites(packageBoxes)[0]).toMatchObject({ values: { type: "special_b" }, params: [1, 50] });
    seed(packageBoxes, [{ id: 1, packageId: 999, boxNumber: 1, length: 100, width: 50, height: 50, weight: 10, type: "general" }]);
    const count = writes.length;
    await expect(caller.packageBoxes.update({ id: 1, packageId: 50, type: "special_b" })).rejects.toThrow("分箱不屬於本包裹"); expect(writes).toHaveLength(count); expect(stored(packageBoxes)[0].type).toBe("general");
  });
});
describe("admin.packages.update with userId", () => {
  it("should allow admin to assign userId to unclaimed package", async () => {
    // Original legacy RECEIVED/non-mall unclaimed package retained (not active UNCLAIMED workflow).
    loadParcel(parcel(100, { trackingNumber: "TK999", userId: 0 })); const caller = createCaller(adminUser);
    await expect(caller.admin.packages.update({ id: 100, userId: 10 })).rejects.toThrow("更正歸戶時必須填寫原因"); expect(writes).toHaveLength(0);
    const result = await caller.admin.packages.update({ id: 100, userId: 10, ownerChangeReason: "synthetic 原包裹會員搜尋確認" });
    expect(result.success).toBe(true);
    // Original updatePackage(100,{userId:10}) -> genuine source-safe locked update.
    expect(tableWrites(packages)[0]).toMatchObject({ values: { userId: 10 }, params: [100] });
    expect(createActivityLog).toHaveBeenCalledWith(expect.objectContaining({ action: "UPDATE_PACKAGE", targetId: "100", userId: 1, details: expect.stringContaining("ownerChangeReason") }));
    const count = writes.length;
    await expect(createCaller().admin.packages.update({ id: 100, userId: 5, ownerChangeReason: "synthetic forbidden" })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(writes).toHaveLength(count);
  });
});
describe("shipments.preview", () => {
  it("should calculate shipment cost for selected packages", async () => {
    loadParcel(parcel(1, { arrivedBoxesJson: [{ boxNumber: 1, length: 100, width: 50, height: 50, weight: 20, cbm: 0.25, type: "general" }] })); seed(wallets, [{ id: 1, userId: 10, balance: "1000", points: "50" }]);
    const result = await createCaller().shipments.preview({ packageIds: [1], deliveryLocationRate: 0 });
    expect(result.totalCost).toBeGreaterThan(0); expect(result.packageCount).toBe(1);
    // Original numeric 50 -> exact current string 50.00, same points not cash.
    expect(Number(result.availablePoints)).toBe(50); expect(result.availablePoints).toBe("50.00");
    expect(result.pointsEnabled).toBe(false); expect(result.pointsToCashRate).toBeNull(); expect(result.maxRedeemPercent).toBeNull();
    expect(result.ecpayFeeRate).toBe(0.03); expect(result.newebpayFeeRate).toBe(0.02); expect(result.sinopacFeeRate).toBe(0.02);
    expect(writes).toHaveLength(0); expect(getOrCreateWallet).not.toHaveBeenCalled();
    await expect(createCaller().shipments.preview({ packageIds: [1], shippingAddress: "台北市信義區", deliveryLocationRate: 0 })).rejects.toThrow("請填寫完整收件地址"); expect(writes).toHaveLength(0);
  });
  it("should reject when no valid packages found", async () => {
    (getPackagesByIds as any).mockResolvedValue([parcel(1, { userId: 99 })]);
    await expect(createCaller().shipments.preview({ packageIds: [1], deliveryLocationRate: 0 })).rejects.toThrow("找不到可集運的包裹"); expect(writes).toHaveLength(0);
  });
});
describe("shipments.create", () => {
  it("should create shipment with wallet payment", async () => {
    loadParcel(parcel(1, { arrivedBoxesJson: [{ boxNumber: 1, length: 100, width: 50, height: 50, weight: 20, cbm: 0.25, type: "general" }] }));
    (getOrCreateWallet as any).mockResolvedValue({ id: 1, userId: 10, balance: "5000", points: "0" }); (atomicDeductBalance as any).mockResolvedValue(true); (createTransaction as any).mockResolvedValue(1);
    const caller = createCaller(); const input = shipmentInput(1, "WALLET", "v18_wallet_original_100");
    await expect(caller.shipments.create(input)).rejects.toThrow("錢包功能目前暫停使用"); expect(writes).toHaveLength(0); expect(atomicDeductBalance).not.toHaveBeenCalled();
    setFeatures({ walletEnabled: true }); // Literal true, only local synthetic legacy branch; points/payment master still OFF.
    const result = await caller.shipments.create(input);
    expect(result.id).toBe(100); expect(result.shipmentNo).toBeTruthy(); expect(result.shipmentNo).toBe("LH20261126011"); expect(atomicDeductBalance).toHaveBeenCalled();
    // Original updatePackage(1,{SHIPPED}) -> actual tx scoped package write.
    expect(tableWrites(packages)[0]).toMatchObject({ values: { status: "SHIPPED", shipmentId: 100 }, params: [1] });
    expect(stored(shipments)[0]).toMatchObject({ userId: 10, status: "AWAITING_REVIEW", paymentMethod: "WALLET", pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0", appRequestKey: input.appRequestKey });
    expect(atomicDeductBalance).toHaveBeenCalledWith(1, String(result.totalCost), syntheticDb); expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ walletId: 1, type: "PAYMENT", amount: String(-result.totalCost), status: "COMPLETED" }), syntheticDb);
    expect(atomicDeductPoints).not.toHaveBeenCalled(); expect(stored(payments)).toHaveLength(0);
    const count = writes.length; const replay = await caller.shipments.create(input); expect(replay).toMatchObject({ id: 100, replayed: true }); expect(writes).toHaveLength(count); expect(atomicDeductBalance).toHaveBeenCalledTimes(1);
    await expect(caller.shipments.create({ ...input, recipientName: "changed same key" })).rejects.toThrow("勿重新送出"); expect(writes).toHaveLength(count); expect(atomicDeductBalance).toHaveBeenCalledTimes(1);
    setFeatures();
  });
  it("should create shipment with transfer payment", async () => {
    nextShipmentId = 101; loadParcel(parcel(2, { arrivedBoxesJson: [{ boxNumber: 1, length: 80, width: 40, height: 40, weight: 15, cbm: 0.128, type: "general" }] }));
    const caller = createCaller(); const input = shipmentInput(2, "TRANSFER", "v18_transfer_original_101");
    await expect(caller.shipments.create({ ...input, usePoints: 1 })).rejects.toThrow("請先建立並核定費用"); expect(writes).toHaveLength(0);
    const result = await caller.shipments.create(input); expect(result.id).toBe(101); expect(atomicDeductBalance).not.toHaveBeenCalled();
    expect(atomicDeductPoints).not.toHaveBeenCalled(); expect(createTransaction).not.toHaveBeenCalled();
    expect(stored(shipments)[0]).toMatchObject({ userId: 10, status: "PENDING_PAYMENT", paymentMethod: "TRANSFER", paymentProof: null, pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0" });
    expect(stored(payments)[0]).toMatchObject({ userId: 10, relatedType: "shipment", relatedId: 101, merchantTradeNo: `TRANSFER-${result.shipmentNo}`, status: "pending", amount: String(result.totalCost) });
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 10, type: "SHIPMENT", link: "/dashboard/shipments?shipmentId=101" }));
    const count = writes.length; const replay = await caller.shipments.create(input); expect(replay).toMatchObject({ id: 101, replayed: true }); expect(writes).toHaveLength(count);
    stored(shipmentStatusEvents)[0].metadata = {}; // Unknown original receipt must reject, not resend with a new key.
    await expect(caller.shipments.create(input)).rejects.toThrow("原回執無法核對"); expect(writes).toHaveLength(count); expect(reserveNextShipmentNumber).toHaveBeenCalledTimes(1);
  });
});
describe("packageBoxes sync includes type", () => {
  it("should include type in arrivedBoxesJson when syncing", async () => {
    loadParcel(pricedLegacyParcel(60)); nextBoxId = 3;
    seed(packageBoxes, [{ id: 1, packageId: 60, boxNumber: 1, length: 100, width: 50, height: 50, weight: 15, cbm: 0.25, type: "general", remark: null }]);
    await createCaller(adminUser).packageBoxes.create({ packageId: 60, boxNumber: 2, length: 80, width: 40, height: 40, weight: 15, type: "special_c" });
    // Original updatePackage(60,{arrivedBoxesJson:[general,special_c]}) ->
    // same true locked package write; source box IDs/order and status also checked.
    expect(tableWrites(packages)).toEqual(expect.arrayContaining([expect.objectContaining({ params: [60, 0], values: expect.objectContaining({ claimInfoRevision: 1, arrivedBoxesJson: expect.arrayContaining([expect.objectContaining({ type: "general" }), expect.objectContaining({ type: "special_c" })]) }) })]));
    expect(stored(packages)[0].arrivedBoxesJson.map((b: Row) => [b.boxNumber, b.type])).toEqual([[1, "general"], [2, "special_c"]]); expect(stored(packages)[0].status).toBe("RECEIVED"); expect(updatePackage).not.toHaveBeenCalled();
  });
});
