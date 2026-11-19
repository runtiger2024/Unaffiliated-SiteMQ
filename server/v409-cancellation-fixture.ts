import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { TRPCError } from '@trpc/server';
import { vi } from 'vitest';
import * as orm from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { getTableName } from 'drizzle-orm';
import * as schema from '../drizzle/schema';
import * as guidance from '../shared/shipmentCustomerGuidance';
import * as proof from '../shared/paymentProof';
import { createHash } from 'node:crypto';
const root='/home/ubuntu/piggy-code-review/';
export function load409(path:string, imports:Record<string,any>, source?:string) {
 const module={exports:{} as any}; const code=ts.transpileModule(source ?? readFileSync(root+path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 runInNewContext(code,{module,exports:module.exports,console,Error,Date,Number,Object,Set,Map,Promise,JSON,require:(name:string)=>{if(!(name in imports))throw Error('V409_UNAPPROVED_IMPORT:'+name);return imports[name];}});return module.exports;
}
export function fixture409() {
 const state={rows:{} as Record<string,any[]>,locks:[] as any[],notifications:[] as any[],updates:[] as any[],failTable:'',failOnId:null as number|null,queue:Promise.resolve(),transactions:0};
 for(const table of Object.values(schema)) {try {state.rows[getTableName(table as any)]=[];}catch{}}
 const dialect=new PgDialect();
 const name=(t:any)=>getTableName(t);
 function matches(row:any,where:any) {
  if(!where)return true;const q=dialect.sqlToQuery(where);const text=q.sql;
  const clauses=Array.from(text.matchAll(/"[^\"]+"\."([^\"]+)"\s*(=\s*\$(\d+)|in\s*\(([^)]*)\)|is null)/gi)).map(m=>m[2].toLowerCase().startsWith('is')? row[m[1]]==null : m[3] ? row[m[1]]===q.params[Number(m[3])-1] : Array.from(m[4].matchAll(/\$(\d+)/g)).some(p=>row[m[1]]===q.params[Number(p[1])-1]));
  if(!clauses.length)throw Error('V409_UNSUPPORTED_WHERE:'+text);return /\sor\s/i.test(text)?clauses.some(Boolean):clauses.every(Boolean);
 }
 function projection(row:any,cols:any){return !cols?structuredClone(row):Object.fromEntries(Object.entries(cols).map(([key,col]:any)=>[key,row[col.name]]));}
 const tx:any={
  select:(cols:any)=>{let table:any,where:any;const rows=()=>state.rows[name(table)].filter(r=>matches(r,where)).map(r=>projection(r,cols));const chain:any={from:(t:any)=>{table=t;return chain;},where:(w:any)=>{where=w;return chain;},orderBy:()=>chain,limit:()=>chain,for:async(mode:string)=>{state.locks.push({table:name(table),mode,ids:rows().map(r=>r.id)});return rows();},then:(resolve:any,reject:any)=>Promise.resolve(rows()).then(resolve,reject)};return chain;},
  update:(table:any)=>({set:(patch:any)=>({where:(where:any)=>{let done=false,updated:any[]=[];const apply=()=>{if(!done){done=true;for(const row of state.rows[name(table)].filter(r=>matches(r,where))){if(state.failTable===name(table)&&(state.failOnId===null||state.failOnId===row.id))throw Error('V409_OFFLINE_WRITE_FAILURE');state.updates.push({table:name(table),id:row.id,patch:structuredClone(patch)});Object.assign(row,patch);updated.push(row);}}return updated;};return {returning:async(cols:any)=>apply().map(r=>projection(r,cols)),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject)};}})}),
  insert:(table:any)=>({values:(input:any)=>{let done=false,inserted:any[]=[];const apply=()=>{if(!done){done=true;if(state.failTable===name(table))throw Error('V409_OFFLINE_WRITE_FAILURE');for(const data of Array.isArray(input)?input:[input]){const row={id:state.rows[name(table)].length+1,createdAt:new Date(),...structuredClone(data)};state.rows[name(table)].push(row);inserted.push(row);}}return inserted;};return {returning:async(cols:any)=>apply().map(r=>projection(r,cols)),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject)};}}),
 };
 const withTransaction=async(fn:any)=>{const before=state.queue;let release:any;state.queue=new Promise<void>(r=>release=r);await before;state.transactions++;const snap=structuredClone({rows:state.rows,notifications:state.notifications});try{return await fn(tx);}catch(e){Object.assign(state,snap);throw e;}finally{release();}};
 const forbidden=vi.fn(()=>{throw Error('V409_DB_PROVIDER_FINANCIAL_FORBIDDEN');});
 const completion={validateShipmentStatusSources:async()=>{},persistShipmentNotification:async(_tx:any,row:any)=>{state.notifications.push({id:row.id,status:row.status});},lockShipmentRow:async(_tx:any,id:number)=>{const [row]=await tx.select().from(schema.shipments).where(orm.eq(schema.shipments.id,id)).for('update');if(!row)throw new TRPCError({code:'NOT_FOUND'});return row;}};
 const lifecycle=load409('server/services/shipmentLifecycle.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'./shipmentCompletion':completion,'../../shared/shipmentCustomerGuidance':guidance});
 const sourceSafety=load409('server/services/packageSourceSafety.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':{withTransaction}});
 const service=load409('server/services/shipmentCancellation.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':{withTransaction,getOrCreateWallet:forbidden,createTransaction:forbidden},'../_core/env':{ENV:{}},'./shipmentLifecycle':lifecycle,'./packageSourceSafety':sourceSafety});
 const history=load409('server/services/paymentProofHistory.ts',{'node:crypto':{createHash},'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/mall':{isTrustedHttpsUrl:(url:string)=>/^https:\/\//.test(url)},'../../shared/paymentProof':proof});
 const approve=load409('server/services/shipmentProofApproval.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/paymentProof':proof,'./mallCore':{withTransaction},'./seaExpressShipmentFinancial':{approveSeaExpressShipment:async()=>({handled:false})},'./shipmentCompletion':completion,'./shipmentLifecycle':lifecycle,'./seaExpressSettlement':{assertSeaSettlementReady:()=>null},'./paymentProofHistory':history});
 const seed=(id=8,patch:any={})=>{const row={id,userId:37,warehouseId:1,packageCount:1,shipmentNo:'OFFLINE-'+id,revision:4,status:'AWAITING_REVIEW',paymentMethod:'TRANSFER',totalCost:100,pointsUsed:'0',paymentProof:'https://fixture.invalid/proof.jpg',paymentProofUploadedAt:new Date('2026-11-18T00:00:00Z'),invoiceNumber:null,invoiceStatus:null,invoiceDate:null,containerDate:null,loadingDate:null,completedAt:null,deliveredAt:null,transactionId:null,...patch};state.rows.shipments.push(row);state.rows.packages.push({id:id+100,userId:37,shipmentId:id,warehouseId:row.warehouseId,status:'SHIPPED',sourceOrderId:null,sourceOrderItemId:null});state.rows.payment_proof_events.push({id:id,shipmentId:id,bankTransferId:null,mallPaymentId:null,eventType:'SUBMITTED',proofUrl:row.paymentProof,originalSubmittedAt:row.paymentProofUploadedAt,actorUserId:37,operationKey:'offline_upload_'+id,requestHash:'a'.repeat(64),createdAt:row.paymentProofUploadedAt});return row;};
 state.rows.users.push({id:99,isActive:true,role:'admin',permissions:[],email:null},{id:37,isActive:true,role:'user',permissions:[],email:null});
 const cancel=(ids=[8],role='MEMBER',id=37)=>service.cancelShipments({ids,source:role==='STAFF'?'admin_batch_cancel':'customer_batch_cancel',reason:role==='STAFF'?'offline reason':undefined},{role,id});
 const approveShipment=(id=8)=>approve.approveShipmentProof({id,operationKey:'offline_approval_'+id,expectedRevision:4,expectedProofEventId:id},{role:'STAFF',id:99,userId:37});
 return {state,tx,withTransaction,seed,cancel,service,lifecycle,approveShipment,forbidden,schema};
}
