import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("../../tools/warehouse-ui/node_modules/jsdom");
const h = vi.hoisted(() => ({
  user: null as any, row: null as any, rows: [] as any[], queries: [] as any[], utils: null as any,
  list: vi.fn(), get: vi.fn(), update: vi.fn(), request: vi.fn(), receipt: vi.fn(), claim: vi.fn(),
  invalidate: vi.fn(), refetch: vi.fn(), load: vi.fn(), save: vi.fn(), remove: vi.fn(), notices: vi.fn(),
  upload: vi.fn(), history: vi.fn(), authError: false,
}));
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => h.utils,
  admin: { packages: {
    update: { useMutation: (options: any) => ({ mutate: async (input: any) => { try { const result = await h.update(input); options?.onSuccess?.(result, input); } catch (error) { options?.onError?.(error); } }, isPending: false }) },
    create: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    delete: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    batchUpdateStatus: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    batchDelete: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
  } },
  packages: {
    list: { useQuery: (input: any) => { h.queries.push(input); return { data: { data: h.rows, total: h.rows.length }, isError: false, isLoading: false, isFetching: false, refetch: h.refetch }; } },
    getById: { useQuery: () => ({ data: h.row, isFetching: false, isError: false, refetch: h.refetch }) },
    submitClaimInfo: { useMutation: () => ({ mutateAsync: h.claim, isPending: false }) },
    update: { useMutation: () => ({ mutateAsync: h.update, isPending: false }) },
    create: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    delete: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    searchUnclaimed: { useQuery: () => ({ data: [], isLoading: false, isError: false, refetch: h.refetch }) },
    claim: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
  },
  warehouse: { selectableWarehouses: { useQuery: () => ({ data: [{ id: 41, name: "合成倉", code: "SYN" }], isLoading: false }) } },
  warehouses: { list: { useQuery: () => ({ data: [{ id: 41, name: "合成倉" }], isLoading: false, isError: false }) } },
  auth: { me: { useQuery: () => ({ data: h.user, isLoading: false, isError: h.authError }) } },
  calculator: { config: { useQuery: () => ({ data: { rates: { categories: { general: { name: "一般傢俱" } } } } }) } },
  public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } },
  impersonate: { start: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) } },
} }));
vi.mock("../client/src/_core/hooks/useAuth", async () => {
  const { getWebSession } = await import("../client/src/lib/v402W0/session");
  return { useAuth: () => ({ user: h.user, sessionScope: getWebSession(), loading: false }) };
});
vi.mock("../client/src/lib/packageSupplementDraft", () => ({ supplementDrafts: { load: h.load, save: h.save, remove: h.remove } }));
vi.mock("../client/src/hooks/useAutomaticReconciliation", () => ({ useAutomaticReconciliation: () => {}, readOriginalReceipt: async (read: any) => read() }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("../client/src/components/UserDashboardLayout", () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock("../client/src/components/WarehouseExceptionPanel", () => ({ WarehouseExceptionPanel: () => null }));
vi.mock("../client/src/components/PackagePhoto", () => ({ PackagePhoto: () => null, PackagePhotoGroups: ({ item }: any) => <div>{(item?.productImages ?? []).map((url: string) => <img key={url} src={url} alt="合成商品證據" />)}</div> }));
vi.mock("../client/src/components/ImageUpload", () => ({ ImageUpload: ({ label, value, onChange }: any) => <section aria-label={label ?? "入庫照片"}><button type="button" onClick={() => onChange([...value, "https://synthetic.invalid/admin-photo.jpg"])}>加入{label ?? "入庫照片"}</button></section> }));
vi.mock("../client/src/components/PrealertSteps", () => ({ PrealertSteps: () => null }));
vi.mock("../client/src/components/MeasurementGuide", () => ({ MeasurementGuide: () => null }));
vi.mock("../client/src/components/WarehousePicker", () => ({ WarehousePicker: () => null }));
vi.mock("../client/src/pages/dashboard/Shipments", () => ({ CreateShipmentWizard: () => <div>FORBIDDEN_WIZARD</div> }));
vi.mock("../client/src/components/ui/button", () => ({ Button: ({ children, variant, size, asChild, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("../client/src/components/ui/input", () => ({ Input: "input" }));
vi.mock("../client/src/components/ui/textarea", () => ({ Textarea: "textarea" }));
vi.mock("../client/src/components/ui/label", () => ({ Label: "label" }));
vi.mock("../client/src/components/ui/card", () => ({ Card: "article", CardContent: "div" }));
vi.mock("../client/src/components/ui/badge", () => ({ Badge: ({ children }: any) => <span>{children}</span> }));
vi.mock("../client/src/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? <section role="dialog">{children}</section> : null, DialogContent: ({ children }: any) => <div>{children}</div>, DialogHeader: "header", DialogTitle: "h2", DialogFooter: "footer", DialogDescription: "p", DialogTrigger: "span", DialogClose: ({ children }: any) => <span>{children}</span> }));
vi.mock("../client/src/components/ui/alert-dialog", () => ({ AlertDialog: ({ open, children }: any) => open ? <section>{children}</section> : null, AlertDialogContent: "div", AlertDialogHeader: "header", AlertDialogTitle: "h2", AlertDialogDescription: "p", AlertDialogFooter: "footer", AlertDialogAction: "button" }));
vi.mock("../client/src/components/ui/select", () => ({ Select: ({ value, onValueChange, disabled, children }: any) => <select disabled={disabled} value={value} onChange={e => onValueChange(e.target.value)}>{children}</select>, SelectContent: ({ children }: any) => <optgroup>{children}</optgroup>, SelectItem: ({ value, children, disabled }: any) => <option disabled={disabled} value={value}>{children}</option>, SelectTrigger: () => null, SelectValue: () => null }));
vi.mock("../client/src/components/ui/checkbox", () => ({ Checkbox: ({ checked, onCheckedChange, ...props }: any) => <input {...props} type="checkbox" checked={checked} onChange={e => onCheckedChange(e.target.checked)} /> }));
vi.mock("../client/src/components/ui/tooltip", () => ({ TooltipProvider: ({ children }: any) => children, Tooltip: ({ children }: any) => children, TooltipTrigger: ({ children }: any) => children, TooltipContent: () => null }));
vi.mock("../client/src/components/StatusBadge", () => ({ StatusBadge: () => null, PaginationBar: () => null }));
vi.mock("../client/src/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("../client/src/hooks/useBillingCategoryLabel", () => ({ useBillingCategoryLabel: () => (value: string) => value }));
vi.mock("wouter", () => ({ useSearch: () => "" }));
vi.mock("sonner", () => ({ toast: { success: h.notices, error: h.notices, info: h.notices, message: h.notices } }));
import { resetWebSession, getWebSession } from "../client/src/lib/v402W0/session";
let dom: any, root: any, host: HTMLDivElement, createRoot: any, Admin: any, Member: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const fixture = (status = "RECEIVED") => ({ id: 1207, userId: 11, trackingNumber: "SYN-PENDING-INFO-1207", productName: "合成測試商品", quantity: 1, productUrl: "", productImages: [], warehouseImages: [], status, claimInfoRevision: 4, claimReviewStatus: "approved", billingCategory: "general", shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, warehouseId: 41, memberNo: "SYN-RP11", userName: "合成會員", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" });
const deferred = () => { let resolve!: (value: any) => void, reject!: (value: any) => void; const promise = new Promise<any>((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
async function drain() { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); }); }
async function render(kind: "admin" | "member" = "admin") { await act(async () => root.render(kind === "admin" ? <Admin /> : <Member />)); await drain(); }
function button(label: string) { const el = Array.from(host.querySelectorAll("button")).find(e => e.textContent?.trim() === label || e.getAttribute("aria-label") === label || e.title === label); if (!el) throw Error("Missing button " + label); return el as HTMLButtonElement; }
async function click(label: string) { await act(async () => button(label).click()); await drain(); }
async function change(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) { if (!el) throw Error("Missing field"); await act(async () => { if (el.tagName === "SELECT") { el.value = value; el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); } else { const proto = el.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); } }); await drain(); }
const field = (label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
async function edit() { await render(); await click("編輯"); }
const editSelect = () => host.querySelector('[role="dialog"] select') as HTMLSelectElement;
async function chooseInfo() { await edit(); await change(editSelect(), "PENDING_INFO"); }
async function uploadPhoto() { const input = field("選擇補件照片檔案"); Object.defineProperty(input, "files", { configurable: true, value: [new dom.window.File(["synthetic"], "synthetic.jpg", { type: "image/jpeg" })] }); await act(async () => input.dispatchEvent(new dom.window.Event("change", { bubbles: true }))); await drain(); }
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4312/dashboard/packages", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "DocumentFragment", "Event", "MouseEvent", "MutationObserver", "getComputedStyle", "sessionStorage", "localStorage", "FormData", "File", "IS_REACT_ACT_ENVIRONMENT"]) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] }); }
  ({ createRoot } = await import("react-dom/client")); ({ default: Admin } = await import("../client/src/pages/admin/AdminPackages")); ({ default: Member } = await import("../client/src/pages/dashboard/Packages"));
});
beforeEach(async () => {
  vi.clearAllMocks(); await resetWebSession(11); h.user = { id: 11, role: "admin" }; h.row = fixture(); h.rows = [h.row]; h.queries = []; h.authError = false;
  h.load.mockResolvedValue(null); h.save.mockResolvedValue(true); h.remove.mockResolvedValue(undefined); h.invalidate.mockResolvedValue(undefined); h.refetch.mockImplementation(async () => ({ data: h.row }));
  h.list.mockImplementation(async input => ({ data: h.rows.filter(row => !input?.status || row.status === input.status), total: h.rows.length })); h.get.mockImplementation(async () => ({ ...h.row }));
  h.update.mockImplementation(async input => { h.row = { ...h.row, ...input, claimInfoRevision: h.row.claimInfoRevision + 1 }; h.rows = [h.row]; return { success: true, packageId: h.row.id, revision: h.row.claimInfoRevision }; });
  h.request.mockImplementation(async input => { h.row = { ...h.row, status: "PENDING_INFO", claimReviewStatus: "pending_info", claimInfoRevision: input.expectedRevision + 1 }; h.rows = [h.row]; return { success: true, packageId: input.packageId, revision: h.row.claimInfoRevision, status: "PENDING_INFO", activityId: 12071, committedAt: "2026-12-07T01:00:00Z" }; });
  h.history.mockResolvedValue({ packageId: 1207, events: [], fullAudit: true });
  h.receipt.mockResolvedValue({ state: "UNKNOWN" }); h.claim.mockImplementation(async input => { h.row = { ...h.row, status: "PENDING_REVIEW", claimReviewStatus: "pending_review", billingCategory: "pending_review", claimInfoRevision: input.expectedRevision + 1 }; h.rows = [h.row]; return { success: true, revision: h.row.claimInfoRevision }; });
  h.utils = {
    admin: { packages: { list: { fetch: h.list, invalidate: h.invalidate }, getById: { fetch: h.get }, searchUsers: { fetch: vi.fn(async () => []) }, updateReceipt: { fetch: h.receipt }, claimHistory: { fetch: h.history } }, adminRoles: { myPermissions: { fetch: vi.fn(async () => ["super_admin"]) } }, users: { getById: { fetch: vi.fn() } } },
    adminRoles: { myPermissions: { fetch: vi.fn(async () => ["super_admin"]) } }, warehouse: { selectableWarehouses: { fetch: vi.fn(async () => [{ id: 41, name: "合成倉" }]) } },
    calculator: { config: { fetch: vi.fn(async () => ({ rates: { categories: { general: { name: "一般傢俱" } } } })) } },
    packages: { getById: { fetch: h.get }, list: { invalidate: h.invalidate } }, operationResults: { get: { fetch: h.receipt } },
    client: { admin: { packages: { update: { mutate: h.update }, requestInformation: { mutate: h.request }, reviewClaim: { mutate: vi.fn() } } } },
  };
  sessionStorage.clear(); localStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  h.upload.mockImplementation(async (url: string) => { if (!url.endsWith("/api/upload")) throw Error("REAL_NETWORK_FORBIDDEN"); return { status: 200, ok: true, json: async () => ({ url: "https://synthetic.invalid/member-photo.jpg", key: "synthetic/member-photo.jpg" }) }; }); vi.stubGlobal("fetch", h.upload);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved.entries())) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });

describe("1207 AdminPackages real ReactDOM pending information", () => {
  it.each(["RECEIVED", "ARRIVED"])("%s ordinary edit contains an enabled real PENDING_INFO option but not PENDING_REVIEW", async status => {
    h.row = fixture(status); h.rows = [h.row]; await edit(); const options = Array.from(editSelect().options);
    expect(options.find(option => option.value === "PENDING_INFO")?.textContent).toBe("待補充資訊"); expect(options.find(option => option.value === "PENDING_INFO")?.disabled).toBe(false); expect(editSelect().disabled).toBe(false); expect(options.some(option => option.value === "PENDING_REVIEW")).toBe(false); expect(options.some(option => option.value === "ARRIVED")).toBe(false);
  });
  it("list filter sends PENDING_INFO and retains visible pending label", async () => { h.row = { ...fixture("PENDING_INFO"), claimReviewStatus: "pending_info", billingCategory: "pending_review" }; h.rows = [h.row]; await render(); await click("待補充資訊"); expect(h.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: "PENDING_INFO" })); expect(host.textContent).toContain("待補充資訊"); });
  it("new and batch forms do not introduce bulk/new pending-info functionality", async () => { await render(); await click("新增包裹"); expect(Array.from(host.querySelectorAll('[role="dialog"] option')).some(option => (option as HTMLOptionElement).value === "PENDING_INFO")).toBe(false); });
  it("batch status keeps pending-info out of generic targets", async () => { await render(); await act(async () => (host.querySelector('input[aria-label="全選"]') as HTMLInputElement).click()); await drain(); await click("批量更新狀態"); expect(Array.from(host.querySelectorAll('[role="dialog"] option')).some(option => (option as HTMLOptionElement).value === "PENDING_INFO")).toBe(false); });
  it.each([{ shipmentId: 80 }, { sourceOrderId: 81 }, { userId: 0 }, { claimInfoRevision: null }, { claimReviewStatus: "pending_review" }, { warehouseId: null }])("ineligible ordinary record %j has no pending-info option", async patch => { h.row = { ...fixture(), ...patch }; h.rows = [h.row]; await edit(); expect(Array.from(editSelect().options).some(option => option.value === "PENDING_INFO")).toBe(false); });
  it("saving actual PENDING_INFO choice sends only dedicated packageId/revision/requestId, ignores unsaved ordinary fields", async () => {
    await edit(); const name = Array.from(host.querySelectorAll('[role="dialog"] input')).find(input => (input as HTMLInputElement).value === "合成測試商品") as HTMLInputElement; await change(name, "不得合併的一般表單變更"); await change(editSelect(), "PENDING_INFO"); await click("更新"); expect(h.request).not.toHaveBeenCalled(); await click("最後確認待補件");
    expect(h.request).toHaveBeenCalledOnce(); expect(h.request.mock.calls[0][0]).toEqual({ packageId: 1207, expectedRevision: 4, requestId: expect.stringMatching(/^wa_[a-z0-9]+$/) }); expect(h.update).not.toHaveBeenCalled(); expect(h.row.productName).toBe("合成測試商品"); expect(h.row.claimInfoRevision).toBe(5); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).not.toBeNull(); expect(host.textContent).toContain("等待會員補件"); expect(h.list.mock.calls.length).toBeGreaterThan(1);
  });
  it("unknown request stays locked, only original bound history confirms it, never resends", async () => {
    h.request.mockRejectedValue({ data: { code: "CONFLICT" }, message: "synthetic transport cannot prove zero-write" }); await chooseInfo(); await click("更新"); await click("最後確認待補件"); expect(editSelect().disabled).toBe(true); expect(button("取消").disabled).toBe(true); await click("查詢待補件原操作結果（不重送）"); expect(h.request).toHaveBeenCalledOnce(); expect(host.textContent).toContain("查無紀錄不代表未送出");
    const input = h.request.mock.calls[0][0]; const event = { id: 12071, targetId: "1207", userId: 11, action: "REQUEST_PACKAGE_INFORMATION", details: JSON.stringify({ requestId: input.requestId, result: { packageId: 1207, revision: 5, status: "PENDING_INFO", committedAt: "2026-12-07T01:00:00Z" } }) };
    h.history.mockResolvedValue({ packageId: 1207, fullAudit: true, events: [{ ...event, userId: 22 }] }); await click("查詢待補件原操作結果（不重送）"); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).toBeNull();
    h.row = { ...fixture("PENDING_INFO"), claimInfoRevision: 5, claimReviewStatus: "pending_info" }; h.rows = [h.row]; h.history.mockResolvedValue({ packageId: 1207, fullAudit: true, events: [event] }); await click("查詢待補件原操作結果（不重送）"); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).not.toBeNull(); expect(h.request).toHaveBeenCalledOnce(); expect(h.update).not.toHaveBeenCalled();
  });
  it("stale revision/read failure blocks dedicated confirmation despite original enabled selection", async () => { await edit(); h.get.mockResolvedValue({ ...fixture(), claimInfoRevision: 5 }); await change(editSelect(), "PENDING_INFO"); expect(button("更新").disabled).toBe(true); await click("更新"); expect(h.request).not.toHaveBeenCalled(); });
  it("session switch after preview cannot dispatch captured old member operation", async () => { await chooseInfo(); await click("更新"); const stale = button("最後確認待補件"); await act(async () => resetWebSession(22)); h.user = { id: 22, role: "admin" }; await render(); await act(async () => stale.click()); expect(h.request).not.toHaveBeenCalled(); });
  it("late ordinary openEdit ticket cannot overwrite locked pending-info preview", async () => { await chooseInfo(); const late = deferred(); h.get.mockReturnValueOnce(late.promise); await click("編輯"); await click("更新"); late.resolve({ ...fixture("RECEIVED"), id: 9001, trackingNumber: "STALE-SHOULD-NOT-REPLACE" }); await drain(); expect(host.textContent).not.toContain("STALE-SHOULD-NOT-REPLACE"); await click("最後確認待補件"); expect(h.request.mock.calls[0][0].packageId).toBe(1207); });
  it("double click only dispatches once and late success after unmount does not refresh or alter a new dialog", async () => { await chooseInfo(); await click("更新"); const late = deferred(); h.request.mockReturnValueOnce(late.promise); const final = button("最後確認待補件"); await act(async () => { final.click(); final.click(); }); expect(h.request).toHaveBeenCalledOnce(); const reads = h.get.mock.calls.length; await act(async () => root.render(null)); late.resolve({ success: true, packageId: 1207, revision: 5, status: "PENDING_INFO", activityId: 12071, committedAt: "2026-12-07T01:00:00Z" }); await drain(); expect(h.get.mock.calls.length).toBe(reads); await render(); expect(host.querySelector('[role="dialog"]')).toBeNull(); expect(h.request).toHaveBeenCalledOnce(); });
  it("same current status is not confirmation of malformed request response or absent original receipt", async () => { h.request.mockImplementation(async () => { h.row = { ...fixture("PENDING_INFO"), claimInfoRevision: 5 }; return { success: true, packageId: 1207, revision: 5, status: "PENDING_INFO" }; }); await chooseInfo(); await click("更新"); await click("最後確認待補件"); await click("查詢待補件原操作結果（不重送）"); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).toBeNull(); expect(editSelect().disabled).toBe(true); expect(h.request).toHaveBeenCalledOnce(); });
  it("confirmed save plus fresh read failure closes with do-not-resend message and permits later read-only reopen", async () => { await chooseInfo(); await click("更新"); h.get.mockRejectedValueOnce(Error("synthetic refresh failure")); await click("最後確認待補件"); expect(h.notices).toHaveBeenCalledWith("操作已保存，但最新案件讀取失敗；請重新開啟案件確認，勿重送。"); expect(host.querySelector('[role="dialog"]')).toBeNull(); await click("編輯"); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).not.toBeNull(); expect(h.request).toHaveBeenCalledOnce(); });
  it.each(["PENDING_INFO", "PENDING_REVIEW"])("%s never reopens ordinary status editor or generic update", async status => { h.row = { ...fixture(status), claimReviewStatus: status === "PENDING_INFO" ? "pending_info" : "pending_review", billingCategory: "pending_review" }; h.rows = [h.row]; await edit(); expect(host.querySelector('[aria-label="活動認領商品資料修改"]')).not.toBeNull(); expect(Array.from(host.querySelectorAll('[role="dialog"] select option')).some(option => (option as HTMLOptionElement).value === "RECEIVED")).toBe(false); expect(Array.from(host.querySelectorAll("button")).some(el => el.textContent?.trim() === "更新")).toBe(false); expect(h.update).not.toHaveBeenCalled(); });
  it("pending-info evidence saves photos/link with revision/key but never status, billing or ownership", async () => { h.row = { ...fixture("PENDING_INFO"), claimReviewStatus: "pending_info", billingCategory: "pending_review" }; h.rows = [h.row]; await edit(); await click("載入最新內容到編輯表單"); await change(field("認領商品連結"), "https://synthetic.invalid/product"); await click("加入商品照片"); await click("預覽認領商品修改"); await click("最後確認商品修改"); expect(h.update).toHaveBeenCalledOnce(); expect(h.update.mock.calls[0][0]).toMatchObject({ id: 1207, expectedRevision: 4, requestId: expect.any(String), productUrl: "https://synthetic.invalid/product", productImages: ["https://synthetic.invalid/admin-photo.jpg"] }); expect(h.update.mock.calls[0][0]).not.toHaveProperty("status"); expect(h.update.mock.calls[0][0]).not.toHaveProperty("billingCategory"); expect(h.update.mock.calls[0][0]).not.toHaveProperty("userId"); expect(h.row.status).toBe("PENDING_INFO"); });
});

describe("1207 member real ReactDOM supplement and no shipment readiness", () => {
  async function pending() { h.row = { ...fixture("PENDING_INFO"), claimReviewStatus: "pending_info", billingCategory: "pending_review" }; h.rows = [h.row]; await render("member"); }
  it("pending-info quick and status filters are real options and send correct list input", async () => { await pending(); const selects = Array.from(host.querySelectorAll("select")); expect(Array.from(selects[0].options).some(option => option.value === "pending_info")).toBe(true); await change(selects[0], "pending_info"); expect(h.queries.at(-1)).toMatchObject({ quickFilter: "pending_info", page: 1 }); await change(selects[1], "PENDING_INFO"); expect(h.queries.at(-1)).toMatchObject({ status: "PENDING_INFO", page: 1 }); expect(h.queries.at(-1).quickFilter).toBeUndefined(); });
  it.each(["PENDING_INFO", "PENDING_REVIEW"])("%s remains nonselectable even with mistakenly approved/category fields", async status => { h.row = fixture(status); h.rows = [h.row]; await render("member"); expect(host.querySelector('input[type="checkbox"]')).toBeNull(); expect(host.textContent).toContain("不可付款或打包集運"); expect(host.textContent).not.toContain("打包回台灣"); expect(host.textContent).not.toContain("FORBIDDEN_WIZARD"); });
  it("pending-info card exposes supplement entry and link-only member submission goes to submitClaimInfo, not update", async () => { await pending(); await click("補充資訊"); await change(field("補件商品連結"), "https://synthetic.invalid/member-product"); await click("查看送出摘要"); await click("確認送出"); expect(h.claim).toHaveBeenCalledOnce(); expect(h.claim.mock.calls[0][0]).toMatchObject({ packageId: 1207, expectedRevision: 4, requestId: expect.any(String), productUrl: "https://synthetic.invalid/member-product", productImages: [], billingCategory: "general" }); expect(h.claim.mock.calls[0][0]).not.toHaveProperty("status"); expect(h.update).not.toHaveBeenCalled(); expect(h.row.status).toBe("PENDING_REVIEW"); await render("member"); expect(host.textContent).toContain("已送審，等待審核"); expect(host.querySelector('input[type="checkbox"]')).toBeNull(); });
  it("real member upload stays mocked locally, photo-only supplement sends exact uploaded URL", async () => { await pending(); await click("補充資訊"); expect(button("查看送出摘要").disabled).toBe(true); await uploadPhoto(); expect(h.upload).toHaveBeenCalledOnce(); expect(h.upload.mock.calls[0][1]).toMatchObject({ method: "POST", credentials: "include" }); expect(h.upload.mock.calls[0][1].body.get("file").name).toBe("synthetic.jpg"); await click("查看送出摘要"); await click("確認送出"); expect(h.claim.mock.calls[0][0].productImages).toEqual(["https://synthetic.invalid/member-photo.jpg"]); expect(h.update).not.toHaveBeenCalled(); });
  it("unknown member submission cannot resend or launch packing", async () => { h.claim.mockRejectedValue(Error("synthetic unknown")); await pending(); await click("補充資訊"); await change(field("補件商品連結"), "https://synthetic.invalid/member-product"); await click("查看送出摘要"); await click("確認送出"); await render("member"); expect(h.claim).toHaveBeenCalledOnce(); expect(host.textContent).toContain("尚未確認"); expect(Array.from(host.querySelectorAll("button")).some(el => el.textContent?.trim() === "確認送出")).toBe(false); expect(host.querySelector('input[type="checkbox"]')).toBeNull(); expect(h.update).not.toHaveBeenCalled(); });
  it.each(["RECEIVED", "ARRIVED"])("approved %s remains readable and selectable", async status => { h.row = fixture(status); h.rows = [h.row]; await render("member"); expect(field("勾選包裹 SYN-PENDING-INFO-1207")).not.toBeNull(); expect(host.textContent).toContain("已審核通過"); });
  it("late supplement preflight after session change never dispatches to next member", async () => { await pending(); await click("補充資訊"); await change(field("補件商品連結"), "https://synthetic.invalid/member-product"); const late = deferred(); h.get.mockReturnValueOnce(late.promise); await click("查看送出摘要"); await act(async () => resetWebSession(22)); h.user = { id: 22, role: "user" }; await render("member"); late.resolve(fixture("PENDING_INFO")); await drain(); expect(h.claim).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled(); expect(getWebSession().accountId).toBe(22); });
});
