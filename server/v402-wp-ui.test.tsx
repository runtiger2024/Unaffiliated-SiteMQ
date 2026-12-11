vi.mock('../client/src/components/ui/alert-dialog',()=>({AlertDialog:({open,children}:any)=>open?<div role="alertdialog">{children}</div>:null,AlertDialogContent:'div',AlertDialogHeader:'header',AlertDialogTitle:'h2',AlertDialogDescription:'p',AlertDialogFooter:'footer',AlertDialogAction:'button'}));
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createW0Fixture } from "/home/ubuntu/reports/v402/tests/W0/source-fixture";
const h = vi.hoisted(() => ({
  fixture: null as any,
  user: { id: 11 } as any,
  scope: null as any,
  row: null as any,
  list: null as any,
  listError: false,
  listFetching: false,
  queries: [] as any[],
  get: vi.fn(),
  lookup: vi.fn(),
  claim: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  invalidate: vi.fn(),
  refetch: vi.fn(),
  save: vi.fn(),
  load: vi.fn(),
  remove: vi.fn(),
  notices: vi.fn(),
  claimSearch: [] as any[],
}));
vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  useState: (v: unknown) => h.fixture.useState(v),
  useRef: (v: unknown) => h.fixture.useRef(v),
  useEffect: (effect: any, deps: any) => h.fixture.useEffect(effect, deps),
  useSyncExternalStore: (_s: any, get: any) => get(),
  useMemo: (fn: any) => fn(),
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.user, sessionScope: h.scope, loading: false }),
}));
vi.mock("../client/src/lib/packageSupplementDraft", () => ({
  supplementDrafts: {
    load: (...args: any[]) => h.load(...args),
    save: (...args: any[]) => h.save(...args),
    remove: (...args: any[]) => h.remove(...args),
  },
}));
vi.mock("../client/src/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      packages: {
        getById: { fetch: (...a: any[]) => h.get(...a) },
        list: { invalidate: (...a: any[]) => h.invalidate(...a) },
      },
      operationResults: { get: { fetch: (...a: any[]) => h.lookup(...a) } },
    }),
    packages: {
      list: {
        useQuery: (input: any, options: any) => {
          h.queries.push({ input, options });
          return {
            data: h.list,
            isLoading: false,
            isError: h.listError,
            error: h.listError
              ? { data: { code: "INTERNAL_SERVER_ERROR" } }
              : null,
            isFetching: h.listFetching,
            dataUpdatedAt: h.list ? 1794931200000 : 0,
            refetch: h.refetch,
          };
        },
      },
      getById: {
        useQuery: () => ({
          data: h.row,
          isFetching: false,
          isError: false,
          refetch: h.refetch,
        }),
      },
      submitClaimInfo: {
        useMutation: () => ({
          mutateAsync: (...a: any[]) => h.claim(...a),
          isPending: false,
        }),
      },
      update: {
        useMutation: () => ({
          mutateAsync: (...a: any[]) => h.update(...a),
          isPending: false,
        }),
      },
      create: {
        useMutation: () => ({
          mutateAsync: (...a: any[]) => h.create(...a),
          isPending: false,
        }),
      },
      delete: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      searchUnclaimed: {
        useQuery: () => ({
          data: h.claimSearch,
          isLoading: false,
          refetch: h.refetch,
        }),
      },
      claim: {
        useMutation: () => ({
          mutateAsync: (...a: any[]) => h.claim(...a),
          isPending: false,
        }),
      },
    },
    public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } },
    warehouses: {
      list: {
        useQuery: () => ({
          data: [{ id: 1, isDefault: true, name: "測試倉" }],
          isError: false,
          isLoading: false,
          refetch: h.refetch,
        }),
      },
    },
    auth: { me: { useQuery: () => ({ data: h.user }) } },
  },
}));
vi.mock("../client/src/components/ui/button", () => ({
  Button: (props: any) => (
    <button {...props} disabled={props.disabled || props.busy} />
  ),
}));
vi.mock("../client/src/components/ui/input", () => ({ Input: "input" }));
vi.mock("../client/src/components/ui/textarea", () => ({
  Textarea: "textarea",
}));
vi.mock("../client/src/components/ui/label", () => ({ Label: "label" }));
vi.mock("../client/src/components/ui/card", () => ({
  Card: "article",
  CardContent: "div",
}));
vi.mock("../client/src/components/ui/dialog", () => ({
  Dialog: ({ open, children, ...props }: any) =>
    open ? <section {...props}>{children}</section> : null,
  DialogContent: "div",
  DialogHeader: "header",
  DialogTitle: "h2",
  DialogFooter: "footer",
  DialogDescription: "p",
  DialogTrigger: "span",
  DialogClose: "span",
}));
vi.mock("../client/src/components/ui/checkbox", () => ({
  Checkbox: "checkbox",
}));
vi.mock("../client/src/components/ui/select", () => ({
  Select: "select",
  SelectContent: "div",
  SelectItem: "option",
  SelectTrigger: "span",
  SelectValue: "span",
}));
vi.mock("../client/src/components/PackagePhoto", () => ({
  PackagePhoto: () => null,
  PackagePhotoGroups: () => null,
}));
vi.mock("../client/src/components/ImageUpload", () => ({
  ImageUpload: "image-upload",
}));
vi.mock("../client/src/components/WarehousePicker", () => ({
  WarehousePicker: () => null,
}));
vi.mock("../client/src/components/PrealertSteps", () => ({
  PrealertSteps: () => null,
}));
vi.mock("../client/src/components/MeasurementGuide", () => ({
  MeasurementGuide: () => null,
}));
vi.mock("../client/src/components/UserDashboardLayout", () => ({
  default: ({ children }: any) => children,
}));
vi.mock("../client/src/pages/dashboard/Shipments", () => ({
  CreateShipmentWizard: () => null,
}));
vi.mock("../client/src/components/StatusBadge", () => ({
  StatusBadge: () => null,
  PaginationBar: ({ page, onPageChange }: any) => (
    <nav>
      <button onClick={() => onPageChange(page + 1)}>下一頁</button>
    </nav>
  ),
}));
vi.mock("../client/src/contexts/LanguageContext", () => ({
  useLanguage: () => ({ t: (s: string) => s }),
}));
vi.mock("../client/src/hooks/useBillingCategoryLabel", () => ({
  useBillingCategoryLabel: () => (s: string) => s,
}));
vi.mock("wouter", () => ({ useSearch: () => "" }));
vi.mock("sonner", () => ({
  toast: {
    error: (...a: any[]) => h.notices(...a),
    success: vi.fn(),
    info: vi.fn(),
  },
}));
import {
  TrackingNumberCopy,
  copyableTrackingNumber,
} from "../client/src/components/TrackingNumberCopy";
import { SupplementEditor } from "../client/src/components/v402WP/SupplementDialog";
import Packages, {
  PackagesContent,
  ClaimPackageDialog,
} from "../client/src/pages/dashboard/Packages";
import { BatchPrealertForm } from "../client/src/components/BatchPrealertForm";
import {
  getWebSession,
  resetWebSession,
} from "../client/src/lib/v402W0/session";
const render = (element: any) => h.fixture.render(element);
const content = (node: any): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(content).join("")
      : node?.props
        ? content(node.props.children)
        : "";
const text = (tree: any[]) => tree.map(content).join("\n");
const button = (tree: any[], label: string) => {
  const node = tree.find(
    (n: any) =>
      n.type === "button" &&
      (content(n) === label || n.props["aria-label"] === label)
  );
  if (!node) throw new Error(`Missing button: ${label}`);
  return node.props;
};
const field = (tree: any[], label: string) =>
  tree.find((n: any) => n.props["aria-label"] === label)?.props;
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const drain = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
const row = (patch: any = {}) => ({
  id: 71,
  userId: 11,
  status: "PENDING_INFO",
  shipmentId: null,
  sourceOrderId: null,
  sourceOrderItemId: null,
  trackingNumber: "001Ab-789",
  productName: "測試桌",
  quantity: 2,
  productUrl: "https://example.invalid/product",
  productImages: [],
  updatedAt: "2026-11-17T12:00:00Z",
  createdAt: "2026-11-17T10:00:00Z",
  claimInfoRevision: 3,
  claimReviewStatus: "pending_info",
  ...patch,
});
beforeEach(async () => {
  vi.useRealTimers();
  h.fixture = createW0Fixture();
  h.user = { id: 11 };
  await resetWebSession(11);
  h.scope = getWebSession();
  h.row = row();
  h.list = { data: [h.row], total: 61, page: 1, limit: 20, hasMore: true };
  h.listError = false;
  h.listFetching = false;
  h.queries = [];
  h.claimSearch = [];
  h.get = vi.fn(async () => h.row);
  h.claim = vi
    .fn()
    .mockResolvedValue({
      success: true,
      revision: 4,
      submittedAt: "2026-11-17T12:10:00Z",
    });
  h.update = vi.fn().mockResolvedValue({ success: true });
  h.create = vi.fn().mockResolvedValue({ id: 81 });
  h.lookup = vi.fn().mockResolvedValue({ state: "unconfirmed" });
  h.invalidate = vi.fn().mockResolvedValue(undefined);
  h.refetch = vi.fn().mockResolvedValue({ data: h.row });
  h.load = vi.fn().mockResolvedValue(null);
  h.save = vi.fn().mockResolvedValue(true);
  h.remove = vi.fn().mockResolvedValue(undefined);
  h.notices = vi.fn();
  vi.stubGlobal("window", {
    location: { href: "https://example.invalid/dashboard/packages" },
    history: { replaceState: vi.fn() },
    addEventListener() {},
    removeEventListener() {},
  });
  const values = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    setItem: (k: string, v: string) => values.set(k, v),
    getItem: (k: string) => values.get(k) ?? null,
    removeItem: (k: string) => values.delete(k),
  });
});
async function editor() {
  const props = { packageId: 71, onClose: vi.fn() };
  render(<SupplementEditor {...props} />);
  await drain();
  const get = () => render(<SupplementEditor {...props} />);
  get();
  await drain();
  return { props, get };
}
async function summary() {
  const e = await editor();
  await button(e.get(), "查看送出摘要").onClick();
  await drain();
  return e;
}
describe("WP true Clipboard TSX", () => {
  it("trim only preserving leading zeros; excludes exact generated PRE but not all PRE", () => {
    expect(copyableTrackingNumber(" 001Ab-789 ")).toBe("001Ab-789");
    for (const v of ["", "待確認", "PRE-Abcdef1234", "ABC\n"])
      expect(copyableTrackingNumber(v)).toBeNull();
    expect(copyableTrackingNumber("PRE-REAL-123")).toBe("PRE-REAL-123");
  });
  it("double click writes once, pending no success, exact 1000ms local feedback", async () => {
    vi.useFakeTimers();
    const d = deferred<void>();
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn(() => d.promise) },
    });
    const props = { value: " 001Ab-789 ", recordKey: "71", dataScope: h.scope };
    const get = () => render(<TrackingNumberCopy {...props} />);
    const copy = button(get(), "複製物流編號");
    const event = { stopPropagation: vi.fn() };
    copy.onClick(event);
    copy.onClick(event);
    expect((navigator.clipboard.writeText as any).mock.calls).toEqual([
      ["001Ab-789"],
    ]);
    expect(text(get())).not.toContain("已複製");
    d.resolve();
    await drain();
    expect(text(get())).toContain("已複製物流編號");
    vi.advanceTimersByTime(999);
    expect(button(get(), "複製物流編號").disabled).toBe(true);
    vi.advanceTimersByTime(1);
    expect(!!button(get(), "複製物流編號").disabled).toBe(false);
  });
  it("rejection and missing Clipboard never claim success", async () => {
    vi.stubGlobal("navigator", {});
    const props = { value: "001", recordKey: "71", dataScope: h.scope };
    await button(
      render(<TrackingNumberCopy {...props} />),
      "複製物流編號"
    ).onClick({ stopPropagation() {} });
    expect(text(render(<TrackingNumberCopy {...props} />))).toContain(
      "無法複製"
    );
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error("SQL rawsecret")),
      },
    });
    await button(
      render(<TrackingNumberCopy {...props} />),
      "複製物流編號"
    ).onClick({ stopPropagation() {} });
    expect(text(render(<TrackingNumberCopy {...props} />))).not.toContain(
      "rawsecret"
    );
  });
  it("old success or stale pre-render handle cannot write new account", async () => {
    const d = deferred<void>();
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn(() => d.promise) },
    });
    const props = { value: "001", recordKey: "71", dataScope: h.scope };
    const old = button(
      render(<TrackingNumberCopy {...props} />),
      "複製物流編號"
    );
    old.onClick({ stopPropagation() {} });
    await resetWebSession(22);
    old.onClick({ stopPropagation() {} });
    d.resolve();
    await drain();
    expect(navigator.clipboard.writeText).toHaveBeenCalledOnce();
    expect(
      text(
        render(<TrackingNumberCopy {...props} dataScope={getWebSession()} />)
      )
    ).not.toContain("已複製");
  });
});
describe("WP true supplement TSX", () => {
  it("summary is read-only, cancel no mutation; confirm synchronous double click one true CAS payload", async () => {
    const e = await summary();
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.get.mock.calls).toEqual([[{ id: 71 }, { staleTime: 0 }]]);
    button(e.get(), "返回修改").onClick();
    expect(h.claim).not.toHaveBeenCalled();
    await button(e.get(), "查看送出摘要").onClick();
    const send = button(e.get(), "確認送出");
    send.onClick();
    send.onClick();
    await drain();
    expect(h.claim).toHaveBeenCalledOnce();
    expect(h.claim.mock.calls[0][0]).toMatchObject({
      packageId: 71,
      expectedRevision: 3,
      quantity: 2,
    });
    expect(h.claim.mock.calls[0][0].requestId).toMatch(/^wp_[A-Za-z0-9_-]+$/);
    expect(h.remove).toHaveBeenCalledOnce();
    expect(text(e.get())).toContain("已送審，等待審核。");
  });
  it("dispatch timeout retains form/draft; original key lookup only, unconfirmed stays unknown", async () => {
    h.claim.mockRejectedValue(new Error("SQL rawsecret"));
    const e = await summary();
    await button(e.get(), "確認送出").onClick();
    expect(h.remove).not.toHaveBeenCalled();
    expect(text(e.get())).not.toContain("結果仍待確認");
    expect(e.get().some((n: any)=>n.type==="button"&&content(n)==="確認送出結果")).toBe(false);
    await drain();
    expect(h.lookup.mock.calls).toEqual([
      [
        {
          kind: "package_claim_info",
          key: h.claim.mock.calls[0][0].requestId,
          packageId: 71,
        },
        { staleTime: 0, retry: false },
      ],
    ]);
    expect(h.claim).toHaveBeenCalledOnce();
    expect(text(e.get())).not.toContain("rawsecret");
    expect(text(e.get())).not.toContain("結果仍待確認");
  });
  it("lost mutation response confirmed by original receipt clears only current scope", async () => {
    h.claim.mockRejectedValue(new Error("timeout"));
    h.lookup.mockResolvedValue({ state: "confirmed", resourceIds: [71] });
    const e = await summary();
    await button(e.get(), "確認送出").onClick();
    expect(e.get().some((n: any)=>n.type==="button"&&content(n)==="確認送出結果")).toBe(false);
    await drain();
    expect(h.claim).toHaveBeenCalledOnce();
    expect(h.lookup).toHaveBeenCalledOnce();
    expect(h.remove).toHaveBeenCalledOnce();
    expect(text(e.get())).toContain("已送審");
  });
  it("invalid quantity cannot silently parse to 1; latest base changed cannot issue old summary", async () => {
    const e = await editor();
    field(e.get(), "補件數量").onChange({ target: { value: "1.5" } });
    expect(button(e.get(), "查看送出摘要").disabled).toBe(true);
    expect(text(e.get())).toContain("數量（正整數）");
    field(e.get(), "補件數量").onChange({ target: { value: "2" } });
    h.get.mockResolvedValue(
      row({ claimInfoRevision: 4, productName: "已更新桌" })
    );
    await button(e.get(), "查看送出摘要").onClick();
    expect(text(e.get())).toContain("此包裹資料已更新");
    expect(h.claim).not.toHaveBeenCalled();
    expect(
      e.get().some((n: any) => n.type === "button" && content(n) === "確認送出")
    ).toBe(false);
  });
  it("RECEIVED/source only true photo/link patch with expectedUpdatedAt; no false sent-review", async () => {
    h.row = row({
      status: "RECEIVED",
      sourceOrderId: 9,
      sourceOrderItemId: 10,
      productImages: ["https://example.invalid/photo.jpg"],
    });
    const e = await summary();
    await button(e.get(), "確認送出").onClick();
    expect(Object.keys(h.update.mock.calls[0][0]).sort()).toEqual([
      "expectedUpdatedAt",
      "id",
      "operationKey",
      "productImages",
      "productUrl",
    ]);
    expect(h.claim).not.toHaveBeenCalled();
    expect(text(e.get())).toContain("補交資料已保存。");
  });
  it("old A mutation/summary resolve after account reset cannot remove B drafts or invalidate", async () => {
    const d = deferred<any>();
    h.claim.mockReturnValue(d.promise);
    const e = await summary();
    const pending = button(e.get(), "確認送出").onClick();
    await resetWebSession(22);
    d.resolve({ success: true, revision: 4 });
    await pending;
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });
  it("draft restoration is explicit per-field and never replaces current photos; leave failure stays", async () => {
    h.load.mockResolvedValue({
      fields: { productName: "草稿桌" },
      base: "old",
      savedAt: Date.now(),
    });
    const e = await editor();
    expect(field(e.get(), "補件商品名稱").value).toBe("測試桌");
    button(e.get(), "採用此欄").onClick();
    expect(field(e.get(), "補件商品名稱").value).toBe("草稿桌");
    expect(text(e.get())).toContain("不會自動覆蓋新資料");
    h.save.mockResolvedValue(false);
    button(e.get(), "離開補件").onClick();
    await button(e.get(), "保留草稿離開").onClick();
    expect(e.props.onClose).not.toHaveBeenCalled();
    expect(text(e.get())).toContain("草稿未保存");
  });
});
describe("WP true package list", () => {
  it("explicit search/date keeps quick filters and resets page; no immediate API on typing", () => {
    const get = () => render(<PackagesContent />);
    let tree = get();
    button(tree, "下一頁").onClick();
    tree = get();
    expect(h.queries.at(-1).input.page).toBe(2);
    field(tree, "搜尋物流編號／商品名稱").onChange({
      target: { value: " 001Ab " },
    });
    get();
    expect(h.queries.at(-1).input.search).toBeUndefined();
    field(get(), "建立日期起日").onChange({ target: { value: "2026-01-01" } });
    button(get(), "搜尋本人包裹");
    const form = get().find(
      (n: any) => n.type === "form" && n.props["aria-label"] === "本人包裹搜尋"
    );
    form.props.onSubmit({ preventDefault() {} });
    get();
    expect(h.queries.at(-1).input).toMatchObject({
      page: 1,
      search: "001Ab",
      dateFrom: "2026-01-01",
    });
    const quickSelect = get().find((n: any) => n.type === "select" && content(n).includes("待補件"));
    expect(get().some((n: any) => n.type === "option" && n.props.value === "pending_info" && content(n) === "待補件")).toBe(true);
    quickSelect.props.onValueChange("pending_info");
    get();
    expect(h.queries.at(-1).input).toMatchObject({
      quickFilter: "pending_info",
      search: "001Ab",
      dateFrom: "2026-01-01",
    });
    button(get(), "清除搜尋").onClick();
    get();
    expect(h.queries.at(-1).input.dateFrom).toBe("2026-01-01");
    expect(h.queries.at(-1).input.search).toBeUndefined();
  });
  it("IME Enter is not submitted, invalid date retains committed range", () => {
    const get = () => render(<PackagesContent />);
    const event = {
      key: "Enter",
      nativeEvent: { isComposing: true },
      preventDefault: vi.fn(),
    };
    field(get(), "搜尋物流編號／商品名稱").onKeyDown(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    field(get(), "建立日期起日").onChange({ target: { value: "2026-02-30" } });
    get()
      .find((n: any) => n.type === "form")
      .props.onSubmit({ preventDefault() {} });
    expect(text(get())).toContain("請填寫有效建立日期");
    expect(h.queries.at(-1).input.dateFrom).toBeUndefined();
  });
  it("same-key refresh failure preserves true rows/total; retry is read only", () => {
    const get = () => render(<PackagesContent />);
    expect(text(get())).toContain("測試桌");
    h.listError = true;
    expect(text(get())).toContain("測試桌");
    expect(text(get())).toContain("共 61 筆包裹");
    button(get(), "重新整理").onClick();
    expect(h.refetch).toHaveBeenCalledOnce();
    expect(h.create).not.toHaveBeenCalled();
  });
  it("auth mismatch hides old list at first render; detail re-fetch is actual getById", () => {
    expect(text(render(<Packages />))).toContain("測試桌");
    h.user = { id: 22 };
    expect(text(render(<Packages />))).not.toContain("測試桌");
    expect(text(render(<Packages />))).toContain("請登入");
  });
  it("claim uses true snapshot revision then owned detail before opening supplement; missing revision fail-closed", async () => {
    h.claimSearch = [row({ userId: 0 })];
    const props = {
      open: true,
      onOpenChange: vi.fn(),
      onClaimSuccess: vi.fn(),
    };
    const get = () => render(<ClaimPackageDialog {...props} />);
    get()
      .find((n: any) => n.type === "input")
      .props.onChange({ target: { value: "001Ab-789" } });
    button(get(), "搜尋").onClick();
    await button(get(), "認領").onClick();
    expect(h.claim.mock.calls[0][0]).toMatchObject({
      packageId: 71,
      expectedRevision: 3,
    });
    expect(h.get.mock.calls).toEqual([[{ id: 71 }, { staleTime: 0 }]]);
    expect(props.onClaimSuccess).toHaveBeenCalledWith(h.row);
  });
});
describe("WP batch true TSX unknown rows", () => {
  async function preparedBatch() {
    const props = { open: true, onOpenChange: vi.fn() };
    const get = () => render(<BatchPrealertForm {...props} />);
    get();
    get();
    for (const i of [1, 2, 3]) {
      field(get(), `第 ${i} 筆商品名稱`).onChange({
        target: { value: `本機桌${i}` },
      });
      button(get(), `第 ${i} 筆展開`).onClick();
      const images = get().filter((n: any) => n.type === "image-upload");
      images[i - 1].props.onChange(["https://example.invalid/photo.jpg"]);
    }
    return { get, props };
  }
  it("successful rows excluded; unknown row query original key only, never blind retry", async () => {
    h.create
      .mockResolvedValueOnce({ id: 81 })
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ id: 83 });
    const e = await preparedBatch();
    const submit = e.get().find((n: any) => n.type === "form").props;
    await submit.onSubmit({ preventDefault() {} });
    await drain();
    expect(h.create).toHaveBeenCalledTimes(3);
    expect(
      h.create.mock.calls.every((call: any) =>
        /^[A-Za-z0-9_-]{8,128}$/.test(call[0].operationKey)
      )
    ).toBe(true);
    expect(text(e.get())).toContain("結果待確認，不會重送");
    expect(e.get().some((n: any)=>n.type==="button"&&content(n)==="確認第 2 筆送出結果")).toBe(false);
    await drain();
    expect(h.lookup).toHaveBeenCalledOnce();
    expect(h.lookup.mock.calls[0][0].key).toBe(
      h.create.mock.calls[1][0].operationKey
    );
    expect(h.create).toHaveBeenCalledTimes(3);
  });
  it("account reset while first create pending stops later rows and discards feedback", async () => {
    const d = deferred<any>();
    h.create.mockReturnValue(d.promise);
    const e = await preparedBatch();
    e.get()
      .find((n: any) => n.type === "form")
      .props.onSubmit({ preventDefault() {} });
    await drain();
    expect(h.create).toHaveBeenCalledOnce();
    await resetWebSession(22);
    d.resolve({ id: 81 });
    await drain();
    expect(h.create).toHaveBeenCalledOnce();
  });
});

it('WP CAS CONFLICT retains content and requires fresh read/new summary, never blindly resends unknown', async () => {
  h.claim.mockRejectedValue({ data: { code: 'CONFLICT' } }); const e = await summary(); await button(e.get(), '確認送出').onClick(); expect(h.remove).not.toHaveBeenCalled(); expect(button(e.get(), '重新讀取並重新確認')).toBeDefined(); h.get.mockResolvedValue(row({ claimInfoRevision: 4, productName: '最新桌' })); await button(e.get(), '重新讀取並重新確認').onClick(); await drain(); expect(field(e.get(), '補件商品名稱').value).toBe('測試桌'); expect(text(e.get())).toContain('最新桌'); expect(h.claim).toHaveBeenCalledOnce(); await button(e.get(), '查看送出摘要').onClick(); h.claim.mockResolvedValue({ success: true, revision: 5 }); await button(e.get(), '確認送出').onClick(); expect(h.claim.mock.calls[1][0].expectedRevision).toBe(4); expect(h.claim.mock.calls[1][0].requestId).not.toBe(h.claim.mock.calls[0][0].requestId);
});
it('WP confirmed member claim survives failed owned-detail GET with query-only recovery', async () => {
  h.claimSearch=[row({ userId:0 })]; h.get.mockRejectedValue(new Error('read-failed')); const props={open:true,onOpenChange:vi.fn(),onClaimSuccess:vi.fn()}; const get=()=>render(<ClaimPackageDialog {...props}/>); get().find((n:any)=>n.type==='input').props.onChange({target:{value:'001Ab-789'}}); button(get(),'搜尋').onClick(); await button(get(),'認領').onClick(); expect(text(get())).toContain('包裹已認領，請重新取得補件資料。'); expect(text(get())).not.toContain('不會再次認領'); expect(button(get(),'認領').disabled).toBe(true); h.get.mockResolvedValue(h.row); await button(get(),'重新取得補件資料').onClick(); expect(h.claim).toHaveBeenCalledOnce(); expect(props.onClaimSuccess).toHaveBeenCalledWith(h.row);
});
