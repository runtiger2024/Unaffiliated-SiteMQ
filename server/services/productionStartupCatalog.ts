import {sql} from 'drizzle-orm';
import {getTableConfig,type PgTable} from 'drizzle-orm/pg-core';
import * as schema from '../../drizzle/schema';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
const names=['shipments','shipment_boxes','shipment_number_counters','shipment_status_events','notification_outbox'];
/** Metadata only. No implicit CREATE/ALTER, feature inference, or customer rows. */
export async function assertStartupCatalog(database:Pick<NodePgDatabase<any>,'execute'>):Promise<void>{
 const required=Object.values(schema).flatMap(v=>{try{const t=getTableConfig(v as PgTable);return names.includes(t.name)?[t]:[];}catch{return [];}});
 if(required.length!==names.length)throw Error('STARTUP_SOURCE_CATALOG_INCOMPLETE');
 const rows=(await database.execute(sql`SELECT c.relname AS name,c.relkind AS kind,a.attname AS column_name,a.attnotnull AS not_null,format_type(a.atttypid,a.atttypmod) AS type FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped WHERE n.nspname='public' AND c.relname=ANY(ARRAY[${sql.join(names.map(n=>sql`${n}`),sql`, `)}]::text[])`)).rows;
 const norm=(v:string)=>v.toLowerCase().replace(/^serial$/,'integer').replace(/^character varying/,'varchar').replace(/^timestamp without time zone$/,'timestamp').replace(/,\s*/g,',');
 for(const table of required)for(const column of table.columns){const actual=rows.find(r=>r.name===table.name&&r.column_name===column.name);if(!actual||!['r','p'].includes(String(actual.kind))||actual.not_null!==column.notNull||norm(String(actual.type))!==norm(column.getSQLType()))throw Error('STARTUP_CATALOG_EXACT_STRUCTURE_REQUIRED');}
 const indexes=(await database.execute(sql`SELECT c.relname AS name,i.indisvalid AS valid,i.indisready AS ready FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid JOIN pg_catalog.pg_class t ON t.oid=i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND t.relname=ANY(ARRAY[${sql.join(names.map(n=>sql`${n}`),sql`, `)}]::text[])`)).rows;
 for(const table of required)for(const index of table.indexes)if(!indexes.some(i=>i.name===index.config.name&&i.valid===true&&i.ready===true))throw Error('STARTUP_CATALOG_INDEX_REQUIRED');
 const picking=(await database.execute(sql`SELECT to_regclass('public.warehouse_picking_tasks') AS tasks,to_regclass('public.warehouse_picking_receipts') AS receipts,to_regclass('public.warehouse_picking_audit') AS audit`)).rows[0];
 if(!picking||Object.values(picking).some(v=>v==null))throw Error('STARTUP_FIRST_DEPARTURE_PICKING_SCHEMA_REQUIRES_APPROVAL');
}
export async function assertProductionStartupCatalog(){
 if(process.env.NODE_ENV!=='production'||process.env.STAGING_MODE==='true')return;
 const {getDb}=await import('../db');const db=await getDb();if(!db)throw Error('STARTUP_DATABASE_UNAVAILABLE');await assertStartupCatalog(db);
}
