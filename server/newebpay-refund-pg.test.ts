import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from "vitest";
import {Pool} from "pg";
import {drizzle} from "drizzle-orm/node-postgres";
import {eq,getTableColumns} from "drizzle-orm";
import {readFileSync} from "node:fs";
const io=vi.hoisted(()=>({db:null as any,calls:0,queries:0,complete:false,queryFailure:false,rewardReverse:0,ordinaryExpire:0}));
vi.mock("./db",()=>({getDb:async()=>io.db,withTransaction:(run:any)=>io.db.transaction(run),getPaymentById:async(id:number)=>{const [p]=await io.db.select().from(payments).where(eq(payments.id,id));return p;},getSettingByKey:async()=>null}));
vi.mock("./_core/env",()=>({ENV:{adminEmail:"synthetic-owner@example.invalid",isProduction:false}}));
vi.mock("./services/agentRewardBusinessBridge",async original=>{const real:any=await original();return {...real,agentRewardBusinessReady:async()=>false,captureShipmentAgentRewardRefund:async()=>{io.rewardReverse++;throw Error("UNEXPECTED_REWARD_PROVIDER");}};});
vi.mock("./services/ordinaryReferralRewardBusinessBridge",()=>({hasAcceptedOrdinaryReferralReward:async()=>true,expireShipmentOrdinaryReferralReward:async()=>{io.ordinaryExpire++;}}));
vi.mock("./services/paymentRefundCompletion",()=>({captureApprovedOriginalProtectionRefund:async()=>({state:"OFF"})}));
vi.mock("./services/newebpay",()=>({queryOriginalNewebpayCredit:async(i:any)=>{io.queries++;if(io.queryFailure)throw Error("SYNTH_QUERY_UNAVAILABLE");return snapshot(i,io.complete&&io.calls>0);},refundOriginalNewebpayCredit:async(i:any)=>{io.calls++;return {outcome:io.complete?"SUCCESS":"UNKNOWN",responseHash:"b".repeat(64),snapshot:snapshot(i,io.complete)};}}));
import {users,warehouses,shipments,payments,invoices,invoiceAllowances,shipmentStatusEvents,adminRoleAssignments,adminRoles} from "../drizzle/schema";
import {readAdminShipmentRefund,refundAdminShipmentPayment,checkAdminShipmentRefund,readPaymentRefundJournal} from "./services/paymentRefund";
import {cancelledOriginalNewebpayRefundReady} from "./services/newebpayRefundAdmin";
const SCHEMA="newebpay_refund_synthetic";
const SHIPMENT="SYNTH_REFUND_01",ORDER="SYNTH_REFUND_ORDER_01",TRADE="26121312345678901",MERCHANT="AMEGO:12345678:shipment-v1";
let pool:Pool|undefined,db:ReturnType<typeof drizzle>,created=false;
function snapshot(i:any,done:boolean){return {...i,merchantId:"MS12345678",mode:"test",paymentType:"CREDIT",paymentMethod:"CREDIT",installment:0,tradeStatus:done?"6":"1",closeStatus:"3",closeMoneyCents:206000,backStatus:done?"3":"0",backBalanceMoneyCents:done?0:206000,responseHash:"a".repeat(64)};}
const input=(key="synthetic_newebpay_refund_pg_01")=>({shipmentId:1,paymentId:101,expectedRevision:3,expectedRefundedAmount:"0.00",amount:"2060.00",operationKey:key,confirmed:true as const});
async function saved(){return (await db.select().from(payments).where(eq(payments.id,101)))[0];}
async function proof(){return {code:0,data:{invoice_number:"AB12345678",order_id:`SH-${SHIPMENT}`,buyer_identifier:"0000000000",buyer_name:"Synthetic",sales_amount:2060,tax_amount:0,total_amount:2060,invoice_type:"C0501",invoice_status:99,seller_identifier:"12345678",wait:[],allowance:[]}};}
async function invoice(){const p={version:1,id:"synthetic_void_01",invoiceId:1,orderId:`SH-${SHIPMENT}`,invoiceNumber:"AB12345678",merchantIdentity:MERCHANT,requestKey:"synthetic_request_01",state:"CONFIRMED",result:await proof()};await db.insert(invoices).values({id:1,shipmentId:1,userId:11,orderId:p.orderId,invoiceNumber:p.invoiceNumber,invoiceDate:new Date("2026-12-01T00:00:00Z"),buyerName:"Synthetic",salesAmount:"2060.00",taxAmount:"0.00",totalAmount:"2060.00",status:"voided",amegoResponse:{shipmentCancellationVoidV1:p}});await db.update(shipments).set({invoiceNumber:p.invoiceNumber,invoiceDate:new Date("2026-12-01T00:00:00Z"),invoiceStatus:"voided"}).where(eq(shipments.id,1));}
async function journal(over:Record<string,unknown>={}){await db.insert(shipmentStatusEvents).values({shipmentId:1,userId:11,actorUserId:13,previousStatus:"PENDING",status:"CANCELLED",source:"shipment_cancel_review",action:"SHIPMENT_CANCEL_V1",shipmentRevision:3,dedupeKey:"synthetic_cancel_01",metadata:{shipmentCancellationV1:{version:1,requestKey:"synthetic_request_01",state:"CANCELLED",decision:"APPROVE",paid:true,actorRole:"STAFF",actorId:13,customerReason:"Synthetic",operationHash:"c".repeat(64),invoiceId:1,voidId:"synthetic_void_01",merchantIdentity:MERCHANT,...over}}});}
async function zeroDispatch(run:()=>Promise<unknown>){const original=await saved();await expect(run()).rejects.toThrow();expect(io.calls).toBe(0);expect(await saved()).toEqual(original);}
describe("NewebPay original refund real PG17 locks and original invoice proof; fake provider only",()=>{
 beforeAll(async()=>{
  const value=process.env.CASHIER1213_TEST_DATABASE_URL;if(process.env.CASHIER_LOCAL_PG_QA!=="1"||process.env.DATABASE_URL||!value)throw Error("EXPLICIT_ISOLATED_PG_REQUIRED");
  const u=new URL(value);if(u.hostname!=="127.0.0.1"||u.username!=="ubuntu"||u.password||u.pathname!=="/cashier_identity_synthetic"||Number(u.port)<=5432||u.search||u.hash)throw Error("EXPLICIT_ISOLATED_PG_REQUIRED");
  pool=new Pool({connectionString:value,ssl:false,max:6,connectionTimeoutMillis:5000,options:`-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000`});
  expect((await pool.query("SELECT current_database() db,current_user usr,host(inet_server_addr()) host,inet_server_port() port,current_setting('server_version_num')::int version")).rows[0]).toEqual({db:"cashier_identity_synthetic",usr:"ubuntu",host:"127.0.0.1",port:Number(u.port),version:170009});
  await pool.query(`CREATE SCHEMA ${SCHEMA}`);created=true;
  await pool.query(readFileSync(new URL("./fixtures/shipment-dispatch-synthetic.sql",import.meta.url),"utf8"));
  const columns=Object.values(getTableColumns(invoiceAllowances));for(const c of columns)if(c.enumValues?.length)await pool.query(`CREATE TYPE "${c.getSQLType()}" AS ENUM (${c.enumValues.map(v=>`'${v}'`).join(",")})`);
  await pool.query(`CREATE TABLE invoice_allowances (${columns.map(c=>`"${c.name}" ${c.getSQLType()}${c.notNull?" NOT NULL":""}${c.primary?" PRIMARY KEY":""}`).join(",")})`);
  db=drizzle(pool);io.db=db;
 },30000);
 beforeEach(async()=>{
  io.calls=0;io.queries=0;io.complete=false;io.queryFailure=false;io.rewardReverse=0;io.ordinaryExpire=0;
  await pool!.query(`TRUNCATE users,warehouses,shipments,payments,invoices,invoice_allowances,shipment_status_events,admin_roles,admin_role_assignments RESTART IDENTITY CASCADE`);
  await db.insert(users).values([{id:11,openId:"SYNTH_REFUND_OWNER",isActive:true},{id:12,openId:"SYNTH_REFUND_OTHER",isActive:true},{id:13,openId:"SYNTH_REFUND_ADMIN",role:"admin",isActive:true},{id:14,openId:"SYNTH_REFUND_SCOPED",isActive:true,permissions:["shipments","warehouse_scope:1"]}]);
  await db.insert(warehouses).values({id:1,code:"SYNTH_REFUND",name:"Synthetic",recipient:"Synthetic",phone:"0",address:"Synthetic",isActive:true});
  await db.insert(shipments).values({id:1,shipmentNo:SHIPMENT,userId:11,warehouseId:1,recipientName:"Synthetic",phone:"0",shippingAddress:"Synthetic",idNumber:"Synthetic",status:"CANCELLED",revision:3,totalCost:2060,paymentSurcharge:"0",pointsUsed:"0",pointsDiscount:"0",packageCount:1,breakdownJson:{synthetic:true}});
  await db.insert(payments).values({id:101,merchantTradeNo:ORDER,userId:11,relatedType:"shipment",relatedId:1,amount:"2060.00",paymentMethod:"credit_card",paymentGateway:"newebpay",newebpayTradeNo:TRADE,status:"paid",paymentDate:new Date("2026-12-01T00:00:00Z"),ecpayResponse:{original:"SYNTHETIC_PRESERVE"}});
  await invoice();await journal();
 });
 afterAll(async()=>{io.db=null;if(pool)try{if(created)await pool.query(`DROP SCHEMA ${SCHEMA} CASCADE`);}finally{await pool.end();}});
 it("status exact quote is zero-write and confirmed void is eligible",async()=>{const p=await saved();expect(await readAdminShipmentRefund(1,13)).toMatchObject({canRefund:true,state:"NOT_REQUESTED",paidAmount:"2060.00",remainingAmount:"2060.00"});expect(await saved()).toEqual(p);expect(io.calls).toBe(0);});
 it("paid state and ordinary reward persist until official completed query then reverse exactly once",async()=>{const first=await refundAdminShipmentPayment(input(),13);expect(first.state).toBe("UNKNOWN");expect(io.calls).toBe(1);expect((await saved()).refundAmount).toBeNull();expect(io.ordinaryExpire).toBe(0);await refundAdminShipmentPayment(input(),13);expect(io.calls).toBe(1);io.complete=true;expect((await checkAdminShipmentRefund({shipmentId:1,paymentId:101,operationKey:input().operationKey},13)).state).toBe("REFUNDED");await checkAdminShipmentRefund({shipmentId:1,paymentId:101},13);expect(io.ordinaryExpire).toBe(1);expect(io.rewardReverse).toBe(0);expect(await saved()).toMatchObject({status:"refunded",refundAmount:"2060.00"});expect((await saved()).ecpayResponse.original).toBe("SYNTHETIC_PRESERVE");});
 it("concurrent different operation keys serialize original parent and dispatch once",async()=>{await Promise.allSettled([refundAdminShipmentPayment(input(),13),refundAdminShipmentPayment(input("synthetic_newebpay_refund_pg_02"),13)]);expect(io.calls).toBe(1);expect(readPaymentRefundJournal(await saved()).intents).toHaveLength(1);});
 it("inactive admin and shipment-only scoped staff cannot quote dispatch or check",async()=>{await zeroDispatch(()=>refundAdminShipmentPayment(input(),14));await expect(readAdminShipmentRefund(1,14)).rejects.toThrow();await db.update(users).set({isActive:false}).where(eq(users.id,13));await zeroDispatch(()=>refundAdminShipmentPayment(input(),13));expect(io.queries).toBe(0);});
 it("persistent super_admin permission matches existing full authority",async()=>{await db.update(users).set({permissions:["super_admin"]}).where(eq(users.id,14));expect((await readAdminShipmentRefund(1,14)).canRefund).toBe(true);});
 it.each(["number","version","state32","seller","request","merchant","amount","allowance","journal","physical","money"])("rejects forged/stale %s proof without dispatch",async kind=>{
  const [i]=await db.select().from(invoices),r:any=structuredClone(i.amegoResponse),p=r.shipmentCancellationVoidV1;
  if(kind==="number")p.invoiceNumber="AB87654321";if(kind==="version")p.version=2;if(kind==="state32")p.result.data.invoice_status=32;if(kind==="seller")p.result.data.seller_identifier="87654321";if(kind==="request")p.requestKey="FOREIGN";if(kind==="merchant")p.merchantIdentity="AMEGO:87654321:shipment-v1";if(kind==="amount")p.result.data.total_amount=1;
  await db.update(invoices).set({amegoResponse:r}).where(eq(invoices.id,1));
  if(kind==="allowance")await db.insert(invoiceAllowances).values({id:1,invoiceId:1,invoiceNumber:"AB12345678",allowanceNumber:"SYNTH",amount:"1.00",status:"issued",createdAt:new Date()});
  if(kind==="journal")await pool!.query(`UPDATE shipment_status_events SET metadata=jsonb_set(metadata::jsonb,'{shipmentCancellationV1,decision}','"REJECT"')::json`);
  if(kind==="physical")await db.update(shipments).set({loadingDate:new Date()}).where(eq(shipments.id,1));
  if(kind==="money")await db.update(shipments).set({totalCost:2000}).where(eq(shipments.id,1));
  expect((await readAdminShipmentRefund(1,13)).canRefund).toBe(false);await zeroDispatch(()=>refundAdminShipmentPayment(input(),13));
 });
 it("no invoice after paid staff cancellation is legitimate and legacy card label stays original",async()=>{await db.delete(invoices);await db.update(shipments).set({invoiceNumber:null,invoiceDate:null,invoiceStatus:null}).where(eq(shipments.id,1));await db.update(payments).set({paymentMethod:"newebpay_credit"}).where(eq(payments.id,101));expect((await readAdminShipmentRefund(1,13)).canRefund).toBe(true);await refundAdminShipmentPayment(input(),13);expect(io.calls).toBe(1);});
 it("query transport outage preserves durable unknown and monetary state",async()=>{await refundAdminShipmentPayment(input(),13);io.queryFailure=true;expect((await checkAdminShipmentRefund({shipmentId:1,paymentId:101},13)).state).toBe("UNKNOWN");expect(io.calls).toBe(1);expect(io.ordinaryExpire).toBe(0);expect((await saved()).refundAmount).toBeNull();});
 it("stale amount and revision never reserve or mutate",async()=>{await zeroDispatch(()=>refundAdminShipmentPayment({...input(),expectedRevision:2},13));await zeroDispatch(()=>refundAdminShipmentPayment({...input(),expectedRefundedAmount:"1.00"},13));expect(readPaymentRefundJournal(await saved()).intents).toEqual([]);});
});
