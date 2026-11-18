import { z } from "zod";
export const shipmentListSorts = ["created_desc", "created_asc", "updated_desc", "progress_asc"] as const;
export type ShipmentListSort = typeof shipmentListSorts[number];
export const shipmentProgressOrder = ["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "RETURNED", "CANCELLED"] as const;
export const shipmentListQuerySchema = z.object({ page: z.number().int().min(1).max(1000000).default(1), limit: z.number().int().min(1).max(100).default(20), status: z.string().trim().min(1).max(64).optional(), sort: z.enum(shipmentListSorts).default("created_desc") }).strict();
/** REST query scalar parser rejects repeated/array/object and non-integer values. */
export function parseShipmentListHttpQuery(query: Record<string, unknown>) {
  const integer = (key: string) => { const v = query[key]; if (v === undefined) return undefined; if (typeof v !== "string" || !/^[1-9]\d*$/.test(v)) throw new Error("請確認集運清單的頁碼與排序選項"); return Number(v); };
  const scalar = (key: string) => { const v = query[key]; if (v !== undefined && typeof v !== "string") throw new Error("請確認集運清單的篩選選項"); return v as string | undefined; };
  return shipmentListQuerySchema.parse({ page: integer("page"), limit: integer("limit"), status: scalar("status"), sort: scalar("sort") });
}
