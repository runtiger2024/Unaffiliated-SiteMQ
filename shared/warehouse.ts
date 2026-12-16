import { z } from "zod";

export const warehouseIdSchema = z.number().int().positive();
export const revisionSchema = z.number().int().positive();
export const warehouseSaveSchema = z.object({
  id: warehouseIdSchema.optional(),
  expectedRevision: revisionSchema.optional(),
  code: z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/).transform(v => v.toUpperCase()),
  name: z.string().trim().min(1).max(128),
  recipient: z.string().trim().min(1).max(128),
  phone: z.string().trim().min(1).max(32),
  postalCode: z.string().trim().max(16).default(""),
  address: z.string().trim().min(1).max(2000),
  isActive: z.boolean().default(true),
  iconUrl: z.string().url("圖標上傳網址無效").max(2048).nullable().optional(),
  iconUploadToken: z.string().max(4096).optional(),
}).strict().superRefine((v, ctx) => {
  if (v.id !== undefined && v.expectedRevision === undefined) ctx.addIssue({ code: "custom", path: ["expectedRevision"], message: "請重新讀取倉庫資料後再儲存" });
  if (v.id === undefined && v.expectedRevision !== undefined) ctx.addIssue({ code: "custom", path: ["expectedRevision"], message: "新增倉庫不需版本編號" });
});
export const warehouseInputs = {
  list: z.void(),
  adminList: z.void(),
  save: warehouseSaveSchema,
  setActive: z.object({ id: warehouseIdSchema, isActive: z.boolean(), expectedRevision: revisionSchema }).strict(),
  setDefault: z.object({ id: warehouseIdSchema, expectedRevision: revisionSchema }).strict(),
  assignLegacyPackage: z.object({ packageId: warehouseIdSchema, warehouseId: warehouseIdSchema, expectedRevision: revisionSchema, reason: z.string().trim().min(1).max(1000) }).strict(),
} as const;

/** Public fields intentionally exclude admin audit metadata. ISO dates are UTC. */
export interface WarehouseIdentity {
  id: number;
  code: string;
  name: string;
  iconUrl?: string | null;
}
export interface PublicWarehouse extends WarehouseIdentity {
  id: number;
  code: string;
  name: string;
  recipient: string;
  phone: string;
  postalCode: string;
  address: string;
  isDefault: boolean;
}
export interface WarehouseDTO extends PublicWarehouse {
  isActive: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export type WarehouseSnapshot = PublicWarehouse;
export type WarehouseSaveInput = z.input<typeof warehouseSaveSchema>;
export type WarehouseInputs = { [K in keyof typeof warehouseInputs]: z.input<(typeof warehouseInputs)[K]> };
export interface WarehouseOutputs {
  list: PublicWarehouse[];
  adminList: WarehouseDTO[];
  save: WarehouseDTO;
  setActive: WarehouseDTO;
  setDefault: WarehouseDTO;
  assignLegacyPackage: { success: true; packageId: number; warehouseId: number };
}
export type WarehouseAPI = { [K in keyof WarehouseInputs]: (input: WarehouseInputs[K]) => Promise<WarehouseOutputs[K]> };

export function publicWarehouse(row: PublicWarehouse): PublicWarehouse {
  return { id: row.id, code: row.code, name: row.name, recipient: row.recipient, phone: row.phone, postalCode: row.postalCode, address: row.address, isDefault: row.isDefault, ...(row.iconUrl !== undefined ? { iconUrl: row.iconUrl } : {}) };
}
/** null is legacy, never silently the new default. All-legacy remains compatible. */
export function assertSameWarehouse(ids: readonly (number | null | undefined)[]): number | null {
  if (ids.length === 0) throw new Error("請選擇包裹");
  const normalized = ids.map(id => id ?? null);
  if (normalized.some(id => id !== null && (!Number.isSafeInteger(id) || id <= 0))) throw new Error("倉庫資料無效");
  const first = normalized[0];
  if (normalized.some(id => id !== first)) throw new Error("包裹倉庫不同或尚未確認，請聯絡客服確認");
  return first;
}
export function assertWarehouseCanDeactivate(input: { isDefault: boolean; activeProducts: number; openOrders: number; openPackages: number; openShipments?: number }): void {
  if (input.isDefault) throw new Error("請先變更預設倉庫");
  if ([input.activeProducts, input.openOrders, input.openPackages, input.openShipments ?? 0].some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error("倉庫關聯資料無效");
  if (input.activeProducts || input.openOrders || input.openPackages || input.openShipments) throw new Error("倉庫仍有上架商品或未完成作業，無法停用");
}
export function assertRevision(actual: number, expected: number): void {
  if (!Number.isSafeInteger(actual) || actual < 1 || actual !== expected) throw new Error("資料已更新，請重新讀取後再操作");
}
