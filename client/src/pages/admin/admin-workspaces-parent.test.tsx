import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, afterEach, afterAll, describe, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { observable } from "@trpc/server/observable";
import { trpc } from "@/lib/trpc";
import { AdminWorkSections, AdminRecordShell, AdminSettingsIndex, AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { AdminContentPreview } from "@/components/admin/AdminContentPreview";
import { ContentEditor } from "./AdminStaticContent";
import AdminEcpaySettings from "./AdminEcpaySettings";
import AdminInvoiceSettings from "./AdminInvoiceSettings";
import { AdminFaqContent } from "./AdminFaq";
import AdminProductLinks from "./AdminProductLinks";
import AdminLogs from "./AdminLogs";
import { CompletionUI } from "@/components/completionUI";
import { MallCampaignEvidence } from "./v394/MallCampaignEvidence";
import { OrderWorkSafetyContext, useOrderWorkSafetyRegistry } from "@/components/admin/workspace-12-order-safety";
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: any) => <>{fallback}</> }));
vi.mock("@/components/admin/UiTextManager", () => ({ UiTextManager: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom");
let dom: any, createRoot: any, root: any, host: HTMLDivElement, client: QueryClient, rpc: any;
let settings: any[], faqs: any[], staticData: any, writes: any[], reads: any[];
let rejectSave: boolean;
const descriptors = new Map<string, PropertyDescriptor | undefined>();
const wait = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 35)); }); };
const buttons = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].filter(node => node.textContent?.trim() === label);
const click = async (label: string) => { const node = buttons(label)[0]; expect(node, label).toBeTruthy(); await act(async () => node.click()); await wait(); };
async function draw(node: React.ReactNode) { await act(async () => root.render(<trpc.Provider client={rpc} queryClient={client}><QueryClientProvider client={client}>{node}</QueryClientProvider></trpc.Provider>)); await wait(); }
async function fill(node: HTMLInputElement | HTMLTextAreaElement, value: string) {
  expect(node).toBeTruthy();
  await act(async () => { const proto = node.tagName === "TEXTAREA" ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value); node.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); await wait();
}
beforeAll(async () => {
  dom = (globalThis as any).__adminParentDom;
  for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Element", "Node", "Event", "MouseEvent", "CustomEvent", "MutationObserver", "getComputedStyle", "FormData", "IS_REACT_ACT_ENVIRONMENT"]) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
  ({ createRoot } = await import("react-dom/client"));
});
beforeEach(() => {
  settings = [{ key: "ecpay_merchant_id", value: "2000132" }, { key: "newebpay_merchant_id", value: "MS1234" }, { key: "amego_mode", value: "production" }];
  faqs = [{ id: 1, question: "如何寄倉", answer: "請填會員編號", order: 1, isActive: true }, { id: 2, question: "如何付款", answer: "選擇付款方式", order: 2, isActive: false }];
  staticData = { key: "about", title: "公司介紹", content: "<p>原內容</p>" }; writes = []; reads = []; rejectSave = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  rpc = trpc.createClient({ links: [() => ({ op }: any) => observable(observer => { Promise.resolve().then(() => {
    reads.push({ path: op.path, input: op.input });
    if (op.type === "mutation") { writes.push({ path: op.path, input: op.input }); if (rejectSave) throw new Error("連線中斷"); return { success: true, state: "CONFIRMED" }; }
    if (op.path === "admin.settings.list") return settings;
    if (op.path === "admin.staticContent.get") return staticData;
    if (op.path === "admin.faqs.list") return faqs;
    if (op.path === "admin.packages.listWithUrl") return { data: [{ id: 3, trackingNumber: "SF1234", productUrl: "https://example.com/item?a=1&b=2", memberNo: "RP1234567" }], total: 1 };
    if (op.path === "admin.activityLogs.list") return { data: [{ id: 4, action: "UPDATE_PACKAGE", targetId: 3, createdAt: "2026-12-16T12:00:00Z", userEmail: "staff@example.com", details: "{\"status\":\"RECEIVED\"}" }], total: 1 };
    throw new Error("Unexpected local DTO: " + op.path);
  }).then(data => { observer.next({ result: { data } }); observer.complete(); }, error => observer.error(error)); return () => undefined; })] });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.spyOn(window, "confirm").mockReturnValue(false);
});
afterEach(async () => { await act(async () => root.unmount()); client.clear(); host.remove(); vi.restoreAllMocks(); await wait(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of descriptors) descriptor ? Object.defineProperty(globalThis, key, descriptor) : Reflect.deleteProperty(globalThis, key); });
describe("管理工作區", () => {
  it("長標題與多層工作導覽不堆疊固定區塊，主操作列保持可見", async () => {
    await draw(<AdminRecordShell title="推廣活動申請" summary="原申請會員與完整申請編號" onBack={() => undefined}><AdminWorkSections sections={[{ id: "evidence", label: "作品證據與當前核對", content: <textarea defaultValue="人工核對" /> }, { id: "history", label: "已發期次與核實紀錄", content: "已發 0/3 期" }]} /><AdminActionBar status="目前選定的申請"><button>核實通過</button></AdminActionBar></AdminRecordShell>);
    expect(host.querySelector("[data-admin-record] > header")!.classList.contains("sticky")).toBe(false);
    expect(host.querySelector("[data-admin-workspace] > nav")!.classList.contains("sticky")).toBe(false);
    expect(host.querySelector(".sticky.bottom-0")).toBeTruthy(); await click("已發期次與核實紀錄"); expect(buttons("已發期次與核實紀錄")[0].getAttribute("aria-pressed")).toBe("true"); expect(writes).toHaveLength(0);
  });
  it("切工作保持輸入元件與草稿，不卸載", async () => {
    await draw(<AdminWorkSections sections={[{ id: "one", label: "資料", content: <input defaultValue="原資料" /> }, { id: "two", label: "紀錄", content: <p>交易紀錄</p> }]} />);
    const input = host.querySelector("input")!; input.value = "草稿"; await click("紀錄"); expect(input.isConnected).toBe(true); expect(input.closest("section")!.hidden).toBe(true); expect(input.closest("section")!.hasAttribute("inert")).toBe(true); await click("資料"); expect(host.querySelector("input")).toBe(input); expect(input.value).toBe("草稿");
  });
  it("由頁面控制選中工作", async () => {
    const selected = vi.fn(); await draw(<AdminWorkSections active="one" onSelect={selected} sections={[{ id: "one", label: "資料", content: "A" }, { id: "two", label: "紀錄", content: "B" }]} />); await click("紀錄"); expect(selected).toHaveBeenCalledWith("two"); expect(buttons("資料")[0].getAttribute("aria-pressed")).toBe("true");
  });
  it("取消切換保留原工作", async () => {
    await draw(<AdminWorkSections beforeSelect={() => false} sections={[{ id: "a", label: "資料", content: "A" }, { id: "b", label: "紀錄", content: "B" }]} />); await click("紀錄"); expect(buttons("資料")[0].getAttribute("aria-pressed")).toBe("true");
  });
  it("未保存返回可取消，純閱讀直接返回", async () => {
    const back = vi.fn(); await draw(<AdminRecordShell title="包裹" dirty onBack={back}>資料</AdminRecordShell>); await click("返回清單"); expect(back).not.toHaveBeenCalled(); expect(window.confirm).toHaveBeenCalled(); await draw(<AdminRecordShell title="包裹" onBack={back}>資料</AdminRecordShell>); await click("返回清單"); expect(back).toHaveBeenCalledOnce();
  });
  it("結果待確認禁止返回並保護瀏覽器關閉", async () => {
    const back = vi.fn(); await draw(<AdminRecordShell title="退款" blocked onBack={back}>原紀錄</AdminRecordShell>); expect(buttons("返回清單")[0].disabled).toBe(true); const event = new dom.window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true); expect(back).not.toHaveBeenCalled();
  });
  it("分類與搜尋只選入口，不保存設定", async () => {
    const select = vi.fn(); await draw(<AdminSettingsIndex onSelect={select} entries={[{ id: "bank", label: "銀行帳號", group: "公司與收款" }, { id: "smtp", label: "郵件服務", group: "郵件與圖片" }]} />); await fill(host.querySelector("input")!, "銀行"); expect(host.textContent).not.toContain("郵件服務"); await act(async () => host.querySelector<HTMLButtonElement>(".grid button")!.click()); expect(select).toHaveBeenCalledWith("bank"); expect(writes).toHaveLength(0);
  });
  it("主要操作持續顯示狀態", async () => { await draw(<AdminActionBar status="結果待確認"><button>核對原結果</button></AdminActionBar>); expect(host.querySelector('[role="status"]')?.textContent).toBe("結果待確認"); });
  it("內容預覽使用隔離框與阻擋外部請求的政策", async () => { await draw(<AdminContentPreview title="條款" content='<script>alert(1)</script><p>條款內容</p>' />); const iframe = host.querySelector("iframe")!; expect(iframe.getAttribute("sandbox")).toBe(""); expect(iframe.srcdoc).toContain("default-src 'none'"); expect(iframe.srcdoc).toContain("條款內容"); });
});
describe("輕量管理頁原功能接線", () => {
  it("內容編輯與預覽切换不遺失輸入，保存原key", async () => {
    await draw(<ContentEditor pageKey="about" label="關於我們" description="公司介紹" />); const input = host.querySelector<HTMLInputElement>("#about-title")!; await fill(input, "新公司介紹"); await click("預覽內容"); expect(host.querySelector("iframe")?.srcdoc).toContain("原內容"); await click("編輯內容"); expect(host.querySelector("#about-title")).toBe(input); expect(input.value).toBe("新公司介紹"); await click("儲存內容"); expect(writes[0]).toEqual({ path: "admin.staticContent.upsert", input: { key: "about", title: "新公司介紹", content: "<p>原內容</p>" } });
  });
  it("內容重新讀取不覆蓋草稿", async () => {
    await draw(<ContentEditor pageKey="about" label="關於我們" description="公司介紹" />); await fill(host.querySelector("input")!, "保留草稿"); staticData = { ...staticData, title: "遠端內容" }; await act(async () => client.invalidateQueries()); await wait(); expect(host.querySelector<HTMLInputElement>("input")!.value).toBe("保留草稿");
  });
  it("內容儲存中斷後只核對，不再次送出", async () => {
    await draw(<ContentEditor pageKey="about" label="關於我們" description="公司介紹" />); rejectSave = true; await click("儲存內容"); expect(buttons("儲存內容")[0].disabled).toBe(true); await click("核對已儲存內容"); expect(writes).toHaveLength(1); expect(host.textContent).toContain("已確認內容儲存完成");
  });
  it("常見問題搜尋是原全量資料，編輯表單不因重讀重建", async () => {
    await draw(<AdminFaqContent />); const search = host.querySelector<HTMLInputElement>('[aria-label="搜尋常見問題"]')!; await fill(search, "寄倉"); expect(host.textContent).not.toContain("如何付款"); await click("編輯"); const input = document.querySelector<HTMLInputElement>('input[name="question"]')!; await fill(input, "保留問題草稿"); await act(async () => client.invalidateQueries()); await wait(); expect(document.querySelector('input[name="question"]')).toBe(input); expect(input.value).toBe("保留問題草稿");
  });
  it("常見問題開關保留原 isActive 的 FormData 語意", async () => {
    await draw(<AdminFaqContent />); await click("編輯"); const switchNode = document.querySelector<HTMLButtonElement>('[role="switch"]')!; await act(async () => switchNode.click()); await act(async () => document.querySelector('form')!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }))); await wait(); expect(writes[0].input.isActive).toBe(false); expect(writes[0].input.id).toBe(1);
  });
  it("刪除仍須確認，取消不送出", async () => { await draw(<AdminFaqContent />); await click("刪除"); expect(window.confirm).toHaveBeenCalled(); expect(writes).toHaveLength(0); });
  it("金流先選工作，切換保留各自輸入，原writer只保存該組", async () => {
    await draw(<AdminEcpaySettings />); const input = [...host.querySelectorAll<HTMLInputElement>('input')].find(node => node.value === "2000132")!; await fill(input, "3000132"); await click("藍新設定"); await click("綠界設定"); expect(input.value).toBe("3000132"); await click("儲存綠界設定"); expect(writes).toHaveLength(1); expect(writes[0].input).toEqual({ key: "ecpay_merchant_id", value: "3000132", category: "payment", group: "ecpay" });
  });
  it("金流重讀保留草稿，環境使用具名選擇", async () => {
    await draw(<AdminEcpaySettings />); const input = [...host.querySelectorAll<HTMLInputElement>('input')].find(node => node.value === "2000132")!; await fill(input, "草稿商店"); settings = [{ key: "ecpay_merchant_id", value: "遠端商店" }]; await act(async () => client.invalidateQueries()); await wait(); expect(input.value).toBe("草稿商店"); expect(host.querySelector('[aria-label="綠界環境模式"]')).toBeTruthy();
  });
  it("發票設定保存範圍仍為全部，不因工作切换拆writer", async () => {
    await draw(<AdminInvoiceSettings />); expect(host.querySelector('[aria-label="發票環境模式"]')).toBeTruthy(); await click("儲存所有設定"); expect(writes.map(item => item.input.key)).toEqual(["amego_mode", "invoice_default_carrier_type", "invoice_default_tax_type"]); expect(host.textContent).toContain("發票設定已儲存");
  });
  it("商品連結保持完整地址與具名複製", async () => { await draw(<AdminProductLinks />); expect(host.textContent).toContain("https://example.com/item?a=1&b=2"); expect(buttons("複製商品連結")).toHaveLength(1); expect(host.querySelector('a[target="_blank"]')?.getAttribute("rel")).toBe("noopener noreferrer"); });
  it("日誌保持原欄位，完整JSON另展開，沒有writer", async () => { await draw(<AdminLogs />); await click("查看紀錄"); expect(document.body.textContent).toContain("staff@example.com"); expect(document.body.textContent).toContain("查看完整原始紀錄"); expect(writes).toHaveLength(0); });
});

function CampaignSafetyHost({ back }: { back: () => void }) {
  const safety = useOrderWorkSafetyRegistry();
  return <OrderWorkSafetyContext.Provider value={safety}><AdminRecordShell title="商城原事件" onBack={back} dirty={safety.dirty} blocked={safety.blocked}><MallCampaignEvidence order={{ id: 3, revision: 7 } as any} refresh={async () => undefined} /></AdminRecordShell></OrderWorkSafetyContext.Provider>;
}
describe("跨單元原操作安全回報", () => {
  it("收貨確認回報草稿與UNKNOWN，原確認不重送", async () => {
    const safety = vi.fn(), confirm = vi.fn().mockRejectedValue(new Error("連線中斷"));
    await draw(<CompletionUI shipmentId={3} shipmentNo="LHQA3" status="DELIVERED" staff completion={{ revision: 1, canComplete: true, deliveredAt: "2026-12-16T00:00:00Z", completedAt: null } as any} confirm={confirm} refresh={async () => undefined} onSafetyChange={safety} />);
    expect(safety).toHaveBeenLastCalledWith({ dirty: false, blocked: false });
    await click("工作人員確認收貨完成"); expect(safety).toHaveBeenLastCalledWith({ dirty: true, blocked: false });
    const send = [...document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "確認收貨並結案")!;
    await act(async () => send.click()); await wait(); expect(confirm).toHaveBeenCalledOnce(); expect(safety).toHaveBeenLastCalledWith({ dirty: false, blocked: true }); expect(buttons("工作人員確認收貨完成")[0].disabled).toBe(true);
  });
  it("商城事件草稿離開可取消，已確認後不再猜測dirty", async () => {
    const back = vi.fn(); await draw(<CampaignSafetyHost back={back} />); await fill(host.querySelectorAll<HTMLInputElement>("input")[0], "原證據-3"); await click("返回清單"); expect(back).not.toHaveBeenCalled();
    await fill(host.querySelectorAll<HTMLInputElement>("input")[1], "2026-12-16T12:00"); await fill(host.querySelectorAll<HTMLInputElement>("input")[2], "核對海外原證據"); await click("確認原事件"); expect(writes).toHaveLength(1); expect(writes[0].input.expectedOrderRevision).toBe(7); await click("返回清單"); expect(back).toHaveBeenCalledOnce();
  });
  it("商城事件未知保原操作鍵，整頁禁止返回與重送", async () => {
    const back = vi.fn(); await draw(<CampaignSafetyHost back={back} />); await fill(host.querySelectorAll<HTMLInputElement>("input")[0], "原證據-3"); await fill(host.querySelectorAll<HTMLInputElement>("input")[1], "2026-12-16T12:00"); await fill(host.querySelectorAll<HTMLInputElement>("input")[2], "核對海外原證據"); rejectSave = true; await click("確認原事件"); expect(writes).toHaveLength(1); expect(buttons("返回清單")[0].disabled).toBe(true); expect(buttons("確認原事件")).toHaveLength(0); expect(buttons("核對原事件結果")).toHaveLength(1); expect(back).not.toHaveBeenCalled();
  });
});
