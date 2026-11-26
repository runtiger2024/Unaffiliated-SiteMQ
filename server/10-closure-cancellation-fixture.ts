import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { TRPCError } from '@trpc/server';
import { vi } from 'vitest';
import * as orm from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { getTableColumns, getTableName } from 'drizzle-orm';
import * as schema from '../drizzle/schema';
import * as guidance from '../shared/shipmentCustomerGuidance';
import * as proof from '../shared/paymentProof';
import * as decimalPricing from '../shared/mallV397Pricing';
import * as mallLifecycle from '../shared/mallV397Lifecycle';
import * as completionSchema from '../shared/shipmentCompletion';
import * as seaMinimum from '../shared/seaExpressMinimum';
import * as seaExpress from '../shared/seaExpress';
import * as billingConflict from '../shared/billingModeConflict';
import { isTrustedHttpsUrl } from '../shared/mall';
import { createHash } from 'node:crypto';
import { z } from 'zod';
const root='/home/ubuntu/reports/app-complete-20261125-1810/workspace/web/';
export function load409(path:string, imports:Record<string,any>, source?:string) {
 const module={exports:{} as any}; const code=ts.transpileModule(source ?? readFileSync(root+path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 runInNewContext(code,{module,exports:module.exports,console,Error,Date,Number,Object,Set,Map,Promise,JSON,require:(name:string)=>{if(!Object.prototype.hasOwnProperty.call(imports,name))throw Error('V409_UNAPPROVED_IMPORT:'+name);return imports[name];}});return module.exports;
}
export function fixture409() {
 const state={rows:{} as Record<string,any[]>,locks:[] as any[],notifications:[] as any[],updates:[] as any[],queries:[] as any[],transactionLog:[] as any[],failTable:'',failOnId:null as number|null,queue:Promise.resolve(),transactions:0};
 const tables=new Map<string,any>();
 for(const table of Object.values(schema)) {try {const key=getTableName(table as any);getTableColumns(table as any);tables.set(key,table);state.rows[key]=[];}catch{}}
 const dialect=new PgDialect();
 const name=(table:any)=>{const key=getTableName(table);if(tables.get(key)!==table)throw Error('V409_UNAPPROVED_TABLE:'+key);return key;};
 let active=false,currentTx=0;
 const inTx=()=>{if(!active)throw Error('V409_TRANSACTION_REQUIRED');};
 // Exact reviewed WHERE shapes. IN arity varies with the input IDs, but all
 // placeholders still must be present, consumed and evaluated below.
 const shape=(sql:string)=>sql.replace(/\$\d+/g,'?').replace(/\bin \(\?(?:, \?)*\)/gi,'in (?)');
 const approved=new Set<string>();
 const allow=(table:any,where:any)=>approved.add(name(table)+'|'+shape(dialect.sqlToQuery(where).sql));
 for(const table of [schema.users,schema.shipments,schema.warehouses,schema.mallOrders,schema.mallFulfillmentGroups])allow(table,orm.eq(table.id,1));
 for(const table of [schema.shipments,schema.adminRoles,schema.mallOrderItems])allow(table,orm.inArray(table.id,[1]));
 allow(schema.adminRoleAssignments,orm.eq(schema.adminRoleAssignments.userId,1));
 allow(schema.payments,orm.and(orm.eq(schema.payments.relatedType,'shipment'),orm.eq(schema.payments.relatedId,1)));
 allow(schema.payments,orm.and(orm.eq(schema.payments.id,1),orm.eq(schema.payments.status,'pending')));
 allow(schema.invoices,orm.eq(schema.invoices.shipmentId,1));
 allow(schema.bankTransfers,orm.inArray(schema.bankTransfers.paymentId,[1]));
 allow(schema.bankTransfers,orm.eq(schema.bankTransfers.paymentId,1));
 allow(schema.bankTransfers,orm.eq(schema.bankTransfers.id,1));
 allow(schema.paymentProofEvents,orm.eq(schema.paymentProofEvents.shipmentId,1));
 allow(schema.paymentProofEvents,orm.or(orm.eq(schema.paymentProofEvents.shipmentId,1),orm.inArray(schema.paymentProofEvents.bankTransferId,[1])));
 allow(schema.shipmentStatusEvents,orm.and(orm.eq(schema.shipmentStatusEvents.shipmentId,1),orm.eq(schema.shipmentStatusEvents.action,'SEA_FINANCIAL_INTENT')));
 allow(schema.shipmentStatusEvents,orm.and(orm.eq(schema.shipmentStatusEvents.shipmentId,1),orm.or(orm.eq(schema.shipmentStatusEvents.action,'SEA_FINANCIAL_INTENT'),orm.like(schema.shipmentStatusEvents.dedupeKey,'sea_fin_%'))));
 // 0.2.1 cancellation uses the same bounded LIKE as proof eligibility, emitted
 // as a SQL literal rather than a parameter. Keep both exact reviewed shapes.
 allow(schema.shipmentStatusEvents,orm.and(orm.eq(schema.shipmentStatusEvents.shipmentId,1),orm.or(orm.eq(schema.shipmentStatusEvents.action,'SEA_FINANCIAL_INTENT'),orm.sql`${schema.shipmentStatusEvents.dedupeKey} LIKE 'sea_fin_%'`)));
 allow(schema.shipmentStatusEvents,orm.and(orm.eq(schema.shipmentStatusEvents.shipmentId,1),orm.eq(schema.shipmentStatusEvents.dedupeKey,'sea_fin_payment_1')));
 allow(schema.packages,orm.eq(schema.packages.shipmentId,1));
 allow(schema.packages,orm.and(orm.inArray(schema.packages.id,[1]),orm.eq(schema.packages.shipmentId,1),orm.eq(schema.packages.userId,1)));
 allow(schema.shipments,orm.and(orm.eq(schema.shipments.id,1),orm.eq(schema.shipments.revision,1)));
 allow(schema.shipments,orm.and(orm.eq(schema.shipments.id,1),orm.eq(schema.shipments.revision,1),orm.isNull(schema.shipments.completedAt)));
 // Only the actual closure's predicate grammar is modeled. Consume every byte and
 // every parameter, including grouped AND/OR; never flatten a scoped OR to true.
 function predicate(table:any,where:any) {
  if(!where)throw Error('V409_WHERE_REQUIRED');
  const q=dialect.sqlToQuery(where), text=q.sql, tableName=name(table);
  const columns=new Set(Object.values(getTableColumns(table)).map((col:any)=>col.name));
  const used=new Set<number>();let pos=0;
  const fail=():never=>{throw Error('V409_UNSUPPORTED_WHERE:'+text);};
  if(!approved.has(tableName+'|'+shape(text)))fail();
  const token=(pattern:RegExp)=>{const match=pattern.exec(text.slice(pos));if(!match)return null;pos+=match[0].length;return match;};
  const ws=()=>{token(/^\s+/);};
  const param=()=>{ws();const match=token(/^\$(\d+)/);if(!match)fail();const index=Number(match![1]);if(index<1||index>q.params.length)fail();used.add(index);return q.params[index-1];};
  type Truth=boolean|null;
  type Test=(row:any)=>Truth;
  const same=(left:any,right:any):Truth=>left==null||right==null?null:left instanceof Date&&right instanceof Date?left.getTime()===right.getTime():left===right;
  const conjunction=(a:Truth,b:Truth):Truth=>a===false||b===false?false:a===null||b===null?null:true;
  const disjunction=(a:Truth,b:Truth):Truth=>a===true||b===true?true:a===null||b===null?null:false;
  function atom():Test {
   ws();if(token(/^\(/)){const inside=expression();ws();if(!token(/^\)/))fail();return inside;}
   const field=token(/^"([^"\n]+)"\."([^"\n]+)"/);if(!field||field[1]!==tableName||!columns.has(field[2]))fail();const key=field![2];ws();
   if(token(/^=/)){const value=param();if(key==='relatedType'&&value!=='shipment'||key==='action'&&value!=='SEA_FINANCIAL_INTENT'||tableName==='payments'&&key==='status'&&value!=='pending')fail();return row=>same(row[key],value);}
   if(token(/^is null\b/i))return row=>row[key]==null;
   if(token(/^in\b/i)){ws();if(!token(/^\(/))fail();const values=[param()];ws();while(token(/^,/)){values.push(param());ws();}if(!token(/^\)/))fail();return row=>values.reduce<Truth>((result,value)=>disjunction(result,same(row[key],value)),false);}
   if(token(/^like\b/i)){
    ws();const literal=token(/^'sea_fin_%'/);const value=literal?'sea_fin_%':param();
    // Exact new actual eligibility clause only, not a general wildcard bypass.
    if(tableName!=='shipment_status_events'||key!=='dedupeKey'||value!=='sea_fin_%')fail();
    const pattern=/^sea.fin.[\s\S]*$/;
    return row=>row[key]==null?null:typeof row[key]==='string'&&pattern.test(row[key]);
   }
   return fail();
  }
  function conjunctions():Test {let result=atom();ws();while(token(/^and\b/i)){const left=result,right=atom();result=row=>conjunction(left(row),right(row));ws();}return result;}
  function expression():Test {let result=conjunctions();ws();while(token(/^or\b/i)){const left=result,right=conjunctions();result=row=>disjunction(left(row),right(row));ws();}return result;}
  const test=expression();ws();if(pos!==text.length||used.size!==q.params.length)fail();
  state.queries.push({txId:currentTx,table:tableName,sql:text,params:structuredClone(q.params)});
  return (row:any)=>test(row)===true;
 }
 function projection(table:any,row:any,cols:any){if(!cols)return structuredClone(row);const columns=Object.values(getTableColumns(table));return Object.fromEntries(Object.entries(cols).map(([key,col]:any)=>{if(!columns.includes(col))throw Error('V409_UNSUPPORTED_PROJECTION:'+key);return [key,structuredClone(row[col.name])];}));}
 const tx:any={
  select:(cols:any)=>{
   inTx();let table:any,where:any,order:any[]=[],maximum:number|undefined;
   const rows=()=>{
    inTx();let result=state.rows[name(table)].filter(predicate(table,where));
    for(const item of [...order].reverse()){
     const query=dialect.sqlToQuery(item),match=/^"([^"\n]+)"\."([^"\n]+)" (asc|desc)$/i.exec(query.sql);
     if(!match||query.params.length||match[1]!==name(table)||!Object.values(getTableColumns(table)).some((col:any)=>col.name===match[2]))throw Error('V409_UNSUPPORTED_ORDER:'+query.sql);
     const key=match[2],direction=match[3].toLowerCase()==='asc'?1:-1;
     result.sort((a,b)=>a[key]==null?(b[key]==null?0:direction):b[key]==null?-direction:a[key]<b[key]?-direction:a[key]>b[key]?direction:0);
    }
    if(maximum!==undefined)result=result.slice(0,maximum);
    return result.map(r=>projection(table,r,cols));
   };
   const chain:any={from:(t:any)=>{name(t);table=t;return chain;},where:(w:any)=>{where=w;return chain;},orderBy:(...items:any[])=>{order=items;return chain;},limit:(n:number)=>{if(!Number.isSafeInteger(n)||n<0)throw Error('V409_UNSUPPORTED_LIMIT');maximum=n;return chain;},for:async(mode:string)=>{if(!['share','update'].includes(mode))throw Error('V409_UNSUPPORTED_LOCK:'+mode);const result=rows();state.locks.push({table:name(table),mode,ids:result.map(r=>r.id)});return result;},then:(resolve:any,reject:any)=>Promise.resolve().then(rows).then(resolve,reject)};
   return chain;
  },
  update:(table:any)=>{inTx();name(table);return {set:(patch:any)=>({where:(where:any)=>{
   let done=false,updated:any[]=[];
   const apply=()=>{inTx();if(!done){done=true;const selected=state.rows[name(table)].filter(predicate(table,where));for(const row of selected){if(state.failTable===name(table)&&(state.failOnId===null||state.failOnId===row.id))throw Error('V409_OFFLINE_WRITE_FAILURE');for(const [key,value] of Object.entries(patch)){if(!(key in getTableColumns(table))||value instanceof orm.SQL)throw Error('V409_UNSUPPORTED_UPDATE:'+key);}state.updates.push({table:name(table),id:row.id,patch:structuredClone(patch)});Object.assign(row,structuredClone(patch));updated.push(row);}}return updated;};
   return {returning:async(cols:any)=>apply().map(r=>projection(table,r,cols)),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject)};
  }})};},
  insert:(table:any)=>{inTx();name(table);return {values:(input:any)=>{
   let done=false,inserted:any[]=[];
   const apply=()=>{inTx();if(!done){done=true;if(state.failTable===name(table))throw Error('V409_OFFLINE_WRITE_FAILURE');for(const data of Array.isArray(input)?input:[input]){for(const [key,value] of Object.entries(data)){if(!(key in getTableColumns(table))||value instanceof orm.SQL)throw Error('V409_UNSUPPORTED_INSERT:'+key);}const defaults=name(table)==='payment_proof_events'?{shipmentId:null,mallPaymentId:null,bankTransferId:null}:{};const row={...defaults,id:Math.max(0,...state.rows[name(table)].map(r=>r.id))+1,createdAt:new Date(),...structuredClone(data)};state.rows[name(table)].push(row);if(name(table)==='notifications')state.notifications.push(structuredClone(row));inserted.push(row);}}return inserted;};
   return {returning:async(cols:any)=>apply().map(r=>projection(table,r,cols)),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject)};
  }};},
 };
 const withTransaction=async(fn:any)=>{
  const before=state.queue;let release:any;state.queue=new Promise<void>(r=>release=r);await before;
  currentTx=++state.transactions;const txId=currentTx,startQueries=state.queries.length;
  const snap=structuredClone({rows:state.rows,notifications:state.notifications});active=true;
  try{const result=await fn(tx);state.transactionLog.push({txId,outcome:'COMMIT',result:structuredClone(result),queries:state.queries.slice(startQueries),shipments:state.rows.shipments.map(r=>({id:r.id,status:r.status,revision:r.revision})),proofEvents:state.rows.payment_proof_events.map(r=>({id:r.id,shipmentId:r.shipmentId,eventType:r.eventType}))});return result;}
  catch(e){state.transactionLog.push({txId,outcome:'ROLLBACK',error:e instanceof Error?e.message:String(e),queries:state.queries.slice(startQueries)});Object.assign(state,snap);throw e;}
  finally{active=false;release();}
 };
 const forbidden=vi.fn(()=>{throw Error('V409_DB_PROVIDER_FINANCIAL_FORBIDDEN');});
 const sourceSafety=load409('server/services/packageSourceSafety.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':{withTransaction}});
 const completion=load409('server/services/shipmentCompletion.ts',{'@trpc/server':{TRPCError},'node:crypto':{createHash},'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':{withTransaction,getDb:forbidden,getUserPermissions:forbidden},'./packageSourceSafety':sourceSafety,'../../shared/mallV397Lifecycle':mallLifecycle,'../../shared/shipmentCompletion':completionSchema,'../../shared/mallV397Pricing':decimalPricing,'./agentRewardBusinessBridge':{captureShipmentAgentRewardDelivery:async()=>({state:'OFF'})}});
 const eligibility=load409('server/services/v414ProofEligibility.ts',{'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/mallV397Pricing':decimalPricing});
 // Execute the actual BigInt/snapshot validators, with only their real pure
 // dependencies permitted. Never replace savedPointsSnapshot with a null mock.
 const pointsMath=load409('server/services/shipmentPointsMath.ts',{'@trpc/server':{TRPCError},'node:crypto':{createHash},'../../shared/mallV397Pricing':decimalPricing,'./v414ProofEligibility':eligibility,'./agentRewardBusinessBridge':{captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const lifecycle=load409('server/services/shipmentLifecycle.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'./shipmentCompletion':completion,'../../shared/shipmentCustomerGuidance':guidance,'./shipmentPointsMath':pointsMath,'./agentRewardBusinessBridge':{makeShipmentRewardSplit:()=>null,returnShipmentAgentRewardSpend:async()=>false,captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const service=load409('server/services/shipmentCancellation.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':{withTransaction,getOrCreateWallet:forbidden,createTransaction:forbidden},'../_core/env':{ENV:{}},'./shipmentLifecycle':lifecycle,'./packageSourceSafety':sourceSafety,'../../shared/mallV397Pricing':decimalPricing,'./v414ProofEligibility':eligibility,'./shipmentPointsMath':pointsMath,'./agentRewardBusinessBridge':{makeShipmentRewardSplit:()=>null,returnShipmentAgentRewardSpend:async()=>false,captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const history=load409('server/services/paymentProofHistory.ts',{'node:crypto':{createHash},'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/mall':{isTrustedHttpsUrl},'../../shared/paymentProof':proof});
 const pricing=load409('server/services/pricing.ts',{'../../shared/seaExpress':seaExpress,'../../shared/seaExpressMinimum':seaMinimum});
 const settlement=load409('server/services/seaExpressSettlement.ts',{'@trpc/server':{TRPCError},'../../shared/billingModeConflict':billingConflict,'zod':{z},'../../shared/seaExpress':seaExpress,'./pricing':pricing,'./shipmentPointsMath':pointsMath,'./agentRewardBusinessBridge':{makeShipmentRewardSplit:()=>null,returnShipmentAgentRewardSpend:async()=>false,captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const seaGuard=load409('server/services/seaExpressFinancialGuard.ts',{'@trpc/server':{TRPCError},'node:crypto':{createHash},'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/mallV397Pricing':decimalPricing,'../db':{withTransaction},'./shipmentCompletion':completion,'./shipmentLifecycle':lifecycle,'./seaExpressSettlement':settlement,'./paymentProofHistory':history,'./shipmentPointsMath':pointsMath,'./agentRewardBusinessBridge':{makeShipmentRewardSplit:()=>null,returnShipmentAgentRewardSpend:async()=>false,captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const seaFinancial=load409('server/services/seaExpressShipmentFinancial.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'./seaExpressFinancialGuard':seaGuard,'./shipmentLifecycle':lifecycle});
 const approve=load409('server/services/shipmentProofApproval.ts',{'@trpc/server':{TRPCError},'drizzle-orm':orm,'../../drizzle/schema':schema,'../../shared/paymentProof':proof,'./mallCore':{withTransaction},'./seaExpressShipmentFinancial':seaFinancial,'./shipmentCompletion':completion,'./shipmentLifecycle':lifecycle,'./seaExpressSettlement':settlement,'./paymentProofHistory':history,'./v414ProofEligibility':eligibility,'./agentRewardBusinessBridge':{captureShipmentAgentRewardPayment:async()=>({state:'OFF'}),captureShipmentPrivatePurchaseAnchor:async()=>({state:'OFF'})}});
 const seed=(id=8,patch:any={})=>{const row={id,userId:37,warehouseId:1,packageCount:1,shipmentNo:'OFFLINE-'+id,revision:4,status:'AWAITING_REVIEW',paymentMethod:'TRANSFER',totalCost:100,pointsUsed:'0',paymentProof:'https://fixture.invalid/proof.jpg',paymentProofUploadedAt:new Date('2026-11-18T00:00:00Z'),invoiceNumber:null,invoiceStatus:null,invoiceDate:null,containerDate:null,loadingDate:null,completedAt:null,deliveredAt:null,transactionId:null,...patch};state.rows.shipments.push(row);state.rows.packages.push({id:id+100,userId:37,shipmentId:id,warehouseId:row.warehouseId,status:'SHIPPED',sourceOrderId:null,sourceOrderItemId:null});state.rows.payment_proof_events.push({id:id,shipmentId:id,bankTransferId:null,mallPaymentId:null,eventType:'SUBMITTED',proofUrl:row.paymentProof,originalSubmittedAt:row.paymentProofUploadedAt,actorUserId:37,operationKey:'offline_upload_'+id,requestHash:'a'.repeat(64),createdAt:row.paymentProofUploadedAt});return row;};
 state.rows.users.push({id:99,isActive:true,role:'admin',permissions:[],email:null,lineUserId:null},{id:37,isActive:true,role:'user',permissions:[],email:null,lineUserId:null});
 state.rows.warehouses.push({id:1,isActive:true});
 const cancel=(ids=[8],role='MEMBER',id=37)=>service.cancelShipments({ids,source:role==='STAFF'?'admin_batch_cancel':'customer_batch_cancel',reason:role==='STAFF'?'offline reason':undefined},{role,id});
 const approveShipment=async(id=8)=>{try{return await approve.approveShipmentProof({id,operationKey:'offline_approval_'+id,expectedRevision:4,expectedProofEventId:id},{role:'STAFF',id:99,userId:37});}catch(e){console.info('V409_APPROVAL_FAILURE_RECEIPT',JSON.stringify({id,transactionLog:state.transactionLog}));throw e;}};
 return {state,tx,withTransaction,seed,cancel,service,lifecycle,approveShipment,forbidden,schema,pointsMath};
}
