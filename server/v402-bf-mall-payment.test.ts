import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { Tx } from "./services/mallCore";
const mocks = vi.hoisted(() => { const forbidden=():never=>{throw new Error("BF_UNMATCHED_DB_PROVIDER_FORBIDDEN")};globalThis.fetch=forbidden;return {forbidden,getDb:vi.fn(forbidden),withTransaction:vi.fn(forbidden),getUserPermissions:vi.fn(forbidden),prepare:vi.fn(),dispatch:vi.fn()}; });
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts",()=>({getDb:mocks.getDb,withTransaction:mocks.withTransaction,getUserPermissions:mocks.getUserPermissions}));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts",()=>({ENV:{}}));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallInvoice.ts",()=>({prepareMallInvoiceInTransaction:mocks.prepare,dispatchPreparedMallInvoice:mocks.dispatch}));
vi.mock("pg",()=>({Pool:mocks.forbidden,Client:mocks.forbidden,default:{Pool:mocks.forbidden,Client:mocks.forbidden}}));
import {submitPaymentProof,reviewPayment} from "./services/mallPayments";
import {projectProofReview,checkProofAttempt} from "./services/paymentProofHistory";
import {mallInputs,mallAdminInputs} from "../shared/mall";
import {router,protectedProcedure,adminProcedure} from "./_core/trpc";
const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const created = new Date("2026-01-01T00:00:00Z");
const proof = "https://res.cloudinary.com/payment-test-only/image/upload/proof.jpg";
/** Finite in-memory transaction mock: real Drizzle predicates + commit/rollback.
 * Transactions serialize to model the shared parent order lock, NOT live PG.
 * Every unrecognized table, SQL form or execute operation fails closed. */
class MemoryDb {
  rows: Record<string, Row[]> = Object.fromEntries([
    "payment_proof_events", "mall_orders", "mall_fulfillment_groups", "mall_extra_charge_quotes", "mall_payments",
    "mall_order_items", "mall_returns", "mall_order_events", "users", "system_settings",
    "notifications", "notification_outbox", "mall_invoice_intents", "invoices",
  ].map(name => [name, []]));
  calls: string[] = [];
  predicates: string[] = [];
  commits = 0;
  rollbacks = 0;
  private tail = Promise.resolve();
  table(name: string) {
    if (!(name in this.rows)) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`);
    return this.rows[name];
  }
  matches(row: Row, condition?: SQL) {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    this.predicates.push(query.sql);
    // Evaluate the correlated REVIEWING EXISTS from the actual service SQL.
    let expression = query.sql.replace(
      /exists \(select 1 from "mall_payments" where \("mall_payments"\."orderId" = "mall_orders"\."id" and "mall_payments"\."status" = \$(\d+)\)\)/gi,
      (_, n) => String(this.table("mall_payments").some(p => p.orderId === row.id && p.status === query.params[Number(n) - 1]))
    );
    if (/\b(select|exists)\b/i.test(expression)) throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`);
    expression = expression
      .replace(/"[^"]+"\."([^"]+)"/g, (_, field) => `r[${JSON.stringify(field === "settingKey" ? "key" : field)}]`)
      .replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`)
      .replace(/(r\["[^"]+"\]) ilike (p\[\d+\])/gi, "like($1,$2)")
      .replace(/\bAND\b/gi, "&&").replace(/\bOR\b/gi, "||")
      .replace(/\bIS NOT NULL\b/gi, "!= null").replace(/\bIS NULL\b/gi, "== null")
      .replace(/<>/g, "!==").replace(/(?<![<>!=])=(?!=)/g, "===");
    try {
      return !!Function("r", "p", "like", `return (${expression})`)(row, query.params,
        (value: string, pattern: string) => value.toLowerCase().includes(pattern.replace(/^%|%$/g, "").toLowerCase()));
    } catch { throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`); }
  }
  select(projection?: Row) {
    const state: { table?: Table; condition?: SQL; limit?: number; offset: number; sort?: SQL[] } = { offset: 0 };
    const chain = {
      from: (table: Table) => { state.table = table; this.table(getTableName(table)); return chain; },
      where: (condition: SQL) => { state.condition = condition; return chain; },
      orderBy: (...sort: SQL[]) => { state.sort = sort; return chain; },
      limit: (limit: number) => { state.limit = limit; return chain; },
      offset: (offset: number) => { state.offset = offset; return chain; },
      for: (mode: string) => { this.calls.push(`lock:${getTableName(state.table!)}:${mode}`); return chain; },
      // SQLWrapper for drizzle exists(): execute the generated predicate, not a stubbed boolean.
      getSQL: () => sql`select 1 from ${state.table!} where ${state.condition!}`,
      then: (resolve: (r: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(() => {
        const name = getTableName(state.table!);
        this.calls.push(`select:${name}`);
        let result = this.table(name).filter(row => this.matches(row, state.condition)).map(row => structuredClone(row));
        if (projection && "count" in projection) return [{ count: result.length }];
        if (state.sort?.length) {
          const sort = dialect.sqlToQuery(state.sort[0]).sql;
          const match = sort.match(/"[^"]+"\."([^"]+)" (asc|desc)/i);
          if (!match) throw new Error(`UNSUPPORTED_MOCK_SORT:${sort}`);
          result.sort((a, b) => (Number(a[match[1]]) - Number(b[match[1]])) * (match[2].toLowerCase() === "desc" ? -1 : 1));
        }
        result = result.slice(state.offset, state.limit === undefined ? undefined : state.offset + state.limit);
        if (projection) result = result.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])));
        return result;
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let done: Row[] | undefined;
    const run = () => {
      if (done) return structuredClone(done);
      this.calls.push(`write:${name}`);
      done = apply();
      return structuredClone(done);
    };
    const chain = {
      returning: (_?: unknown) => Promise.resolve().then(run),
      onConflictDoNothing: () => chain,
      then: (resolve: (r: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  insert(table: Table) {
    const name = getTableName(table);
    return { values: (values: Row) => this.mutation(name, () => {
      const rows = this.table(name);
      if (name === "mall_order_events" && rows.some(r => r.orderId === values.orderId && r.dedupeKey === values.dedupeKey)) return [];
      if (name === "mall_payments" && values.quoteId && rows.some(r => r.quoteId === values.quoteId)) return [];
      const row = { id: Math.max(0, ...rows.map(r => Number(r.id))) + 1, ...defaults(name), ...structuredClone(values) };
      rows.push(row);
      return [row];
    }) };
  }
  update(table: Table) {
    const name = getTableName(table);
    return { set: (fields: Row) => ({ where: (condition: SQL) => this.mutation(name, () => this.table(name).filter(row => this.matches(row, condition)).map(row => {
      for (const [key, value] of Object.entries(fields)) {
        if (value instanceof SQL) {
          const query = dialect.sqlToQuery(value);
          if (!/\."revision" \+ 1$/.test(query.sql)) throw new Error(`UNSUPPORTED_MOCK_UPDATE:${query.sql}`);
          row[key] = Number(row[key]) + 1;
        } else row[key] = structuredClone(value);
      }
      return row;
    })) }) };
  }
  execute() { throw new Error("UNEXPECTED_MOCK_EXECUTE_FORBIDDEN"); }
  async transaction<T>(fn: (tx: Tx) => Promise<T>) {
    let release!: () => void;
    const prior = this.tail;
    this.tail = new Promise<void>(r => { release = r; });
    await prior;
    const before = structuredClone(this.rows);
    try { const result = await fn(this as unknown as Tx); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
    finally { release(); }
  }
}
function defaults(name: string): Row {
  const common = { revision: 1, createdAt: created, updatedAt: created };
  if (name === "mall_payments") return { ...common, purpose: "BASE", amount: "400.00", currency: "TWD", status: "PENDING", groupId: null, quoteId: null, proofUrl: null, bankLastFive: null, note: null, submittedAt: null, reviewedAt: null, reviewedBy: null, reviewReason: null };
  if (name === "invoices") return { ...common, invoiceDate: null, invoiceNumber: null, amegoResponse: null };
  if (name === "mall_invoice_intents") return { ...common, attemptedAt: null, confirmedAt: null, lastError: null, preparedAt: created };
  if (name === "mall_extra_charge_quotes") return { ...common, status: "QUOTED", acceptedAt: null, acceptedBy: null };
  return common;
}
let db:MemoryDb;
const root=router({mall:router({submitPaymentProof:protectedProcedure.input(mallInputs.submitPaymentProof).mutation(({ctx,input})=>submitPaymentProof(ctx.user.id,input))}),mallAdmin:router({reviewPayment:adminProcedure.input(mallAdminInputs.reviewPayment).mutation(({ctx,input})=>reviewPayment(ctx.user.id,input))})});
const member=()=>root.createCaller({user:{id:10,role:"user",email:"member@example.invalid"},req:{headers:{}},res:{}} as any);
const admin=()=>root.createCaller({user:{id:90,role:"admin",email:"admin@example.invalid"},req:{headers:{}},res:{}} as any);
beforeEach(()=>{db=new MemoryDb();mocks.getDb.mockResolvedValue(db);mocks.withTransaction.mockImplementation((fn:any)=>db.transaction(fn));mocks.getUserPermissions.mockResolvedValue([]);mocks.prepare.mockResolvedValue(null);mocks.dispatch.mockReset();db.rows.mall_orders=[{id:1,userId:10,status:"OPEN",revision:1,expiresAt:null,amount:"400.00",paymentStatus:"PENDING",invoiceStatus:"NONE",createdAt:created,updatedAt:created}];db.rows.mall_payments=[{id:1,orderId:1,userId:10,...defaults("mall_payments")}];db.rows.system_settings=[{id:1,key:"cloudinary_cloud_name",value:"payment-test-only"}];});
const submit=(key="submit_001",rev=1,eventId:number|null=null,url=proof)=>({orderId:1,paymentId:1,proofUrl:url,submissionKey:key,expectedOrderRevision:rev,expectedProofEventId:eventId});
const review=(eventId:number,rev:number,key="review_001",approved=false)=>({paymentId:1,approved,operationKey:key,expectedOrderRevision:rev,expectedProofEventId:eventId,...(!approved?{reasonCode:"UNREADABLE" as const,customerReason:"請補傳清晰完整憑證",reason:"内部不可公开"}:{})});
describe("BF actual mall locked writer",()=>{
 it("new submission/review/resubmission preserves every round and public reasons",async()=>{const a=await member().mall.submitPaymentProof(submit());expect(a.operation.outcome).toBe("APPLIED");await admin().mallAdmin.reviewPayment(review(a.proofEventId!,2));const b=await member().mall.submitPaymentProof(submit("submit_002",3,a.proofEventId!,proof+"?second=1"));expect(b.proofEventId).not.toBe(a.proofEventId);expect(db.rows.payment_proof_events.map(e=>e.eventType)).toEqual(["SUBMITTED","REJECTED","SUBMITTED"]);expect(db.calls.indexOf("lock:mall_orders:update")).toBeLessThan(db.calls.indexOf("lock:mall_payments:update"));expect(JSON.stringify(projectProofReview(db.rows.payment_proof_events as any,{status:"waiting_review",canSubmit:false}))).not.toContain("内部不可公开");});
 it("same request exact payload replays after review, conflict for changed payload",async()=>{const i=submit();const a=await member().mall.submitPaymentProof(i);await admin().mallAdmin.reviewPayment(review(a.proofEventId!,2));const before=structuredClone(db.rows);const r=await member().mall.submitPaymentProof(i);expect(r.operation.outcome).toBe("REPLAYED");expect(db.rows).toEqual(before);await expect(member().mall.submitPaymentProof({...i,proofUrl:proof+"?changed=1"})).rejects.toMatchObject({code:"CONFLICT"});});
 it("null CAS differs from absent, stale proof/revision rejected without write",async()=>{await expect(member().mall.submitPaymentProof({orderId:1,proofUrl:proof})).rejects.toMatchObject({code:"PRECONDITION_FAILED"});const a=await member().mall.submitPaymentProof(submit());await expect(admin().mallAdmin.reviewPayment(review(a.proofEventId!,1))).rejects.toMatchObject({code:"CONFLICT"});await expect(admin().mallAdmin.reviewPayment({...review(a.proofEventId!,2),expectedProofEventId:null})).rejects.toMatchObject({code:"CONFLICT"});expect(db.rows.payment_proof_events).toHaveLength(1);});
 it("foreign member cannot discover or write proof history",async()=>{const foreign=root.createCaller({user:{id:11,role:"user"},req:{headers:{}},res:{}} as any);await expect(foreign.mall.submitPaymentProof(submit())).rejects.toMatchObject({code:"NOT_FOUND"});expect(db.rows.payment_proof_events).toHaveLength(0);});
 it("concurrent approvals: one application; replay never repeats invoice side effect",async()=>{const a=await member().mall.submitPaymentProof(submit());mocks.prepare.mockResolvedValue({orderId:1,intentId:1,invoiceId:1,state:"PREPARED"});mocks.dispatch.mockRejectedValue(new Error("secondary external failure"));const i=review(a.proofEventId!,2,"approve_001",true);const results=await Promise.all([admin().mallAdmin.reviewPayment(i),admin().mallAdmin.reviewPayment(i)]);expect(results.map(r=>r.operation.outcome)).toEqual(["APPLIED","REPLAYED"]);expect(db.rows.mall_payments[0].status).toBe("APPROVED");expect(mocks.dispatch).toHaveBeenCalledTimes(1);expect(db.rows.payment_proof_events.filter(e=>e.eventType === "APPROVED")).toHaveLength(1);});
 it("stale old approval cannot approve the next proof round",async()=>{const a=await member().mall.submitPaymentProof(submit());const stale=review(a.proofEventId!,2,"old_approval",true);await admin().mallAdmin.reviewPayment(review(a.proofEventId!,2));await member().mall.submitPaymentProof(submit("submit_002",3,a.proofEventId!));await expect(admin().mallAdmin.reviewPayment(stale)).rejects.toMatchObject({code:"CONFLICT"});expect(db.rows.mall_payments[0].status).toBe("REVIEWING");});
 it("review waiting is not REVIEW_STARTED and future timestamps remain unknown",()=>{const event={id:1,eventType:"SUBMITTED",proofUrl:proof,originalSubmittedAt:new Date("2026-01-01T00:00:00Z"),createdAt:new Date("2026-01-01T00:00:00Z"),actorUserId:99,operationKey:"secret_key",requestHash:"a".repeat(64)};const p=projectProofReview([event] as any,{status:"waiting_review",canSubmit:false},new Date("2026-01-01T01:00:00Z"));expect(p.displayState).toBe("WAITING_REVIEW");expect(p.waitingAgeSeconds).toBe(3600);expect(JSON.stringify(p)).not.toContain("secret_key");const future=projectProofReview([{...event,originalSubmittedAt:new Date("2027-01-01Z"),createdAt:new Date("2027-01-01Z")}] as any,{status:"waiting_review",canSubmit:false},new Date("2026-01-01Z"));expect(future.waitingAgeSeconds).toBeNull();});
});
