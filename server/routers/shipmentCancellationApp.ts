import type { Router, Response } from "express";
import { z } from "zod";
import { getShipmentCancellation, submitShipmentCancellation } from "../services/shipmentCancellationReview";

const idSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const keySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
const requestSchema = z.object({
  expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(500),
}).strict();
type Helpers = {
  ok: (res: Response, data: unknown, meta?: Record<string, unknown>) => unknown;
  callerError: (res: Response, error: unknown, fallback: string) => unknown;
};

/** Mounted only after the existing authenticated /api/v1 middleware. */
export function registerShipmentCancellationAppRoutes(router: Router, helpers: Helpers) {
  const invalid = (res: Response) => res.status(400).json({
    data: null, error: { code: "BAD_REQUEST", message: "取消資料不完整，請重新讀取本單後操作" }, meta: {},
  });
  router.get("/api/v1/shipments/:id/cancellation", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return invalid(res);
    try {
      return helpers.ok(res, await getShipmentCancellation(id.data, { role: "MEMBER", id: (req as any).appUser.id }));
    } catch (error) {
      return helpers.callerError(res, error, "取消進度暫時無法查詢，請稍後重新整理");
    }
  });
  router.post("/api/v1/shipments/:id/cancellation", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id);
    const input = requestSchema.safeParse(req.body);
    const key = keySchema.safeParse(req.headers["idempotency-key"]);
    if (!id.success || !input.success || !key.success) return invalid(res);
    try {
      return helpers.ok(res, await submitShipmentCancellation({
        shipmentId: id.data, ...input.data, operationKey: key.data,
      }, { role: "MEMBER", id: (req as any).appUser.id }));
    } catch (error) {
      return helpers.callerError(res, error, "取消結果暫時無法確認，請先查詢本單取消進度");
    }
  });
}
