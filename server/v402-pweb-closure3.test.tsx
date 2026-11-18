import React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";
import { describe, it, expect, vi } from "vitest";
import { createRWFRequire, createRWFSourceFixture } from "./RWF-test-helper";
import * as mall from "../shared/mall";
import * as lifecycle from "../shared/mallV397Lifecycle";
import * as helpers from "../client/src/pages/admin/v394/helpers";

const at = "2026-11-16T00:00:00.000Z";
const later = "2026-11-16T01:00:00.000Z";
type Input = mall.MallAdminInputs["updateItemProgress"];
function order(): mall.MallAdminOrderDTO {
  const warehouse = { id: 5, code: "OFFLINE", name: "離線指定倉", recipient: "收件人", phone: "電話", postalCode: "", address: "隔離地址", isDefault: false };
  const invoice = { type: "PERSONAL" as const, buyerName: "買方", taxId: "", invoiceTitle: "", email: "" };
  const item: mall.MallOrderItemDTO = { id: 13, orderId: 10, groupId: 14, productId: 7, skuId: 8, quantity: 1, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 5, leadTimeDays: null, batchKey: "", unitPrice: "100.00", lineTotal: "100.00", snapshot: { productName: "原商品", skuCode: "ORIGINAL", color: "", size: "", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "200.00", unitPrice: "100.00", currency: "TWD", warehouse, recipient: null, invoice }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, packageId: null, revision: 2, progress: { status: "ORDERED", revision: 2, orderedAt: at, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null } };
  return { id: 10, orderNo: "FS-OFFLINE", userId: 7, revision: 4, status: "OPEN", paymentStatus: "APPROVED", amount: "100.00", currency: "TWD", expiresAt: null, createdAt: at, updatedAt: at, invoiceStatus: "NONE", recipientSnapshot: null, invoiceSnapshot: invoice, customerNote: null, paymentWindowHours: null, groups: [{ id: 14, orderId: 10, deliveryMode: "WAREHOUSE", warehouseId: 5, saleMode: "IN_STOCK", batchKey: "", warehouseSnapshot: warehouse, recipientSnapshot: null, status: "PENDING", extraChargeStatus: "NOT_REQUIRED", quoteRevision: 0, revision: 3, progress: "ORDERED", trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, items: [item], quotes: [] }], items: [item], payments: [{ id: 12, orderId: 10, groupId: null, quoteId: null, purpose: "BASE", amount: "100.00", currency: "TWD", status: "APPROVED", proofUrl: "https://example.invalid/proof", bankLastFive: null, note: null, submittedAt: at, reviewedAt: later, reviewReason: null, createdAt: at, updatedAt: later }], returns: [], events: [], invoiceNumber: null };
}
function result(input: Input): lifecycle.MallItemProgressResultDTO {
  const timeField = { ORDERED: "orderedAt", MAKING: "makingAt", CHINA_IN_TRANSIT: "chinaInTransitAt", WAREHOUSE_ARRIVED: "warehouseArrivedAt", DIRECT_TW_IN_TRANSIT: "directTwInTransitAt", DELIVERED_TW: "deliveredTwAt" }[input.target];
  return { orderId: input.orderId, groupId: input.groupId, orderRevision: input.expectedOrderRevision + 1, groupRevision: input.expectedGroupRevision + 1, replayed: false, items: input.items.map(item => ({ itemId: item.itemId, progress: { ...order().items[0].progress!, revision: item.expectedRevision + 1, status: input.target, [timeField]: later } })) };
}
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
function fixture(o = order()) {
  const driver = createRWFSourceFixture();
  let uid = 0;
  const hooks = { ...React, ...driver, useId: () => { const id = driver.useRef(`pweb-${++uid}`); return id.current; } };
  const submit = vi.fn<(input: Input) => Promise<lifecycle.MallItemProgressResultDTO>>();
  submit.mockImplementation(() => { throw new Error("UNMOCKED_API_FAIL_CLOSED"); });
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue();
  const imports: Record<string, any> = {
    react: hooks, "react/jsx-runtime": jsxRuntime,
    "@shared/mall": mall, "@shared/mallV397Lifecycle": lifecycle,
    "./helpers": helpers,
    "@/lib/trpc": { trpc: {} }, "@trpc/client": { getUntypedClient: () => { throw new Error("NO_API_FALLBACK"); } },
    sonner: { toast: { success: () => { throw new Error("NO_TOAST_SUCCESS"); } } },
    "lucide-react": { Loader2: "i" },
    "@/components/ui/button": { Button: "button" }, "@/components/ui/card": { Card: "div", CardContent: "div", CardHeader: "div", CardTitle: "h3" },
    "@/components/ui/badge": { Badge: "span" }, "@/components/ui/input": { Input: "input" }, "@/components/ui/textarea": { Textarea: "textarea" },
  };
  const req = createRWFRequire(imports);
  const session = req("@/lib/v402W0/session"); session.observeWebSessionAccount(7);
  function load(file: string) {
    const module = { exports: {} as any };
    const code = ts.transpileModule(readFileSync(`/home/ubuntu/piggy-code-review/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    runInNewContext(code, { module, exports: module.exports, require: req, crypto: webcrypto, console, fetch: () => { throw new Error("PWEB_NETWORK_FORBIDDEN"); } });
    return module.exports;
  }
  imports["./ui"] = load("client/src/pages/admin/v394/ui.tsx");
  const { ItemProgressActions } = load("client/src/pages/admin/v394/FulfillmentGroup.tsx");
  let nodes: any[] = [];
  const render = () => { nodes = driver.render(React.createElement(ItemProgressActions, { order: o, group: o.groups[0], grants: ["super_admin"], submit, refresh })); };
  const textOf = (value: any): string => value == null || typeof value === "boolean" ? "" : Array.isArray(value) ? value.map(textOf).join("") : React.isValidElement(value) ? textOf((value.props as any).children) : String(value);
  const text = () => nodes.filter(node => node.type === "section").map(textOf).join("");
  const button = (label: string) => { const found = nodes.find(node => node.type === "button" && textOf(node) === label); if (!found) throw new Error(`BUTTON_MISSING:${label}`); return found; };
  const flush = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); render(); } };
  const click = async (label: string) => { const node = button(label); if (node.props.disabled) throw new Error("DISABLED_CONTROL"); node.props.onClick(); await flush(); };
  const fieldNode = (label: string) => { const node = nodes.find(node => node.type === "label" && textOf(node).startsWith(label)); if (!node) throw new Error(`LABEL_MISSING:${label}`); return node.props.htmlFor ? nodes.find(input => input.props.id === node.props.htmlFor) : nodes.find(input => input.type === "select"); };
  const field = async (label: string, value: string) => { fieldNode(label).props.onChange({ target: { value } }); await flush(); };
  const check = async () => { nodes.find(node => node.type === "input" && node.props.type === "checkbox").props.onChange({ target: { checked: true } }); await flush(); };
  const prepare = async () => { await check(); await field("登記原因", "原核准資料登記"); await click("預覽本批貨態登記"); };
  render();
  return { o, submit, refresh, session, driver, render, text, button, flush, click, field, fieldNode, check, prepare };
}

describe("PWEB closure3 original-attempt safety", () => {
  it.each(["SOURCE_EVIDENCE_REQUIRED", "UNMOCKED_API_FAIL_CLOSED"])("unknown %s never leaks raw text, never repeats through stale confirm or edits", async raw => {
    const h = fixture(); h.submit.mockRejectedValueOnce(new Error(raw)); await h.prepare();
    const stale = h.button("確認登記本批").props.onClick;
    const staleReason = h.fieldNode("登記原因").props.onChange;
    stale(); stale(); await h.flush();
    const original = structuredClone(h.submit.mock.calls[0][0]);
    expect(h.submit).toHaveBeenCalledTimes(1); expect(h.text()).not.toContain(raw); expect(h.text()).toContain("尚未確認本批登記結果"); expect(h.text()).not.toContain("登記已完成");
    staleReason({ target: { value: "不可置換原請求" } }); stale(); await h.flush();
    expect(h.fieldNode("登記原因").props.value).toBe("原核准資料登記");
    await h.click("重新載入本批貨態紀錄");
    expect(h.refresh).toHaveBeenCalledTimes(2); expect(h.submit).toHaveBeenCalledTimes(1); expect(h.submit.mock.calls[0][0]).toEqual(original);
    expect(original).toMatchObject({ expectedOrderRevision: 4, expectedGroupRevision: 3, items: [{ itemId: 13, expectedRevision: 2 }] });
    expect(h.button("預覽本批貨態登記").props.disabled).toBe(true);
  });
  it("structured server rejection permits only the exact frozen same-key retry", async () => {
    const h = fixture(); h.submit.mockRejectedValueOnce(Object.assign(new Error("RAW_PRIVATE_REJECTION"), { data: { code: "BAD_REQUEST" } })).mockImplementation(async input => result(input));
    await h.prepare(); await h.click("確認登記本批");
    expect(h.text()).toContain("本批登記未獲接受"); expect(h.text()).not.toContain("RAW_PRIVATE_REJECTION"); expect(h.text()).not.toContain("登記已完成");
    const original = structuredClone(h.submit.mock.calls[0][0]); await h.click("確認登記本批");
    expect(h.submit).toHaveBeenCalledTimes(2); expect(h.submit.mock.calls[1][0]).toEqual(original); expect(h.text()).toContain("登記已完成");
  });
  it("malformed output and refresh failure retain unknown without fake success", async () => {
    const h = fixture(); h.submit.mockImplementation(async input => ({ ...result(input), items: [] })); h.refresh.mockRejectedValue(new Error("RAW_READ_FAILURE"));
    await h.prepare(); await h.click("確認登記本批"); await h.click("重新載入本批貨態紀錄");
    expect(h.submit).toHaveBeenCalledTimes(1); expect(h.text()).toContain("結果仍待確認"); expect(h.text()).not.toContain("登記已完成"); expect(h.text()).not.toContain("RAW_READ_FAILURE");
  });
  it("revision refresh cannot erase an unknown attempt lock", async () => {
    const h = fixture(); await h.prepare(); await h.click("確認登記本批");
    h.o.revision++; h.o.groups[0].revision!++; h.render();
    expect(h.button("預覽本批貨態登記").props.disabled).toBe(true); await h.click("重新載入本批貨態紀錄"); expect(h.submit).toHaveBeenCalledTimes(1);
  });
  it("actual warehouse dispatch unknown retains its original tracking/key/revisions and never infers scan", async () => {
    const o = order(); o.items[0].progress = { ...o.items[0].progress!, status: "MAKING", makingAt: at };
    const h = fixture(o); await h.field("下一步", "CHINA_IN_TRANSIT"); await h.check(); await h.field("登記原因", "實際中國派送"); await h.field("本批物流單號", "FROZEN-TRACK"); await h.click("預覽本批貨態登記");
    const stale = h.button("確認登記本批").props.onClick; stale(); await h.flush(); const original = structuredClone(h.submit.mock.calls[0][0]);
    stale(); await h.flush(); await h.click("重新載入本批貨態紀錄");
    expect(h.submit).toHaveBeenCalledTimes(1); expect(h.submit.mock.calls[0][0]).toEqual(original);
    expect(original).toMatchObject({ target: "CHINA_IN_TRANSIT", expectedOrderRevision: 4, expectedGroupRevision: 3, items: [{ itemId: 13, expectedRevision: 2 }], evidence: { reference: "FROZEN-TRACK" } });
    expect(h.fieldNode("本批物流單號").props.value).toBe("FROZEN-TRACK"); expect(h.text()).toContain("尚未確認本批登記結果"); expect(h.text()).not.toContain("登記已完成"); expect(o.items[0].packageId).toBeNull(); expect(o.items[0].progress?.warehouseScannedAt).toBeNull();
  });
  it("known success survives refresh error and stale confirmation cannot write again", async () => {
    const h = fixture(); h.submit.mockImplementation(async input => result(input)); h.refresh.mockRejectedValue(new Error("RAW_READ_FAILURE")); await h.prepare(); const stale = h.button("確認登記本批").props.onClick;
    stale(); await h.flush(); stale(); await h.flush();
    expect(h.submit).toHaveBeenCalledTimes(1); expect(h.text()).toContain("登記已完成，紀錄暫時無法更新"); expect(h.text()).not.toContain("尚未確認本批登記結果");
  });
  it("a confirmed revision does not disable the next legitimate adjacent step", async () => {
    const h = fixture(); h.submit.mockImplementation(async input => result(input)); await h.prepare(); await h.click("確認登記本批");
    h.o.revision++; h.o.groups[0].revision!++; h.o.items[0].revision = 3; h.o.items[0].progress = { ...h.o.items[0].progress!, status: "MAKING", revision: 3, makingAt: later }; h.render();
    await h.field("下一步", "CHINA_IN_TRANSIT"); await h.check(); await h.field("登記原因", "實際中國派送"); await h.field("本批物流單號", "ORIGINAL-TRACK"); await h.click("預覽本批貨態登記"); await h.click("確認登記本批");
    expect(h.submit).toHaveBeenCalledTimes(2); expect(h.submit.mock.calls[1][0]).toMatchObject({ target: "CHINA_IN_TRANSIT", expectedOrderRevision: 5, expectedGroupRevision: 4, items: [{ itemId: 13, expectedRevision: 3 }], evidence: { reference: "ORIGINAL-TRACK" } });
  });
  it.each(["account", "unmount"])("late success after %s change never refreshes or presents old-account success", async kind => {
    const h = fixture(); const pending = deferred<lifecycle.MallItemProgressResultDTO>(); h.submit.mockReturnValueOnce(pending.promise); await h.prepare(); h.button("確認登記本批").props.onClick(); await h.flush();
    const original = h.submit.mock.calls[0][0]; if (kind === "account") h.session.observeWebSessionAccount(8); else h.driver.reset();
    pending.resolve(result(original)); await h.flush(); expect(h.refresh).not.toHaveBeenCalled(); expect(h.text()).not.toContain("登記已完成"); expect(h.submit).toHaveBeenCalledTimes(1);
  });
});
