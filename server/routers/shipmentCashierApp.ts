import type { Router, Response } from "express";
import { z } from "zod";
import {
  shipmentCheckout,
  shipmentCheckoutOptions,
  shipmentCheckoutReceipt,
} from "../services/shipmentCashier";
const idSchema = z.coerce
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);
const keySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
const checkoutSchema = z
  .object({
    method: z.enum(["ecpay", "newebpay"]),
    expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    confirmationToken: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
type Helpers = {
  ok: (res: Response, data: unknown, meta?: Record<string, unknown>) => unknown;
  callerError: (res: Response, error: unknown, fallback: string) => unknown;
};
export function registerShipmentCashierAppRoutes(
  router: Router,
  helpers: Helpers
) {
  const invalid = (res: Response) =>
    res
      .status(400)
      .json({
        data: null,
        error: { code: "BAD_REQUEST", message: "付款確認資料無效" },
        meta: {},
      });
  router.get("/api/v1/shipments/:id/checkout-options", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return invalid(res);
    try {
      return helpers.ok(
        res,
        await shipmentCheckoutOptions(id.data, (req as any).appUser.id)
      );
    } catch (error) {
      return helpers.callerError(
        res,
        error,
        "收銀台暫時無法確認，請勿重複付款"
      );
    }
  });
  router.post("/api/v1/shipments/:id/checkout", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id),
      body = checkoutSchema.safeParse(req.body),
      key = keySchema.safeParse(req.headers["idempotency-key"]);
    if (!id.success || !body.success || !key.success) return invalid(res);
    try {
      return helpers.ok(
        res,
        await shipmentCheckout(id.data, (req as any).appUser.id, {
          ...body.data,
          operationKey: key.data,
        })
      );
    } catch (error) {
      return helpers.callerError(
        res,
        error,
        "付款結果尚未確認，請只查詢原付款紀錄"
      );
    }
  });
  router.get("/api/v1/shipments/:id/checkout-receipt", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id),
      key = keySchema.safeParse(req.query.key);
    if (!id.success || !key.success) return invalid(res);
    try {
      return helpers.ok(
        res,
        await shipmentCheckoutReceipt(
          id.data,
          (req as any).appUser.id,
          key.data
        )
      );
    } catch (error) {
      return helpers.callerError(
        res,
        error,
        "原付款結果尚未確認，請勿再次送出"
      );
    }
  });
}
