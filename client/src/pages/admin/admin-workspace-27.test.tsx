import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";

const io = vi.hoisted(() => ({
  record: {} as any,
  users: undefined as any,
  linkedError: null as any,
  linkedFetching: false,
  listInputs: [] as any[],
  send: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  original: vi.fn(),
  invalidate: vi.fn(),
  sendOutcome: "success",
  sending: false,
  createPending: false,
  createOptions: {} as any,
  sendOptions: {} as any,
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      admin: {
        lineBroadcast: {
          list: { invalidate: io.invalidate },
          getById: { invalidate: io.invalidate },
        },
      },
    }),
    admin: {
      lineBroadcast: {
        list: {
          useQuery: (input: any) => {
            io.listInputs.push(input);
            return {
              data: {
                data:
                  !input.status || input.status === io.record.status
                    ? [io.record]
                    : [],
                total: 41,
              },
              isLoading: false,
              error: null,
              refetch: vi.fn(),
            };
          },
        },
        linkedUsers: {
          useQuery: () => ({
            data: io.users,
            error: io.linkedError,
            isFetching: io.linkedFetching,
            refetch: vi.fn(),
          }),
        },
        getById: {
          useQuery: ({ id }: any) => ({
            data: { ...io.record, id },
            isLoading: false,
            error: null,
            isFetching: false,
            refetch: async () => {
              io.original({ id });
              return { data: { ...io.record, id }, error: null };
            },
          }),
        },
        create: {
          useMutation: (options: any) => {
            io.createOptions = options;
            return {
              isPending: io.createPending,
              mutate: (payload: any) => {
                io.create(payload);
                if (!io.createPending) options.onSuccess({ id: 271 }, payload);
              },
            };
          },
        },
        send: {
          useMutation: (options: any) => {
            io.sendOptions = options;
            return {
              isPending: io.sending,
              mutate: (payload: any) => {
                io.send(payload);
                if (io.sendOutcome === "success")
                  options.onSuccess({ sentCount: 0, failedCount: 2 }, payload);
                else if (io.sendOutcome === "unknown")
                  options.onError(new Error("合成連線結果不明"), payload);
              },
            };
          },
        },
        delete: {
          useMutation: () => ({ isPending: false, mutate: io.remove }),
        },
      },
    },
  },
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: any) => children,
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: 27 },
    sessionScope: { accountId: 27, epoch: 1 },
  }),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: any) => fallback,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, variant, size, ...rest }: any) => (
    <button {...rest}>{children}</button>
  ),
}));
vi.mock("@/components/ui/card", () => ({
  Card: ({ children }: any) => <div>{children}</div>,
  CardContent: ({ children }: any) => <div>{children}</div>,
  CardHeader: ({ children }: any) => <header>{children}</header>,
  CardTitle: ({ children }: any) => <h3>{children}</h3>,
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange, disabled }: any) => (
    <select
      aria-label="測試對象選擇"
      value={value}
      disabled={disabled}
      onChange={e => onValueChange(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => children,
  SelectItem: ({ value, children }: any) => (
    <option value={value}>{children}</option>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: any) => <div role="dialog">{children}</div>,
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <header>{children}</header>,
  DialogTitle: ({ children }: any) => <h3>{children}</h3>,
  DialogFooter: ({ children }: any) => <footer>{children}</footer>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  useDialogComposition: () => ({
    justEndedComposing: () => false,
    setComposing() {},
    markCompositionEnd() {},
  }),
}));
vi.mock("@/components/StatusBadge", () => ({
  PaginationBar: ({ page, onPageChange }: any) => (
    <div>
      第 {page} 頁<button onClick={() => onPageChange(page + 1)}>下一頁</button>
    </div>
  ),
}));
import { LineBroadcastContent } from "./AdminLineBroadcast";
import {
  encodeLinePending,
  estimateLineRecipients,
  LEGACY_LINE_LEVELS,
  linePendingStorageKey,
  linePreviewImage,
  lineTargetLabel,
  originalLineResult,
  readLinePending,
} from "@/components/admin/workspace-27-line";
import { resetWebSession } from "@/lib/v402W0/session";

// Inert host for the installed ReactDOM reconciler: no browser, network, database or test dependency.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(
    public nodeType: number,
    public nodeName: string,
    public nodeValue: string | null = null
  ) {
    super();
  }
  appendChild(node: HostNode) {
    node.parentNode?.removeChild(node);
    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }
  insertBefore(node: HostNode, before: HostNode | null) {
    if (!before) return this.appendChild(node);
    node.parentNode?.removeChild(node);
    this.childNodes.splice(this.childNodes.indexOf(before), 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: HostNode) {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    return node;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): HostNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): HostNode | null {
    return (
      this.parentNode?.childNodes[
        this.parentNode.childNodes.indexOf(this) + 1
      ] ?? null
    );
  }
  get textContent(): string {
    return this.nodeType === 3
      ? (this.nodeValue ?? "")
      : this.childNodes.map(n => n.textContent).join("");
  }
  set textContent(value: string) {
    this.childNodes = [];
    if (value) {
      const n = new HostNode(3, "#text", value);
      n.ownerDocument = this.ownerDocument;
      this.appendChild(n);
    }
  }
  contains(node: HostNode): boolean {
    return this === node || this.childNodes.some(n => n.contains(node));
  }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  value = "";
  checked = false;
  disabled = false;
  multiple = false;
  type = "";
  selected = false;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) {
    super(1, tagName.toUpperCase());
    this.tagName = tagName.toUpperCase();
  }
  setAttribute(key: string, value: string) {
    this.attributes.set(key, String(value));
  }
  getAttribute(key: string) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key: string) {
    this.attributes.delete(key);
  }
  get options() {
    return this.childNodes.filter(
      n => n instanceof HostElement && n.tagName === "OPTION"
    );
  }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement;
  body: HostElement;
  activeElement: HostElement;
  defaultView: unknown;
  constructor() {
    super(9, "#document");
    this.ownerDocument = this;
    this.documentElement = this.createElement("html");
    this.body = this.createElement("body");
    this.activeElement = this.body;
  }
  createElement(name: string) {
    const n = new HostElement(name);
    n.ownerDocument = this;
    return n;
  }
  createElementNS(_ns: string, name: string) {
    return this.createElement(name);
  }
  createTextNode(value: string) {
    const n = new HostNode(3, "#text", value);
    n.ownerDocument = this;
    return n;
  }
}
let root: Root;
let container: HostElement;
let confirm: ReturnType<typeof vi.fn>;
let storage: Map<string, string>;
function nodes(parent: HostNode = container): HostElement[] {
  return parent.childNodes.flatMap(n => [
    ...(n instanceof HostElement ? [n] : []),
    ...nodes(n),
  ]);
}
function props(el: HostElement): any {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw new Error("NOT_REACT_HOST");
  return (el as any)[key];
}
function visible(el: HostElement): boolean {
  return (
    !el.attributes.has("hidden") &&
    !el.attributes.has("inert") &&
    (!(el.parentNode instanceof HostElement) || visible(el.parentNode))
  );
}
function text(node: HostNode = container): string {
  if (node instanceof HostElement && !visible(node)) return "";
  return node.nodeType === 3
    ? node.textContent
    : node.childNodes.length
      ? node.childNodes.map(n => text(n)).join("") + " "
      : node.textContent;
}
function button(label: string) {
  const node = nodes().find(
    n => n.tagName === "BUTTON" && visible(n) && n.textContent === label
  );
  if (!node) throw new Error(`NO_BUTTON:${label}`);
  return node;
}
async function click(label: string) {
  const el = button(label);
  expect(props(el).disabled || el.disabled).not.toBe(true);
  await act(async () => {
    await props(el).onClick();
  });
}
async function field(label: string, value: string) {
  const el = nodes().find(
    n => n.getAttribute("aria-label") === label && visible(n)
  )!;
  if (!el) throw new Error(`NO_FIELD:${label}`);
  await act(async () => {
    props(el).onChange({ target: { value } });
  });
}
async function mount() {
  await act(async () => {
    root.render(<LineBroadcastContent accountId={27} />);
  });
}
async function openConfirm() {
  await click("核對發送");
}
async function draftForm() {
  await click("新增推播草稿");
  await click("下一步：內容與預覽");
  await field("推播標題", "合成推播標題");
  await field("推播訊息內容", "合成訊息\n第二行");
}

beforeEach(async () => {
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => {
    throw new Error("NETWORK_FORBIDDEN");
  });
  vi.spyOn(http, "request").mockImplementation(() => {
    throw new Error("HTTP_FORBIDDEN");
  });
  vi.spyOn(https, "request").mockImplementation(() => {
    throw new Error("HTTPS_FORBIDDEN");
  });
  vi.stubGlobal("fetch", () => {
    throw new Error("FETCH_FORBIDDEN");
  });
  io.record = {
    id: 27,
    title: "合成原推播",
    message: "原訊息",
    imageUrl: null,
    status: "draft",
    targetType: "all",
    targetFilter: null,
    sentCount: 0,
    failedCount: 0,
  };
  io.users = [
    { id: 1, level: "NORMAL", lineUserId: "synthetic-line-1" },
    { id: 2, level: "VIP", lineUserId: "synthetic-line-2" },
  ];
  io.linkedError = null;
  io.linkedFetching = false;
  io.sendOutcome = "success";
  io.sending = false;
  io.createPending = false;
  io.listInputs = [];
  for (const fn of [io.send, io.create, io.remove, io.original, io.invalidate])
    fn.mockReset();
  await resetWebSession(27);
  storage = new Map();
  confirm = vi.fn(() => true);
  const document = new HostDocument();
  const window = {
    document,
    Node: HostNode,
    Element: HostElement,
    HTMLElement: HostElement,
    HTMLIFrameElement: class extends HostElement {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({}),
    confirm,
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  };
  document.defaultView = window;
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("HTMLElement", HostElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("單元27：LINE人數與原結果純函式", () => {
  it("未知資料、查詢失敗與缺指定名單不當0或全部會員；真0保留", () => {
    expect(estimateLineRecipients({ targetType: "all" }, undefined)).toBeNull();
    expect(
      estimateLineRecipients({ targetType: "all" }, io.users, true)
    ).toBeNull();
    expect(
      estimateLineRecipients({ targetType: "level" }, io.users)
    ).toBeNull();
    expect(
      estimateLineRecipients({ targetType: "specific" }, io.users)
    ).toBeNull();
    expect(
      estimateLineRecipients({ targetType: "other" }, io.users)
    ).toBeNull();
    expect(estimateLineRecipients({ targetType: "all" }, [])).toBe(0);
    expect(
      estimateLineRecipients(
        { targetType: "level", targetFilter: { level: "SVIP" } },
        io.users
      )
    ).toBe(0);
  });
  it("沿原NORMAL/VIP/SVIP及指定會員ID查詢，排除無LINE身份，預覽拒絕非http網址", () => {
    expect(LEGACY_LINE_LEVELS).toEqual(["NORMAL", "VIP", "SVIP"]);
    expect(
      estimateLineRecipients(
        { targetType: "specific", targetFilter: { userIds: "2,99" } },
        io.users
      )
    ).toBe(1);
    expect(
      estimateLineRecipients(
        { targetType: "specific", targetFilter: { userIds: [2] } },
        io.users
      )
    ).toBe(1);
    expect(
      estimateLineRecipients(
        { targetType: "level", targetFilter: { level: "VIP" } },
        io.users
      )
    ).toBe(1);
    expect(
      estimateLineRecipients({ targetType: "all" }, [
        { id: 3, lineUserId: null },
      ])
    ).toBe(0);
    expect(lineTargetLabel({ targetType: "specific" })).toContain("指定會員");
    expect(linePreviewImage("javascript:alert(1)")).toBeUndefined();
    expect(linePreviewImage("https://example.invalid/image.png")).toBe(
      "https://example.invalid/image.png"
    );
    expect(originalLineResult({ status: "sending", sentCount: 0 })).toBeNull();
    expect(
      originalLineResult({ status: "sent", sentCount: 0, failedCount: 2 })
    ).toMatchObject({ state: "sent", sentCount: 0, failedCount: 2 });
  });
  it("持續索引僅保存推播ID且以帳號隔離，畸形資料不當新發送", () => {
    expect(readLinePending('[27,-1,"29",0,1.5]')).toEqual({ 27: true });
    expect(readLinePending("invalid")).toEqual({});
    expect(encodeLinePending({ 27: true })).toBe("[27]");
    expect(linePendingStorageKey(27)).not.toBe(linePendingStorageKey(28));
  });
});

describe("單元27：真ReactDOM整頁工作流程（原API全部合成）", () => {
  it("草稿與歷史使用原狀態分頁；選工作不mutation，返回保留原頁次與掛載", async () => {
    await mount();
    expect(io.listInputs).toContainEqual({
      page: 1,
      limit: 20,
      status: "draft",
    });
    await click("下一頁");
    const list = nodes().find(
      n => n.getAttribute("aria-label") === "推播草稿與紀錄清單"
    )!;
    await click("查看推播");
    expect(list.attributes.has("hidden")).toBe(true);
    expect(list.attributes.has("inert")).toBe(true);
    await click("2 內容與預覽");
    await click("4 發送結果");
    await click("返回推播清單");
    expect(
      nodes().find(n => n.getAttribute("aria-label") === "推播草稿與紀錄清單")
    ).toBe(list);
    expect(text()).toContain("第 2 頁");
    await click("發送紀錄");
    expect(io.listInputs).toContainEqual({
      page: 1,
      limit: 20,
      status: "sent",
    });
    await field("紀錄狀態", "sending");
    expect(io.listInputs).toContainEqual({
      page: 1,
      limit: 20,
      status: "sending",
    });
    expect(io.send).not.toHaveBeenCalled();
    expect(io.create).not.toHaveBeenCalled();
    expect(io.remove).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("建立表單整頁切換保留原輸入節點；只有保存草稿才呼叫原create payload", async () => {
    await mount();
    await draftForm();
    const input = nodes().find(
      n => n.getAttribute("aria-label") === "推播標題"
    )!;
    await click("1 對象");
    expect(visible(input)).toBe(false);
    await click("2 內容與預覽");
    expect(nodes().find(n => n.getAttribute("aria-label") === "推播標題")).toBe(
      input
    );
    expect(input.value).toBe("合成推播標題");
    await click("下一步：人數確認");
    expect(io.create).not.toHaveBeenCalled();
    expect(text()).toContain("2 人");
    await click("保存草稿（不發送）");
    expect(io.create).toHaveBeenCalledOnce();
    expect(io.create).toHaveBeenCalledWith({
      title: "合成推播標題",
      message: "合成訊息\n第二行",
      imageUrl: undefined,
      targetType: "all",
      targetFilter: undefined,
    });
    expect(text()).toContain("已保存草稿 #271，尚未發送");
    expect(io.send).not.toHaveBeenCalled();
    expect(nodes().some(n => n.getAttribute("role") === "dialog")).toBe(false);
    await click("返回推播清單");
    expect(confirm).not.toHaveBeenCalled();
  });
  it("dirty返回才確認且可拒絕；切內容不確認也不清草稿", async () => {
    await mount();
    await draftForm();
    confirm.mockReturnValue(false);
    await click("返回推播清單");
    expect(confirm).toHaveBeenCalledOnce();
    expect(text()).toContain("新增 LINE 推播草稿");
    await click("1 對象");
    await click("2 內容與預覽");
    expect(confirm).toHaveBeenCalledOnce();
    expect(
      nodes().find(n => n.getAttribute("aria-label") === "推播標題")!.value
    ).toBe("合成推播標題");
    expect(io.send).not.toHaveBeenCalled();
  });
  it("人數未讀或錯誤顯示待確認並阻擋發送，不顯0人", async () => {
    io.users = undefined;
    await mount();
    await openConfirm();
    expect(text()).toContain("預計發送人數：待確認");
    expect(props(button("核對完成，確認發送")).disabled).toBe(true);
    expect(text()).not.toContain("預計發送人數：0 人");
    io.users = [];
    io.linkedError = new Error("讀取失敗");
    await mount();
    expect(props(button("核對完成，確認發送")).disabled).toBe(true);
    expect(io.send).not.toHaveBeenCalled();
  });
  it("只有二次具名确认才發送，payload仍只有id；成功0與失敗數持續可見且不重送", async () => {
    await mount();
    await openConfirm();
    await click("核對完成，確認發送");
    expect(io.send).not.toHaveBeenCalled();
    await click("確認發送（2 人）");
    expect(io.send).toHaveBeenCalledOnce();
    expect(io.send).toHaveBeenCalledWith({ id: 27 });
    expect(text()).toContain("已完成發送：成功 0，失敗 2");
    await click("3 人數確認");
    expect(props(button("核對完成，確認發送")).disabled).toBe(true);
    await click("返回推播清單");
    await openConfirm();
    expect(props(button("核對完成，確認發送")).disabled).toBe(true);
    expect(io.send).toHaveBeenCalledOnce();
    expect(nodes().some(n => n.getAttribute("role") === "dialog")).toBe(false);
  });
  it("外部結果未知保持ID鎖與持續結果；只查原紀錄，draft不解鎖，sent才解除", async () => {
    io.sendOutcome = "unknown";
    await mount();
    await openConfirm();
    await click("核對完成，確認發送");
    await click("確認發送（2 人）");
    expect(storage.get(linePendingStorageKey(27))).toBe("[27]");
    expect(text()).toContain("結果待確認");
    expect(props(button("返回推播清單")).disabled).toBe(true);
    await click("3 人數確認");
    expect(props(button("核對完成，確認發送")).disabled).toBe(true);
    await click("查詢原推播紀錄（不重送）");
    expect(io.original).toHaveBeenCalledOnce();
    expect(io.original).toHaveBeenCalledWith({ id: 27 });
    expect(storage.get(linePendingStorageKey(27))).toBe("[27]");
    expect(io.send).toHaveBeenCalledOnce();
    io.record.status = "sent";
    io.record.sentCount = 0;
    io.record.failedCount = 2;
    await click("查詢原推播紀錄（不重送）");
    expect(storage.get(linePendingStorageKey(27))).toBe("[]");
    expect(text()).toContain("已完成發送：成功 0，失敗 2");
    await click("返回推播清單");
    expect(io.send).toHaveBeenCalledOnce();
    expect(io.remove).not.toHaveBeenCalled();
  });
  it("重新掛載仍保留未知鎖；不同帳號索引不讀取，選頁不發送", async () => {
    storage.set(linePendingStorageKey(27), "[27]");
    storage.set(linePendingStorageKey(28), "[28]");
    await mount();
    expect(text()).toContain("核對原推播 #27");
    expect(text()).not.toContain("核對原推播 #28");
    expect(props(button("核對發送")).disabled).toBe(true);
    await click("核對原推播 #27");
    expect(text()).toContain("結果待確認");
    await click("1 對象");
    await click("2 內容與預覽");
    expect(io.send).not.toHaveBeenCalled();
  });
  it("確認發送同一回呼連按只送一次，送出中不能離開或開另一個待確認作業", async () => {
    io.sendOutcome = "pending";
    await mount();
    await openConfirm();
    await click("核對完成，確認發送");
    const send = props(button("確認發送（2 人）")).onClick;
    await act(async () => {
      send();
      send();
    });
    expect(io.send).toHaveBeenCalledOnce();
    expect(storage.get(linePendingStorageKey(27))).toBe("[27]");
    io.sending = true;
    await mount();
    expect(props(button("返回推播清單")).disabled).toBe(true);
    expect(props(button("核對原推播 #27")).disabled).toBe(true);
    expect(text()).toContain("發送中，請勿離開或重送");
    expect(io.create).not.toHaveBeenCalled();
    expect(io.remove).not.toHaveBeenCalled();
  });
  it("保存原ID索引失敗時不呼叫外部發送，也不偽造已發送結果", async () => {
    (window.sessionStorage as any).setItem = () => {
      throw new Error("合成保存失敗");
    };
    await mount();
    await openConfirm();
    await click("核對完成，確認發送");
    await click("確認發送（2 人）");
    expect(io.send).not.toHaveBeenCalled();
    expect(text()).not.toContain("已完成發送");
    expect(props(button("返回推播清單")).disabled).toBe(false);
  });
  it("session變更後遲到的發送回覆不更新私有結果或清除原帳號核對索引", async () => {
    io.sendOutcome = "pending";
    await mount();
    await openConfirm();
    await click("核對完成，確認發送");
    await click("確認發送（2 人）");
    await act(async () => {
      await resetWebSession(28);
      io.sendOptions.onSuccess({ sentCount: 2, failedCount: 0 }, { id: 27 });
    });
    expect(storage.get(linePendingStorageKey(27))).toBe("[27]");
    expect(text()).not.toContain("已完成發送");
    expect(io.send).toHaveBeenCalledOnce();
  });
  it("指定會員歷史保持原標籤與名單，不新增對象輸入或轉全部會員", async () => {
    io.record.status = "sent";
    io.record.targetType = "specific";
    io.record.targetFilter = { userIds: "2" };
    await mount();
    await click("發送紀錄");
    await click("查看推播");
    await click("1 對象");
    expect(text()).toContain("指定會員（原紀錄）");
    expect(text()).toContain("1 人");
    expect(text()).not.toContain("全部已綁定 LINE 會員");
    expect(
      nodes().some(n => ["INPUT", "SELECT"].includes(n.tagName) && visible(n))
    ).toBe(false);
    await click("3 人數確認");
    expect(text()).toContain("不可重新發送");
    expect(io.send).not.toHaveBeenCalled();
  });
  it("保存中鎖返回與主要保存動作，連按不建立第二筆", async () => {
    await mount();
    await draftForm();
    await click("下一步：人數確認");
    const save = props(button("保存草稿（不發送）")).onClick;
    io.createPending = true;
    await act(async () => {
      save();
      save();
    });
    await mount();
    expect(props(button("保存草稿（不發送）")).disabled).toBe(true);
    expect(props(button("返回推播清單")).disabled).toBe(true);
    expect(io.create).toHaveBeenCalledOnce();
    expect(io.send).not.toHaveBeenCalled();
  });
});
