import React from "react";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createWHFixture } from "/home/ubuntu/reports/v402/tests/WH/source-fixture";
const h = vi.hoisted(() => ({
  fixture: null as any,
  account: { id: 11, memberNo: "RP0011" } as any,
  utils: null as any,
  navigation: vi.fn(),
}));
vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  useState: (v: unknown) => h.fixture.useState(v),
  useRef: (v: unknown) => h.fixture.useRef(v),
  useEffect: (fn: any, deps: any) => h.fixture.useEffect(fn, deps),
  useMemo: (fn: any, deps: any) => h.fixture.useMemo(fn, deps),
  useCallback: (fn: any, deps: any) => h.fixture.useCallback(fn, deps),
  useSyncExternalStore: (_s: any, get: any) => get(),
}));
vi.mock("../client/src/lib/trpc", () => ({
  trpc: { useUtils: () => h.utils },
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: h.account,
    isAuthenticated: !!h.account,
    loading: false,
  }),
}));
vi.mock("wouter", () => ({ useLocation: () => ["/", h.navigation] }));
vi.mock("../client/src/components/UserDashboardLayout", () => ({
  default: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("../client/src/components/ui/button", () => ({
  Button: (props: any) => (
    <button {...props} disabled={!!(props.disabled || props.busy)} />
  ),
}));
vi.mock("../client/src/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (
    <div data-dialog={open}>{open ? children : null}</div>
  ),
  DialogContent: "DialogContent",
  DialogDescription: "p",
  DialogTitle: "h2",
}));
vi.mock("../client/src/lib/homeMetricsRefresh", () => ({
  startWebHomeMetricsRefresh: (fn: any) => {
    void fn();
    return { refresh: fn, stop: vi.fn() };
  },
}));
import {
  resetWebSession,
  getWebSession,
} from "../client/src/lib/v402W0/session";
import { MemberWarehouseShareCard } from "../client/src/components/MemberWarehouseShareCard";
import { MemberOnboardingContent } from "../client/src/components/MemberOnboarding";
import { NotificationChannels } from "../client/src/components/v402WH/NotificationChannels";
import { HomeEntryPreferences } from "../client/src/components/v402WH/HomeEntryPreferences";
import {
  HomeMemberPanel,
  HomeServiceHub,
} from "../client/src/components/v399HomeHub";
import { HomeAnnouncement } from "../client/src/components/HomeAnnouncement";
import {
  homeEntryPreferenceStore,
  HOME_ENTRY_PREFERENCE_KEY,
} from "../client/src/lib/homeEntryPreferenceStore";
const render = (element: any): any[] => h.fixture.render(element);
const text = (nodes: any[]) =>
  nodes
    .map(n =>
      typeof n.props.children === "string"
        ? n.props.children
        : Array.isArray(n.props.children)
          ? n.props.children
              .filter(
                (v: any) => typeof v === "string" || typeof v === "number"
              )
              .join("")
          : ""
    )
    .join("\n");
const button = (nodes: any[], label: string) =>
  nodes.find(n => n.type === "button" && n.props.children === label);
const channels = (stored: boolean | null = true, bound = true) => ({
  inApp: true,
  email: true,
  line: {
    bound,
    enabled: bound && stored !== false,
    scope: "mall",
    binding: bound ? "linked" : "unlinked",
    reception: "unknown",
    friendship: "unknown",
    devicePermission: "unknown",
    preferenceScope: "mall_order",
    preference: {
      key: "line",
      scope: "mall_order",
      stored,
      effective: stored !== false,
      editable: bound,
    },
    events: [
      {
        key: "package_received",
        label: "包裹已入庫通知",
        state: "disabled",
        preferenceManaged: false,
      },
      {
        key: "mall_order",
        label: "商城訂單通知",
        state: "unknown",
        preferenceManaged: true,
      },
    ],
  },
  push: { enabled: false },
});
const byLabel = (nodes: any[], label: string) =>
  nodes.find(n => n.props["aria-label"] === label);
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => (resolve = r));
  return { promise, resolve };
};
const warehouse = {
  id: 1,
  code: "LOCAL",
  name: "本機測試倉",
  recipient: "正式收件人",
  phone: "0000000000",
  postalCode: "",
  address: "本機虛構地址",
  isDefault: true,
};
const onboarding = {
  tutorialRevision: "v402-1",
  status: "in_progress",
  doneMask: 0,
  deferredMask: 0,
  firstPrealertRecordedAt: null,
  revision: 1,
  eligible: true,
};
beforeEach(async () => {
  h.fixture = createWHFixture();
  h.account = { id: 11, memberNo: "RP0011" };
  h.navigation.mockClear();
  const memory = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => memory.set(k, v),
    removeItem: (k: string) => memory.delete(k),
  });
  vi.stubGlobal("window", {
    localStorage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal("navigator", {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    share: vi.fn().mockResolvedValue(undefined),
  });
  h.utils = {
    client: {
      warehouses: { list: { query: vi.fn().mockResolvedValue([warehouse]) } },
      auth: { me: { query: vi.fn().mockResolvedValue(h.account) } },
      onboarding: {
        get: { query: vi.fn().mockResolvedValue({ ...onboarding }) },
        update: {
          mutate: vi
            .fn()
            .mockImplementation((input: any) =>
              Promise.resolve({ ...onboarding, ...input, revision: 2 })
            ),
        },
      },
      notifications: {
        channels: {
          query: vi.fn().mockResolvedValue({
            inApp: true,
            email: true,
            line: { bound: true, enabled: true, scope: "mall" },
            push: { enabled: false },
          }),
        },
        updateChannels: {
          mutate: vi.fn().mockImplementation((input: any) =>
            Promise.resolve({
              inApp: true,
              email: true,
              line: { bound: true, enabled: input.line, scope: "mall" },
              push: { enabled: false },
            })
          ),
        },
        unreadCount: { query: vi.fn().mockResolvedValue({ unreadCount: 4 }) },
      },
      packages: {
        list: {
          query: vi.fn().mockImplementation((input: any) =>
            Promise.resolve(
              input.status === "PENDING_INFO"
                ? {
                    data: [{ id: 1, status: "PENDING_INFO", shipmentId: null }],
                    total: 1,
                  }
                : {
                    data: [
                      {
                        id: input.status === "RECEIVED" ? 2 : 3,
                        status: input.status,
                        shipmentId: null,
                      },
                    ],
                    total: 1,
                  }
            )
          ),
        },
      },
    },
  };
  h.utils.client.notifications.channels.query.mockResolvedValue(channels());
  h.utils.client.notifications.updateLinePreference = {
    mutate: vi
      .fn()
      .mockImplementation((input: any) =>
        Promise.resolve(channels(input.enabled))
      ),
  };
  await resetWebSession(11);
});
afterEach(() => {
  h.fixture.unmount();
  vi.unstubAllGlobals();
});
async function loaded(element: any) {
  render(element);
  await settle();
  render(element);
  return render(element);
}
describe("WH true warehouse card", () => {
  const card = () => (
    <MemberWarehouseShareCard
      memberNo={h.account?.memberNo}
      memberReady={!!h.account}
    />
  );
  it("copies pure member value and full selected whitelist only after refetch", async () => {
    const tree = await loaded(card());
    await byLabel(tree, "複製會員編號").props.onClick();
    await settle();
    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith("RP0011");
    await button(render(card()), "複製已選欄位").props.onClick();
    await settle();
    expect(h.utils.client.auth.me.query).toHaveBeenCalledOnce();
    const output = vi
      .mocked(navigator.clipboard.writeText)
      .mock.calls.at(-1)![0];
    expect(output).toContain("收件人：小跑豬+RP0011");
    expect(output).not.toContain("郵遞區號");
    expect(output).not.toContain("LOCAL");
  });
  it("changed address refreshes preview without exporting stale contents", async () => {
    await loaded(card());
    h.utils.client.warehouses.list.query.mockResolvedValue([
      { ...warehouse, address: "更新虛構地址" },
    ]);
    button(render(card()), "複製已選欄位").props.onClick();
    await settle();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(text(render(card()))).toContain("資訊已更新");
  });
  it("clipboard rejection has no false success and delayed A feedback cannot revive B", async () => {
    await loaded(card());
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(
      new Error("secret")
    );
    byLabel(render(card()), "複製會員編號").props.onClick();
    await settle();
    expect(text(render(card()))).toContain("暫時無法完成");
    expect(text(render(card()))).not.toContain("secret");
    const d = deferred<void>();
    vi.mocked(navigator.clipboard.writeText).mockImplementation(
      () => d.promise
    );
    byLabel(render(card()), "複製會員編號").props.onClick();
    await resetWebSession(22);
    h.account = { id: 22, memberNo: "RP0022" };
    render(card());
    d.resolve();
    await settle();
    expect(text(render(card()))).not.toContain("已複製。");
  });
  it("warehouse read failure offers local GET retry and no full export", async () => {
    h.utils.client.warehouses.list.query.mockRejectedValueOnce(
      new Error("private")
    );
    const tree = await loaded(card());
    expect(button(tree, "複製已選欄位")).toBeUndefined();
    button(tree, "重新整理").props.onClick();
    await settle();
    expect(
      render(card()).some(n => n.props["aria-label"] === "收件分享預覽")
    ).toBe(true);
  });
  it("missing member disables complete card while public address can copy", async () => {
    h.account.memberNo = null;
    const tree = await loaded(card());
    expect(button(tree, "複製已選欄位").props.disabled).toBe(true);
    byLabel(tree, "複製地址").props.onClick();
    await settle();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      warehouse.address
    );
  });
  it("unmount invalidates confirmation so late read never starts clipboard", async () => {
    await loaded(card());
    const d = deferred<any>();
    h.utils.client.auth.me.query.mockReturnValue(d.promise);
    button(render(card()), "複製已選欄位").props.onClick();
    h.fixture.unmount();
    d.resolve(h.account);
    await settle();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });
});
describe("WH true onboarding controller", () => {
  const page = () => <MemberOnboardingContent />;
  it("success completes only learned step with true expected revision", async () => {
    const tree = await loaded(page());
    button(tree, "已了解").props.onClick();
    await settle();
    expect(h.utils.client.onboarding.update.mutate).toHaveBeenCalledWith({
      expectedRevision: 1,
      doneMask: 1,
      deferredMask: 0,
      status: "in_progress",
    });
    expect(text(render(page()))).toContain("教學進度已保存。");
  });
  it("step3 defers not fake completion, no package mutation", async () => {
    h.utils.client.onboarding.get.query.mockResolvedValue({
      ...onboarding,
      doneMask: 3,
    });
    const tree = await loaded(page());
    expect(button(tree, "已了解").props.disabled).toBe(true);
    button(tree, "已了解，稍後預報").props.onClick();
    await settle();
    expect(
      h.utils.client.onboarding.update.mutate.mock.calls[0][0]
    ).toMatchObject({ doneMask: 3, deferredMask: 4 });
  });
  it("write failure keeps unknown then only GET before another explicit action", async () => {
    h.utils.client.onboarding.update.mutate.mockRejectedValueOnce(
      new Error("timeout")
    );
    const tree = await loaded(page());
    button(tree, "稍後繼續").props.onClick();
    await settle();
    expect(text(render(page()))).toContain("尚未確認教學進度是否已儲存，請重新讀取確認，勿重複送出。");
    expect(text(render(page()))).not.toContain("教學進度已保存。");
    expect(text(render(page()))).not.toContain("尚未確認保存");
    expect(button(render(page()), "稍後繼續").props.disabled).toBe(true);
    button(render(page()), "重新讀取教學進度").props.onClick();
    await settle();
    expect(h.utils.client.onboarding.update.mutate).toHaveBeenCalledOnce();
    expect(h.utils.client.onboarding.get.query).toHaveBeenCalledTimes(2);
  });
  it("late successful A save and old pre-render callback cannot write B", async () => {
    const tree = await loaded(page());
    const old = button(tree, "已了解");
    const d = deferred<any>();
    h.utils.client.onboarding.update.mutate.mockReturnValue(d.promise);
    old.props.onClick();
    await resetWebSession(22);
    h.account = { id: 22, memberNo: "RP0022" };
    render(page());
    old.props.onClick();
    d.resolve({ ...onboarding, doneMask: 1, revision: 2 });
    await settle();
    expect(h.utils.client.onboarding.update.mutate).toHaveBeenCalledOnce();
    expect(text(render(page()))).not.toContain("教學進度已保存");
  });
});
describe("WH true channel card", () => {
  const page = () => <NotificationChannels />;
  it("only mall LINE flag is saved with real stored CAS, push has no native enable action", async () => {
    let tree = await loaded(page());
    tree
      .find(n => n.type === "input")
      .props.onChange({ target: { checked: false } });
    button(render(page()), "保存商城 LINE 提醒").props.onClick();
    await settle();
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).toHaveBeenCalledWith({ enabled: false, expectedStored: true });
    expect(
      h.utils.client.notifications.updateChannels.mutate
    ).not.toHaveBeenCalled();
    expect(text(render(page()))).toContain("已保存");
    expect(text(render(page()))).toContain("目前不提供裝置推播提醒。");
    expect(text(render(page()))).not.toContain("尚未啟用");
    expect(text(render(page()))).not.toContain("事件：無；權限：尚未提供。");
  });
  it("failure does not declare unbound/off and cannot replay before read", async () => {
    const d = deferred<any>();
    h.utils.client.notifications.channels.query.mockReturnValueOnce(d.promise);
    render(page());
    expect(text(render(page()))).not.toContain("尚未綁定 LINE");
    d.resolve(channels());
    await settle();
    let tree = render(page());
    h.utils.client.notifications.updateLinePreference.mutate.mockRejectedValueOnce(
      new Error("secret")
    );
    tree
      .find(n => n.type === "input")
      .props.onChange({ target: { checked: false } });
    button(render(page()), "保存商城 LINE 提醒").props.onClick();
    await settle();
    expect(text(render(page()))).toContain("儲存結果尚未確認，請重新讀取設定，請勿重複送出。");
    expect(button(render(page()), "保存商城 LINE 提醒").props.disabled).toBe(
      true
    );
    button(render(page()), "重新讀取提醒設定").props.onClick();
    await settle();
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).toHaveBeenCalledOnce();
  });
});
describe("WH true home panel and preference", () => {
  it("pending info wins and navigates exact fast filter; no mutation", async () => {
    const tree = await loaded(
      <HomeMemberPanel accountId={11} onNavigate={h.navigation} />
    );
    button(tree, "前往補件").props.onClick();
    expect(h.navigation).toHaveBeenCalledWith(
      "/dashboard/packages?quickFilter=pending_info"
    );
    expect(
      h.utils.client.packages.list.query.mock.calls.find(
        (c: any) => c[0].status === "PENDING_INFO"
      )[0]
    ).toMatchObject({ noShipment: true });
  });
  it("failed refresh retains old number but does not use it as new recommendation", async () => {
    const el = <HomeMemberPanel accountId={11} onNavigate={h.navigation} />;
    await loaded(el);
    h.utils.client.packages.list.query.mockRejectedValue(new Error("read"));
    h.utils.client.notifications.unreadCount.query.mockRejectedValue(
      new Error("read")
    ); // trigger existing refresh by currently safe next-step after a retained scope transition
    await resetWebSession(11);
    render(el);
    await settle();
    expect(text(render(el))).not.toContain("有 1 件包裹需要補資料");
    expect(button(render(el), "更新待辦")).toBeTruthy();
  });
  it("reorder only logistics entry while customer support remains last and disabled mall absent", () => {
    const tree = render(
      <HomeServiceHub
        preferredEntry="shipments"
        mallEnabled={false}
        onMemberAction={h.navigation}
        onCalculate={vi.fn()}
        onMall={vi.fn()}
      />
    );
    const tiles = tree.filter(
      n => n.type === "button" && n.props["aria-label"]
    );
    expect(tiles[0].props["aria-label"]).toBe("我的集運");
    expect(tree.some(n => n.props["aria-label"] === "採購商城")).toBe(false);
    expect(tree.find(n => n.type === "a").props.href).toBe(
      "https://lin.ee/Z7Tv87f"
    );
  });
  it("preference applies only after storage save and logout never removes announcement snooze", async () => {
    localStorage.setItem("runpiggy_home_announcement_snooze_v1", "preserved");
    await homeEntryPreferenceStore.save("shipments");
    expect(await homeEntryPreferenceStore.read()).toBe("shipments");
    await resetWebSession(null);
    expect(localStorage.getItem(HOME_ENTRY_PREFERENCE_KEY)).toBeNull();
    expect(localStorage.getItem("runpiggy_home_announcement_snooze_v1")).toBe(
      "preserved"
    );
  });
  it("failed preference save leaves original order and draft retry", async () => {
    const page = () => (
      <HomeEntryPreferences>
        {entry => <p>{entry ?? "original"}</p>}
      </HomeEntryPreferences>
    );
    await loaded(page());
    button(render(page()), "設定常用入口").props.onClick();
    let tree = render(page());
    tree
      .filter(n => n.type === "input")
      .at(-1)
      .props.onChange();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    button(render(page()), "保存常用入口").props.onClick();
    await settle();
    expect(text(render(page()))).toContain("暫時無法保存，請稍後再試。");
    expect(text(render(page()))).toContain("original");
  });
});
describe("WH true announcement", () => {
  it("general snooze write rejection retains popup and safe error; close never creates receipt", () => {
    const value = {
      enabled: true,
      text: "本機公告",
      color: "info",
      imageUrl: "",
    };
    render(<HomeAnnouncement value={value} />);
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const tree = render(<HomeAnnouncement value={value} />);
    button(tree, "三天內不再顯示").props.onClick();
    expect(text(render(<HomeAnnouncement value={value} />))).toContain(
      "暫時無法保存暫停設定，可關閉本次公告後再試。"
    );
    button(
      render(<HomeAnnouncement value={value} />),
      "知道了"
    ).props.onClick();
    expect(
      render(<HomeAnnouncement value={value} />).some(
        n => n.type === "DialogContent"
      )
    ).toBe(false);
  });
});

describe("WH final share safety branches", () => {
  const card = () => (
    <MemberWarehouseShareCard
      memberNo={h.account?.memberNo}
      memberReady={!!h.account}
    />
  );
  it("share AbortError is neutral cancellation and never copies or claims delivered", async () => {
    await loaded(card());
    vi.mocked(navigator.share).mockRejectedValueOnce(
      Object.assign(new Error("private"), { name: "AbortError" })
    );
    button(render(card()), "分享給廠商").props.onClick();
    await settle();
    const t = text(render(card()));
    expect(t).toContain("已取消分享");
    expect(t).not.toContain("已交付分享操作");
    expect(t).not.toContain("private");
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(button(render(card()), "分享給廠商").props.disabled).toBe(false);
  });
  it("selected warehouse disappears: null remains even with a new default, no export", async () => {
    await loaded(card());
    h.utils.client.warehouses.list.query.mockResolvedValue([
      { ...warehouse, id: 2, name: "第二虛構倉", isDefault: true },
    ]);
    button(render(card()), "分享給廠商").props.onClick();
    await settle();
    const tree = render(card());
    expect(byLabel(tree, "選擇倉庫").props.value).toBe("");
    expect(button(tree, "分享給廠商").props.disabled).toBe(true);
    expect(navigator.share).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });
  it("late A identity check and stale click cannot export or overwrite B", async () => {
    await loaded(card());
    const d = deferred<any>();
    h.utils.client.auth.me.query.mockReturnValueOnce(d.promise);
    const old = button(render(card()), "分享給廠商");
    old.props.onClick();
    await resetWebSession(22);
    h.account = { id: 22, memberNo: "RP0022" };
    await loaded(card());
    old.props.onClick();
    d.resolve({ id: 11, memberNo: "RP0011" });
    await settle();
    expect(navigator.share).not.toHaveBeenCalled();
    expect(text(render(card()))).not.toContain("RP0011");
    expect(h.utils.client.auth.me.query).toHaveBeenCalledOnce();
  });
  it("change preview while confirmation in flight discards old selected warehouse", async () => {
    const second = {
      ...warehouse,
      id: 2,
      name: "第二虛構倉",
      isDefault: false,
      address: "第二虛構地址",
    };
    h.utils.client.warehouses.list.query.mockResolvedValue([warehouse, second]);
    await loaded(card());
    const d = deferred<any>();
    h.utils.client.auth.me.query.mockReturnValueOnce(d.promise);
    button(render(card()), "分享給廠商").props.onClick();
    byLabel(render(card()), "選擇倉庫").props.onChange({
      target: { value: "2" },
    });
    render(card());
    d.resolve(h.account);
    await settle();
    expect(navigator.share).not.toHaveBeenCalled();
    expect(byLabel(render(card()), "選擇倉庫").props.value).toBe(2);
    expect(text(render(card()))).toContain("第二虛構地址");
  });
  it("share completion after preview changes has no feedback for the new choice", async () => {
    await loaded(card());
    const d = deferred<void>();
    vi.mocked(navigator.share).mockReturnValueOnce(d.promise);
    button(render(card()), "分享給廠商").props.onClick();
    await settle();
    const inputs = render(card()).filter(n => n.type === "input");
    inputs[0].props.onChange();
    render(card());
    d.resolve();
    await settle();
    expect(text(render(card()))).not.toContain("已交付分享操作");
  });
  it("read rejection during export never shares stale card and does not show raw error", async () => {
    await loaded(card());
    h.utils.client.warehouses.list.query.mockRejectedValueOnce(
      new Error("private-network")
    );
    button(render(card()), "分享給廠商").props.onClick();
    await settle();
    expect(navigator.share).not.toHaveBeenCalled();
    expect(text(render(card()))).toContain("暫時無法完成");
    expect(text(render(card()))).not.toContain("private-network");
  });
});
describe("WH final stored preference safety", () => {
  const page = () => <NotificationChannels />;
  it("stored null is never auto-saved as true; explicit change sends null CAS and event evidence", async () => {
    h.utils.client.notifications.channels.query.mockResolvedValue(
      channels(null)
    );
    let tree = await loaded(page());
    expect(text(tree)).toContain("尚未手動保存");
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).not.toHaveBeenCalled();
    expect(text(tree)).toContain("設定已停用");
    expect(text(tree)).toContain("設定待確認");
    tree
      .find(n => n.type === "input")
      .props.onChange({ target: { checked: false } });
    button(render(page()), "保存商城 LINE 提醒").props.onClick();
    await settle();
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).toHaveBeenCalledWith({ enabled: false, expectedStored: null });
  });
  it("missing stored metadata fails read closed rather than inventing effective consent", async () => {
    h.utils.client.notifications.channels.query.mockResolvedValue({
      inApp: true,
      email: true,
      line: { bound: true, enabled: true, scope: "mall" },
      push: { enabled: false },
    });
    const tree = await loaded(page());
    expect(button(tree, "保存商城 LINE 提醒")).toBeUndefined();
    expect(tree.find(n => n.type === "input")).toBeUndefined();
    expect(text(tree)).not.toContain("尚未綁定 LINE");
  });
  it("unbound stored false cannot enable; no mutation made during read", async () => {
    h.utils.client.notifications.channels.query.mockResolvedValue(
      channels(false, false)
    );
    const tree = await loaded(page());
    expect(tree.find(n => n.type === "input").props.checked).toBe(false);
    expect(tree.find(n => n.type === "input").props.disabled).toBe(true);
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).not.toHaveBeenCalled();
  });
  it("late save and old callback cannot update another account", async () => {
    await loaded(page());
    render(page())
      .find(n => n.type === "input")
      .props.onChange({ target: { checked: false } });
    const old = button(render(page()), "保存商城 LINE 提醒");
    const d = deferred<any>();
    h.utils.client.notifications.updateLinePreference.mutate.mockReturnValueOnce(
      d.promise
    );
    old.props.onClick();
    await resetWebSession(22);
    h.account = { id: 22, memberNo: "RP0022" };
    await loaded(page());
    old.props.onClick();
    d.resolve(channels(false));
    await settle();
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).toHaveBeenCalledOnce();
    expect(text(render(page()))).not.toContain("已保存。");
  });
  it("conflict only rereads latest stored value without treating equality as receipt", async () => {
    h.utils.client.notifications.channels.query.mockResolvedValue(
      channels(null)
    );
    await loaded(page());
    render(page())
      .find(n => n.type === "input")
      .props.onChange({ target: { checked: false } });
    h.utils.client.notifications.updateLinePreference.mutate.mockRejectedValueOnce(
      new Error("CONFLICT")
    );
    button(render(page()), "保存商城 LINE 提醒").props.onClick();
    await settle();
    h.utils.client.notifications.channels.query.mockResolvedValue(
      channels(false)
    );
    button(render(page()), "重新讀取提醒設定").props.onClick();
    await settle();
    expect(
      h.utils.client.notifications.updateLinePreference.mutate
    ).toHaveBeenCalledOnce();
    expect(text(render(page()))).not.toContain("不代表先前操作已確認成功");
  });
});
describe("WH final CA announcement integration", () => {
  const value = {
    enabled: true,
    text: "本機公告",
    color: "info",
    imageUrl: "",
  };
  it.each(["general", "important", "action"])(
    "all %s levels snooze exactly 72h and remain manually readable",
    importance => {
      const v = {
        ...value,
        importance,
        actionKind: importance === "action" ? "service_info" : "none",
      };
      const el = <HomeAnnouncement value={v} />;
      render(el);
      let tree = render(el);
      button(tree, "三天內不再顯示").props.onClick();
      expect(render(el).some(n => n.type === "DialogContent")).toBe(false);
      const stored = JSON.parse(
        localStorage.getItem("runpiggy_home_announcement_snooze_v1")!
      );
      expect(stored.until - Date.now()).toBeGreaterThan(259199000);
      expect(stored.until - Date.now()).toBeLessThanOrEqual(259200000);
      button(render(el), "查看公告").props.onClick();
      expect(render(el).some(n => n.type === "DialogContent")).toBe(true);
    }
  );
  it.each([
    ["service_info", "/news"],
    ["support", "https://lin.ee/Z7Tv87f"],
  ])(
    "action %s navigates only an existing controlled destination",
    (actionKind, href) => {
      const el = (
        <HomeAnnouncement
          value={{ ...value, importance: "action", actionKind }}
        />
      );
      render(el);
      const link = render(el).find(
        n => n.type === "a" && n.props.href === href
      );
      expect(link).toBeTruthy();
      if (actionKind === "support")
        expect(link.props.rel).toBe("noopener noreferrer");
      expect(
        h.utils.client.notifications.updateLinePreference.mutate
      ).not.toHaveBeenCalled();
    }
  );
  it("storage read rejection is readable and nonblocking, close never clears historical data", () => {
    localStorage.setItem("runpiggy_home_announcement_snooze_v1", "old-history");
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("raw-secret");
    });
    const el = <HomeAnnouncement value={value} />;
    render(el);
    expect(text(render(el))).toContain("暫時無法讀取公告暫停設定");
    expect(text(render(el))).not.toContain("raw-secret");
    button(render(el), "知道了").props.onClick();
    expect(button(render(el), "查看公告")).toBeTruthy();
  });
  it("malformed local snooze is distinct from absent and does not block viewing", () => {
    localStorage.setItem("runpiggy_home_announcement_snooze_v1", "{broken");
    const el = <HomeAnnouncement value={value} />;
    render(el);
    expect(text(render(el))).toContain("公告暫停設定無法讀取");
    expect(button(render(el), "知道了")).toBeTruthy();
  });
});

describe("WH final stale announcement and cross-tab preference", () => {
  it("old announcement button cannot snooze or close replacement content", () => {
    const first = {
      enabled: true,
      text: "第一本機公告",
      color: "info",
      imageUrl: "",
    };
    const second = { ...first, text: "第二本機公告" };
    render(<HomeAnnouncement value={first} />);
    const old = render(<HomeAnnouncement value={first} />);
    render(<HomeAnnouncement value={second} />);
    button(old, "三天內不再顯示").props.onClick();
    button(old, "知道了").props.onClick();
    expect(
      localStorage.getItem("runpiggy_home_announcement_snooze_v1")
    ).toBeNull();
    expect(
      button(render(<HomeAnnouncement value={second} />), "知道了")
    ).toBeTruthy();
  });
  it("expired content becomes absent and stale snooze cannot persist", () => {
    const now = Date.now();
    const value = {
      enabled: true,
      text: "到期本機公告",
      color: "info",
      imageUrl: "",
      endsAt: new Date(now + 1000).toISOString(),
    };
    render(<HomeAnnouncement value={value} />);
    const old = render(<HomeAnnouncement value={value} />);
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 1000);
    expect(render(<HomeAnnouncement value={value} />).length).toBe(0);
    button(old, "三天內不再顯示").props.onClick();
    expect(
      localStorage.getItem("runpiggy_home_announcement_snooze_v1")
    ).toBeNull();
    clock.mockRestore();
  });
  it("cross-tab preference clear immediately restores original order and does not clear announcement key", async () => {
    await homeEntryPreferenceStore.save("shipments");
    localStorage.setItem("runpiggy_home_announcement_snooze_v1", "kept");
    const page = () => (
      <HomeEntryPreferences>
        {entry => <p>{entry ?? "original"}</p>}
      </HomeEntryPreferences>
    );
    await loaded(page());
    expect(text(render(page()))).toContain("shipments");
    const call = vi
      .mocked(window.addEventListener)
      .mock.calls.find(c => c[0] === "storage")!;
    localStorage.removeItem(HOME_ENTRY_PREFERENCE_KEY);
    (call[1] as unknown as (e: { key: string }) => void)({
      key: HOME_ENTRY_PREFERENCE_KEY,
    });
    expect(text(render(page()))).toContain("original");
    await settle();
    expect(localStorage.getItem("runpiggy_home_announcement_snooze_v1")).toBe(
      "kept"
    );
  });
});
