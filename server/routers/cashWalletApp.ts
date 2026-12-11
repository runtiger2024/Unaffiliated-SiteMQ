import type { Router, Request, Response } from "express";
import { ZodError } from "zod";
import { cashApplyShipmentInputSchema, cashOperationReceiptInputSchema, cashOperationsInputSchema, cashPreviewShipmentInputSchema } from "../../shared/cashWallet";
import { cashWalletRouter } from "./cashWallet";
type Ports = { ok(res: Response, data: unknown): unknown; callerError(res: Response, error: unknown, fallback: string): unknown };
export function registerCashWalletAppRoutes(router: Router, ports: Ports) {
  const call = (req: Request, res: Response) => cashWalletRouter.createCaller({ user: (req as any).appUser, req, res });
  const query = (req:Request,keys:string[]) => { if(Object.keys(req.query).some(k=>!keys.includes(k))||Object.values(req.query).some(v=>typeof v!=="string"))throw new ZodError([{code:"custom",path:[],message:"Unsupported cash query"}]); };
  const error = (res: Response, e: unknown) => e instanceof ZodError
    ? res.status(400).json({data:null,error:{code:"BAD_REQUEST",message:"現金錢包資料格式無效"},meta:{}})
    : ports.callerError(res,e,"現金操作結果尚未確認，請查詢原操作收據，不要重複送出");
  const route = (fn:(req:Request,res:Response)=>Promise<unknown>) => async(req:Request,res:Response) => {
    res.setHeader("Cache-Control","no-store, private");
    try { return ports.ok(res,await fn(req,res)); } catch(e) { return error(res,e); }
  };
  router.get("/api/v1/cash-wallet",route((req,res)=>{query(req,[]);return call(req,res).balance({});}));
  router.get("/api/v1/cash-wallet/operations",route((req,res)=>{
    query(req,["limit","cursorCreatedAt","cursorId"]);
    const limit = req.query.limit === undefined ? undefined : Number(req.query.limit);
    const hasCursor = req.query.cursorCreatedAt !== undefined || req.query.cursorId !== undefined;
    const input = cashOperationsInputSchema.parse({ ...(limit === undefined ? {} : {limit}), ...(hasCursor ? {cursor:{createdAt:req.query.cursorCreatedAt,id:req.query.cursorId}} : {}) });
    return call(req,res).operations(input);
  }));
  router.post("/api/v1/shipments/:id/cash/preview",route((req,res)=>{
    query(req,[]);
    if(req.body?.shipmentId!==undefined)throw new ZodError([{code:"custom",path:[],message:"Shipment path required"}]);
    const input = cashPreviewShipmentInputSchema.parse({ ...(req.body ?? {}), shipmentId:Number(req.params.id) });
    return call(req,res).previewShipment(input);
  }));
  router.post("/api/v1/shipments/:id/cash",route((req,res)=>{
    query(req,[]);
    if (req.body?.operationKey !== undefined || req.body?.shipmentId !== undefined) throw new ZodError([{code:"custom",path:[],message:"Idempotency-Key header required"}]);
    const key = req.headers["idempotency-key"];
    const input = cashApplyShipmentInputSchema.parse({ ...(req.body ?? {}), shipmentId:Number(req.params.id), operationKey:typeof key === "string" ? key : undefined });
    return call(req,res).applyShipment(input);
  }));
  router.get("/api/v1/cash-wallet/receipt",route((req,res)=>{query(req,["key"]);return call(req,res).operationReceipt(cashOperationReceiptInputSchema.parse({operationKey:req.query.key}));}));
}
