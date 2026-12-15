import {beforeAll,afterAll,beforeEach,it,expect} from 'vitest';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {readFileSync,writeFileSync} from 'node:fs';
import express from 'express';
import type {Server} from 'node:http';
import {TRPCError} from '@trpc/server';
import {registerShipmentCouponInventoryAppRoutes} from './routers/shipmentCouponInventoryApp';
import {users,shipments} from '../drizzle/schema';
const SCHEMA='coupon_ui_0113';
let pool:Pool,server:Server,origin:string,db:ReturnType<typeof drizzle>;
const ids=Array.from({length:8},(_,i)=>`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`);
const snapshot=async()=>Object.fromEntries(await Promise.all(['users','shipments','piggy_coin_inventory','piggy_coin_item_uses','piggy_coin_ledger','piggy_coin_receipts'].map(async name=>[name,(await pool.query(`SELECT row_to_json(t) AS row FROM ${name} t ORDER BY 1::text`)).rows])));
async function get(path='/api/v1/shipments/77/benefit-item/inventory',actor=11){const r=await fetch(origin+path,{headers:actor?{'Authorization':`Bearer SYNTHETIC-${actor}`}:{}});return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};}
beforeAll(async()=>{
 const raw=process.env.COUPON_UI_PG_URL;if(process.env.COUPON_UI_PG_QA!=='1'||!raw||process.env.DATABASE_URL)throw Error('OWNED_LOOPBACK_REQUIRED');const u=new URL(raw);
 if(u.hostname!=='127.0.0.1'||u.port!=='56583'||u.username!=='ubuntu'||u.password||u.pathname!=='/coupon_ui_synthetic'||u.search||u.hash)throw Error('EXPLICIT_COUPON_UI_TARGET_REQUIRED');
 pool=new Pool({connectionString:raw,max:3,options:`-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000`});
 const info=(await pool.query("SELECT current_database() AS db,current_user AS owner,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version_num')::int AS version")).rows[0];expect(info).toEqual({db:'coupon_ui_synthetic',owner:'ubuntu',host:'127.0.0.1',port:56583,version:170012});console.info('OWNED_PG_IDENTITY',JSON.stringify(info));
 await pool.query(`CREATE SCHEMA ${SCHEMA}`);await pool.query(readFileSync(new URL('./fixtures/shipment-dispatch-synthetic.sql',import.meta.url),'utf8'));await pool.query(readFileSync(new URL('../../drafts/piggy-coins.sql',import.meta.url),'utf8'));
 db=drizzle(pool);const app=express();app.use(express.json());app.use('/api/v1',(req,res,next)=>{const m=req.headers.authorization?.match(/^Bearer SYNTHETIC-(11|22|33)$/);if(!m)return res.status(401).json({data:null,error:{code:'UNAUTHORIZED'}});(req as any).appUser={id:Number(m[1])};next();});
 registerShipmentCouponInventoryAppRoutes(app,{ok:(res,data)=>res.json({data,error:null,meta:{}}),callerError:(res,e)=>{const x=e as TRPCError;return res.status(x.code==='NOT_FOUND'?404:x.code==='FORBIDDEN'?403:500).json({data:null,error:{code:x.code,message:x.message},meta:{}});}},db);
 server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));origin=`http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async()=>{if(server)await new Promise<void>(r=>server.close(()=>r()));if(pool){await pool.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);await pool.end();}});
beforeEach(async()=>{
 await pool.query('TRUNCATE users,shipments,piggy_coin_inventory,piggy_coin_item_uses,piggy_coin_ledger,piggy_coin_receipts CASCADE');
 await db.insert(users).values([{id:11,openId:'coupon-ui-owner',isActive:true},{id:22,openId:'coupon-ui-other',isActive:true},{id:33,openId:'coupon-ui-inactive',isActive:false}]);
 await db.insert(shipments).values([{id:77,userId:11,shipmentNo:'COUPON-UI-77',recipientName:'合成收件人',phone:'0900000000',shippingAddress:'合成地址',idNumber:'SYNTHETIC',status:'PENDING_PAYMENT'},{id:78,userId:22,shipmentNo:'COUPON-UI-78',recipientName:'合成收件人',phone:'0900000000',shippingAddress:'合成地址',idNumber:'SYNTHETIC',status:'PENDING_PAYMENT'},{id:79,userId:33,shipmentNo:'COUPON-UI-79',recipientName:'合成收件人',phone:'0900000000',shippingAddress:'合成地址',idNumber:'SYNTHETIC',status:'PENDING_PAYMENT'}]);
 for(let i=0;i<8;i++)await pool.query(`INSERT INTO piggy_coin_inventory(id,user_id,title,kind,status,benefit,business_key,used_order_kind,used_order_id) VALUES($1,$2,$3,'VOUCHER',$4,$5::jsonb,$6,$7,$8)`,[ids[i],i===1?22:11,`fixture-coupon-${i}`,i===4?'USED':'AVAILABLE',JSON.stringify(i===2?{scope:'mall'}:{moneyCents:10000}),`fixture:${i}`,i===4?'shipment':null,i===4?77:null]);
 await pool.query(`INSERT INTO piggy_coin_item_uses(id,inventory_id,user_id,order_kind,order_id,state,business_key) VALUES('10000000-0000-4000-8000-000000000001',$1,11,'shipment',78,'REQUESTED','other-order'),('10000000-0000-4000-8000-000000000002',$2,11,'shipment',77,'CONSUMED','this-order-consumed'),('10000000-0000-4000-8000-000000000003',$3,11,'shipment',77,'REQUESTED','this-order-requested'),('10000000-0000-4000-8000-000000000004',$4,11,'mall',77,'REQUESTED','mall-other-order')`,[ids[3],ids[4],ids[5],ids[6]]);
});
it('真HTTP本人券只回本人可用與同單已選；排除商城、他人與跨單REQUESTED',async()=>{const before=await snapshot(),r=await get();expect(r.status).toBe(200);expect(r.cache).toBe('no-store, private');expect(r.body.data.items.map((i:any)=>i.id).sort()).toEqual([ids[0],ids[4],ids[5],ids[7]].sort());expect(r.body.data.items.find((i:any)=>i.id===ids[4])).toMatchObject({status:'USED',selectedForShipment:true});expect(r.body.data.items.find((i:any)=>i.id===ids[5])).toMatchObject({status:'AVAILABLE',selectedForShipment:true});expect(Object.keys(r.body.data.items[0]).sort()).toEqual(['benefit','id','kind','selectedForShipment','status','title']);expect(await snapshot()).toEqual(before);writeFileSync(new URL('../../integration-0113/coupon-ui/readonly-http-fixture.json',import.meta.url),JSON.stringify(r,null,2)+'\n');});
it('真HTTP他人order／不存在order fail closed不洩露本人券，全部零寫入',async()=>{const before=await snapshot();expect((await get('/api/v1/shipments/77/benefit-item/inventory',22)).status).toBe(404);expect((await get('/api/v1/shipments/999/benefit-item/inventory')).status).toBe(404);expect(await snapshot()).toEqual(before);});
it('真HTTP未登入／inactive／非法id或多餘query皆拒絕且零寫入',async()=>{const before=await snapshot();expect((await get(undefined,0)).status).toBe(401);expect((await get('/api/v1/shipments/79/benefit-item/inventory',33)).status).toBe(403);expect((await get('/api/v1/shipments/0/benefit-item/inventory')).status).toBe(400);expect((await get('/api/v1/shipments/77/benefit-item/inventory?userId=22')).status).toBe(400);expect(await snapshot()).toEqual(before);});
it('真HTTP連續及並行刷新均無reservation／consume／ledger／receipt寫入',async()=>{const before=await snapshot();const rows=await Promise.all(Array.from({length:12},()=>get()));expect(rows.every(r=>r.status===200)).toBe(true);expect(await snapshot()).toEqual(before);});
