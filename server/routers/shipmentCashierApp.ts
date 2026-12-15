import type { Router, Response } from "express";
import { z } from "zod";
import {
  shipmentCheckout,
  shipmentCheckoutOptions,
  shipmentCheckoutReceipt,
  shipmentCoinQuote,
  shipmentCoinConfirm,
  shipmentCoinReceipt,
  shipmentItemQuote, shipmentItemConfirm, shipmentItemReceipt,
} from "../services/shipmentCashier";
const idSchema = z.coerce
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);
const keySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
const seaFundingSchema=z.object({coins:z.number().int().nonnegative().max(9_000_000_000_000).optional(),inventoryId:z.string().uuid().optional(),cashCents:z.string().regex(/^(0|[1-9]\d{0,11})$/).optional()}).strict();
const checkoutSchema = z
  .object({
    method: z.enum(["transfer", "ecpay", "newebpay"]),
    seaFunding: seaFundingSchema.optional(),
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
  const coinDraft = z.object({ coins: z.number().int().positive().max(9_000_000_000_000) }).strict();
  const coinConfirm = coinDraft.extend({ expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), confirmationToken: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
  router.post("/api/v1/shipments/:id/coins/quote", async (req,res) => {
    res.set("Cache-Control","no-store, private");
    const id=idSchema.safeParse(req.params.id),body=coinDraft.safeParse(req.body);
    if(!id.success||!body.success)return invalid(res);
    try{return helpers.ok(res,await shipmentCoinQuote(id.data,(req as any).appUser.id,body.data.coins));}
    catch(error){return helpers.callerError(res,error,"小豬幣報價待確認，尚未扣幣");}
  });
  router.post("/api/v1/shipments/:id/coins/confirm", async (req,res) => {
    res.set("Cache-Control","no-store, private");
    const id=idSchema.safeParse(req.params.id),body=coinConfirm.safeParse(req.body),key=keySchema.safeParse(req.headers["idempotency-key"]);
    if(!id.success||!body.success||!key.success)return invalid(res);
    try{return helpers.ok(res,await shipmentCoinConfirm(id.data,(req as any).appUser.id,{...body.data,operationKey:key.data}));}
    catch(error){return helpers.callerError(res,error,"小豬幣結果待確認，請只查詢原收據");}
  });
  router.get("/api/v1/shipments/:id/coins/receipt",async(req,res)=>{
    res.set("Cache-Control","no-store, private");
    const id=idSchema.safeParse(req.params.id),key=req.query.key===undefined?null:keySchema.safeParse(req.query.key);
    if(!id.success||key&&!key.success)return invalid(res);
    try{return helpers.ok(res,await shipmentCoinReceipt(id.data,(req as any).appUser.id,key?.data));}
    catch(error){return helpers.callerError(res,error,"小豬幣原收據待確認");}
  });
  const itemDraft=z.object({inventoryId:z.string().uuid()}).strict();
  const itemConfirm=itemDraft.extend({expectedRevision:z.number().int().positive(),confirmationToken:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
  router.post("/api/v1/shipments/:id/benefit-item/quote",async(req,res)=>{
    res.set("Cache-Control","no-store, private");const id=idSchema.safeParse(req.params.id),body=itemDraft.safeParse(req.body);if(!id.success||!body.success)return invalid(res);
    try{return helpers.ok(res,await shipmentItemQuote(id.data,(req as any).appUser.id,body.data.inventoryId));}catch(error){return helpers.callerError(res,error,"抵用券報價待確認，尚未使用");}
  });
  router.post("/api/v1/shipments/:id/benefit-item/confirm",async(req,res)=>{
    res.set("Cache-Control","no-store, private");const id=idSchema.safeParse(req.params.id),body=itemConfirm.safeParse(req.body),key=keySchema.safeParse(req.headers["idempotency-key"]);if(!id.success||!body.success||!key.success)return invalid(res);
    try{return helpers.ok(res,await shipmentItemConfirm(id.data,(req as any).appUser.id,{...body.data,operationKey:key.data}));}catch(error){return helpers.callerError(res,error,"原抵用券結果待確認，請勿重送");}
  });
  router.get("/api/v1/shipments/:id/benefit-item/receipt",async(req,res)=>{
    res.set("Cache-Control","no-store, private");const id=idSchema.safeParse(req.params.id),key=req.query.key===undefined?null:keySchema.safeParse(req.query.key);if(!id.success||key&&!key.success)return invalid(res);
    try{return helpers.ok(res,await shipmentItemReceipt(id.data,(req as any).appUser.id,key?.data));}catch(error){return helpers.callerError(res,error,"原抵用券收據待確認");}
  });
  router.get("/api/v1/shipments/:id/checkout-options", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const id = idSchema.safeParse(req.params.id);
    const funding=req.query.seaFunding===undefined?undefined:(()=>{try{return seaFundingSchema.safeParse(JSON.parse(String(req.query.seaFunding)));}catch{return null;}})();
    if (!id.success || funding===null || funding&&!funding.success) return invalid(res);
    try {
      return helpers.ok(
        res,
        await shipmentCheckoutOptions(id.data, (req as any).appUser.id,funding?.data)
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
