import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import path from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
const rendererPath = require.resolve("react-test-renderer", { paths: [process.env.MALL_RENDER_DEPENDENCIES ?? path.resolve(import.meta.dirname, "../../app")] });
const rendererRequire = createRequire(rendererPath);
const React = rendererRequire("react");
const { act, create } = rendererRequire("react-test-renderer");
const sourceRoot = process.env.MALL_SOURCE_ROOT ?? path.resolve(import.meta.dirname, "..");
const baseRoot = process.env.MALL_BASE_ROOT ?? sourceRoot;
const now = "2026-12-15T00:00:00.000Z";
const request = { id: 8, orderId: 77, status: "APPROVED", reason: "規格不符", reviewReason: null, refundedAmount: null, bankReference: null, refundedAt: null, requestedAt: now, reviewedAt: now, receivedAt: null };
const order = { id: 77, userId: 2, revision: 4, status: "RETURN_REQUESTED", returns: [request], items: [{ id: 13, fulfilledAt: now, receivedBackAt: null, quantity: 2, snapshot: { productName: "原商品", skuCode: "SKU-原款" } }] };
const receipt = { orderId: 77, paymentId: 9, returnId: 8, operationKey: "mall_original_return_77_9_8", originalOperationKey: "mall_original_payment_77_9", amountCents: "18500", gateway: "newebpay", retryAllowed: false, state: "COMPLETED", success: true, settledAt: now, completedAt: now };
let current: boolean;
let review: ReturnType<typeof vi.fn>, dispatch: ReturnType<typeof vi.fn>, check: ReturnType<typeof vi.fn>, refetch: ReturnType<typeof vi.fn>, detail: ReturnType<typeof vi.fn>;
let status: any, zeroQuery: any, lastZeroQuery: any;
let files: any[], downloads: any[], shares: ReturnType<typeof vi.fn>;
function load(relative: string, extra: Record<string, any> = {}) {
  const sourcePath = path.join(sourceRoot, relative), file = existsSync(sourcePath) ? sourcePath : path.join(baseRoot, relative);
  const imports: Record<string, any> = {
    react: React,
    zod: require("zod"),
    "@/components/ui/card": { Card: "div", CardHeader: "div", CardContent: "div", CardTitle: "h4" },
    "@/components/ui/badge": { Badge: "span" },
    sonner: { toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } },
    "@/lib/money": { formatMoneyCents: (v: string) => (BigInt(v) / 100n).toString() },
    "@/lib/v402W0/session": { getWebSession: () => ({ accountId: 1, epoch: 1 }), isCurrentWebSession: () => current },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/textarea": { Textarea: "textarea" },
    "@tanstack/react-query": { useQuery: (input: any) => { lastZeroQuery = input; return zeroQuery; } },
    "@trpc/client": { getUntypedClient: () => ({ query: check }) },
    "@/lib/trpc": { trpc: { useUtils: () => ({ client: { mallAdmin: { reviewReturn: { mutate: review }, refundOriginal: { mutate: dispatch }, refundOriginalReceipt: { mutate: check }, purchaseDetail: { query: detail } }, mall: { purchaseDetail: { query: detail } } } }), mallAdmin: { refundOriginalStatus: { useQuery: () => status } } } },
    ...extra,
  };
  const code = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(code, { module, exports: module.exports, React, require: (id: string) => { if (id in imports) return imports[id]; if(id.startsWith("@shared/"))return load("shared/"+id.slice(8)+".ts");if(id.startsWith(".")){const candidate=path.join(path.dirname(relative),id);for(const ext of [".ts",".tsx"])if(existsSync(path.join(sourceRoot,candidate+ext))||existsSync(path.join(baseRoot,candidate+ext)))return load(candidate+ext);}throw Error(`UNEXPECTED_IMPORT:${id}`); }, window: { confirm: () => true }, navigator: { canShare: () => true, share: shares }, File: class { constructor(parts: any[], name: string, options: any) { Object.assign(this, { parts, name, options }); files.push(this); } }, URL: { createObjectURL: () => "blob:local-attachment", revokeObjectURL: vi.fn() }, document: { createElement: () => { const anchor = { href: "", download: "", click: vi.fn() }; downloads.push(anchor); return anchor; } }, setTimeout: (fn: () => void) => fn(), crypto: { randomUUID: () => "a5cfa3b2-1d4e-4497-a0a6-739a39ecf0a1" } });
  return module.exports;
}
async function mount(Component: any, props: any) { let tree: any; await act(async () => { tree = create(React.createElement(Component, props)); }); return tree; }
const text = (tree: any) => JSON.stringify(tree.toJSON());
function button(tree: any, label: string) { return tree.root.findAllByType("button").find((node: any) => node.children.join("") === label); }
async function press(tree: any, label: string) { const node = button(tree, label); expect(node).toBeTruthy(); expect(node.props.disabled).not.toBe(true); await act(async () => { await node.props.onClick(); }); }
async function reason(tree: any) { await act(async () => tree.root.findByType("textarea").props.onChange({ target: { value: "原退貨原因" } })); }
async function refreshTree(tree: any, Component: any, props: any) { await act(async () => tree.update(React.createElement(Component, props))); }
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  current = true;
  review = vi.fn(async () => ({ ...request, status: "RECEIVED" })); dispatch = vi.fn(async () => receipt); check = vi.fn(async () => receipt); refetch = vi.fn(async () => ({}));
  detail = vi.fn(async () => ({ version: 1, orderId: 77, fileName: "mall-77-purchase-detail.txt", mimeType: "text/plain", text: "原規格 SKU-原款／數量 2／含費實付 NT$185" }));
  status = { data: { ...receipt, expectedRevision: 4, paymentState: "PAID", dispatchAllowed: true, refund: null }, isLoading: false, isFetching: false, error: null, refetch };
  zeroQuery = { data: { orderId: 77, fulfillmentAllowed: true, paymentVerified: true, taxState: "ZERO_FINANCE_REQUIRED" }, isError: false, isFetching: false, isLoading: false, refetch };
  lastZeroQuery = null; files = []; downloads = []; shares = vi.fn(async () => ({}));
});
describe("商城管理操作與完整原款來源", () => {
  it("退貨核准逐件實收接原 reviewReturn，未宣告退款完成", async () => {
    const { MallReturnWorkflow } = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx");
    const tree = await mount(MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }); await reason(tree);
    await act(async () => tree.root.findByType("input").props.onChange({ target: { checked: true } }));
    await press(tree, "核准／保存實收"); expect(review).toHaveBeenCalledWith({ returnId: 8, approved: true, reason: "原退貨原因", receivedItemIds: [13] }); expect(refetch).toHaveBeenCalledOnce(); expect(text(tree)).toContain("退貨核准已確認"); expect(check).not.toHaveBeenCalled();
  });
  it("退貨審核權限讀取失敗移除按鈕，不寫入", async () => {
    const { MallReturnWorkflow } = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx");
    const tree = await mount(MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }); await reason(tree);
    await refreshTree(tree, MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: false }); expect(button(tree, "核准／保存實收")).toBeUndefined(); expect(review).not.toHaveBeenCalled();
  });
  it("退貨未知回覆與無關訂單刷新只讀原申請，不解除審核鎖", async () => {
    review.mockRejectedValue(Error("timeout")); const { MallReturnWorkflow } = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx");
    const tree = await mount(MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }); await reason(tree); await press(tree, "核准／保存實收");
    expect(button(tree, "核准／保存實收").props.disabled).toBe(true); await refreshTree(tree, MallReturnWorkflow, { order: { ...order, revision: 5 }, refresh: refetch, reviewAllowed: true }); expect(button(tree, "核准／保存實收").props.disabled).toBe(true); await press(tree, "重新讀取原退貨申請"); expect(review).toHaveBeenCalledOnce(); expect(refetch).toHaveBeenCalledOnce();
  });
  it("退貨不完整回覆保持未知，不顯示核准成功", async () => {
    review.mockResolvedValue({ status: "RECEIVED" }); const { MallReturnWorkflow } = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx");
    const tree = await mount(MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }); await reason(tree); await press(tree, "核准／保存實收"); expect(text(tree)).not.toContain("退貨核准已確認"); expect(text(tree)).toContain("尚未確認審核結果");
  });
  it("首次退款固定完整來源與原版本；連按只派送一次", async () => {
    const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9, returns: [request], refresh: refetch }); await reason(tree);
    const callback = button(tree, "核對並首次派送原全額退款").props.onClick; await act(async () => { callback(); callback(); });
    expect(dispatch).toHaveBeenCalledOnce(); expect(dispatch).toHaveBeenCalledWith({ orderId: 77, paymentId: 9, returnId: 8, operationKey: receipt.operationKey, expectedRevision: 4, reason: "原退貨原因" }); expect(text(tree)).toContain("原含費實付已確認退款");
  });
  it("原退款狀態查詢失敗維持原頁面刷新，不新增泛更新按鈕", async () => {
    status.error = Error("讀取失敗"); const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9, returns: [request] });
    expect(tree.root.findAllByType("button")).toHaveLength(0); expect(text(tree)).toContain("無目前有效的完整財務權限"); expect(dispatch).not.toHaveBeenCalled(); expect(check).not.toHaveBeenCalled();
  });
  it.each(["UNKNOWN", "SETTLED"])("%s 只查同一原收據，不重送金流", async (state) => {
    status.data.refund = { ...receipt, state, success: false, completedAt: null }; const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9 });
    await press(tree, state === "SETTLED" ? "完成本地退單與原折抵" : "查核原退款結果（不重送）"); expect(check).toHaveBeenCalledWith({ orderId: 77, paymentId: 9, returnId: 8, operationKey: receipt.operationKey }); expect(dispatch).not.toHaveBeenCalled();
  });
  it("不完整 COMPLETED 回覆不冒已退款", async () => {
    status.data.refund = { ...receipt, state: "UNKNOWN" }; check.mockResolvedValue({ state: "COMPLETED" }); const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9 });
    await press(tree, "查核原退款結果（不重送）"); expect(text(tree)).not.toContain("原含費實付已確認退款"); expect(text(tree)).toContain("尚未確認操作結果");
  });
  it("原付款查詢刷新中不以舊資料派送", async () => {
    status.isFetching = true; const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9, returns: [request] });
    expect(button(tree, "核對並首次派送原全額退款").props.disabled).toBe(true); expect(dispatch).not.toHaveBeenCalled();
  });
  it("歷史綠界不提供新退款派送，既有 UNKNOWN 仍查原收據", async () => {
    status.data.gateway = "ecpay"; status.data.dispatchAllowed = false; const { MallOriginalRefundStatus } = load("client/src/pages/admin/v394/MallOriginalRefundStatus.tsx"); const tree = await mount(MallOriginalRefundStatus, { orderId: 77, paymentId: 9, returns: [request] }); expect(button(tree, "核對並首次派送原全額退款")).toBeUndefined();
    status.data.refund = { ...receipt, gateway: "ecpay", state: "UNKNOWN" }; check.mockResolvedValue({ ...receipt, gateway: "ecpay", state: "UNKNOWN", success: false, completedAt: null }); await refreshTree(tree, MallOriginalRefundStatus, { orderId: 77, paymentId: 9, returns: [request] }); await press(tree, "查核原退款結果（不重送）"); expect(check).toHaveBeenCalledOnce(); expect(dispatch).not.toHaveBeenCalled();
  });
  it.each([false, true])("本人／管理購買明細 management=%s 由原 query 分享附件", async (management) => {
    const { PurchaseDetail } = load("client/src/pages/mall/PurchaseDetail.tsx"); const tree = await mount(PurchaseDetail, { orderId: 77, management }); await press(tree, "分享購買明細");
    expect(detail).toHaveBeenCalledWith(management ? { id: 77 } : { orderId: 77 }); expect(files[0].name).toBe("mall-77-purchase-detail.txt"); expect(files[0].parts[1]).toContain("SKU-原款"); expect(shares).toHaveBeenCalledOnce();
  });
  it("購買明細下載採原檔名，不是發票重開", async () => {
    const { PurchaseDetail } = load("client/src/pages/mall/PurchaseDetail.tsx"); const tree = await mount(PurchaseDetail, { orderId: 77, management: true }); await press(tree, "下載購買明細"); expect(downloads[0].download).toBe("mall-77-purchase-detail.txt"); expect(downloads[0].click).toHaveBeenCalledOnce(); expect(dispatch).not.toHaveBeenCalled();
  });
  it("明細異單檔名／不完整回覆不下載，不顯示私有文字", async () => {
    detail.mockResolvedValue({ version: 1, orderId: 77, fileName: "mall-78-purchase-detail.txt", mimeType: "text/plain", text: "異單私人資料" }); const { PurchaseDetail } = load("client/src/pages/mall/PurchaseDetail.tsx"); const tree = await mount(PurchaseDetail, { orderId: 77 }); await press(tree, "下載購買明細"); expect(files).toHaveLength(0); expect(downloads).toHaveLength(0); expect(text(tree)).not.toContain("異單私人資料");
  });
  it("切帳後原退貨及明細元件不再呈現或寫入", async () => {
    const { MallReturnWorkflow } = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx"), { PurchaseDetail } = load("client/src/pages/mall/PurchaseDetail.tsx"); const ret = await mount(MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }), attachment = await mount(PurchaseDetail, { orderId: 77 }); current = false;
    await refreshTree(ret, MallReturnWorkflow, { order, refresh: refetch, reviewAllowed: true }); await refreshTree(attachment, PurchaseDetail, { orderId: 77 }); expect(ret.toJSON()).toBeNull(); expect(attachment.toJSON()).toBeNull(); expect(review).not.toHaveBeenCalled();
  });
  it.each(["fetching", "error", "disabled"])("零應付 %s 不沿用快取履約證據", async (mode) => {
    if (mode === "fetching") zeroQuery.isFetching = true; if (mode === "error") zeroQuery.isError = true;
    const candidate = { id: 77, updatedAt: now, paymentStatus: mode === "disabled" ? "REFUNDED" : "APPROVED", payments: [{ purpose: "BASE", status: "APPROVED", amount: "0.00" }] };
    const { useMallZeroFulfillment } = load("client/src/pages/mall/ZeroFulfillment.tsx"); let value: any; function Probe() { value = useMallZeroFulfillment(candidate, true); return null; } await mount(Probe, {}); expect(value.data).toBeUndefined(); expect(lastZeroQuery.enabled).toBe(mode !== "disabled");
  });
  it("零應付待票保留原 adminState，不新增泛更新按鈕或宣告開票", async () => {
    const { useMallZeroFulfillment, ZeroFulfillmentNotice } = load("client/src/pages/mall/ZeroFulfillment.tsx"); check.mockResolvedValue(zeroQuery.data); let value: any;
    function Probe() { value = useMallZeroFulfillment({ id: 77, updatedAt: now, paymentStatus: "APPROVED", payments: [{ purpose: "BASE", status: "APPROVED", amount: "0.00" }] }, true); return React.createElement(ZeroFulfillmentNotice, { state: value.data }); }
    const tree = await mount(Probe, {}); await lastZeroQuery.queryFn(); expect(check).toHaveBeenCalledWith("mallZeroFulfillment.adminState", { orderId: 77 }); expect(button(tree, "重新核對零應付履約狀態")).toBeUndefined(); expect(text(tree)).toContain("未開立、未作廢");
  });
});

describe("零應付管理後續履約沿原相鄰貨態", () => {
  function fixture(mode = "WAREHOUSE") {
    const progress = { status: "ORDERED", revision: 2, orderedAt: now, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null };
    const item = { id: 13, revision: 2, reservationReleasedAt: null, progress, quantity: 2, snapshot: { productName: "原商品", skuCode: "SKU-原款" } };
    const group = { id: 14, orderId: 77, revision: 3, warehouseId: 5, status: "PENDING", deliveryMode: mode, extraChargeStatus: mode === "WAREHOUSE" ? "NOT_REQUIRED" : "UNCONFIRMED", quoteRevision: 0, items: [item], quotes: [] };
    return { id: 77, revision: 4, status: "OPEN", invoiceStatus: "ERROR", paymentStatus: "APPROVED", amount: "100.00", items: [item], groups: [group], payments: [{ id: 9, purpose: "BASE", orderId: 77, amount: "0.00", status: "APPROVED", proofUrl: null, submittedAt: null, reviewedAt: now }] };
  }
  function component() {
    const Field = ({ label, value, onChange }: any) => React.createElement("textarea", { "aria-label": label, value, onChange: (event: any) => onChange(event.target.value) });
    const Check = ({ label, checked, onChange }: any) => React.createElement("input", { "aria-label": label, checked, type: "checkbox", onChange: (event: any) => onChange(event.target.checked) });
    const zero = load("client/src/pages/mall/ZeroFulfillment.tsx");
    return load("client/src/pages/admin/v394/FulfillmentGroup.tsx", { "./ui": { Field, Check, Info: "div", actionClass: "min-h-11 whitespace-normal rounded-xl" }, "../../mall/ZeroFulfillment": zero }).ItemProgressActions;
  }
  it("只 FINANCE_REQUIRED 與零款不得解鎖，仍須權威零應付證據", async () => {
    const o = fixture(), submit = vi.fn(), Component = component(); const tree = await mount(Component, { order: o, group: o.groups[0], grants: ["super_admin"], zeroVerified: false, submit, refresh: refetch });
    expect(text(tree)).toContain("已驗證的零應付原扣抵與零票財務分流"); expect(button(tree, "預覽本批貨態登記").props.disabled).toBe(true); expect(submit).not.toHaveBeenCalled();
  });
  it("已驗證零應付可製作且傳原 order/group/item revision，不開票", async () => {
    const o = fixture(), submit = vi.fn(async (input: any) => ({ orderId: input.orderId, groupId: input.groupId, orderRevision: 5, groupRevision: 4, replayed: false, items: [{ itemId: 13, progress: { ...o.items[0].progress, status: "MAKING", revision: 3, makingAt: now } }] })), Component = component();
    const tree = await mount(Component, { order: o, group: o.groups[0], grants: ["super_admin"], zeroVerified: true, submit, refresh: refetch });
    await act(async () => tree.root.findByType("input").props.onChange({ target: { checked: true } })); await reason(tree); await press(tree, "預覽本批貨態登記"); await press(tree, "確認登記本批");
    expect(submit).toHaveBeenCalledOnce(); expect(submit.mock.calls[0][0]).toMatchObject({ orderId: 77, groupId: 14, expectedOrderRevision: 4, expectedGroupRevision: 3, items: [{ itemId: 13, expectedRevision: 2 }], target: "MAKING" }); expect(text(tree)).toContain("登記已完成"); expect(dispatch).not.toHaveBeenCalled();
  });
  it("零應付不授指定倉職務權限，也不放寬直送附加費同意", async () => {
    const o = fixture(), Component = component(), submit = vi.fn(); const denied = await mount(Component, { order: o, group: o.groups[0], grants: ["mall_orders"], zeroVerified: true, submit, refresh: refetch }); expect(text(denied)).toContain("須有對應職務及指定倉範圍權限"); expect(button(denied, "預覽本批貨態登記").props.disabled).toBe(true);
    const direct = fixture("DIRECT_TW"); direct.items[0].progress.status = "MAKING"; direct.items[0].progress.makingAt = now as any; const tree = await mount(Component, { order: direct, group: direct.groups[0], grants: ["super_admin"], zeroVerified: true, submit, refresh: refetch });
    await act(async () => tree.root.findByType("select").props.onChange({ target: { value: "DIRECT_TW_IN_TRANSIT" } })); expect(button(tree, "預覽本批貨態登記").props.disabled).toBe(true); expect(submit).not.toHaveBeenCalled();
  });
});

describe("商城訂單詳情實際管理接線", () => {
  it("權限或訂單刷新中移除退貨寫入，零應付不新增泛更新按鈕", async () => {
    let actor = { data: { id: 1, role: "admin", isActive: true }, isLoading: false, isFetching: false, error: null as any };
    const permissions = { data: ["mall_orders", "invoices"], isLoading: false, isFetching: false, error: null };
    const Return = load("client/src/pages/admin/v394/MallReturnWorkflow.tsx").MallReturnWorkflow;
    const Zero = load("client/src/pages/mall/ZeroFulfillment.tsx").ZeroFulfillmentNotice;
    const o = { ...order, orderNo: "MALL-原單", userId: 2, paymentStatus: "APPROVED", amount: "100.00", invoiceStatus: "ERROR", createdAt: now, updatedAt: now, groups: [], payments: [], events: [], invoiceSnapshot: { type: "PERSONAL" }, memberSnapshot: null };
    const no = () => null, Info = ({ title, children }: any) => React.createElement("section", {}, title, children);
    const finance = { useMutation: () => ({ isPending: false, mutate: vi.fn() }) };
    const { OrderDetailView } = load("client/src/pages/admin/v394/OrderDetail.tsx", {
      "./WMInvoiceReview": { WMInvoiceReview: no }, "./PaymentReview": { PaymentReview: no }, "./MallCampaignEvidence": { MallCampaignEvidence: no }, "./MallOriginalRefundStatus": { MallOriginalRefundStatus: no }, "./MallReturnWorkflow": { MallReturnWorkflow: Return }, "../../mall/PurchaseDetail": { PurchaseDetail: no }, "../../mall/ZeroFulfillment": { useMallZeroFulfillment: () => ({ ...zeroQuery }), ZeroFulfillmentNotice: Zero, zeroPaymentCandidate: () => true }, "./FulfillmentGroup": { FulfillmentGroup: no }, "./ui": { Loading: no, Failure: no, Info, actionClass: "min-h-11 whitespace-normal rounded-xl" },
      "@/lib/trpc": { trpc: { useUtils: () => ({}), adminRoles: { myPermissions: { useQuery: () => permissions } }, auth: { me: { useQuery: () => actor } }, mallAdmin: { issueInvoice: finance }, admin: { users: { getById: { useQuery: () => ({ data: null }) } }, invoices: { mallState: { useQuery: () => ({ data: null }) }, void: finance } } } },
    });
    const tree = await mount(OrderDetailView, { order: o, refresh: refetch }); expect(button(tree, "核准／保存實收")).toBeTruthy();
    expect(button(tree, "重新核對零應付履約狀態")).toBeUndefined();
    await refreshTree(tree, OrderDetailView, { order: o, refresh: refetch, reading: true }); expect(button(tree, "核准／保存實收")).toBeUndefined();
    actor = { ...actor, error: Error("權限確認失敗") }; await refreshTree(tree, OrderDetailView, { order: o, refresh: refetch }); expect(button(tree, "核准／保存實收")).toBeUndefined(); expect(button(tree, "同步原發票處理狀態")).toBeUndefined(); expect(review).not.toHaveBeenCalled();
  });
});
