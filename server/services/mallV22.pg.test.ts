import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";
import { createHTTPServer } from "@trpc/server/adapters/standalone";
import express from "express";
import { router } from "../_core/trpc";
import { createTransport } from "../../../app/src/api/transport";
import {
  createMallPaymentApi,
  createMallPaymentController,
} from "../../../app/src/lib/mall/paymentController";
import { createSessionManager } from "../../../app/src/auth/session";
import * as s from "../../drizzle/schema";
const seams = vi.hoisted(() => ({
  getDb: vi.fn(),
  withTransaction: vi.fn(),
  getSettingByKey: vi.fn(),
  getUserPermissions: vi.fn(async (id: number) => id === 3 ? ["invoices", "super_admin", "mall_orders"] : []),
  queryTrade: vi.fn(),
  queryNeweb: vi.fn(),
  queryNewebCredit: vi.fn(),
  refundNeweb: vi.fn(),
  queryEcpayCredit: vi.fn(),
  refundEcpay: vi.fn(),
  issue: vi.fn(async () => ({
    code: 0,
    invoice_number: "AB12345678",
    invoice_date: "20261214",
  })),
  lookup: vi.fn(async () => ({ code: 71 })),
}));
vi.mock("../db", () => seams);
vi.mock("./ecpay", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryTrade: seams.queryTrade,
  creditCardRefund: seams.refundEcpay,
}));
vi.mock("./newebpay", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryOriginalNewebpayPayment: seams.queryNeweb,
  queryOriginalNewebpayCredit: seams.queryNewebCredit,
  refundOriginalNewebpayCredit: seams.refundNeweb,
}));
vi.mock("./ecpayRefundQuery", async importOriginal => ({
  ...(await importOriginal<any>()),
  queryOriginalCredit: seams.queryEcpayCredit,
}));
vi.mock("./amego", async importOriginal => ({
  ...(await importOriginal<any>()),
  issueMallInvoiceExact: seams.issue,
  queryMallInvoiceExact: seams.lookup,
}));
import {
  createMallCheckoutPaymentService,
  mallCheckoutPayments,
  readMallCheckoutIntentTx,
  type MallPaymentAdapter,
} from "./mallCheckoutPayment";
import { mallRouter } from "../routers/mall";
import { mallAdminRouter } from "../routers/mallAdmin";
import { mallPaymentHttpRouter } from "../routers/mallPaymentHttp";
import { generateCheckMacValue } from "./ecpay";
import { encryptAES, buildTradeSha } from "./newebpay";
import { installMallDeductionFunding } from "./mallDeductionPolicy";
import { createMallDeductionService } from "./mallDeductions";
import {
  cancel,
  recordRefund,
  reviewReturn,
  expireMallOrders,
} from "./mallReturns";
import { reviewPayment } from "./mallPayments";
import { postPiggyCoinLedgerTx } from "./piggyCoinsFunding";
const root = new URL("../../../", import.meta.url).pathname,
  dir = `${root}tests/mall-v22/pgdata`;
if (process.env.MALL_V2_OWNED_PG !== "1" || process.env.MALL_V2_PG_PORT !== "56521" || process.env.MALL_V2_PG_DIR !== dir) throw Error("V22_OWNED_PG_56521_REQUIRED");
const pool = new Pool({
    connectionString: `postgresql://ubuntu@127.0.0.1:56521/postgres`,
    max: 8,
    options: "-c statement_timeout=15000 -c lock_timeout=8000",
  }),
  db = drizzle(pool);
const tableNames = [
  "adminRoles",
  "adminRoleAssignments",
  "users",
  "wallets",
  "transactions",
  "mallOrders",
  "mallPayments",
  "mallOrderItems",
  "mallFulfillmentGroups",
  "mallExtraChargeQuotes",
  "mallReturns",
  "mallOrderEvents",
  "mallSkus",
  "mallProducts",
  "notifications",
  "notificationOutbox",
  "systemSettings",
  "invoices",
  "shipments",
  "payments",
  "packages",
  "mallInvoiceIntents",
  "activityLogs",
  "paymentProofEvents",
];
function fixtureDDL() {
  const dialect = new PgDialect(),
    names = new Map<string, string[]>();
  let text = "";
  for (const name of tableNames)
    for (const c of getTableConfig((s as any)[name]).columns) {
      const e = (c as any).enum;
      if (e) names.set(e.enumName, e.enumValues);
    }
  for (const [name, values] of names)
    text += `CREATE TYPE "${name}" AS ENUM (${values.map(v => `'${v}'`).join(",")});\n`;
  for (const name of tableNames) {
    const cfg = getTableConfig((s as any)[name]);
    text += `CREATE TABLE "${cfg.name}" (${cfg.columns
      .map(c => {
        let def = "";
        if (c.default !== undefined) {
          const d = c.default;
          def =
            " DEFAULT " +
            (d && typeof d === "object" && "queryChunks" in d
              ? dialect.sqlToQuery(d as any).sql
              : typeof d === "string"
                ? `'${d.replaceAll("'", "''")}'`
                : typeof d === "object"
                  ? `'${JSON.stringify(d)}'`
                  : JSON.stringify(d));
        }
        return `"${c.name}" ${c.getSQLType()}${c.primary ? " PRIMARY KEY" : ""}${c.notNull ? " NOT NULL" : ""}${def}`;
      })
      .join(",")});\n`;
  }
  return text;
}
let sequence = 0;
async function fixture(amount = "200.00") {
  const [o] = await db
    .insert(s.mallOrders)
    .values({
      userId: 1,
      orderNo: `MALL-V2-SYNTHETIC-${++sequence}`,
      idempotencyKey: `synthetic_v2_${sequence}`,
      requestHash: "a".repeat(64),
      amount,
      invoiceSnapshot: { type: "PERSONAL", buyerName: "Synthetic" } as any,
    })
    .returning();
  const [p] = await db
    .insert(s.mallPayments)
    .values({ orderId: o.id, userId: 1, purpose: "BASE", amount })
    .returning();
  const [g] = await db
    .insert(s.mallFulfillmentGroups)
    .values({
      orderId: o.id,
      warehouseId: 1,
      deliveryMode: "WAREHOUSE",
      saleMode: "IN_STOCK",
      warehouseSnapshot: {} as any,
      extraChargeStatus: "NOT_REQUIRED",
    })
    .returning();
  const [item] = await db
    .insert(s.mallOrderItems)
    .values({
      orderId: o.id,
      groupId: g.id,
      productId: 1,
      skuId: 1,
      quantity: 1,
      warehouseId: 1,
      deliveryMode: "WAREHOUSE",
      saleMode: "IN_STOCK",
      unitPrice: amount,
      lineTotal: amount,
      snapshot: { productName: "Original 商品", skuCode: "ORIGINAL-SKU", color: "藍", size: "M", style: "原規格", unitPrice: amount, warehouse: {id:1,name:"Original 倉",code:"ORI"} } as any,
    })
    .returning();
  return { o, p, g, item };
}
async function setting(key: string, value: unknown) {
  const [old] = await db
    .select()
    .from(s.systemSettings)
    .where(eq(s.systemSettings.key, key));
  if (old)
    await db
      .update(s.systemSettings)
      .set({ value: value as any })
      .where(eq(s.systemSettings.id, old.id));
  else await db.insert(s.systemSettings).values({ key, value: value as any });
}
const features = {
  onlinePaymentsEnabled: true,
  ecpayEnabled: true,
  newebpayEnabled: true,
  ecpayFeeRate: "0.030000",
  newebpayFeeRate: "0.025000",
  // Isolated provider fixtures only. Production never receives this setting.
  mallEcpayCompletionVerified: true,
};
const caller = (id = 1) =>
  mallRouter.createCaller({
    user: { id, isActive: true },
    req: {},
    res: {},
  } as any);
async function input(
  f: Awaited<ReturnType<typeof fixture>>,
  gateway: "ecpay" | "newebpay" = "newebpay"
) {
  const q = await caller().checkoutPaymentQuote({
    orderId: f.o.id,
    paymentId: f.p.id,
    gateway,
  });
  expect(q.enabled, q.reason ?? "disabled").toBe(true);
  return {
    orderId: f.o.id,
    paymentId: f.p.id,
    gateway,
    expectedRevision: q.revision,
    quoteHash: q.quoteHash!,
    operationKey: `mall_v2_original_${f.o.id}`,
  };
}
async function original(f: Awaited<ReturnType<typeof fixture>>) {
  return db.transaction(async tx =>
    readMallCheckoutIntentTx(
      tx as any,
      (
        await db.select().from(s.mallOrders).where(eq(s.mallOrders.id, f.o.id))
      )[0],
      (
        await db
          .select()
          .from(s.mallPayments)
          .where(eq(s.mallPayments.id, f.p.id))
      )[0]
    )
  );
}
async function funded(f: Awaited<ReturnType<typeof fixture>>) {
  const service = createMallDeductionService(db as any),
    q = await service.quote(1, {
      orderId: f.o.id,
      cashCents: "1000",
      coins: "100",
    });
  expect(q.eligible).toBe(true);
  return service.confirm(1, {
    orderId: f.o.id,
    cashCents: "1000",
    coins: "100",
    expectedRevision: q.revision,
    confirmationToken: q.confirmationToken!,
    operationKey: `mall_v2_funding_${f.o.id}`,
  });
}
beforeAll(async () => {
  expect(process.env.MALL_V2_OWNED_PG).toBe("1");
  expect(process.env.DATABASE_URL ?? "").toBe("");
  expect((await pool.query("SHOW data_directory")).rows[0].data_directory).toBe(
    dir
  );
  expect(
    (await pool.query("SHOW server_version_num")).rows[0].server_version_num
  ).toBe("170012");
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await pool.query(fixtureDDL());
  await pool.query(
    'CREATE UNIQUE INDEX mall_v2_event_unique ON mall_order_events("orderId","dedupeKey")'
  );
  await pool.query(readFileSync(`${root}drafts/mall-deductions.sql`, "utf8"));
  await pool.query(readFileSync(`${root}drafts/piggy-coins.sql`, "utf8"));
  await db.insert(s.users).values([
    { id: 1, openId: "SYNTHETIC_MALL_V2", isActive: true },
    { id: 2, openId: "OTHER_SYNTHETIC_MALL_V2", isActive: true },
    { id: 3, openId: "SYNTHETIC_FINANCE", role: "admin", isActive: true },
    {
      id: 4,
      openId: "SYNTHETIC_INACTIVE_FINANCE",
      role: "admin",
      isActive: false,
    },
    { id: 5, openId: "SYNTHETIC_WAREHOUSE", role: "user", isActive: true },
  ]);
  await db
    .insert(s.wallets)
    .values({ userId: 1, balance: "1000.00", points: "123.45" });
  await db.insert(s.mallSkus).values({
    id: 1,
    productId: 1,
    skuCode: "synthetic",
    combinationKey: "synthetic",
    warehousePrice: "200.00",
    directPrice: "200.00",
    saleMode: "IN_STOCK",
    stockOnHand: 100,
    stockReserved: 100,
    warehouseId: 1,
  } as any);
  await db.transaction(tx =>
    postPiggyCoinLedgerTx(tx as any, {
      userId: 1,
      deltaCoins: 10000,
      kind: "SYNTHETIC_TEST",
      businessKey: "synthetic:mall:v2:grant",
    })
  );
  await setting("feature_config", features);
  await setting("bank_info", {
    bankName: "Synthetic",
    branchName: "Synthetic",
    accountNumber: "SYNTHETIC",
    accountName: "Synthetic",
  });
  await setting("amego_company_ban", "12345678");
  await setting("mall_deductions_policy", {
    version: 1,
    enabled: true,
    maxCoinDiscountBps: 10000,
  });
  await pool.query(
    "UPDATE piggy_coin_policy SET enabled=true,effective_at=now()-interval '1 minute' WHERE id=1"
  );
  for (const [key, value] of Object.entries({
    ecpay_merchant_id: "SYNTHETIC",
    ecpay_hash_key: "SYNTHETIC_ECPAY_KEY",
    ecpay_hash_iv: "SYNTHETIC_ECPAY_IV",
    ecpay_mode: "test",
    newebpay_merchant_id: "MS12345678",
    newebpay_hash_key: "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
    newebpay_hash_iv: "IIIIIIIIIIIIIIII",
    newebpay_mode: "test",
  }))
    await setting(key, value);
  seams.getDb.mockResolvedValue(db);
  seams.withTransaction.mockImplementation((fn: any) => db.transaction(fn));
  seams.getSettingByKey.mockImplementation(
    async (key: string) =>
      (
        await db
          .select()
          .from(s.systemSettings)
          .where(eq(s.systemSettings.key, key))
      )[0]
  );
  installMallDeductionFunding();
});
afterAll(async () => {
  await pool.end();
});
const admin = (id = 3, role = "admin") => mallAdminRouter.createCaller({user:{id,role,isActive:true},req:{},res:{}} as any);
it('V22 新商城 options 完全沒有 ecpay，即使驗證 flag=true', async () => {
  const f = await fixture();
  const r = await caller().checkoutPaymentOptions({orderId:f.o.id,paymentId:f.p.id});
  expect(r.options.map(q=>q.gateway)).toEqual(['transfer','newebpay']);
  const q = await caller().checkoutPaymentQuote({orderId:f.o.id,paymentId:f.p.id,gateway:'ecpay'});
  expect(q.enabled).toBe(false);
  await expect(caller().checkoutPaymentCreate({orderId:f.o.id,paymentId:f.p.id,gateway:'ecpay',operationKey:`archived_ecpay_${f.o.id}`,expectedRevision:q.revision,quoteHash:q.quoteHash ?? 'a'.repeat(64)})).rejects.toThrow();
});
it('V22 本人申請與管理駁回走真 router/service/PG，保 owner 與申請冪等', async () => {
  const f = await fixture();
  await expect(caller(2).requestReturn({orderId:f.o.id,reason:'不屬於本人'})).rejects.toThrow();
  const ret = await caller().requestReturn({orderId:f.o.id,reason:'規格不合'});
  expect(ret.status).toBe('REQUESTED');
  expect((await caller().requestReturn({orderId:f.o.id,reason:'規格不合'})).id).toBe(ret.id);
  await expect(admin(5,'user').reviewReturn({returnId:ret.id,approved:false,reason:'倉庫不可審核'})).rejects.toThrow();
  const rejected = await admin().reviewReturn({returnId:ret.id,approved:false,reason:'說明不完整'});
  expect(rejected.status).toBe('REJECTED');
  expect((await db.select().from(s.mallOrders).where(eq(s.mallOrders.id,f.o.id)))[0].status).toBe('OPEN');
});
function creditSnapshot(i:NonNullable<Awaited<ReturnType<typeof original>>>,complete=false) {
 return {merchantId:i.merchantId,mode:i.mode,merchantTradeNo:i.merchantTradeNo,tradeNo:i.tradeNo!,paidMoneyCents:Number(i.totalPaidCents),paymentType:'CREDIT' as const,paymentMethod:'CREDIT',installment:0,tradeStatus:complete?'6':'1',closeStatus:'3',closeMoneyCents:Number(i.totalPaidCents),backStatus:complete?'3':'0',backBalanceMoneyCents:complete?0:Number(i.totalPaidCents),responseHash:(complete?'b':'a').repeat(64)};
}
async function paidReturn(approve=true,invoice=false) {
 const f=await fixture();const funding=await funded(f);const i=await input(f);await caller().checkoutPaymentCreate(i);const intent=(await original(f))!;
 if(!invoice)await setting('amego_company_ban',null);
 try{await mallCheckoutPayments.confirm(intent,{outcome:'PAID',merchantId:intent.merchantId,mode:intent.mode,key:intent.merchantTradeNo,amountCents:intent.totalPaidCents,tradeNo:`TRADE_V22_${f.o.id}`});}finally{await setting('amego_company_ban','12345678');}
 const ret=await caller().requestReturn({orderId:f.o.id,reason:'V22 真本人申請，核准後才可退款'});
 if(approve)await admin().reviewReturn({returnId:ret.id,approved:true,reason:'已核對原購買與未出貨品項'});
 const status=await admin().refundOriginalStatus({orderId:f.o.id,paymentId:f.p.id});
 const data={orderId:f.o.id,paymentId:f.p.id,returnId:ret.id,operationKey:`mall_original_return_${f.o.id}_${f.p.id}_${ret.id}`,expectedRevision:status.expectedRevision,reason:'V22 原含費全額退款'};
 return {...f,funding,ret,data,intent:(await original(f))!};
}
const receiptInput=(f:Awaited<ReturnType<typeof paidReturn>>)=>({orderId:f.o.id,paymentId:f.p.id,returnId:f.ret.id,operationKey:f.data.operationKey});
async function releaseCount(orderId:number){return Number((await pool.query("SELECT count(*) FROM mall_deduction_operations WHERE \"orderId\"=$1 AND kind='RELEASE'",[orderId])).rows[0].count);}
it('V22 新申請未核准不得派送；owner/倉庫/停用財務不得退款',async()=>{
 const f=await paidReturn(false);seams.refundNeweb.mockClear();
 await expect(admin().refundOriginal(f.data)).rejects.toThrow('APPROVED_RETURN');
 await expect(admin(1).refundOriginal(f.data)).rejects.toThrow('FINANCE_REQUIRED');
 await expect(admin(4).refundOriginal(f.data)).rejects.toThrow('FINANCE_REQUIRED');
 await expect(admin(5,'user').refundOriginal(f.data)).rejects.toThrow();
 expect(seams.refundNeweb).not.toHaveBeenCalled();
});
it('V22 真申請核准後含費原派送 timeout 耐久 UNKNOWN，重建 service/改 key 不可重送',async()=>{
 const f=await paidReturn();seams.queryNewebCredit.mockReset().mockResolvedValue(creditSnapshot(f.intent));seams.refundNeweb.mockReset().mockRejectedValue(Error('synthetic timeout'));
 expect((await admin().refundOriginal(f.data)).state).toBe('UNKNOWN');
 expect(seams.refundNeweb).toHaveBeenCalledTimes(1);expect(seams.refundNeweb.mock.calls[0][1]).toBe(Number(f.intent.totalPaidCents));
 expect((await admin().refundOriginal(f.data)).state).toBe('UNKNOWN');
 const recreated=createMallCheckoutPaymentService();expect((await recreated.refundReceipt(3,receiptInput(f))).state).toBe('UNKNOWN');
 await expect(admin().refundOriginal({...f.data,operationKey:f.data.operationKey+'_changed'})).rejects.toThrow('ONLY_ORIGINAL_KEY');
 await expect(admin().reviewReturn({returnId:f.ret.id,approved:false,reason:'不可反向解鎖'})).rejects.toThrow();
 expect(await releaseCount(f.o.id)).toBe(0);expect((await original(f))!.state).toBe('PAID');expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
});
it('V22 新退貨鏈 SETTLED 先保存，RELEASE 真故障原子rollback，修復後只本地完成一次',async()=>{
 const f=await paidReturn();seams.queryNewebCredit.mockReset().mockResolvedValue(creditSnapshot(f.intent));seams.refundNeweb.mockReset().mockResolvedValue({responseHash:'c'.repeat(64)});
 expect((await admin().refundOriginal(f.data)).state).toBe('UNKNOWN');seams.queryNewebCredit.mockResolvedValue(creditSnapshot(f.intent,true));
 await pool.query("CREATE FUNCTION mall_v22_release_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='RELEASE' THEN RAISE EXCEPTION 'V22_SYNTHETIC_RELEASE_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER mall_v22_release_fail BEFORE INSERT ON mall_deduction_operations FOR EACH ROW EXECUTE FUNCTION mall_v22_release_fail()");
 const walletBefore=(await db.select().from(s.wallets).where(eq(s.wallets.userId,1)))[0].balance;
 try {
   expect((await admin().refundOriginalReceipt(receiptInput(f))).state).toBe('SETTLED');
   expect(await releaseCount(f.o.id)).toBe(0);expect((await original(f))!.state).toBe('PAID');
   expect((await db.select().from(s.wallets).where(eq(s.wallets.userId,1)))[0].balance).toBe(walletBefore);
   expect((await db.select().from(s.mallReturns).where(eq(s.mallReturns.id,f.ret.id)))[0].status).toBe('APPROVED');
 } finally {await pool.query('DROP TRIGGER mall_v22_release_fail ON mall_deduction_operations; DROP FUNCTION mall_v22_release_fail()');}
 const queries=seams.queryNewebCredit.mock.calls.length;
 const recreated=createMallCheckoutPaymentService();expect((await recreated.refundReceipt(3,receiptInput(f))).state).toBe('COMPLETED');
 expect(seams.queryNewebCredit).toHaveBeenCalledTimes(queries);expect(seams.refundNeweb).toHaveBeenCalledTimes(1);
 expect(await releaseCount(f.o.id)).toBe(1);expect((await original(f))!.state).toBe('REFUNDED');
 expect((await admin().refundOriginalReceipt(receiptInput(f))).state).toBe('COMPLETED');expect(await releaseCount(f.o.id)).toBe(1);
 const afterDetail=await caller().purchaseDetail({orderId:f.o.id});expect(afterDetail.financial.cashCents).toBe('1000');expect(afterDetail.financial.refundedCents).toBe(f.intent.totalPaidCents);
});
it('V22 新退貨保多付款與裸 VOIDED 發票守衛，沒有 provider dispatch',async()=>{
 const f=await paidReturn();seams.refundNeweb.mockClear();
 await db.insert(s.mallPayments).values({orderId:f.o.id,userId:1,purpose:'EXTRA',amount:'1.00'});
 await expect(admin().refundOriginal(f.data)).rejects.toThrow('SINGLE_ORIGINAL');
 const g=await paidReturn(true,true);
 await expect(admin().refundOriginal(g.data)).rejects.toThrow('作廢');
 await db.update(s.mallOrders).set({invoiceStatus:'VOIDED'}).where(eq(s.mallOrders.id,g.o.id));
 await expect(admin().refundOriginal(g.data)).rejects.toThrow('證據');expect(seams.refundNeweb).not.toHaveBeenCalled();
});
it('V22 本人與管理對帳附件同原 snapshot、含費實收、折抵；非本人拒絕',async()=>{
 const f=await paidReturn();
 const own=await caller().purchaseDetail({orderId:f.o.id});const management=await admin().purchaseDetail({id:f.o.id});
 expect(own).toEqual(management);expect(own.text).toContain('ORIGINAL-SKU');expect(own.text).toContain('藍／M／原規格');expect(own.text).toContain('TradeNo');
 expect(own.text).toContain('商品一批');expect(own.text).toContain('台灣集運另計');expect(own.financial.totalPaidCents).toBe(f.intent.totalPaidCents);expect(own.financial.cashCents).toBe('1000');expect(own.financial.coins).toBe('100');
 await expect(caller(2).purchaseDetail({orderId:f.o.id})).rejects.toThrow();await expect(admin(5,'user').purchaseDetail({id:f.o.id})).rejects.toThrow();
});
it('V22 全額折抵沿真0應付完成鏈，無外部付款意圖或provider form',async()=>{
 const f=await fixture('10.00');const service=createMallDeductionService(db as any),q=await service.quote(1,{orderId:f.o.id,cashCents:'1000',coins:'0'});
 expect(q.eligible).toBe(true);const r=await service.confirm(1,{orderId:f.o.id,cashCents:'1000',coins:'0',expectedRevision:q.revision,confirmationToken:q.confirmationToken!,operationKey:`v22_full_funding_${f.o.id}`});
 expect(r.bankDueCents).toBe('0');const p=(await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,f.p.id)))[0];expect(p.amount).toBe('0.00');expect(p.status).toBe('APPROVED');expect(p.note).toBe('MALL_INTERNAL_FUNDING_NO_BANK_TRANSFER');expect(await original(f)).toBeNull();
 const detail=await caller().purchaseDetail({orderId:f.o.id});expect(detail.financial.cashCents).toBe('1000');expect(detail.financial.totalPaidCents).toBe('0');expect(detail.text).toContain('全額折抵不建立外部零元收款');
});
it('V22 真 HTTP tRPC 本人申請、管理核准與私人附件，不是 stub綠燈',async()=>{
 const f=await fixture();const server=createHTTPServer({router:router({mall:mallRouter,mallAdmin:mallAdminRouter}),createContext:({req})=>({user:{id:Number(req.headers['x-test-actor']??1),role:req.headers['x-test-actor']==='3'?'admin':'user',isActive:true},req,res:{}} as any)});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address() as import('node:net').AddressInfo;
 async function rpc(path:string,input:unknown,actor:number,mutation=false){const body=JSON.stringify({json:input});const url=`http://127.0.0.1:${address.port}/${path}`+(mutation?'':`?input=${encodeURIComponent(body)}`);const r=await fetch(url,{method:mutation?'POST':'GET',headers:{'content-type':'application/json','x-test-actor':String(actor)},...(mutation?{body}:{})});return {status:r.status,body:await r.json() as any};}
 try{const created=await rpc('mall.requestReturn',{orderId:f.o.id,reason:'V22 HTTP 真申請'},1,true);expect(created.status).toBe(200);const ret=created.body.result.data.json;
 const reviewed=await rpc('mallAdmin.reviewReturn',{returnId:ret.id,approved:true,reason:'V22 HTTP 真核准'},3,true);expect(reviewed.status).toBe(200);
 const detail=await rpc('mall.purchaseDetail',{orderId:f.o.id},1);expect(detail.status).toBe(200);expect(detail.body.result.data.json.text).toContain('ORIGINAL-SKU');
 expect((await rpc('mall.purchaseDetail',{orderId:f.o.id},2)).status).not.toBe(200);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
import {createHash} from 'node:crypto';
const sealV22=(value:Record<string,unknown>)=>{const {receiptHash:_,...body}=value;return {...body,receiptHash:createHash('sha256').update(JSON.stringify(body)).digest('hex')};};
it('V22 新綠界退款派送封存，歷史原含費付款及UNKNOWN退款仍可同商家原key查核',async()=>{
 const f=await paidReturn();
 const old=sealV22({...f.intent,gateway:'ecpay',merchantId:'SYNTHETIC'});
 await pool.query('UPDATE mall_order_events SET metadata=$1::json WHERE "orderId"=$2 AND "dedupeKey"=$3',[JSON.stringify(old),f.o.id,`mall_checkout_v2_${f.p.id}`]);
 const historical=(await original(f))!;expect(historical.gateway).toBe('ecpay');
 const options=await caller().checkoutPaymentOptions({orderId:f.o.id,paymentId:f.p.id});expect(options.options.some(q=>q.gateway==='ecpay')).toBe(false);expect(options.original?.gateway).toBe('ecpay');
 expect((await caller().checkoutPaymentReceipt({orderId:f.o.id,paymentId:f.p.id,operationKey:f.intent.operationKey}))?.state).toBe('PAID');
 const state=await admin().refundOriginalStatus({orderId:f.o.id,paymentId:f.p.id});expect(state.dispatchAllowed).toBe(false);
 const data={...f.data,expectedRevision:state.expectedRevision};seams.refundEcpay.mockClear();seams.queryEcpayCredit.mockClear();await expect(admin().refundOriginal(data)).rejects.toThrow('ECPAY_NEW_REFUND_ARCHIVED');expect(seams.queryEcpayCredit).not.toHaveBeenCalled();expect(seams.refundEcpay).not.toHaveBeenCalled();
 const snapshot={gateway:'ecpay',value:{merchantId:'SYNTHETIC',merchantTradeNo:historical.merchantTradeNo,tradeNo:historical.tradeNo,paidMoneyCents:Number(historical.totalPaidCents),authorizationId:'123',paymentType:'Credit_CreditCard',stage:0,bonusPoints:0,bonusMoney:0,status:'已關帳',closeData:[{status:'已關帳',amount:Number(historical.totalPaidCents)/100,sno:'ORIGINAL_CAPTURE',datetime:'2026-12-14 01:00:00'}],responseHash:'a'.repeat(64)}};
 const refund=sealV22({version:2,orderId:f.o.id,ownerId:1,paymentId:f.p.id,returnId:f.ret.id,actorId:3,operationKey:f.data.operationKey,requestHash:'d'.repeat(64),originalOperationKey:historical.operationKey,gateway:'ecpay',merchantId:historical.merchantId,mode:historical.mode,merchantTradeNo:historical.merchantTradeNo,tradeNo:historical.tradeNo,amountCents:historical.totalPaidCents,fundingOperationId:historical.fundingOperationId,reason:'歷史已派送退款',reservedAt:new Date().toISOString(),state:'UNKNOWN',before:snapshot,newebpayRefund:null,latest:null,dispatchHash:null,settlementHash:null,settledAt:null,completedAt:null,lastError:null});
 await db.insert(s.mallOrderEvents).values({orderId:f.o.id,userId:1,actorUserId:3,type:'MALL_ORIGINAL_REFUND_V2',dedupeKey:`mall_refund_v2_${f.p.id}`,message:'Synthetic retained history',metadata:refund});
 seams.queryEcpayCredit.mockResolvedValue(snapshot.value);
 expect((await admin().refundOriginalReceipt(receiptInput(f))).state).toBe('UNKNOWN');expect(seams.queryEcpayCredit).toHaveBeenCalledTimes(1);expect(seams.refundEcpay).not.toHaveBeenCalled();expect(await releaseCount(f.o.id)).toBe(0);
});
it('V22 原款查核不同含費金額／merchant／TradeNo不得洗成結算，僅查原不重派',async()=>{
 const f=await paidReturn();seams.queryNewebCredit.mockReset().mockResolvedValue(creditSnapshot(f.intent));seams.refundNeweb.mockReset().mockResolvedValue({responseHash:'c'.repeat(64)});await admin().refundOriginal(f.data);
 for(const mismatch of [{merchantId:'OTHER'},{tradeNo:'OTHER'},{merchantTradeNo:'OTHER'},{paidMoneyCents:Number(f.intent.baseNetCents)},{mode:'production'}]){seams.queryNewebCredit.mockResolvedValue({...creditSnapshot(f.intent,true),...mismatch});expect((await admin().refundOriginalReceipt(receiptInput(f))).state).toBe('UNKNOWN');}
 expect(seams.refundNeweb).toHaveBeenCalledTimes(1);expect(await releaseCount(f.o.id)).toBe(0);
});
it('V22 出貨退貨須真實收原品項才可原全額退款；不放寬部分實收',async()=>{
 const f=await paidReturn(false);await db.update(s.mallOrderItems).set({fulfilledAt:new Date()}).where(eq(s.mallOrderItems.id,f.item.id));
 await admin().reviewReturn({returnId:f.ret.id,approved:true,reason:'先核准待退件'});const state=await admin().refundOriginalStatus({orderId:f.o.id,paymentId:f.p.id});seams.refundNeweb.mockClear();
 await expect(admin().refundOriginal({...f.data,expectedRevision:state.expectedRevision})).rejects.toThrow('全部實際退回');expect(seams.refundNeweb).not.toHaveBeenCalled();
 // Preserve the warehouse/package identity gate by recording direct-TW fulfillment only in this synthetic fixture.
 await db.update(s.mallOrderItems).set({deliveryMode:'DIRECT_TW'}).where(eq(s.mallOrderItems.id,f.item.id));await db.update(s.mallFulfillmentGroups).set({deliveryMode:'DIRECT_TW'}).where(eq(s.mallFulfillmentGroups.id,f.g.id));
 const received=await admin().reviewReturn({returnId:f.ret.id,approved:true,reason:'原商品已全數收回',receivedItemIds:[f.item.id]});expect(received.status).toBe('RECEIVED');
 const fresh=await admin().refundOriginalStatus({orderId:f.o.id,paymentId:f.p.id});seams.queryNewebCredit.mockReset().mockResolvedValueOnce(creditSnapshot(f.intent)).mockResolvedValue(creditSnapshot(f.intent,true));seams.refundNeweb.mockReset().mockResolvedValue({responseHash:'c'.repeat(64)});
 expect((await admin().refundOriginal({...f.data,expectedRevision:fresh.expectedRevision})).state).toBe('COMPLETED');expect(await releaseCount(f.o.id)).toBe(1);
});
it('V22 新申請沿原票真作廢authority後才原退款；商品一批及歷史票items不可改',async()=>{
 const f=await paidReturn(true,true),[o]=await db.select().from(s.mallOrders).where(eq(s.mallOrders.id,f.o.id));
 const [inv]=await db.select().from(s.invoices).where(eq(s.invoices.id,o.invoiceId!));const originalItems=structuredClone(inv.items);expect((originalItems as any[])[0].description).toBe('商品一批');
 const result={code:0,data:{invoice_number:inv.invoiceNumber,order_id:inv.orderId,buyer_identifier:inv.buyerIdentifier,buyer_name:inv.buyerName,invoice_type:'C0501',invoice_status:99,total_amount:inv.totalAmount,wait:[]}};
 await db.update(s.invoices).set({status:'voided',amegoResponse:{...(inv.amegoResponse as any),mallFinance:{version:397,orderKey:inv.orderId,invoiceId:inv.id,void:{id:'V22_SYNTHETIC_ORIGINAL_VOID',state:'CONFIRMED',invoiceNumber:inv.invoiceNumber,reason:'原商家原票查核',result}}}}).where(eq(s.invoices.id,inv.id));
 await db.update(s.mallOrders).set({invoiceStatus:'VOIDED'}).where(eq(s.mallOrders.id,o.id));
 seams.queryNewebCredit.mockReset().mockResolvedValueOnce(creditSnapshot(f.intent)).mockResolvedValue(creditSnapshot(f.intent,true));seams.refundNeweb.mockReset().mockResolvedValue({responseHash:'c'.repeat(64)});
 expect((await admin().refundOriginal(f.data)).state).toBe('COMPLETED');expect((await db.select().from(s.invoices).where(eq(s.invoices.id,inv.id)))[0].items).toEqual(originalItems);expect(await releaseCount(f.o.id)).toBe(1);
});
