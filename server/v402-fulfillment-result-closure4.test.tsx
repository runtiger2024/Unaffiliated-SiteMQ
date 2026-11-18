import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as jsxRuntime from "react/jsx-runtime";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { webcrypto, createHash } from "node:crypto";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableColumns, getTableName } from "drizzle-orm";
import * as schema from "../drizzle/schema";
import * as mall from "../shared/mall";
import * as lifecycle from "../shared/mallV397Lifecycle";
import * as helpers from "../client/src/pages/admin/v394/helpers";
import type { Database, Tx } from "./services/mallCore";
import type { TrpcContext } from "./_core/context";
import { createRWFRequire, createRWFSourceFixture } from "./RWF-test-helper";
import { BFSqlite } from "./v402-bf-sqlite-adapter";
const io = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("OWNER_UNEXPECTED_DB_OR_PROVIDER"); };
  return { getDb: vi.fn<() => Promise<Database | null>>(forbidden), withTransaction: vi.fn<(fn: (tx: Tx) => Promise<unknown>) => Promise<unknown>>(forbidden), getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(forbidden) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => io);
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: {} }));
import { mallAdminRouter } from "./routers/mallAdmin";
import { router } from "./_core/trpc";
import { itemProgressResult } from "./services/mallItemProgressResult";
import { mallItemProgressFingerprint } from "./services/mallProcurementProgress";

const at = "2026-11-16T00:00:00.000Z";
const warehouse = { id: 5, code: "OFFLINE", name: "離線指定倉", recipient: "收件人", phone: "電話", postalCode: "", address: "隔離地址", isDefault: false };
const invoice = { type: "PERSONAL" as const, buyerName: "買方", taxId: "", invoiceTitle: "", email: "" };
type Input = mall.MallAdminInputs["updateItemProgress"];
type Row = Record<string, unknown>;
const api = router({ mallAdmin: mallAdminRouter });
let db: BFSqlite;
function context(id = 99, role: schema.User["role"] = "admin"): TrpcContext {
  return { user: { id, role, isActive: true, email: null } as schema.User, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] };
}
const caller = (id = 99, role?: schema.User["role"]) => api.createCaller(context(id, role));
function input(): Input { return { orderId: 10, groupId: 14, requestKey: "original_closure4_key", expectedOrderRevision: 4, expectedGroupRevision: 3, items: [{ itemId: 13, expectedRevision: 2 }], target: "MAKING", reason: "原核准資料登記" }; }
function frontendOrder(): mall.MallAdminOrderDTO {
  const item: mall.MallOrderItemDTO = { id: 13, orderId: 10, groupId: 14, productId: 7, skuId: 8, quantity: 1, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 5, leadTimeDays: null, batchKey: "", unitPrice: "100.00", lineTotal: "100.00", snapshot: { productName: "原商品", skuCode: "ORIGINAL", color: "", size: "", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "200.00", unitPrice: "100.00", currency: "TWD", warehouse, recipient: null, invoice }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, packageId: null, revision: 2, progress: { status: "ORDERED", revision: 2, orderedAt: at, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null } };
  return { id: 10, orderNo: "FS-OFFLINE", userId: 7, revision: 4, status: "OPEN", paymentStatus: "APPROVED", amount: "100.00", currency: "TWD", expiresAt: null, createdAt: at, updatedAt: at, invoiceStatus: "NONE", recipientSnapshot: null, invoiceSnapshot: invoice, customerNote: null, paymentWindowHours: null, groups: [{ id: 14, orderId: 10, deliveryMode: "WAREHOUSE", warehouseId: 5, saleMode: "IN_STOCK", batchKey: "", warehouseSnapshot: warehouse, recipientSnapshot: null, status: "PENDING", extraChargeStatus: "NOT_REQUIRED", quoteRevision: 0, revision: 3, progress: "ORDERED", trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, items: [item], quotes: [] }], items: [item], payments: [{ id: 12, orderId: 10, groupId: null, quoteId: null, purpose: "BASE", amount: "100.00", currency: "TWD", status: "APPROVED", proofUrl: "https://example.invalid/proof", bankLastFive: null, note: null, submittedAt: at, reviewedAt: at, reviewReason: null, createdAt: at, updatedAt: at }], returns: [], events: [], invoiceNumber: null };
}
function seed() {
  const o = frontendOrder(); const group = o.groups[0]; const item = o.items[0];
  db.rows.users.push({ id: 99, role: "admin", isActive: true, permissions: ["mall_orders", "warehouse_scan", "shipments", "warehouse_scope:5"] }, { id: 98, role: "admin", isActive: true, permissions: ["super_admin"] }, { id: 7, lineUserId: null });
  db.rows.mall_orders.push({ ...o, invoiceId: null, cancelledAt: null, completedAt: null });
  db.rows.mall_fulfillment_groups.push({ ...group, createdAt: at, updatedAt: at });
  db.rows.mall_order_items.push({ ...item, progressStatus: "ORDERED", ...item.progress, status: undefined, progress: undefined, trackingNumber: null, carrier: null, createdAt: at, updatedAt: at });
  db.rows.mall_payments.push({ ...o.payments[0], userId: 7, reviewedBy: 99 });
  db.rows.mall_skus.push({ id: 8, productId: 7, stockOnHand: 10, stockReserved: 1, preorderReserved: 0, preorderLimit: null, revision: 1 });
  db.rows.warehouses.push({ ...warehouse, isActive: true, revision: 1 });
}
beforeEach(() => {
  vi.clearAllMocks(); db = new BFSqlite();
  for (const table of [schema.adminRoleAssignments, schema.adminRoles, schema.mallSkus]) { const name = getTableName(table); db.rows[name] = []; db.columns[name] = Object.values(getTableColumns(table)).map(column => column.name); }
  seed(); io.getDb.mockResolvedValue(db.db); io.withTransaction.mockImplementation(fn => db.transaction(fn));
  io.getUserPermissions.mockImplementation(async id => {
    const user = db.rows.users.find(row => row.id === id);
    if (!user || !user.isActive) return [];
    const assigned = db.rows.admin_role_assignments.filter(row => row.userId === id).map(row => row.roleId);
    return [...(jsonValue(user.permissions) as string[] ?? []), ...db.rows.admin_roles.filter(row => row.isActive && assigned.includes(row.id)).flatMap(row => jsonValue(row.permissions) as string[])];
  });
});
const jsonValue = (value: unknown): unknown => typeof value === "string" && /^[\[{]/.test(value) ? JSON.parse(value) : value;
const metadata = () => { const event = db.rows.mall_order_events[0]; event.metadata = jsonValue(event.metadata); return event.metadata as Row; };
/** The existing SQL adapter round-trips ALL rows through SQLite on each statement.
 * Compare canonical DB values, not incidental JSON-string/boolean/timestamp driver encodings. */
function snapshot() {
  const canonical = (value: unknown): unknown => {
    if (value == null) return null;
    if (typeof value === "boolean") return Number(value);
    if (typeof value === "string" && /^[\[{]/.test(value)) return JSON.parse(value);
    if (typeof value === "string" && /^\d{4}-\d\d-\d\d[T ]/.test(value)) return new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z").toISOString();
    return value;
  };
  return Object.fromEntries(Object.entries(db.rows).map(([table, rows]) => [table, [...rows].sort((a, b) => Number(a.id) - Number(b.id)).map(row => Object.fromEntries(db.columns[table].map(column => [column, canonical(row[column])])))]));
}
async function committed(data = input()) { const result = await caller().mallAdmin.updateItemProgress(data); expect(db.rows.mall_order_events).toHaveLength(1); return result; }
async function readonly<T>(read: () => Promise<T>): Promise<T> {
  const before = snapshot(); const offset = db.calls.length; const transactions = io.withTransaction.mock.calls.length;
  try { return await read(); }
  finally {
    expect(snapshot()).toEqual(before); expect(io.withTransaction).toHaveBeenCalledTimes(transactions);
    expect(db.calls.slice(offset).length).toBeGreaterThan(0);
    expect(db.calls.slice(offset).every(call => /^select /i.test(call.sql) && !/for (update|share)|pg_advisory/i.test(call.sql))).toBe(true);
  }
}

describe("OWNER closure4 actual mallAdmin original-request result", () => {
  it("real mutation event is confirmed by real query with zero mutation/lock/transaction IO", async () => {
    const data = input(); const first = await committed(data);
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(data))).toEqual({ state: "CONFIRMED", requestKey: data.requestKey, result: { ...first, replayed: true } });
    expect((mallAdminRouter._def.procedures.itemProgressResult as unknown as { _def: { type: string } })._def.type).toBe("query");
    expect(db.rows.notifications).toHaveLength(1); expect(db.rows.notification_outbox).toHaveLength(0); expect(db.rows.packages).toHaveLength(0);
  });
  it("fingerprint retains exact historical canonical bytes, sorted item order and evidence", () => {
    const data = mall.mallAdminInputs.updateItemProgress.parse({ ...input(), evidence: { reference: "ORIGINAL", note: "原證據" }, items: [{ itemId: 15, expectedRevision: 8 }, { itemId: 13, expectedRevision: 2 }] });
    const originalHash = createHash("sha256").update(JSON.stringify({ ...data, items: [...data.items].sort((a, b) => a.itemId - b.itemId) })).digest("hex");
    expect(mallItemProgressFingerprint(data)).toMatchObject({ hash: originalHash, key: `item-progress:${createHash("sha256").update(data.requestKey).digest("hex")}` });
  });
  it("real warehouse dispatch receipt preserves original logistics evidence without extra package/inventory/notification IO", async () => {
    await committed(); const dispatch: Input = { ...input(), expectedOrderRevision: 5, expectedGroupRevision: 4, requestKey: "original_dispatch_key", target: "CHINA_IN_TRANSIT", items: [{ itemId: 13, expectedRevision: 3 }], evidence: { reference: "REAL-ORIGINAL-TRACK", note: "原物流證據" } };
    const first = await caller().mallAdmin.updateItemProgress(dispatch); expect(db.rows.packages).toHaveLength(1); expect(db.rows.mall_order_events).toHaveLength(2); expect(first.items[0].progress.warehouseScannedAt).toBeNull();
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(dispatch))).toEqual({ state: "CONFIRMED", requestKey: dispatch.requestKey, result: { ...first, replayed: true } });
    expect(await readonly(() => caller().mallAdmin.itemProgressResult({ ...dispatch, evidence: { ...dispatch.evidence!, reference: "WRONG-TRACK" } }))).toEqual({ state: "UNCONFIRMED", requestKey: dispatch.requestKey });
    expect(db.rows.packages).toHaveLength(1); expect(db.rows.notifications).toHaveLength(2);
  });
  it("sorted original multi-item payload remains canonical while every item is bound to the original group", async () => {
    db.rows.mall_order_items.push({ ...structuredClone(db.rows.mall_order_items[0]), id: 15 });
    const data: Input = { ...input(), items: [{ itemId: 15, expectedRevision: 2 }, { itemId: 13, expectedRevision: 2 }] };
    const first = await committed(data); expect(first.items.map(item => item.itemId)).toEqual([13, 15]);
    expect(await readonly(() => caller().mallAdmin.itemProgressResult({ ...data, items: [...data.items].reverse() }))).toEqual({ state: "CONFIRMED", requestKey: data.requestKey, result: { ...first, replayed: true } });
    db.rows.mall_order_items[1].warehouseId = 6;
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(data))).toEqual({ state: "UNCONFIRMED", requestKey: data.requestKey });
  });
  it.each([
    ["request key", (data: Input) => { data.requestKey = "different_original_key"; }],
    ["order", (data: Input) => { data.orderId = 11; }],
    ["group", (data: Input) => { data.groupId = 15; }],
    ["target", (data: Input) => { data.target = "CHINA_IN_TRANSIT"; data.evidence = { reference: "FAKE" }; }],
    ["item", (data: Input) => { data.items[0].itemId = 33; }],
    ["item revision", (data: Input) => { data.items[0].expectedRevision++; }],
    ["order revision", (data: Input) => { data.expectedOrderRevision++; }],
    ["group revision", (data: Input) => { data.expectedGroupRevision++; }],
    ["reason", (data: Input) => { data.reason = "不同原因"; }],
    ["evidence", (data: Input) => { data.evidence = { reference: "新增證據" }; }],
  ] as const)("wrong %s never reveals original result", async (_name, change) => {
    await committed(); const changed = input(); change(changed);
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(changed))).toEqual({ state: "UNCONFIRMED", requestKey: changed.requestKey });
  });
  it("different authorized super-admin actor cannot see another actor's receipt", async () => {
    await committed(); expect(await readonly(() => caller(98).mallAdmin.itemProgressResult(input()))).toEqual({ state: "UNCONFIRMED", requestKey: input().requestKey });
  });
  it.each(["inactive", "no target grant", "wrong warehouse", "generic admin", "inactive assigned role"])("current %s authority cannot read a recorded receipt", async mode => {
    await committed(); const actor = db.rows.users.find(row => row.id === 99)!;
    if (mode === "inactive") actor.isActive = false;
    else if (mode === "no target grant") actor.permissions = ["warehouse_scope:5"];
    else if (mode === "wrong warehouse") actor.permissions = ["mall_orders", "warehouse_scope:6"];
    else { actor.permissions = []; if (mode === "inactive assigned role") { db.rows.admin_role_assignments.push({ id: 1, userId: 99, roleId: 2 }); db.rows.admin_roles.push({ id: 2, isActive: false, permissions: ["super_admin"] }); } }
    await expect(readonly(() => caller().mallAdmin.itemProgressResult(input()))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("persisted active assigned role authorizes the same original staff actor", async () => {
    await committed(); db.rows.users.find(row => row.id === 99)!.permissions = []; db.rows.admin_role_assignments.push({ id: 1, userId: 99, roleId: 2 }); db.rows.admin_roles.push({ id: 2, isActive: true, permissions: ["mall_orders", "warehouse_scope:5"] });
    expect(await readonly(() => caller(99, "user").mallAdmin.itemProgressResult(input()))).toMatchObject({ state: "CONFIRMED" });
  });
  it("anonymous caller is rejected before any database IO", async () => {
    const count = db.calls.length; await expect(api.createCaller({ ...context(), user: null }).mallAdmin.itemProgressResult(input())).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(db.calls).toHaveLength(count);
  });
  it("no event cannot be inferred successful from the same current target status", async () => {
    db.rows.mall_order_items[0].progressStatus = "MAKING"; db.rows.mall_order_items[0].makingAt = at;
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(input()))).toEqual({ state: "UNCONFIRMED", requestKey: input().requestKey });
  });
  it("later status/revisions cannot replace the immutable original action result", async () => {
    const first = await committed(); db.rows.mall_order_items[0].progressStatus = "CHINA_IN_TRANSIT"; db.rows.mall_order_items[0].revision = 20; db.rows.mall_orders[0].revision = 20; db.rows.mall_fulfillment_groups[0].revision = 20;
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(input()))).toEqual({ state: "CONFIRMED", requestKey: input().requestKey, result: { ...first, replayed: true } });
  });
  it.each(["missing result", "bad hash", "wrong type", "wrong actor", "wrong event group", "wrong result target", "wrong result item", "wrong result revision", "no target time", "invalid target time"])("%s evidence stays unconfirmed without writes", async mode => {
    await committed(); const event = db.rows.mall_order_events[0]; const meta = metadata(); const output = meta.result as lifecycle.MallItemProgressResultDTO;
    if (mode === "missing result") delete meta.result;
    else if (mode === "bad hash") meta.requestHash = "0".repeat(64);
    else if (mode === "wrong type") event.type = "FULFILLED";
    else if (mode === "wrong actor") event.actorUserId = 98;
    else if (mode === "wrong event group") event.groupId = 15;
    else if (mode === "wrong result target") output.items[0].progress.status = "CHINA_IN_TRANSIT";
    else if (mode === "wrong result item") output.items[0].itemId = 15;
    else if (mode === "wrong result revision") output.orderRevision = 100;
    else if (mode === "no target time") output.items[0].progress.makingAt = null;
    else output.items[0].progress.makingAt = "not-a-time";
    expect(await readonly(() => caller().mallAdmin.itemProgressResult(input()))).toEqual({ state: "UNCONFIRMED", requestKey: input().requestKey });
  });
  it("required dispatch grant is checked even with a matching request hash", async () => {
    await committed(); db.rows.users.find(row => row.id === 99)!.permissions = ["mall_orders", "warehouse_scope:5"];
    await expect(readonly(() => caller().mallAdmin.itemProgressResult({ ...input(), target: "CHINA_IN_TRANSIT", evidence: { reference: "REAL-TRACK" } }))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("real database read errors reject rather than fabricate an unconfirmed success", async () => {
    await committed(); db.failTable = "mall_order_events"; await expect(readonly(() => itemProgressResult(99, input()))).rejects.toMatchObject({ cause: { message: "BF_SQL_FAILED" } });
  });
});

type Receipt = Awaited<ReturnType<typeof itemProgressResult>>;
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
function frontend() {
  const o = frontendOrder(); const driver = createRWFSourceFixture(); let uid = 0;
  const hooks = { ...React, ...driver, useId: () => driver.useRef(`owner-${++uid}`).current };
  const mutation = vi.fn(async (path: string, data: Input): Promise<unknown> => { if (path !== "mallAdmin.updateItemProgress") throw new Error("UNKNOWN_MUTATION"); await caller().mallAdmin.updateItemProgress(data); throw new Error("LOST_AFTER_REAL_COMMIT"); });
  const query = vi.fn(async (path: string, data: Input): Promise<unknown> => { if (path !== "mallAdmin.itemProgressResult") throw new Error("UNKNOWN_QUERY"); return caller().mallAdmin.itemProgressResult(data); });
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
  const imports: Record<string, any> = {
    react: hooks, "react/jsx-runtime": jsxRuntime, "@shared/mall": mall, "@shared/mallV397Lifecycle": lifecycle, "./helpers": helpers,
    "@/lib/trpc": { trpc: { useUtils: () => ({ client: {} }), adminRoles: { myPermissions: { useQuery: () => ({ data: ["super_admin"], isLoading: false, error: null }) } } } },
    "@trpc/client": { getUntypedClient: () => ({ mutation, query }) }, sonner: { toast: { success: () => { throw new Error("UNEXPECTED_SUCCESS_TOAST"); } } },
    "lucide-react": { Loader2: "i" }, "@/components/ui/button": { Button: "button" }, "@/components/ui/card": { Card: "div", CardContent: "div", CardHeader: "div", CardTitle: "h3" }, "@/components/ui/badge": { Badge: "span" }, "@/components/ui/input": { Input: "input" }, "@/components/ui/textarea": { Textarea: "textarea" },
  };
  const req = createRWFRequire(imports); const session = req("@/lib/v402W0/session"); session.observeWebSessionAccount(99);
  function load(file: string) { const module = { exports: {} as any }; const code = ts.transpileModule(readFileSync(`/home/ubuntu/piggy-code-review/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText; runInNewContext(code, { module, exports: module.exports, require: req, crypto: webcrypto, console, fetch: () => { throw new Error("OWNER_NETWORK_FORBIDDEN"); } }); return module.exports; }
  imports["./ui"] = load("client/src/pages/admin/v394/ui.tsx"); const { MallItemProgressActions } = load("client/src/pages/admin/v394/FulfillmentGroup.tsx");
  let nodes: any[] = []; const render = () => { nodes = driver.render(React.createElement(MallItemProgressActions, { order: o, group: o.groups[0], refresh })); };
  const textOf = (value: any): string => value == null || typeof value === "boolean" ? "" : Array.isArray(value) ? value.map(textOf).join("") : React.isValidElement(value) ? textOf((value.props as any).children) : String(value);
  const text = () => nodes.filter(node => node.type === "section").map(textOf).join("");
  const button = (label: string) => { const found = nodes.find(node => node.type === "button" && textOf(node) === label); if (!found) throw new Error(`BUTTON_MISSING:${label}`); return found; };
  const flush = async () => { for (let i = 0; i < 32; i++) { await new Promise(resolve => setTimeout(resolve, 0)); render(); } };
  const click = async (label: string) => { const node = button(label); if (node.props.disabled) throw new Error("DISABLED_CONTROL"); node.props.onClick(); await flush(); };
  const fieldNode = (label: string) => { const node = nodes.find(node => node.type === "label" && textOf(node).startsWith(label)); if (!node) throw new Error(`LABEL_MISSING:${label}`); return nodes.find(input => input.props.id === node.props.htmlFor); };
  const prepare = async () => { nodes.find(node => node.type === "input" && node.props.type === "checkbox").props.onChange({ target: { checked: true } }); await flush(); fieldNode("登記原因").props.onChange({ target: { value: "原核准資料登記" } }); await flush(); await click("預覽本批貨態登記"); };
  render(); return { o, driver, session, mutation, query, refresh, render, text, button, flush, click, fieldNode, prepare };
}

describe("OWNER closure4 actual frontend to actual server receipt", () => {
  it("lost real mutation response is recovered only by query of frozen original payload; stale handlers write nothing", async () => {
    const h = frontend(); await h.prepare(); const stale = h.button("確認登記本批").props.onClick; const edit = h.fieldNode("登記原因").props.onChange;
    await h.click("確認登記本批"); const original = structuredClone(h.mutation.mock.calls[0][1]); expect(h.text()).toContain("尚未確認本批登記結果");
    h.o.revision = 9; h.o.groups[0].revision = 8; h.o.items[0].revision = 7; h.render(); edit({ target: { value: "不可換請求" } }); stale(); await h.flush();
    const before = snapshot(); const offset = db.calls.length; const writes = io.withTransaction.mock.calls.length;
    await h.click("重新載入本批貨態紀錄");
    expect(h.query).toHaveBeenCalledTimes(1); expect(h.query.mock.calls[0]).toEqual(["mallAdmin.itemProgressResult", original]);
    expect(snapshot()).toEqual(before); expect(db.calls.slice(offset).every(call => /^select /i.test(call.sql))).toBe(true); expect(io.withTransaction).toHaveBeenCalledTimes(writes);
    expect(h.mutation).toHaveBeenCalledTimes(1); expect(h.text()).toContain("已取得原請求結果"); expect(h.text()).not.toContain("尚未確認本批登記結果"); expect(h.fieldNode("登記原因").props.value).toBe("");
    stale(); await h.flush(); expect(h.mutation).toHaveBeenCalledTimes(1); expect(h.refresh).toHaveBeenCalledTimes(2);
  });
  it("confirmation clears only the original revision and keeps its same revision disabled", async () => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); await h.click("重新載入本批貨態紀錄");
    expect(h.button("預覽本批貨態登記").props.disabled).toBe(true); expect(h.mutation).toHaveBeenCalledTimes(1); expect(h.text()).toContain("已取得原請求結果");
  });
  it.each(["absent", "permission", "get error", "wrong key", "wrong result target", "wrong result item", "wrong result revision", "malformed"])("%s query outcome stays locked and never writes again", async mode => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); const original = structuredClone(h.mutation.mock.calls[0][1]);
    if (mode === "absent") db.rows.mall_order_events = [];
    else if (mode === "permission") db.rows.users.find(row => row.id === 99)!.permissions = [];
    else if (mode === "get error") db.failTable = "mall_order_events";
    else { const receipt = await caller().mallAdmin.itemProgressResult(original); if (receipt.state !== "CONFIRMED") throw new Error("EXPECTED_REAL_RECEIPT");
      if (mode === "wrong key") receipt.requestKey = "different_original_key";
      else if (mode === "wrong result target") receipt.result.items[0].progress.status = "CHINA_IN_TRANSIT";
      else if (mode === "wrong result item") receipt.result.items[0].itemId = 15;
      else if (mode === "wrong result revision") receipt.result.groupRevision++;
      h.query.mockResolvedValueOnce(mode === "malformed" ? { success: true } : receipt);
    }
    const before = snapshot(); const transactions = io.withTransaction.mock.calls.length; const stale = h.button("確認登記本批").props.onClick;
    await h.click("重新載入本批貨態紀錄"); stale(); await h.flush();
    expect(h.button("預覽本批貨態登記").props.disabled).toBe(true); expect(h.mutation).toHaveBeenCalledTimes(1); expect(h.query.mock.calls[0][1]).toEqual(original); expect(h.text()).not.toContain("已取得原請求結果"); expect(h.text()).toContain("結果仍待確認"); expect(h.fieldNode("登記原因").props.value).toBe("原核准資料登記"); expect(snapshot()).toEqual(before); expect(io.withTransaction).toHaveBeenCalledTimes(transactions);
  });
  it("confirmed receipt plus failed list refresh remains confirmed and never sends mutation again", async () => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); h.refresh.mockRejectedValueOnce(new Error("PRIVATE_READ_FAILURE")); await h.click("重新載入本批貨態紀錄");
    expect(h.text()).toContain("已取得原請求結果，紀錄暫時無法更新"); expect(h.text()).not.toContain("PRIVATE_READ_FAILURE"); expect(h.text()).not.toContain("結果仍待確認"); expect(h.mutation).toHaveBeenCalledTimes(1);
  });
  it("an unconfirmed read may only recheck the identical original key/payload until its real receipt is visible", async () => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); const original = structuredClone(h.mutation.mock.calls[0][1]); const receipt = structuredClone(db.rows.mall_order_events); db.rows.mall_order_events = [];
    await h.click("重新載入本批貨態紀錄"); expect(h.text()).toContain("結果仍待確認"); expect(h.button("預覽本批貨態登記").props.disabled).toBe(true);
    db.rows.mall_order_events = receipt; await h.click("重新載入本批貨態紀錄"); expect(h.text()).toContain("已取得原請求結果"); expect(h.query).toHaveBeenCalledTimes(2); expect(h.query.mock.calls.map(call => call[1])).toEqual([original, original]); expect(h.mutation).toHaveBeenCalledTimes(1);
  });
  it.each(["account", "unmount", "target group"])("late receipt after %s change cannot clear, announce or refresh the old attempt", async mode => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); const original = h.mutation.mock.calls[0][1]; const receipt = await caller().mallAdmin.itemProgressResult(original); const waiting = deferred<Receipt>(); h.query.mockReturnValueOnce(waiting.promise); const refreshes = h.refresh.mock.calls.length;
    h.button("重新載入本批貨態紀錄").props.onClick(); await h.flush();
    if (mode === "account") h.session.observeWebSessionAccount(98); else if (mode === "unmount") h.driver.reset(); else h.o.groups[0].id = 15;
    h.render(); waiting.resolve(receipt); await h.flush(); expect(h.text()).not.toContain("已取得原請求結果"); expect(h.refresh).toHaveBeenCalledTimes(refreshes); expect(h.mutation).toHaveBeenCalledTimes(1);
  });
  it("a stale receipt button cannot query or mutate twice while a read is outstanding", async () => {
    const h = frontend(); await h.prepare(); await h.click("確認登記本批"); const receipt = await caller().mallAdmin.itemProgressResult(h.mutation.mock.calls[0][1]); const waiting = deferred<Receipt>(); h.query.mockReturnValueOnce(waiting.promise); const stale = h.button("重新載入本批貨態紀錄").props.onClick;
    stale(); stale(); await h.flush(); expect(h.query).toHaveBeenCalledTimes(1); waiting.resolve(receipt); await h.flush(); stale(); await h.flush(); expect(h.query).toHaveBeenCalledTimes(1); expect(h.mutation).toHaveBeenCalledTimes(1);
  });
});

// Inert DOM host only; installed ReactDOM owns reconciliation, hooks and unmount cleanup.
class OwnerNode extends EventTarget {
  parentNode: OwnerNode | null = null; childNodes: OwnerNode[] = []; ownerDocument!: OwnerDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: OwnerNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: OwnerNode, before: OwnerNode | null) { if (!before) return this.appendChild(node); node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node; }
  removeChild(node: OwnerNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): OwnerNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): OwnerNode | null { if (!this.parentNode) return null; return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(node => node.textContent).join(""); }
  set textContent(value: string) { this.childNodes = []; if (value) { const node = new OwnerNode(3, "#text", value); node.ownerDocument = this.ownerDocument; this.appendChild(node); } }
  contains(node: OwnerNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
}
class OwnerElement extends OwnerNode {
  attributes = new Map<string, string>(); style = { setProperty: (_key: string, _value: string) => {} }; value = ""; checked = false; disabled = false; multiple = false; type = ""; namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); if (key === "disabled") this.disabled = true; }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); if (key === "disabled") this.disabled = false; }
  get options() { return this.childNodes.filter(node => node instanceof OwnerElement && node.tagName === "OPTION"); }
  focus() {}
}
class OwnerDocument extends OwnerNode {
  documentElement: OwnerElement; body: OwnerElement; activeElement: OwnerElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const el = new OwnerElement(name); el.ownerDocument = this; return el; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const node = new OwnerNode(3, "#text", value); node.ownerDocument = this; return node; }
}
function installedFrontend() {
  const document = new OwnerDocument();
  const window = { document, Node: OwnerNode, Element: OwnerElement, HTMLElement: OwnerElement, HTMLIFrameElement: class extends OwnerElement {}, addEventListener() {}, removeEventListener() {}, location: { search: "" }, getComputedStyle: () => ({}) }; document.defaultView = window;
  vi.stubGlobal("window", window); vi.stubGlobal("document", document); vi.stubGlobal("HTMLElement", OwnerElement); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div"); const root: Root = createRoot(container as unknown as Element); const o = frontendOrder();
  const mutation = vi.fn(async (path: string, data: Input) => { if (path !== "mallAdmin.updateItemProgress") throw new Error("UNKNOWN_MUTATION"); await caller().mallAdmin.updateItemProgress(data); throw new Error("RESPONSE_LOST_AFTER_COMMIT"); });
  const query = vi.fn<(path: string, data: Input) => Promise<unknown>>(async (path, data) => { if (path !== "mallAdmin.itemProgressResult") throw new Error("UNKNOWN_QUERY"); return caller().mallAdmin.itemProgressResult(data); });
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
  const element = (tag: string) => ({ children, variant: _variant, size: _size, ...props }: { children?: React.ReactNode; variant?: string; size?: string }) => React.createElement(tag, props, children);
  const imports: Record<string, any> = { react: React, "react/jsx-runtime": jsxRuntime, "@shared/mall": mall, "@shared/mallV397Lifecycle": lifecycle, "./helpers": helpers,
    "@/lib/trpc": { trpc: { useUtils: () => ({ client: {} }), adminRoles: { myPermissions: { useQuery: () => ({ data: ["super_admin"], isLoading: false, error: null }) } } } }, "@trpc/client": { getUntypedClient: () => ({ mutation, query }) }, sonner: { toast: { success: () => { throw new Error("UNEXPECTED_TOAST"); } } }, "lucide-react": { Loader2: "i" }, "@/components/ui/button": { Button: element("button") }, "@/components/ui/card": { Card: element("div"), CardContent: element("div"), CardHeader: element("div"), CardTitle: element("h3") }, "@/components/ui/badge": { Badge: element("span") }, "@/components/ui/input": { Input: element("input") }, "@/components/ui/textarea": { Textarea: element("textarea") } };
  const req = createRWFRequire(imports); const session = req("@/lib/v402W0/session"); session.observeWebSessionAccount(99);
  const load = (file: string) => { const module = { exports: {} as any }; const code = ts.transpileModule(readFileSync(`/home/ubuntu/piggy-code-review/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText; runInNewContext(code, { module, exports: module.exports, require: req, crypto: webcrypto, console }); return module.exports; };
  imports["./ui"] = load("client/src/pages/admin/v394/ui.tsx"); const { MallItemProgressActions } = load("client/src/pages/admin/v394/FulfillmentGroup.tsx");
  const elements = (node: OwnerNode = container): OwnerElement[] => [...(node instanceof OwnerElement ? [node] : []), ...node.childNodes.flatMap(child => elements(child))];
  const props = (node: OwnerElement): Record<string, any> => { const key = Object.keys(node).find(key => key.startsWith("__reactProps$")); if (!key) throw new Error("NO_REACT_PROPS"); return Reflect.get(node, key); };
  const flush = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const button = (label: string) => { const node = elements().find(node => node.tagName === "BUTTON" && node.textContent === label); if (!node) throw new Error(`MISSING_BUTTON:${label}`); return node; };
  const click = async (label: string) => { const node = button(label); if (node.disabled || props(node).disabled) throw new Error("DISABLED_CONTROL"); await act(async () => { props(node).onClick(); }); await flush(); };
  const render = async () => { await act(async () => { root.render(React.createElement(MallItemProgressActions, { order: o, group: o.groups[0], refresh })); }); };
  const prepare = async () => {
    const check = elements().find(node => node.tagName === "INPUT" && props(node).type === "checkbox"); if (!check) throw new Error("NO_CHECKBOX"); await act(async () => { props(check).onChange({ target: { checked: true } }); });
    const label = elements().find(node => node.tagName === "LABEL" && node.textContent.startsWith("登記原因")); const field = label && elements().find(node => node.getAttribute("id") === label.getAttribute("for")); if (!field) throw new Error("NO_REASON"); await act(async () => { props(field).onChange({ target: { value: "原核准資料登記" } }); }); await click("預覽本批貨態登記"); await click("確認登記本批");
  };
  const cleanup = async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); };
  return { o, query, mutation, refresh, session, root, render, prepare, click, button, props, flush, cleanup, text: () => container.textContent };
}
describe("OWNER closure4 installed ReactDOM plus actual router", () => {
  it("real ReactDOM hooks recover a committed response via original query, with zero write IO", async () => {
    const h = installedFrontend(); try {
      await h.render(); await h.prepare(); expect(h.text()).toContain("尚未確認本批登記結果"); const original = structuredClone(h.mutation.mock.calls[0][1]); const before = snapshot(); const offset = db.calls.length;
      await h.click("重新載入本批貨態紀錄"); expect(h.text()).toContain("已取得原請求結果"); expect(h.text()).not.toContain("結果仍待確認"); expect(h.query.mock.calls[0]).toEqual(["mallAdmin.itemProgressResult", original]); expect(h.mutation).toHaveBeenCalledTimes(1); expect(snapshot()).toEqual(before); expect(db.calls.slice(offset).every(call => /^select /i.test(call.sql))).toBe(true);
    } finally { await h.cleanup(); }
  });
  it.each(["unconfirmed", "forbidden", "GET error"])("real ReactDOM %s stays unknown without additional mutation", async mode => {
    const h = installedFrontend(); try {
      await h.render(); await h.prepare(); if (mode === "unconfirmed") db.rows.mall_order_events = []; else if (mode === "forbidden") db.rows.users.find(row => row.id === 99)!.permissions = []; else db.failTable = "mall_order_events";
      const before = snapshot(); await h.click("重新載入本批貨態紀錄"); expect(h.text()).toContain("結果仍待確認"); expect(h.text()).not.toContain("已取得原請求結果"); expect(h.props(h.button("預覽本批貨態登記")).disabled).toBe(true); expect(h.mutation).toHaveBeenCalledTimes(1); expect(snapshot()).toEqual(before);
    } finally { await h.cleanup(); }
  });
  it.each(["account", "unmount"])("real ReactDOM late receipt after %s change cannot refresh or announce success", async mode => {
    const h = installedFrontend(); let unmounted = false; try {
      await h.render(); await h.prepare(); const receipt = await caller().mallAdmin.itemProgressResult(h.mutation.mock.calls[0][1]); const waiting = deferred<Receipt>(); h.query.mockReturnValueOnce(waiting.promise); const reads = h.refresh.mock.calls.length;
      await h.click("重新載入本批貨態紀錄"); if (mode === "account") h.session.observeWebSessionAccount(98); else { await act(async () => h.root.unmount()); unmounted = true; }
      waiting.resolve(receipt); await h.flush(); expect(h.refresh).toHaveBeenCalledTimes(reads); expect(h.text()).not.toContain("已取得原請求結果"); expect(h.mutation).toHaveBeenCalledTimes(1);
    } finally { if (unmounted) vi.unstubAllGlobals(); else await h.cleanup(); }
  });
});
