import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  users,
  adminRoles,
  adminRoleAssignments,
  warehouses,
} from "../../drizzle/schema";
import { withTransaction } from "../db";
import { authorizeWarehouseCompletion } from "./warehouseCompletion";

export const overviewScopeInput = z
  .object({ warehouseId: z.number().int().positive().optional() })
  .strict();
export const overviewRecentInput = overviewScopeInput.extend({
  limit: z.union([z.literal(10), z.literal(20)]).default(10),
});
export type OverviewWarehouse = { id: number; code: string; name: string };
type Tx = Parameters<Parameters<typeof withTransaction>[0]>[0];
export interface WarehouseOverviewDependencies {
  transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
}

/** Preflight also rejects disabled/member/scope-only accounts when there are zero active warehouses.
 * Each actual warehouse subsequently uses the original completion READ authority, in this transaction. */
async function actorScope(tx: Tx, actorId: number) {
  const [user] = await tx
    .select()
    .from(users)
    .where(eq(users.id, actorId))
    .for("share");
  if (!user?.isActive)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "帳號已停用或不存在，請重新登入",
    });
  const roles = await tx
    .select({ permissions: adminRoles.permissions })
    .from(adminRoleAssignments)
    .innerJoin(adminRoles, eq(adminRoles.id, adminRoleAssignments.roleId))
    .where(
      and(
        eq(adminRoleAssignments.userId, actorId),
        eq(adminRoles.isActive, true)
      )
    )
    .for("share");
  const permissions = new Set<string>([
    ...(user.permissions ?? []),
    ...roles.flatMap(
      (r: { permissions: string[] | null }) => r.permissions ?? []
    ),
  ]);
  const full = user.role === "admin" || permissions.has("super_admin");
  if (
    !full &&
    !["warehouse_scan", "warehouse_find", "packages"].some(p =>
      permissions.has(p)
    )
  ) {
    throw new TRPCError({ code: "FORBIDDEN", message: "沒有倉庫總覽讀取權限" });
  }
  const ids = Array.from(permissions)
    .filter(p => /^warehouse_scope:[1-9]\d*$/.test(p))
    .map(p => Number(p.split(":")[1]));
  const rows: OverviewWarehouse[] =
    full || ids.length
      ? await tx
          .select({
            id: warehouses.id,
            name: warehouses.name,
            code: warehouses.code,
          })
          .from(warehouses)
          .where(
            and(
              eq(warehouses.isActive, true),
              full ? undefined : inArray(warehouses.id, ids)
            )
          )
          .orderBy(asc(warehouses.code), asc(warehouses.id))
      : [];
  for (const row of rows)
    await authorizeWarehouseCompletion(tx, actorId, row.id, false);
  return rows;
}
async function selectedScope(tx: Tx, actorId: number, warehouseId?: number) {
  const rows = await actorScope(tx, actorId);
  if (warehouseId !== undefined) {
    // Exact read authority is checked even for arbitrary input, never silently falling back to all.
    await authorizeWarehouseCompletion(tx, actorId, warehouseId, false);
    if (!rows.some(w => w.id === warehouseId))
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "此倉不在目前授權範圍",
      });
  }
  const selected =
    warehouseId === undefined ? rows : rows.filter(w => w.id === warehouseId);
  return { rows, selected, ids: selected.map(w => w.id) };
}

/** Package SHIPPED alone is NOT evidence of departure: the original shipment create reserves
 * parcels with this legacy status before payment. Only a same-warehouse, same-owner pre-departure
 * shipment permits that reserved parcel into stock. Standalone SHIPPED is always excluded.
 * Status/counters are package facts; LOST is unresolved physical stock and is excluded. */
export function inventoryCte(ids: number[]) {
  return sql`WITH stock AS (
    SELECT p.* FROM packages p LEFT JOIN shipments s ON s.id=p."shipmentId"
    WHERE p."warehouseId" IN (${sql.join(
      ids.map(id => sql`${id}`),
      sql`, `
    )})
      AND (
        (p."shipmentId" IS NULL AND p.status IN ('RECEIVED','ARRIVED','UNCLAIMED','PENDING_INFO','PENDING_REVIEW','RETURNED'))
        OR (p.status IN ('RECEIVED','ARRIVED','IN_SHIPMENT','SHIPPED') AND s.id IS NOT NULL
          AND s."warehouseId"=p."warehouseId" AND s."userId"=p."userId"
          AND s.status IN ('PENDING_PAYMENT','AWAITING_REVIEW','PENDING','OCEAN_EXPRESS')
          AND s."loadingDate" IS NULL AND s."containerDate" IS NULL
          AND s."deliveredAt" IS NULL AND s."completedAt" IS NULL)
      )
  ), original_boxes AS (
    SELECT b.*, (b.length > 0 AND b.width > 0 AND b.height > 0
      AND b.length::text NOT IN ('NaN','Infinity','-Infinity')
      AND b.width::text NOT IN ('NaN','Infinity','-Infinity')
      AND b.height::text NOT IN ('NaN','Infinity','-Infinity')) AS measured
    FROM package_boxes b JOIN stock p ON p.id=b."packageId"
  )`;
}
export type WarehouseInventory = {
  packages: number;
  originalBoxes: number;
  packagesWithoutBoxes: number;
  locatedPackages: number;
  unlocatedPackages: number;
  reservedPackages: number;
  unclaimedPackages: number;
  pendingInfoPackages: number;
  pendingReviewPackages: number;
  exceptionPackages: number;
  measuredBoxes: number;
  unmeasuredBoxes: number;
  measuredCbm: string | null;
  capacityLimit: null;
};
export function emptyInventory(): WarehouseInventory {
  return {
    packages: 0,
    originalBoxes: 0,
    packagesWithoutBoxes: 0,
    locatedPackages: 0,
    unlocatedPackages: 0,
    reservedPackages: 0,
    unclaimedPackages: 0,
    pendingInfoPackages: 0,
    pendingReviewPackages: 0,
    exceptionPackages: 0,
    measuredBoxes: 0,
    unmeasuredBoxes: 0,
    measuredCbm: null,
    capacityLimit: null,
  };
}
const resultRows = (result: unknown) =>
  (result as { rows: Record<string, unknown>[] }).rows;
async function inventory(tx: Tx, ids: number[]): Promise<WarehouseInventory> {
  if (!ids.length) return emptyInventory();
  const [r] = resultRows(
    await tx.execute(sql`${inventoryCte(ids)} SELECT
    (SELECT count(*) FROM stock) AS packages,
    (SELECT count(*) FROM original_boxes) AS "originalBoxes",
    (SELECT count(*) FROM stock p WHERE NOT EXISTS (SELECT 1 FROM original_boxes b WHERE b."packageId"=p.id)) AS "packagesWithoutBoxes",
    (SELECT count(*) FROM stock WHERE nullif(trim("shelfLocation"),'') IS NOT NULL) AS "locatedPackages",
    (SELECT count(*) FROM stock WHERE nullif(trim("shelfLocation"),'') IS NULL) AS "unlocatedPackages",
    (SELECT count(*) FROM stock WHERE "shipmentId" IS NOT NULL) AS "reservedPackages",
    (SELECT count(*) FROM stock WHERE status='UNCLAIMED') AS "unclaimedPackages",
    (SELECT count(*) FROM stock WHERE status='PENDING_INFO' OR "claimReviewStatus" IN ('pending_info','rejected')) AS "pendingInfoPackages",
    (SELECT count(*) FROM stock WHERE status='PENDING_REVIEW' OR "claimReviewStatus"='pending_review') AS "pendingReviewPackages",
    (SELECT count(*) FROM stock WHERE nullif(trim("exceptionStatus"),'') IS NOT NULL OR "claimReviewStatus"='rejected') AS "exceptionPackages",
    (SELECT count(*) FROM original_boxes WHERE measured IS TRUE) AS "measuredBoxes",
    (SELECT count(*) FROM original_boxes WHERE measured IS NOT TRUE) AS "unmeasuredBoxes",
    (SELECT sum(length::numeric * width::numeric * height::numeric / 1000000) FILTER (WHERE measured IS TRUE) FROM original_boxes) AS "measuredCbm"`)
  );
  const output = emptyInventory();
  for (const key of Object.keys(output) as (keyof WarehouseInventory)[]) {
    if (key !== "capacityLimit" && key !== "measuredCbm")
      (output[key] as number) = Number(r[key] ?? 0);
  }
  output.measuredCbm = r.measuredCbm == null ? null : String(r.measuredCbm);
  return output;
}
export type WarehouseRecentRow = {
  auditId: number;
  packageId: number;
  warehouseId: number;
  warehouseName: string;
  trackingNumber: string;
  productName: string;
  shelfLocation: string | null;
  scannedAt: string;
  action: string;
};
async function recent(
  tx: Tx,
  ids: number[],
  limit: number
): Promise<WarehouseRecentRow[]> {
  if (!ids.length) return [];
  // Audit details is legacy text, not always valid JSON. Never cast unvalidated text.
  // Audit target joins the currently scoped original package; no member/contact/actor PII is exposed.
  const rows = resultRows(
    await tx.execute(sql`SELECT a.id AS "auditId", p.id AS "packageId", p."warehouseId",
    w.name AS "warehouseName", p."trackingNumber", p."productName", p."shelfLocation", a."createdAt" AS "scannedAt", a.action
    FROM activity_logs a JOIN packages p ON a."targetId"=p.id::text
    JOIN warehouses w ON w.id=p."warehouseId"
    WHERE p."warehouseId" IN (${sql.join(
      ids.map(id => sql`${id}`),
      sql`, `
    )})
      AND a.action IN ('SCAN_IN_PACKAGE','CREATE_AND_SCAN_IN')
      AND a."createdAt" <= CURRENT_TIMESTAMP
    ORDER BY a."createdAt" DESC, a.id DESC LIMIT ${limit}`)
  );
  return rows.map(r => ({
    auditId: Number(r.auditId),
    packageId: Number(r.packageId),
    warehouseId: Number(r.warehouseId),
    warehouseName: String(r.warehouseName),
    trackingNumber: String(r.trackingNumber),
    productName: String(r.productName),
    shelfLocation: r.shelfLocation == null ? null : String(r.shelfLocation),
    scannedAt: new Date(r.scannedAt as string | Date).toISOString(),
    action: String(r.action),
  }));
}
export function createWarehouseOverviewService(
  deps: WarehouseOverviewDependencies = {
    transaction: run => withTransaction(run),
  }
) {
  return {
    warehouses: (actorId: number) =>
      deps.transaction(async tx => ({
        actorId,
        warehouses: await actorScope(tx, actorId),
      })),
    summary: (actorId: number, raw: unknown) =>
      deps.transaction(async tx => {
        const input = overviewScopeInput.parse(raw);
        const scope = await selectedScope(tx, actorId, input.warehouseId);
        return {
          actorId,
          warehouseId: input.warehouseId ?? null,
          warehouses: scope.selected,
          inventory: await inventory(tx, scope.ids),
        };
      }),
    recent: (actorId: number, raw: unknown) =>
      deps.transaction(async tx => {
        const input = overviewRecentInput.parse(raw);
        const scope = await selectedScope(tx, actorId, input.warehouseId);
        return {
          actorId,
          warehouseId: input.warehouseId ?? null,
          limit: input.limit,
          rows: await recent(tx, scope.ids, input.limit),
        };
      }),
  };
}
export const warehouseOverviewService = createWarehouseOverviewService();
