import { z } from "zod";
const id = z.number().int().positive();
const revision = z.number().int().min(0).max(2147483646);
export const warehousePackageSearchInput = z.object({ warehouseId: id, keyword: z.string().trim().min(1, "請輸入會員編號、姓名或物流單號").max(128), field: z.enum(["all", "memberNo", "name", "tracking"]).default("all"), page: z.number().int().min(1).max(100000).default(1), limit: z.number().int().min(1).max(50).default(20) }).strict();
export const pickingSubjectInput = z.object({ warehouseId: id, shipmentId: id }).strict();
export const pickingReceiptInput = pickingSubjectInput.extend({ operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/) }).strict();
export const pickingWriteInput = pickingReceiptInput.extend({ expectedRevision: id, expectedTaskRevision: revision, action: z.enum(["CREATE", "SCAN", "MANUAL_CONFIRM", "MISSING", "COMPLETE"]), boxId: id.optional(), scannedCode: z.string().trim().min(1).max(128).optional(), physicallyChecked: z.literal(true).optional(), reason: z.string().trim().min(4).max(500).optional() }).strict().superRefine((v, ctx) => {
  if (["SCAN", "MANUAL_CONFIRM", "MISSING"].includes(v.action) && !v.boxId) ctx.addIssue({ code: "custom", message: "請先選擇原箱" });
  if (v.action === "SCAN" && !v.scannedCode) ctx.addIssue({ code: "custom", message: "請掃描原箱條碼" });
  if (v.action === "MANUAL_CONFIRM" && (!v.physicallyChecked || !v.reason)) ctx.addIssue({ code: "custom", message: "請明確確認已找到實物，並填寫核對說明" });
  if (v.action === "MISSING" && !v.reason) ctx.addIssue({ code: "custom", message: "請填寫缺件情況" });
  if (["CREATE", "COMPLETE"].includes(v.action) && (v.boxId || v.scannedCode || v.physicallyChecked || v.reason)) ctx.addIssue({ code: "custom", message: "此操作不能附帶逐箱核對資料" });
  if (v.action !== "SCAN" && v.scannedCode || v.action !== "MANUAL_CONFIRM" && v.physicallyChecked) ctx.addIssue({ code: "custom", message: "核對方式與資料不一致" });
});
export type PickingWriteInput = z.infer<typeof pickingWriteInput>;
export interface PickingBox { boxId: number; packageId: number; trackingNumber: string; sourceBoxNumber: number; label: string; state: "PENDING" | "CONFIRMED" | "MISSING"; method: "SCAN" | "MANUAL" | null; actorId: number | null; checkedAt: string | null; reason: string | null }
export interface PickingTask { shipmentId: number; shipmentNo: string; ownerId: number; warehouseId: number; parentRevision: number; revision: number; snapshotHash: string; state: "OPEN" | "COMPLETED"; boxes: PickingBox[]; createdBy: number; createdAt: string; completedBy: number | null; completedAt: string | null }
export interface PickingReceipt { state: "CONFIRMED"; task: PickingTask; committedAt: string; replayed: boolean }
