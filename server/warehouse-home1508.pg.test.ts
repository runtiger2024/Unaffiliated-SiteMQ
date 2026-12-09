import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  users,
  adminRoles,
  adminRoleAssignments,
  warehouses,
  packages,
  packageBoxes,
  shipments,
  activityLogs,
} from "../drizzle/schema";
vi.mock("./db", () => ({
  withTransaction: () => {
    throw Error("FORMAL_DB_FORBIDDEN");
  },
}));
import { createWarehouseOverviewService } from "./services/warehouseOverview";
import { createWarehouseOverviewRouter } from "./routers/warehouseOverview";

const tools =
  process.env.WAREHOUSE_HOME1508_PG_BIN ||
  "/home/ubuntu/reports/v414/rebuild-20261120/postgres17/root/bin";
const enabled = existsSync(join(tools, "initdb"));
let ownedRoot = "",
  pool: Pool | undefined,
  service: ReturnType<typeof createWarehouseOverviewService>;
const pg = (name: string, args: string[]) =>
  execFileSync(join(tools, name), args, {
    env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" },
    timeout: 30000,
    encoding: "utf8",
  });
async function cleanup() {
  try {
    if (pool) {
      await pool.end();
      pool = undefined;
    }
  } finally {
    if (ownedRoot && existsSync(join(ownedRoot, "data/postmaster.pid")))
      pg("pg_ctl", ["-D", join(ownedRoot, "data"), "-m", "fast", "-w", "stop"]);
    if (ownedRoot && existsSync(join(ownedRoot, "data/postmaster.pid")))
      throw Error("OWNED_PG_STILL_RUNNING");
    if (ownedRoot) rmSync(ownedRoot, { recursive: true, force: true });
    ownedRoot = "";
    console.log("WAREHOUSE_HOME1508_UNIX_ONLY_OWNED_PG_STOPPED");
  }
}
async function insert(table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row),
    values = Object.values(row).map(v =>
      Array.isArray(v) ? JSON.stringify(v) : v
    );
  await pool!.query(
    `INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
    values
  );
}
const caller = (id: number, role = "user") =>
  createWarehouseOverviewRouter(service).createCaller({
    user: { id, role, isActive: true },
    req: {},
    res: {},
  } as any);
async function parcel(
  id: number,
  status: string,
  warehouseId = 41,
  extra: Record<string, unknown> = {}
) {
  await insert("packages", {
    id,
    trackingNumber: `SYN1508-${id}`,
    productName: `合成包裹${id}`,
    warehouseId,
    status,
    userId: 12,
    quantity: 9,
    createdAt: "2026-12-09T00:00:00Z",
    updatedAt: "2026-12-09T07:00:00Z",
    ...extra,
  });
}
async function audit(
  id: number,
  packageId: number,
  action = "SCAN_IN_PACKAGE",
  at = "2026-12-08T03:00:00Z"
) {
  await insert("activity_logs", {
    id,
    targetId: String(packageId),
    action,
    createdAt: at,
    details: "legacy non-JSON details",
    userId: 11,
    userEmail: "synthetic.invalid",
  });
}
async function shipment(
  id: number,
  status: string,
  extra: Record<string, unknown> = {}
) {
  await insert("shipments", {
    id,
    status,
    warehouseId: 41,
    userId: 12,
    ...extra,
  });
}
describe.skipIf(!enabled)(
  "warehouse-home1508 real Unix-only PG read authority",
  () => {
    beforeAll(async () => {
      if (process.env.DATABASE_URL)
        throw Error("FORMAL_DATABASE_URL_FORBIDDEN");
      try {
        ownedRoot = mkdtempSync(resolve(".p15-"));
        mkdirSync(join(ownedRoot, "s"));
        const artifacts = resolve(
          process.env.WAREHOUSE_HOME1508_ARTIFACTS ||
            "../tests/warehouse-home1508-artifacts"
        );
        mkdirSync(artifacts, { recursive: true });
        pg("initdb", [
          "-D",
          join(ownedRoot, "data"),
          "-A",
          "trust",
          "-U",
          "synthetic1508",
          "--no-locale",
          "-E",
          "UTF8",
        ]);
        pg("pg_ctl", [
          "-D",
          join(ownedRoot, "data"),
          "-l",
          join(artifacts, "warehouse-home1508-pg.log"),
          "-o",
          `-h '' -k ${join(ownedRoot, "s")} -p 55489 -F`,
          "-w",
          "start",
        ]);
        pool = new Pool({
          host: join(ownedRoot, "s"),
          port: 55489,
          database: "postgres",
          user: "synthetic1508",
          max: 3,
        });
        for (const table of [
          users,
          adminRoles,
          adminRoleAssignments,
          warehouses,
          packages,
          packageBoxes,
          shipments,
          activityLogs,
        ]) {
          const config = getTableConfig(table);
          // Schema-shaped disposable columns only; no application migration, seed, settings or writers.
          const columns = config.columns.map(
            c =>
              `"${c.name}" ${c.getSQLType() === "role" ? "text" : c.getSQLType()}`
          );
          await pool.query(
            `CREATE TABLE "${config.name}" (${columns.join(",")})`
          );
        }
        const db = drizzle(pool);
        service = createWarehouseOverviewService({
          transaction: run => db.transaction(tx => run(tx)),
        });
      } catch (error) {
        await cleanup();
        throw error;
      }
    }, 60000);
    afterAll(cleanup);
    beforeEach(async () => {
      await pool!.query(
        "TRUNCATE users,admin_roles,admin_role_assignments,warehouses,packages,package_boxes,shipments,activity_logs"
      );
      await insert("users", {
        id: 11,
        role: "user",
        isActive: true,
        permissions: [],
      });
      await insert("users", {
        id: 12,
        role: "user",
        isActive: true,
        permissions: [],
      });
      await insert("users", { id: 99, role: "admin", isActive: true });
      await insert("admin_roles", {
        id: 1,
        isActive: true,
        permissions: ["warehouse_find", "warehouse_scope:41"],
      });
      await insert("admin_role_assignments", { userId: 11, roleId: 1 });
      await insert("warehouses", {
        id: 41,
        code: "A",
        name: "合成A倉",
        isActive: true,
      });
      await insert("warehouses", {
        id: 42,
        code: "B",
        name: "合成B倉",
        isActive: true,
      });
    });
    it("full admin sees both; read-only find staff sees only authorized A; arbitrary B is rejected", async () => {
      await parcel(1, "RECEIVED");
      await parcel(2, "RECEIVED", 42);
      expect((await caller(99).warehouses()).warehouses.map(w => w.id)).toEqual(
        [41, 42]
      );
      expect((await caller(11).warehouses()).warehouses.map(w => w.id)).toEqual(
        [41]
      );
      expect((await caller(11).summary({})).inventory.packages).toBe(1);
      await expect(
        caller(11).summary({ warehouseId: 42 })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller(11).recent({ warehouseId: 42, limit: 10 })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
    it("ordinary client and stale ctx.admin cannot bypass persisted active account", async () => {
      await expect(caller(12, "admin").summary({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await pool!.query('UPDATE users SET "isActive"=false WHERE id=99');
      await expect(caller(99, "admin").warehouses()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });
    it("active role revocation rejects the next read; scope-only and inactive roles do not grant access", async () => {
      await caller(11).summary({ warehouseId: 41 });
      await pool!.query('UPDATE admin_roles SET "isActive"=false WHERE id=1');
      await expect(
        caller(11).summary({ warehouseId: 41 })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await pool!.query(
        `UPDATE users SET permissions='["warehouse_scope:41"]' WHERE id=11`
      );
      await expect(caller(11).warehouses()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });
    it("scan staff with two scopes can select either or authorized-all without dashboard permission", async () => {
      await pool!.query(
        `UPDATE admin_roles SET permissions='["warehouse_scan","warehouse_scope:41","warehouse_scope:42"]' WHERE id=1`
      );
      await parcel(1, "RECEIVED");
      await parcel(2, "RECEIVED", 42);
      expect((await caller(11).summary({})).inventory.packages).toBe(2);
      expect(
        (await caller(11).summary({ warehouseId: 42 })).inventory.packages
      ).toBe(1);
    });
    it("history excludes forecast/admin create and later edits; uses audit timestamp with stable id order and bounded 10/20", async () => {
      await parcel(1, "IN_TRANSIT");
      await audit(1, 1, "CREATE_PACKAGE", "2026-12-09T06:00:00Z");
      await parcel(2, "RECEIVED");
      await audit(2, 2);
      await audit(3, 2, "UPDATE_PACKAGE", "2026-12-09T06:30:00Z");
      await parcel(3, "UNCLAIMED");
      await audit(4, 3, "CREATE_AND_SCAN_IN");
      await parcel(4, "RECEIVED", 42);
      await audit(5, 4);
      const result = await caller(11).recent({ limit: 10 });
      expect(result.rows.map(r => r.auditId)).toEqual([4, 2]);
      expect(result.rows[0].scannedAt).toBe("2026-12-08T03:00:00.000Z");
      expect(result.rows[0]).not.toHaveProperty("userEmail");
      for (let id = 10; id < 34; id++) {
        await parcel(id, "RECEIVED");
        await audit(id, id);
      }
      expect((await caller(11).recent({ limit: 10 })).rows).toHaveLength(10);
      expect((await caller(11).recent({ limit: 20 })).rows).toHaveLength(20);
      await expect(
        caller(11).recent({ limit: 100 } as any)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
    it("legacy SHIPPED reservation is stock only before actual shipment departure; standalone/shipped/loaded are excluded", async () => {
      await shipment(1, "PENDING_PAYMENT");
      await parcel(1, "SHIPPED", 41, { shipmentId: 1 });
      await shipment(2, "SHIPPED");
      await parcel(2, "SHIPPED", 41, { shipmentId: 2 });
      await shipment(3, "PROCESSING");
      await parcel(3, "IN_SHIPMENT", 41, { shipmentId: 3 });
      await shipment(4, "PENDING", { loadingDate: "2026-12-08" });
      await parcel(4, "SHIPPED", 41, { shipmentId: 4 });
      await parcel(5, "SHIPPED");
      await parcel(6, "LOST");
      await parcel(7, "IN_TRANSIT");
      await shipment(8, "OCEAN_EXPRESS");
      await parcel(8, "IN_SHIPMENT", 41, { shipmentId: 8 });
      await shipment(9, "PENDING", { warehouseId: 42 });
      await parcel(9, "SHIPPED", 41, { shipmentId: 9 });
      const inv = (await caller(11).summary({})).inventory;
      expect(inv.packages).toBe(2);
      expect(inv.reservedPackages).toBe(2);
    });
    it("counts original DB box rows once, ignores quantity and cached CBM, keeps partial/unknown measurement explicit", async () => {
      await parcel(1, "RECEIVED", 41, {
        shelfLocation: "A-03",
        arrivedBoxesJson: [{ cbm: 999 }],
      });
      await parcel(2, "PENDING_INFO", 41, {
        claimReviewStatus: "rejected",
        exceptionStatus: "damage",
      });
      await parcel(3, "PENDING_REVIEW");
      await parcel(4, "UNCLAIMED");
      await insert("package_boxes", {
        packageId: 1,
        id: 1,
        boxNumber: 1,
        length: 100,
        width: 50,
        height: 20,
        cbm: 999,
      });
      await insert("package_boxes", {
        packageId: 1,
        id: 2,
        boxNumber: 2,
        length: 12.5,
        width: 20,
        height: 40,
      });
      await insert("package_boxes", {
        packageId: 2,
        id: 3,
        boxNumber: 1,
        length: null,
        width: 10,
        height: 10,
      });
      await insert("package_boxes", {
        packageId: 3,
        id: 4,
        boxNumber: 1,
        length: "NaN",
        width: 10,
        height: 10,
      });
      const inv = (await caller(11).summary({})).inventory;
      expect(inv).toMatchObject({
        packages: 4,
        originalBoxes: 4,
        measuredBoxes: 2,
        unmeasuredBoxes: 2,
        packagesWithoutBoxes: 1,
        locatedPackages: 1,
        unlocatedPackages: 3,
        pendingInfoPackages: 1,
        pendingReviewPackages: 1,
        unclaimedPackages: 1,
        exceptionPackages: 1,
        capacityLimit: null,
      });
      expect(Number(inv.measuredCbm)).toBeCloseTo(0.11, 12);
    });
    it("zero stock and all-unknown dimensions return unknown capacity and null measured volume", async () => {
      expect((await caller(11).summary({})).inventory).toMatchObject({
        packages: 0,
        originalBoxes: 0,
        measuredCbm: null,
        capacityLimit: null,
      });
      await parcel(1, "RECEIVED");
      await insert("package_boxes", {
        packageId: 1,
        id: 1,
        length: 0,
        width: 10,
        height: 10,
      });
      expect((await caller(11).summary({})).inventory).toMatchObject({
        packages: 1,
        measuredBoxes: 0,
        unmeasuredBoxes: 1,
        measuredCbm: null,
      });
    });
    it("unauthenticated caller and actorId/scope injection are rejected; no mutations exist", async () => {
      await expect(
        createWarehouseOverviewRouter(service)
          .createCaller({ user: null } as any)
          .summary({})
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      await expect(
        caller(11).summary({ actorId: 99 } as any)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(
        Object.keys(createWarehouseOverviewRouter(service)._def.procedures)
      ).toEqual(["warehouses", "summary", "recent"]);
    });
  }
);
