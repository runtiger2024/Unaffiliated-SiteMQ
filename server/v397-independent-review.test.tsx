import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import type { MallOrder, MallInvoiceIntent, Invoice, Shipment, User } from "../drizzle/schema";
import type { Tx } from "./services/mallCore";
import type { AccountDeletionDb } from "./services/shipmentAnonymization";
import type { MallInvoiceIntentPayload } from "../shared/mallV397Invoice";
import type { ShipmentCompletionDTO, ShipmentCompletionResultDTO } from "../shared/mallV397Lifecycle";
import type { ShipmentCompletionInput } from "../shared/shipmentCompletion";
const io = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("INDEPENDENT_UNCONFIGURED_IO_FAIL_CLOSED"); };
  return {
    forbidden,
    tx: vi.fn<(fn: (tx: import("./services/mallCore").Tx) => Promise<unknown>) => Promise<unknown>>(forbidden),
    deletionDb: vi.fn<() => Promise<unknown>>(forbidden),
    grants: vi.fn<(id: number) => Promise<string[]>>(forbidden),
    issue: vi.fn<(payload: import("../shared/mallV397Invoice").MallInvoiceIntentPayload) => Promise<unknown>>(forbidden),
    lookup: vi.fn<(key: string, merchant: string) => Promise<unknown>>(forbidden),
  };
});
vi.mock("./db", async () => {
  const actual = await vi.importActual<typeof import("./db")>("./db");
  return new Proxy({ deleteUserById: actual.deleteUserById, withTransaction: io.tx, getUserPermissions: io.grants, getDb: io.forbidden }, { get(target, key) { if (key === "then") return undefined; if (key in target) return Reflect.get(target, key); return io.forbidden; } });
});
vi.mock("./db/core", () => ({ getDb: io.deletionDb, withTransaction: io.forbidden }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./services/amego", () => ({ issueMallInvoiceExact: io.issue, queryMallInvoiceExact: io.lookup, voidMallInvoiceExact: io.forbidden, allowanceMallInvoiceExact: io.forbidden }));
vi.mock("./linePush", () => ({ sendLinePush: io.forbidden, writePushLog: io.forbidden, getSiteUrl: io.forbidden }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: io.forbidden }));
vi.mock("@/lib/trpc", () => ({ trpc: new Proxy({}, { get: io.forbidden }) }));
vi.mock("@/components/ui/button", () => ({ Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button> }));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) => open ? <div role="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children?: ReactNode }) => <header>{children}</header>,
  DialogTitle: ({ children }: { children?: ReactNode }) => <h3>{children}</h3>,
  DialogDescription: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children?: ReactNode }) => <footer>{children}</footer>,
}));
import { deleteUserById } from "./db/users";
import { deleteUserById as rootDeleteUserById } from "./db";
import { dispatchPreparedMallInvoice } from "./services/mallInvoice";
import { invoicePayloadHash, parseMallInvoiceReceipt } from "./services/mallInvoiceSnapshot";
import { assertShipmentPatchAllowed } from "./services/shipmentLifecycle";
import { CompletionUI } from "../client/src/components/completionUI";
const at = new Date("2026-11-16T12:00:00.000Z");
const payload: MallInvoiceIntentPayload = { version: 397, orderId: 1, orderKey: "MALL-1", merchantIdentity: "AMEGO:12345678:f0401-v397", buyerIdentifier: "0000000000", buyerName: "獨立測試買方快照", buyerEmail: null, items: [{ sourceItemId: 2, sourceGroupId: 3, description: "成立品名", quantity: 1, unitPrice: "400.00", amount: "400.00" }], salesAmount: "400.00", taxAmount: "0.00", totalAmount: "400.00", currency: "TWD" };
const orderFixture: MallOrder = { id: 1, orderNo: "FS202611162000-0001", userId: 9, idempotencyKey: "independent-checkout-1", requestHash: "a".repeat(64), status: "OPEN", paymentStatus: "APPROVED", amount: "400.00", currency: "TWD", recipientSnapshot: null, invoiceSnapshot: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "", buyerName: payload.buyerName }, customerNote: null, memberSnapshot: null, pricingConfirmedAt: at, pricingTokenHash: null, paymentWindowHours: null, expiresAt: null, invoiceStatus: "ISSUING", invoiceId: 10, invoiceNumber: null, invoiceRequestKey: "MALL-1", revision: 3, cancelledAt: null, completedAt: null, createdAt: at, updatedAt: at };
const intentFixture: MallInvoiceIntent = { id: 20, orderId: 1, invoiceId: 10, orderKey: "MALL-1", merchantIdentity: payload.merchantIdentity, payload, payloadHash: invoicePayloadHash(payload), state: "UNKNOWN", revision: 2, preparedBy: 99, preparedAt: at, attemptedAt: at, confirmedAt: null, lastError: "UNKNOWN", createdAt: at, updatedAt: at };
const invoiceFixture: Invoice = { id: 10, orderId: "MALL-1", userId: 9, shipmentId: null, invoiceNumber: null, invoiceDate: null, randomNumber: null, buyerIdentifier: payload.buyerIdentifier, buyerName: payload.buyerName, buyerEmail: null, carrierType: null, carrierId: null, npoban: null, salesAmount: "400.00", taxAmount: "0.00", totalAmount: "400.00", items: [{ description: "成立品名", quantity: 1, unitPrice: 400, amount: 400 }], status: "error", amegoResponse: null, errorMessage: "UNKNOWN", createdAt: at, updatedAt: at };
const shipmentFixture: Shipment = { id: 71, shipmentNo: "LH20261116001", numberScheme: null, taipeiBusinessDate: null, dailySequence: null, recipientName: "獨立測試會員", phone: "0900000000", shippingAddress: "測試台灣地址", idNumber: "TEST_ONLY", taxId: null, invoiceTitle: null, note: null, adminNote: null, additionalServices: null, deliveryLocationRate: null, deliveryLocationName: null, status: "DELIVERED", revision: 9, deliveredAt: at, completedAt: at, completedBy: 99, completedByRole: "STAFF", completionRequestKey: "independent-completion-1", totalCost: 100, totalWeight: 1, totalCbm: 1, totalCai: 1, packageCount: 1, trackingNumberTW: null, paymentProof: null, paymentProofUploadedAt: null, carrierType: "專車派送", carrierId: null, loadingDate: null, containerDate: null, feeAdjustNote: null, originalFee: null, returnReason: null, invoiceNumber: null, invoiceDate: null, invoiceRandomCode: null, invoiceStatus: null, productUrl: null, shipmentProductImages: null, paymentMethod: "TRANSFER", pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0", breakdownJson: null, transactionId: null, appRequestKey: null, userId: 9, disclaimerAgreedAt: null, warehouseId: 2, sourceOrderId: null, sourceOrderItemId: null, createdAt: at, updatedAt: at };
type Row = Record<string, unknown>;
class InvoiceMemory {
  order = structuredClone(orderFixture); intent = structuredClone(intentFixture); invoice = structuredClone(invoiceFixture); writes: string[] = []; inside = false;
  records: Record<string, Row[]> = { activity_logs: [], mall_order_events: [], notifications: [] };
  table(name: string): Row[] { if (name === "mall_orders") return [this.order]; if (name === "mall_invoice_intents") return [this.intent]; if (name === "invoices") return [this.invoice]; if (name === "users") return [{id:9,lineUserId:null}]; if (this.records[name]) return this.records[name]; throw new Error(`INDEPENDENT_UNMOCKED_TABLE:${name}`); }
  predicate(table: string, condition?: SQL) { if (!condition) return () => true; const q=new PgDialect().sqlToQuery(condition); const match=new RegExp(`^"${table}"\\."([^"]+)" = \\$(\\d+)$`).exec(q.sql); if (!match) throw new Error(`INDEPENDENT_UNMOCKED_SQL:${q.sql}`); return (row: Row) => row[match[1]] === q.params[Number(match[2])-1]; }
  select = (_projection?: Row) => { let table="", condition: SQL | undefined; const q={from:(t:PgTable)=>{table=getTableName(t);return q;},where:(c:SQL)=>{condition=c;return q;},for:(mode:string)=>{if(!this.inside || mode!=="update")throw new Error("UNMOCKED_LOCK");return q;},then:(resolve:(rows:Row[])=>unknown,reject?:(e:unknown)=>unknown)=>Promise.resolve().then(()=>structuredClone(this.table(table).filter(this.predicate(table,condition)))).then(resolve,reject)};return q; };
  update = (t: PgTable) => ({set:(data:Row)=>({where:(condition:SQL)=>{if(!this.inside)throw new Error("INDEPENDENT_WRITE_OUTSIDE_TX");const table=getTableName(t);const rows=this.table(table).filter(this.predicate(table,condition));for(const row of rows)for(const [key,value] of Object.entries(data)){if(key==="revision" && typeof value === "object")row.revision=Number(row.revision)+1;else row[key]=structuredClone(value);}this.writes.push(table);return Promise.resolve();}})});
  insert = (t: PgTable) => ({values:(data:Row)=>{let done:Row[]|undefined;const table=getTableName(t);const run=()=>{if(!this.inside)throw new Error("INDEPENDENT_WRITE_OUTSIDE_TX");if(!done){const rows=this.table(table);if(table==="mall_order_events"&&rows.some(r=>r.orderId===data.orderId&&r.dedupeKey===data.dedupeKey))done=[];else{done=[{id:rows.length+1,...structuredClone(data)}];rows.push(...done);}this.writes.push(table);}return structuredClone(done);};const q={onConflictDoNothing:()=>q,returning:async()=>run(),then:(resolve:(rows:Row[])=>unknown,reject?:(e:unknown)=>unknown)=>Promise.resolve().then(run).then(resolve,reject)};return q;}});
  async transact(fn:(tx:Tx)=>Promise<unknown>){if(this.inside)throw new Error("NESTED_TX_FORBIDDEN");const before=structuredClone({order:this.order,intent:this.intent,invoice:this.invoice,records:this.records,writes:this.writes});this.inside=true;try{return await fn(this as unknown as Tx);}catch(error){Object.assign(this,before);throw error;}finally{this.inside=false;}}
}
const accountFixture: User = {
  id: 9, openId: "independent:owner-9", piggyId: "private-piggy-9", email: "owner9@example.test",
  invoiceEmail: null,
  passwordHash: "independent-noncredential", name: "獨立測試會員", avatar: "private-avatar",
  phone: "0900000000", defaultAddress: "private-address", defaultTaxId: "12345678",
  defaultInvoiceTitle: "private-title", permissions: ["shipments"], isActive: true, loginMethod: "apple",
  role: "user", level: "VIP", memberNo: "private-member-9", referralCode: "private-referral-9",
  referrerId: 4, lineUserId: "private-line-9", lineDisplayName: "private-line-name", linePictureUrl: "private-line-picture",
  lineLinkedAt: at, emailVerified: true, emailVerifyToken: "private-verify", emailVerifyExpiry: at,
  passwordResetToken: "private-reset", passwordResetExpiry: at, notificationPrefs: { email: true, line: true },
  createdAt: at, updatedAt: at, lastSignedIn: at,
};
const deletionChildren = ["app_refresh_tokens", "app_push_devices", "app_oauth_handoffs", "user_external_identities", "email_otps", "comment_likes", "note_likes", "comments", "user_notes", "notification_outbox", "notifications", "recipients", "referral_rewards", "admin_role_assignments", "line_push_logs", "mall_wishlist_items", "member_onboarding_progress", "mall_cart_items", "wallets", "transactions"];
const sqlDialect = new PgDialect();
/** Independently whitelist complete generated predicates, not a mock's expected results. */
function deletionPredicate(table: string, condition: SQL): (row: Row) => boolean {
  const query = sqlDialect.sqlToQuery(condition);
  const text = query.sql.replace(/\s+/g, " ").trim();
  const column = (name: string) => `"${table}"."${name}"`;
  const equal = (name: string, position: number) => `${column(name)} = $${position}`;
  const read = (row: Row, name: string): unknown => {
    if (!Object.hasOwn(row, name)) throw new Error(`INDEPENDENT_UNKNOWN_COLUMN:${table}.${name}`);
    return row[name];
  };
  const singleColumns: Record<string, string> = Object.fromEntries(deletionChildren.map(name => [name, name === "transactions" ? "walletId" : name === "referral_rewards" ? "referrerId" : name === "email_otps" ? "email" : "userId"]));
  if (table === "users") singleColumns.users = "id";
  if (table === "wallets" && text === equal("id", 1) && query.params.length === 1) return row => read(row, "id") === query.params[0];
  const single = singleColumns[table];
  if (single && text === equal(single, 1) && query.params.length === 1) return row => read(row, single) === query.params[0];
  if (table === "email_otps" && text === `lower(${column("email")}) = $1` && query.params.length === 1) return row => {
    const email = read(row, "email"); if (typeof email !== "string") throw new Error("INDEPENDENT_OTP_EMAIL_TYPE"); return email.toLowerCase() === query.params[0];
  };
  const pairs: Record<string, { left: string; right: string; operator: "and" | "or" }> = {
    users: { left: "id", right: "openId", operator: "and" },
    shipments: text.includes('"revision"') ? { left: "id", right: "revision", operator: "and" } : { left: "userId", right: "completedBy", operator: "or" },
    app_oauth_handoffs: { left: "userId", right: "initiatorUserId", operator: "or" },
  };
  const pair = pairs[table];
  if (pair && text === `(${equal(pair.left, 1)} ${pair.operator} ${equal(pair.right, 2)})` && query.params.length === 2) return row => {
    const left = read(row, pair.left) === query.params[0]; const right = read(row, pair.right) === query.params[1];
    return pair.operator === "and" ? left && right : left || right;
  };
  throw new Error(`INDEPENDENT_UNSUPPORTED_SQL:${text}`);
}
class IndependentDeletionStore {
  state = {
    users: [structuredClone(accountFixture), { ...structuredClone(accountFixture), id: 99, openId: "independent:staff-99", email: "staff99@example.test", role: "admin" as const }],
    shipments: [structuredClone(shipmentFixture)],
    packages: [{ id: 701, shipmentId: 71, userId: 9, status: "DELIVERED" }],
    timeline: [{ id: 401, shipmentId: 71, actorUserId: 99, action: "CONFIRM_COMPLETE", createdAt: at }],
    audits: [] as Row[], children: new Map<string, Row[]>(),
  };
  trace: string[] = []; predicates: { table: string; sql: string; params: unknown[] }[] = [];
  inside = false; failure = ""; casFailure: "shipment" | "identity" | null = null;
  constructor() {
    for (const table of deletionChildren) this.state.children.set(table, [{ id: 901, userId: 9 }, { id: 902, userId: 99 }]);
    this.state.children.set("app_oauth_handoffs", [{ id: 901, userId: 9, initiatorUserId: null }, { id: 902, userId: 99, initiatorUserId: 9 }, { id: 903, userId: 99, initiatorUserId: null }]);
    this.state.children.set("email_otps", [{ id: 901, email: "OWNER9@EXAMPLE.TEST" }, { id: 902, email: "staff99@example.test" }]);
    this.state.children.set("referral_rewards", [{ id: 901, referrerId: 9 }, { id: 902, referrerId: 99 }]);
    this.state.children.set("wallets", [{ id: 501, userId: 9 }, { id: 502, userId: 99 }]);
    this.state.children.set("transactions", [{ id: 601, walletId: 501 }, { id: 602, walletId: 502 }]);
  }
  rows(table: string): Row[] {
    if (table === "users") return this.state.users;
    if (table === "shipments") return this.state.shipments;
    if (table === "activity_logs") return this.state.audits;
    const rows = this.state.children.get(table); if (!rows) throw new Error(`INDEPENDENT_UNCONFIGURED_TABLE:${table}`); return rows;
  }
  step(stage: string) {
    if (!this.inside) throw new Error("INDEPENDENT_WRITE_OR_LOCK_OUTSIDE_TX");
    if (this.failure === stage) throw new Error(`INDEPENDENT_INJECTED_FAILURE:${stage}`);
    this.trace.push(stage);
  }
  filter(table: string, condition: SQL): Row[] {
    const predicate = deletionPredicate(table, condition); const query = sqlDialect.sqlToQuery(condition);
    this.predicates.push({ table, sql: query.sql, params: [...query.params] });
    return this.rows(table).filter(predicate);
  }
  project(rows: Row[], projection?: Row): Row[] {
    if (!projection) return structuredClone(rows);
    return rows.map(row => Object.fromEntries(Object.keys(projection).map(key => {
      if (!Object.hasOwn(row, key)) throw new Error(`INDEPENDENT_UNKNOWN_PROJECTION:${key}`); return [key, row[key]];
    })));
  }
  select = (projection?: Row) => {
    let table = ""; let condition: SQL | null = null; let lock = ""; let order: SQL[] = [];
    const resolveRows = () => {
      if (!["users", "shipments", "wallets"].includes(table) || !condition) throw new Error(`INDEPENDENT_UNSUPPORTED_SELECT:${table}`);
      if (lock !== (table === "users" ? "no key update" : "update")) throw new Error(`INDEPENDENT_UNSUPPORTED_LOCK:${table}:${lock}`);
      if (table !== "users" && (order.length !== 1 || sqlDialect.sqlToQuery(order[0]).sql !== `"${table}"."id" asc`)) throw new Error("INDEPENDENT_UNSUPPORTED_LOCK_ORDER");
      this.step(`lock:${table}:${lock}`);
      const rows = this.filter(table, condition); if (order.length) rows.sort((a, b) => Number(a.id) - Number(b.id));
      return this.project(rows, projection);
    };
    const q = {
      from: (target: PgTable) => { table = getTableName(target); return q; },
      where: (value: SQL) => { condition = value; return q; },
      orderBy: (...values: SQL[]) => { order = values; return q; },
      for: (value: string) => { lock = value; return q; },
      then: (resolve: (rows: Row[]) => unknown, reject?: (cause: unknown) => unknown) => Promise.resolve().then(resolveRows).then(resolve, reject),
    }; return q;
  };
  update = (target: PgTable) => ({ set: (patch: Row) => ({ where: (condition: SQL) => ({ returning: async (projection: Row) => {
    const table = getTableName(target); if (!["shipments", "users"].includes(table)) throw new Error(`INDEPENDENT_UNSUPPORTED_UPDATE:${table}`);
    this.step(`update:${table}`);
    if (table === "shipments") {
      if (Object.keys(patch).sort().join(",") !== "revision,updatedAt" || !Number.isSafeInteger(patch.revision) || !(patch.updatedAt instanceof Date)) throw new Error("INDEPENDENT_IMMUTABLE_SHIPMENT_PATCH");
      if (this.casFailure === "shipment") this.state.shipments[0].revision++;
    } else if (this.casFailure === "identity") this.state.users[0].openId = "independent:concurrent-identity";
    const rows = this.filter(table, condition);
    for (const row of rows) {
      if (table === "shipments" && patch.revision !== Number(row.revision) + 1) throw new Error("INDEPENDENT_REVISION_NOT_INCREMENTED");
      for (const key of Object.keys(patch)) if (!Object.hasOwn(row, key)) throw new Error(`INDEPENDENT_UNKNOWN_PATCH:${key}`);
      Object.assign(row, patch);
    }
    return this.project(rows, projection);
  } }) }) });
  delete = (target: PgTable) => ({ where: async (condition: SQL) => {
    const table = getTableName(target); if (!deletionChildren.includes(table)) throw new Error(`INDEPENDENT_UNSUPPORTED_DELETE:${table}`);
    this.step(`delete:${table}`); const doomed = new Set(this.filter(table, condition));
    this.state.children.set(table, this.rows(table).filter(row => !doomed.has(row)));
  } });
  insert = (target: PgTable) => ({ values: async (row: Row) => {
    if (getTableName(target) !== "activity_logs" || !["SHIPMENT_ACCOUNT_ANONYMIZED", "ACCOUNT_ANONYMIZED"].includes(String(row.action))) throw new Error("INDEPENDENT_UNSUPPORTED_INSERT");
    this.step(`audit:${String(row.action)}`); this.state.audits.push(structuredClone(row));
  } });
  transaction = async (fn: (tx: IndependentDeletionStore) => Promise<unknown>) => {
    if (this.inside) throw new Error("INDEPENDENT_NESTED_TX");
    const snapshot = structuredClone(this.state); const trace = [...this.trace]; const predicates = [...this.predicates]; this.inside = true;
    try { return await fn(this); } catch (cause) { this.state = snapshot; this.trace = trace; this.predicates = predicates; throw cause; } finally { this.inside = false; }
  };
  adapter(): AccountDeletionDb { return { transaction: this.transaction } as unknown as AccountDeletionDb; }
}
// Installed ReactDOM reconciler + real React hooks. This host has no network or layout engine.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null; childNodes: HostNode[] = []; ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode | null) { if (!before) return this.appendChild(node); node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node; }
  removeChild(node: HostNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { if (!this.parentNode) return null; return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value: string) { this.childNodes = []; if (value) { const node = new HostNode(3, "#text", value); node.ownerDocument = this.ownerDocument; this.appendChild(node); } }
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>(); style = { setProperty: (_key: string, _value: string) => {} }; value = ""; checked = false; disabled = false; namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); if (key === "disabled") this.disabled = true; }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); if (key === "disabled") this.disabled = false; }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const el = new HostElement(name); el.ownerDocument = this; return el; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const node = new HostNode(3, "#text", value); node.ownerDocument = this; return node; }
}
let root: Root | null = null; let container: HostElement;
function elements(node: HostNode = container): HostElement[] { return [...(node instanceof HostElement ? [node] : []), ...node.childNodes.flatMap(child => elements(child))]; }
async function click(label: string) { const el = elements().find(n => n.tagName === "BUTTON" && n.textContent === label); if (!el || el.disabled) throw new Error(`MISSING_ENABLED_BUTTON:${label}`); const key = Object.keys(el).find(k => k.startsWith("__reactProps$")); const props: unknown = key ? Reflect.get(el, key) : null; if (!props || typeof props !== "object" || !("onClick" in props) || typeof props.onClick !== "function") throw new Error("MISSING_ACTUAL_REACT_HANDLER"); const callback = props.onClick; await act(async () => { await callback({}); }); }
async function mount(node: ReactNode) { if (!root) { const document = new HostDocument(); const window = { document, innerWidth: 600, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {} }; document.defaultView = window; vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", HostElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); container = document.createElement("div"); root = createRoot(container as unknown as Element); } const currentRoot = root; await act(async () => { currentRoot.render(node); }); }
const view: ShipmentCompletionDTO = { completedAt: null, completedBy: null, completedByRole: null, deliveredAt: at.toISOString(), revision: 8, canComplete: true, ineligibleReason: null };
const confirm = vi.fn<(input: ShipmentCompletionInput) => Promise<ShipmentCompletionResultDTO>>();
const refresh = vi.fn<() => Promise<void>>();
function ui(completion = view) { return <CompletionUI shipmentId={71} shipmentNo="LH20261116001" status="DELIVERED" completion={completion} confirm={confirm} refresh={refresh} />; }
function queryResponse(invoiceType = "C0401", status = 99) { return { code: 0, data: { invoice_number: "AB12345678", invoice_type: invoiceType, invoice_status: status, order_id: "MALL-1", buyer_identifier: payload.buyerIdentifier, buyer_name: payload.buyerName, seller_identifier: "12345678", total_amount: "400.00", sales_amount: "400.00", tax_amount: "0.00", invoice_date: "20261115", wait: [] } }; }
beforeEach(() => { vi.clearAllMocks(); for (const fn of [io.tx, io.deletionDb, io.grants, io.issue, io.lookup, confirm]) fn.mockImplementation(io.forbidden); refresh.mockResolvedValue(); vi.spyOn(Socket.prototype, "connect").mockImplementation(io.forbidden); vi.spyOn(http, "request").mockImplementation(io.forbidden); vi.spyOn(https, "request").mockImplementation(io.forbidden); vi.stubGlobal("fetch", io.forbidden); });
afterEach(async () => { if (root) { const currentRoot = root; await act(async () => currentRoot.unmount()); root = null; } vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function assertErasedAccount(user: User) {
  expect(user).toMatchObject({ isActive: false, loginMethod: "deleted", name: "已刪除帳戶", permissions: [], role: "user", level: "NORMAL", emailVerified: false, notificationPrefs: { email: false, line: false } });
  expect(user.openId).toMatch(/^deleted:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  for (const field of ["piggyId", "email", "passwordHash", "avatar", "phone", "defaultAddress", "defaultTaxId", "defaultInvoiceTitle", "memberNo", "referralCode", "referrerId", "lineUserId", "lineDisplayName", "linePictureUrl", "lineLinkedAt", "emailVerifyToken", "emailVerifyExpiry", "passwordResetToken", "passwordResetExpiry"] as const) expect(user[field], field).toBeNull();
}
const deletionEntries = [
  { name: "split", run: (store: IndependentDeletionStore, id = 9) => { io.deletionDb.mockResolvedValue(store); return deleteUserById(id); } },
  { name: "root", run: (store: IndependentDeletionStore, id = 9) => rootDeleteUserById(id, store.adapter()) },
];
for (const entry of deletionEntries) describe(`independent actual ${entry.name} account anonymization`, () => {
  it("keeps original owner, staff actor, timestamps, receipt and timeline while incrementing exact revision CAS", async () => {
    const store = new IndependentDeletionStore();
    Object.assign(store.state.shipments[0], { invoiceNumber: "TEST-ORIGINAL-RECEIPT", invoiceDate: at, invoiceStatus: "issued", paymentProof: "MANUAL:independent", trackingNumberTW: "ORIGINAL-TW", loadingDate: at, containerDate: at, appRequestKey: "same-independent-client-key" });
    const before = structuredClone(store.state); const receipt = before.shipments[0];
    expect(() => assertShipmentPatchAllowed(receipt, { userId: 0 })).toThrow("SHIPMENT_ALREADY_COMPLETED");
    await entry.run(store);
    const after = store.state.shipments[0]; expect(after.updatedAt).toBeInstanceOf(Date);
    expect(after).toEqual({ ...receipt, revision: receipt.revision + 1, updatedAt: after.updatedAt });
    expect(store.state.packages).toEqual(before.packages); expect(store.state.timeline).toEqual(before.timeline);
    expect(store.state.users).toHaveLength(2); expect(store.state.users[0].id).toBe(9); assertErasedAccount(store.state.users[0]);
    expect(store.state.users[1]).toEqual(before.users[1]);
    expect(store.trace.slice(0, 3)).toEqual(["lock:users:no key update", "lock:shipments:update", "update:shipments"]);
    expect(store.predicates.filter(value => value.table === "shipments")).toEqual([
      { table: "shipments", sql: '("shipments"."userId" = $1 or "shipments"."completedBy" = $2)', params: [9, 9] },
      { table: "shipments", sql: '("shipments"."id" = $1 and "shipments"."revision" = $2)', params: [71, 9] },
    ]);
    expect(store.state.audits.map(row => row.action)).toEqual(["SHIPMENT_ACCOUNT_ANONYMIZED", "ACCOUNT_ANONYMIZED"]);
    expect(JSON.parse(String(store.state.audits[0].details))).toMatchObject({ subjectUserId: 9, ownerAnonymized: true, completionActorAnonymized: false, previousRevision: 9, revision: 10 });
    for (const table of deletionChildren) expect(store.rows(table).map(row => row.id), table).toEqual([table === "app_oauth_handoffs" ? 903 : table === "wallets" ? 502 : table === "transactions" ? 602 : 902]);
  });
  it("keeps the deleted MEMBER as their own original completion actor and FK identity", async () => {
    const store = new IndependentDeletionStore(); Object.assign(store.state.shipments[0], { completedBy: 9, completedByRole: "MEMBER" });
    const before = structuredClone(store.state.shipments[0]); await entry.run(store);
    expect(store.state.shipments[0]).toEqual({ ...before, revision: 10, updatedAt: store.state.shipments[0].updatedAt });
    expect(store.state.users.find(user => user.id === store.state.shipments[0].completedBy)?.isActive).toBe(false);
    expect(JSON.parse(String(store.state.audits[0].details))).toMatchObject({ ownerAnonymized: true, completionActorAnonymized: true });
  });
  it("deleting only the STAFF actor versions the receipt without reparenting the other member", async () => {
    const store = new IndependentDeletionStore(); const before = structuredClone(store.state); await entry.run(store, 99);
    expect(store.state.shipments[0]).toEqual({ ...before.shipments[0], revision: 10, updatedAt: store.state.shipments[0].updatedAt });
    expect(store.state.users[0]).toEqual(before.users[0]); assertErasedAccount(store.state.users[1]);
    expect(JSON.parse(String(store.state.audits[0].details))).toMatchObject({ ownerAnonymized: false, completionActorAnonymized: true });
  });
  it("retains distinct erased tombstones and identical per-owner request keys without a sentinel collision", async () => {
    const store = new IndependentDeletionStore();
    Object.assign(store.state.shipments[0], { completedBy: 9, completedByRole: "MEMBER", appRequestKey: "identical-independent-key" });
    store.state.shipments.push({ ...structuredClone(store.state.shipments[0]), id: 72, shipmentNo: "LH20261116002", userId: 99, completedBy: 99 });
    store.state.packages.push({ id: 702, shipmentId: 72, userId: 99, status: "DELIVERED" });
    const before = structuredClone(store.state); await entry.run(store); await entry.run(store, 99);
    expect(store.state.users.map(user => user.id)).toEqual([9, 99]); for (const user of store.state.users) assertErasedAccount(user);
    expect(store.state.users[0].openId).not.toBe(store.state.users[1].openId);
    expect(store.state.shipments).toEqual(before.shipments.map(row => ({ ...row, revision: row.revision + 1, updatedAt: store.state.shipments.find(after => after.id === row.id)?.updatedAt })));
    expect(store.state.shipments.map(row => [row.userId, row.appRequestKey])).toEqual([[9, "identical-independent-key"], [99, "identical-independent-key"]]);
    expect(store.state.packages).toEqual(before.packages); expect(store.state.timeline).toEqual(before.timeline);
  });
  it("erases an ordinary inactive account, then repeats without a new identity, revision or audit", async () => {
    const store = new IndependentDeletionStore(); store.state.users[0].isActive = false; await entry.run(store); assertErasedAccount(store.state.users[0]);
    const before = structuredClone(store.state); await entry.run(store); expect(store.state).toEqual(before);
    await entry.run(store, 999); expect(store.state).toEqual(before);
  });
  for (const stage of ["update:shipments", "audit:SHIPMENT_ACCOUNT_ANONYMIZED", "delete:app_push_devices", "update:users", "audit:ACCOUNT_ANONYMIZED"]) it(`rolls back the whole account, history, CAS and cleanup after ${stage} failure`, async () => {
    const store = new IndependentDeletionStore(); const before = structuredClone(store.state); store.failure = stage;
    await expect(entry.run(store)).rejects.toThrow(`INDEPENDENT_INJECTED_FAILURE:${stage}`);
    expect(store.state).toEqual(before); expect(store.trace).toEqual([]); expect(store.predicates).toEqual([]); expect(store.inside).toBe(false);
  });
  for (const kind of ["shipment", "identity"] as const) it(`lost ${kind} CAS rolls back instead of accepting stale history`, async () => {
    const store = new IndependentDeletionStore(); const before = structuredClone(store.state); store.casFailure = kind;
    await expect(entry.run(store)).rejects.toThrow(kind === "shipment" ? "ACCOUNT_DELETION_SHIPMENT_REVISION_CONFLICT" : "ACCOUNT_DELETION_IDENTITY_CONFLICT");
    expect(store.state).toEqual(before); expect(store.trace).toEqual([]);
  });
  it("rejects exhausted revision without erasing credentials or touching immutable history", async () => {
    const store = new IndependentDeletionStore(); store.state.shipments[0].revision = 2147483647; const before = structuredClone(store.state);
    await expect(entry.run(store)).rejects.toThrow("ACCOUNT_DELETION_SHIPMENT_REVISION_INVALID"); expect(store.state).toEqual(before);
  });
});
describe("independent review: actual isolated service boundaries", () => {
  it("absent deletion adapters and unavailable split database never fall back to live IO", async () => { await expect(deleteUserById(9)).rejects.toThrow("INDEPENDENT_UNCONFIGURED_IO"); await expect(rootDeleteUserById(9)).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN"); io.deletionDb.mockResolvedValue(null); await expect(deleteUserById(9)).rejects.toThrow("資料庫連線失敗"); });
  it("ordinary UNKNOWN recovery uses original merchant/key only outside tx and never issues", async () => { const mem = new InvoiceMemory(); io.tx.mockImplementation(fn => mem.transact(fn)); io.lookup.mockImplementation(async (key, merchant) => { expect(mem.inside).toBe(false); expect([key, merchant]).toEqual(["MALL-1", payload.merchantIdentity]); return queryResponse(); }); const result = await dispatchPreparedMallInvoice(99, { orderId: 1, intentId: 20, invoiceId: 10, state: "UNKNOWN" }, { issue: io.issue, lookup: io.lookup }); expect(result.status).toBe("ISSUED"); expect(io.issue).not.toHaveBeenCalled(); expect(mem.intent.state).toBe("CONFIRMED"); expect(mem.invoice.status).toBe("issued"); expect(mem.order.invoiceStatus).toBe("ISSUED"); expect(mem.invoice.invoiceDate?.toISOString()).toBe("2026-11-15T00:00:00.000Z"); });
  it("confirmed official-shaped nested void recovery stores terminal VOIDED and exact original date without reissuing", async () => { const response = queryResponse("C0501", 99); expect(parseMallInvoiceReceipt(response, payload, true)?.voided).toBe(true); const mem = new InvoiceMemory(); io.tx.mockImplementation(fn => mem.transact(fn)); io.lookup.mockImplementation(async (key, merchant) => { expect(mem.inside).toBe(false); expect([key, merchant]).toEqual(["MALL-1", payload.merchantIdentity]); return response; }); const prepared = { orderId: 1, intentId: 20, invoiceId: 10, state: "UNKNOWN" as const }; const result = await dispatchPreparedMallInvoice(99, prepared, { issue: io.issue, lookup: io.lookup }); expect(result.status).toBe("VOIDED"); expect(mem.invoice.status).toBe("voided"); expect(mem.order.invoiceStatus).toBe("VOIDED"); expect(mem.intent.state).toBe("CONFIRMED"); expect(mem.invoice.invoiceDate?.toISOString()).toBe("2026-11-15T00:00:00.000Z"); expect(mem.invoice.invoiceNumber).toBe("AB12345678"); expect(mem.order.invoiceNumber).toBe("AB12345678"); await expect(dispatchPreparedMallInvoice(99, prepared, { issue: io.issue, lookup: io.lookup })).resolves.toEqual(result); expect(io.lookup).toHaveBeenCalledTimes(1); expect(io.issue).not.toHaveBeenCalled(); });
  it("receipt wrong original key fails closed and creates no issued state", async () => { const mem = new InvoiceMemory(); io.tx.mockImplementation(fn => mem.transact(fn)); const response = queryResponse(); response.data.order_id = "MALL-2"; io.lookup.mockResolvedValue(response); const result = await dispatchPreparedMallInvoice(99, { orderId: 1, intentId: 20, invoiceId: 10, state: "UNKNOWN" }, { issue: io.issue, lookup: io.lookup }); expect(result.status).toBe("ISSUING"); expect(mem.intent.state).toBe("UNKNOWN"); expect(io.issue).not.toHaveBeenCalled(); });
  it("unconfigured transaction/provider/network mocks fail closed without live IO", async () => { expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined(); await expect(dispatchPreparedMallInvoice(99, { orderId: 1, intentId: 20, invoiceId: 10, state: "UNKNOWN" })).rejects.toThrow("INDEPENDENT_UNCONFIGURED_IO"); expect(() => fetch("https://example.test/forbidden")).toThrow("INDEPENDENT_UNCONFIGURED_IO"); expect(() => new Socket().connect(5432, "127.0.0.1")).toThrow("INDEPENDENT_UNCONFIGURED_IO"); expect(() => http.request("http://127.0.0.1")).toThrow("INDEPENDENT_UNCONFIGURED_IO"); expect(() => https.request("https://example.test")).toThrow("INDEPENDENT_UNCONFIGURED_IO"); });
});
describe("independent real ReactDOM/hook completion operations at 600px host", () => {
  it("revision changed after opening second confirmation does not silently adopt the new revision", async () => { await mount(ui()); expect(window.innerWidth).toBe(600); await click("確認已收到貨物"); await mount(ui({ ...view, revision: 9 })); await click("確認收貨並結案"); expect(confirm).not.toHaveBeenCalled(); expect(container.textContent).toContain("收貨確認尚未完成，請重新載入確認結果或聯絡客服。"); });
  it("ambiguous completion failure preserves the original attempt and only reloads first receipt, never resubmits", async () => { confirm.mockRejectedValueOnce(new Error("ISOLATED_AMBIGUOUS_RESULT")); confirm.mockResolvedValue({ shipmentId: 71, status: "DELIVERED", replayed: true, completion: { ...view, completedAt: at.toISOString(), completedBy: 9, completedByRole: "MEMBER", revision: 9, canComplete: false } }); await mount(ui()); await click("確認已收到貨物"); await click("確認收貨並結案"); expect(container.textContent).toContain("尚未確認收貨結果，請先重新載入收貨紀錄，勿重複送出。"); expect(container.textContent).not.toContain("ISOLATED_AMBIGUOUS_RESULT"); expect(confirm).toHaveBeenCalledTimes(1); const original = confirm.mock.calls[0][0]; expect(original).toMatchObject({shipmentId:71,expectedRevision:8,requestKey:expect.any(String)}); expect(elements().find(n => n.tagName === "BUTTON" && n.textContent === "確認已收到貨物")?.disabled).toBe(true); await click("重新載入收貨紀錄"); expect(confirm).toHaveBeenCalledTimes(1); await mount(ui({ ...view, completedAt:at.toISOString(),completedBy:9,completedByRole:"MEMBER",revision:9,canComplete:false })); expect(container.textContent).toContain("已確認收貨完成"); expect(confirm.mock.calls[0][0]).toEqual(original); });
});
