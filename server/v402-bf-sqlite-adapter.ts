import { drizzle } from "drizzle-orm/pg-proxy";
import { getTableColumns, getTableName } from "drizzle-orm";
import { spawnSync } from "node:child_process";
import * as schema from "../drizzle/schema";
import type { Database, Tx } from "./services/mallCore";
const tables=[schema.users,schema.adminRoles,schema.adminRoleAssignments,schema.mallOrders,schema.mallOrderItems,schema.mallPayments,schema.mallFulfillmentGroups,schema.mallExtraChargeQuotes,schema.mallInvoiceIntents,schema.invoices,schema.mallSkuCosts,schema.packages,schema.shipments,schema.shipmentStatusEvents,schema.paymentProofEvents,schema.activityLogs,schema.mallReturns,schema.mallOrderEvents,schema.notifications,schema.notificationOutbox,schema.systemSettings,schema.warehouses,schema.bankTransfers,schema.payments];
export class BFSqlite {
 rows:Record<string,Record<string,unknown>[]>={}; columns:Record<string,string[]>={};
 calls:Array<{sql:string;params:unknown[];tx:number}>=[];
 failTable:string|null=null;commits=0;rollbacks=0;active=0;private tail=Promise.resolve();
 readonly db:Database;
 constructor(){for(const table of tables){const n=getTableName(table);this.rows[n]=[];this.columns[n]=Object.values(getTableColumns(table)).map(c=>c.name);}const proxy=drizzle(async(sql,params)=>{
   this.calls.push({sql,params,tx:this.active});
   if(this.failTable && new RegExp(`(?:from|into|update) "${this.failTable}"`).test(sql))throw new Error("BF_SQL_FAILED");
   if(/^(insert|update|delete)/i.test(sql) && !this.active)throw new Error("BF_WRITE_OUTSIDE_TX");
   const result=spawnSync("python3",["/home/ubuntu/piggy-code-review/server/v402-bf-sqlite.py"],{input:JSON.stringify({sql,params,rows:this.rows,columns:this.columns}),encoding:"utf8",maxBuffer:30*1024*1024,env:{PATH:process.env.PATH,HOME:"/home/ubuntu",LANG:"C.UTF-8"}});
   if(result.status !== 0)throw new Error(`BF_SQL_ERROR:${result.stdout}:${result.stderr}`);
   const data=JSON.parse(result.stdout);this.rows=data.rows;return {rows:data.result};
 });
 this.db=proxy as unknown as Database;
 this.db.transaction=((fn:(tx:Tx)=>Promise<unknown>)=>this.transaction(fn)) as Database["transaction"];
 }
 async transaction<T>(fn:(tx:Tx)=>Promise<T>):Promise<T>{let release=()=>{};const prior=this.tail;this.tail=new Promise<void>(r=>{release=r;});await prior;const before=structuredClone(this.rows);this.active=++this.commits;try{return await fn(this.db as unknown as Tx);}catch(e){this.rows=before;this.rollbacks++;throw e;}finally{this.active=0;release();}}
}
