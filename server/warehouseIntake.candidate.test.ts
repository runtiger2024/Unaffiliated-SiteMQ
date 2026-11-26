import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn(), getPackageById: vi.fn(), getUserById: vi.fn(), getUserPermissions: vi.fn(), getSettingByKey: vi.fn(), listPackageBoxes: vi.fn(), getAdminUsersWithLine: vi.fn(), createActivityLog: vi.fn(), upsertAdminRole: vi.fn(), sendLinePush: vi.fn(), getSiteUrl: vi.fn() }));
vi.mock("./db", () => mocks);
vi.mock("./linePush", () => ({ sendLinePush: mocks.sendLinePush, getSiteUrl: mocks.getSiteUrl }));
import { warehouseRouter } from "./routers/warehouse";
import { createUnclaimedPackageAtWarehouse, updatePackageAtWarehouse, updatePackagesAtWarehouse } from "./services/warehouses";
import { assertClaimedIntakePackage, literalTrackingWhere, replaceWarehouseIntakeBoxes, singleTrackingCandidate, warehouseIntakeBoxesSchema, warehouseMemberKeywordSchema, warehouseMemberWhere, warehouseTrackingSchema } from "./services/warehouseIntake";

const dialect = new PgDialect();
const now = new Date("2026-01-01T00:00:00.000Z");
type Row = Record<string, any>;
/** Deliberately an isolated transactional mock, NOT a PostgreSQL or device receipt. */
class MemoryDb {
  rows: Record<string, Row[]> = { warehouses: [], packages: [], package_boxes: [], users: [], admin_roles: [], admin_role_assignments: [], activity_logs: [] };
  calls: string[] = [];
  failTable: string | null = null;
  commits = 0;
  rollbacks = 0;
  matches(row: Row, where?: SQL) {
    if (!where) return true;
    const q = dialect.sqlToQuery(where);
    if (q.sql.includes('"id" in')) return q.params.includes(row.id);
    if (q.sql.includes('"trackingNumber" =')) return row.trackingNumber === q.params[0];
    if (q.sql.includes('"trackingNumber" ILIKE')) {
      const literal = String(q.params[0]).slice(1, -1).replace(/\\([%_\\])/g, "$1").toLowerCase();
      return String(row.trackingNumber).toLowerCase().includes(literal);
    }
    if (q.sql.includes('"name" ILIKE')) {
      const literal = String(q.params[0]).slice(1, -1).replace(/\\([%_\\])/g, "$1").toLowerCase();
      return [row.name, row.email, row.memberNo].some(value => String(value ?? "").toLowerCase().includes(literal));
    }
    for (const key of ["packageId", "userId", "id"]) if (q.sql.includes(`"${key}" =`)) return row[key] === q.params[0];
    throw new Error(`Unsupported synthetic predicate: ${q.sql}`);
  }
  select(projection?: Row) {
    let table = "", where: SQL | undefined, limit: number | undefined;
    const chain = {
      from: (value: any) => { table = getTableName(value); return chain; },
      where: (value: SQL) => { where = value; return chain; },
      leftJoin: (..._args: unknown[]) => chain, innerJoin: (..._args: unknown[]) => chain,
      orderBy: (..._args: unknown[]) => chain, for: (_mode: string) => { this.calls.push(`lock:${table}`); return chain; },
      limit: (value: number) => { limit = value; return chain; },
      then: (resolve: any, reject: any) => Promise.resolve().then(() => {
        this.calls.push(`select:${table}`);
        let rows = (this.rows[table] ?? []).filter(row => this.matches(row, where)).map(row => ({ ...row }));
        if (limit !== undefined) rows = rows.slice(0, limit);
        if (projection) rows = rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])));
        return rows;
      }).then(resolve, reject),
    };
    return chain;
  }
  insert(table: any) {
    const name = getTableName(table);
    let values: Row[] = [], result: Row[] | undefined;
    const apply = () => {
      if (result) return result;
      this.calls.push(`insert:${name}`);
      if (this.failTable === name) throw new Error(`SYNTHETIC_INSERT_FAILED:${name}`);
      result = values.map((value, index) => ({ id: this.rows[name].length + index + 1, updatedAt: now, ...value }));
      this.rows[name].push(...result);
      return result.map(row => ({ ...row }));
    };
    const chain = { values: (value: Row | Row[]) => { values = Array.isArray(value) ? value : [value]; return chain; }, returning: (_projection?: Row) => Promise.resolve().then(apply), then: (resolve: any, reject: any) => Promise.resolve().then(apply).then(resolve, reject) };
    return chain;
  }
  update(table: any) {
    const name = getTableName(table);
    let fields: Row = {}, where: SQL | undefined;
    const chain = { set: (value: Row) => { fields = value; return chain; }, where: (value: SQL) => { where = value; return chain; }, then: (resolve: any, reject: any) => Promise.resolve().then(() => {
      this.calls.push(`update:${name}`);
      this.rows[name].filter(row => this.matches(row, where)).forEach(row => Object.assign(row, fields));
      return [];
    }).then(resolve, reject) };
    return chain;
  }
  delete(table: any) {
    const name = getTableName(table); let where: SQL | undefined;
    const chain = { where: (value: SQL) => { where = value; return chain; }, then: (resolve: any, reject: any) => Promise.resolve().then(() => {
      this.calls.push(`delete:${name}`);
      this.rows[name] = this.rows[name].filter(row => !this.matches(row, where));
    }).then(resolve, reject) };
    return chain;
  }
  async execute(_statement: SQL) { this.calls.push("advisory-lock"); return []; }
  async transaction<T>(run: (tx: MemoryDb) => Promise<T>): Promise<T> {
    const before = structuredClone(this.rows);
    try { const result = await run(this); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
  }
}
let db: MemoryDb;
const actor = { id: 99, role: "admin", email: "warehouse-synthetic@example.invalid" };
const pkg = (extra: Row = {}) => ({ id: 1, trackingNumber: "SYNTHETIC_A", productName: "合成包裹", quantity: 1, status: "PENDING", userId: 10, warehouseId: 1, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, claimReviewStatus: null, warehouseImages: [], updatedAt: now, createdAt: now, ...extra });
const caller = () => warehouseRouter.createCaller({ user: actor, req: {}, res: {} } as TrpcContext);
beforeEach(() => {
  vi.clearAllMocks(); db = new MemoryDb();
  db.rows.warehouses = [{ id: 1, code: "SYNTHETIC_1", name: "合成一倉", isActive: true }, { id: 2, code: "SYNTHETIC_2", name: "合成二倉", isActive: true }];
  db.rows.users = [actor, { id: 10, role: "user", isActive: true, name: "合成會員", memberNo: "RP1234567", email: "member@example.invalid" }].map(row => ({ isActive: true, permissions: [], ...row }));
  db.rows.packages = [pkg()];
  mocks.getDb.mockResolvedValue(db); mocks.withTransaction.mockImplementation(run => db.transaction(run));
  mocks.getPackageById.mockImplementation(async id => ({ ...db.rows.packages.find(row => row.id === id) }));
  mocks.getUserById.mockImplementation(async id => db.rows.users.find(row => row.id === id));
  mocks.getUserPermissions.mockResolvedValue([]); mocks.getAdminUsersWithLine.mockResolvedValue([]);
  mocks.listPackageBoxes.mockImplementation(async id => db.rows.package_boxes.filter(row => row.packageId === id));
  mocks.getSiteUrl.mockResolvedValue(""); mocks.sendLinePush.mockResolvedValue(true);
});

describe("warehouse original intake DTO and lookup safety", () => {
  it("trims tracking/member keywords, rejects whitespace and respects actual varchar128", () => {
    expect(warehouseTrackingSchema.parse("  SYNTHETIC_A  ")).toBe("SYNTHETIC_A");
    expect(warehouseMemberKeywordSchema.parse(" rp1234567 ")).toBe("rp1234567");
    expect(warehouseTrackingSchema.safeParse(" ").success).toBe(false);
    expect(warehouseTrackingSchema.safeParse("A".repeat(129)).success).toBe(false);
    expect(warehouseMemberKeywordSchema.safeParse("  ").success).toBe(false);
  });
  it("parameterizes literal LIKE wildcard characters and case-insensitive RP/name", () => {
    const query = dialect.sqlToQuery(warehouseMemberWhere("rp_12%"));
    expect(query.sql).toContain("ILIKE"); expect(query.params).toEqual(["%rp\\_12\\%%", "%rp\\_12\\%%", "%rp\\_12\\%%"]);
    expect(dialect.sqlToQuery(literalTrackingWhere("SYN_%")).params).toEqual(["%SYN\\_\\%%"]);
  });
  it("does not choose the first ambiguous tracking candidate", () => {
    expect(singleTrackingCandidate([])).toBeNull(); expect(singleTrackingCandidate([1])).toBe(1);
    expect(() => singleTrackingCandidate([1, 2])).toThrow("不可自動挑選");
  });
  it("original scanLookup/findByTracking reject multiple fuzzy candidates", async () => {
    db.rows.packages.push(pkg({ id: 2, trackingNumber: "SYNTHETIC_B" }));
    await expect(caller().scanLookup({ trackingNo: "SYNTHETIC" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller().findByTracking({ trackingNo: "SYNTHETIC" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("exact matching takes priority even when another tracking contains it", async () => {
    db.rows.packages.push(pkg({ id: 2, trackingNumber: "SYNTHETIC_A_SUFFIX" }));
    expect(await caller().scanLookup({ trackingNo: " SYNTHETIC_A " })).toMatchObject({ found: true, pkg: { id: 1, warehouseId: 1 } });
  });
  it("original member search links lowercase RP and name to the same member id", async () => {
    expect(await caller().searchUsers({ keyword: " rp1234567 " })).toMatchObject([{ id: 10, name: "合成會員", memberNo: "RP1234567" }]);
    expect(await caller().searchUsers({ keyword: "合成會員" })).toMatchObject([{ id: 10, memberNo: "RP1234567" }]);
    expect(await caller().searchUsers({ keyword: "%" })).toEqual([]);
  });
  it.each([{ boxes: [{ boxNo: 1, weight: 0 }] }, { boxes: [{ boxNo: 1, length: 1 }] }, { boxes: [{ boxNo: 1 }, { boxNo: 1 }] }, { boxes: [] }])("rejects invalid/partial/duplicate intake boxes %#", ({ boxes }) => {
    expect(warehouseIntakeBoxesSchema.safeParse(boxes).success).toBe(false);
  });
  it("preserves unknown measurements as null, not fabricated zeros", async () => {
    await db.transaction(tx => replaceWarehouseIntakeBoxes(tx, 1, [{ boxNo: 1 }]));
    expect(db.rows.package_boxes[0]).toMatchObject({ weight: null, length: null, width: null, height: null, cbm: null });
  });
});

describe("original scanIn atomicity and guarded owner intake", () => {
  it("commits each box's own L/W/H/weight/CBM and audit with RECEIVED", async () => {
    const result = await caller().scanIn({ packageId: 1, warehouseId: 1, boxes: [{ boxNo: 1, length: 100, width: 50, height: 20, weight: 7 }, { boxNo: 2, length: 10, width: 20, height: 30, weight: 2 }] });
    expect(result).toMatchObject({ success: true, warehouseId: 1 }); expect(db.commits).toBe(1);
    expect(db.rows.packages[0]).toMatchObject({ status: "RECEIVED", arrivedBoxesJson: [{ boxNumber: 1, weight: 7, cbm: 0.1 }, { boxNumber: 2, weight: 2, cbm: 0.006 }] });
    expect(db.rows.package_boxes).toHaveLength(2);
    expect(db.rows.activity_logs.map(row => row.action)).toEqual(["SCAN_IN_PACKAGE", "RECEIVE_PACKAGE_WAREHOUSE"]);
    expect(mocks.createActivityLog).not.toHaveBeenCalled(); expect(mocks.sendLinePush).not.toHaveBeenCalled();
  });
  it("box insertion failure rolls back received status, old boxes and audit and rejects, not success", async () => {
    db.rows.package_boxes = [{ id: 9, packageId: 1, boxNumber: 1, weight: 3 }];
    db.failTable = "package_boxes";
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1, boxes: [{ boxNo: 1, weight: 8 }] })).rejects.toThrow("SYNTHETIC_INSERT_FAILED");
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rows.package_boxes[0].weight).toBe(3);
    expect(db.rows.activity_logs).toEqual([]); expect(db.rollbacks).toBe(1); expect(mocks.sendLinePush).not.toHaveBeenCalled();
  });
  it("audit failure also rolls back package plus boxes", async () => {
    db.failTable = "activity_logs";
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1, boxes: [{ boxNo: 1, weight: 8 }] })).rejects.toThrow("SYNTHETIC_INSERT_FAILED");
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rows.package_boxes).toEqual([]);
  });
  it.each([{ userId: 0 }, { status: "UNCLAIMED" }, { status: "PENDING_INFO" }, { status: "PENDING_REVIEW" }, { claimReviewStatus: "pending_review" }])("cannot bypass unclaimed/review state %j", async extra => {
    db.rows.packages = [pkg(extra)];
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1, forceIn: true, userId: 10, ownerChangeReason: "合成原因" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.rows.activity_logs).toEqual([]);
  });
  it("legal approved claim can be received without weakening review", () => {
    expect(() => assertClaimedIntakePackage(pkg({ status: "ARRIVED", claimReviewStatus: "approved" }) as any)).not.toThrow();
  });
  it("lost package requires exception confirmation, not force scan", async () => {
    db.rows.packages = [pkg({ status: "LOST" })];
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1, forceIn: true })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.rows.packages[0].status).toBe("LOST");
  });
  it("all original warehouse receive paths reject bypassing unclaimed review", async () => {
    db.rows.packages = [pkg({ status: "UNCLAIMED", userId: 0 })];
    await expect(updatePackageAtWarehouse(1, 1, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(updatePackagesAtWarehouse([1], 1, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.rows.packages[0].status).toBe("UNCLAIMED"); expect(db.rows.activity_logs).toEqual([]);
  });
  it.each([{ shipmentId: 7 }, { status: "IN_SHIPMENT" }, { status: "SHIPPED" }, { status: "DELIVERED" }, { status: "CANCELLED" }])("force intake cannot re-own fulfilled package %j", async extra => {
    db.rows.packages = [pkg(extra)];
    db.rows.users.push({ id: 11, isActive: true, name: "另一合成會員", memberNo: "RP7654321" });
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1, forceIn: true, userId: 11, ownerChangeReason: "合成原因" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages[0].userId).toBe(10); expect(db.rows.activity_logs).toEqual([]);
  });
  it("duplicate normal scan is rejected rather than re-sending notifications", async () => {
    await caller().scanIn({ packageId: 1, warehouseId: 1 });
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1 })).rejects.toThrow("已入庫");
    expect(db.commits).toBe(1); expect(db.rows.activity_logs).toHaveLength(2);
  });
  it("wrong warehouse refuses atomic receive", async () => {
    await expect(caller().scanIn({ packageId: 1, warehouseId: 2 })).rejects.toThrow("不同");
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rows.activity_logs).toEqual([]);
  });
  it("revoked persistent actor cannot commit based on stale admin context", async () => {
    db.rows.users[0].isActive = false;
    await expect(caller().scanIn({ packageId: 1, warehouseId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rows.activity_logs).toEqual([]);
  });
  it("afterUpdate callback failure in the original warehouse service rolls back", async () => {
    await expect(updatePackageAtWarehouse(1, 1, { status: "RECEIVED" }, actor, undefined, async () => { throw new Error("SYNTHETIC_CALLBACK_FAILURE"); })).rejects.toThrow("SYNTHETIC_CALLBACK_FAILURE");
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rollbacks).toBe(1);
  });
});

describe("unreported intake original service transaction", () => {
  it("creates only UNCLAIMED/userId0, forces all box categories pending review", async () => {
    const id = await createUnclaimedPackageAtWarehouse({ trackingNumber: " SYNTHETIC_NEW ", productName: "合成多箱", userId: 10, status: "RECEIVED", billingCategory: "general", warehouseId: 1 }, actor, [{ boxNo: 1, weight: 8 }, { boxNo: 2, weight: 4 }]);
    expect(db.rows.packages.find(row => row.id === id)).toMatchObject({ trackingNumber: "SYNTHETIC_NEW", status: "UNCLAIMED", userId: 0, billingCategory: null });
    expect(db.rows.package_boxes.map(row => row.type)).toEqual(["pending_review", "pending_review"]);
    expect(db.rows.activity_logs[0].action).toBe("CREATE_AND_SCAN_IN");
  });
  it("original route rejects userId/category assignment and supports valid new intake", async () => {
    await expect(caller().createAndScanIn({ trackingNumber: "SYNTHETIC_NEW", warehouseId: 1, userId: 10 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const result = await caller().createAndScanIn({ trackingNumber: " SYNTHETIC_NEW ", warehouseId: 1, boxes: [{ boxNo: 1, weight: 4 }] });
    expect(result).toMatchObject({ success: true, trackingNumber: "SYNTHETIC_NEW" }); expect(db.rows.packages[1].status).toBe("UNCLAIMED");
  });
  it("repeated exact tracking conflicts inside transaction, no second record", async () => {
    await expect(createUnclaimedPackageAtWarehouse({ trackingNumber: "SYNTHETIC_A", productName: "合成重複", userId: 0, warehouseId: 1 }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.packages).toHaveLength(1); expect(db.rows.activity_logs).toEqual([]);
  });
  it("box failure rolls back unreported package and audit", async () => {
    db.failTable = "package_boxes";
    await expect(caller().createAndScanIn({ trackingNumber: "SYNTHETIC_NEW", warehouseId: 1, boxes: [{ boxNo: 1, weight: 4 }] })).rejects.toThrow("SYNTHETIC_INSERT_FAILED");
    expect(db.rows.packages).toHaveLength(1); expect(db.rows.activity_logs).toEqual([]); expect(db.rollbacks).toBe(1);
  });
});
